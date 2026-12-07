/** One Durable Object per lobby, using the WebSocket Hibernation API and SQLite-backed storage.
 * Lobby settings live in storage; per-player state lives in each socket's attachment so it
 * survives hibernation. No personal data is stored: session ids are hashed with the lobby code. */
import {DurableObject} from 'cloudflare:workers'
import {CLOSE_CODES, HEARTBEAT, MAX_CLIENT_BYTES, PROTOCOL_VERSION, encode, parseClientMessage, type ErrorCode, type ServerMessage} from '../../src/online/protocol'
import {LobbyCore, newMeta, type LobbyMeta, type LobbySink, type PlayerRecord} from './lobbyCore'
import type {Env} from './env'

type Attachment = {conn: string; opened: number; player?: PlayerRecord}

/** Lobbies with nobody in them are deleted after this long. */
export const EMPTY_LOBBY_MS = 2 * 60 * 1000
/** A socket must say hello within this long. */
const HELLO_MS = 10 * 1000

export class Lobby extends DurableObject<Env> {
  private core: LobbyCore | null = null
  private sockets = new Map<string, WebSocket>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Heartbeats are answered without waking the object (no duration billed).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT, HEARTBEAT))
    ctx.blockConcurrencyWhile(async () => {
      const meta = await ctx.storage.get<LobbyMeta>('meta')
      if (meta) this.build(meta)
    })
  }

  private build(meta: LobbyMeta) {
    const sockets = this.sockets
    const ctx = this.ctx
    const sink: LobbySink = {
      send: (conn, message) => { try { sockets.get(conn)?.send(encode(message)) } catch { /* socket already gone */ } },
      close: (conn, code, reason) => {
        const ws = sockets.get(conn)
        sockets.delete(conn)
        if (ws) { try { ws.serializeAttachment({conn, opened: 0}) } catch { /* closed */ } try { ws.close(code, reason) } catch { /* closed */ } }
      },
      log: entry => console.log(JSON.stringify(entry)),
      save: m => { void ctx.storage.put('meta', m) },
    }
    this.core = new LobbyCore(meta, sink)
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null
      if (!a?.conn) continue
      sockets.set(a.conn, ws)
      if (a.player) this.core.restore(a.player)
    }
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
      await this.ctx.storage.setAlarm(Date.now() + EMPTY_LOBBY_MS)
      return new Response('created', {status: 201})
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', {status: 426})
      const pair = new WebSocketPair()
      const [client, server] = [pair[0], pair[1]]
      this.ctx.acceptWebSocket(server)
      const conn = crypto.randomUUID()
      server.serializeAttachment({conn, opened: Date.now()} satisfies Attachment)
      this.sockets.set(conn, server)
      if (!this.core) this.refuse(server, conn, 'not-found')
      else await this.ctx.storage.setAlarm(Date.now() + HELLO_MS)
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

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const a = ws.deserializeAttachment() as Attachment | null
    if (!a?.conn || !this.core) return
    const core = this.core
    const now = Date.now()
    const tooBig = typeof data !== 'string' || data.length > MAX_CLIENT_BYTES
    const message = tooBig ? null : parseClientMessage(data)
    if (!a.player) {
      // First message must be hello with the current protocol version.
      if (!message || message.t !== 'hello') return this.refuse(ws, a.conn, 'bad-message')
      if (message.v !== PROTOCOL_VERSION) return this.refuse(ws, a.conn, 'version')
      const result = core.join(message.sid, a.conn, now)
      if ('error' in result) return this.refuse(ws, a.conn, result.error)
      this.persist(result.pid)
      return
    }
    const pid = a.player.pid
    if (!message) core.invalid(pid)
    else core.message(pid, message, now)
    this.persist(pid)
    await this.markEmpty()
  }

  /** Remembers when the last player left and schedules the clean-up. */
  private async markEmpty() {
    if (!this.core || this.core.size) return
    const now = Date.now()
    await this.ctx.storage.put('emptyAt', now)
    await this.ctx.storage.setAlarm(now + EMPTY_LOBBY_MS)
  }

  /** Copies the player record into its socket attachment so hibernation keeps it. */
  private persist(pid: number) {
    const record = this.core?.players.get(pid)
    if (!record) return
    const ws = this.sockets.get(record.conn)
    try { ws?.serializeAttachment({conn: record.conn, opened: record.joined, player: record} satisfies Attachment) } catch { /* closed */ }
  }

  private async closed(ws: WebSocket) {
    const a = ws.deserializeAttachment() as Attachment | null
    if (!a?.conn) return
    this.sockets.delete(a.conn)
    if (a.player && this.core) this.core.leave(a.player.pid, 'dropped', a.conn)
    await this.markEmpty()
  }

  async webSocketClose(ws: WebSocket) {
    await this.closed(ws)
    // Complete the closing handshake (older compatibility dates do not do this automatically).
    try { ws.close(1000, 'closed') } catch { /* already closed */ }
  }

  async webSocketError(ws: WebSocket) { await this.closed(ws) }

  /** Drops sockets that never said hello, and deletes the lobby once it has been empty for a while. */
  async alarm() {
    const now = Date.now()
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null
      if (a?.conn && !a.player && a.opened && now - a.opened >= HELLO_MS) this.refuse(ws, a.conn, 'timeout')
    }
    const live = this.ctx.getWebSockets().some(ws => (ws.deserializeAttachment() as Attachment | null)?.player)
    if (live) return
    const pending = this.ctx.getWebSockets().some(ws => { const a = ws.deserializeAttachment() as Attachment | null; return !!a?.opened })
    if (pending) { await this.ctx.storage.setAlarm(now + HELLO_MS); return }
    const emptyAt = await this.ctx.storage.get<number>('emptyAt') ?? this.core?.meta.created ?? 0
    if (now - emptyAt < EMPTY_LOBBY_MS) { await this.ctx.storage.setAlarm(emptyAt + EMPTY_LOBBY_MS); return }
    await this.ctx.storage.deleteAll()
    this.core = null
    this.sockets.clear()
  }
}
