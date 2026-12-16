/**
 * In-world field phone: contacts, calls, branching threads and a short story arc.
 *
 *   const phone = new Phone({ storage: localStorage, introDelay: 12 })
 *   phone.update(dt, weather.hour)        // every playing/open frame; advances rings and staged beats
 *   phone.missionResult('delivery', 'complete')
 *   phone.open() / close() / answer() / decline() / advance() / choose(i)
 *   phone.state / phone.busy / phone.storyObjective / phone.subscribe(fn)
 *   phone.save() / persist() / load(raw)  // separate key, `ozark-after-hours.phone.1`
 *
 * Incoming calls are alert-only until `open()`; a call restored from a save stays
 * backgrounded until the player opens the phone. No real phone services are used.
 */
import {
  chapters, contacts, introScript, phoneSaveKey, ringSeconds, scripts,
  type ContactId, type PhoneContact, type PhoneScript, type ScriptNode,
} from './phoneContent'

export { phoneSaveKey }

export type PhoneMessageFrom = 'them' | 'you' | 'note'
export type PhoneScreen = 'closed' | 'home' | 'messages' | 'thread' | 'contacts' | 'contact' | 'journal' | 'incoming' | 'call'
export type ContractKind = 'delivery' | 'race' | 'heist'
export type CallOutcome = 'completed' | 'declined' | 'missed' | 'hung-up'

export interface PhoneMessage {
  id: string
  from: PhoneMessageFrom
  text: string
  at: string
  stamp: number
}

export interface PhoneContactView extends PhoneContact {
  unlocked: boolean
  nearby: boolean
  callableNow: boolean
}

export interface PhoneThreadView {
  id: string
  contact: PhoneContactView
  messages: PhoneMessage[]
  unread: number
  preview: string
  at: string
  waiting: boolean
}

export interface PhoneCallView {
  contact: PhoneContactView
  line: string
  transcript: PhoneMessage[]
  choices: { label: string }[]
  awaiting: 'continue' | 'choice'
  duration: number
}

export interface PhoneIncomingView {
  contact: PhoneContactView
  line: string
  secondsLeft: number
}

export interface PhoneStoryView {
  chapter: number
  title: string
  summary: string
  objective: string | null
  complete: boolean
  log: { title: string; text: string; at: string }[]
}

export interface PhoneState {
  screen: PhoneScreen
  clock: string
  unread: number
  threads: PhoneThreadView[]
  contacts: PhoneContactView[]
  messages: PhoneMessage[]
  thread: PhoneThreadView | null
  threadChoices: { label: string }[]
  contact: PhoneContactView | null
  incoming: PhoneIncomingView | null
  call: PhoneCallView | null
  story: PhoneStoryView
  saveKey: string
}

export type PhoneEvent =
  | { type: 'change' }
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'incoming'; contact: PhoneContactView; scriptId: string }
  | { type: 'call-start'; contact: PhoneContactView }
  | { type: 'call-end'; contact: PhoneContactView; outcome: CallOutcome; duration: number }
  | { type: 'message'; contact: PhoneContactView; text: string; unread: number }
  | { type: 'effect'; id: string }
  | { type: 'story'; chapter: number; title: string; objective: string | null }

export type PhoneStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface PhoneOptions {
  storage?: PhoneStorage | null
  saveKey?: string
  introDelay?: number
  ringSeconds?: number
}

export interface PhoneSave {
  version: 1
  flags: string[]
  played: string[]
  chapter: number
  objective: string | null
  journal: { title: string; text: string; at: string }[]
  threads: Record<string, { messages: PhoneMessage[]; unread: number; scene: { scriptId: string; node: string } | null }>
  declines: Record<string, number>
  queue: { scriptId: string; left: number; mode?: 'thread'; node?: string }[]
  incoming: { scriptId: string; left: number } | null
  call: { scriptId: string; node: string; started: number; transcript: PhoneMessage[] } | null
  elapsed: number
}

interface ThreadData {
  messages: PhoneMessage[]
  unread: number
  scene: { scriptId: string; node: string } | null
}

interface PhoneData {
  flags: Set<string>
  played: Set<string>
  chapter: number
  objective: string | null
  journal: { title: string; text: string; at: string }[]
  threads: Record<string, ThreadData>
  declines: Record<string, number>
}

interface ActiveCall {
  scriptId: string
  node: string
  started: number
  transcript: PhoneMessage[]
  ephemeral: boolean
}

const homeScreens = new Set(['home', 'messages', 'contacts', 'journal'])
const contracts: ContractKind[] = ['delivery', 'race', 'heist']
const nodeFlag = (node: ScriptNode) => (node.flag ? [node.flag] : [])

const freshData = (): PhoneData => ({ flags: new Set(), played: new Set(), chapter: 0, objective: null, journal: [], threads: {}, declines: {} })
const finite = (n: unknown, fallback: number, lo: number, hi: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const contactById = (id: string) => contacts.find(c => c.id === id)

export class Phone {
  private readonly storage: PhoneStorage | null
  private readonly introDelay: number
  private readonly ringLength: number
  private data: PhoneData = freshData()
  private queue: { scriptId: string; left: number; mode?: 'thread'; node?: string }[] = []
  private incoming: { scriptId: string; left: number } | null = null
  private call: ActiveCall | null = null
  private dynamic = new Map<string, PhoneScript>()
  private visible = false
  private screen: 'home' | 'messages' | 'thread' | 'contacts' | 'contact' | 'journal' = 'home'
  private threadId: string | null = null
  private contactId: string | null = null
  private nearbyIds = new Set<string>()
  private listeners = new Set<(event: PhoneEvent) => void>()
  private elapsed = 0
  private sequence = 0
  private hour = 16.15
  private readonly saveKey: string

  constructor(options: PhoneOptions = {}) {
    this.saveKey=options.saveKey??phoneSaveKey
    this.storage = options.storage === undefined
      ? (typeof localStorage === 'undefined' ? null : localStorage)
      : options.storage
    this.introDelay = Math.max(0, options.introDelay ?? 12)
    this.ringLength = Math.max(4, options.ringSeconds ?? ringSeconds)
    const loaded = this.read()
    if (loaded) {
      this.hydrate(loaded)
      if (!this.data.played.has(introScript) && !this.queue.length && !this.call && !this.incoming) this.schedule(introScript, this.introDelay)
    } else {
      this.reset({ clearSave: false })
    }
  }

  get state(): PhoneState {
    const contactsView = this.contactsView()
    const view = (id: string) => contactsView.find(c => c.id === id) ?? this.contactView(id)
    const threads = Object.entries(this.data.threads)
      .map(([id, thread]) => ({ id, thread }))
      .filter(({ id, thread }) => !!contactById(id) && view(id).unlocked && thread.messages.length > 0)
      .sort((a, b) => (b.thread.messages[b.thread.messages.length - 1]?.stamp ?? 0) - (a.thread.messages[a.thread.messages.length - 1]?.stamp ?? 0))
      .map(({ id, thread }): PhoneThreadView => {
        const last = thread.messages[thread.messages.length - 1]
        return {
          id, contact: view(id), messages: thread.messages.map(m => ({ ...m })),
          unread: thread.unread, preview: last?.text ?? '', at: last?.at ?? '', waiting: !!thread.scene,
        }
      })
    const thread = this.screen === 'thread' && this.threadId ? this.data.threads[this.threadId] : null
    const threadView: PhoneThreadView | null = this.screen === 'thread' && this.threadId
      ? {
          id: this.threadId, contact: view(this.threadId),
          messages: (thread?.messages ?? []).map(m => ({ ...m })),
          unread: thread?.unread ?? 0,
          preview: thread?.messages[thread.messages.length - 1]?.text ?? '',
          at: thread?.messages[thread.messages.length - 1]?.at ?? '',
          waiting: !!thread?.scene,
        }
      : null
    const threadScript = thread?.scene ? this.resolve(thread.scene.scriptId) : null
    const threadNode = threadScript && thread?.scene ? threadScript.nodes[thread.scene.node] : null
    const callScript = this.call ? this.resolve(this.call.scriptId) : null
    const callNode = callScript && this.call ? callScript.nodes[this.call.node] : null
    const incScript = this.incoming ? this.resolve(this.incoming.scriptId) : null
    const incNode = incScript?.nodes[incScript.start]
    const chapter = chapters.find(c => c.number === this.data.chapter) ?? chapters[0]
    return {
      screen: this.screenValue(),
      clock: this.clock(),
      unread: threads.reduce((n, t) => n + t.unread, 0),
      threads,
      contacts: contactsView,
      messages: thread ? thread.messages.map(m => ({ ...m })) : [],
      thread: threadView,
      threadChoices: (threadNode?.choices ?? []).map(c => ({ label: c.label })),
      contact: this.screen === 'contact' && this.contactId ? view(this.contactId) : null,
      incoming: this.incoming && incScript && incNode
        ? { contact: view(incScript.contact), line: incNode.text, secondsLeft: Math.max(0, Math.ceil(this.incoming.left)) }
        : null,
      call: this.call && callScript && callNode
        ? {
            contact: view(callScript.contact),
            line: [...this.call.transcript].reverse().find(m => m.from === 'them')?.text ?? '',
            transcript: this.call.transcript.map(m => ({ ...m })),
            choices: (callNode.choices ?? []).map(c => ({ label: c.label })),
            awaiting: callNode.choices?.length ? 'choice' : 'continue',
            duration: Math.max(0, this.elapsed - this.call.started),
          }
        : null,
      story: {
        chapter: this.data.chapter, title: chapter.title, summary: chapter.summary,
        objective: this.data.objective, complete: this.data.flags.has('story.complete'),
        log: this.data.journal.map(j => ({ ...j })),
      },
      saveKey: this.saveKey,
    }
  }

  get isOpen(): boolean {
    return this.visible
  }

  get busy(): boolean {
    return this.visible
  }

  get storyObjective(): string | null {
    return this.data.objective
  }

  get hasIncomingCall(): boolean {
    if (!this.incoming) return false
    const script = this.resolve(this.incoming.scriptId)
    return !!script?.nodes[script.start]
  }

  get unread(): number {
    return Object.values(this.data.threads).reduce((n, t) => n + t.unread, 0)
  }

  subscribe(listener: (event: PhoneEvent) => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  reset(options: { clearSave?: boolean; ring?: boolean } = {}) {
    this.data = freshData()
    this.queue = []
    this.incoming = null
    this.call = null
    this.dynamic.clear()
    this.visible = false
    this.screen = 'home'
    this.threadId = null
    this.contactId = null
    this.nearbyIds.clear()
    this.elapsed = 0
    this.sequence = 0
    if (options.clearSave !== false) {
      try { this.storage?.removeItem(this.saveKey) } catch { /* storage can be unavailable */ }
    }
    if (options.ring !== false) this.schedule(introScript, this.introDelay)
    this.emit({ type: 'change' })
  }

  update(dt: number, hour: number) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const step = Math.min(2, dt)
    this.elapsed += step
    if (Number.isFinite(hour)) this.hour = ((hour % 24) + 24) % 24
    for (const item of this.queue) item.left -= step
    const due = this.queue.filter(item => item.left <= 0)
    if (due.length) {
      this.queue = this.queue.filter(item => item.left > 0)
      for (const item of due) this.trigger(item.scriptId, item.mode, item.node)
    }
    if (this.incoming) {
      this.incoming.left -= step
      if (this.incoming.left <= 0) this.missed()
    }
  }

  open(screen: 'home' | 'messages' | 'contacts' | 'journal' = 'home') {
    const wasOpen = this.visible
    this.visible = true
    if (!this.call && !this.incoming && homeScreens.has(screen)) this.screen = screen
    if (!wasOpen) this.emit({ type: 'open' })
    this.emit({ type: 'change' })
  }

  close() {
    if (!this.visible) return false
    this.visible = false
    this.screen = 'home'
    this.threadId = null
    this.contactId = null
    this.emit({ type: 'close' })
    this.emit({ type: 'change' })
    this.persist()
    return true
  }

  toggle() {
    if (!this.visible) this.open()
    else this.close()
  }

  back() {
    if (this.call || this.incoming) return false
    if (this.screen === 'thread') { this.screen = 'messages'; this.threadId = null; this.emit({ type: 'change' }); return true }
    if (this.screen === 'contact') { this.screen = 'contacts'; this.contactId = null; this.emit({ type: 'change' }); return true }
    if (this.screen === 'messages' || this.screen === 'contacts' || this.screen === 'journal') {
      this.screen = 'home'; this.emit({ type: 'change' }); return true
    }
    return this.close()
  }

  openThread(id: string) {
    const contact = contactById(id)
    if (!contact || !this.contactView(id).unlocked) return false
    this.thread(id).unread = 0
    this.visible = true
    this.screen = 'thread'
    this.threadId = id
    this.contactId = null
    this.emit({ type: 'change' })
    this.persist()
    return true
  }

  openContact(id: string) {
    const contact = contactById(id)
    if (!contact || !this.contactView(id).unlocked) return false
    this.visible = true
    this.screen = 'contact'
    this.contactId = id
    this.threadId = null
    this.emit({ type: 'change' })
    return true
  }

  callContact(id: string): boolean {
    if (this.call || this.incoming) return false
    const contact = this.contactView(id)
    if (!contact.unlocked || !contact.callableNow) return false
    const script: PhoneScript = {
      id: `checkin:${id}`, kind: 'call', contact: id as ContactId, title: `Call · ${contact.name}`, start: 'start',
      nodes: { start: { text: contact.checkin, next: 'bye' }, bye: { text: '', end: true } },
    }
    this.dynamic.set(script.id, script)
    this.startCall(script, script.start, true)
    return true
  }

  answer(): boolean {
    const pending = this.incoming
    if (!pending) return false
    const script = this.resolve(pending.scriptId)
    this.incoming = null
    if (!script) { this.emit({ type: 'change' }); return false }
    this.startCall(script, script.start, false)
    return true
  }

  decline(): boolean {
    const pending = this.incoming
    if (!pending) return false
    const script = this.resolve(pending.scriptId)
    this.incoming = null
    if (script) {
      this.thread(script.contact)
      this.note(script.contact, `Declined call · ${this.clock()}`)
      this.queueThread(script.id, 5, script.start)
      this.data.declines[script.id] = (this.data.declines[script.id] ?? 0) + 1
      this.emit({ type: 'call-end', contact: this.contactView(script.contact), outcome: 'declined', duration: 0 })
    }
    this.emit({ type: 'change' })
    this.persist()
    return true
  }

  hangup(): boolean {
    const call = this.call
    if (!call) return false
    const script = this.resolve(call.scriptId)
    const duration = Math.max(0, this.elapsed - call.started)
    this.call = null
    if (script) {
      if (!call.ephemeral) this.queueThread(call.scriptId, 5, call.node)
      this.note(script.contact, `Call ended · ${this.duration(duration)}`)
      this.emit({ type: 'call-end', contact: this.contactView(script.contact), outcome: 'hung-up', duration })
    }
    this.emit({ type: 'change' })
    this.persist()
    return true
  }

  advance(): boolean {
    const call = this.call
    if (!call) return false
    const script = this.resolve(call.scriptId)
    if (!script) return false
    const node = script.nodes[call.node]
    if (!node || node.choices?.length) return false
    if (node.end || !node.next) { this.finishCall(script, 'completed'); return true }
    call.node = node.next
    this.appendCallNode(script, node.next)
    const next = script.nodes[node.next]
    if (next && next.end && !next.text) this.finishCall(script, 'completed')
    this.emit({ type: 'change' })
    this.persist()
    return true
  }

  choose(index: number): boolean {
    let script: PhoneScript | null = null
    let nodeId = ''
    let mode: 'call' | 'thread' = 'call'
    if (this.call) {
      script = this.resolve(this.call.scriptId)
      nodeId = this.call.node
    } else if (this.visible && this.screen === 'thread' && this.threadId) {
      const thread = this.data.threads[this.threadId]
      if (!thread?.scene) return false
      script = this.resolve(thread.scene.scriptId)
      nodeId = thread.scene.node
      mode = 'thread'
    }
    if (!script) return false
    const choice = script.nodes[nodeId]?.choices?.[index]
    if (!choice) return false
    if (choice.flag) this.data.flags.add(choice.flag)
    if (choice.effect) this.effect(choice.effect)
    if (mode === 'call' && this.call) {
      this.appendCallMessage('you', choice.label)
      this.call.node = choice.next
      this.appendCallNode(script, choice.next)
      const next = script.nodes[choice.next]
      if (next && next.end && !next.text) this.finishCall(script, 'completed')
    } else if (this.threadId) {
      const thread = this.thread(this.threadId)
      this.appendMessage(script.contact, 'you', choice.label, false)
      thread.scene = { scriptId: script.id, node: choice.next }
      this.deliverFrom(script, choice.next, thread)
    }
    this.emit({ type: 'change' })
    this.persist()
    return true
  }

  missionResult(contract: ContractKind, outcome: 'start' | 'complete' | 'fail', reason?: string) {
    if (!contracts.includes(contract)) return
    if (outcome === 'start') {
      if (contract === 'delivery') this.ensure('maren-route', 4)
      if (contract === 'race') this.ensure('tobias-call', 4)
      if (contract === 'heist') this.ensure('june-call', 4)
    } else if (outcome === 'complete') {
      if (contract === 'delivery') {
        this.ensure('maren-route', 0)
        this.ensure('tobias-call', 10)
        this.ensure('rae-thread', 40)
      }
      if (contract === 'race') this.ensure('june-call', 10)
      if (contract === 'heist') this.ensure(this.epilogueScript(), 8)
    } else {
      const id = `${contract}-fail`
      if (!this.data.played.has(id)) this.ensure(id, 6)
      if (reason) this.note(contract === 'delivery' ? 'maren' : contract === 'race' ? 'tobias' : 'june', reason)
    }
    this.emit({ type: 'change' })
    this.persist()
  }

  setNearby(ids: string[]) {
    const next = new Set(ids.filter(id => !!contactById(id)))
    if (next.size === this.nearbyIds.size && [...next].every(id => this.nearbyIds.has(id))) return
    this.nearbyIds = next
    this.emit({ type: 'change' })
  }

  save(): PhoneSave {
    const threads: PhoneSave['threads'] = {}
    for (const [id, thread] of Object.entries(this.data.threads)) {
      if (!contactById(id)) continue
      threads[id] = {
        messages: thread.messages.slice(-80).map(m => ({ ...m })),
        unread: Math.max(0, Math.trunc(thread.unread)),
        scene: thread.scene ? { ...thread.scene } : null,
      }
    }
    const liveScript = this.call && !this.call.ephemeral ? scripts[this.call.scriptId] : null
    return {
      version: 1,
      flags: [...this.data.flags],
      played: [...this.data.played],
      chapter: this.data.chapter,
      objective: this.data.objective,
      journal: this.data.journal.slice(0, 20).map(j => ({ ...j })),
      threads,
      declines: { ...this.data.declines },
      queue: this.queue.map(q => ({ ...q })),
      incoming: this.incoming ? { ...this.incoming } : null,
      call: liveScript && this.call
        ? { scriptId: this.call.scriptId, node: this.call.node, started: this.call.started, transcript: this.call.transcript.slice(-40).map(m => ({ ...m })) }
        : null,
      elapsed: this.elapsed,
    }
  }

  persist(): boolean {
    if (!this.storage) return false
    try {
      this.storage.setItem(this.saveKey, JSON.stringify(this.save()))
      return true
    } catch { return false }
  }

  load(value: unknown) {
    const save = this.validate(value)
    if (!save) return false
    this.hydrate(save)
    this.emit({ type: 'change' })
    return true
  }

  private read(): PhoneSave | null {
    if (!this.storage) return null
    try {
      const raw = this.storage.getItem(this.saveKey)
      return raw ? this.validate(JSON.parse(raw)) : null
    } catch { return null }
  }

  private validate(value: unknown): PhoneSave | null {
    if (!record(value) || value.version !== 1) return null
    const strList = (v: unknown) => Array.isArray(v) ? v.filter(x => typeof x === 'string') as string[] : []
    const threads: PhoneSave['threads'] = {}
    if (record(value.threads)) {
      for (const [id, raw] of Object.entries(value.threads)) {
        if (!contactById(id) || !record(raw)) continue
        const messages: PhoneMessage[] = Array.isArray(raw.messages)
          ? raw.messages.filter(record).map(m => ({
              id: typeof m.id === 'string' ? m.id : `m${Math.random()}`,
              from: (m.from === 'you' || m.from === 'note' ? m.from : 'them') as PhoneMessageFrom,
              text: typeof m.text === 'string' ? m.text.slice(0, 600) : '',
              at: typeof m.at === 'string' ? m.at : '',
              stamp: finite(m.stamp, 0, 0, 1e9),
            })).filter(m => m.text).slice(-80)
          : []
        const scene = record(raw.scene) && typeof raw.scene.scriptId === 'string' && typeof raw.scene.node === 'string'
          && scripts[raw.scene.scriptId]?.nodes[raw.scene.node]
          ? { scriptId: raw.scene.scriptId, node: raw.scene.node }
          : null
        threads[id] = { messages, unread: Math.trunc(finite(raw.unread, 0, 0, 999)), scene }
      }
    }
    const journal = Array.isArray(value.journal)
      ? value.journal.filter(record).map(j => ({
          title: typeof j.title === 'string' ? j.title.slice(0, 120) : '',
          text: typeof j.text === 'string' ? j.text.slice(0, 400) : '',
          at: typeof j.at === 'string' ? j.at : '',
        })).filter(j => j.title).slice(0, 20)
      : []
    const queue: PhoneSave['queue'] = Array.isArray(value.queue)
      ? value.queue.filter(record).filter(q => typeof q.scriptId === 'string' && !!scripts[q.scriptId]).map(q => ({
          scriptId: q.scriptId as string,
          left: finite(q.left, 8, 0, 600),
          ...(q.mode === 'thread' ? { mode: 'thread' as const } : {}),
          ...(typeof q.node === 'string' ? { node: q.node } : {}),
        }))
      : []
    const declines: Record<string, number> = {}
    if (record(value.declines)) {
      for (const [id, n] of Object.entries(value.declines)) declines[id] = Math.trunc(finite(n, 0, 0, 99))
    }
    const incoming = record(value.incoming) && typeof value.incoming.scriptId === 'string' && scripts[value.incoming.scriptId]?.kind === 'call'
      ? { scriptId: value.incoming.scriptId, left: finite(value.incoming.left, 8, 0, 60) }
      : null
    const call = record(value.call) && typeof value.call.scriptId === 'string' && typeof value.call.node === 'string'
      && scripts[value.call.scriptId]?.nodes[value.call.node]
      ? {
          scriptId: value.call.scriptId, node: value.call.node,
          started: finite(value.call.started, 0, 0, 1e9),
          transcript: Array.isArray(value.call.transcript)
            ? value.call.transcript.filter(record).map(m => ({
                id: typeof m.id === 'string' ? m.id : `m${Math.random()}`,
                from: (m.from === 'you' || m.from === 'note' ? m.from : 'them') as PhoneMessageFrom,
                text: typeof m.text === 'string' ? m.text.slice(0, 600) : '',
                at: typeof m.at === 'string' ? m.at : '',
                stamp: finite(m.stamp, 0, 0, 1e9),
              })).filter(m => m.text).slice(-40)
            : [],
        }
      : null
    return {
      version: 1,
      flags: strList(value.flags), played: strList(value.played),
      chapter: Math.trunc(finite(value.chapter, 0, 0, chapters.length - 1)),
      objective: typeof value.objective === 'string' ? value.objective.slice(0, 200) : null,
      journal, threads, declines, queue, incoming, call,
      elapsed: finite(value.elapsed, 0, 0, 1e9),
    }
  }

  private hydrate(save: PhoneSave) {
    this.data = {
      flags: new Set(save.flags), played: new Set(save.played), chapter: save.chapter, objective: save.objective,
      journal: save.journal.map(j => ({ ...j })), threads: {}, declines: { ...save.declines },
    }
    for (const [id, thread] of Object.entries(save.threads)) {
      this.data.threads[id] = { messages: thread.messages.map(m => ({ ...m })), unread: thread.unread, scene: thread.scene ? { ...thread.scene } : null }
    }
    this.queue = save.queue.map(q => ({ ...q }))
    this.elapsed = save.elapsed
    this.incoming = save.incoming ? { ...save.incoming } : null
    this.call = save.call ? { ...save.call, transcript: save.call.transcript.map(m => ({ ...m })), ephemeral: false } : null
    this.visible = false
    this.screen = 'home'
    this.threadId = null
    this.contactId = null
    this.nearbyIds.clear()
  }

  private screenValue(): PhoneScreen {
    if (this.incoming) return 'incoming'
    if (this.call) return this.visible ? 'call' : 'closed'
    return this.visible ? this.screen : 'closed'
  }

  private resolve(id: string): PhoneScript | null {
    return scripts[id] ?? this.dynamic.get(id) ?? null
  }

  private schedule(scriptId: string, left: number, mode?: 'thread', node?: string) {
    if (!scripts[scriptId] || this.data.played.has(scriptId)) return
    if (this.queue.some(q => q.scriptId === scriptId)) return
    this.queue.push({ scriptId, left: Math.max(0, left), ...(mode ? { mode } : {}), ...(node ? { node } : {}) })
  }

  private ensure(scriptId: string, left: number) {
    const script = scripts[scriptId]
    if (!script || this.data.played.has(scriptId)) return
    if (this.queue.some(q => q.scriptId === scriptId)) return
    if (this.data.threads[script.contact]?.scene) { this.schedule(scriptId, Math.max(12, left)); return }
    if (script.kind === 'call' && (this.call || this.incoming)) { this.schedule(scriptId, Math.max(12, left)); return }
    this.schedule(scriptId, left)
  }

  private queueThread(scriptId: string, left: number, node?: string) {
    if (this.queue.some(q => q.scriptId === scriptId)) return
    this.queue.push({ scriptId, left, mode: 'thread', ...(node ? { node } : {}) })
  }

  private trigger(scriptId: string, mode?: 'thread', node?: string) {
    const script = this.resolve(scriptId)
    if (!script) return
    if (!this.dynamic.has(scriptId) && this.data.played.has(scriptId)) return
    if (this.call || this.incoming || this.data.threads[script.contact]?.scene) {
      this.queueThread(scriptId, 8, node)
      return
    }
    if (mode === 'thread' || script.kind === 'thread') this.deliver(script, node ?? script.start)
    else this.ring(script)
  }

  private ring(script: PhoneScript) {
    this.incoming = { scriptId: script.id, left: this.ringLength }
    this.emit({ type: 'incoming', contact: this.contactView(script.contact), scriptId: script.id })
    this.emit({ type: 'change' })
    this.persist()
  }

  private startCall(script: PhoneScript, node: string, ephemeral: boolean) {
    this.visible = true
    this.incoming = null
    this.call = { scriptId: script.id, node, started: this.elapsed, transcript: [], ephemeral }
    this.appendCallNode(script, node)
    this.emit({ type: 'call-start', contact: this.contactView(script.contact) })
    this.emit({ type: 'change' })
    this.persist()
  }

  private appendCallNode(script: PhoneScript, nodeId: string) {
    const node = script.nodes[nodeId]
    if (!node) return
    for (const flag of nodeFlag(node)) this.data.flags.add(flag)
    if (node.effect) this.effect(node.effect)
    if (node.text) this.appendCallMessage(node.from ?? 'them', node.text)
  }

  private appendCallMessage(from: PhoneMessageFrom, text: string) {
    if (!this.call) return
    this.call.transcript.push({ id: `c${this.sequence++}`, from, text, at: this.clock(), stamp: this.elapsed })
    if (this.call.transcript.length > 40) this.call.transcript.splice(0, this.call.transcript.length - 40)
  }

  private finishCall(script: PhoneScript, outcome: CallOutcome) {
    const call = this.call
    if (!call) return
    const duration = Math.max(0, this.elapsed - call.started)
    this.call = null
    if (!call.ephemeral) this.completeScript(script)
    this.note(script.contact, `Call · ${this.duration(duration)}`)
    this.emit({ type: 'call-end', contact: this.contactView(script.contact), outcome, duration })
    this.emit({ type: 'change' })
    this.persist()
  }

  private missed() {
    const pending = this.incoming
    if (!pending) return
    const script = this.resolve(pending.scriptId)
    this.incoming = null
    if (script) {
      this.note(script.contact, `Missed call · ${this.clock()}`)
      this.queueThread(script.id, 5, script.start)
      this.emit({ type: 'call-end', contact: this.contactView(script.contact), outcome: 'missed', duration: 0 })
    }
    this.emit({ type: 'change' })
    this.persist()
  }

  private deliver(script: PhoneScript, start: string) {
    const thread = this.thread(script.contact)
    thread.scene = { scriptId: script.id, node: start }
    this.deliverFrom(script, start, thread)
  }

  private deliverFrom(script: PhoneScript, start: string, thread: ThreadData) {
    let nodeId = start
    for (let guard = 0; guard < 100; guard++) {
      const node = script.nodes[nodeId]
      if (!node) break
      for (const flag of nodeFlag(node)) this.data.flags.add(flag)
      if (node.text) this.appendMessage(script.contact, node.from ?? 'them', node.text)
      if (node.effect) this.effect(node.effect)
      if (node.choices?.length) {
        thread.scene = { scriptId: script.id, node: nodeId }
        this.emit({ type: 'change' })
        this.persist()
        return
      }
      if (node.end || !node.next) {
        thread.scene = null
        this.completeScript(script)
        this.emit({ type: 'change' })
        this.persist()
        return
      }
      nodeId = node.next
    }
    thread.scene = { scriptId: script.id, node: nodeId }
  }

  private completeScript(script: PhoneScript) {
    if (this.data.played.has(script.id)) return
    this.data.played.add(script.id)
    const complete = script.complete
    if (!complete) return
    for (const flag of complete.flags ?? []) this.data.flags.add(flag)
    if (complete.effect) this.effect(complete.effect)
    if (typeof complete.chapter === 'number') this.data.chapter = complete.chapter
    if (Object.prototype.hasOwnProperty.call(complete, 'objective')) this.data.objective = complete.objective ?? null
    if (complete.summary) {
      this.data.journal.unshift({ title: script.title, text: complete.summary, at: this.clock() })
      if (this.data.journal.length > 20) this.data.journal.length = 20
    }
    if (script.id === 'intro-call') this.schedule('maren-route', 8)
    if (script.id === 'june-call') this.schedule('unknown-thread', 14)
    if (typeof complete.chapter === 'number') {
      const chapter = chapters.find(c => c.number === this.data.chapter) ?? chapters[0]
      this.emit({ type: 'story', chapter: chapter.number, title: chapter.title, objective: this.data.objective })
    }
  }

  private effect(id: string) {
    this.emit({ type: 'effect', id })
  }

  private appendMessage(contactId: ContactId, from: PhoneMessageFrom, text: string, countUnread = true) {
    const thread = this.thread(contactId)
    const message: PhoneMessage = { id: `m${this.sequence++}`, from, text, at: this.clock(), stamp: this.elapsed }
    thread.messages.push(message)
    if (thread.messages.length > 80) thread.messages.splice(0, thread.messages.length - 80)
    if (countUnread && !(this.visible && this.screen === 'thread' && this.threadId === contactId)) thread.unread++
    this.emit({ type: 'message', contact: this.contactView(contactId), text, unread: thread.unread })
  }

  private note(contactId: ContactId, text: string) {
    this.appendMessage(contactId, 'note', text)
  }

  private thread(id: string): ThreadData {
    this.data.threads[id] ??= { messages: [], unread: 0, scene: null }
    return this.data.threads[id]
  }

  private contactView(id: string): PhoneContactView {
    const contact = contactById(id)
    if (!contact) {
      const fallback: PhoneContact = {
        id: id as ContactId, name: 'Unknown contact', role: 'Unlisted', initials: '??', tone: '#c9c2a8',
        note: '', callable: false, checkin: 'No answer.',
      }
      return { ...fallback, unlocked: false, nearby: false, callableNow: false }
    }
    const unlocked = !contact.unlock || this.data.flags.has(contact.unlock)
    const reveal = contact.reveal && this.data.flags.has(contact.reveal.flag) ? contact.reveal : null
    return {
      ...contact,
      name: reveal?.name ?? contact.name,
      role: reveal?.role ?? contact.role,
      initials: reveal?.initials ?? contact.initials,
      unlocked,
      nearby: this.nearbyIds.has(id),
      callableNow: contact.callable && (!contact.callableWhen || this.data.flags.has(contact.callableWhen)),
    }
  }

  private contactsView(): PhoneContactView[] {
    return contacts.map(c => this.contactView(c.id)).filter(c => c.unlocked)
  }

  private epilogueScript() {
    if (this.data.flags.has('penn.trust')) return 'epilogue-penn'
    if (this.data.flags.has('closing.june')) return 'epilogue-june'
    return 'epilogue-maren'
  }

  private clock() {
    const minutes = ((Math.floor(this.hour * 60) % 1440) + 1440) % 1440
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  }

  private duration(seconds: number) {
    const s = Math.max(0, Math.round(seconds))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }

  private emit(event: PhoneEvent) {
    for (const listener of this.listeners) {
      try { listener(event) } catch { /* a UI listener must never break the simulation */ }
    }
  }
}
