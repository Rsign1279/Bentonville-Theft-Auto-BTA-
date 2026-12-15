/** Worker entry: creates lobbies, routes WebSockets to the lobby's Durable Object, serves
 * anonymous profiles and a counts-only health endpoint.
 * There is no endpoint that lists lobbies: you can only join with a share code. */
import {CLOSE_CODES, MAX_PLAYERS_LIMIT, MIN_PLAYERS_LIMIT, encode, generateShareCode, isShareCode, type ErrorCode} from '../../src/online/protocol'
import {isOnlineMapId} from '../../src/online/mapIdentity'
import {PROTOCOL_VERSION, REPLICA_PROTOCOL_VERSION} from '../../src/online/version'
import type {Env} from './env'
import {BUSY_HEADER, onlineOff} from './lobby'
import {cleanupProfiles, createProfile, dayNumber, deleteProfile, readProfile, restoreProfile, secretOk, verifyToken} from './profiles'
import {STATS_SHARDS, type Totals} from './stats'
import {cleanupWallet, purchaseCosmetic, readWallet, type PurchaseResult} from './wallet'
export {Lobby} from './lobby'
export {Stats} from './stats'

const CREATE_LIMIT = 20, CREATE_WINDOW_MS = 10 * 60 * 1000
const JOIN_LIMIT = 30, JOIN_WINDOW_MS = 60 * 1000
const PROFILE_LIMIT = 5, PROFILE_WINDOW_MS = 60 * 60 * 1000
const RESTORE_LIMIT = 10, RESTORE_WINDOW_MS = 10 * 60 * 1000
const PURCHASE_LIMIT = 30, PURCHASE_WINDOW_MS = 60 * 1000
/** Defaults for the soft caps (see docs/HOSTING.md for what they cost at the limit). */
const MAX_LOBBIES = 200, MAX_ONLINE_PLAYERS = 1600

function origins(env: Env) { return (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean) }
function originAllowed(request: Request, env: Env) {
  const list = origins(env)
  if (!list.length) return true
  const origin = request.headers.get('Origin')
  return !!origin && list.includes(origin)
}
function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin')
  const list = origins(env)
  const allow = !list.length ? '*' : origin && list.includes(origin) ? origin : ''
  return allow ? {
    'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '600', Vary: 'Origin',
  } : {}
}
const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers}})
const numberVar = (value: string | undefined, fallback: number) => Number(value) > 0 ? Number(value) : fallback
/** Like numberVar, but 0 is allowed (e.g. COUNTS_CACHE_SECONDS=0 turns the cache off). */
const wholeVar = (value: string | undefined, fallback: number) => value !== undefined && value.trim() !== '' && Number(value) >= 0 ? Number(value) : fallback

/** Request bodies here are tiny ({max} or {code}); anything bigger is ignored unread. */
const BODY_LIMIT = 1024
async function smallJson(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get('Content-Length') ?? 0) > BODY_LIMIT) return {}
  try {
    const text = await request.text()
    if (text.length > BODY_LIMIT) return {}
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch { return {} }
}

function random32() { return crypto.getRandomValues(new Uint32Array(1))[0] }

/** Best-effort, per-isolate sliding-window limits per address. For a hard limit add a
 * Cloudflare rate-limiting rule on /lobbies/ and /profiles (see docs/HOSTING.md). */
class Limiter {
  private hits = new Map<string, number[]>()
  constructor(private readonly windowMs: number, private readonly maxKeys = 5000) {}
  allow(key: string, now: number, limit: number) {
    const recent = (this.hits.get(key) ?? []).filter(t => now - t < this.windowMs)
    if (recent.length >= limit) { this.hits.set(key, recent); return false }
    recent.push(now)
    this.hits.delete(key) // re-insert so Map order is least recently used first
    this.hits.set(key, recent)
    if (this.hits.size > this.maxKeys) this.prune(now)
    return true
  }
  /** Bounded memory: drop addresses whose window has passed, then the least recently used.
   * (Clearing everything would hand every address a fresh allowance.) */
  private prune(now: number) {
    for (const [k, times] of this.hits) if (!times.length || now - times[times.length - 1] >= this.windowMs) this.hits.delete(k)
    for (const k of this.hits.keys()) { if (this.hits.size <= this.maxKeys * .9) break; this.hits.delete(k) }
  }
}
const creations = new Limiter(CREATE_WINDOW_MS), joins = new Limiter(JOIN_WINDOW_MS)
const profileMakes = new Limiter(PROFILE_WINDOW_MS), restores = new Limiter(RESTORE_WINDOW_MS)
const purchases = new Limiter(PURCHASE_WINDOW_MS)
const address = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'unknown'
const purchaseStatuses: Record<Extract<PurchaseResult, {error: string}>['error'], number> = {
  'signed-out': 401, 'invalid-sku': 400, 'insufficient-funds': 409,
}

/** Accepts a WebSocket only to explain why it cannot join, so the game can show a clear
 * message ("busy", "turned off", "slow down") instead of a generic connection failure. */
function refuseSocket(code: ErrorCode) {
  const pair = new WebSocketPair()
  const [client, server] = [pair[0], pair[1]]
  server.accept()
  try { server.send(encode({t: 'err', code})); server.close(CLOSE_CODES[code], code) } catch { /* client gone */ }
  return new Response(null, {status: 101, webSocket: client})
}

let cached: {at: number; totals: Totals | null} = {at: 0, totals: null}
/** Adds up the stats shards (counts only), cached briefly per isolate. Null if unavailable. */
async function totals(env: Env, now = Date.now()): Promise<Totals | null> {
  const ttl = wholeVar(env.COUNTS_CACHE_SECONDS, 15) * 1000
  if (cached.totals && now - cached.at < ttl) return cached.totals
  try {
    const parts = await Promise.all(Array.from({length: STATS_SHARDS}, (_, i) => env.STATS.get(env.STATS.idFromName(`stats-${i}`)).totals()))
    const sum = parts.reduce((t, p) => ({lobbies: t.lobbies + p.lobbies, players: t.players + p.players}), {lobbies: 0, players: 0})
    cached = {at: now, totals: sum}
    return sum
  } catch { return cached.totals }
}

async function profiles(request: Request, env: Env, path: string, headers: Record<string, string>): Promise<Response> {
  const db = env.DB, secret = env.PROFILE_SECRET
  if (!db || !secretOk(secret)) return json({error: 'profiles-off'}, 503, headers)
  const now = Date.now()
  try {
    if (path === '/profiles' && request.method === 'POST') {
      if (onlineOff(env)) return json({error: 'off'}, 503, headers)
      if (!profileMakes.allow(address(request), now, numberVar(env.PROFILE_LIMIT, PROFILE_LIMIT))) return json({error: 'rate'}, 429, headers)
      return json(await createProfile(db, secret, now), 201, headers)
    }
    if (path === '/profiles/restore' && request.method === 'POST') {
      if (onlineOff(env)) return json({error: 'off'}, 503, headers)
      if (!restores.allow(address(request), now, RESTORE_LIMIT)) return json({error: 'rate'}, 429, headers)
      const body = await smallJson(request)
      const restored = typeof body.code === 'string' && body.code.length <= 40 ? await restoreProfile(db, secret, body.code, now) : null
      return restored ? json(restored, 200, headers) : json({error: 'unknown'}, 404, headers)
    }
    const profileRoute = path === '/profiles/me' && (request.method === 'GET' || request.method === 'DELETE')
    const walletRoute = path === '/profiles/wallet' && request.method === 'GET'
    const purchaseRoute = path === '/profiles/purchase' && request.method === 'POST'
    if (profileRoute || walletRoute || purchaseRoute) {
      const auth = request.headers.get('Authorization') ?? ''
      const who = auth.startsWith('Bearer ') ? await verifyToken(secret, auth.slice(7).trim()) : null
      if (!who) return json({error: 'signed-out'}, 401, headers)
      if (walletRoute) {
        const wallet = await readWallet(db, who)
        return wallet ? json(wallet, 200, headers) : json({error: 'signed-out'}, 401, headers)
      }
      if (purchaseRoute) {
        if (onlineOff(env)) return json({error: 'off'}, 503, headers)
        if (!purchases.allow(`${who.id}:${who.tv}`, now, PURCHASE_LIMIT)) return json({error: 'rate'}, 429, headers)
        const {sku} = await smallJson(request)
        const result = await purchaseCosmetic(db, who, sku)
        return 'wallet' in result ? json(result.wallet, 200, headers) : json(result, purchaseStatuses[result.error], headers)
      }
      if (request.method === 'DELETE') return await deleteProfile(db, who) ? new Response(null, {status: 204, headers}) : json({error: 'signed-out'}, 401, headers)
      const profile = await readProfile(db, who, now)
      return profile ? json(profile, 200, headers) : json({error: 'signed-out'}, 401, headers)
    }
    return json({error: 'not-found'}, 404, headers)
  } catch (error) {
    // e.g. the D1 database or its tables do not exist yet. Never logs tokens or ids.
    console.log(JSON.stringify({type: 'profiles-error', error: String(error).slice(0, 160)}))
    return json({error: 'profiles-off'}, 503, headers)
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const headers = cors(request, env)
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers})
    if (url.pathname === '/health') {
      // Counts only: no codes, ids, names or addresses.
      const t = await totals(env)
      return json({ok: true, online: onlineOff(env) ? 'off' : 'on', protocol: PROTOCOL_VERSION, replicaProtocol: REPLICA_PROTOCOL_VERSION, lobbies: t?.lobbies ?? null, players: t?.players ?? null}, 200, headers)
    }
    if (!originAllowed(request, env)) return json({error: 'origin'}, 403, headers)
    if (url.pathname === '/profiles' || url.pathname.startsWith('/profiles/')) return profiles(request, env, url.pathname, headers)
    if (url.pathname === '/lobbies' && request.method === 'POST') {
      if (onlineOff(env)) return json({error: 'off'}, 503, headers)
      if (!creations.allow(address(request), Date.now(), numberVar(env.CREATE_LIMIT, CREATE_LIMIT))) return json({error: 'rate'}, 429, headers)
      const t = await totals(env)
      if (t && (t.lobbies >= numberVar(env.MAX_LOBBIES, MAX_LOBBIES) || t.players >= numberVar(env.MAX_ONLINE_PLAYERS, MAX_ONLINE_PLAYERS))) return json({error: 'busy'}, 503, headers)
      const body = await smallJson(request)
      if (body.map !== undefined && !isOnlineMapId(body.map)) return json({error: 'map'}, 400, headers)
      const map = isOnlineMapId(body.map) ? {map: body.map} : {}
      const requested = typeof body.max === 'number' && Number.isFinite(body.max) ? body.max : Number(env.MAX_PLAYERS || 16)
      const max = Math.min(MAX_PLAYERS_LIMIT, Math.max(MIN_PLAYERS_LIMIT, Math.round(requested) || 16))
      try {
        for (let attempt = 0; attempt < 8; attempt++) {
          const code = generateShareCode(random32)
          const stub = env.LOBBY.get(env.LOBBY.idFromName(code))
          const made = await stub.fetch('https://lobby/init', {method: 'POST', body: JSON.stringify({code, max, ...map})})
          if (made.status === 201) return json({code, max, ...map}, 201, headers)
        }
      } catch { /* Durable Objects overloaded or the daily free allowance is used up */ }
      return json({error: 'busy'}, 503, headers)
    }
    const match = /^\/lobbies\/([A-Z0-9]{6})\/ws$/.exec(url.pathname)
    if (match && request.method === 'GET') {
      if (!isShareCode(match[1])) return json({error: 'code'}, 400, headers)
      if (request.headers.get('Upgrade') !== 'websocket') return json({error: 'upgrade'}, 426, headers)
      if (onlineOff(env)) return refuseSocket('off')
      if (!joins.allow(address(request), Date.now(), numberVar(env.JOIN_LIMIT, JOIN_LIMIT))) return refuseSocket('rate')
      // The player soft cap applies to joins too (otherwise existing lobbies could grow to
      // MAX_LOBBIES x 32). Totals are cached and approximate, so this is a soft limit. The lobby
      // applies it at hello time, where it knows the session: new players get "busy", while a
      // player reconnecting to their own (or just-dropped) seat is always let back in.
      const t = await totals(env)
      const busy = !!t && t.players >= numberVar(env.MAX_ONLINE_PLAYERS, MAX_ONLINE_PLAYERS)
      try {
        const stub = env.LOBBY.get(env.LOBBY.idFromName(match[1]))
        const forward = new Request('https://lobby/ws', request)
        forward.headers.set(BUSY_HEADER, busy ? '1' : '0')
        return await stub.fetch(forward)
      } catch {
        // Durable Objects unavailable (e.g. right after a deploy). Clients that already had a seat
        // retry "busy" with backoff; only a first join shows the busy message.
        return refuseSocket('busy')
      }
    }
    return json({error: 'not-found'}, 404, headers)
  },

  /** Daily clean-up (cron in wrangler.toml): deletes profiles unused for a year. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (env.DB) ctx.waitUntil(Promise.all([cleanupProfiles(env.DB), cleanupWallet(env.DB, dayNumber(Date.now()))])
      .catch(error => console.log(JSON.stringify({type: 'cleanup-error', error: String(error).slice(0, 160)}))))
  },
} satisfies ExportedHandler<Env>
