/** Online protocol shared by the browser client and the Cloudflare Worker.
 *
 * Compact JSON: every message is an object with a one-word `t` tag and short keys.
 * Both sides validate every message they receive with the parse functions below:
 * unknown tags and fields are dropped, numbers are range-checked and sizes capped.
 * There is deliberately no free text anywhere in the protocol: names are generated
 * by the server from safe word lists and chat is a quick-chat id. */

import {STORY_ACTS, VEHICLE_KINDS} from '../core/crewPresets'
import {cosmeticKinds, isCosmeticPreset, type CosmeticKind} from '../core/customization'
import {isAvatarId} from '../entities/avatars'
import {REPLICA_ONLINE_BOUNDS, REPLICA_ONLINE_CEILING, REPLICA_ROOM_RANGE, isOnlineMapId, isReplicaRoom, type OnlineMapId} from './mapIdentity'
import {THEFT_HISTORY_PAGE, theftSourceTypes, type TheftWire, type TheftRecord} from './theft'
export {STORY_ACTS, VEHICLE_KINDS}
export {PROTOCOL_VERSION, protocolForMap} from './version'
/** Largest message a client may send. Anything bigger is rejected unread. */
export const MAX_CLIENT_BYTES = 1024
/** The host's ambient-world snapshot (`amb`) is the only client message allowed past 1 KiB. */
export const MAX_AMBIENT_BYTES = 2048
/** Largest message the server sends (a welcome snapshot of a full lobby). */
export const MAX_SERVER_BYTES = 16384
export const DEFAULT_MAX_PLAYERS = 16
export const MAX_PLAYERS_LIMIT = 32
export const MIN_PLAYERS_LIMIT = 2
/** Client position send rate. Only changed fields are sent (deltas). */
export const SEND_HZ = 15
/** Send rate while nobody else is near you (only the minimap needs your position then).
 * The server tells each client which rate to use with a `pace` message. */
export const FAR_HZ = 2
/** Interest management: a player gets full-rate updates of another player only while they are
 * within NEAR_ENTER metres (and keeps them until NEAR_EXIT, so the edge does not flicker).
 * Remote players are drawn up to 220 m away, so everyone you can see is always "near". */
export const NEAR_ENTER = 300
export const NEAR_EXIT = 360
/** Players further away get one full position update this often (for the minimap). */
export const FAR_UPDATE_MS = 1000
/** How often the host re-sends the shared clock. Guests run their own clock in between. */
export const WORLD_SYNC_SECONDS = 30
/** Shared ambient world: the host sends a snapshot this often (see docs/ONLINE.md). */
export const AMBIENT_HZ = 4
/** Only entities within this many metres of some player are sent (the server allows a little slack). */
export const AMBIENT_RANGE = 120
export const AMBIENT_SLACK = 40
/** Hard caps per snapshot: ambient cars (and bikes), police units, pedestrians. */
export const AMBIENT_CAPS = {cars: 12, police: 8, peds: 8} as const
/** Police puppet forms: three patrol vehicle looks and an officer on foot. Looks only, no rules. */
export const POLICE_FORMS = ['Patrol', 'Sprint', 'Wagon', 'foot'] as const
/** Ambient car kinds are VEHICLE_KINDS indexes 1..5 (Courier, Wagon, Sprint, GT, Bike). */
export const AMBIENT_CAR_KIND_MAX = 5
/** Guests drop the puppets when no snapshot arrived for this long (and spawn their own again). */
export const AMBIENT_STALE_SECONDS = 1.5
/** Remote players are drawn this far in the past so there are always two samples to blend. */
export const INTERPOLATION_DELAY = .1
/** Exact heartbeat text. The server answers it with an automatic response that does not
 * wake a hibernating Durable Object. */
export const HEARTBEAT = '{"t":"hb"}'
export const HEARTBEAT_SECONDS = 10

/** Share codes: no vowels (so no words), no 0/O/1/I/L/U/Y look-alikes. */
export const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXZ23456789'
export const CODE_LENGTH = 6
/** Vowel-free letter runs that still read as rude or loaded. A code containing any is rerolled. */
export const BLOCKED_CODE_PARTS = ['FCK', 'FK', 'FTW', 'KKK', 'SHT', 'SXX', 'XXX', 'NGR', 'NGG', 'PNS', 'DCK', 'CNT', 'TWT', 'WTF', 'STFD', 'DMN', 'HLL', 'BTCH', 'PSS', 'SX', 'KLL', 'GTF', 'STFU', 'JZZ', 'CRP', 'SHG', 'FGT', 'NZ', 'HTLR', 'SS', '88', '69', '420', '666', '1488']

export const QUICK_CHAT = [
  'Hi!', 'Follow me', 'Nice driving!', 'Meet at the square', 'Thanks!', "Let's do a job", 'Good game', 'Wait for me', 'On my way',
] as const

export const REPORT_REASONS = ['unkind', 'spam', 'cheating', 'other'] as const
export const REPORT_LABELS: Record<typeof REPORT_REASONS[number], string> = {
  unkind: 'Being unkind', spam: 'Spamming quick chat', cheating: 'Cheating or glitching', other: 'Something else',
}

export const ANIMS = ['idle', 'walk', 'run', 'drive', 'ride', 'swim', 'fly'] as const
export type AnimName = typeof ANIMS[number]
export const LEADS = ['rowan', 'drew', 'raul', 'samantha'] as const
export const STORY_LEADS = ['raul', 'samantha'] as const
export type StoryLead = typeof STORY_LEADS[number]
export const STORY_COUNT = 3
/** Must equal planSymbols in src/systems/regionalPlanning.ts (a unit test checks this). */
export const COOP_SYMBOLS = ['sun', 'leaf', 'wave', 'star'] as const
export type CoopSymbol = typeof COOP_SYMBOLS[number]

/** Name parts: plain colors and animals only. */
export const NAME_COLORS = ['Teal', 'Amber', 'Coral', 'Indigo', 'Olive', 'Ruby', 'Sage', 'Silver', 'Golden', 'Maple', 'Cedar', 'Sky', 'Mint', 'Plum', 'Copper', 'Slate'] as const
export const NAME_ANIMALS = ['Heron', 'Otter', 'Fox', 'Badger', 'Falcon', 'Turtle', 'Beaver', 'Owl', 'Rabbit', 'Robin', 'Bison', 'Deer', 'Hawk', 'Wren', 'Trout', 'Elk'] as const
export const NAME_PATTERN = /^[A-Z][a-z]+ [A-Z][a-z]+ [1-9][0-9]$/

/** World limits used to clamp positions (metres). */
export const WORLD_LIMIT = 6000
export const HEIGHT_MIN = -100, HEIGHT_MAX = 3000
const LEGACY_BOUNDS = Object.freeze({west: -WORLD_LIMIT, east: WORLD_LIMIT, north: -WORLD_LIMIT, south: WORLD_LIMIT})
const ROOM_BOUNDS = Object.freeze({west: -REPLICA_ROOM_RANGE, east: REPLICA_ROOM_RANGE, north: -REPLICA_ROOM_RANGE, south: REPLICA_ROOM_RANGE})
export const boundsForMap = (map?: OnlineMapId, room = 0) => map === undefined ? LEGACY_BOUNDS : room ? ROOM_BOUNDS : REPLICA_ONLINE_BOUNDS
export const heightCeiling = (map?: OnlineMapId) => map === undefined ? HEIGHT_MAX : REPLICA_ONLINE_CEILING
const REPLICA_VEHICLE_KINDS = [...VEHICLE_KINDS, 'Plane', 'Pickup', 'Bus', 'Scooter'] as const
export const vehicleKindsForMap = (map?: OnlineMapId): readonly typeof REPLICA_VEHICLE_KINDS[number][] =>
  map === undefined ? VEHICLE_KINDS : REPLICA_VEHICLE_KINDS
/** Movement sanity limits (metres per second, horizontal). */
export const FOOT_SPEED_MAX = 14
export const VEHICLE_SPEED_MAX = 90
/** Seconds of movement a player may "bank" to absorb network jitter, plus fixed slack. */
export const MOVE_BURST_SECONDS = 1.5
export const MOVE_SLACK = 3

export type PlayerFields = {x: number; y: number; z: number; r: number; k: number; a: number; l: number; av?: number; b?: number}
export type PlayerDelta = Partial<PlayerFields>
export type WorldState = {h: number; rw: 0 | 1}
export type HostAction = 'kick' | 'block' | 'lock' | 'unlock'
export type CoopIntentWire = {type: 'advance'} | {type: 'symbol'; symbol: CoopSymbol}
export type CoopBoardWire = {symbols: CoopSymbol[]; index: number; seconds: number} | null
export type CoopWire =
  | {type: 'intent'; from: string; seq: number; intent: CoopIntentWire}
  | {type: 'snapshot'; from: string; seq: number; tick: number; board: CoopBoardWire}

/** Compact numeric state for locally authored story content. Both lead cursors and routes
 * are sent so a guest can show their own objective during parallel sections. */
export type StorySnapshotBody = {
  j: number; mi: number; step: number; st: number; st2: number; route: [number, number]; nd: number; nodes: [number, number];
  ld: number; go: number; day: number; fl: number; tr: number; van: number; vk: number; vl: number; rc: number; tm: number; end: number;
}
export type StorySnapshot = StorySnapshotBody & {k: 'snap'; s: number; run: number; seat: [number, number]}
export type StoryAct = {k: 'act'; s: number; run: number; j: number; mi: number; st: number; a: number; c?: number; ld?: number}
export type StoryOff = {k: 'off'; s: number; run: number}
export type StoryWire = StorySnapshot | StoryAct | StoryOff
/** Position recorded by the server, in centimeters, and validated vehicle kind. */
export type StoryPoseWire = [number, number, number]
export type StoryPose = {x: number; z: number; k: number}

export const STYLE_KINDS = cosmeticKinds
export const STYLE_FAILURES = ['host', 'profile', 'owned', 'busy', 'unavailable'] as const
export type StyleFailure = typeof STYLE_FAILURES[number]
export type StylePreset = {k: number; v: number}

/** Anonymous profile token: "p1.<profile id>.<token version>.<signature>". Signed by the server;
 * it carries no personal data. Lobbies use it only to credit server-measured progress. */
export const PROFILE_TOKEN_PATTERN = /^p1\.[A-Za-z0-9_-]{22}\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{43}$/

export type ClientMessage =
  | {t: 'hello'; v: number; sid: string; pt?: string; map?: OnlineMapId; vt?: 1}
  | ({t: 'st'; s: number; w?: 1} & PlayerDelta)
  | {t: 'chat'; id: number}
  | ({t: 'amb'} & AmbientSnapshot)
  | {t: 'theft'; request: number; target: TheftWire}
  | {t: 'host'; a: HostAction; p?: number}
  | {t: 'rep'; p: number; r: number}
  | ({t: 'world'} & WorldState)
  | {t: 'coop'; m: CoopWire}
  | {t: 'story'; m: StoryWire}
  | ({t: 'style'} & StylePreset)
  | {t: 'hb'}
  | {t: 'bye'}

/** Compact ambient entities, positions in metres (0.1 precision), yaw in radians (0.01):
 * car [id, kind, x, z, yaw], police [id, form, x, z, yaw], pedestrian [id, x, z, yaw]. Ids are
 * host-local slot numbers 0..255, only meaningful for matching samples between snapshots. */
export type AmbientCar = [number, number, number, number, number, number?, number?, number?]
export type AmbientPolice = [number, number, number, number, number, number?, number?, number?]
export type AmbientPed = [number, number, number, number]
export type AmbientSnapshot = {n: number; c: AmbientCar[]; o: AmbientPolice[]; d: AmbientPed[]}

export type PlayerWire = PlayerFields & {p: number; n: string; paint?: number; decal?: number}
export type ErrorCode = 'version' | 'map' | 'full' | 'locked' | 'blocked' | 'kicked' | 'not-found' | 'rate' | 'bad-message' | 'replaced' | 'timeout' | 'busy' | 'off'
export type LeaveReason = 'left' | 'kicked' | 'blocked' | 'dropped'
export type ServerMessage =
  | {t: 'welcome'; v: number; you: number; code: string; host: number; locked: boolean; max: number; players: PlayerWire[]; world: WorldState | null; pf?: 1; theme?: number; map?: OnlineMapId; vt?: 1}
  | {t: 'join'; pl: PlayerWire}
  | {t: 'leave'; p: number; why: LeaveReason}
  | ({t: 'd'; p: number} & PlayerDelta)
  | {t: 'host'; p: number}
  | {t: 'lock'; on: boolean}
  | {t: 'chat'; p: number; id: number}
  | ({t: 'amb'; p: number} & AmbientSnapshot)
  | {t: 'theft-status'; enabled: boolean}
  | {t: 'theft-result'; request: number; claim: TheftRecord | null}
  | {t: 'theft-claims'; claims: TheftRecord[]; live?: 1}
  | ({t: 'world'} & WorldState)
  | {t: 'coop'; p: number; m: CoopWire}
  | {t: 'story'; p: number; m: StoryWire; q?: StoryPoseWire | null}
  | ({t: 'style'; p: number; r?: number} & StylePreset)
  | {t: 'fix'; x: number; y: number; z: number}
  | {t: 'pace'; hz: number}
  | {t: 'ack'; what: 'report'}
  | {t: 'err'; code: ErrorCode}
  | {t: 'hb'}

/** WebSocket close codes for errors that end a connection. */
export const CLOSE_CODES: Record<ErrorCode, number> = {
  version: 4001, 'bad-message': 4002, kicked: 4003, locked: 4004, full: 4005, blocked: 4006, 'not-found': 4404, rate: 4008, replaced: 4009, timeout: 4010,
  busy: 4011, off: 4012, map: 4013,
}
/** Errors after which the client must not reconnect on its own. */
export const FATAL_ERRORS: readonly ErrorCode[] = ['version', 'map', 'kicked', 'locked', 'full', 'blocked', 'not-found', 'replaced', 'bad-message', 'busy', 'off']
export const errorForClose = (code: number): ErrorCode | null =>
  (Object.keys(CLOSE_CODES) as ErrorCode[]).find(k => CLOSE_CODES[k] === code) ?? null

// ---------------------------------------------------------------- helpers

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined
const int = (v: unknown, min: number, max: number): number | undefined => {
  const n = num(v, min, max)
  return n !== undefined && Number.isInteger(n) ? n : undefined
}
const TAU = Math.PI * 2
export const wrapAngle = (a: number) => { const w = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; return w }
const round = (v: number, step: number) => Math.round(v / step) * step

/** Byte length of a string as UTF-8, without allocating. */
export function utf8Length(s: string) {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n++
    else if (c < 0x800) n += 2
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++ }
    else n += 3
  }
  return n
}

function parseJson(raw: unknown, limit: number): Obj | null {
  if (typeof raw !== 'string' || raw.length > limit || utf8Length(raw) > limit) return null
  try { const v = JSON.parse(raw); return isObj(v) ? v : null } catch { return null }
}

/** Reads a list of fixed-length numeric tuples. Any bad entry, a duplicate id or an over-long list
 * fails the whole message. `spec` gives [min, max, whole, step] for each slot after the id. */
function parseAmbientList<T extends readonly (number | undefined)[]>(v: unknown, cap: number, spec: [number, number, boolean, number][], map?: OnlineMapId): T[] | null {
  if (!Array.isArray(v) || v.length > cap) return null
  const out: T[] = [], seen = new Set<number>()
  for (const e of v) {
    if (!Array.isArray(e)) return null
    const extended = !!map && e.length === spec.length + 4
    if (!extended && e.length !== spec.length + 1) return null
    const id = int(e[0], 0, 255)
    if (id === undefined || seen.has(id)) return null
    seen.add(id)
    const row: number[] = [id]
    for (let i = 0; i < spec.length; i++) {
      const [min, max, whole, step] = spec[i]
      const n = whole ? int(e[i + 1], min, max) : num(e[i + 1], min, max)
      if (n === undefined) return null
      row.push(whole ? n : step === .01 ? Math.round(wrapAngle(n) * 100) / 100 : Math.round(n * 10) / 10)
    }
    if (extended) {
      const generation = int(e[spec.length + 1], 0, Number.MAX_SAFE_INTEGER)
      const paint = int(e[spec.length + 2], -1, 0xffffff)
      const y = num(e[spec.length + 3], HEIGHT_MIN, heightCeiling(map))
      if (generation === undefined || paint === undefined || y === undefined) return null
      row.push(generation, paint, round(y, .1))
    }
    out.push(row as unknown as T)
  }
  return out
}

/** Validates an ambient snapshot (shared by both directions). Outdoor world only: no rooms. */
function parseAmbient(o: Obj, map?: OnlineMapId): AmbientSnapshot | null {
  const n = int(o.n, 0, 65535)
  if (n === undefined) return null
  const {west, east, north, south} = boundsForMap(map)
  const pos = (lo: number, hi: number): [number, number, boolean, number] => [lo, hi, false, .1]
  const yaw: [number, number, boolean, number] = [-TAU * 4, TAU * 4, false, .01]
  const c = parseAmbientList<AmbientCar>(o.c, AMBIENT_CAPS.cars, [[1, AMBIENT_CAR_KIND_MAX, true, 1], pos(west, east), pos(north, south), yaw], map)
  const p = parseAmbientList<AmbientPolice>(o.o, AMBIENT_CAPS.police, [[0, POLICE_FORMS.length - 1, true, 1], pos(west, east), pos(north, south), yaw], map)
  const d = parseAmbientList<AmbientPed>(o.d, AMBIENT_CAPS.peds, [pos(west, east), pos(north, south), yaw])
  return c && p && d ? {n, c, o: p, d} : null
}

/** Keeps entities within `range` metres of any centre (the server's relay filter). Returns a new snapshot. */
export function ambientNear(s: AmbientSnapshot, centers: readonly {x: number; z: number}[], range: number): AmbientSnapshot {
  const r2 = range * range
  const near = (x: number, z: number) => {
    for (const c of centers) { const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz <= r2) return true }
    return false
  }
  return {n: s.n, c: s.c.filter(e => near(e[2], e[3])), o: s.o.filter(e => near(e[2], e[3])), d: s.d.filter(e => near(e[1], e[2]))}
}

/** Reads player fields that are present and valid. Invalid present fields fail the whole message. */
function readFields(o: Obj, out: PlayerDelta, map?: OnlineMapId): boolean {
  if ('b' in o) {
    if (!map || !isReplicaRoom(o.b)) return false
    out.b = o.b
  }
  const {west, east, north, south} = boundsForMap(map, out.b)
  const spec: [keyof PlayerFields, number, number, boolean][] = [
    ['x', west, east, false], ['y', HEIGHT_MIN, heightCeiling(map), false], ['z', north, south, false],
    ['r', -TAU * 4, TAU * 4, false], ['k', 0, vehicleKindsForMap(map).length - 1, true], ['a', 0, ANIMS.length - 1, true], ['l', 0, LEADS.length - 1, true],
  ]
  for (const [key, min, max, whole] of spec) {
    if (!(key in o)) continue
    const v = whole ? int(o[key], min, max) : num(o[key], min, max)
    if (v === undefined) return false
    out[key] = key === 'r' ? round(wrapAngle(v), .001) : whole ? v : round(v, .01)
  }
  if ('av' in o) {
    if (!isAvatarId(o.av)) return false
    out.av = o.av
  }
  return true
}

function parseCoop(v: unknown): CoopWire | null {
  if (!isObj(v)) return null
  const seq = int(v.seq, 0, 2 ** 31)
  const from = typeof v.from === 'string' && /^[a-z0-9-]{1,12}$/.test(v.from) ? v.from : undefined
  if (seq === undefined || from === undefined) return null
  if (v.type === 'intent') {
    const i = v.intent
    if (!isObj(i)) return null
    if (i.type === 'advance') return {type: 'intent', from, seq, intent: {type: 'advance'}}
    if (i.type === 'symbol' && COOP_SYMBOLS.includes(i.symbol as CoopSymbol)) return {type: 'intent', from, seq, intent: {type: 'symbol', symbol: i.symbol as CoopSymbol}}
    return null
  }
  if (v.type === 'snapshot') {
    const tick = int(v.tick, 0, 2 ** 31)
    if (tick === undefined) return null
    if (v.board === null) return {type: 'snapshot', from, seq, tick, board: null}
    const b = v.board
    if (!isObj(b) || !Array.isArray(b.symbols) || b.symbols.length > 12) return null
    if (!b.symbols.every(s => COOP_SYMBOLS.includes(s as CoopSymbol))) return null
    const index = int(b.index, 0, 12), seconds = num(b.seconds, 0, 600)
    if (index === undefined || seconds === undefined) return null
    return {type: 'snapshot', from, seq, tick, board: {symbols: [...b.symbols] as CoopSymbol[], index, seconds: round(seconds, .01)}}
  }
  return null
}

const storyLimits = {j: STORY_COUNT - 1, mi: 9, step: 63, st: 63, st2: 63, nd: 63, ld: 1, go: 1,
  day: 2, fl: 2 ** 20 - 1, tr: 100, van: 100, vk: 2, vl: 1, rc: 100, tm: 900, end: 2}

function storyPair(value: unknown, max: number): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const first = int(value[0], 0, max), second = int(value[1], 0, max)
  return first === undefined || second === undefined ? null : [first, second]
}

function parseStory(value: unknown): StoryWire | null {
  if (!isObj(value)) return null
  const s = int(value.s, 0, 2 ** 31), run = int(value.run, 1, 2 ** 31)
  if (s === undefined || run === undefined) return null
  if (value.k === 'off') return {k: 'off', s, run}
  if (value.k === 'act') {
    const j = int(value.j, 0, storyLimits.j), mi = int(value.mi, 0, storyLimits.mi)
    const st = int(value.st, 0, 65535), a = int(value.a, 0, STORY_ACTS.length - 1)
    if (j === undefined || mi === undefined || st === undefined || a === undefined) return null
    const act: StoryAct = {k: 'act', s, run, j, mi, st, a}
    if (STORY_ACTS[a] === 'choose') {
      const c = int(value.c, 0, 3)
      if (c === undefined) return null
      act.c = c
    }
    if (STORY_ACTS[a] === 'seat') {
      const ld = int(value.ld, 0, 1)
      if (ld === undefined) return null
      act.ld = ld
    }
    return act
  }
  if (value.k !== 'snap') return null
  const route = storyPair(value.route, 63), nodes = storyPair(value.nodes, 63), seat = storyPair(value.seat, 255)
  if (!route || !nodes || !seat || (seat[0] && seat[0] === seat[1])) return null
  const body: Partial<StorySnapshotBody> = {route, nodes}
  for (const key of Object.keys(storyLimits) as (keyof typeof storyLimits)[]) {
    const n = int(value[key], 0, storyLimits[key])
    if (n === undefined) return null
    body[key] = n
  }
  return {...(body as StorySnapshotBody), k: 'snap', s, run, seat}
}

function parseStoryPose(value: unknown, map?: OnlineMapId): StoryPoseWire | null {
  if (!Array.isArray(value) || value.length !== 3) return null
  const {west, east, north, south} = boundsForMap(map)
  const x = int(value[0], Math.round(west * 100), Math.round(east * 100))
  const z = int(value[1], Math.round(north * 100), Math.round(south * 100))
  const k = int(value[2], 0, vehicleKindsForMap(map).length - 1)
  return x === undefined || z === undefined || k === undefined ? null : [x, z, k]
}

function readPreset(kind: CosmeticKind, input: unknown) {
  const v = int(input, 0, 255)
  return v !== undefined && isCosmeticPreset(kind, v) ? v : null
}

function parseTheftTarget(raw: unknown, map?: OnlineMapId): TheftWire | null {
  if (!map || !Array.isArray(raw) || raw.length !== 9) return null
  const source = int(raw[0], 0, theftSourceTypes.length - 1)
  if (source === undefined) return null
  const dynamic = source <= 1
  const id = int(raw[1], 0, dynamic ? 255 : 10_000_000)
  const generation = int(raw[2], 0, dynamic ? Number.MAX_SAFE_INTEGER : 0)
  const kind = int(raw[3], 1, vehicleKindsForMap(map).length - 1)
  const {west, east, north, south} = boundsForMap(map)
  const x = num(raw[4], west, east), y = num(raw[5], HEIGHT_MIN, heightCeiling(map)), z = num(raw[6], north, south)
  const yaw = num(raw[7], -TAU * 4, TAU * 4), paint = int(raw[8], -1, 0xffffff)
  if (id === undefined || generation === undefined || kind === undefined || x === undefined || y === undefined ||
      z === undefined || yaw === undefined || paint === undefined) return null
  const vehicle = vehicleKindsForMap(map)[kind]
  if ((source === 1 && (id % 2 !== 0 || !POLICE_FORMS.slice(0, -1).some(form => form === vehicle))) ||
      (source === 3 && vehicle !== 'Plane') || (source !== 3 && vehicle === 'Plane') ||
      (source === 4 && vehicle !== 'Bike' && vehicle !== 'Bus' && vehicle !== 'Scooter')) return null
  return [source, id, generation, kind, Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(z * 100) / 100, round(wrapAngle(yaw), .001), paint]
}

function parseTheftRecord(raw: unknown, map?: OnlineMapId): TheftRecord | null {
  if (!isObj(raw)) return null
  const owner = int(raw.owner, 1, 255), target = parseTheftTarget(raw.target, map)
  return owner !== undefined && target ? {owner, target} : null
}

function parseStyle(o: Obj): StylePreset | null {
  const k = int(o.k, 0, STYLE_KINDS.length - 1)
  if (k === undefined) return null
  const v = readPreset(STYLE_KINDS[k], o.v)
  return v === null ? null : {k, v}
}

/** Validates a message from a client. Returns a fresh object holding only known, valid fields. */
export function parseClientMessage(raw: unknown, map?: OnlineMapId): ClientMessage | null {
  const o = parseJson(raw, MAX_AMBIENT_BYTES)
  if (!o) return null
  // Only the host's ambient snapshot may exceed the normal client limit.
  if (o.t !== 'amb' && utf8Length(raw as string) > MAX_CLIENT_BYTES) return null
  switch (o.t) {
    case 'amb': { const a = parseAmbient(o, map); return a ? {t: 'amb', ...a} : null }
    case 'hello': {
      const v = int(o.v, 0, 1e6), sid = typeof o.sid === 'string' && /^[a-f0-9]{16,64}$/.test(o.sid) ? o.sid : undefined
      if (v === undefined || sid === undefined || ('map' in o && !isOnlineMapId(o.map))) return null
      // A malformed profile token is dropped (the player simply plays without a profile).
      return {t: 'hello', v, sid, ...(isOnlineMapId(o.map) ? {map: o.map, ...(o.vt === 1 ? {vt: 1 as const} : {})} : {}),
        ...(typeof o.pt === 'string' && PROFILE_TOKEN_PATTERN.test(o.pt) ? {pt: o.pt} : {})}
    }
    case 'st': {
      const s = int(o.s, 0, 2 ** 31)
      if (s === undefined) return null
      const out: {t: 'st'; s: number; w?: 1} & PlayerDelta = {t: 'st', s}
      if (!readFields(o, out, map)) return null
      if (o.w === 1) out.w = 1
      return out
    }
    case 'chat': { const id = int(o.id, 0, QUICK_CHAT.length - 1); return id === undefined ? null : {t: 'chat', id} }
    case 'host': {
      const a = o.a
      if (a === 'lock' || a === 'unlock') return {t: 'host', a}
      if (a !== 'kick' && a !== 'block') return null
      const p = int(o.p, 1, 255)
      return p === undefined ? null : {t: 'host', a, p}
    }
    case 'rep': {
      const p = int(o.p, 1, 255), r = int(o.r, 0, REPORT_REASONS.length - 1)
      return p === undefined || r === undefined ? null : {t: 'rep', p, r}
    }
    case 'world': {
      const h = num(o.h, 0, 24)
      return h === undefined || (o.rw !== 0 && o.rw !== 1) ? null : {t: 'world', h: round(h, .001), rw: o.rw}
    }
    case 'coop': { const m = parseCoop(o.m); return m ? {t: 'coop', m} : null }
    case 'story': { const m = parseStory(o.m); return m ? {t: 'story', m} : null }
    case 'theft': {
      const request = int(o.request, 1, 2 ** 31 - 1), target = parseTheftTarget(o.target, map)
      return request === undefined || !target ? null : {t: 'theft', request, target}
    }
    case 'style': { const style = parseStyle(o); return style ? {t: 'style', ...style} : null }
    case 'hb': return {t: 'hb'}
    case 'bye': return {t: 'bye'}
    default: return null
  }
}

function parsePlayer(v: unknown, map?: OnlineMapId): PlayerWire | null {
  if (!isObj(v)) return null
  const p = int(v.p, 1, 255), n = typeof v.n === 'string' && NAME_PATTERN.test(v.n) ? v.n : undefined
  if (p === undefined || n === undefined) return null
  const f: PlayerDelta = {}
  if (!readFields(v, f, map)) return null
  const paint = 'paint' in v ? readPreset('paint', v.paint) : undefined
  const decal = 'decal' in v ? readPreset('decal', v.decal) : undefined
  if (paint === null || decal === null) return null
  return {p, n, x: f.x ?? 0, y: f.y ?? 0, z: f.z ?? 0, r: f.r ?? 0, k: f.k ?? 0, a: f.a ?? 0, l: f.l ?? 0,
    ...(f.av === undefined ? {} : {av: f.av}), ...(f.b === undefined ? {} : {b: f.b}),
    ...(paint === undefined ? {} : {paint}), ...(decal === undefined ? {} : {decal})}
}

const ERRORS = Object.keys(CLOSE_CODES) as ErrorCode[]
const LEAVES: readonly LeaveReason[] = ['left', 'kicked', 'blocked', 'dropped']

/** Validates a message from the server on the client. */
export function parseServerMessage(raw: unknown, map?: OnlineMapId): ServerMessage | null {
  const o = parseJson(raw, MAX_SERVER_BYTES)
  if (!o) return null
  switch (o.t) {
    case 'welcome': {
      const v = int(o.v, 0, 1e6), you = int(o.you, 1, 255), host = int(o.host, 0, 255), max = int(o.max, MIN_PLAYERS_LIMIT, MAX_PLAYERS_LIMIT)
      const code = typeof o.code === 'string' && isShareCode(o.code) ? o.code : undefined
      if (v === undefined || you === undefined || host === undefined || max === undefined || code === undefined || !Array.isArray(o.players) || o.players.length > MAX_PLAYERS_LIMIT) return null
      if ('map' in o && !isOnlineMapId(o.map)) return null
      const lobbyMap = isOnlineMapId(o.map) ? o.map : undefined
      const players: PlayerWire[] = []
      for (const raw of o.players) { const p = parsePlayer(raw, lobbyMap); if (!p) return null; players.push(p) }
      const world = o.world === null || o.world === undefined ? null : parseWorld(o.world)
      if (world === undefined) return null
      const theme = 'theme' in o ? readPreset('theme', o.theme) : undefined
      if (theme === null) return null
      return {t: 'welcome', v, you, code, host, locked: o.locked === true, max, players, world,
        ...(o.pf === 1 ? {pf: 1 as const} : {}), ...(theme === undefined ? {} : {theme}), ...(lobbyMap ? {map: lobbyMap, ...(o.vt === 1 ? {vt: 1 as const} : {})} : {})}
    }
    case 'join': { const pl = parsePlayer(o.pl, map); return pl ? {t: 'join', pl} : null }
    case 'leave': {
      const p = int(o.p, 1, 255)
      return p === undefined || !LEAVES.includes(o.why as LeaveReason) ? null : {t: 'leave', p, why: o.why as LeaveReason}
    }
    case 'd': {
      const p = int(o.p, 1, 255)
      if (p === undefined) return null
      const out: {t: 'd'; p: number} & PlayerDelta = {t: 'd', p}
      return readFields(o, out, map) ? out : null
    }
    case 'host': { const p = int(o.p, 1, 255); return p === undefined ? null : {t: 'host', p} }
    case 'lock': return typeof o.on === 'boolean' ? {t: 'lock', on: o.on} : null
    case 'chat': {
      const p = int(o.p, 1, 255), id = int(o.id, 0, QUICK_CHAT.length - 1)
      return p === undefined || id === undefined ? null : {t: 'chat', p, id}
    }
    case 'amb': {
      const p = int(o.p, 1, 255), a = parseAmbient(o, map)
      return p === undefined || !a ? null : {t: 'amb', p, ...a}
    }
    case 'theft-status': return map && typeof o.enabled === 'boolean' ? {t: 'theft-status', enabled: o.enabled} : null
    case 'theft-result': {
      const request = int(o.request, 1, 2 ** 31 - 1)
      if (!map || request === undefined) return null
      if (o.claim === null) return {t: 'theft-result', request, claim: null}
      const claim = parseTheftRecord(o.claim, map)
      return claim ? {t: 'theft-result', request, claim} : null
    }
    case 'theft-claims': {
      if (!map || !Array.isArray(o.claims) || o.claims.length > THEFT_HISTORY_PAGE) return null
      const claims: TheftRecord[] = []
      for (const raw of o.claims) {
        const claim = parseTheftRecord(raw, map)
        if (!claim) return null
        claims.push(claim)
      }
      return {t: 'theft-claims', claims, ...(o.live === 1 ? {live: 1 as const} : {})}
    }
    case 'world': { const w = parseWorld(o); return w ? {t: 'world', ...w} : null }
    case 'coop': {
      const p = int(o.p, 1, 255), m = parseCoop(o.m)
      return p === undefined || !m ? null : {t: 'coop', p, m}
    }
    case 'story': {
      const p = int(o.p, 1, 255), m = parseStory(o.m)
      if (p === undefined || !m) return null
      if (m.k !== 'act') return {t: 'story', p, m}
      if (o.q === null) return {t: 'story', p, m, q: null}
      const q = parseStoryPose(o.q, map)
      return q ? {t: 'story', p, m, q} : null
    }
    case 'style': {
      const p = int(o.p, 1, 255), style = parseStyle(o)
      if (p === undefined || !style) return null
      if (!('r' in o)) return {t: 'style', p, ...style}
      const r = int(o.r, 0, STYLE_FAILURES.length - 1)
      return r === undefined ? null : {t: 'style', p, ...style, r}
    }
    case 'fix': {
      const f: PlayerDelta = {}
      if (!readFields(o, f, map) || f.x === undefined || f.y === undefined || f.z === undefined) return null
      return {t: 'fix', x: f.x, y: f.y, z: f.z}
    }
    case 'ack': return o.what === 'report' ? {t: 'ack', what: 'report'} : null
    case 'pace': { const hz = int(o.hz, 1, SEND_HZ); return hz === undefined ? null : {t: 'pace', hz} }
    case 'err': return ERRORS.includes(o.code as ErrorCode) ? {t: 'err', code: o.code as ErrorCode} : null
    case 'hb': return {t: 'hb'}
    default: return null
  }
}

function parseWorld(v: unknown): WorldState | undefined {
  if (!isObj(v)) return undefined
  const h = num(v.h, 0, 24)
  return h === undefined || (v.rw !== 0 && v.rw !== 1) ? undefined : {h, rw: v.rw}
}

export const encode = (m: ClientMessage | ServerMessage) => JSON.stringify(m)

// ---------------------------------------------------------------- codes and names

export function isShareCode(code: string) {
  if (code.length !== CODE_LENGTH) return false
  for (const c of code) if (!CODE_ALPHABET.includes(c)) return false
  return true
}
/** Accepts what a person types: case, spaces and dashes are forgiven. Returns null if not a code. */
export function normalizeShareCode(input: string) {
  const code = input.toUpperCase().replace(/[\s-]/g, '').slice(0, 16)
  return isShareCode(code) ? code : null
}
export function codeIsClean(code: string) { return !BLOCKED_CODE_PARTS.some(part => code.includes(part)) }

/** Makes a share code from a random source returning integers in [0, 2^32). */
export function generateShareCode(random32: () => number) {
  for (let attempt = 0; attempt < 64; attempt++) {
    let code = ''
    while (code.length < CODE_LENGTH) {
      const r = random32() >>> 0
      // Rejection sampling keeps every character equally likely.
      const limit = Math.floor(2 ** 32 / CODE_ALPHABET.length) * CODE_ALPHABET.length
      if (r >= limit) continue
      code += CODE_ALPHABET[r % CODE_ALPHABET.length]
    }
    if (codeIsClean(code)) return code
  }
  throw new Error('Could not generate a clean share code')
}

/** 53-bit string hash (cyrb53). Used to derive names and to store session ids hashed. */
export function hash53(text: string, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

export const BLOCKED_NAME_NUMBERS: readonly number[] = [69, 88]
/** A safe display name such as "Teal Heron 42". Never free text. */
export function displayName(seed: number) {
  const s = Math.abs(Math.floor(seed))
  let n = 10 + Math.floor(s / 256) % 90
  // Numbers that read as loaded (same idea as BLOCKED_CODE_PARTS) are bumped to the next one.
  if (BLOCKED_NAME_NUMBERS.includes(n)) n++
  return `${NAME_COLORS[s % NAME_COLORS.length]} ${NAME_ANIMALS[Math.floor(s / 16) % NAME_ANIMALS.length]} ${n}`
}

/** Speed cap for movement checks. Vehicles, swimming and skydiving use the faster cap. */
export function speedLimit(k: number, a: number) {
  return k === 0 && ANIMS[a] !== 'fly' && ANIMS[a] !== 'swim' ? FOOT_SPEED_MAX : VEHICLE_SPEED_MAX
}

// ---------------------------------------------------------------- anonymous profiles

/** Recovery codes: 16 characters from the share-code alphabet (about 76 bits), shown as
 * four groups of four. They are shown once and only an HMAC of them is stored. */
export const RECOVERY_LENGTH = 16
export function generateRecoveryCode(random32: () => number) {
  for (let attempt = 0; attempt < 64; attempt++) {
    let code = ''
    const limit = Math.floor(2 ** 32 / CODE_ALPHABET.length) * CODE_ALPHABET.length
    while (code.length < RECOVERY_LENGTH) {
      const r = random32() >>> 0
      if (r >= limit) continue
      code += CODE_ALPHABET[r % CODE_ALPHABET.length]
    }
    if (codeIsClean(code)) return code
  }
  throw new Error('Could not generate a clean recovery code')
}
export const formatRecoveryCode = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? code
/** Accepts what a person types (case, spaces and dashes forgiven). Returns null if not a code. */
export function normalizeRecoveryCode(input: string) {
  const code = String(input).toUpperCase().replace(/[\s-]/g, '').slice(0, 40)
  if (code.length !== RECOVERY_LENGTH) return null
  for (const c of code) if (!CODE_ALPHABET.includes(c)) return null
  return code
}

/** Server-measured progress shown on the profile panel. */
export type ProfileStats = {playSeconds: number; distanceM: number; sessions: number; hosted: number}
/** Light-hearted town ranks from time spent playing online. */
export const TOWN_RANKS = [
  {hours: 0, name: 'New in Town'}, {hours: 1, name: 'Regular'}, {hours: 5, name: 'Local'}, {hours: 20, name: 'Town Legend'},
] as const
export function townRank(playSeconds: number) {
  let name: string = TOWN_RANKS[0].name
  for (const r of TOWN_RANKS) if (playSeconds >= r.hours * 3600) name = r.name
  return name
}
