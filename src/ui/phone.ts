/**
 * DOM overlay for the field phone. Mounts itself under `document.body` unless a
 * parent is supplied. While closed, an incoming ring renders as a small alert
 * card that does not capture keys or pointer events; opening the phone switches
 * to the full modal with tap, swipe and keyboard navigation.
 *
 *   const ui = new PhoneUI(phone, { onVisibilityChange: v => pause(v) })
 *   ui.el / ui.toggle() / ui.handleKey(event) / ui.destroy()
 */
import './phone.css'
import type { Phone, PhoneContactView, PhoneEvent, PhoneState } from '../systems/phone'
import { streetJobCategory, streetJobPayout, streetJobStatus, streetJobValue, type StreetJobCard } from './streetJobCards'

export interface PhoneUIOptions {
  parent?: HTMLElement
  bindKeys?: boolean
  onVisibilityChange?: (visible: boolean) => void
  apps?: readonly FieldPhoneApp[]
}

export interface FieldAppMessage {
  readonly id: string
  readonly kind: 'call' | 'text'
  readonly sender: string
  readonly text: string
  readonly label?: string
}

export interface FieldPhoneApp {
  readonly id: string
  readonly code: string
  readonly title: string
  readonly description: string
  view(): {
    page?: string
    headline: string
    lines: readonly string[]
    image?: string
    choices: readonly { id: string; label: string; disabled?: boolean }[]
    jobs?: readonly StreetJobCard[]
    messages?: readonly FieldAppMessage[]
  }
  act(id: string): void
}

const esc = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const avatar = (contact: PhoneContactView, size = '') =>
  `<span class="oz-phone-avatar${size ? ' ' + size : ''}" style="--ph-tone:${esc(contact.tone)}" aria-hidden="true">${esc(contact.initials)}</span>`

export class PhoneUI {
  readonly el: HTMLElement
  private readonly phone: Phone
  private readonly options: PhoneUIOptions
  private shell: HTMLElement
  private live: HTMLElement
  private unsubscribe: () => void
  private timer: number
  private lastVisible = false
  private lastFocus = ''
  private renderedPage = ''
  private returnFocus: HTMLElement | null = null
  private swipe: { x: number; y: number; id: number } | null = null
  private tap: { x: number; y: number; id: number; button: HTMLButtonElement } | null = null
  private suppressTouchClickUntil = 0
  private swiped = false
  private activeApp?: FieldPhoneApp

  /** Jump straight to a field app page (used by walk-in venues). */
  openApp(id: string) {
    this.activeApp = this.options.apps?.find(app => app.id === id)
    this.render()
  }

  constructor(phone: Phone, options: PhoneUIOptions = {}) {
    this.phone = phone
    this.options = options
    this.el = document.createElement('div')
    this.el.className = 'oz-phone'
    this.el.hidden = true
    this.el.innerHTML = `<div class="oz-phone-backdrop" data-phone="close"></div><section class="oz-phone-shell" role="dialog" aria-modal="true" aria-label="Field phone" tabindex="-1"></section><p class="oz-phone-live" role="status" aria-live="assertive" aria-atomic="true"></p>`
    this.shell = this.el.querySelector('.oz-phone-shell') as HTMLElement
    this.live = this.el.querySelector('.oz-phone-live') as HTMLElement
    this.unsubscribe = phone.subscribe(event => this.event(event))
    this.el.addEventListener('click', this.click)
    this.el.addEventListener('pointerdown', this.pointerdown)
    this.el.addEventListener('pointerup', this.pointerup)
    this.el.addEventListener('pointercancel', this.pointercancel)
    if (options.bindKeys !== false) window.addEventListener('keydown', this.keydown, true)
    this.timer = window.setInterval(() => this.tick(), 500)
    ;(options.parent ?? document.body).appendChild(this.el)
    this.render()
  }

  get visible(): boolean {
    return !this.el.hidden && this.phone.isOpen
  }

  get alerting(): boolean {
    return !this.el.hidden && !this.phone.isOpen
  }

  mount(parent: HTMLElement = this.options.parent ?? document.body) {
    if (this.el.parentElement !== parent) parent.appendChild(this.el)
    this.render()
  }

  destroy() {
    this.unsubscribe()
    window.removeEventListener('keydown', this.keydown, true)
    window.clearInterval(this.timer)
    this.el.remove()
  }

  toggle() {
    this.phone.toggle()
  }

  refresh() { if (this.phone.isOpen) this.render() }

  handleKey(event: KeyboardEvent): boolean {
    if (!this.phone.isOpen) return false
    const state = this.phone.state
    if (state.screen === 'closed') return false
    const key = event.key
    if (key === 'Tab') { this.moveFocus(event.shiftKey ? -1 : 1); return true }
    if (key === 'Escape' || key === 'Backspace') { this.escape(); return true }
    if (key.toLowerCase() === 'u' || key.toLowerCase() === 'p') { this.phone.close(); return true }
    if (state.screen === 'incoming') {
      if (key === 'Enter') {
        if (this.focusedButton()) return false
        this.phone.answer(); return true
      }
      if (key === 'Delete' || key.toLowerCase() === 'd') { this.phone.decline(); return true }
      return false
    }
    if (state.screen === 'call') {
      if (key === 'Enter') {
        if (state.call?.choices.length) { this.phone.choose(0); return true }
        if (this.focusedButton()) return false
        this.phone.advance(); return true
      }
      if (/^[1-9]$/.test(key) && state.call?.choices.length) {
        this.phone.choose(Number(key) - 1); return true
      }
      return false
    }
    if (/^[1-9]$/.test(key) && state.screen === 'thread' && state.threadChoices.length) {
      this.phone.choose(Number(key) - 1); return true
    }
    if (key === 'Enter' && state.screen === 'thread' && state.threadChoices.length && !this.focusedButton()) {
      this.phone.choose(0); return true
    }
    if (key.startsWith('Arrow')) {
      this.moveFocus(key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1)
      return true
    }
    return false
  }

  private event(event: PhoneEvent) {
    if (event.type === 'incoming') {
      this.live.textContent = `Incoming call from ${event.contact.name}. Press Enter to answer, Backspace to decline.`
    } else if (event.type === 'call-start') {
      this.live.textContent = `Call connected with ${event.contact.name}.`
    } else if (event.type === 'call-end') {
      this.live.textContent = `Call with ${event.contact.name} ended.`
    } else if (event.type === 'message' && !this.visible) {
      this.live.textContent = `New message from ${event.contact.name}.`
    }
    this.render()
  }

  private render() {
    const state = this.phone.state
    const shown = state.screen !== 'closed'
    const alert = shown && state.screen === 'incoming' && !this.phone.isOpen
    this.el.hidden = !shown
    this.el.classList.toggle('alert', alert)
    if (!shown) {
      this.activeApp = undefined
      this.renderedPage = ''
      if (this.lastVisible) {
        this.lastVisible = false
        this.live.textContent = ''
        this.options.onVisibilityChange?.(false)
        const target = this.returnFocus
        this.returnFocus = null
        if (target?.isConnected) target.focus({ preventScroll: true })
      }
      return
    }
    if (alert) {
      this.renderedPage = ''
      if (this.lastVisible) {
        this.lastVisible = false
        this.options.onVisibilityChange?.(false)
      }
      this.shell.setAttribute('role', 'region')
      this.shell.removeAttribute('aria-modal')
      this.shell.innerHTML = this.alert(state)
      return
    }
    this.shell.setAttribute('role', 'dialog')
    this.shell.setAttribute('aria-modal', 'true')
    if (!this.lastVisible) {
      this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      this.lastVisible = true
      this.options.onVisibilityChange?.(true)
    }
    const active = document.activeElement
    if (active instanceof HTMLElement && this.shell.contains(active) && active.dataset.focus) this.lastFocus = active.dataset.focus
    const app = state.screen === 'home' ? this.activeApp : undefined
    const appView = app?.view()
    const detail = app?.id ?? state.thread?.id ?? state.contact?.id
    const page = `${state.screen}:${detail ?? ''}${appView?.page ? `:${appView.page}` : ''}`
    const scrollTop = page === this.renderedPage
      ? this.shell.querySelector<HTMLElement>('.oz-phone-screen')?.scrollTop : undefined
    this.renderedPage = page
    this.shell.innerHTML = this.frame(state, app, appView)
    const scroll = this.shell.querySelector<HTMLElement>('.oz-phone-screen')
    if (scroll && scrollTop !== undefined) scroll.scrollTop = scrollTop
    const keep = this.lastFocus ? this.shell.querySelector<HTMLElement>(`[data-focus="${CSS.escape(this.lastFocus)}"]:not([disabled])`) : null
    const jobMap = this.lastFocus.startsWith('job-start-')
      ? this.shell.querySelector<HTMLElement>(`[data-focus="job-map-${CSS.escape(this.lastFocus.slice(10))}"]`)
      : null
    const target = keep ?? jobMap ?? this.shell.querySelector<HTMLElement>('[data-autofocus]') ?? this.shell.querySelector<HTMLElement>('button:not([disabled])') ?? this.shell
    target.focus({ preventScroll: true })
    if (target === jobMap) target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (target.dataset.focus) this.lastFocus = target.dataset.focus
  }

  private alert(state: PhoneState): string {
    const incoming = state.incoming
    if (!incoming) return ''
    return `<button type="button" class="oz-phone-alertcard" data-phone="open" data-focus="alert">
      ${avatar(incoming.contact)}
      <span><small>INCOMING CALL</small><b>${esc(incoming.contact.name)}</b><em>${esc(incoming.contact.role)}</em></span>
      <span class="oz-phone-alertcta">Open phone</span>
    </button>`
  }

  private frame(state: PhoneState, app?: FieldPhoneApp, appView?: ReturnType<FieldPhoneApp['view']>): string {
    const inCall = state.screen === 'incoming' || state.screen === 'call'
    const status = `<header class="oz-phone-status">
        <span class="oz-phone-clock" data-phone-clock>${state.clock}</span>
        <span class="oz-phone-carrier">OZARK WIRELESS</span>
        <button type="button" class="oz-phone-close" data-phone="close" data-focus="close" aria-label="Put phone away">×</button>
      </header>`
    const body = state.screen === 'incoming' ? this.incoming(state)
      : state.screen === 'call' ? this.call(state)
      : state.screen === 'messages' ? this.messages(state)
      : state.screen === 'thread' ? this.thread(state)
      : state.screen === 'contacts' ? this.contacts(state)
      : state.screen === 'contact' ? this.contact(state)
      : state.screen === 'journal' ? this.journal(state)
      : app && appView ? this.appPage(app, appView) : this.home(state)
    return `${status}<main class="oz-phone-screen" data-phone-swipe>${body}</main>${inCall ? '' : this.dock(state)}`
  }

  private home(state: PhoneState): string {
    const objective = state.story.objective
    return `<section class="oz-phone-home" aria-label="Phone home">
      <div class="oz-phone-homehead"><span>FIELD PHONE</span><b>${state.unread ? `${state.unread} new` : 'Ready'}</b></div>
      <div class="oz-phone-apps" role="group" aria-label="Applications">
        <button type="button" class="oz-phone-app" data-phone="screen:messages" data-focus="app-messages" data-autofocus>
          <span class="oz-phone-appcode" aria-hidden="true">MSG</span><b>Messages</b><small>${state.unread ? `${state.unread} unread` : 'Inbox'}</small>
        </button>
        <button type="button" class="oz-phone-app" data-phone="screen:contacts" data-focus="app-contacts">
          <span class="oz-phone-appcode" aria-hidden="true">IDX</span><b>Contacts</b><small>${state.contacts.length} names</small>
        </button>
        <button type="button" class="oz-phone-app" data-phone="screen:journal" data-focus="app-journal">
          <span class="oz-phone-appcode" aria-hidden="true">LOG</span><b>Field notes</b><small>${esc(state.story.title)}</small>
        </button>
        ${(this.options.apps ?? []).map(app => `<button type="button" class="oz-phone-app" data-phone="app:${esc(app.id)}" data-focus="app-${esc(app.id)}">
          <span class="oz-phone-appcode" aria-hidden="true">${esc(app.code)}</span><b>${esc(app.title)}</b><small>${esc(app.description)}</small></button>`).join('')}
      </div>
      <button type="button" class="oz-phone-dispatch" data-phone="screen:journal" data-focus="dispatch">
        <small>DISPATCH · CH. 0${state.story.chapter}</small>
        <b>${esc(state.story.title)}</b>
        <span>${esc(objective ?? (state.story.complete ? 'All dispatches closed.' : state.story.summary))}</span>
      </button>
      <p class="oz-phone-hint">Swipe or use arrow keys. Tap a card to open.</p>
    </section>`
  }

  private appPage(app: FieldPhoneApp, {page, headline, lines, image, choices, jobs, messages}: ReturnType<FieldPhoneApp['view']>) {
    return `${this.head(app.title, app.code)}
      <section class="oz-phone-chapter"><h2>${esc(headline)}</h2>
        ${lines.map(line => `<p>${esc(line)}</p>`).join('')}
        ${image?.startsWith('data:image/jpeg;base64,') ? `<img class="oz-phone-photo" src="${esc(image)}" alt="Latest in-game photograph">` : ''}
        ${choices.length ? `<div class="oz-phone-contactactions">${choices.map((choice, index) => `<button type="button" class="oz-phone-action"
          data-phone="app-action:${esc(choice.id)}" data-focus="app-action-${esc(choice.id)}"${choice.disabled ? ' disabled' : ''}${page && index === 0 ? ' data-autofocus' : ''}>${esc(choice.label)}</button>`).join('')}</div>` : ''}
      </section>${messages?.length ? this.appInbox(messages) : ''}${jobs?.length ? this.streetJobs(jobs) : ''}`
  }

  private appInbox(messages: readonly FieldAppMessage[]) {
    return `<section class="oz-phone-app-inbox" aria-label="Story inbox">
      <h3>Story inbox</h3>
      <ul role="list">${messages.map(message => {
        const kind = message.kind === 'call' ? 'Call' : 'Text'
        return `<li data-app-message="${esc(message.id)}" data-kind="${kind.toLowerCase()}">
          <div><strong>${esc(message.sender)}</strong><small>${esc(message.label ?? kind)}</small></div>
          <p>${esc(message.text)}</p>
        </li>`
      }).join('')}</ul>
    </section>`
  }

  private streetJobs(jobs: readonly StreetJobCard[]) {
    return `<section class="oz-phone-jobs" aria-label="Side jobs">
      ${jobs.map(job => {
        const id = esc(job.id), name = esc(job.name), value = streetJobValue(job)
        return `<article class="oz-phone-job" data-status="${job.status}">
          <div class="oz-phone-job-heading"><small>${streetJobCategory[job.category]}</small><span>${streetJobStatus[job.status]}</span></div>
          <h3>${name}</h3>
          <p>${esc(job.description)}</p>
          ${job.progress ? `<p class="oz-phone-job-progress">${esc(job.progress)}</p>` : ''}
          <div class="oz-phone-job-value"><strong>${streetJobPayout(job)}</strong>${value ? `<span>${value}</span>` : ''}</div>
          <div class="oz-phone-job-actions">
            ${job.status === 'available' ? `<button type="button" class="oz-phone-action" data-phone="app-action:start:${id}" data-focus="job-start-${id}" aria-label="Start ${name}">Start</button>` : ''}
            <button type="button" class="oz-phone-action" data-phone="app-action:map:${id}" data-focus="job-map-${id}" aria-label="Show ${name} on map">Show on map</button>
          </div>
        </article>`
      }).join('')}
    </section>`
  }

  private messages(state: PhoneState): string {
    const list = state.threads.length
      ? `<div class="oz-phone-list" role="list">${state.threads.map(thread => `
          <button type="button" role="listitem" class="oz-phone-threadrow" data-phone="thread:${thread.id}" data-focus="thread-${thread.id}">
            ${avatar(thread.contact)}
            <span class="oz-phone-rowtext"><b>${esc(thread.contact.name)}</b><small>${esc(thread.preview)}</small></span>
            <span class="oz-phone-rowmeta"><time>${esc(thread.at)}</time>${thread.unread ? `<i aria-label="${thread.unread} unread">${thread.unread}</i>` : ''}${thread.waiting ? '<em aria-label="Waiting on your reply">•</em>' : ''}</span>
          </button>`).join('')}</div>`
      : `<div class="oz-phone-empty"><b>No messages yet</b><p>Dispatch will find you. Keep the phone close.</p></div>`
    return `${this.head('Messages', state.unread ? `${state.unread} unread` : 'Inbox')}${list}`
  }

  private thread(state: PhoneState): string {
    const thread = state.thread
    if (!thread) return this.head('Messages', '')
    const contact = thread.contact
    const messages = thread.messages.length
      ? thread.messages.map(m => `<div class="oz-phone-bubble ${m.from}" data-msg="${esc(m.id)}">${m.from === 'note' ? `<em>${esc(m.text)}</em>` : esc(m.text)}</div>`).join('')
      : `<p class="oz-phone-emptyline">No messages in this thread yet.</p>`
    const replies = state.threadChoices.length
      ? `<div class="oz-phone-replies" role="group" aria-label="Reply options">${state.threadChoices.map((c, i) => `<button type="button" class="oz-phone-reply" data-phone="choice:${i}" data-focus="choice-${i}"${i === 0 ? ' data-autofocus' : ''}><i aria-hidden="true">${i + 1}</i>${esc(c.label)}</button>`).join('')}</div>`
      : ''
    return `<header class="oz-phone-head">
        <button type="button" class="oz-phone-back" data-phone="back" data-focus="back" aria-label="Back to messages">‹</button>
        <div><small>MESSAGE THREAD</small><h2>${esc(contact.name)}</h2><p>${esc(contact.role)}</p></div>
        <button type="button" class="oz-phone-iconbtn" data-phone="call:${contact.id}" data-focus="contact-call" ${contact.callableNow ? '' : 'disabled'} aria-label="Call ${esc(contact.name)}">CALL</button>
      </header>
      <div class="oz-phone-threadlog" role="log" aria-label="Conversation with ${esc(contact.name)}">${messages}${replies}</div>
      <p class="oz-phone-hint">${state.threadChoices.length ? 'Choose a reply. Number keys work.' : thread.waiting ? 'Waiting on the next message.' : 'Swipe right to leave the thread.'}</p>`
  }

  private contacts(state: PhoneState): string {
    const rows = state.contacts.map(contact => `
      <button type="button" role="listitem" class="oz-phone-contactrow" data-phone="contact:${contact.id}" data-focus="contact-${contact.id}">
        ${avatar(contact)}
        <span class="oz-phone-rowtext"><b>${esc(contact.name)}</b><small>${esc(contact.role)}</small></span>
        ${contact.nearby ? '<em class="oz-phone-near">Nearby</em>' : ''}
      </button>`).join('')
    return `${this.head('Contacts', `${state.contacts.length} names`)}<div class="oz-phone-list" role="list">${rows}</div><p class="oz-phone-hint">Dispatch, trail, gallery, garage — and one number without a name.</p>`
  }

  private contact(state: PhoneState): string {
    const contact = state.contact
    if (!contact) return this.head('Contacts', '')
    const hasThread = this.phone.state.threads.some(t => t.id === contact.id)
    return `<header class="oz-phone-head">
        <button type="button" class="oz-phone-back" data-phone="back" data-focus="back" aria-label="Back to contacts">‹</button>
        <div><small>CONTACT</small><h2>${esc(contact.name)}</h2><p>${esc(contact.role)}</p></div>
      </header>
      <section class="oz-phone-contactcard">
        ${avatar(contact, 'big')}
        <p>${esc(contact.note)}</p>
        ${contact.nearby ? '<span class="oz-phone-near">Nearby now</span>' : ''}
        <div class="oz-phone-contactactions">
          <button type="button" class="oz-phone-action" data-phone="call:${contact.id}" data-focus="call" ${contact.callableNow ? ' data-autofocus' : 'disabled'}>Call</button>
          <button type="button" class="oz-phone-action" data-phone="thread:${contact.id}" data-focus="message" ${hasThread ? '' : 'disabled'}>Messages</button>
        </div>
        <small>${contact.callableNow ? 'Calls are in-world only. No real numbers.' : 'This number cannot place calls yet.'}</small>
      </section>`
  }

  private journal(state: PhoneState): string {
    const log = state.story.log.length
      ? `<div class="oz-phone-journal">${state.story.log.map(entry => `<article><small>${esc(entry.title)} · ${esc(entry.at)}</small><p>${esc(entry.text)}</p></article>`).join('')}</div>`
      : `<div class="oz-phone-empty"><b>Field notes are empty</b><p>Contract calls and messages write here.</p></div>`
    return `${this.head('Field notes', `Ch. 0${state.story.chapter}`)}
      <section class="oz-phone-chapter">
        <small>CHAPTER 0${state.story.chapter}${state.story.complete ? ' · CLOSED' : ''}</small>
        <h2>${esc(state.story.title)}</h2>
        <p>${esc(state.story.summary)}</p>
        <div class="oz-phone-objective"><i></i><span>${esc(state.story.objective ?? (state.story.complete ? 'The North Forest is home.' : 'No active dispatch.'))}</span></div>
      </section>${log}`
  }

  private incoming(state: PhoneState): string {
    const incoming = state.incoming
    if (!incoming) return ''
    return `<section class="oz-phone-ring" aria-labelledby="oz-phone-ring-name">
      <span class="oz-phone-ringlabel">INCOMING CALL</span>
      ${avatar(incoming.contact, 'big')}
      <h2 id="oz-phone-ring-name">${esc(incoming.contact.name)}</h2>
      <p>${esc(incoming.contact.role)}</p>
      <blockquote>${esc(incoming.line)}</blockquote>
      <div class="oz-phone-ringactions">
        <button type="button" class="oz-phone-decline" data-phone="decline" data-focus="decline">Decline</button>
        <button type="button" class="oz-phone-answer" data-phone="answer" data-focus="answer" data-autofocus>Answer</button>
      </div>
      <small class="oz-phone-ringtimer" data-phone-ringtimer>${incoming.secondsLeft}s · Enter answers · Backspace declines</small>
    </section>`
  }

  private call(state: PhoneState): string {
    const call = state.call
    if (!call) return ''
    const lines = call.transcript.slice(-7).map(m => `<div class="oz-phone-callline ${m.from}">${esc(m.text)}</div>`).join('')
    const actions = call.choices.length
      ? `<div class="oz-phone-callchoices" role="group" aria-label="Call replies">${call.choices.map((c, i) => `<button type="button" data-phone="choice:${i}" data-focus="call-choice-${i}"${i === 0 ? ' data-autofocus' : ''}><i>${i + 1}</i>${esc(c.label)}</button>`).join('')}</div>`
      : `<button type="button" class="oz-phone-continue" data-phone="advance" data-focus="advance" data-autofocus>Continue</button>`
    return `<section class="oz-phone-callscreen" aria-label="Call with ${esc(call.contact.name)}">
      <header><small>ON CALL · <span data-phone-calltime>${this.duration(call.duration)}</span></small><h2>${esc(call.contact.name)}</h2><p>${esc(call.contact.role)}</p></header>
      <div class="oz-phone-calllog" role="log" aria-label="Call transcript">${lines}</div>
      <div class="oz-phone-callfoot">${actions}<button type="button" class="oz-phone-hangup" data-phone="hangup" data-focus="hangup">End call</button></div>
    </section>`
  }

  private head(title: string, meta: string): string {
    return `<header class="oz-phone-head">
      <button type="button" class="oz-phone-back" data-phone="back" data-focus="back" aria-label="Go back">‹</button>
      <div><small>FIELD PHONE</small><h2>${esc(title)}</h2></div>
      <span class="oz-phone-headmeta">${esc(meta)}</span>
    </header>`
  }

  private dock(state: PhoneState): string {
    const tab = (screen: string, label: string, glyph: string, group: string[]) =>
      `<button type="button" data-phone="screen:${screen}" data-focus="dock-${screen}" aria-current="${group.includes(state.screen) ? 'page' : 'false'}"><i aria-hidden="true">${glyph}</i>${label}</button>`
    return `<nav class="oz-phone-dock" aria-label="Phone navigation">
      ${tab('home', 'Home', '◈', ['home'])}
      ${tab('messages', 'Messages', '✉', ['messages', 'thread'])}
      ${tab('contacts', 'Contacts', '◇', ['contacts', 'contact'])}
      ${tab('journal', 'Notes', '▤', ['journal'])}
    </nav>`
  }

  private duration(seconds: number) {
    const s = Math.max(0, Math.round(seconds))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }

  private tick() {
    const state = this.phone.state
    if (state.screen === 'closed') return
    const clock = this.shell.querySelector<HTMLElement>('[data-phone-clock]')
    if (clock) clock.textContent = state.clock
    if (state.call) {
      const time = this.shell.querySelector<HTMLElement>('[data-phone-calltime]')
      if (time) time.textContent = this.duration(state.call.duration)
    }
    if (state.incoming) {
      const timer = this.shell.querySelector<HTMLElement>('[data-phone-ringtimer]')
      if (timer) timer.textContent = `${state.incoming.secondsLeft}s · Enter answers · Backspace declines`
    }
  }

  private escape() {
    const state = this.phone.state
    if (state.screen === 'home' && this.activeApp) { this.activeApp = undefined; this.render(); return }
    if (state.screen === 'incoming') this.phone.decline()
    else if (state.screen === 'call') this.phone.hangup()
    else this.phone.back()
  }

  private focusedButton() {
    return document.activeElement instanceof HTMLElement && document.activeElement.matches('button:not([disabled])') && this.shell.contains(document.activeElement)
  }

  private moveFocus(delta: number) {
    const items = [...this.shell.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]')].filter(el => el.getClientRects().length > 0)
    if (!items.length) return
    const index = items.indexOf(document.activeElement as HTMLElement)
    const next = index < 0 ? (delta > 0 ? 0 : items.length - 1) : (index + delta + items.length) % items.length
    items[next].focus()
    if (items[next].dataset.focus) this.lastFocus = items[next].dataset.focus as string
  }

  private run(action: string) {
    if (action === 'close') { this.phone.close(); return }
    if (action === 'open') { this.phone.open(); return }
    if (action === 'back') { this.escape(); return }
    if (action === 'answer') { this.phone.answer(); return }
    if (action === 'decline') { this.phone.decline(); return }
    if (action === 'hangup') { this.phone.hangup(); return }
    if (action === 'advance') { this.phone.advance(); return }
    if (action.startsWith('choice:')) { this.phone.choose(Number(action.slice(7))); return }
    if (action.startsWith('screen:')) { this.activeApp = undefined; this.phone.open(action.slice(7) as 'home' | 'messages' | 'contacts' | 'journal'); this.render(); return }
    if (action.startsWith('thread:')) { this.phone.openThread(action.slice(7)); return }
    if (action.startsWith('contact:')) { this.phone.openContact(action.slice(8)); return }
    if (action.startsWith('call:')) { this.phone.callContact(action.slice(5)); return }
    if (action.startsWith('app:')) {
      this.activeApp = this.options.apps?.find(app => app.id === action.slice(4))
      this.render()
      return
    }
    if (action.startsWith('app-action:') && this.activeApp) {
      this.activeApp.act(action.slice(11))
      this.render()
    }
  }

  private click = (event: MouseEvent) => {
    if (event instanceof PointerEvent && event.pointerType === 'touch' && performance.now() < this.suppressTouchClickUntil) return
    if (this.swiped) { event.preventDefault(); event.stopPropagation(); this.swiped = false; return }
    const target = (event.target as Element | null)?.closest<HTMLElement>('[data-phone]')
    if (!target) return
    const action = target.dataset.phone
    if (action) this.run(action)
  }

  private pointerdown = (event: PointerEvent) => {
    const target = event.target as Element | null
    const button = target?.closest<HTMLButtonElement>('button[data-phone]:not([disabled])')
    if (event.pointerType === 'touch' && button) {
      this.tap = { x: event.clientX, y: event.clientY, id: event.pointerId, button }
    }
    if (!target?.closest('[data-phone-swipe]')) return
    this.swipe = { x: event.clientX, y: event.clientY, id: event.pointerId }
  }

  private pointerup = (event: PointerEvent) => {
    const start = this.swipe
    this.swipe = null
    const tap = this.tap
    this.tap = null
    if (tap?.id === event.pointerId && tap.button.isConnected &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 12) {
      this.suppressTouchClickUntil = performance.now() + 450
      this.run(tap.button.dataset.phone!)
      return
    }
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.3) return
    this.swiped = true
    window.setTimeout(() => { this.swiped = false }, 0)
    const state = this.phone.state
    if (state.screen === 'incoming' || state.screen === 'call') return
    if (dx < 0) this.forward(state)
    else this.backward(state)
  }

  private pointercancel = () => { this.tap = this.swipe = null }

  private forward(state: PhoneState) {
    if (state.screen === 'home') this.phone.open('messages')
    else if (state.screen === 'messages') this.phone.open('contacts')
    else if (state.screen === 'contacts') this.phone.open('journal')
    else if (state.screen === 'journal') this.phone.open('home')
    else if (state.screen === 'thread') this.phone.back()
    else if (state.screen === 'contact') this.phone.back()
  }

  private backward(state: PhoneState) {
    if (state.screen === 'thread' || state.screen === 'contact') this.phone.back()
    else if (state.screen === 'messages' || state.screen === 'contacts' || state.screen === 'journal') this.phone.open('home')
    else this.phone.close()
  }

  private keydown = (event: KeyboardEvent) => {
    if (!this.phone.isOpen || this.phone.state.screen === 'closed') return
    const handled = this.handleKey(event)
    if (handled) event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
  }
}
