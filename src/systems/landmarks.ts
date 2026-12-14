import {campusAt, campusList, campuses, type Campus, type CampusId, type OutdoorId, type StationId} from '../world/campuses'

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
 *
 * Thaden Field is a landmark with activities but NOT a safe zone; its parked
 * aircraft are static props and cannot be boarded or claimed.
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
  update(dt: number, x: number, z: number, interior: string, streamedZone?:Campus|null) {
    const room = interior ? campusForVenue(interior) : null
    const zone = streamedZone!==undefined?streamedZone:interior ? (room?.safe === false ? null : room) : campusAt(x, z)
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

const chapters = ['a mystery set on the Razorback Greenway', 'a field guide to Ozark birds', 'a graphic novel about a dragon librarian', 'the history of the Bentonville square', 'a space adventure', 'a book of trail recipes']
const stories = ['The Very Hungry Caterpillar', 'a pop-up book about bridges', 'a sing-along about Ozark frogs', 'a story about a brave little airplane']
const gadgets = ['a marble run', 'a cardboard catapult for paper balls', 'a spinning top', 'a wind-powered car', 'a light-up greeting card', 'a rubber-band paddle boat']
const planes = ['A Cessna 172 rolls out on runway 18 and taxis to the fuel pumps.', 'A vintage biplane takes off toward the Ozark hills.', 'Student pilots practice touch-and-go landings on runway 18.', 'A small jet lines up on runway 36 and climbs away north.', 'A Piper Cub flies a slow, low pass over the field.']
/** Water table targets (gates open = true). */
const goals = [[true, false, true, false], [false, true, true, false], [true, true, false, true], [false, false, true, true], [true, false, false, true]]
const gateText = (g: boolean[]) => g.map(o => o ? 'O' : '-').join('')

export interface LandmarkSave {
  hoopsBest: number; shots: number; made: number; laps: number; study: number; swims: number; events: number
  reads: number; stories: number; puzzles: number; moves: number; climbs: number; gadgets: number; loops: number
  swings: number; hits: number; battingBest: number; flights: number; landings: number; planes: number
}
const saveKeys = ['hoopsBest', 'shots', 'made', 'laps', 'study', 'swims', 'events', 'reads', 'stories', 'puzzles', 'moves', 'climbs', 'gadgets', 'loops', 'swings', 'hits', 'battingBest', 'flights', 'landings', 'planes'] as const
export interface LandmarkResult {text: string; cash: number; health: number}

/** Positive campus activities. Small cooldowns keep the cash rewards modest. */
export class LandmarkActivities {
  hoopsBest = 0; shots = 0; made = 0; laps = 0; study = 0; swims = 0; events = 0
  reads = 0; stories = 0; puzzles = 0; moves = 0; climbs = 0; gadgets = 0; loops = 0
  swings = 0; hits = 0; battingBest = 0; flights = 0; landings = 0; planes = 0
  private set: {shots: number; made: number} = {shots: 0, made: 0}
  private batting: {swings: number; hits: number} = {swings: 0, hits: 0}
  /** Water table gates (open = true) and the current goal. */
  gates = [false, false, false, false]
  goal = goals[0]
  private cooldown: Record<string, number> = {}
  private clock = 0
  update(dt: number) { this.clock += dt }
  /** Shot meter between 0 and 1; a release inside the green window scores. */
  meter() { return (Math.sin(this.clock * 2.4) + 1) / 2 }
  /** Water table cursor: the gate a press toggles. */
  cursor() { return Math.floor(this.clock * 1.4) % 4 }
  private inWindow() { const m = this.meter(); return m >= free[0] && m <= free[1] }
  /** Live HUD cue for timing stations, keyed by their prompt. */
  cue(prompt: string) {
    const bar = () => { const n = Math.round(this.meter() * 10); return `[${'#'.repeat(n)}${'-'.repeat(10 - n)}]` }
    if (prompt === 'Take free throws') return `${bar()}${this.inWindow() ? ' release!' : ''}`
    if (prompt === 'Swing in the batting cage') return `${bar()}${this.inWindow() ? ' swing!' : ''}`
    if (prompt === 'Try the flight-sim kiosk') return `Flare ${bar()}${this.inWindow() ? ' now!' : ''}`
    if (prompt === 'Solve the water table puzzle') {
      const c = this.cursor()
      return `Gates ${this.gates.map((o, i) => i === c ? `(${o ? 'O' : '-'})` : o ? 'O' : '-').join('')} · Goal ${gateText(this.goal)}`
    }
    return ''
  }
  private paid(kind: string, wait: number) {
    if ((this.cooldown[kind] ?? -Infinity) > this.clock) return false
    this.cooldown[kind] = this.clock + wait
    return true
  }
  act(station: StationId | OutdoorId, where: string): LandmarkResult {
    const extra = this.wave2(station, where)
    if (extra) return extra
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
  /** Library, Amazeum, park and airfield activities. */
  private wave2(station: StationId | OutdoorId, where: string): LandmarkResult | null {
    if (station === 'read') {
      const line = chapters[this.reads % chapters.length]
      this.reads++
      const cash = this.paid('read', 60) ? 6 : 0
      return {text: `${where} · You read a chapter of ${line}${cash ? ` · +$${cash} summer reading prize` : ''}.`, cash, health: 0}
    }
    if (station === 'kids') {
      const line = stories[this.stories % stories.length]
      this.stories++
      return {text: `${where} · Story time: ${line}. The kids cheer for the last page.`, cash: 0, health: 0}
    }
    if (station === 'puzzle') {
      const c = this.cursor()
      this.gates[c] = !this.gates[c]; this.moves++
      if (this.gates.every((o, i) => o === this.goal[i])) {
        this.puzzles++
        const cash = this.paid('puzzle', 90) ? 8 : 0
        this.goal = goals[this.puzzles % goals.length]; this.gates = [false, false, false, false]
        return {text: `${where} · The water reached the mill wheel! Puzzle ${this.puzzles} solved${cash ? ` · +$${cash} explorer badge` : ''}.`, cash, health: 0}
      }
      return {text: `Water table · Gate ${c + 1} ${this.gates[c] ? 'opened' : 'closed'} · ${gateText(this.gates)} → goal ${gateText(this.goal)}`, cash: 0, health: 0}
    }
    if (station === 'climb') {
      this.climbs++
      return {text: `${where} · You climbed to the top of the canopy net (+8 health).`, cash: 0, health: 8}
    }
    if (station === 'tinker') {
      const line = gadgets[this.gadgets % gadgets.length]
      this.gadgets++
      return {text: `${where} · Tinkering lab · You built ${line}.`, cash: 0, health: 0}
    }
    if (station === 'loop') {
      this.loops++
      const cash = this.paid('loop', 45) ? 3 : 0
      return {text: `${where} · Walking loop lap ${this.loops}${cash ? ` · +$${cash} park step challenge` : ''}`, cash, health: 5}
    }
    if (station === 'batting') {
      const hit = this.inWindow()
      this.swings++; this.batting.swings++
      if (hit) { this.hits++; this.batting.hits++ }
      if (this.batting.swings < 5) return {text: `${hit ? 'Line drive!' : 'Swing and a miss.'} Pitch ${this.batting.swings}/5 · ${this.batting.hits} hits`, cash: 0, health: 0}
      const {hits} = this.batting
      this.batting = {swings: 0, hits: 0}
      const best = hits > this.battingBest
      this.battingBest = Math.max(this.battingBest, hits)
      const cash = hits >= 3 && this.paid('batting', 60) ? 5 : 0
      return {text: `${where} · ${hits}/5 hits in the batting cage${best ? ' · new personal best' : ''}${cash ? ` · +$${cash} slugger prize` : ''}`, cash, health: 0}
    }
    if (station === 'flightsim') {
      const smooth = this.inWindow()
      this.flights++
      if (smooth) this.landings++
      const cash = smooth && this.paid('flightsim', 60) ? 4 : 0
      return {text: `${where} · Flight sim · ${smooth ? 'Smooth landing on runway 18!' : 'Bumpy landing. Try flaring a little later.'}${cash ? ` · +$${cash} pilot pin` : ''}`, cash, health: 0}
    }
    if (station === 'planes') {
      const line = planes[this.planes % planes.length]
      this.planes++
      return {text: `Hangar Cafe · ${line}`, cash: 0, health: 0}
    }
    return null
  }
  save(): LandmarkSave {
    return Object.fromEntries(saveKeys.map(k => [k, this[k]])) as unknown as LandmarkSave
  }
  load(data: unknown) {
    const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    const n = (k: string, hi = 1e6) => typeof d[k] === 'number' && Number.isFinite(d[k]) ? Math.max(0, Math.min(hi, Math.trunc(d[k] as number))) : 0
    this.hoopsBest = n('hoopsBest', 5); this.shots = n('shots'); this.made = Math.min(n('made'), this.shots)
    this.laps = n('laps'); this.study = n('study'); this.swims = n('swims'); this.events = n('events')
    this.reads = n('reads'); this.stories = n('stories'); this.puzzles = n('puzzles'); this.moves = n('moves'); this.climbs = n('climbs')
    this.gadgets = n('gadgets'); this.loops = n('loops'); this.swings = n('swings'); this.hits = Math.min(n('hits'), this.swings)
    this.battingBest = n('battingBest', 5); this.flights = n('flights'); this.landings = Math.min(n('landings'), this.flights); this.planes = n('planes')
    this.set = {shots: 0, made: 0}; this.batting = {swings: 0, hits: 0}; this.cooldown = {}
    this.goal = goals[this.puzzles % goals.length]; this.gates = [false, false, false, false]
  }
}

/** Outdoor activity spots (track laps, the community events board). */
export function outdoorStation(x: number, z: number): {campus: CampusId; id: OutdoorId; prompt: string} | null {
  for (const c of campusList) {
    for (const s of c.spots ?? []) if (Math.hypot(s.x - x, s.z - z) < 3) return {campus: c.id, id: s.id, prompt: s.prompt}
    if (c.laps && Math.hypot(c.laps.x - x, c.laps.z - z) < 3) return {campus: c.id, id: 'laps', prompt: `Run a lap at ${c.stadium?.name === 'TIGER STADIUM' ? 'Tiger Stadium' : 'Wolverine Stadium'}`}
    if (c.board && Math.hypot(c.board.x - x, c.board.z - z) < 2.6) return {campus: c.id, id: 'board', prompt: 'Check the community events board'}
  }
  return null
}
export {campuses}
