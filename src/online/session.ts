/** One player's view of a lobby: who is here, their interpolated poses, quick chat,
 * local mute, reports and host controls, and the delta sender for the own player (15 Hz, or
 * 2 Hz while the server says nobody is near). */
import {Connection, type ConnectionOptions, type ConnectionStatus} from './connection'
import {InterpolationBuffer, type Pose} from './interpolation'
import type {OnlineMapId} from './mapIdentity'
import {isCosmeticPreset, type CosmeticKind} from '../core/customization'
import {
  FAR_HZ, INTERPOLATION_DELAY, MAX_PLAYERS_LIMIT, QUICK_CHAT, SEND_HZ, STYLE_FAILURES, STYLE_KINDS, VEHICLE_SPEED_MAX, isShareCode,
  type AmbientSnapshot, type CoopWire, type ErrorCode, type HostAction, type PlayerDelta, type PlayerFields, type PlayerWire, type ServerMessage,
  type StoryPose, type StoryWire, type StyleFailure, type WorldState,
} from './protocol'
import {RATE, bucket, take} from './tokenBucket'
import type {TheftWire} from './theft'

export type RemotePlayer = {
  p: number; name: string; k: number; a: number; l: number; av: number; paint: number; decal: number; b: number
  buffer: InterpolationBuffer; pose: Pose; speed: number; stride: number
}
export type ChatLine = {p: number; name: string; text: string; self: boolean}
export type SessionEvents = {
  changed(): void
  chat(line: ChatLine): void
  status(status: ConnectionStatus, error?: ErrorCode | 'unreachable'): void
  world(world: WorldState): void
  coop(from: number, message: CoopWire): void
  ambient?(snapshot: AmbientSnapshot): void
  theft?(message: Extract<ServerMessage, {t: 'theft-result' | 'theft-claims' | 'theft-status'}>): void
  story?(message: Extract<ServerMessage, {t: 'story'}>): void
  style?(pid: number, kind: CosmeticKind, preset: number, failure?: StyleFailure): void
  welcomed?(): void
  joined?(): void
  left?(pid: number, pose?: StoryPose): void
}

/** Moving further than this between sends is a respawn or fast travel. */
export const WARP_DISTANCE = 25
/** At the slow far-away rate a fast car covers more than WARP_DISTANCE between sends, so the
 * warp threshold grows with the send interval (with a quarter extra for frame jitter). */
export const warpDistance = (hz: number) => Math.max(WARP_DISTANCE, VEHICLE_SPEED_MAX * 1.25 / Math.max(1, hz))
/** Warp threshold for a send `elapsed` seconds after the previous one at the current rate. The
 * real gap counts (the rate can rise from 2 to 15 Hz right after a slow send), between one
 * interval at `hz` and one slow-rate interval (a long pause must not hide a real teleport). */
export const warpDistanceAfter = (elapsed: number, hz: number) =>
  warpDistance(1 / Math.min(1 / FAR_HZ, Math.max(1 / Math.max(1, hz), Number.isFinite(elapsed) ? elapsed : 0)))
const FIELDS = ['x', 'y', 'z', 'r', 'k', 'a', 'l', 'av', 'b'] as const
const STATE_REFRESH_SECONDS = 2
const q = (v: number, step: number) => Math.round(v / step) * step

export function wsUrl(base: string, code: string) {
  return `${base.replace(/^http/, 'ws')}/lobbies/${code}/ws`
}

/** Why a lobby could not be made; menu.ts turns each into a friendly message. */
export type CreateError = 'busy' | 'off' | 'create-rate' | 'unreachable' | 'map'

/** Asks the server for a share code tied to this map revision. */
export async function createLobby(base: string, fetcher: typeof fetch = fetch, max?: number, map?: OnlineMapId) {
  let response: Response
  try {
    response = await fetcher(`${base}/lobbies`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({...(max ? {max} : {}), ...(map ? {map} : {})})})
  } catch { throw new Error('unreachable' satisfies CreateError) }
  const body = await response.json().catch(() => null) as {code?: unknown; error?: unknown; map?: unknown} | null
  if (!response.ok) {
    const reason: CreateError = response.status === 429 ? 'create-rate'
      : response.status === 400 && body?.error === 'map' ? 'map'
      : response.status === 503 && body?.error === 'off' ? 'off'
      : response.status === 503 ? 'busy' : 'unreachable'
    throw new Error(reason)
  }
  if (typeof body?.code !== 'string' || !isShareCode(body.code)) throw new Error('unreachable' satisfies CreateError)
  if (body.map !== map) throw new Error('map' satisfies CreateError)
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
  readonly map?: OnlineMapId
  status: ConnectionStatus = 'closed'
  ended: ErrorCode | 'unreachable' | 'left' | null = null
  sentStates = 0
  /** Own-state send rate. The server lowers it with a `pace` message while nobody is near. */
  sendHz = SEND_HZ
  /** True when the server recognised this browser's anonymous profile (welcome.pf). */
  profile = false
  theftSupported = false
  theme = 0
  paint = 0
  decal = 0
  private lastSent: PlayerFields | null = null
  private lastSentAt = 0
  private lastFullAt = 0
  private seq = 0
  private sendClock = 0
  private chatBucket = bucket(RATE.chat, 0)
  private ambBucket = bucket(RATE.amb, 0)
  private ambSeq = 0
  ambientSent = 0
  private readonly now: () => number

  constructor(url: string, sid: string, private readonly events: SessionEvents, options: Partial<ConnectionOptions> & {now?: () => number} = {}) {
    this.now = options.now ?? (() => performance.now() / 1000)
    this.map = options.map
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
    if (w.p === this.you) { this.youName = w.n; this.paint = w.paint ?? 0; this.decal = w.decal ?? 0; return }
    if (!this.players.has(w.p) && this.players.size >= MAX_PLAYERS_LIMIT) return
    const buffer = new InterpolationBuffer()
    buffer.push(t, {x: w.x, y: w.y, z: w.z, r: w.r})
    if (this.mutedNames.has(w.n)) this.muted.add(w.p); else this.muted.delete(w.p)
    this.players.set(w.p, {p: w.p, name: w.n, k: w.k, a: w.a, l: w.l, av: w.av ?? 0, b: w.b ?? 0,
      paint: w.paint ?? 0, decal: w.decal ?? 0,
      buffer, pose: {x: w.x, y: w.y, z: w.z, r: w.r}, speed: 0, stride: 0})
  }

  handle(m: ServerMessage) {
    const t = this.now()
    switch (m.t) {
      case 'welcome':
        this.code = m.code; this.you = m.you; this.host = m.host; this.locked = m.locked; this.max = m.max
        this.profile = m.pf === 1
        this.theftSupported = m.vt === 1
        this.theme = m.theme ?? 0; this.paint = this.decal = 0
        // A fresh record starts at full rate; the server follows up with `pace` if it differs.
        this.sendHz = SEND_HZ
        this.players.clear()
        for (const p of m.players) this.add(p, t)
        // Fresh connection: the next send carries the full state.
        this.lastSent = null
        if (m.world) this.events.world(m.world)
        this.events.welcomed?.()
        break
      case 'join': this.add(m.pl, t); this.events.joined?.(); break
      case 'leave': {
        const peer = this.players.get(m.p), pose = peer?.buffer.newest
        this.players.delete(m.p); this.muted.delete(m.p)
        this.events.left?.(m.p, peer && pose && !peer.b ? {x: pose.x, z: pose.z, k: peer.k} : undefined)
        break
      }
      case 'd': {
        const r = this.players.get(m.p)
        if (!r) return
        const last = r.buffer.newest ?? {x: 0, y: 0, z: 0, r: 0}
        if (m.k !== undefined) r.k = m.k
        if (m.a !== undefined) r.a = m.a
        if (m.l !== undefined) r.l = m.l
        if (m.av !== undefined) r.av = m.av
        const roomChanged = m.b !== undefined && m.b !== r.b
        if (roomChanged || m.x !== undefined || m.y !== undefined || m.z !== undefined || m.r !== undefined) {
          const pose = {x: m.x ?? last.x, y: m.y ?? last.y, z: m.z ?? last.z, r: m.r ?? last.r}
          if (roomChanged) {
            r.b = m.b!
            r.buffer = new InterpolationBuffer()
            r.pose = pose
            r.speed = r.stride = 0
          }
          r.buffer.push(t, pose)
        }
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
      case 'amb': {
        // Only the current host's world is believed; the server stamps the sender.
        if (m.p !== this.host || m.p === this.you) return
        const {t: _t, p: _p, ...snapshot} = m
        this.events.ambient?.(snapshot)
        return
      }
      case 'theft-result':
      case 'theft-status':
      case 'theft-claims':
        if (this.theftSupported) this.events.theft?.(m)
        return
      case 'world': this.events.world({h: m.h, rw: m.rw}); return
      case 'coop': this.events.coop(m.p, m.m); return
      case 'story': this.events.story?.(m); return
      case 'style': {
        const kind = STYLE_KINDS[m.k], failure = m.r === undefined ? undefined : STYLE_FAILURES[m.r]
        if (m.r === undefined) {
          if (kind === 'theme') this.theme = m.v
          else if (m.p === this.you) this[kind] = m.v
          else {
            const peer = this.players.get(m.p)
            if (peer) peer[kind] = m.v
          }
        }
        this.events.style?.(m.p, kind, m.v, failure)
        break
      }
      case 'pace':
        this.sendHz = Math.min(SEND_HZ, Math.max(1, m.hz))
        return
      case 'fix':
        // Our own position was clamped by the server; send a full state next time.
        this.lastSent = null
        return
      default: return
    }
    this.events.changed()
  }

  /** Advances remote poses to render time and sends the own state at sendHz as a delta. */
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
    const interval = 1 / this.sendHz
    this.sendClock += dt
    if (this.sendClock < interval) return
    // Never bank more than one interval, so a long frame (or a rate change) cannot cause a burst.
    this.sendClock = Math.min(this.sendClock - interval, interval)
    this.sendState(local)
  }

  /** A periodic full payload rides on the next changed update to repair stale checkpoint fields. */
  sendState(local: PlayerFields) {
    const now: PlayerFields = {x: q(local.x, .01), y: q(local.y, .01), z: q(local.z, .01), r: q(local.r, .001), k: local.k, a: local.a, l: local.l,
      ...(local.av === undefined ? {} : {av: local.av}), ...(this.map ? {b: local.b ?? 0} : {})}
    const prev = this.lastSent
    const delta: PlayerDelta = {}
    for (const f of FIELDS) {
      const value = now[f], before = prev?.[f]
      if (value === undefined) continue
      const changed = before === undefined || (f === 'r' ? Math.abs(value - before) > .002 : f === 'x' || f === 'y' || f === 'z' ? Math.abs(value - before) >= .02 : value !== before)
      if (changed) delta[f] = value
    }
    if (!Object.keys(delta).length) return false
    const at = this.now()
    const roomChanged = now.b !== prev?.b
    const full = !prev || roomChanged || at - this.lastFullAt >= STATE_REFRESH_SECONDS
    const fields = full ? now : delta
    const warp = !prev || roomChanged || Math.hypot(now.x - prev.x, now.z - prev.z) > warpDistanceAfter(at - this.lastSentAt, this.sendHz)
    if (!this.conn.send({t: 'st', s: ++this.seq, ...fields, ...(warp ? {w: 1 as const} : {})})) return false
    this.lastSentAt = at
    if (full) this.lastFullAt = at
    // Keep unchanged fields from the previous send so small drifts accumulate correctly.
    this.lastSent = full ? now : {...prev, ...delta} as PlayerFields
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
  /** Host only: shares the nearby ambient world. `build` receives the next sequence number and
   * is not called when the send would be over the client-side rate limit. */
  sendAmbient(build: (n: number) => AmbientSnapshot) {
    if (!this.isHost || !this.open || !take(this.ambBucket, RATE.amb, this.now() * 1000)) return false
    const n = this.ambSeq = (this.ambSeq + 1) & 0xffff
    if (!this.conn.send({t: 'amb', ...build(n)})) return false
    this.ambientSent++
    return true
  }
  sendTheft(request: number, target: TheftWire) {
    return this.theftSupported && this.conn.send({t: 'theft', request, target})
  }
  sendCoop(m: CoopWire) { return this.conn.send({t: 'coop', m}) }
  sendStory(m: StoryWire) { return this.conn.send({t: 'story', m}) }
  sendStyle(kind: CosmeticKind, preset: number) {
    const k = STYLE_KINDS.indexOf(kind)
    return k >= 0 && isCosmeticPreset(kind, preset) && this.conn.send({t: 'style', k, v: preset})
  }
}
