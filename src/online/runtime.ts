/** Online runtime, loaded on demand (dynamic import) the first time a player opens the
 * online menu, so single-player never downloads or runs any of this. */
import type * as T from 'three'
import type {Models} from '../entities/models'
import {CoopHeist, type PartnerBoardView} from '../systems/coop'
import type {GameBridge, OnlineRuntime} from './bridge'
import {ONLINE_URL} from './config'
import {WebSocketCoopTransport, boardKey} from './coopTransport'
import {OnlineMenu, endedMessage} from './menu'
import {ANIMS, LEADS, QUICK_CHAT, VEHICLE_KINDS, type CoopSymbol, type PlayerFields} from './protocol'
import {RemoteView} from './remoteView'
import {OnlineSession, createLobby, sessionId, wsUrl} from './session'

const WORLD_SYNC_SECONDS = 5
const BOARD_SYNC_SECONDS = 1

class Runtime implements OnlineRuntime {
  private session: OnlineSession | null = null
  private menu: OnlineMenu
  private view = new RemoteView()
  private transport: WebSocketCoopTransport | null = null
  private heist: CoopHeist | null = null
  private busy = ''
  private ended = ''
  private worldClock = 0
  private boardClock = 0
  private lastBoard = ''
  private guestBoard: PartnerBoardView = null
  private hostRelay = false
  private menuClock = 0
  private local: PlayerFields = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 0, l: 0}
  private sid = sessionId(safeStorage())

  constructor(private readonly game: GameBridge) {
    this.menu = new OnlineMenu({
      host: () => void this.host(),
      join: code => this.join(code),
      leave: () => this.leave(),
      play: () => { if (this.game.started()) this.game.resume(); else this.game.play() },
      resume: () => { if (this.game.started()) this.game.resume() },
      meetUp: () => this.meetUp(),
      chat: id => this.chat(id),
      relay: symbol => this.relay(symbol),
    }, () => ({
      session: this.session, busy: this.busy, ended: this.ended, started: this.game.started(), inGame: this.game.started(),
      board: this.guestBoard && this.session && !this.session.isHost ? {symbols: this.guestBoard.symbols as CoopSymbol[], index: this.guestBoard.index, seconds: this.guestBoard.assistantSeconds} : null,
      hostRelay: this.hostRelay,
    }))
    window.addEventListener('keydown', e => this.key(e), true)
    Object.assign(window, {__online: {state: () => this.debug(), chat: (id: number) => this.chat(id)}})
  }

  get connected() { return !!this.session?.open }

  open(code = '') {
    this.game.releasePointer()
    this.menu.open(code)
  }

  private async host() {
    if (this.session || this.busy) return
    this.busy = 'Making your lobby…'
    this.ended = ''
    this.menu.render(true)
    try {
      const code = await createLobby(ONLINE_URL)
      // Cancelled while waiting for the server.
      if (!this.busy || this.session) return
      this.connect(code)
    } catch (error) {
      this.busy = ''
      this.ended = endedMessage(error instanceof Error && error.message === 'rate' ? 'rate' : 'unreachable')
      this.menu.render(true)
    }
  }

  private join(code: string) {
    if (this.session) return
    this.ended = ''
    this.connect(code)
  }

  private connect(code: string) {
    this.busy = 'Joining the lobby…'
    this.menu.render(true)
    const session = new OnlineSession(wsUrl(ONLINE_URL, code), this.sid, {
      changed: () => this.menu.render(),
      chat: line => this.menu.chatLine(line.self ? 'You' : line.name, line.text),
      status: (status, error) => {
        if (status === 'open') this.busy = ''
        if (status === 'closed') this.finish(error ?? 'left')
      },
      world: w => { if (this.session && !this.session.isHost) this.game.setWorld(w.h, w.rw === 1) },
      coop: (_from, m) => this.transport?.deliver(m),
    })
    this.session = session
    this.transport = new WebSocketCoopTransport(m => session.sendCoop(m))
    this.heist = new CoopHeist({enabled: true, partner: {next: () => null}, transport: this.transport})
    session.start()
  }

  private finish(reason: string) {
    this.busy = ''
    this.ended = endedMessage(reason)
    this.session = null
    this.transport?.close()
    this.transport = this.heist = null
    this.guestBoard = null
    this.hostRelay = false
    this.lastBoard = ''
    this.view.sync(new Map())
    this.menu.toggleWheel(false)
    if (this.ended && !this.menu.panelOpen) { this.game.toast(this.ended); this.game.releasePointer(); this.menu.open() }
    this.menu.render(true)
  }

  private leave() {
    const s = this.session
    if (!s) { this.busy = ''; this.menu.render(true); return }
    s.leave()
  }

  private meetUp() {
    const s = this.session
    if (!s) return
    const target = s.players.get(s.host) ?? s.players.values().next().value
    if (target) this.game.teleport(target.pose.x + 2, target.pose.z + 2)
    if (this.game.started()) this.game.resume()
  }

  private chat(id: number) {
    const s = this.session
    if (!s || !s.chat(id)) { if (s) this.game.toast('Quick chat is cooling down'); return false }
    return true
  }

  private relay(symbol: CoopSymbol) {
    if (!this.heist || !this.session || this.session.isHost) return
    this.heist.session.sendIntent('me', {type: 'symbol', symbol})
  }

  private key(e: KeyboardEvent) {
    if (!this.session || (e.target as Element | null)?.closest?.('input, select, textarea')) return
    const inGame = this.game.playing()
    if (this.menu.wheelOpen) {
      const digit = /^Digit([1-9])$/.exec(e.code)
      if (digit && Number(digit[1]) <= QUICK_CHAT.length) { this.chat(Number(digit[1]) - 1); this.menu.toggleWheel(false) }
      else if (e.code === 'KeyQ' || e.code === 'Escape') this.menu.toggleWheel(false)
      else return
      e.preventDefault(); e.stopImmediatePropagation()
      return
    }
    if (this.menu.panelOpen && e.code === 'Escape') {
      this.menu.close(); if (this.game.started()) this.game.resume()
      e.preventDefault(); e.stopImmediatePropagation(); return
    }
    if (!inGame || this.menu.panelOpen) return
    // The wheel is keyboard-driven (number keys), so mouse look stays locked.
    if (e.code === 'KeyQ') this.menu.toggleWheel(true)
    else if (e.code === 'KeyZ') this.open()
    else return
    e.preventDefault(); e.stopImmediatePropagation()
  }

  tick(dt: number) {
    const s = this.session
    if (!s) return
    const p = this.game.pose()
    const l = this.local
    l.x = p.x; l.y = p.y; l.z = p.z; l.r = p.yaw
    l.k = Math.max(0, VEHICLE_KINDS.indexOf(p.vehicle as typeof VEHICLE_KINDS[number]))
    if (p.vehicle && !l.k) l.k = 1
    l.a = Math.max(0, ANIMS.indexOf(p.anim))
    l.l = Math.max(0, LEADS.indexOf(p.lead as typeof LEADS[number]))
    s.update(dt, l)
    if (s.open) this.crew(dt, s)
    this.menuClock += dt
    if (this.menuClock >= .5) { this.menuClock = 0; this.menu.render() }
  }

  /** Shared world for guests and the online Lantern Relay crew seat. */
  private crew(dt: number, s: OnlineSession) {
    const heist = this.heist, transport = this.transport
    if (!heist || !transport) return
    if (s.isHost) {
      this.worldClock += dt
      if (this.worldClock >= WORLD_SYNC_SECONDS) {
        this.worldClock = 0
        const w = this.game.world()
        s.sendWorld(w.hour, w.regional)
      }
      // The host runs the relay rules; partner intents arrive through the WebSocket transport.
      const ctx = this.game.coop()
      this.hostRelay = !!ctx.board
      if (s.players.size) ctx.result(heist.update(dt, ctx.board, ctx.target, ctx.actor))
      const wire = boardKey(ctx.board)
      this.boardClock += dt
      if (wire !== this.lastBoard || (ctx.board && this.boardClock >= BOARD_SYNC_SECONDS)) {
        this.lastBoard = wire
        this.boardClock = 0
        heist.session.sendSnapshot('host', {board: ctx.board})
      }
      this.guestBoard = null
    } else {
      this.hostRelay = false
      this.worldClock = WORLD_SYNC_SECONDS
      for (const m of transport.receive()) if (m.type === 'snapshot') this.guestBoard = (m.snapshot.world.board as PartnerBoardView) ?? null
    }
  }

  draw(models: Models, camera: T.Camera, visible: (x: number, z: number) => boolean) {
    const s = this.session
    if (!s) return
    if (!this.game.playing()) { this.view.hideAll(); return }
    this.view.draw(models, camera, s.players, visible, s.muted, {w: innerWidth, h: innerHeight})
  }

  dots() {
    const s = this.session
    if (!s) return []
    return [...s.players.values()].map(p => ({x: p.pose.x, z: p.pose.z}))
  }

  private debug() {
    const s = this.session
    return {
      status: s?.status ?? 'closed', ended: this.ended, code: s?.code ?? '', you: s?.you ?? 0, name: s?.youName ?? '', host: s?.host ?? 0,
      isHost: !!s?.isHost, locked: !!s?.locked, sent: s?.sentStates ?? 0, muted: [...(s?.muted ?? [])],
      players: [...(s?.players.values() ?? [])].map(p => ({p: p.p, name: p.name, x: p.pose.x, z: p.pose.z, k: VEHICLE_KINDS[p.k], samples: p.buffer.length})),
      chat: [...(s?.chatLog ?? [])], board: this.guestBoard, hostRelay: this.hostRelay, panel: this.menu.panelOpen,
    }
  }
}

function safeStorage() { try { return localStorage } catch { return null } }

export function createOnline(game: GameBridge): OnlineRuntime { return new Runtime(game) }
