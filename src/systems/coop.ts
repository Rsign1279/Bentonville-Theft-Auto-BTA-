/** Multiplayer-ready crew/session model with no real networking. A session holds
 * crew seats, a serializable world snapshot and a transport. Partner seats speak
 * the same input-independent intents Lantern Relay already accepts, so a simulated
 * local partner today can become a remote player later without touching game rules. */
import type {PlanningActor, PlanningIntent, PlanningResult, PlanSymbol} from './regionalPlanning'

export type SeatKind = 'local' | 'simulated' | 'remote'
export type CrewMember = {id: string; name: string; seat: SeatKind; ready: boolean}

/** The partner intent interface: identical to Lantern Relay's seat-agnostic intents. */
export type PartnerIntent = PlanningIntent
export type PartnerTarget = {handle(intent: PartnerIntent, actor: PlanningActor): PlanningResult | null}
export type PartnerBoardView = {symbols: readonly PlanSymbol[]; index: number; assistantSeconds: number} | null
export type PartnerSource = {next(board: PartnerBoardView, dt: number): PartnerIntent | null}

export type WorldSnapshot = {version: 1; tick: number; crew: CrewMember[]; world: Record<string, unknown>}
export type CoopMessage<Intent = PartnerIntent> =
  | {type: 'intent'; from: string; seq: number; intent: Intent}
  | {type: 'snapshot'; from: string; seq: number; snapshot: WorldSnapshot}

export interface CoopTransport<Intent = PartnerIntent> {
  send(message: CoopMessage<Intent>): void | boolean
  receive(): CoopMessage<Intent>[]
  close(): void
}

/** In-process transport: messages come back out in send order, copied as if serialized. */
export class LocalLoopbackTransport<Intent = PartnerIntent> implements CoopTransport<Intent> {
  private queue: string[] = []
  private closed = false
  send(message: CoopMessage<Intent>) { if (!this.closed) this.queue.push(JSON.stringify(message)) }
  receive() { const out = this.queue.map(m => JSON.parse(m) as CoopMessage<Intent>); this.queue.length = 0; return out }
  close() { this.closed = true; this.queue.length = 0 }
  get pending() { return this.queue.length }
}

const seats: readonly SeatKind[] = ['local', 'simulated', 'remote']
const text = (v: unknown, fallback: string) => typeof v === 'string' && v ? v.slice(0, 40) : fallback

export function serializeSnapshot(snapshot: WorldSnapshot) { return JSON.stringify(snapshot) }
export function deserializeSnapshot(raw: string): WorldSnapshot | null {
  let data: unknown
  try { data = JSON.parse(raw) } catch { return null }
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (d.version !== 1) return null
  const crew = Array.isArray(d.crew) ? d.crew.slice(0, 8).map((m, i) => {
    const o = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>
    return {id: text(o.id, `seat-${i}`), name: text(o.name, 'Crew'), seat: seats.includes(o.seat as SeatKind) ? o.seat as SeatKind : 'remote', ready: o.ready === true}
  }) : []
  const world = d.world && typeof d.world === 'object' && !Array.isArray(d.world) ? d.world as Record<string, unknown> : {}
  const tick = typeof d.tick === 'number' && Number.isFinite(d.tick) ? Math.max(0, Math.floor(d.tick)) : 0
  return {version: 1, tick, crew, world}
}

export class CrewSession<Intent = PartnerIntent> {
  readonly crew: CrewMember[] = []
  private tick = 0
  private seq = 0
  constructor(readonly transport: CoopTransport<Intent> = new LocalLoopbackTransport<Intent>()) {}
  join(member: CrewMember) { if (!this.crew.some(m => m.id === member.id)) this.crew.push({...member}); return this }
  leave(id: string) { const i = this.crew.findIndex(m => m.id === id); if (i >= 0) this.crew.splice(i, 1) }
  step() { this.tick++ }
  snapshot(world: Record<string, unknown> = {}): WorldSnapshot {
    return {version: 1, tick: this.tick, crew: this.crew.map(m => ({...m})), world: JSON.parse(JSON.stringify(world))}
  }
  sendIntent(from: string, intent: Intent) { return this.transport.send({type: 'intent', from, seq: ++this.seq, intent}) }
  sendSnapshot(from: string, world: Record<string, unknown> = {}) { return this.transport.send({type: 'snapshot', from, seq: ++this.seq, snapshot: this.snapshot(world)}) }
}

/** A deterministic simulated partner: after a short beat, it matches the next relay cue. */
export class SimulatedPartner implements PartnerSource {
  private wait = 0
  constructor(private readonly beat = .8) {}
  next(board: PartnerBoardView, dt: number): PartnerIntent | null {
    if (!board || board.assistantSeconds > 0 || board.index >= board.symbols.length) { this.wait = 0; return null }
    this.wait += dt
    if (this.wait < this.beat) return null
    this.wait = 0
    return {type: 'symbol', symbol: board.symbols[board.index]}
  }
}

/** Optional local co-op heist hook. Disabled by default; update() is a single branch when off. */
export class CoopHeist {
  readonly session: CrewSession
  private readonly partner: PartnerSource
  enabled: boolean
  constructor(options: {enabled?: boolean; partner?: PartnerSource; transport?: CoopTransport} = {}) {
    this.enabled = options.enabled === true
    this.partner = options.partner ?? new SimulatedPartner()
    this.session = new CrewSession(options.transport)
    if (this.enabled) this.session.join({id: 'p1', name: 'You', seat: 'local', ready: true}).join({id: 'p2', name: 'Partner', seat: 'simulated', ready: true})
  }
  /** Routes partner intents through the transport, then applies them to the target. */
  update(dt: number, board: PartnerBoardView, target: PartnerTarget, actor: PlanningActor): PlanningResult | null {
    if (!this.enabled) return null
    this.session.step()
    const intent = this.partner.next(board, dt)
    if (intent) this.session.sendIntent('p2', intent)
    let last: PlanningResult | null = null
    for (const m of this.session.transport.receive()) if (m.type === 'intent') last = target.handle(m.intent, actor) ?? last
    return last
  }
}
