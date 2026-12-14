/** Game-only relay boards and vehicle matching cards. The same intents can be
 * issued by either local seat without depending on input, rendering or a clock. */
export const planSymbols = ['sun', 'leaf', 'wave', 'star'] as const
export type PlanSymbol = typeof planSymbols[number]
type Lead = 'rowan' | 'drew'
type Point = Readonly<{x: number; z: number}>
export type PlanningActor = Point & {lead: Lead; stars: number; onFoot: boolean}
export type PlanningVehicle = Point & {
  id: string; kind: string; color: number; speed: number; active: boolean; police: boolean; year?: number
}

export const planningSites = {
  casing: {name: 'Square Relay Booth', x: 14, z: 19},
  panel: {name: 'Garden Cue Deck', x: 119, z: -313},
  pickup: {name: 'Museum Way Relay Gate', x: 444, z: -641},
  exchange: {name: 'Motor Works Play Desk', x: 157, z: 174},
} as const
type Site = keyof typeof planningSites
export type PlanningSites = Readonly<Record<Site, Point & {name: string}>>
type Stage = Site | 'finished'
export type PlanningIntent = {type: 'advance'} | {type: 'symbol'; symbol: PlanSymbol}
type ResultKind = 'step' | 'blocked' | 'board' | 'finish' | 'vehicle' | 'shop'
export type PlanningResult = {
  kind: ResultKind; line: string; cash: number; camera?: boolean; vehicleId?: string; tracker?: boolean; ownerReport?: boolean
}

const objectives: Record<Site, string> = {
  casing: 'Meet the crew at the Square Relay Booth',
  panel: 'Use the Garden Cue Deck with Drew',
  pickup: 'Collect the lantern case with Rowan at Museum Way',
  exchange: 'Take the marked play cash to Motor Works after patrol clears',
}
const prompts: Record<Site, string> = {
  casing: 'Case the Lantern Relay route', panel: 'Open the cue board',
  pickup: 'Pick up the lantern case', exchange: 'Exchange the marked play cash',
}
const relaySymbols: readonly PlanSymbol[] = ['leaf', 'wave', 'star', 'sun']
const reward = 195
const markedPlayCash = 195
const tagPrice = 90
const escapeSeconds = 465
const trackSeconds = 36
const close = (a: Point, b: Point, radius: number) => (a.x-b.x)**2 + (a.z-b.z)**2 <= radius*radius
const response = (kind: ResultKind, line: string, cash = 0): PlanningResult => ({kind,line,cash})
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {}
const bounded = (value: unknown, limit: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0,Math.min(value,limit)) : 0
const vehicleId = (value: unknown): string => typeof value === 'string' ? value.slice(0,80) : ''
const stageOf = (value: unknown): Stage =>
  value === 'panel' || value === 'pickup' || value === 'exchange' || value === 'finished' ? value : 'casing'

type Claim = {
  id: string; model: string; age: 'vintage' | 'modern'; tracked: boolean; moves: PlanSymbol[]; cursor: number; seconds: number
}
type Tracker = {id: string; seconds: number}
type PlanningSave = {
  version: 1; stage: Stage; wrong: number; alarm: boolean; assist: boolean; seconds: number; tag: boolean; tracker: Tracker | null
}

function claimYear(car: PlanningVehicle) {
  if (typeof car.year === 'number' && Number.isFinite(car.year)) return car.year
  if (car.kind === 'Wagon') return 1993
  if (car.kind === 'Courier') return 2004
  return 2016 + ((car.color >>> 7) % 9)
}

function matchingCard(car: PlanningVehicle, length: number): PlanSymbol[] {
  let seed = car.color >>> 0
  for (const ch of `${car.id}:${car.kind}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0
  return Array.from({length}, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return planSymbols[seed >>> 30]
  })
}

export class RegionalPlanning {
  private stage: Stage = 'casing'
  private wrong = 0
  private alarm = false
  private assist = false
  private seconds = 0
  private tag = false
  private board: {cursor: number; assistantSeconds: number} | null = null
  private claim: Claim | null = null
  private tracker: Tracker | null = null

  constructor(readonly sites: PlanningSites = planningSites) {}

  get claimView() {
    const c = this.claim
    if (!c) return null
    return {vehicleId:c.id, model:c.model, age:c.age, symbols:[...c.moves], index:c.cursor, seconds:Math.ceil(c.seconds)}
  }

  view(actor: PlanningActor) {
    const site = this.stage === 'finished' ? null : this.sites[this.stage]
    return {
      title:'The Lantern Relay', stage:this.stage, started:this.stage !== 'casing', complete:this.stage === 'finished',
      site, prompt:site && actor.onFoot && close(actor,site,3.4) ? prompts[this.stage as Site] : '',
      objective:this.stage === 'finished' ? 'Relay closed. The crew can take a break.' : objectives[this.stage],
      board:this.board && {symbols:relaySymbols, index:this.board.cursor, assistantSeconds:this.board.assistantSeconds},
      marked:this.stage === 'exchange' ? markedPlayCash : 0, seconds:Math.ceil(this.seconds), alarm:this.alarm,
      assist:this.assist, hasEchoTag:this.tag, trackerSeconds:Math.ceil(this.tracker?.seconds ?? 0),
    }
  }

  inviteAssist() {
    if (this.stage === 'exchange' || this.stage === 'finished') return response('blocked','The relay seats have already finished their handoff.')
    this.assist = !this.assist
    if (this.board && !this.assist) this.board.assistantSeconds = 0
    return response('step',this.assist ? 'Second seat ready. Your partner will acknowledge each cue.' : 'Second seat released. Use the crew switch for the next handoff.')
  }

  buyEchoTag(cash: number) {
    if (this.tag) return response('blocked','The crew already has an Echo Tag.')
    if (!Number.isFinite(cash) || cash < tagPrice) return response('blocked',`An Echo Tag costs $${tagPrice} at the crew desk.`)
    this.tag = true
    return response('shop','Echo Tag added. It unlocks the modern matching card.',-tagPrice)
  }

  handle(intent: PlanningIntent, actor: PlanningActor, car?: PlanningVehicle) {
    return intent.type === 'advance' ? this.advance(actor) : this.press(intent.symbol,actor,car)
  }

  advance(actor: PlanningActor): PlanningResult | null {
    if (this.stage === 'finished' || !actor.onFoot || !close(actor,this.sites[this.stage],3.4)) return null
    if (this.stage === 'exchange') {
      if (actor.stars > 0) return response('blocked','Clear the pursuit before exchanging the marked play cash.')
      this.stage = 'finished'
      this.seconds = 0
      return response('finish','Motor Works verified the play cash. The relay is closed.',reward)
    }
    if (actor.stars > 0) return response('blocked','Give patrol a moment before checking in with the crew.')
    if (this.stage === 'casing') {
      this.stage = 'panel'
      return response('step','Route cased. The crew spotted a cue board at the garden and a booth camera at Museum Way. Check the Garden Cue Deck next.')
    }
    if (this.stage === 'panel') {
      if (actor.lead !== 'drew' && !this.assist) return response('blocked','Drew reads the cue board. Switch leads to continue.')
      this.claim = null
      this.board ??= {cursor:0, assistantSeconds:0}
      return response('board','Open the relay app and match the four cue symbols in order.')
    }
    if (actor.lead !== 'rowan' && !this.assist) return response('blocked','Rowan carries the case. Switch leads to finish the handoff.')
    this.stage = 'exchange'
    this.seconds = escapeSeconds
    return {...response('step','Case acquired. Take the marked play cash to Motor Works before the relay clock runs out.'),camera:this.alarm}
  }

  press(symbol: PlanSymbol, actor: PlanningActor, car?: PlanningVehicle): PlanningResult | null {
    if (!planSymbols.includes(symbol)) return null
    if (this.claim) return this.pressClaim(symbol,actor,car)
    const board = this.board
    if (this.stage !== 'panel' || !board || !actor.onFoot || !close(actor,this.sites.panel,3.4)) return null
    if ((actor.lead !== 'drew' && !this.assist) || actor.stars > 0) return response('blocked','Check in again with the crew before matching a cue.')
    if (board.assistantSeconds > 0) return response('blocked','Your partner is confirming the last cue.')
    if (symbol !== relaySymbols[board.cursor]) {
      board.cursor = 0
      this.wrong = Math.min(2,this.wrong+1)
      this.alarm ||= this.wrong >= 2
      return response('board',this.alarm ? 'The relay alarm lit up. Museum Way’s booth camera is watching the next handoff.' : 'That cue did not match. The board reset to the first symbol.')
    }
    board.cursor++
    if (board.cursor < relaySymbols.length) {
      if (this.assist) board.assistantSeconds = .65
      return response('board','Cue matched.')
    }
    this.board = null
    this.stage = 'pickup'
    return response('step','Cue board complete. Meet the crew at the Museum Way Relay Gate.')
  }

  beginClaim(car: PlanningVehicle, hasEchoTag = this.tag, actor?: PlanningActor): PlanningResult | null {
    const id = vehicleId(car.id)
    if (!id || !this.claimable(car) || (actor && (!actor.onFoot || !close(actor,car,3.5)))) return null
    const age = claimYear(car) < 2010 ? 'vintage' : 'modern'
    if (age === 'modern' && !hasEchoTag) return response('blocked','Modern matching cards need the crew’s Echo Tag.')
    this.board = null
    this.claim = {id,model:car.kind,age,tracked:age === 'modern' && car.kind === 'GT',
      moves:matchingCard(car,age === 'vintage' ? 3 : 4),cursor:0,seconds:28}
    return response('board',`${age === 'modern' ? 'Echo Tag ready' : 'Vintage card ready'}. Match the symbols in order.`)
  }

  cancelClaim() { this.claim = null }

  wantsTracker(id: string) { return this.tracker !== null && this.tracker.id === vehicleId(id) }

  clearTracker(id: string) { if (this.wantsTracker(id)) this.tracker = null }

  update(dt: number): PlanningResult | null {
    const elapsed = bounded(dt,escapeSeconds)
    if (this.board) this.board.assistantSeconds = Math.max(0,this.board.assistantSeconds-elapsed)
    if (this.claim && (this.claim.seconds -= elapsed) <= 0) this.claim = null
    if (this.tracker && (this.tracker.seconds -= elapsed) <= 0) this.tracker = null
    if (this.stage !== 'exchange') return null
    this.seconds = Math.max(0,this.seconds-elapsed)
    if (this.seconds > 0) return null
    this.stage = 'panel'
    this.alarm = false
    this.wrong = 0
    return response('step','The relay clock ran out. Reset the cue board at the garden to try again.')
  }

  save(): PlanningSave {
    return {version:1,stage:this.stage,wrong:this.wrong,alarm:this.alarm,assist:this.assist,
      seconds:this.seconds,tag:this.tag,tracker:this.tracker && {...this.tracker}}
  }

  load(value: unknown) {
    const raw = object(value), p = raw.version === 1 ? raw : {}
    this.stage = stageOf(p.stage)
    this.wrong = Math.floor(bounded(p.wrong,2))
    this.alarm = p.alarm === true && this.wrong === 2
    this.assist = p.assist === true
    this.seconds = this.stage === 'exchange' ? bounded(p.seconds,escapeSeconds) : 0
    if (this.stage === 'exchange' && this.seconds <= 0) this.stage = 'panel'
    this.tag = p.tag === true
    this.board = null
    this.claim = null
    const savedTracker = object(p.tracker), id = vehicleId(savedTracker.id), seconds = bounded(savedTracker.seconds,trackSeconds)
    this.tracker = id && seconds ? {id,seconds} : null
  }

  private claimable(car: PlanningVehicle) {
    return car.active && !car.police && car.kind !== 'Bike' && Number.isFinite(car.speed) && Math.abs(car.speed) < 1.2
  }

  private pressClaim(symbol: PlanSymbol, actor: PlanningActor, car?: PlanningVehicle): PlanningResult | null {
    const claim = this.claim
    if (!claim) return null
    if (!car || !actor.onFoot || vehicleId(car.id) !== claim.id || !this.claimable(car) || !close(actor,car,3.5)) {
      this.cancelClaim()
      return response('blocked','The matching card closed. Stay by the same stopped vehicle.')
    }
    if (symbol !== claim.moves[claim.cursor]) {
      claim.cursor = 0
      return response('board','That symbol did not match. Try the card from the beginning.')
    }
    claim.cursor++
    if (claim.cursor < claim.moves.length) return response('board','Symbol matched.')
    this.cancelClaim()
    if (claim.tracked) this.tracker = {id:claim.id,seconds:trackSeconds}
    return {...response('vehicle',claim.tracked ? 'Card matched. The owner’s tracker is checking in.' : 'Card matched. The vehicle is ready.'),
      vehicleId:claim.id,tracker:claim.tracked,ownerReport:true}
  }
}
