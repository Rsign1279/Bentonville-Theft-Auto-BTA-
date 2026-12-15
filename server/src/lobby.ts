/** One Durable Object per lobby, using the WebSocket Hibernation API and SQLite-backed storage.
 * Lobby settings live in storage; per-player state lives in each socket's attachment so it
 * survives hibernation. No personal data is stored: session ids are hashed with the lobby code,
 * and anonymous profile ids are only used to credit server-measured progress in D1.
 *
 * Hibernation: heartbeats are auto-answered, idle players send nothing and the host's clock
 * sync is every 30 s, so a lobby where nobody is moving sleeps and costs no duration. */
import {DurableObject} from 'cloudflare:workers'
import {CLOSE_CODES, HEARTBEAT, MAX_AMBIENT_BYTES, encode, parseClientMessage, protocolForMap, type ErrorCode, type ServerMessage} from '../../src/online/protocol'
import {isOnlineMapId} from '../../src/online/mapIdentity'
import {LobbyCore, POSITION_SAVE_MS, newMeta, type LobbyMeta, type LobbySink, type PlayerRecord, type ProfileRef, type RecentSeats} from './lobbyCore'
import {creditProfile, profileCurrent, secretOk, verifyToken} from './profiles'
import {readWallet} from './wallet'
import {LOBBY_REPORT_MS, lobbyKey, statsShard} from './stats'
import type {Env} from './env'

/** `busy`: the Worker saw the server-wide player cap reached when this socket connected. */
type PendingSocket = {conn: string; opened: number; busy?: 1}
type Attachment = PendingSocket | {player: PlayerRecord}
type SocketRef = (PendingSocket & {checking?: true}) | {conn: string; pid: number}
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
  /** Rebuilt from attachments on wake. Messages only need the connection and player ids. */
  private socketRefs = new WeakMap<WebSocket, SocketRef>()
  private reportedAt = 0
  private reporting = false
  private reportNext = -1
  /** Pending send of far players' final positions (see LobbyCore.flushFar). An in-memory timer
   * of at most FAR_UPDATE_MS, only while players are moving, so it never blocks hibernation long. */
  private farTimer: ReturnType<typeof setTimeout> | null = null
  private positionTimer: ReturnType<typeof setTimeout> | null = null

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
    const sendRaw = (conn: string, data: string) => { try { sockets.get(conn)?.send(data) } catch { /* socket already gone */ } }
    const sink: LobbySink = {
      send: (conn, message) => sendRaw(conn, encode(message)),
      sendRaw,
      close: (conn, code, reason) => {
        const ws = sockets.get(conn)
        if (ws) {
          this.forget(ws, conn)
          try { ws.close(code, reason) } catch { /* closed */ }
        }
      },
      log: entry => console.log(JSON.stringify(entry)),
      save: m => { void ctx.storage.put('meta', m) },
      saveRecent: r => { void (Object.keys(r).length ? ctx.storage.put('recent', r) : ctx.storage.delete('recent')) },
      credit: c => {
        const db = env.DB
        if (!db) return
        // A wallet receipt makes the entire grant safe to retry once after a transient failure.
        const task = creditProfile(db, c)
          .catch(error => { if (c.earnReceipt) return creditProfile(db, c); throw error })
          .catch(() => console.log(JSON.stringify({type: 'credit-failed'})))
        if (c.earnReceipt) ctx.waitUntil(task)
      },
      ownsCosmetic: async (profile, sku) => {
        if (!env.DB || !secretOk(env.PROFILE_SECRET)) return false
        return (await readWallet(env.DB, profile))?.owned.includes(sku) ?? false
      },
      count: players => this.report(players),
    }
    this.core = new LobbyCore(meta, sink)
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null
      if (!a) continue
      // Older joined attachments also have the top-level connection and open time.
      if ('player' in a) {
        this.core.restore(a.player)
        this.track(ws, {conn: a.player.conn, pid: a.player.pid})
      } else if (a.opened) this.track(ws, a)
    }
    this.core.restoreRecent(recent)
    this.farTick()
  }

  private track(ws: WebSocket, ref: SocketRef) {
    this.sockets.set(ref.conn, ws)
    this.socketRefs.set(ws, ref)
  }

  private forget(ws: WebSocket, conn: string) {
    this.sockets.delete(conn)
    this.socketRefs.delete(ws)
    // Retire the attachment even if this socket is still in the closing handshake on wake.
    try { ws.serializeAttachment(null) } catch { /* already closed */ }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.core) return new Response('exists', {status: 409})
      const body = await request.json().catch(() => ({})) as {code?: string; max?: number; map?: unknown}
      if (typeof body.code !== 'string' || (body.map !== undefined && !isOnlineMapId(body.map))) return new Response('bad request', {status: 400})
      const meta = newMeta(body.code, body.max ?? Number(this.env.MAX_PLAYERS || 16), Date.now(), body.map)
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
      const pending: PendingSocket = {conn, opened: Date.now(), ...(busy ? {busy: 1} : {})}
      server.serializeAttachment(pending)
      this.track(server, pending)
      if (!this.core) this.refuse(server, conn, 'not-found')
      else if (onlineOff(this.env)) this.refuse(server, conn, 'off')
      else await this.schedule()
      return new Response(null, {status: 101, webSocket: client})
    }
    return new Response('not found', {status: 404})
  }

  private refuse(ws: WebSocket, conn: string, code: ErrorCode) {
    try { ws.send(encode({t: 'err', code} satisfies ServerMessage)) } catch { /* closed */ }
    this.forget(ws, conn)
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
    const a = this.socketRefs.get(ws)
    if (!a || !this.core) return
    if (!('pid' in a) && a.checking) return
    const now = Date.now()
    const tooBig = typeof data !== 'string' || data.length > MAX_AMBIENT_BYTES
    const message = tooBig ? null : parseClientMessage(data, this.core.meta.map)
    if (!('pid' in a)) {
      // First message must be hello with the current protocol version.
      if (!message || message.t !== 'hello') return this.refuse(ws, a.conn, 'bad-message')
      if (message.v !== protocolForMap(message.map)) return this.refuse(ws, a.conn, 'version')
      if (message.map !== this.core.meta.map) return this.refuse(ws, a.conn, message.map ? 'map' : 'version')
      if (onlineOff(this.env)) return this.refuse(ws, a.conn, 'off')
      a.checking = true
      let profile: ProfileRef | undefined
      try { profile = await this.profileOf(message.pt) } finally { delete a.checking }
      const core = this.core
      if (this.socketRefs.get(ws) !== a) return
      // The lobby may have been cleaned up while the token was checked.
      if (!core) return this.refuse(ws, a.conn, 'not-found')
      const result = core.join(message.sid, a.conn, Date.now(), profile, a.busy === 1, message.map, message.vt === 1)
      if ('error' in result) return this.refuse(ws, a.conn, result.error)
      this.socketRefs.set(ws, {conn: a.conn, pid: result.pid})
      this.flush()
      await this.schedule()
      return
    }
    const core = this.core
    const before = core.size
    if (!message) core.invalid(a.pid)
    else {
      const pending = core.message(a.pid, message, now)
      if (pending) await pending
    }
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

  private checkpoint(core: LobbyCore, pid: number) {
    core.movementDirty.delete(pid)
    const record = core.players.get(pid)
    const ws = record && this.sockets.get(record.conn)
    if (record && ws) {
      try { ws.serializeAttachment({player: record} satisfies Attachment) } catch { /* closed */ }
    }
  }

  /** Flush topology, placement and credits now. A short timer batches motion and keeps the
   * object awake until the last position and uncredited progress have been checkpointed. */
  private flush() {
    const core = this.core
    if (!core) return
    for (const pid of core.dirty) this.checkpoint(core, pid)
    core.dirty.clear()
    if (!core.movementDirty.size || this.positionTimer !== null) return
    this.positionTimer = setTimeout(() => {
      this.positionTimer = null
      for (const pid of core.movementDirty) this.checkpoint(core, pid)
    }, POSITION_SAVE_MS)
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
    for (const ws of this.sockets.values()) {
      const a = this.socketRefs.get(ws)
      if (a && !('pid' in a)) times.push(a.opened + HELLO_MS)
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
    const a = this.socketRefs.get(ws)
    if (!a) return
    this.forget(ws, a.conn)
    // Leave consumes the latest in-memory progress before dropping the checkpoint for the seat.
    if ('pid' in a && this.core?.leave(a.pid, 'dropped', a.conn)) { this.flush(); await this.emptied(); return }
    // A socket that never joined does not restart the empty-lobby clock.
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
    for (const ws of this.sockets.values()) {
      const a = this.socketRefs.get(ws)
      if (a && !('pid' in a) && now - a.opened >= HELLO_MS) this.refuse(ws, a.conn, 'timeout')
    }
    if (!this.core) return
    if (this.core.size) {
      if (now - this.reportedAt >= LOBBY_REPORT_MS - 1000) this.report(this.core.size)
    } else {
      const emptyAt = await this.ctx.storage.get<number>('emptyAt') ?? this.core.meta.created
      if (!this.sockets.size && now - emptyAt >= EMPTY_LOBBY_MS) {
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
