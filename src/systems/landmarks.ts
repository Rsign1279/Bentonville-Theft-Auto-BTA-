import {campusAt, campusList, campuses, type Campus, type CampusId, type StationId} from '../world/campuses'

/**
 * Campus safe zones.
 *
 * Rules while the player is inside a campus polygon (or inside a campus room):
 * - wanted level cannot rise: road incidents, witness reports and patrol
 *   pressure are ignored;
 * - police stand down: existing stars freeze on entry (no arrest progress) and
 *   are cleared after STAND_DOWN seconds inside the zone;
 * - no contracts (heists), Lantern Relay steps, relay story beats or vehicle
 *   claims can start;
 * - combat practice gear (foam blaster, flash beacon, stun pulse) is disabled
 *   and stowed, and tackles / provoking are disabled. Greeting and calming
 *   neighbours still work;
 * - the HUD locator reads "Safe zone · <campus>".
 */
export const STAND_DOWN = 3
export type SafeAction = 'raiseWanted' | 'witness' | 'combatGear' | 'tackle' | 'provoke' | 'contract' | 'relay' | 'claim' | 'greet' | 'calm'
const allowedInZone = new Set<SafeAction>(['greet', 'calm'])
export function safeZoneAllows(action: SafeAction, inZone: boolean) {
  return !inZone || allowedInZone.has(action)
}
export function campusForVenue(room: string): Campus | null {
  return campusList.find(c => c.venue === room) ?? null
}

export class SafeZones {
  current: Campus | null = null
  dwell = 0
  /** Updates the zone from the player position or campus room; returns entry/stand-down events. */
  update(dt: number, x: number, z: number, interior: string) {
    const zone = interior ? campusForVenue(interior) : campusAt(x, z)
    const entered = !!zone && zone !== this.current
    this.dwell = zone ? (entered ? 0 : this.dwell + dt) : 0
    const standDown = !!zone && this.dwell >= STAND_DOWN && this.dwell - dt < STAND_DOWN
    this.current = zone
    return {zone, entered, standDown}
  }
  get active() { return !!this.current }
  allows(action: SafeAction) { return safeZoneAllows(action, this.active) }
  get label() { return this.current ? `Safe zone · ${this.current.name}` : '' }
  reset() { this.current = null; this.dwell = 0 }
}

const events = [
  'Saturday · Youth basketball league sign-ups at the front desk',
  'Tuesday · Family swim night, lifeguards on duty',
  'Thursday · Free homework help in the study room',
  'Friday · Senior walking club meets at the track',
  'Sunday · Community cleanup on the Razorback Greenway',
  'Monday · Learn-to-swim lessons for all ages',
]
const free = [.36, .74]

export interface LandmarkSave {hoopsBest: number; shots: number; made: number; laps: number; study: number; swims: number; events: number}
export interface LandmarkResult {text: string; cash: number; health: number}

/** Positive campus activities. Small cooldowns keep the cash rewards modest. */
export class LandmarkActivities {
  hoopsBest = 0; shots = 0; made = 0; laps = 0; study = 0; swims = 0; events = 0
  private set: {shots: number; made: number} = {shots: 0, made: 0}
  private cooldown: Record<string, number> = {}
  private clock = 0
  update(dt: number) { this.clock += dt }
  /** Shot meter between 0 and 1; a release inside the green window scores. */
  meter() { return (Math.sin(this.clock * 2.4) + 1) / 2 }
  private paid(kind: string, wait: number) {
    if ((this.cooldown[kind] ?? -Infinity) > this.clock) return false
    this.cooldown[kind] = this.clock + wait
    return true
  }
  act(station: StationId | 'laps', where: string): LandmarkResult {
    if (station === 'hoops') {
      const m = this.meter(), scored = m >= free[0] && m <= free[1]
      this.shots++; this.set.shots++
      if (scored) { this.made++; this.set.made++ }
      if (this.set.shots < 5) return {text: `${scored ? 'Swish!' : 'Off the rim.'} Free throw ${this.set.shots}/5 · ${this.set.made} made`, cash: 0, health: 0}
      const {made} = this.set
      this.set = {shots: 0, made: 0}
      const best = made > this.hoopsBest
      this.hoopsBest = Math.max(this.hoopsBest, made)
      const cash = made >= 3 && this.paid('hoops', 60) ? 5 : 0
      return {text: `${where} · ${made}/5 free throws${best ? ' · new personal best' : ''}${cash ? ` · +$${cash} skills prize` : ''}`, cash, health: 0}
    }
    if (station === 'swim') {
      this.swims++
      return {text: `${where} · You swam four easy laps. Feeling refreshed (+10 health).`, cash: 0, health: 10}
    }
    if (station === 'laps') {
      this.laps++
      const cash = this.paid('laps', 45) ? 4 : 0
      return {text: `${where} · Lap ${this.laps} around the track${cash ? ` · +$${cash} fun-run pledge` : ''}`, cash, health: 5}
    }
    if (station === 'board') {
      const line = events[this.events % events.length]
      this.events++
      return {text: `Community events · ${line}`, cash: 0, health: 0}
    }
    this.study++
    const cash = this.paid('study', 60) ? 10 : 0
    return {text: `${where} · Study session ${this.study} complete. Notes reviewed${cash ? ` · +$${cash} study stipend` : ''}.`, cash, health: 0}
  }
  save(): LandmarkSave {
    return {hoopsBest: this.hoopsBest, shots: this.shots, made: this.made, laps: this.laps, study: this.study, swims: this.swims, events: this.events}
  }
  load(data: unknown) {
    const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    const n = (k: string, hi = 1e6) => typeof d[k] === 'number' && Number.isFinite(d[k]) ? Math.max(0, Math.min(hi, Math.trunc(d[k] as number))) : 0
    this.hoopsBest = n('hoopsBest', 5); this.shots = n('shots'); this.made = Math.min(n('made'), this.shots)
    this.laps = n('laps'); this.study = n('study'); this.swims = n('swims'); this.events = n('events')
    this.set = {shots: 0, made: 0}; this.cooldown = {}
  }
}

/** Outdoor activity spots (track laps, the community events board). */
export function outdoorStation(x: number, z: number): {campus: CampusId; id: 'laps' | 'board'; prompt: string} | null {
  for (const c of campusList) {
    if (c.laps && Math.hypot(c.laps.x - x, c.laps.z - z) < 3) return {campus: c.id, id: 'laps', prompt: `Run a lap at ${c.stadium?.name === 'TIGER STADIUM' ? 'Tiger Stadium' : 'Wolverine Stadium'}`}
    if (c.board && Math.hypot(c.board.x - x, c.board.z - z) < 2.6) return {campus: c.id, id: 'board', prompt: 'Check the community events board'}
  }
  return null
}
export {campuses}
