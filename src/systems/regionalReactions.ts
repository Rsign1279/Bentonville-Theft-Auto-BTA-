export type ReactionIncident = 'minor' | 'disturbance' | 'vehicle' | 'restricted' | 'visible-gear'
export type TalkAction = 'greet' | 'calm' | 'challenge'
export type EvidenceKind = 'outfit' | 'vehicle' | 'gear' | 'crew' | 'camera'
export type ObserverKind = 'person' | 'owner' | 'camera'
export type ObserverMood = 'noticing' | 'backing-away' | 'reporting' | 'reported' | 'friendly' | 'calm'
type Point = {x: number; z: number}
type Identity = {outfit: string; vehicle?: string; gear?: string; crew?: string}
type SightBlocker = (aX: number, aZ: number, bX: number, bZ: number) => boolean

export interface ReactionActor extends Point, Identity {
  onFoot: boolean
}

export interface ReactionObserver extends Point {
  id: string
  name: string
  kind: ObserverKind
  yaw?: number
  active?: boolean
}

export interface EvidenceBadge {
  kind: EvidenceKind
  label: string
  active: boolean
  seconds: number
}

const evidenceLabels: Record<EvidenceKind, string> = {
  outfit: 'Outfit', vehicle: 'Vehicle', gear: 'Gear', crew: 'Crew', camera: 'Camera',
}
const evidenceKinds = Object.keys(evidenceLabels) as EvidenceKind[]
const incidentRules: Record<ReactionIncident, {range: number; delay: number; grace: number; pressure: number}> = {
  minor: {range: 13, delay: 4, grace: 2, pressure: 1},
  disturbance: {range: 14, delay: 5, grace: 1, pressure: 1},
  vehicle: {range: 29, delay: 4.5, grace: 0, pressure: 1},
  restricted: {range: 32, delay: 3.2, grace: 0, pressure: 2},
  'visible-gear': {range: 15, delay: 5, grace: 1, pressure: 1},
}
type PendingReport = {
  kind: ReactionIncident
  witness: string
  source: ObserverKind
  notice: number
  due: number
  subject: Identity
  footage: boolean
  point: Point
}
type Evidence = {kind: EvidenceKind; token: string; expires: number}
type Cue = {mood: ObserverMood; until: number; point: Point}
type TalkResult = {line: string; credit: boolean}
type ReportOutcome = {patrolStars: number | null; toasts: readonly string[]}

const MAX_TIME = 1e9
const REPORT_LIMIT = 6
const PROOF_LIMIT = 24
const STRIKE_TIME = 18
const PROOF_TIME = 50
const noReports: ReportOutcome = Object.freeze({patrolStars:null,toasts:Object.freeze([])})
const roomForGrace = (kind: ReactionIncident) => kind === 'minor' || kind === 'disturbance' || kind === 'visible-gear'
const finite = (n: unknown, fallback = 0, low = 0, high = MAX_TIME) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : fallback
const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const text = (value: unknown, cap = 64) => typeof value === 'string' ? value.slice(0, cap) : ''
const point = (value: unknown): Point => {
  const p = asRecord(value)
  return {x: finite(p.x, 0, -1e4, 1e4), z: finite(p.z, 0, -1e4, 1e4)}
}
const hasPosition = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.z)
const identity = (value: unknown): Identity => {
  const p = asRecord(value)
  return {outfit: text(p.outfit), vehicle: text(p.vehicle), gear: text(p.gear), crew: text(p.crew)}
}
const cameraToken = (p: Identity) => p.outfit ? JSON.stringify([p.outfit,p.vehicle ?? '']) : ''
const kindOfObserver = (value: unknown): ObserverKind => value === 'owner' || value === 'camera' ? value : 'person'

export type RoadIncidentContext = {contract: boolean; interior: boolean; race: boolean; bus: boolean; reactions: boolean}
/** Minor road incidents use witness reports (grace, evidence, HUD badges) in the
 * open world. Mission contracts, races, interiors and bus rides keep the legacy
 * wanted counter so contract timing and legacy saves behave as before. */
export function roadIncidentRoute(ctx: RoadIncidentContext): 'regional' | 'legacy' {
  return ctx.reactions && !ctx.contract && !ctx.interior && !ctx.race && !ctx.bus ? 'regional' : 'legacy'
}

function sees(observer: ReactionObserver, target: Point, radius: number, occluded?: SightBlocker) {
  if (observer.active === false || !observer.id || !hasPosition(observer)) return false
  const dx = target.x - observer.x, dz = target.z - observer.z, distance = dx*dx + dz*dz
  if (distance > radius*radius) return false
  if (distance > 4 && Number.isFinite(observer.yaw) && observer.kind !== 'owner') {
    const yaw = observer.yaw!
    const threshold = observer.kind === 'camera' ? .66 : .18
    if (dx*Math.sin(yaw) + dz*Math.cos(yaw) < Math.sqrt(distance)*threshold) return false
  }
  return !occluded?.(observer.x,observer.z,target.x,target.z)
}

/** Optional reaction layer for BTA's regional activities. The contract pursuit
 * keeps ownership of its original wanted counter and timing. */
export class RegionalReactions {
  private active = false
  private now = 0
  private lastStrike = -STRIKE_TIME
  private strikes = 0
  private pending: PendingReport[] = []
  private evidence: Evidence[] = []
  private cues = new Map<string, Cue>()
  private conversations = new Map<string, number>()

  get enabled() { return this.active }

  setEnabled(value: boolean) {
    if (value === this.active) return
    this.active = value
    this.pending.length = this.evidence.length = 0
    this.cues.clear()
    this.strikes = 0
  }

  incident(kind: ReactionIncident, actor: ReactionActor, observers: readonly ReactionObserver[], occluded?: SightBlocker) {
    if (!this.active || !Object.hasOwn(incidentRules, kind) || !hasPosition(actor)) return {notice: '', queued: false}
    const rule = incidentRules[kind]
    const witnesses = observers.slice(0,64)
      .filter(w => sees(w,actor,w.kind === 'camera' ? rule.range + 8 : rule.range,occluded))
      .sort((a,b) => (a.x-actor.x)**2 + (a.z-actor.z)**2 - (b.x-actor.x)**2 - (b.z-actor.z)**2)
    if (!witnesses.length) return {notice: '', queued: false}
    const subject = identity(actor), here = point(actor)
    const lead = witnesses.find(w => w.kind === 'owner' && kind === 'vehicle') ??
      witnesses.find(w => w.kind !== 'camera') ?? witnesses[0]
    const footage = witnesses.some(w => w.kind === 'camera')
    const witness = text(lead.id), source = kindOfObserver(lead.kind)
    for (const w of witnesses.slice(0,4)) {
      if (w.kind !== 'camera') this.cue(text(w.id), 'noticing', here, 1.15)
    }
    if (roomForGrace(kind)) {
      if (this.now - this.lastStrike >= STRIKE_TIME) this.strikes = 0
      this.lastStrike = this.now
      this.strikes++
      if (this.strikes <= rule.grace) return {notice: 'A neighbor noticed. Give everyone a little room.', queued: false}
    }
    if (this.pending.length >= REPORT_LIMIT || this.pending.some(p => p.witness === witness)) return {notice: '', queued: false}
    this.pending.push({
      kind,witness,source,notice:this.now,due:this.now+(source === 'camera' ? 2.4 : rule.delay),
      subject,footage,point:here,
    })
    return {notice: footage ? 'A site camera flagged the scene.' : kind === 'vehicle' && source === 'owner' ?
      'The vehicle owner is checking in with patrol.' : 'A neighbor is checking in with patrol.', queued: true}
  }

  talk(action: TalkAction, actor: ReactionActor, observer: ReactionObserver, occluded?: SightBlocker): TalkResult | null {
    if (!actor.onFoot || !hasPosition(actor) || observer.kind !== 'person' ||
        !sees({...observer,yaw:undefined},actor,3.2,occluded)) return null
    const id = text(observer.id)
    if ((this.conversations.get(id) ?? 0) > this.now) return {line:'Give your neighbor a moment.', credit:false}
    this.conversations.set(id,this.now+5)
    if (action === 'greet') {
      if (!this.pending.some(p => p.witness === id)) this.cue(id,'friendly',point(actor),3)
      return {line:'Hi there. Enjoy your time around the Square!', credit:true}
    }
    if (action === 'calm') {
      const ready = this.pending.find(p => p.witness === id && this.now < p.due-.8)
      // Cameras and an owner's vehicle notice are independent of a conversation.
      if (ready && !ready.footage && roomForGrace(ready.kind)) {
        this.pending = this.pending.filter(p => p !== ready)
        this.cue(id,'calm',point(actor),3)
        return {line:'Thanks for talking it through. We can give each other some space.', credit:true}
      }
      return {line:'I appreciate you checking in. Let’s keep the sidewalk clear.', credit:false}
    }
    if (action === 'challenge') {
      if (!this.incident('disturbance',actor,[observer],occluded).queued) this.cue(id,'backing-away',point(actor),1.3)
      return {line:'I’d rather keep some space. Let’s move along.', credit:false}
    }
    return null
  }

  update(dt: number, stars: number): ReportOutcome {
    if (!Number.isFinite(dt) || dt <= 0) return noReports
    this.now += Math.min(dt,1)
    let outcome: {patrolStars: number; toasts: string[]} | undefined
    this.pending = this.pending.length ? this.pending.filter(report => {
      if (report.due > this.now + 1e-7) return true
      const rule = incidentRules[report.kind]
      outcome ??= {patrolStars:Math.floor(finite(stars,0,0,6)),toasts:[]}
      outcome.patrolStars = Math.min(6,outcome.patrolStars+rule.pressure)
      this.remember(report)
      this.cue(report.witness,'reported',report.point,4)
      outcome.toasts.push(report.source === 'camera' ? 'Patrol received a site notice.' : 'Patrol received a neighbor’s report.')
      return false
    }) : this.pending
    if (this.evidence.some(p => p.expires <= this.now)) this.evidence = this.evidence.filter(p => p.expires > this.now)
    for (const [id,cue] of this.cues) if (cue.until <= this.now) this.cues.delete(id)
    for (const [id,until] of this.conversations) if (until <= this.now) this.conversations.delete(id)
    return outcome ?? noReports
  }

  view(actor: ReactionActor): {badges: EvidenceBadge[]; pending: number} {
    const badges: EvidenceBadge[] = []
    const subject = identity(actor)
    for (const kind of evidenceKinds) {
      const token = kind === 'camera' ? cameraToken(subject) : subject[kind]
      let expires = this.now, active = false
      for (const proof of this.evidence) {
        if (proof.kind !== kind || proof.expires <= this.now) continue
        expires = Math.max(expires,proof.expires)
        active ||= proof.token === token
      }
      if (expires > this.now) badges.push({kind,label:evidenceLabels[kind],active,seconds:Math.ceil(expires-this.now)})
    }
    return {badges,pending:this.pending.length}
  }

  reaction(id: string): {mood: ObserverMood; lookAt: Point; retreat: number} | null {
    const report = this.pending.find(p => p.witness === id)
    if (report) {
      const elapsed = this.now - report.notice
      const mood = elapsed < .65 ? 'noticing' : elapsed < 1.65 ? 'backing-away' : 'reporting'
      return {mood,lookAt:report.point,retreat:mood === 'backing-away' ? Math.min(.55,(elapsed-.65)*.65) : 0}
    }
    const cue = this.cues.get(id)
    if (!cue || cue.until <= this.now) return null
    return {mood:cue.mood,lookAt:cue.point,retreat:cue.mood === 'backing-away' ? .25 : 0}
  }

  save() {
    return {
      version:1, enabled:this.active, now:this.now,lastStrike:this.lastStrike,strikes:this.strikes,
      pending:this.pending.map(p => ({...p,subject:{...p.subject},point:{...p.point}})),
      evidence:this.evidence.map(p => ({...p})),
    }
  }

  load(value: unknown) {
    const raw = asRecord(value), data = raw.version === 1 ? raw : {}
    this.active = data.enabled === true
    this.now = finite(data.now)
    this.lastStrike = finite(data.lastStrike,-STRIKE_TIME,-STRIKE_TIME,this.now)
    this.strikes = Math.floor(finite(data.strikes,0,0,32))
    this.cues.clear()
    this.conversations.clear()
    this.pending = []
    this.evidence = []
    if (!this.active) return
    for (const raw of (Array.isArray(data.pending) ? data.pending : []).slice(0,REPORT_LIMIT)) {
      const report = asRecord(raw), kind = report.kind as ReactionIncident, witness = text(report.witness)
      if (typeof kind !== 'string' || !Object.hasOwn(incidentRules,kind) || !witness || this.pending.some(p => p.witness === witness)) continue
      const due = finite(report.due,this.now,this.now,this.now+6)
      this.pending.push({kind,witness,source:kindOfObserver(report.source),notice:finite(report.notice,this.now,0,this.now),
        due,subject:identity(report.subject),footage:report.footage === true,point:point(report.point)})
    }
    for (const raw of (Array.isArray(data.evidence) ? data.evidence : []).slice(0,PROOF_LIMIT)) {
      const proof = asRecord(raw), kind = proof.kind as EvidenceKind, token = text(proof.token,800)
      const expires = finite(proof.expires,0,0,this.now+PROOF_TIME)
      if (evidenceKinds.includes(kind) && token && expires > this.now) this.evidence.push({kind,token,expires})
    }
  }

  private cue(id: string, mood: ObserverMood, location: Point, seconds: number) {
    this.cues.set(id,{mood,until:this.now+seconds,point:location})
  }

  private remember(report: PendingReport) {
    for (const kind of evidenceKinds) {
      const token = kind === 'camera' ? (report.footage ? cameraToken(report.subject) : '') : report.subject[kind]
      if (!token) continue
      const expires = this.now + PROOF_TIME
      const previous = this.evidence.find(p => p.kind === kind && p.token === token)
      if (previous) previous.expires = expires
      else this.evidence.push({kind,token,expires})
    }
    if (this.evidence.length > PROOF_LIMIT) this.evidence.splice(0,this.evidence.length-PROOF_LIMIT)
  }
}
