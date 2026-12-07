import {CrewSession, type CoopMessage, type CoopTransport} from '../systems/coop'
import {DETOUR_STORY_IDS, type DetourStoryId} from '../systems/detour/storyCatalog'
import type {OnlineStoryBridge} from './bridge'
import {
  STORY_ACTS, STORY_LEADS, type ServerMessage, type StoryAct, type StoryLead,
  type StoryOff, type StoryPose, type StorySnapshot, type StoryWire,
} from './protocol'
import type {OnlineSession} from './session'
import {bucket, take, type Bucket} from './tokenBucket'

type Relay = Extract<ServerMessage, {t: 'story'}>
type StoryIntent = {act: Omit<StoryAct, 's'>; pose: StoryPose | null}
type StoryDraft = Omit<StorySnapshot, 's'> | Omit<StoryOff, 's'>
export type MissionAct = 'arrive' | 'talk' | 'choose' | 'ready'
export type StoryLinkView = {snapshot: StorySnapshot | null; lead: StoryLead | null; paused: boolean}

/** Uses the crew transport seam alongside Lantern Relay, with only validated story data. */
class StorySocketTransport implements CoopTransport<StoryIntent> {
  private inbox: CoopMessage<StoryIntent>[] = []
  constructor(private readonly sender: (m: StoryWire) => boolean) {}

  send(m: CoopMessage<StoryIntent>) {
    if (m.type === 'intent') return this.sender({...m.intent.act, s: m.seq})
    const story = m.snapshot.world.story as StoryDraft | undefined
    return !!story && this.sender({...story, s: m.seq})
  }

  deliver({p, m, q}: Relay) {
    if (this.inbox.length >= 64) return
    const from = String(p), seq = m.s
    if (m.k === 'act') {
      const pose = q ? {x: q[0] / 100, z: q[1] / 100, k: q[2]} : null
      this.inbox.push({type: 'intent', from, seq, intent: {act: m, pose}})
    } else {
      this.inbox.push({type: 'snapshot', from, seq, snapshot: {version: 1, tick: 0, crew: [], world: {story: m}}})
    }
  }

  receive() { const batch = this.inbox; this.inbox = []; return batch }
  forget(pid: number) { const from = String(pid); this.inbox = this.inbox.filter(m => m.from !== from) }
  clear() { this.inbox = [] }
  close() { this.clear() }
}

const HOST_ACT_RATE = {capacity: 4, perSecond: 4}
const SNAP_INTERVAL = .35
const RESEND_SECONDS = 2
const CLAIM_TIMEOUT_MS = 8_000

export class StoryLink {
  private readonly transport: StorySocketTransport
  private readonly crew: CrewSession<StoryIntent>
  private host = 0
  private run = 0
  private guest: {pid: number; lead: StoryLead} | null = null
  private remote: StorySnapshot | null = null
  private local: StorySnapshot | null = null
  private paused: StorySnapshot | null = null
  private role: StoryLead | null = null
  private requested: {run: number; lead: StoryLead; at: number} | null = null
  private sendClock = RESEND_SECONDS
  private sentState = ''
  private needsSnapshot = false
  private busy = false
  private closed = false
  private acts = new Map<number, Bucket>()
  private lastAction: {key: string; at: number} | null = null
  private mirroring: Promise<void> | null = null
  private nextMirror: {snapshot: StorySnapshot; lead: StoryLead} | null = null

  constructor(private readonly session: OnlineSession, private readonly game: OnlineStoryBridge,
    private readonly sendPose: () => void, private readonly changed: () => void = () => {}) {
    this.transport = new StorySocketTransport(m => session.sendStory(m))
    this.crew = new CrewSession(this.transport)
  }

  view(): StoryLinkView {
    return {snapshot: this.local ?? this.remote ?? this.paused, lead: this.role, paused: !!this.paused}
  }

  async start(index: number, recover = false) {
    const snapshot = recover ? this.paused : null
    const id: DetourStoryId | undefined = DETOUR_STORY_IDS[snapshot?.j ?? index]
    if (!id || (recover && !snapshot) || this.busy || this.closed || !this.session.isHost || !this.session.open) return false
    this.busy = true
    try {
      // Finish detaching the old guest mirror before a promoted host opens its own run.
      await this.mirroring
      if (this.closed || !this.session.isHost || !this.session.open) return false
      await this.game.start(id, snapshot ?? undefined)
      if (this.closed || !this.session.isHost || !this.session.open) {
        this.game.close()
        return false
      }
      if (!this.game.snapshot()) return false
      this.run = snapshot?.run ?? (crypto.getRandomValues(new Uint32Array(1))[0] % 2 ** 31 + 1)
      this.paused = null
      this.sendClock = RESEND_SECONDS
      this.sentState = ''
      this.needsSnapshot = true
      this.publish(0)
      this.changed()
      return true
    } finally { this.busy = false }
  }

  private stopMirror() {
    this.nextMirror = null
    if (this.role && !this.mirroring) this.game.close()
    this.role = null
  }

  stopSharing() {
    if (!this.run) return
    this.crew.sendSnapshot(String(this.session.you), {story: {k: 'off', run: this.run}})
    this.run = 0
    this.local = null
    this.removeGuest()
    this.game.close()
    this.changed()
  }

  close() {
    this.closed = true
    this.requested = null
    this.stopMirror()
    this.removeGuest()
    if (this.run) this.game.close()
    this.transport.close()
  }

  joined() { this.needsSnapshot = true }

  welcomed() {
    this.transport.clear()
    this.syncHost()
    // A host may have missed a leave and a reused seat while reconnecting. Ask the guest to
    // claim again against the new roster instead of applying acts to the old occupant.
    if (this.session.isHost) this.removeGuest()
    this.needsSnapshot = true
  }

  left(pid: number, pose?: StoryPose) {
    this.transport.forget(pid)
    this.acts.delete(pid)
    this.crew.leave(String(pid))
    if (pid === this.guest?.pid) this.removeGuest(pose)
  }

  private removeGuest(pose?: StoryPose) {
    if (!this.guest) return
    this.crew.leave(String(this.guest.pid))
    this.guest = null
    this.game.peer(null, pose)
    this.needsSnapshot = true
  }

  private syncHost() {
    const current = this.session.host
    if (this.host === current) return
    if (this.host && this.remote) {
      this.paused = this.remote
      this.remote = null
      this.stopMirror()
    }
    this.requested = null
    if (!this.session.isHost && this.run) {
      this.run = 0
      this.local = null
      this.removeGuest()
      this.game.close()
    }
    this.host = current
    this.changed()
  }

  deliver(message: Relay) { this.transport.deliver(message) }

  tick(dt: number) {
    this.syncHost()
    for (const m of this.crew.transport.receive()) {
      const pid = Number(m.from)
      if (m.type === 'intent') {
        if (this.session.isHost) this.onIntent(pid, m.seq, m.intent)
      } else if (!this.session.isHost && pid === this.host) {
        this.onSnapshot(m.snapshot.world.story as StorySnapshot | StoryOff)
      }
    }
    if (this.session.isHost) this.publish(dt)
  }

  private publish(dt: number) {
    if (!this.run) return
    const body = this.game.snapshot()
    if (!body) { if (this.local) this.stopSharing(); return }
    this.sendClock += dt
    const seat: [number, number] = !this.guest ? [0, 0] : this.guest.lead === 'raul'
      ? [this.guest.pid, this.session.you] : [this.session.you, this.guest.pid]
    const story: StorySnapshot = {...body, k: 'snap', s: 0, run: this.run, seat}
    this.local = story
    if (this.sendClock < SNAP_INTERVAL || !this.session.players.size) return
    const key = JSON.stringify({...story, tm: 0})
    if (!this.needsSnapshot && key === this.sentState && this.sendClock < RESEND_SECONDS) return
    if (this.crew.sendSnapshot(String(this.session.you), {story})) {
      this.sendClock = 0
      this.sentState = key
      this.needsSnapshot = false
    }
  }

  private onSnapshot(story: StorySnapshot | StoryOff) {
    if (story.k === 'off') {
      if (story.run !== (this.remote ?? this.paused)?.run) return
      this.remote = this.paused = null
      this.requested = null
      this.stopMirror()
      this.changed()
      return
    }
    if (this.remote?.run === story.run && this.remote.s >= story.s) return
    const sameRun = this.remote?.run === story.run
    this.remote = story
    this.paused = null
    const seat = story.seat.indexOf(this.session.you)
    const lead: StoryLead | undefined = STORY_LEADS[seat]
    const requested = this.requested
    const validClaim = requested?.run === story.run && performance.now() - requested.at < CLAIM_TIMEOUT_MS
    const accepted = lead && story.seat.includes(this.host) && (
      (sameRun && this.role === lead) || (validClaim && requested.lead === lead))
    if (accepted) {
      this.requested = null
      this.role = lead
      this.nextMirror = {snapshot: story, lead}
      this.beginMirror()
    } else {
      if (!validClaim || story.seat.some(pid => pid !== 0)) this.requested = null
      this.stopMirror()
    }
    this.changed()
  }

  private beginMirror() {
    if (this.mirroring) return
    this.mirroring = this.applyMirrors().finally(() => {
      this.mirroring = null
      if (this.nextMirror) this.beginMirror()
    })
  }

  private async applyMirrors() {
    try {
      while (this.nextMirror) {
        const {snapshot, lead} = this.nextMirror
        this.nextMirror = null
        await this.game.mirror(snapshot, lead)
      }
    } catch {
      this.release()
      this.stopMirror()
    } finally { if (!this.role) this.game.close() }
  }

  private onIntent(pid: number, s: number, {act, pose}: StoryIntent) {
    const body = this.game.snapshot()
    const member = this.session.players.get(pid)
    if (!body || !member || act.run !== this.run || act.j !== body.j) return
    const now = performance.now()
    const rate = this.acts.get(pid) ?? bucket(HOST_ACT_RATE, now)
    this.acts.set(pid, rate)
    if (!take(rate, HOST_ACT_RATE, now)) return
    const kind = STORY_ACTS[act.a]
    if (kind === 'seat') {
      const lead = STORY_LEADS[act.ld ?? -1]
      if (this.guest || !lead) return
      this.guest = {pid, lead}
      this.crew.join({id: String(pid), name: member.name, seat: 'remote', ready: true})
      this.game.peer(lead, pose ?? undefined)
      this.needsSnapshot = true
      return
    }
    if (pid !== this.guest?.pid) return
    if (kind === 'release') { this.removeGuest(pose ?? undefined); return }
    if (kind && act.mi === body.mi) this.game.act(this.guest.lead, {...act, s}, pose)
  }

  private sendAct(action: typeof STORY_ACTS[number], step: number, extra: {c?: number; ld?: number} = {}) {
    const story = this.remote
    if (!story || this.session.isHost || this.paused || !this.session.open) return false
    if (!Number.isInteger(step) || step < 0 || step > 65535) return false
    return this.crew.sendIntent(String(this.session.you), {
      act: {k: 'act', a: STORY_ACTS.indexOf(action), run: story.run, j: story.j, mi: story.mi, st: step, ...extra}, pose: null,
    }) === true
  }

  claim(lead: number) {
    const role = STORY_LEADS[lead], story = this.remote
    if (!role || !story || story.seat.some(p => p !== 0) || !this.sendAct('seat', 0, {ld: lead})) return false
    this.requested = {run: story.run, lead: role, at: performance.now()}
    return true
  }

  release() {
    if (!this.role) return false
    const sent = this.sendAct('release', 0)
    this.requested = null
    this.stopMirror()
    this.changed()
    return sent
  }

  act(action: MissionAct, step: number, choice?: number) {
    if (!this.role || !this.remote) return false
    if (action === 'choose' && (choice === undefined || !Number.isInteger(choice) || choice < 0 || choice > 3)) return false
    const now = performance.now(), key = `${this.remote.run}/${this.remote.mi}/${step}/${action}/${choice ?? ''}`
    if (this.lastAction?.key === key && now - this.lastAction.at < 600) return false
    this.sendPose()
    const sent = this.sendAct(action, step, choice === undefined ? {} : {c: choice})
    if (sent) this.lastAction = {key, at: now}
    return sent
  }
}
