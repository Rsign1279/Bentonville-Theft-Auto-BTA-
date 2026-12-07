/** Worker entry: creates lobbies and routes WebSockets to the lobby's Durable Object.
 * There is no endpoint that lists lobbies: you can only join with a share code. */
import {MAX_PLAYERS_LIMIT, MIN_PLAYERS_LIMIT, generateShareCode, isShareCode} from '../../src/online/protocol'
import type {Env} from './env'
export {Lobby} from './lobby'

const CREATE_LIMIT = 20, CREATE_WINDOW_MS = 10 * 60 * 1000
/** Best-effort, per-isolate limit on lobby creation per address. */
const creations = new Map<string, number[]>()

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
  return allow ? {'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin'} : {}
}
const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers}})

function random32() { return crypto.getRandomValues(new Uint32Array(1))[0] }

function allowCreate(key: string, now: number, limit: number) {
  const recent = (creations.get(key) ?? []).filter(t => now - t < CREATE_WINDOW_MS)
  if (recent.length >= limit) { creations.set(key, recent); return false }
  recent.push(now)
  creations.set(key, recent)
  if (creations.size > 5000) creations.clear()
  return true
}

/** Lobby join attempts one address may make per minute. Slows share-code guessing (27^6 codes):
 * without it a single client can try hundreds of codes a second. Best-effort per isolate; for
 * a hard limit add a Cloudflare rate-limiting rule on /lobbies/ (see docs/ONLINE.md). */
const JOIN_LIMIT = 30, JOIN_WINDOW_MS = 60 * 1000
const joins = new Map<string, number[]>()
function allowJoin(key: string, now: number, limit: number) {
  const recent = (joins.get(key) ?? []).filter(t => now - t < JOIN_WINDOW_MS)
  if (recent.length >= limit) { joins.set(key, recent); return false }
  recent.push(now)
  joins.set(key, recent)
  if (joins.size > 5000) joins.clear()
  return true
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const headers = cors(request, env)
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers})
    if (url.pathname === '/health') return json({ok: true}, 200, headers)
    if (!originAllowed(request, env)) return json({error: 'origin'}, 403, headers)
    if (url.pathname === '/lobbies' && request.method === 'POST') {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
      const limit = Number(env.CREATE_LIMIT) > 0 ? Number(env.CREATE_LIMIT) : CREATE_LIMIT
      if (!allowCreate(ip, Date.now(), limit)) return json({error: 'rate'}, 429, headers)
      const body = await request.json().catch(() => ({})) as {max?: unknown}
      const requested = typeof body.max === 'number' && Number.isFinite(body.max) ? body.max : Number(env.MAX_PLAYERS || 16)
      const max = Math.min(MAX_PLAYERS_LIMIT, Math.max(MIN_PLAYERS_LIMIT, Math.round(requested) || 16))
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = generateShareCode(random32)
        const stub = env.LOBBY.get(env.LOBBY.idFromName(code))
        const made = await stub.fetch('https://lobby/init', {method: 'POST', body: JSON.stringify({code, max})})
        if (made.status === 201) return json({code, max}, 201, headers)
      }
      return json({error: 'busy'}, 503, headers)
    }
    const match = /^\/lobbies\/([A-Z0-9]{6})\/ws$/.exec(url.pathname)
    if (match && request.method === 'GET') {
      if (!isShareCode(match[1])) return json({error: 'code'}, 400, headers)
      if (request.headers.get('Upgrade') !== 'websocket') return json({error: 'upgrade'}, 426, headers)
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
      const limit = Number(env.JOIN_LIMIT) > 0 ? Number(env.JOIN_LIMIT) : JOIN_LIMIT
      if (!allowJoin(ip, Date.now(), limit)) return json({error: 'rate'}, 429, headers)
      const stub = env.LOBBY.get(env.LOBBY.idFromName(match[1]))
      return stub.fetch(new Request('https://lobby/ws', request))
    }
    return json({error: 'not-found'}, 404, headers)
  },
} satisfies ExportedHandler<Env>
