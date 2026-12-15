/** WebSocket connection manager: hello handshake, heartbeat, silence detection and
 * reconnect with exponential backoff and jitter. Timers and the socket class are
 * injectable so unit tests can drive it without a network. */
import {FATAL_ERRORS, HEARTBEAT, HEARTBEAT_SECONDS, MAX_AMBIENT_BYTES, MAX_CLIENT_BYTES, PROFILE_TOKEN_PATTERN, encode, errorForClose, parseServerMessage, protocolForMap, utf8Length,
  type ClientMessage, type ErrorCode, type ServerMessage} from './protocol'
import type {OnlineMapId} from './mapIdentity'

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed'
export type SocketLike = {
  readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: {data: unknown}) => void) | null
  onclose: ((ev: {code: number}) => void) | null
  onerror: ((ev: unknown) => void) | null
}
export type Timers = {
  set(fn: () => void, ms: number): unknown
  clear(handle: unknown): void
  now(): number
}
export type ConnectionOptions = {
  url: string
  sid: string
  map?: OnlineMapId
  vehicleTheft?: boolean
  /** Optional anonymous profile token, read at every hello (so a deleted profile is not sent on
   * a reconnect). Sent only when it is well formed. */
  profileToken?: () => string | null | undefined
  onMessage(message: ServerMessage): void
  onStatus(status: ConnectionStatus, error?: ErrorCode | 'unreachable'): void
  socket?: (url: string) => SocketLike
  timers?: Timers
  random?: () => number
  maxAttempts?: number
}

const OPEN = 1
export const BACKOFF_BASE_MS = 500
export const BACKOFF_MAX_MS = 10000
/** If nothing at all arrives for this long, the socket is treated as dead. */
export const SILENCE_MS = HEARTBEAT_SECONDS * 3 * 1000

/** Delay before reconnect attempt n (0-based): exponential, capped, with +-25% jitter. */
export function backoffDelay(attempt: number, random = Math.random) {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** attempt)
  return Math.round(base * (.75 + random() * .5))
}

const browserTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: h => clearTimeout(h as ReturnType<typeof setTimeout>),
  now: () => performance.now(),
}

export class Connection {
  status: ConnectionStatus = 'closed'
  attempts = 0
  sent = 0
  received = 0
  private socket: SocketLike | null = null
  private retry: unknown = null
  private beat: unknown = null
  private lastHeard = 0
  private stopped = false
  private welcomed = false
  /** This session has been welcomed at least once (so a later 'busy' is a passing overload,
   * e.g. a deploy making every player reconnect at once, not a reason to give up). */
  private joined = false
  /** Retryable refusal seen on the latest attempt, reported if the attempts run out. */
  private refusal: ErrorCode | null = null
  private readonly timers: Timers
  private readonly makeSocket: (url: string) => SocketLike
  constructor(private readonly options: ConnectionOptions) {
    this.timers = options.timers ?? browserTimers
    this.makeSocket = options.socket ?? (url => new WebSocket(url) as unknown as SocketLike)
  }

  open() {
    this.stopped = false
    this.joined = false
    this.refusal = null
    this.connect()
  }

  /** Fatal errors end the session. 'busy' only does on the first join: once this browser has a
   * seat, a busy reply while reconnecting is retried with backoff (still bounded by maxAttempts). */
  private fatal(code: ErrorCode) {
    if (code === 'busy' && this.joined) { this.refusal = code; return false }
    return FATAL_ERRORS.includes(code)
  }

  private setStatus(status: ConnectionStatus, error?: ErrorCode | 'unreachable') {
    this.status = status
    this.options.onStatus(status, error)
  }

  private connect() {
    this.clearTimers()
    this.welcomed = false
    this.refusal = null
    this.setStatus(this.attempts ? 'reconnecting' : 'connecting')
    let socket: SocketLike
    try { socket = this.makeSocket(this.options.url) } catch { this.scheduleRetry(); return }
    this.socket = socket
    socket.onopen = () => {
      if (this.socket !== socket) return
      this.lastHeard = this.timers.now()
      this.raw(encode(this.hello()))
      this.heartbeat()
    }
    socket.onmessage = ev => {
      if (this.socket !== socket) return
      this.lastHeard = this.timers.now()
      if (ev.data === HEARTBEAT) return
      const message = parseServerMessage(ev.data, this.options.map)
      if (!message) return
      this.received++
      if (message.t === 'welcome') {
        if (this.welcomed) return
        if (message.map !== this.options.map) { this.finish('map'); return }
        if (message.v !== protocolForMap(this.options.map)) { this.finish('version'); return }
        this.welcomed = this.joined = true
        this.refusal = null
        this.attempts = 0
        this.setStatus('open')
      }
      if (message.t === 'err' && this.fatal(message.code)) { this.finish(message.code); return }
      if (!this.welcomed && message.t !== 'err') return
      this.options.onMessage(message)
    }
    socket.onclose = ev => {
      if (this.socket !== socket) return
      this.socket = null
      const error = errorForClose(ev.code)
      if (error && this.fatal(error)) { this.finish(error); return }
      if (this.stopped) return
      this.scheduleRetry()
    }
    socket.onerror = () => { /* onclose follows */ }
  }

  private hello(): ClientMessage {
    let pt: string | null | undefined
    try { pt = this.options.profileToken?.() } catch { pt = null }
    const {map, sid} = this.options
    return {t: 'hello', v: protocolForMap(map), sid, ...(map ? {map, ...(this.options.vehicleTheft ? {vt: 1 as const} : {})} : {}),
      ...(typeof pt === 'string' && PROFILE_TOKEN_PATTERN.test(pt) ? {pt} : {})}
  }

  private scheduleRetry() {
    this.clearTimers()
    if (this.stopped) return
    const max = this.options.maxAttempts ?? 8
    if (this.attempts >= max) { this.finish(this.refusal ?? 'unreachable'); return }
    const delay = backoffDelay(this.attempts++, this.options.random)
    this.setStatus('reconnecting')
    this.retry = this.timers.set(() => { this.retry = null; if (!this.stopped) this.connect() }, delay)
  }

  private heartbeat() {
    this.beat = this.timers.set(() => {
      this.beat = null
      if (!this.socket) return
      if (this.timers.now() - this.lastHeard > SILENCE_MS) {
        // Half-open socket: drop it and reconnect.
        const s = this.socket
        this.socket = null
        try { s.close(4010, 'silent') } catch { /* ignore */ }
        this.scheduleRetry()
        return
      }
      this.raw(HEARTBEAT)
      this.heartbeat()
    }, HEARTBEAT_SECONDS * 1000)
  }

  private raw(text: string) {
    const s = this.socket
    if (!s || s.readyState !== OPEN) return false
    try { s.send(text); this.sent++; return true } catch { return false }
  }

  /** Sends a validated-size message. Dropped (false) while not connected. */
  send(message: ClientMessage) {
    if (!this.welcomed) return false
    const text = encode(message)
    if (utf8Length(text) > (message.t === 'amb' ? MAX_AMBIENT_BYTES : MAX_CLIENT_BYTES)) return false
    return this.raw(text)
  }

  private finish(error?: ErrorCode | 'unreachable') {
    this.stopped = true
    this.clearTimers()
    const s = this.socket
    this.socket = null
    if (s) try { s.close(1000, 'done') } catch { /* ignore */ }
    this.setStatus('closed', error)
  }

  /** Leaves on purpose: says goodbye and never reconnects. */
  close() {
    if (this.stopped && !this.socket) return
    if (this.welcomed) this.raw(encode({t: 'bye'}))
    this.finish()
  }

  private clearTimers() {
    if (this.retry !== null) { this.timers.clear(this.retry); this.retry = null }
    if (this.beat !== null) { this.timers.clear(this.beat); this.beat = null }
  }
}
