/** Lobby rules with no Cloudflare dependencies, so unit tests can run them directly.
 * The Durable Object (lobby.ts) owns sockets and storage and forwards everything here. */
import {
  AMBIENT_RANGE, AMBIENT_SLACK, POLICE_FORMS, vehicleKindsForMap, CLOSE_CODES, DEFAULT_MAX_PLAYERS, FAR_HZ, FAR_UPDATE_MS, MAX_PLAYERS_LIMIT, MIN_PLAYERS_LIMIT, MOVE_BURST_SECONDS, MOVE_SLACK, NEAR_ENTER, NEAR_EXIT,
  REPORT_REASONS, SEND_HZ, STYLE_FAILURES, STYLE_KINDS, boundsForMap, displayName, encode, hash53, heightCeiling, ambientNear, protocolForMap, speedLimit, HEIGHT_MIN,
  type AmbientSnapshot, type ClientMessage, type ErrorCode, type LeaveReason, type PlayerDelta, type PlayerFields, type PlayerWire, type ServerMessage,
  type StyleFailure, type StylePreset, type WorldState,
} from '../../src/online/protocol'
import {RATE, RATE_STRIKES, bucket, take, type Bucket} from '../../src/online/tokenBucket'
import {FIRST_SHOP_OUTFIT, avatarOutfit, freeAvatar, isAvatarId, isShopOutfit} from '../../src/entities/avatars'
import {getCosmetic, isCosmeticPreset, outfitByPreset, type CosmeticKind} from '../../src/core/customization'
import {REPLICA_ONLINE_SPAWN, type OnlineMapId} from '../../src/online/mapIdentity'
import {THEFT_HISTORY_LIMIT, THEFT_HISTORY_PAGE, theftKey, theftWireKey, type TheftRecord} from '../../src/online/theft'

export type LobbyMeta = {
  code: string; max: number; locked: boolean; host: number; blocked: string[]; world: WorldState | null; created: number
  map?: OnlineMapId
  /** When the shared clock was last written (so a woken lobby does not write it again early). */
  worldAt?: number
  /** The lobby's first player has been credited with hosting (only ever one creator). */
  creatorCredited?: boolean
  /** Shared lobby theme is a room choice and can outlive the original host. */
  theme?: number
  /** Replica source removals persist while the lobby exists, including across host changes. */
  thefts?: TheftRecord[]
}
/** Seats of players who left or dropped recently (sid key -> [pid, left at]), kept in storage so
 * the rejoin grace survives hibernation. */
export type RecentSeats = Record<string, [number, number]>
/** A verified anonymous profile (see server/src/profiles.ts). Never sent to other players. */
export type ProfileRef = {id: string; tv: number}
/** Server-measured progress waiting to be written to the profile store. */
export type Credit = {profile: ProfileRef; seconds: number; meters: number; sessions: number; hosted: number;
  earnedSeconds?: number; earnReceipt?: string; earnedDay?: number}
/** Everything about one player. JSON-safe so it can live in a WebSocket attachment
 * (which must stay under 2 KiB: a unit test checks a full record). */
export type PlayerRecord = PlayerFields & {
  pid: number; conn: string; sid: string; name: string; joined: number; placed: boolean
  av: number
  vehicleTheft?: 1
  /** Full deltas must carry a later zero reset for a player who selected a preset. */
  avatarSeen?: 1
  paint?: number; decal?: number
  /** Town Shop outfit skus this connection's profile was verified to own. */
  outfits?: number[]
  moveAt: number; budget: number; strikes: number
  /** The `amb` bucket is made on first use (only the host sends it), keeping attachments small. */
  buckets: Record<Exclude<keyof typeof RATE, 'amb'>, Bucket> & {amb?: Bucket}
  /** Players currently getting this player's full-rate updates (kept symmetric). */
  near: number[]
  /** Last time this player's full state went to players who are far away. */
  farAt: number
  /** Far players have not seen this player's latest position yet (see flushFar). */
  farPend: boolean
  /** Send rate this client was told to use. */
  pace: number
  profile?: ProfileRef
  /** Active play time and distance not yet credited to the profile. */
  pendSeconds: number; pendMeters: number; lastSt: number
  /** Whether this connection's session / hosting has been counted yet. */
  counted: boolean; hosted: boolean
  /** Active play seconds in this seat (a session counts once this reaches SESSION_MIN_SECONDS). */
  active: number
  /** Wallet time and receipt sequence are independent of the existing progress counters. */
  earnSeat?: string; earnOrdinal?: number; earnedPending?: number; earnedDay?: number
}
export interface LobbySink {
  send(conn: string, message: ServerMessage): void
  /** Reuse the same encoding when several sockets receive the same message. */
  sendRaw?(conn: string, data: string): void
  close(conn: string, code: number, reason: string): void
  /** Server-side log (reports, moderation). Never includes session ids. */
  log(entry: Record<string, unknown>): void
  /** Persist lobby settings (lock, host, block list, world). */
  save(meta: LobbyMeta): void
  /** Persist the rejoin-grace seats (only written when a player leaves or drops). */
  saveRecent?(recent: RecentSeats): void
  /** Write server-measured progress to the player's anonymous profile (optional). */
  credit?(credit: Credit): void
  ownsCosmetic?(profile: ProfileRef, sku: number): Promise<boolean>
  /** The number of players changed (for the counts-only health endpoint). */
  count?(players: number): void
}

export const BLOCK_LIST_LIMIT = 200
/** Minimum time between storage writes caused only by the shared clock moving. */
export const WORLD_SAVE_MS = 60 * 1000
/** Seconds a dropped player may come back with the same name, even into a locked lobby. */
export const REJOIN_GRACE = 60
/** A gap between state messages longer than this is not counted as active play. */
export const ACTIVE_GAP_MS = 5000
/** Long sessions write their progress at least this often (seconds of active play). */
export const CREDIT_EVERY_SECONDS = 600
/** A visit counts as a session (profile stat) only after this much active play, so join/leave
 * loops neither farm sessions nor spend database writes. */
export const SESSION_MIN_SECONDS = 30
/** Maximum scheduled delay before movement-only changes are checkpointed. */
export const POSITION_SAVE_MS = 2000
/** Workerd waits 10 idle seconds before normal hibernation, after the checkpoint timer ran. */
const HIBERNATION_IDLE_SECONDS = 10
const EARN_TRAVEL_GAP_SECONDS = 2
const EARN_MIN_METERS_PER_SECOND = .65
const MS_PER_DAY = 86_400_000
const SEAT_UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

export function newMeta(code: string, max = DEFAULT_MAX_PLAYERS, now = Date.now(), map?: OnlineMapId): LobbyMeta {
  const m = Number.isFinite(max) ? Math.round(max) : DEFAULT_MAX_PLAYERS
  return {code, max: Math.min(MAX_PLAYERS_LIMIT, Math.max(MIN_PLAYERS_LIMIT, m)), locked: false, host: 0, blocked: [], world: null, created: now, ...(map ? {map} : {})}
}

/** After a failed ownership check, the same outfit is not looked up again for this long. */
const OUTFIT_RETRY_MS = 10_000

const wire = (r: PlayerRecord): PlayerWire => ({p: r.pid, n: r.name, x: r.x, y: r.y, z: r.z, r: r.r, k: r.k, a: r.a, l: r.l,
  ...(r.b === undefined ? {} : {b: r.b}),
  ...(r.av ? {av: r.av} : {}), ...(r.paint ? {paint: r.paint} : {}), ...(r.decal ? {decal: r.decal} : {})})
const full = (r: PlayerRecord): ServerMessage => ({t: 'd', p: r.pid, x: r.x, y: r.y, z: r.z, r: r.r, k: r.k, a: r.a, l: r.l,
  ...(r.b === undefined ? {} : {b: r.b}), ...(r.avatarSeen ? {av: r.av} : {})})
const FIELDS = ['x', 'y', 'z', 'r', 'k', 'a', 'l'] as const
const without = (list: number[], pid: number) => { const i = list.indexOf(pid); if (i >= 0) list.splice(i, 1); return i >= 0 }

export class LobbyCore {
  readonly players = new Map<number, PlayerRecord>()
  /** Changes that must be copied into the attachment in the same event. */
  readonly dirty = new Set<number>()
  /** Movement, budgets and uncredited progress can share a timed checkpoint. */
  readonly movementDirty = new Set<number>()
  private avatarSavedAt = new Map<number, number>()
  private pendingStyles = new WeakMap<PlayerRecord, Map<CosmeticKind, symbol>>()
  private pendingOutfits = new WeakMap<PlayerRecord, {av: number; checking: boolean; denied: Map<number, number>}>()
  private restored = new Set<number>()
  private recent = new Map<string, {pid: number; at: number}>()
  private worldSaved: number
  private readonly stolen = new Set<string>()
  private ambientForTheft: {snapshot: AmbientSnapshot; at: number} | null = null
  constructor(readonly meta: LobbyMeta, private readonly sink: LobbySink) {
    this.worldSaved = meta.worldAt ?? 0
    for (const {target} of meta.thefts ?? []) this.stolen.add(theftWireKey(target))
    if (meta.theme !== undefined && !isCosmeticPreset('theme', meta.theme)) delete meta.theme
    // Lobbies saved by an older build: if someone has ever been host, the creator was credited.
    meta.creatorCredited ??= !!meta.host
  }

  get size() { return this.players.size }
  /** Hashed with the lobby code: the raw session id never leaves the connection. */
  sidKey(sid: string) { return hash53(sid, hash53(this.meta.code)).toString(36) }
  private bySid(key: string) { for (const r of this.players.values()) if (r.sid === key) return r; return null }
  private conn(pid: number) { return this.players.get(pid)?.conn }

  /** Re-adds a player after the Durable Object woke from hibernation. Records saved by an
   * older build get the fields added since. */
  restore(record: PlayerRecord) {
    if (!record.earnSeat && SEAT_UUID.test(record.conn)) record.earnSeat = record.conn
    record.av = record.l < 2 && isAvatarId(record.av) ? record.av : 0
    if (record.outfits !== undefined) record.outfits = record.outfits.filter(sku => outfitByPreset(sku - 101 + FIRST_SHOP_OUTFIT)?.sku === sku)
    if (isShopOutfit(avatarOutfit(record.av)) && !this.ownsOutfit(record, avatarOutfit(record.av))) record.av = freeAvatar(record.av)
    if (record.av) record.avatarSeen = 1
    record.buckets.story ??= bucket(RATE.story, record.moveAt)
    record.buckets.style ??= bucket(RATE.style, record.moveAt)
    record.buckets.theft ??= bucket(RATE.theft, record.moveAt)
    if (record.paint !== undefined && !isCosmeticPreset('paint', record.paint)) delete record.paint
    if (record.decal !== undefined && !isCosmeticPreset('decal', record.decal)) delete record.decal
    record.near ??= []; record.farAt ??= 0; record.farPend ??= false; record.pace ??= SEND_HZ
    record.pendSeconds ??= 0; record.pendMeters ??= 0; record.lastSt ??= 0; record.counted ??= false; record.hosted ??= false; record.active ??= 0
    this.players.set(record.pid, record)
    if (record.placed) this.restored.add(record.pid)
  }

  /** Re-loads the rejoin-grace seats after the Durable Object woke from hibernation. */
  restoreRecent(saved: RecentSeats | null | undefined, now = Date.now()) {
    if (!saved || typeof saved !== 'object') return
    for (const [key, v] of Object.entries(saved)) {
      if (!Array.isArray(v) || !Number.isInteger(v[0]) || !Number.isFinite(v[1]) || now - v[1] > REJOIN_GRACE * 1000) continue
      this.recent.set(key, {pid: v[0], at: v[1]})
    }
  }

  private saveRecent(now: number) {
    const out: RecentSeats = {}
    for (const [k, v] of this.recent) if (now - v.at > REJOIN_GRACE * 1000) this.recent.delete(k); else out[k] = [v.pid, v.at]
    this.sink.saveRecent?.(out)
  }

  private freePid(preferred?: number) {
    if (preferred && !this.players.has(preferred)) return preferred
    for (let p = 1; p <= 255; p++) if (!this.players.has(p)) return p
    return 0
  }

  private fanout(message: ServerMessage) {
    let data: string | undefined
    return (conn: string) => {
      if (this.sink.sendRaw) this.sink.sendRaw(conn, data ??= encode(message))
      else this.sink.send(conn, message)
    }
  }

  private broadcast(message: ServerMessage, except = 0) {
    const send = this.fanout(message)
    for (const r of this.players.values()) if (r.pid !== except) send(r.conn)
  }

  /** Admits a socket that said hello. On success the welcome snapshot has been sent.
   * `profile` must already be verified by the caller. `busy` means the server-wide player cap is
   * reached: new players are refused, but a seat this browser holds (or just dropped) is not. */
  join(sid: string, conn: string, now: number, profile?: ProfileRef, busy = false, map?: OnlineMapId, vehicleTheft = false): {pid: number} | {error: ErrorCode} {
    if (map !== this.meta.map) return {error: 'map'}
    if (map && !vehicleTheft && this.stolen.size) return {error: 'version'}
    const key = this.sidKey(sid)
    if (this.meta.blocked.includes(key)) return {error: 'blocked'}
    const existing = this.bySid(key)
    // One seat per profile per lobby: a copied token in a second seat earns nothing twice.
    if (profile) { const id = profile.id; if ([...this.players.values()].some(o => o !== existing && o.profile?.id === id)) profile = undefined }
    if (existing) {
      // Same browser reconnecting while its old socket lingers: take over the seat.
      const old = existing.conn
      existing.conn = conn
      if (map && vehicleTheft) existing.vehicleTheft = 1
      else delete existing.vehicleTheft
      this.pendingStyles.delete(existing)
      // The new hello decides the profile (it may have been restored, i.e. a newer token
      // version, or deleted). Progress so far goes to the profile it was earned under.
      if (existing.profile?.id !== profile?.id || existing.profile?.tv !== profile?.tv) {
        this.credit(existing)
        existing.earnedPending = 0
        delete existing.earnedDay
        this.clearPersonalStyles(existing)
        if (existing.profile?.id !== profile?.id) { existing.counted = false; existing.active = 0 }
        if (profile) existing.profile = profile
        else delete existing.profile
      }
      this.sink.close(old, CLOSE_CODES.replaced, 'replaced')
      this.welcome(existing)
      this.publishTheftStatus()
      this.dirty.add(existing.pid)
      return {pid: existing.pid}
    }
    const recent = this.recent.get(key)
    const graced = !!recent && now - recent.at <= REJOIN_GRACE * 1000
    if (this.meta.locked && !graced) return {error: 'locked'}
    if (this.players.size >= this.meta.max) return {error: 'full'}
    if (busy && !graced) return {error: 'busy'}
    const pid = this.freePid(graced ? recent!.pid : undefined)
    if (!pid) return {error: 'full'}
    // The grace entry stays (no storage write here); a later kick removes it (see leave).
    const seed = hash53(key)
    const rules = (Object.keys(RATE) as (keyof typeof RATE)[]).filter(k => k !== 'amb')
    // The very first player of a new lobby is the one who made it (a one-shot flag: after the
    // lobby empties, host is 0 again, but a later player is not the creator).
    const creator = !this.meta.creatorCredited
    if (creator) this.meta.creatorCredited = true
    const record: PlayerRecord = {
      pid, conn, sid: key, name: displayName(seed), joined: now, placed: false, moveAt: now, budget: 0, strikes: 0,
      ...(map ? {...REPLICA_ONLINE_SPAWN, b: 0, ...(vehicleTheft ? {vehicleTheft: 1 as const} : {})} : {x: 0, y: 0, z: 0, r: 0}), k: 0, a: 0, l: 0, av: 0,
      buckets: Object.fromEntries(rules.map(k => [k, bucket(RATE[k], now)])) as PlayerRecord['buckets'],
      near: [], farAt: 0, farPend: false, pace: SEND_HZ, pendSeconds: 0, pendMeters: 0, lastSt: 0, counted: false, hosted: creator, active: 0,
      ...(SEAT_UUID.test(conn) ? {earnSeat: conn} : {}),
      ...(profile ? {profile} : {}),
    }
    // Until a player has sent a position they count as near everyone, so the first state
    // they send (and everyone else's) arrives in full.
    for (const o of this.players.values()) { o.near.push(pid); record.near.push(o.pid); this.dirty.add(o.pid) }
    this.players.set(pid, record)
    this.dirty.add(pid)
    if (!this.meta.host || !this.players.has(this.meta.host)) { this.meta.host = pid; this.sink.save(this.meta) }
    else if (creator) this.sink.save(this.meta)
    this.welcome(record)
    this.publishTheftStatus()
    this.broadcast({t: 'join', pl: wire(record)}, pid)
    for (const o of this.players.values()) if (o.pid !== pid) this.pace(o)
    this.sink.count?.(this.players.size)
    return {pid}
  }

  /** Tells a client how fast to send: full rate when someone is near, slow when alone. */
  private pace(r: PlayerRecord) {
    const want = !r.placed || r.near.length ? SEND_HZ : FAR_HZ
    if (r.pace === want) return
    r.pace = want
    this.dirty.add(r.pid)
    this.sink.send(r.conn, {t: 'pace', hz: want})
  }

  /** Hands server-measured progress to the profile store. */
  private credit(r: PlayerRecord) {
    if (!r.profile) { r.pendSeconds = r.pendMeters = r.earnedPending = 0; return }
    const seconds = Math.floor(r.pendSeconds), meters = Math.floor(r.pendMeters)
    const sessions = !r.counted && r.active >= SESSION_MIN_SECONDS ? 1 : 0, hosted = r.hosted ? 1 : 0
    const earnedSeconds = Math.floor(r.earnedPending ?? 0)
    // Nothing to write (e.g. a join/leave loop): no database write at all.
    if (!seconds && !meters && !sessions && !hosted && !earnedSeconds) return
    r.pendSeconds -= seconds; r.pendMeters -= meters
    if (sessions) r.counted = true
    r.hosted = false
    this.dirty.add(r.pid)
    const grant: Credit = {profile: r.profile, seconds, meters, sessions, hosted}
    if (earnedSeconds && r.earnSeat && r.earnedDay !== undefined) {
      r.earnedPending = (r.earnedPending ?? 0) - earnedSeconds
      r.earnOrdinal = (r.earnOrdinal ?? 0) + 1
      Object.assign(grant, {earnedSeconds, earnReceipt: `${r.earnSeat}:${r.earnOrdinal}`, earnedDay: r.earnedDay})
    }
    this.sink.credit?.(grant)
  }

  private earnTravel(r: PlayerRecord, dt: number, meters: number, now: number) {
    if (!r.profile || !r.earnSeat || dt <= 0 || dt > EARN_TRAVEL_GAP_SECONDS || meters < dt * EARN_MIN_METERS_PER_SECOND) return
    const day = Math.floor(now / MS_PER_DAY)
    if (r.earnedDay !== day) {
      if (r.earnedDay !== undefined) this.credit(r)
      r.earnedDay = day
      r.earnedPending = 0
    }
    r.earnedPending = (r.earnedPending ?? 0) + dt
  }

  private welcome(r: PlayerRecord) {
    this.sink.send(r.conn, {
      t: 'welcome', v: protocolForMap(this.meta.map), you: r.pid, code: this.meta.code, host: this.meta.host, locked: this.meta.locked, max: this.meta.max,
      players: [...this.players.values()].map(wire), world: this.meta.world, ...(r.profile ? {pf: 1 as const} : {}),
      ...(this.meta.map ? {map: this.meta.map, ...(r.vehicleTheft ? {vt: 1 as const} : {})} : {}),
      ...(this.meta.theme ? {theme: this.meta.theme} : {}),
    })
    if (r.pace !== SEND_HZ) this.sink.send(r.conn, {t: 'pace', hz: r.pace})
    if (r.vehicleTheft && this.meta.thefts) {
      for (let i = 0; i < this.meta.thefts.length; i += THEFT_HISTORY_PAGE) {
        this.sink.send(r.conn, {t: 'theft-claims', claims: this.meta.thefts.slice(i, i + THEFT_HISTORY_PAGE)})
      }
    }
  }

  /** Removes a player and migrates the host seat if needed. Ignores stale connections. */
  leave(pid: number, why: LeaveReason, conn?: string, now = Date.now()) {
    const r = this.players.get(pid)
    if (!r || (conn !== undefined && r.conn !== conn)) return false
    this.credit(r)
    this.players.delete(pid)
    this.dirty.delete(pid)
    this.movementDirty.delete(pid)
    this.avatarSavedAt.delete(pid)
    this.restored.delete(pid)
    for (const o of this.players.values()) if (without(o.near, pid)) { this.dirty.add(o.pid); this.pace(o) }
    // Storage is written only when the grace list changes: a left/dropped player, or a kicked
    // one whose earlier grace entry must not let them back into a locked lobby.
    if (why === 'left' || why === 'dropped') { this.recent.set(r.sid, {pid, at: now}); this.saveRecent(now) }
    else if (this.recent.delete(r.sid)) this.saveRecent(now)
    this.broadcast({t: 'leave', p: pid, why})
    if (this.meta.host === pid) this.migrateHost()
    this.publishTheftStatus()
    this.sink.count?.(this.players.size)
    return true
  }

  /** The longest-connected player becomes host. */
  private migrateHost() {
    this.ambientForTheft = null
    let next: PlayerRecord | null = null
    for (const r of this.players.values()) if (!next || r.joined < next.joined || (r.joined === next.joined && r.pid < next.pid)) next = r
    this.meta.host = next?.pid ?? 0
    this.sink.save(this.meta)
    if (next) this.broadcast({t: 'host', p: next.pid})
  }

  private strike(r: PlayerRecord) {
    if (++r.strikes < RATE_STRIKES) return
    this.sink.send(r.conn, {t: 'err', code: 'rate'})
    const conn = r.conn
    this.leave(r.pid, 'dropped')
    this.sink.close(conn, CLOSE_CODES.rate, 'rate')
  }

  /** A message that failed validation. A few are tolerated; floods disconnect. */
  invalid(pid: number) { const r = this.players.get(pid); if (r) this.strike(r) }

  message(pid: number, m: ClientMessage, now: number) {
    const r = this.players.get(pid)
    if (!r) return
    if (!take(r.buckets.all, RATE.all, now)) { this.strike(r); return }
    switch (m.t) {
      case 'st': return this.move(r, m, now)
      case 'chat':
        if (!take(r.buckets.chat, RATE.chat, now)) return this.strike(r)
        return this.broadcast({t: 'chat', p: pid, id: m.id})
      case 'rep': {
        if (!take(r.buckets.report, RATE.report, now)) return this.strike(r)
        const target = this.players.get(m.p)
        if (!target || target.pid === pid) return
        this.sink.log({type: 'report', lobby: this.meta.code, reporter: r.name, reported: target.name, reason: REPORT_REASONS[m.r], at: new Date(now).toISOString()})
        return this.sink.send(r.conn, {t: 'ack', what: 'report'})
      }
      case 'host': {
        if (!take(r.buckets.host, RATE.host, now)) return this.strike(r)
        if (this.meta.host !== pid) return
        if (m.a === 'lock' || m.a === 'unlock') {
          // No storage write or broadcast when nothing changes (spam would burn free-plan writes).
          if (this.meta.locked === (m.a === 'lock')) return
          this.meta.locked = m.a === 'lock'
          this.sink.save(this.meta)
          return this.broadcast({t: 'lock', on: this.meta.locked})
        }
        const target = this.players.get(m.p!)
        if (!target || target.pid === pid) return
        if (m.a === 'block' && !this.meta.blocked.includes(target.sid)) {
          this.meta.blocked.push(target.sid)
          if (this.meta.blocked.length > BLOCK_LIST_LIMIT) this.meta.blocked.shift()
          this.sink.save(this.meta)
        }
        const why = m.a === 'block' ? 'blocked' : 'kicked'
        this.sink.log({type: why, lobby: this.meta.code, by: r.name, target: target.name, at: new Date(now).toISOString()})
        this.sink.send(target.conn, {t: 'err', code: why})
        const conn = target.conn
        this.leave(target.pid, why)
        return this.sink.close(conn, CLOSE_CODES[why], why)
      }
      case 'amb': {
        // Only the host's world is shared. Guests have nothing to say here, so it is ignored.
        if (this.meta.host !== pid) return
        if (!take(r.buckets.amb ??= bucket(RATE.amb, now), RATE.amb, now)) return this.strike(r)
        if (this.players.size < 2) return
        // Interest filter: nothing further than ~120 m from every player in the open world is relayed.
        const centers: {x: number; z: number}[] = []
        for (const o of this.players.values()) if (o.placed && !o.b) centers.push(o)
        const {t: _t, ...snapshot} = m
        const nearby = ambientNear(snapshot, centers, AMBIENT_RANGE + AMBIENT_SLACK)
        const theftEnabled = this.theftEnabled()
        if (theftEnabled) {
          nearby.c = nearby.c.filter(row => !this.stolen.has(theftKey({type: 'traffic', id: row[0], generation: row[5]})))
          nearby.o = nearby.o.filter(row => !this.stolen.has(theftKey({type: 'police', id: row[0], generation: row[5]})))
          this.ambientForTheft = {snapshot: nearby, at: now}
        } else if (this.meta.map) {
          // v5 browsers that predate theft still require the original five-item tuples.
          nearby.c = nearby.c.map(([i, k, x, z, a]) => [i, k, x, z, a])
          nearby.o = nearby.o.map(([i, k, x, z, a]) => [i, k, x, z, a])
        }
        return this.broadcast({t: 'amb', p: pid, ...nearby}, pid)
      }
      case 'world':
        if (!take(r.buckets.world, RATE.world, now) || this.meta.host !== pid) return
        {
          const before = this.meta.world
          this.meta.world = {h: m.h, rw: m.rw}
          // The host re-sends the clock every few seconds. Keep it in memory and write storage
          // at most once a minute (or when the regional switch flips) so a long session does not
          // burn the free plan's daily storage writes.
          if (!before || before.rw !== m.rw || now - this.worldSaved >= WORLD_SAVE_MS) { this.worldSaved = this.meta.worldAt = now; this.sink.save(this.meta) }
        }
        return this.broadcast({t: 'world', h: m.h, rw: m.rw}, pid)
      case 'coop': {
        if (!take(r.buckets.coop, RATE.coop, now)) return this.strike(r)
        // The server stamps the sender; clients cannot speak for each other.
        const stamped = {...m.m, from: `p${pid}`}
        if (stamped.type === 'intent') {
          // Partner seats send intents to the host, who runs the heist rules.
          if (this.meta.host === pid) return
          const host = this.conn(this.meta.host)
          if (host) this.sink.send(host, {t: 'coop', p: pid, m: stamped})
          return
        }
        if (this.meta.host !== pid) return
        return this.broadcast({t: 'coop', p: pid, m: stamped}, pid)
      }
      case 'story': {
        if (!take(r.buckets.story, RATE.story, now)) return this.strike(r)
        if (m.m.k !== 'act') {
          if (this.meta.host === pid) this.broadcast({t: 'story', p: pid, m: m.m}, pid)
          return
        }
        if (this.meta.host === pid) return
        const host = this.conn(this.meta.host)
        if (!host) return
        this.sink.send(host, {t: 'story', p: pid, m: m.m,
          q: r.placed && !r.b ? [Math.round(r.x * 100), Math.round(r.z * 100), r.k] : null,
        })
        return
      }
      case 'theft': return this.claimTheft(r, m, now)
      case 'style': return this.requestStyle(r, m, now)
      case 'bye': {
        const conn = r.conn
        this.leave(pid, 'left', undefined, now)
        return this.sink.close(conn, 1000, 'bye')
      }
      case 'hb': return
      case 'hello': return this.strike(r)
    }
  }

  private theftEnabled() {
    if (!this.meta.map || !this.players.size) return false
    for (const player of this.players.values()) if (!player.vehicleTheft) return false
    return true
  }

  private publishTheftStatus() {
    if (!this.meta.map) return
    const enabled = this.theftEnabled()
    for (const player of this.players.values()) if (player.vehicleTheft) this.sink.send(player.conn, {t: 'theft-status', enabled})
  }

  private claimTheft(r: PlayerRecord, message: Extract<ClientMessage, {t: 'theft'}>, now: number) {
    const deny = () => this.sink.send(r.conn, {t: 'theft-result', request: message.request, claim: null})
    if (!r.vehicleTheft || !this.theftEnabled()) return deny()
    if (!take(r.buckets.theft, RATE.theft, now)) return deny()
    const [type, id, generation, kind, x, y, z, , paint] = message.target
    // The server measures the requester against the last position recorded on this connection.
    // A few metres of slack cover the full length of an aircraft and movement between updates.
    if (!r.placed || r.b || r.k || Math.hypot(x - r.x, z - r.z) > 10 || Math.abs(y - r.y) > 7) return deny()
    if (type === 3 && (id < 2000 || id > 2012)) return deny()
    const key = theftWireKey(message.target)
    if (this.stolen.has(key) || this.stolen.size >= THEFT_HISTORY_LIMIT) return deny()

    // Guests can take moving traffic only if the current host published that exact generation.
    // The host is already the authority on local traffic and may also be alone in the invite.
    if (type <= 1 && r.pid !== this.meta.host) {
      const latest = this.ambientForTheft
      if (!latest || now - latest.at > 1500) return deny()
      const row = (type === 0 ? latest.snapshot.c : latest.snapshot.o).find(e => e[0] === id && (e[5] ?? 0) === generation)
      if (!row || Math.hypot(x - row[2], z - row[3]) > 6) return deny()
      const wireKind = type === 0 ? row[1] : vehicleKindsForMap(this.meta.map).indexOf(POLICE_FORMS[row[1]] as 'Patrol')
      if (kind !== wireKind || (row[6] !== undefined && row[6] !== paint)) return deny()
    }

    const claim: TheftRecord = {owner: r.pid, target: message.target}
    this.stolen.add(key)
    const claims = this.meta.thefts ??= []
    claims.push(claim)
    this.sink.save(this.meta)
    this.broadcast({t: 'theft-claims', claims: [claim], live: 1}, r.pid)
    this.sink.send(r.conn, {t: 'theft-result', request: message.request, claim})
  }

  private styleReply(r: PlayerRecord, {k, v}: StylePreset, failure?: StyleFailure) {
    this.sink.send(r.conn, {t: 'style', p: r.pid, k, v, ...(failure ? {r: STYLE_FAILURES.indexOf(failure)} : {})})
  }

  private applyStyle(r: PlayerRecord, kind: CosmeticKind, {k, v}: StylePreset) {
    const current = kind === 'theme' ? this.meta.theme : r[kind]
    if ((current ?? 0) === v) { this.styleReply(r, {k, v}); return }
    if (kind === 'theme') {
      this.meta.theme = v
      this.sink.save(this.meta)
    } else {
      r[kind] = v
      this.dirty.add(r.pid)
    }
    this.broadcast({t: 'style', p: r.pid, k, v})
  }

  private clearPersonalStyles(r: PlayerRecord) {
    for (const kind of ['paint', 'decal'] as const) {
      if (!r[kind]) continue
      r[kind] = 0
      this.broadcast({t: 'style', p: r.pid, k: STYLE_KINDS.indexOf(kind), v: 0}, r.pid)
    }
  }

  private requestStyle(r: PlayerRecord, style: StylePreset, now: number) {
    const kind = STYLE_KINDS[style.k]
    if (!kind || !isCosmeticPreset(kind, style.v)) return this.strike(r)
    if (!take(r.buckets.style, RATE.style, now)) return this.styleReply(r, style, 'busy')
    if (kind === 'theme' && this.meta.host !== r.pid) return this.styleReply(r, style, 'host')
    let pending = this.pendingStyles.get(r)
    if (style.v === 0) {
      // A reset can supersede an older authorization request still waiting on D1.
      pending?.delete(kind)
      return this.applyStyle(r, kind, style)
    }
    const item = getCosmetic(kind, style.v), profile = r.profile, owns = this.sink.ownsCosmetic
    if (!item || !profile) return this.styleReply(r, style, 'profile')
    if (!owns) return this.styleReply(r, style, 'unavailable')
    if (!pending) { pending = new Map(); this.pendingStyles.set(r, pending) }
    if (pending.has(kind)) return this.styleReply(r, style, 'busy')
    const request = Symbol(), conn = r.conn, checking = pending
    checking.set(kind, request)
    const current = () => checking.get(kind) === request && this.players.get(r.pid) === r && r.conn === conn && r.profile === profile
    return owns(profile, item.sku).then(owned => {
      if (!current()) return
      if (kind === 'theme' && this.meta.host !== r.pid) return this.styleReply(r, style, 'host')
      if (!owned) return this.styleReply(r, style, 'owned')
      this.applyStyle(r, kind, style)
    }).catch(() => {
      if (current()) this.styleReply(r, style, 'unavailable')
    }).finally(() => {
      if (checking.get(kind) === request) checking.delete(kind)
    })
  }

  private ownsOutfit(r: PlayerRecord, outfit: number) {
    const sku = outfitByPreset(outfit)?.sku
    return sku !== undefined && !!r.outfits?.includes(sku)
  }

  /** Free avatars pass straight through. A Town Shop outfit is shown only once the profile is
   * verified to own it (one wallet lookup, deduplicated and throttled); until then, and for
   * unknown or unowned outfits, the player wears the free default outfit. */
  private gateAvatar(r: PlayerRecord, av: number | undefined, now: number): number | undefined {
    if (av === undefined) return av
    const outfit = avatarOutfit(av), item = outfitByPreset(outfit)
    if (!isShopOutfit(outfit)) { this.pendingOutfits.delete(r); return av }
    if (!item) return freeAvatar(av)
    if (this.ownsOutfit(r, outfit)) return av
    const owns = this.sink.ownsCosmetic, profile = r.profile
    if (!owns || !profile) return freeAvatar(av)
    let state = this.pendingOutfits.get(r)
    if (!state) { state = {av, checking: false, denied: new Map()}; this.pendingOutfits.set(r, state) }
    state.av = av
    const deniedAt = state.denied.get(item.sku)
    if (state.checking || (deniedAt !== undefined && now - deniedAt < OUTFIT_RETRY_MS)) return freeAvatar(av)
    state.checking = true
    const conn = r.conn, checking = state
    void owns(profile, item.sku).then(owned => {
      checking.checking = false
      if (this.players.get(r.pid) !== r || r.conn !== conn || r.profile !== profile) return
      if (!owned) { checking.denied.set(item.sku, now); return }
      r.outfits = [...new Set([...(r.outfits ?? []), item.sku])]
      this.dirty.add(r.pid)
      if (checking.av !== av || (r.l ?? 0) >= 2 || r.av === av) return
      r.av = av
      r.avatarSeen = 1
      this.broadcast({t: 'd', p: r.pid, av}, r.pid)
    }).catch(() => { checking.checking = false; checking.denied.set(item.sku, now) })
    return freeAvatar(av)
  }

  private correctPosition(r: PlayerRecord) {
    this.sink.send(r.conn, {t: 'fix', x: r.x, y: r.y, z: r.z})
  }

  /** Authoritative sanity check: positions may only move as fast as the player could.
   * Then interest management: players near the mover get the delta at full rate, players far
   * away get one full update per FAR_UPDATE_MS (enough for the minimap). */
  private move(r: PlayerRecord, m: Extract<ClientMessage, {t: 'st'}>, now: number) {
    const next: PlayerDelta = {}
    for (const f of FIELDS) if (m[f] !== undefined && m[f] !== r[f]) next[f] = m[f]
    const room = m.b ?? r.b ?? 0
    const roomChanged = m.b !== undefined && m.b !== r.b
    const {west, east, north, south} = boundsForMap(this.meta.map, room)
    const tx = next.x ?? r.x, ty = next.y ?? r.y, tz = next.z ?? r.z
    if (roomChanged && (!m.w || m.x === undefined || m.y === undefined || m.z === undefined)) return this.correctPosition(r)
    if (room && (tx < west || tx > east || tz < north || tz > south)) return this.correctPosition(r)
    if (roomChanged) next.b = room
    // The campaign leads keep their original looks, even for clients that send a preset.
    const avatar = (next.l ?? r.l) < 2 ? this.gateAvatar(r, m.av, now) : 0
    if (r.placed && m.av !== undefined && !Object.keys(next).length) {
      // Applying a wardrobe choice while stationary should not count as active play.
      if (avatar !== undefined && avatar !== r.av) {
        r.av = avatar
        r.avatarSeen = 1
        this.checkpointAvatar(r.pid, now)
        this.broadcast({t: 'd', p: r.pid, av: avatar}, r.pid)
      }
      return
    }
    const warped = !r.placed || (m.w === 1 && take(r.buckets.warp, RATE.warp, now))
    if (roomChanged && !warped) return this.correctPosition(r)
    if (avatar !== undefined && avatar !== r.av) {
      next.av = avatar
      r.avatarSeen = 1
      this.checkpointAvatar(r.pid, now)
    }
    this.movementDirty.add(r.pid)
    // Active play time: gaps longer than ACTIVE_GAP_MS (standing still, tabbed away) do not count.
    if (r.lastSt && now - r.lastSt <= ACTIVE_GAP_MS) { const s = (now - r.lastSt) / 1000; r.pendSeconds += s; r.active += s }
    r.lastSt = now
    const k = next.k ?? r.k, a = next.a ?? r.a
    const limit = Math.max(speedLimit(k, a), speedLimit(r.k, r.a))
    const dt = Math.max(0, now - r.moveAt) / 1000
    r.moveAt = now
    const maxBudget = limit * MOVE_BURST_SECONDS + MOVE_SLACK
    const earned = r.budget + limit * dt
    r.budget = Math.min(maxBudget, earned)
    const restored = this.restored.delete(r.pid)
    // A quick wake can restore an older checkpoint after an unexpected reset. Spend elapsed
    // movement time beyond the usual burst once, bounded by the checkpoint interval. A normal
    // idle wake uses the standard budget because the checkpoint timer already ran.
    const recoveryBudget = restored && dt < HIBERNATION_IDLE_SECONDS
      ? Math.min(limit * POSITION_SAVE_MS / 1000, earned - r.budget) : 0
    const dx = tx - r.x, dz = tz - r.z, dy = this.meta.map ? ty - r.y : 0
    const dist = dy ? Math.hypot(dx, dz, dy) : Math.hypot(dx, dz)
    const placing = !r.placed
    let fixed = false
    if (warped) {
      r.placed = true
      r.budget = maxBudget
      this.dirty.add(r.pid)
    } else if (dist > r.budget + recoveryBudget) {
      // Impossible movement: clamp to the furthest legal point and tell the sender.
      const s = (r.budget + recoveryBudget) / dist
      next.x = Math.round((r.x + dx * s) * 100) / 100
      next.z = Math.round((r.z + dz * s) * 100) / 100
      if (dy) next.y = Math.round((r.y + dy * s) * 100) / 100
      r.budget = 0
      fixed = true
    } else r.budget = Math.max(0, r.budget - dist)
    if (next.y !== undefined) next.y = Math.min(heightCeiling(this.meta.map), Math.max(HEIGHT_MIN, next.y))
    if (next.x !== undefined) next.x = Math.min(east, Math.max(west, next.x))
    if (next.z !== undefined) next.z = Math.min(south, Math.max(north, next.z))
    const fromX = r.x, fromZ = r.z
    Object.assign(r, next)
    if (!warped) {
      const traveled = Math.hypot(r.x - fromX, r.z - fromZ)
      r.pendMeters += traveled
      if (!fixed && !restored && m.w !== 1) this.earnTravel(r, dt, traveled, now)
    }
    if (fixed) this.correctPosition(r)
    if (r.profile && r.pendSeconds >= CREDIT_EVERY_SECONDS) this.credit(r)
    const changed = Object.keys(next).length > 0
    // A first position equal to the defaults still places the player (interest and pace change).
    if (!changed && !placing) return
    let sendDelta: ReturnType<LobbyCore['fanout']> | undefined
    let sendFull: ReturnType<LobbyCore['fanout']> | undefined
    const farDue = now - r.farAt >= FAR_UPDATE_MS
    if (farDue) r.farAt = now
    let farMissed = false
    const touched: PlayerRecord[] = []
    for (const o of this.players.values()) {
      if (o.pid === r.pid) continue
      const wasNear = r.near.includes(o.pid)
      const d = Math.hypot(r.x - o.x, r.z - o.z)
      const isNear = !r.placed || !o.placed || ((r.b ?? 0) === (o.b ?? 0) && d <= (wasNear ? NEAR_EXIT : NEAR_ENTER))
      if (isNear !== wasNear) {
        if (isNear) { r.near.push(o.pid); o.near.push(r.pid) } else { without(r.near, o.pid); without(o.near, r.pid) }
        this.dirty.add(r.pid)
        this.dirty.add(o.pid)
        touched.push(o)
        // Both sides get the other's complete state when they come into (or leave) range.
        sendFull ??= this.fanout(full(r))
        sendFull(o.conn)
        this.sink.send(r.conn, full(o))
      } else if (!changed) continue
      else if (roomChanged || (farDue && !isNear)) (sendFull ??= this.fanout(full(r)))(o.conn)
      else if (isNear) (sendDelta ??= this.fanout({t: 'd', p: r.pid, ...next}))(o.conn)
      else farMissed = true
    }
    // Far players must still get the final position after the mover stops (flushFar).
    r.farPend = farMissed
    this.pace(r)
    for (const o of touched) this.pace(o)
  }

  /** Persist the first preset change promptly and coalesce rapid further edits. */
  private checkpointAvatar(pid: number, now: number) {
    const last = this.avatarSavedAt.get(pid)
    if (last !== undefined && now - last < POSITION_SAVE_MS) { this.movementDirty.add(pid); return }
    this.avatarSavedAt.set(pid, now)
    this.dirty.add(pid)
  }

  /** Sends far players the latest position of anyone whose last move they have not seen and
   * whose FAR_UPDATE_MS has passed (otherwise a player who stops would stay shown where they
   * were up to a second earlier). Returns the milliseconds until the next one is due, or -1. */
  flushFar(now: number) {
    let next = -1
    for (const r of this.players.values()) {
      if (!r.farPend) continue
      const wait = r.farAt + FAR_UPDATE_MS - now
      if (wait > 0) { next = next < 0 ? wait : Math.min(next, wait); continue }
      r.farPend = false
      r.farAt = now
      this.movementDirty.add(r.pid)
      const send = this.fanout(full(r))
      for (const o of this.players.values()) if (o.pid !== r.pid && !r.near.includes(o.pid)) send(o.conn)
    }
    return next
  }
}
