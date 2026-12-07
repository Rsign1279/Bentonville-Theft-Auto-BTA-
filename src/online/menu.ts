/** Online panels: host/join, lobby screen (players, share code, host controls, mute/report),
 * quick-chat wheel and a small in-game chat feed. Every string shown to players is either
 * written here or a server-generated name; nothing typed by another player is ever shown. */
import './online.css'
import {QUICK_CHAT, REPORT_LABELS, REPORT_REASONS, normalizeShareCode, type CoopSymbol} from './protocol'
import type {OnlineSession} from './session'

export type MenuActions = {
  host(): void
  join(code: string): void
  leave(): void
  play(): void
  resume(): void
  meetUp(): void
  chat(id: number): void
  relay(symbol: CoopSymbol): void
}
export type MenuView = {
  session: OnlineSession | null
  busy: string
  ended: string
  started: boolean
  inGame: boolean
  board: {symbols: CoopSymbol[]; index: number; seconds: number} | null
  hostRelay: boolean
}

const symbolIcons: Record<CoopSymbol, string> = {sun: '☀', leaf: '❦', wave: '≈', star: '★'}
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const button = (action: string, label: string, extra = '') => `<button type="button" class="bta-btn" data-online="${action}"${extra}>${esc(label)}</button>`

export function endedMessage(reason: string) {
  switch (reason) {
    case 'kicked': return 'The host removed you from the lobby. You can keep playing on your own.'
    case 'blocked': return "This lobby's host has blocked you from joining."
    case 'locked': return 'That lobby is locked right now. Ask the host to unlock it.'
    case 'full': return 'That lobby is full. Try again later or host your own.'
    case 'not-found': return "We couldn't find a lobby with that code. Check it and try again."
    case 'version': return 'Your game needs an update. Refresh the page and try again.'
    case 'rate': return 'Whoa, slow down! You were disconnected for sending too much.'
    case 'replaced': return 'You joined this lobby from another tab, so this one left.'
    case 'bad-message': return 'Something went wrong talking to the server. Try joining again.'
    case 'timeout': return 'The connection timed out. Try joining again.'
    case 'unreachable': return "Couldn't reach the online server. Check your internet and try again."
    default: return ''
  }
}

export class OnlineMenu {
  readonly root = document.createElement('section')
  readonly feed = document.createElement('div')
  readonly badge = document.createElement('div')
  readonly wheel = document.createElement('div')
  panelOpen = false
  wheelOpen = false
  private reportFor = 0
  private copied = ''
  private prefill = ''
  private lastHtml = ''
  constructor(private readonly actions: MenuActions, private readonly view: () => MenuView) {
    this.root.className = 'bta-online'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Play online')
    this.root.hidden = true
    this.feed.className = 'bta-chat-feed'
    this.feed.setAttribute('role', 'log')
    this.feed.setAttribute('aria-live', 'polite')
    this.badge.className = 'bta-online-badge'
    this.badge.hidden = true
    this.wheel.className = 'bta-chat-wheel'
    this.wheel.hidden = true
    this.wheel.setAttribute('role', 'menu')
    this.wheel.setAttribute('aria-label', 'Quick chat')
    this.wheel.innerHTML = `<b>Quick chat</b>${QUICK_CHAT.map((text, i) => `<button type="button" role="menuitem" data-online="chat" data-id="${i}"><kbd>${i + 1}</kbd>${esc(text)}</button>`).join('')}<small>Press a number, or Q to close</small>`
    document.body.append(this.root, this.feed, this.badge, this.wheel)
    const click = (e: Event) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-online]')
      if (!el || (el as HTMLButtonElement).disabled) return
      this.act(el.dataset.online!, el)
    }
    this.root.addEventListener('click', click)
    this.wheel.addEventListener('click', click)
    this.root.addEventListener('submit', e => { e.preventDefault(); this.act('join', null) })
  }

  private act(action: string, el: HTMLElement | null) {
    const s = this.view().session
    const p = Number(el?.dataset.p ?? 0)
    switch (action) {
      case 'host': this.actions.host(); break
      case 'join': {
        const input = this.root.querySelector<HTMLInputElement>('input[name="code"]')
        const code = normalizeShareCode(input?.value ?? '')
        const help = this.root.querySelector<HTMLElement>('[data-help]')
        if (!code) { if (help) help.textContent = 'Codes are 6 letters and numbers, like BH7K2M.'; input?.focus(); return }
        this.prefill = code
        this.actions.join(code)
        break
      }
      case 'close': this.close(); this.actions.resume(); return
      case 'leave': this.actions.leave(); break
      case 'play': this.close(); this.actions.play(); return
      case 'meet': this.close(); this.actions.meetUp(); return
      case 'copyCode': case 'copyLink': {
        if (!s?.code) return
        const text = action === 'copyCode' ? s.code : `${location.origin}${location.pathname}?join=${s.code}`
        navigator.clipboard?.writeText(text).catch(() => {})
        this.copied = action
        break
      }
      case 'mute': s?.mute(p, !s.muted.has(p)); break
      case 'report': this.reportFor = this.reportFor === p ? 0 : p; break
      case 'reason': {
        const r = Number(el?.dataset.r ?? -1)
        if (s && this.reportFor && r >= 0) { s.report(this.reportFor, r); s.mute(this.reportFor, true) }
        this.reportFor = 0
        break
      }
      case 'kick': s?.hostAction('kick', p); break
      case 'block': s?.hostAction('block', p); break
      case 'lock': s?.hostAction(s.locked ? 'unlock' : 'lock'); break
      case 'chat': this.actions.chat(Number(el?.dataset.id)); this.toggleWheel(false); return
      case 'relay': this.actions.relay(el!.dataset.symbol as CoopSymbol); break
      case 'back': this.reportFor = 0; this.actions.leave(); break
    }
    this.render(true)
  }

  open(prefill = '') {
    if (prefill) this.prefill = normalizeShareCode(prefill) ?? ''
    this.panelOpen = true
    this.root.hidden = false
    this.render(true)
    this.root.querySelector<HTMLElement>('input, button')?.focus({preventScroll: true})
  }
  close() { this.panelOpen = false; this.root.hidden = true; this.reportFor = 0 }

  toggleWheel(open = !this.wheelOpen) {
    this.wheelOpen = open
    this.wheel.hidden = !open
    if (open) this.wheel.querySelector<HTMLElement>('button')?.focus({preventScroll: true})
  }

  /** Re-renders the panel only when its content changes. */
  render(force = false) {
    const v = this.view(), s = v.session
    this.badge.hidden = !s || !v.inGame || this.panelOpen
    if (s) {
      const badge = `Online · ${s.code || '…'} · ${s.players.size + 1} here · <kbd>Q</kbd> chat · <kbd>Z</kbd> lobby`
      if (this.badge.innerHTML !== badge) this.badge.innerHTML = badge
    }
    if (!this.panelOpen) return
    const html = this.html(v)
    if (!force && html === this.lastHtml) return
    const typed = this.root.querySelector<HTMLInputElement>('input[name="code"]')?.value
    this.lastHtml = html
    this.root.innerHTML = html
    const input = this.root.querySelector<HTMLInputElement>('input[name="code"]')
    if (input && typed !== undefined) input.value = typed
  }

  private html(v: MenuView) {
    const s = v.session
    const head = `<div class="bta-online-card"><div class="bta-kicker">Play online</div>`
    if (v.busy) return `${head}<h2>${esc(v.busy)}</h2><p>Hang tight…</p>${button('back', 'Cancel')}</div>`
    if (!s || !s.open && s.status === 'closed') {
      const ended = v.ended ? `<p class="bta-note" role="alert">${esc(v.ended)}</p>` : ''
      return `${head}<h2>Ride around Bentonville together</h2>${ended}
        <p>Host a lobby and share its code with friends, or join a friend's lobby with their code.</p>
        ${button('host', 'Host a lobby')}
        <form class="bta-join" autocomplete="off"><label for="bta-code">Join with a code</label>
          <div><input id="bta-code" name="code" inputmode="text" maxlength="9" spellcheck="false" autocapitalize="characters" placeholder="BH7K2M" value="${esc(this.prefill)}" aria-describedby="bta-code-help">
          ${button('join', 'Join')}</div><small id="bta-code-help" data-help></small></form>
        <ul class="bta-safety"><li>Chat is quick messages only. No typing, no voice.</li><li>Everyone gets a made-up name like “Teal Heron 42”.</li><li>You can mute or report anyone. Hosts can remove players.</li></ul>
        ${button('close', v.inGame ? 'Back to the game' : 'Back')}</div>`
    }
    if (!s.open) return `${head}<h2>Reconnecting…</h2><p>Lost the connection for a moment. Trying again.</p>${button('leave', 'Leave lobby')}</div>`
    const host = s.isHost
    const rows = [{p: s.you, name: s.youName}, ...[...s.players.values()].map(p => ({p: p.p, name: p.name}))].map(({p, name}) => {
      const you = p === s.you, muted = s.muted.has(p)
      const tags = `${p === s.host ? '<em>Host</em>' : ''}${you ? '<em>You</em>' : ''}${muted ? '<em>Muted</em>' : ''}`
      const controls = you ? '' : `${button('mute', muted ? 'Unmute' : 'Mute', ` data-p="${p}"`)}${button('report', 'Report', ` data-p="${p}"`)}${host ? button('kick', 'Remove', ` data-p="${p}"`) + button('block', 'Block', ` data-p="${p}"`) : ''}`
      const reasons = this.reportFor === p ? `<div class="bta-reasons" role="group" aria-label="Why are you reporting ${esc(name)}?"><span>Why?</span>${REPORT_REASONS.map((r, i) => button('reason', REPORT_LABELS[r], ` data-r="${i}"`)).join('')}</div>` : ''
      return `<li data-player="${p}"><span class="bta-name">${esc(name)}</span>${tags}<span class="bta-row-tools">${controls}</span>${reasons}</li>`
    }).join('')
    const relay = v.board ? `<div class="bta-relay"><b>Lantern Relay · second seat</b><p>Match cue ${Math.min(v.board.index + 1, v.board.symbols.length)} of ${v.board.symbols.length}.</p><div>${v.board.symbols.map((sym, i) => `<button type="button" class="bta-btn${i < v.board!.index ? ' done' : i === v.board!.index ? ' next' : ''}" data-online="relay" data-symbol="${sym}" aria-label="${sym}">${symbolIcons[sym]} ${sym}</button>`).join('')}</div></div>`
      : v.hostRelay ? '<p class="bta-note">Lantern Relay: your crew partner can match cues from their lobby screen.</p>' : ''
    const copied = this.copied ? `<small role="status">${this.copied === 'copyCode' ? 'Code copied!' : 'Link copied!'}</small>` : ''
    return `${head}<h2>Lobby <span class="bta-code" data-code>${esc(s.code)}</span></h2>
      <p>Share this code or link with friends you know. ${s.locked ? '<strong>Locked: nobody new can join.</strong>' : ''}</p>
      <div class="bta-row">${button('copyCode', 'Copy code')}${button('copyLink', 'Copy link')}${host ? button('lock', s.locked ? 'Unlock lobby' : 'Lock lobby') : ''}${copied}</div>
      <h3>Players (${s.players.size + 1}/${s.max})</h3><ul class="bta-players">${rows}</ul>
      ${relay}
      <div class="bta-row">${button('play', v.started ? 'Back to the game' : 'Start playing')}${v.started && s.players.size && !host ? button('meet', 'Meet up with host') : ''}${button('leave', 'Leave lobby')}</div>
      <small class="bta-foot">Quick chat: press <kbd>Q</kbd> in game. Lobby: press <kbd>Z</kbd>.</small></div>`
  }

  /** Shows a quick-chat line for a few seconds. */
  chatLine(name: string, text: string) {
    const line = document.createElement('p')
    const who = document.createElement('b')
    who.textContent = name
    line.append(who, document.createTextNode(` ${text}`))
    this.feed.appendChild(line)
    while (this.feed.children.length > 4) this.feed.firstElementChild!.remove()
    setTimeout(() => line.remove(), 7000)
  }

  dispose() { this.root.remove(); this.feed.remove(); this.badge.remove(); this.wheel.remove() }
}
