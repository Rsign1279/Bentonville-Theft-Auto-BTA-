import {offenseTuning} from './pursuitConfig';

type Point = {x: number; z: number}

export type PursuitSurface = 'road' | 'sidewalk' | 'yard' | 'park'

export interface PursuitSignal extends Point {
  id: string
  forwardX: number
  forwardZ: number
  halfWidth: number
  red: boolean
}

export interface PursuitObservation extends Point {
  yaw: number
  /** Measured signed speed in metres per second. */
  speed: number
  driving: boolean
  roadLimit?: number
  surface?: PursuitSurface
  signal?: PursuitSignal
  lead?: {gap: number; closing: number; police?: boolean}
  honk?: boolean
  honkAtPolice?: boolean
  restricted?: boolean
  spillover?: boolean
  resisting?: boolean
  safe?: boolean
}


export type PursuitOffenseKind = keyof typeof offenseTuning
export interface PursuitOffense {kind: PursuitOffenseKind; minor: boolean; heat: number}

const empty: readonly PursuitOffense[] = Object.freeze([])
const surfaces = ['sidewalk', 'yard', 'park'] as const
const hornWindow = 3
const maxSampleGap = .25

function crossesRed(previous: Point, current: Point, heading: number, signal: PursuitSignal) {
  const length = Math.hypot(signal.forwardX, signal.forwardZ)
  if (!(length > 0) || !signal.red || !(signal.halfWidth > 0)) return false
  const fx = signal.forwardX / length, fz = signal.forwardZ / length
  if (Math.sin(heading) * fx + Math.cos(heading) * fz < .48) return false
  const ax = previous.x - signal.x, az = previous.z - signal.z
  const bx = current.x - signal.x, bz = current.z - signal.z
  const before = ax * fx + az * fz, after = bx * fx + bz * fz
  if (before >= 0 || after < 0) return false
  const fraction = -before / (after - before)
  const x = ax + (bx - ax) * fraction, z = az + (bz - az) * fraction
  return Math.abs(x * fz - z * fx) <= signal.halfWidth
}

/** Turns measured motion and explicit contact events into rate-limited offense candidates. */
export class PursuitOffenses {
  private now = 0
  private previous?: Point
  private safe = false
  private lastHorn = -Infinity
  private hornHeld = false
  private next: Partial<Record<PursuitOffenseKind, number>> = {}
  private held: Partial<Record<PursuitOffenseKind, number>> = {}
  private roadRepeat = 0

  reset() {
    this.now = this.roadRepeat = 0
    this.safe = false
    this.next = {}
    this.clearMotion()
  }

  private clearMotion() {
    this.previous = undefined
    this.held = {}
    this.lastHorn = -Infinity
    this.hornHeld = false
  }

  /** Record a completed action or impact. A bad or incidental impact carries no heat. */
  report(kind: PursuitOffenseKind, strength?: number, safe = this.safe): PursuitOffense | null {
    const rule = offenseTuning[kind]
    if (!rule || safe || this.now < (this.next[kind] ?? 0)) return null
    if (rule.minimumImpact > 0 && (!Number.isFinite(strength) || strength! < rule.minimumImpact)) return null
    this.next[kind] = this.now + rule.cooldown
    return {kind, minor: rule.minor, heat: rule.heat}
  }

  /** An unseen speeding candidate must not mask the first later police sighting. */
  unreportedSpeeding() { delete this.next.speeding }

  /** Input must use game simulation time. The police/witness layers decide who saw each offense. */
  update(dt: number, sample: PursuitObservation): readonly PursuitOffense[] {
    if (!Number.isFinite(dt) || dt <= 0) return empty
    const elapsed = Math.min(maxSampleGap, dt)
    this.now += elapsed
    this.safe = !!sample.safe
    const {x, z, yaw, speed} = sample
    if (this.safe || ![x, z, yaw, speed].every(Number.isFinite)) {
      this.clearMotion()
      return empty
    }
    const magnitude = Math.abs(speed)
    let previous = this.previous
    if (previous && Math.hypot(x - previous.x, z - previous.z) > Math.max(2.5, magnitude * elapsed * 1.7 + .7)) {
      this.clearMotion()
      previous = undefined
    }
    // An on-foot position is never a valid origin for a stop-line crossing.
    this.previous = sample.driving ? {x, z} : undefined
    let result: PursuitOffense[] | undefined
    const emit = (kind: PursuitOffenseKind) => {
      const candidate = this.report(kind)
      if (!candidate) return false
      ;(result ??= []).push(candidate)
      return true
    }
    const hold = (kind: PursuitOffenseKind, condition: boolean) => {
      const dwell = offenseTuning[kind].dwell
      const duration = condition ? Math.min(dwell, (this.held[kind] ?? 0) + elapsed) : 0
      this.held[kind] = duration
      return condition && duration + 1e-8 >= dwell
    }

    const limit = sample.roadLimit ?? 0
    if (hold('speeding', sample.driving && Number.isFinite(limit) && limit > 0 &&
      magnitude >= limit + Math.max(3, limit * .2))) emit('speeding')
    if (previous && sample.driving && speed > 1.2 && sample.signal && crossesRed(previous, sample, yaw, sample.signal)) emit('red-light')

    const lead = sample.lead
    if (hold('tailgating', sample.driving && speed > 4.2 && lead?.police === true &&
      lead.gap >= 0 && lead.gap < Math.min(10, speed * .65) && Number.isFinite(lead.closing) && lead.closing > -1.5)) emit('tailgating')
    const honk = !!sample.honk
    if (honk && !this.hornHeld && sample.driving && (sample.honkAtPolice || lead?.police === true)) {
      if (this.now - this.lastHorn <= hornWindow) emit('horn-harassment')
      this.lastHorn = this.now
    }
    this.hornHeld = honk

    for (const surface of surfaces) {
      const kind = `${surface}-driving` as const
      if (hold(kind, sample.driving && magnitude > (surface === 'sidewalk' ? 3.2 : 2.9) && sample.surface === surface) &&
        this.now >= this.roadRepeat && emit(kind)) this.roadRepeat = this.now + offenseTuning[kind].cooldown
    }
    if (hold('restricted-entry', sample.restricted === true)) emit('restricted-entry')
    if (hold('spillover', sample.driving && magnitude > 8.5 && sample.spillover === true)) emit('spillover')
    if (hold('resisting', sample.resisting === true)) emit('resisting')
    return result ?? empty
  }
}
