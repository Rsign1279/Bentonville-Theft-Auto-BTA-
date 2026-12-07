/** One player's view of a lobby: who is here, their interpolated poses, quick chat,
 * local mute, reports and host controls, and the 15 Hz delta sender for the own player. */
import {Connection, type ConnectionOptions, type ConnectionStatus} from './connection'
import {InterpolationBuffer, type Pose} from './interpolation'
import {
  INTERPOLATION_DELAY, MAX_PLAYERS_LIMIT, QUICK_CHAT, SEND_HZ, isShareCode,
  type CoopWire, type ErrorCode, type HostAction, type PlayerDelta, type PlayerFields, type PlayerWire, type ServerMessage, type WorldState,
} from './protocol'
import {RATE, bucket, take} from './tokenBucket'

export type RemotePlayer = {
  p: number; name: string; k: number; a: number; l: number
  buffer: InterpolationBuffer; pose: Pose; speed: number; stride: number
}
export type ChatLine = {p: number; name: string; text: string; self: boolean}
export type SessionEvents = {
  changed(): void
  chat(line: ChatLine): void
  status(status: ConnectionStatus, error?: ErrorCode | 'unreachable'): void
  world(world: WorldState): void
  coop(from: number, message: CoopWire): void
}

/** Moving further than this between sends is a respawn or fast travel. */
export const WARP_DISTANCE = 25
const FIELDS = ['x', 'y', 'z', 'r', 'k', 'a', 'l'] as const
const q = (v: number, step: number) => Math.round(v / step) * step

export function wsUrl(base: string, code: string) {
  return `${base.replace(/^http/, 'ws')}/lobbies/${code}/ws`
}

/** Asks the server for a new lobby. Returns its share code. */
export async function createLobby(base: string, fetcher: typeof fetch = fetch, max?: number) {
  const response = await fetcher(`${base}/lobbies`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(max ? {max} : {})})
  if (!response.ok) throw new Error(response.status === 429 ? 'rate' : 'unreachable')
  const body = await response.json() as {code?: unknown}
  if (typeof body.code !== 'string' || !isShareCode(body.code)) throw new Error('unreachable')
  return body.code
}

/** Anonymous random session id: lets a reconnect keep its seat. Not linked to anything personal. */
export function sessionId(storage: Pick<Storage, 'getItem' | 'setItem'> | null, random = () => crypto.getRandomValues(new Uint8Array(16))) {
  const key = 'bta6ix.online.sid'
  try { const v = storage?.getItem(key); if (v && /^[a-f0-9]{32}$/.test(v)) return v } catch { /* storage blocked */ }
  const v = [...random()].map(b => b.toString(16).padStart(2, '0')).join('')
  try { storage?.setItem(key, v) } catch { /* storage blocked */ }
  return v
}

export class OnlineSession {
  code = ''
  you = 0
  youName = ''
  host = 0
  locked = false
  max = 16
  readonly players = new Map<number, RemotePlayer>()
  readonly muted = new Set<number>()
  /** Mutes are remembered by generated name, which is stable for a browser within a lobby, so
   * leaving and rejoining (or a pid being reused by someone else) neither lifts nor moves a mute. */
  private readonly mutedNames = new Set<string>()
  readonly chatLog: ChatLine[] = []
  readonly conn: Connection
  status: ConnectionStatus = 'closed'
  ended: ErrorCode | 'unreachable' | 'left' | null = null
  sentStates = 0
  private lastSent: PlayerFields | null = null
  private seq = 0
  private sendClock = 0
  private chatBucket = bucket(RATE.chat, 0)
  private readonly now: () => number

  constructor(url: string, sid: string, private readonly events: SessionEvents, options: Partial<ConnectionOptions> & {now?: () => number} = {}) {
    this.now = options.now ?? (() => performance.now() / 1000)
    this.conn = new Connection({
      ...options, url, sid,
      onMessage: m => this.handle(m),
      onStatus: (status, error) => {
        this.status = status
        if (status === 'closed') { this.ended = error ?? (this.ended ?? 'left'); this.players.clear() }
        events.status(status, error)
        events.changed()
      },
    })
  }

  get isHost() { return this.you !== 0 && this.host === this.you }
  get open() { return this.status === 'open' }
  start() { this.ended = null; this.conn.open() }
  leave() { this.ended = 'left'; this.conn.close() }

  nameOf(p: number) { return p === this.you ? this.youName : this.players.get(p)?.name ?? 'A player' }

  private add(w: PlayerWire, t: number) {
    if (w.p === this.you) { this.youName = w.n; return }
    if (!this.players.has(w.p) && this.players.size >= MAX_PLAYERS_LIMIT) return
    const buffer = new InterpolationBuffer()
    buffer.push(t, {x: w.x, y: w.y, z: w.z, r: w.r})
    if (this.mutedNames.has(w.n)) this.muted.add(w.p); else this.muted.delete(w.p)
    this.players.set(w.p, {p: w.p, name: w.n, k: w.k, a: w.a, l: w.l, buffer, pose: {x: w.x, y: w.y, z: w.z, r: w.r}, speed: 0, stride: 0})
  }

  handle(m: ServerMessage) {
    const t = this.now()
    switch (m.t) {
      case 'welcome':
        this.code = m.code; this.you = m.you; this.host = m.host; this.locked = m.locked; this.max = m.max
        this.players.clear()
        for (const p of m.players) this.add(p, t)
        // Fresh connection: the next send carries the full state.
        this.lastSent = null
        if (m.world) this.events.world(m.world)
        break
      case 'join': this.add(m.pl, t); break
      case 'leave': this.players.delete(m.p); this.muted.delete(m.p); break
      case 'd': {
        const r = this.players.get(m.p)
        if (!r) return
        const last = r.buffer.newest ?? {x: 0, y: 0, z: 0, r: 0}
        if (m.k !== undefined) r.k = m.k
        if (m.a !== undefined) r.a = m.a
        if (m.l !== undefined) r.l = m.l
        if (m.x !== undefined || m.y !== undefined || m.z !== undefined || m.r !== undefined)
          r.buffer.push(t, {x: m.x ?? last.x, y: m.y ?? last.y, z: m.z ?? last.z, r: m.r ?? last.r})
        return
      }
      case 'host': this.host = m.p; break
      case 'lock': this.locked = m.on; break
      case 'chat': {
        if (this.muted.has(m.p)) return
        const line = {p: m.p, name: m.p === this.you ? 'You' : this.nameOf(m.p), text: QUICK_CHAT[m.id], self: m.p === this.you}
        this.chatLog.push(line)
        if (this.chatLog.length > 30) this.chatLog.shift()
        this.events.chat(line)
        return
      }
      case 'world': this.events.world({h: m.h, rw: m.rw}); return
      case 'coop': this.events.coop(m.p, m.m); return
      case 'fix':
        // Our own position was clamped by the server; send a full state next time.
        this.lastSent = null
        return
      default: return
    }
    this.events.changed()
  }

  /** Advances remote poses to render time and sends the own state at SEND_HZ as a delta. */
  update(dt: number, local: PlayerFields) {
    const t = this.now() - INTERPOLATION_DELAY
    for (const r of this.players.values()) {
      const px = r.pose.x, pz = r.pose.z
      if (!r.buffer.sample(t, r.pose)) continue
      const speed = dt > 0 ? Math.hypot(r.pose.x - px, r.pose.z - pz) / dt : 0
      r.speed += (Math.min(speed, 40) - r.speed) * Math.min(1, dt * 8)
      r.stride += dt * r.speed * 3.9
    }
    if (!this.open) return
    this.sendClock += dt
    if (this.sendClock < 1 / SEND_HZ) return
    this.sendClock %= 1 / SEND_HZ
    this.sendState(local)
  }

  /** Sends only the fields that changed since the last send. */
  sendState(local: PlayerFields) {
    const now: PlayerFields = {x: q(local.x, .01), y: q(local.y, .01), z: q(local.z, .01), r: q(local.r, .001), k: local.k, a: local.a, l: local.l}
    const prev = this.lastSent
    const delta: PlayerDelta = {}
    for (const f of FIELDS) {
      const changed = !prev || (f === 'r' ? Math.abs(now.r - prev.r) > .002 : f === 'x' || f === 'y' || f === 'z' ? Math.abs(now[f] - prev[f]) >= .02 : now[f] !== prev[f])
      if (changed) delta[f] = now[f]
    }
    if (!Object.keys(delta).length) return false
    const warp = !prev || Math.hypot(now.x - prev.x, now.z - prev.z) > WARP_DISTANCE
    if (!this.conn.send({t: 'st', s: ++this.seq, ...delta, ...(warp ? {w: 1 as const} : {})})) return false
    // Keep unchanged fields from the previous send so small drifts accumulate correctly.
    this.lastSent = {...(prev ?? now), ...delta} as PlayerFields
    this.sentStates++
    return true
  }

  /** Quick chat only. Client-side cooldown mirrors the server's limit. */
  chat(id: number) {
    if (!Number.isInteger(id) || id < 0 || id >= QUICK_CHAT.length) return false
    if (!take(this.chatBucket, RATE.chat, this.now() * 1000)) return false
    return this.conn.send({t: 'chat', id})
  }
  report(p: number, reason: number) { return this.conn.send({t: 'rep', p, r: reason}) }
  hostAction(a: HostAction, p?: number) {
    if (!this.isHost) return false
    return this.conn.send(p === undefined ? {t: 'host', a} : {t: 'host', a, p})
  }
  mute(p: number, on: boolean) {
    const name = this.players.get(p)?.name
    if (on) { this.muted.add(p); if (name) this.mutedNames.add(name) } else { this.muted.delete(p); if (name) this.mutedNames.delete(name) }
    this.events.changed()
  }
  sendWorld(hour: number, regional: boolean) {
    if (!this.isHost) return false
    return this.conn.send({t: 'world', h: Math.round(((hour % 24) + 24) % 24 * 1000) / 1000, rw: regional ? 1 : 0})
  }
  sendCoop(m: CoopWire) { return this.conn.send({t: 'coop', m}) }
}
