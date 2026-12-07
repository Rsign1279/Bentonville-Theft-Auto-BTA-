/** One Durable Object per lobby, using the WebSocket Hibernation API and SQLite-backed storage.
 * Lobby settings live in storage; per-player state lives in each socket's attachment so it
 * survives hibernation. No personal data is stored: session ids are hashed with the lobby code,
 * and anonymous profile ids are only used to credit server-measured progress in D1.
 *
 * Hibernation: heartbeats are auto-answered, idle players send nothing and the host's clock
 * sync is every 30 s, so a lobby where nobody is moving sleeps and costs no duration. */
import {DurableObject} from 'cloudflare:workers'
import {CLOSE_CODES, HEARTBEAT, MAX_CLIENT_BYTES, PROTOCOL_VERSION, encode, parseClientMessage, type ErrorCode, type ServerMessage} from '../../src/online/protocol'
import {LobbyCore, newMeta, type LobbyMeta, type LobbySink, type PlayerRecord, type ProfileRef, type RecentSeats} from './lobbyCore'
import {creditProfile, profileCurrent, secretOk, verifyToken} from './profiles'
import {LOBBY_REPORT_MS, lobbyKey, statsShard} from './stats'
import type {Env} from './env'

/** `busy`: the Worker saw the server-wide player cap reached when this socket connected. */
type Attachment = {conn: string; opened: number; player?: PlayerRecord; busy?: 1}
/** Header the Worker sets on every WebSocket it forwards (any value from the client is replaced). */
export const BUSY_HEADER = 'X-Lobby-Busy'

/** Lobbies with nobody in them are deleted after this long. */
export const EMPTY_LOBBY_MS = 2 * 60 * 1000
/** A socket must say hello within this long. */
const HELLO_MS = 10 * 1000

/** Kill switch: ONLINE_ENABLED "false" (or "0", "off", "no") turns online play off. */
export const onlineOff = (env: Env) => ['false', '0', 'off', 'no'].includes(String(env.ONLINE_ENABLED ?? '').trim().toLowerCase())

export class Lobby extends DurableObject<Env> {
  private core: LobbyCore | null = null
  private sockets = new Map<string, WebSocket>()
  /** Sockets whose hello is being checked (profile token); their other messages are dropped. */
  private verifying = new Set<string>()
  private reportedAt = 0
  private reporting = false
  private reportNext = -1
  /** Pending send of far players' final positions (see LobbyCore.flushFar). An in-memory timer
   * of at most FAR_UPDATE_MS, only while players are moving, so it never blocks hibernation long. */
  private farTimer: ReturnType<typeof setTimeout> | null = null

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Heartbeats are answered without waking the object (no duration billed).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT, HEARTBEAT))
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get(['meta', 'recent'])
      const meta = saved.get('meta') as LobbyMeta | undefined
      if (meta) this.build(meta, saved.get('recent') as RecentSeats | undefined)
    })
  }

  private build(meta: LobbyMeta, recent?: RecentSeats) {
    const sockets = this.sockets
    const ctx = this.ctx, env = this.env
    const sink: LobbySink = {
      send: (conn, message) => { try { sockets.get(conn)?.send(encode(message)) } catch { /* socket already gone */ } },
      close: (conn, code, reason) => {
        const ws = sockets.get(conn)
        sockets.delete(conn)
        if (ws) { try { ws.serializeAttachment({conn, opened: 0}) } catch { /* closed */ } try { ws.close(code, reason) } catch { /* closed */ } }
      },
      log: entry => console.log(JSON.stringify(entry)),
      save: m => { void ctx.storage.put('meta', m) },
      saveRecent: r => { void (Object.keys(r).length ? ctx.storage.put('recent', r) : ctx.storage.delete('recent')) },
      credit: c => {
        if (!env.DB) return
        // Never logs the profile id; a failure only loses a few minutes of stats.
        void creditProfile(env.DB, c).catch(error => console.log(JSON.stringify({type: 'credit-failed', error: String(error).slice(0, 120)})))
      },
      count: players => this.report(players),
    }
    this.core = new LobbyCore(meta, sink)
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null
      if (!a?.conn) continue
      sockets.set(a.conn, ws)
      if (a.player) this.core.restore(a.player)
    }
    this.core.restoreRecent(recent)
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.core) return new Response('exists', {status: 409})
      const body = await request.json().catch(() => ({})) as {code?: string; max?: number}
      if (typeof body.code !== 'string') return new Response('bad request', {status: 400})
      const meta = newMeta(body.code, body.max ?? Number(this.env.MAX_PLAYERS || 16))
      await this.ctx.storage.put('meta', meta)
      this.build(meta)
      await this.schedule()
      return new Response('created', {status: 201})
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', {status: 426})
      const pair = new WebSocketPair()
      const [client, server] = [pair[0], pair[1]]
      this.ctx.acceptWebSocket(server)
      const conn = crypto.randomUUID()
      const busy = request.headers.get(BUSY_HEADER) === '1'
      server.serializeAttachment({conn, opened: Date.now(), ...(busy ? {busy: 1 as const} : {})} satisfies Attachment)
      this.sockets.set(conn, server)
      if (!this.core) this.refuse(server, conn, 'not-found')
      else if (onlineOff(this.env)) this.refuse(server, conn, 'off')
      else await this.schedule()
      return new Response(null, {status: 101, webSocket: client})
    }
    return new Response('not found', {status: 404})
  }

  private refuse(ws: WebSocket, conn: string, code: ErrorCode) {
    try { ws.send(encode({t: 'err', code} satisfies ServerMessage)) } catch { /* closed */ }
    this.sockets.delete(conn)
    try { ws.serializeAttachment({conn, opened: 0}) } catch { /* closed */ }
    try { ws.close(CLOSE_CODES[code], code) } catch { /* closed */ }
  }

  /** Checks an optional profile token: signature first (no database read for forgeries), then
   * that it is the profile's current version. A bad, stale or deleted profile, or a database
   * error, just means playing without a profile. */
  private async profileOf(token: string | undefined): Promise<ProfileRef | undefined> {
    const db = this.env.DB
    if (!token || !db || !secretOk(this.env.PROFILE_SECRET)) return undefined
    try {
      const who = await verifyToken(this.env.PROFILE_SECRET, token)
      return who && await profileCurrent(db, who) ? who : undefined
    } catch { return undefined }
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const a = ws.deserializeAttachment() as Attachment | null
    if (!a?.conn || !this.core || this.verifying.has(a.conn)) return
    const now = Date.now()
    const tooBig = typeof data !== 'string' || data.length > MAX_CLIENT_BYTES
    const message = tooBig ? null : parseClientMessage(data)
    if (!a.player) {
      // First message must be hello with the current protocol version.
      if (!message || message.t !== 'hello') return this.refuse(ws, a.conn, 'bad-message')
      if (message.v !== PROTOCOL_VERSION) return this.refuse(ws, a.conn, 'version')
      if (onlineOff(this.env)) return this.refuse(ws, a.conn, 'off')
      this.verifying.add(a.conn)
      let profile: ProfileRef | undefined
      try { profile = await this.profileOf(message.pt) } finally { this.verifying.delete(a.conn) }
      const core = this.core
      if (!this.sockets.has(a.conn)) return
      // The lobby may have been cleaned up while the token was checked.
      if (!core) return this.refuse(ws, a.conn, 'not-found')
      const result = core.join(message.sid, a.conn, Date.now(), profile, a.busy === 1)
      if ('error' in result) return this.refuse(ws, a.conn, result.error)
      this.flush()
      await this.schedule()
      return
    }
    const core = this.core
    const before = core.size
    if (!message) core.invalid(a.player.pid)
    else core.message(a.player.pid, message, now)
    this.farTick()
    this.flush()
    if (core.size !== before) await this.emptied()
  }

  private farTick() {
    if (this.farTimer || !this.core) return
    const wait = this.core.flushFar(Date.now())
    this.flush()
    if (wait >= 0) this.farTimer = setTimeout(() => { this.farTimer = null; this.farTick() }, wait)
  }

  /** Copies changed player records into their socket attachments so hibernation keeps them. */
  private flush() {
    const core = this.core
    if (!core) return
    for (const pid of core.dirty) {
      const record = core.players.get(pid)
      const ws = record && this.sockets.get(record.conn)
      try { ws?.serializeAttachment({conn: record!.conn, opened: record!.joined, player: record} satisfies Attachment) } catch { /* closed */ }
    }
    core.dirty.clear()
  }

  /** Reports this lobby's player count to its stats shard. Reports are coalesced so a burst of
   * joins costs one request in flight at a time. */
  private report(players: number) {
    if (!this.core) return
    this.reportNext = players
    if (this.reporting) return
    this.reporting = true
    const code = this.core.meta.code
    const stub = this.env.STATS.get(this.env.STATS.idFromName(statsShard(code)))
    void (async () => {
      try {
        while (this.reportNext >= 0) {
          const n = this.reportNext
          this.reportNext = -1
          this.reportedAt = Date.now()
          try { await stub.report(lobbyKey(code), n) } catch { /* stats are best-effort */ }
        }
      } finally { this.reporting = false }
    })()
  }

  /** Remembers when the last player left and schedules the clean-up. */
  private async emptied() {
    if (this.core && !this.core.size) await this.ctx.storage.put('emptyAt', Date.now())
    await this.schedule()
  }

  /** One alarm serves three jobs: hello time-outs, deleting an empty lobby, and refreshing the
   * stats shard while the lobby is occupied. setAlarm is only called when it must move earlier. */
  private async schedule(now = Date.now()) {
    const times: number[] = []
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null
      if (a?.conn && !a.player && a.opened) times.push(a.opened + HELLO_MS)
    }
    if (this.core) {
      if (this.core.size) times.push((this.reportedAt || now) + LOBBY_REPORT_MS)
      else times.push((await this.ctx.storage.get<number>('emptyAt') ?? this.core.meta.created) + EMPTY_LOBBY_MS)
    }
    if (!times.length) return
    const at = Math.max(now + 500, Math.min(...times))
    const current = await this.ctx.storage.getAlarm()
    if (current === null || current > at) await this.ctx.storage.setAlarm(at)
  }

  private async closed(ws: WebSocket) {
    const a = ws.deserializeAttachment() as Attachment | null
    if (!a?.conn) return
    this.sockets.delete(a.conn)
    if (a.player && this.core && this.core.leave(a.player.pid, 'dropped', a.conn)) { this.flush(); await this.emptied(); return }
    // A socket that never joined (or a replaced one) does not restart the empty-lobby clock,
    // otherwise a reconnect loop could keep an empty lobby alive forever.
    await this.schedule()
  }

  async webSocketClose(ws: WebSocket) {
    await this.closed(ws)
    // Complete the closing handshake (older compatibility dates do not do this automatically).
    try { ws.close(1000, 'closed') } catch { /* already closed */ }
  }

  async webSocketError(ws: WebSocket) { await this.closed(ws) }

  async alarm() {
    const now = Date.now()
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null
      if (a?.conn && !a.player && a.opened && now - a.opened >= HELLO_MS) this.refuse(ws, a.conn, 'timeout')
    }
    if (!this.core) return
    if (this.core.size) {
      if (now - this.reportedAt >= LOBBY_REPORT_MS - 1000) this.report(this.core.size)
    } else {
      const pending = this.ctx.getWebSockets().some(ws => !!(ws.deserializeAttachment() as Attachment | null)?.opened)
      const emptyAt = await this.ctx.storage.get<number>('emptyAt') ?? this.core.meta.created
      if (!pending && now - emptyAt >= EMPTY_LOBBY_MS) {
        this.report(0)
        await this.ctx.storage.deleteAll()
        this.core = null
        this.sockets.clear()
        return
      }
    }
    await this.schedule(now)
  }
}
