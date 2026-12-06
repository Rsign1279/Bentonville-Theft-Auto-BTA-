// Close-range pedestrian encounters and the Trailhead Outfitters gear shop.
// Family-safe by design: every outcome is non-lethal. People get dizzy and sit
// down, put their hands up, step back, or jog away, and always recover.
import type {GearKind} from './arcadeGear'

export type EncounterMood = 'calm' | 'provoked' | 'hostile' | 'dazed' | 'surrender' | 'stepping-back' | 'fleeing'
export type ShopItem = 'foamBlaster' | 'stunCharges' | 'firstAid' | 'flashBeacon'
export type KitItem = 'foamBlaster' | 'flashBeacon'

export interface EncounterPed { x: number; z: number; yaw: number; stun: number; active: boolean; cop?: boolean }
export interface EncounterActor { x: number; z: number; yaw: number; onFoot: boolean; gearOut: boolean }
export interface EncounterState { id: number; mood: EncounterMood; timer: number; recover: number }
export interface EncounterResult { kind: 'takedown' | 'surrender' | 'calm' | 'none'; id?: number; text: string }

export const DAZE_SECONDS = 4.5
export const SURRENDER_SECONDS = 3
export const TAKEDOWN_RANGE = 1.8
export const CARRY_RANGE = 9
export const FLEE_SPEED = 2.6
export const BLASTER_RANGE = 8
export const BEACON_RANGE = 10

export interface ShopDef { name: string; price: number; blurb: string; feeds: GearKind | null; amount: number }

export const outfitter = {
  name: 'Trailhead Outfitters',
  code: 'GEAR',
  door: {x: -100, z: 27.1},
  blurb: 'Camp gear, foam sport kit and safety supplies',
} as const

export const shopCatalog: Record<ShopItem, ShopDef> = {
  foamBlaster: {name: 'Foam Dart Blaster', price: 60, blurb: 'Soft foam darts for the practice range. Makes people flinch, never hurts.', feeds: null, amount: 1},
  stunCharges: {name: 'Stun Pulse Charges', price: 45, blurb: 'A buzzy pulse that makes someone dizzy for a few seconds.', feeds: 'pulse', amount: 1},
  firstAid: {name: 'First Aid Pouch', price: 35, blurb: 'Bandages and an ice pack.', feeds: 'medkit', amount: 1},
  flashBeacon: {name: 'Flash Beacon', price: 40, blurb: 'A smoke-free strobe light that startles people so they back off.', feeds: null, amount: 1},
}
export const shopItems = Object.keys(shopCatalog) as ShopItem[]
export const KIT_MAX = 2
export const LOCKER_SLOTS = 2

export interface EncounterHooks {
  cash(): number
  changeCash(n: number): void
  addGear(kind: GearKind): boolean
  toast?(text: string): void
  /** Optional: report visible gear to the witnesses system. */
  witness?(x: number, z: number): void
}

const dist = (a: {x: number; z: number}, b: {x: number; z: number}) => Math.hypot(a.x - b.x, a.z - b.z)

export class Encounters {
  readonly states = new Map<number, EncounterState>()
  kit: Record<KitItem, number> = {foamBlaster: 0, flashBeacon: 0}
  locker: Record<KitItem, number> = {foamBlaster: 0, flashBeacon: 0}
  notice = ''
  private reportCooldown = 0
  private hooks: EncounterHooks
  constructor(hooks: EncounterHooks) { this.hooks = hooks }

  state(id: number): EncounterState {
    let s = this.states.get(id)
    if (!s) { s = {id, mood: 'calm', timer: 0, recover: 0}; this.states.set(id, s) }
    return s
  }

  /** Someone gets bumped or startled: they become provoked (or hostile if already provoked). */
  provoke(id: number) {
    const s = this.state(id)
    if (s.mood === 'dazed' || s.mood === 'surrender') return s
    s.mood = s.mood === 'provoked' ? 'hostile' : 'provoked'
    s.timer = 8
    return s
  }

  /** Close-range tackle. Only works on provoked/hostile people; they sit down dizzy and recover. */
  takedown(actor: EncounterActor, peds: readonly EncounterPed[]): EncounterResult {
    if (!actor.onFoot) return {kind: 'none', text: ''}
    let best = -1, bestD = TAKEDOWN_RANGE
    peds.forEach((p, i) => { const d = dist(actor, p); if (p.active && !p.cop && d <= bestD) { best = i; bestD = d } })
    if (best < 0) return {kind: 'none', text: 'Nobody close enough.'}
    const s = this.state(best)
    if (s.mood === 'dazed' || s.mood === 'surrender') return {kind: 'none', id: best, text: 'They are already sitting this one out.'}
    if (s.mood !== 'provoked' && s.mood !== 'hostile') {
      s.mood = 'stepping-back'; s.timer = 2
      return {kind: 'calm', id: best, text: 'They look confused. No need to tackle someone calm.'}
    }
    s.mood = 'dazed'; s.timer = DAZE_SECONDS; s.recover = DAZE_SECONDS
    peds[best].stun = Math.max(peds[best].stun, DAZE_SECONDS)
    return {kind: 'takedown', id: best, text: 'Tackle! They feel dizzy and sit down for a moment.'}
  }

  update(dt: number, actor: EncounterActor, peds: readonly EncounterPed[]) {
    this.reportCooldown = Math.max(0, this.reportCooldown - dt)
    peds.forEach((p, i) => {
      if (!p.active || p.cop) return
      const s = this.state(i), d = dist(actor, p)
      s.timer = Math.max(0, s.timer - dt)
      if (s.mood === 'dazed') {
        p.stun = Math.max(p.stun, s.timer)
        if (s.timer <= 0) { s.mood = 'fleeing'; s.timer = 3 }
        return
      }
      if (actor.gearOut && actor.onFoot && d <= CARRY_RANGE) {
        if (s.mood === 'hostile' && d <= 4) { s.mood = 'surrender'; s.timer = SURRENDER_SECONDS; p.stun = Math.max(p.stun, SURRENDER_SECONDS) }
        else if (s.mood !== 'surrender') {
          s.mood = d < 5 ? 'fleeing' : 'stepping-back'; s.timer = 3
          if (this.reportCooldown <= 0 && this.hooks.witness) { this.hooks.witness(p.x, p.z); this.reportCooldown = 6 }
        }
      }
      if (s.mood === 'surrender') { p.stun = Math.max(p.stun, s.timer); if (s.timer <= 0) { s.mood = 'fleeing'; s.timer = 3 } }
      if (s.mood === 'fleeing' || s.mood === 'stepping-back') {
        if (d > 0.01 && p.stun <= 0) {
          const step = (s.mood === 'fleeing' ? FLEE_SPEED : FLEE_SPEED * 0.4) * dt
          p.x += (p.x - actor.x) / d * step; p.z += (p.z - actor.z) / d * step
          p.yaw = Math.atan2(p.x - actor.x, p.z - actor.z)
        }
        if (s.timer <= 0) s.mood = 'calm'
      }
      if ((s.mood === 'provoked' || s.mood === 'hostile') && s.timer <= 0) s.mood = 'calm'
    })
  }

  /** Foam Dart Blaster: a soft foam tag on the nearest upset person in front makes them put their hands up. Reusable. */
  useBlaster(actor: EncounterActor, peds: readonly EncounterPed[]): EncounterResult {
    if (this.kit.foamBlaster <= 0) return {kind: 'none', text: 'No foam blaster in your kit.'}
    if (!actor.onFoot) return {kind: 'none', text: ''}
    let best = -1, bestD = BLASTER_RANGE
    peds.forEach((p, i) => {
      const d = dist(actor, p), m = this.moodOf(i)
      if (!p.active || p.cop || d > bestD || (m !== 'provoked' && m !== 'hostile')) return
      const ahead = Math.sin(actor.yaw) * (p.x - actor.x) + Math.cos(actor.yaw) * (p.z - actor.z)
      if (ahead > d * 0.5) { best = i; bestD = d }
    })
    if (best < 0) return {kind: 'none', text: 'Foam darts bounce off a lamp post. Nobody upset nearby.'}
    const s = this.state(best)
    s.mood = 'surrender'; s.timer = SURRENDER_SECONDS
    peds[best].stun = Math.max(peds[best].stun, SURRENDER_SECONDS)
    return {kind: 'surrender', id: best, text: 'Foam tag! They laugh and put their hands up.'}
  }

  /** Flash Beacon: a smoke-free strobe. Upset people nearby back off and jog away; uses one beacon. */
  useBeacon(actor: EncounterActor, peds: readonly EncounterPed[]): EncounterResult {
    if (this.kit.flashBeacon <= 0) return {kind: 'none', text: 'No flash beacon in your kit.'}
    this.kit.flashBeacon--
    let count = 0
    peds.forEach((p, i) => {
      if (!p.active || p.cop || dist(actor, p) > BEACON_RANGE) return
      const s = this.state(i)
      if (s.mood === 'provoked' || s.mood === 'hostile') { s.mood = 'fleeing'; s.timer = 4; p.stun = Math.max(p.stun, 0.6); count++ }
      else if (s.mood === 'calm') { s.mood = 'stepping-back'; s.timer = 2 }
    })
    return {kind: count ? 'surrender' : 'calm', text: count ? `Flash! ${count} upset ${count === 1 ? 'person blinks and jogs' : 'people blink and jog'} away.` : 'Flash! Everyone blinks, then shrugs.'}
  }

  /** Forget every bystander mood (new game, load or respawn of the crowd). */
  resetMoods() { this.states.clear() }

  moodOf(id: number): EncounterMood { return this.states.get(id)?.mood ?? 'calm' }

  buy(item: ShopItem): boolean {
    const def = shopCatalog[item]
    if (this.hooks.cash() < def.price) return this.say(`Not enough cash for ${def.name}.`)
    if (def.feeds) {
      if (!this.hooks.addGear(def.feeds)) return this.say(`Your pocket has no room for ${def.name}.`)
    } else {
      const kit = item as KitItem
      if (this.kit[kit] >= KIT_MAX) return this.say(`You already carry ${KIT_MAX} ${def.name}s.`)
      this.kit[kit]++
    }
    this.hooks.changeCash(-def.price)
    return this.say(`Bought ${def.name} · -$${def.price}`, true)
  }

  /** Mission reward hook: hands over a free kit item or supply. */
  reward(job: string): ShopItem | null {
    const item: ShopItem = job === 'heist' ? 'flashBeacon' : job === 'race' ? 'stunCharges' : 'firstAid'
    const def = shopCatalog[item]
    let ok: boolean
    if (def.feeds) ok = this.hooks.addGear(def.feeds)
    else if ((ok = this.kit[item as KitItem] < KIT_MAX)) this.kit[item as KitItem]++
    if (!ok) return null
    this.say(`${outfitter.name} sent a thank-you: ${def.name}`, true)
    return item
  }

  stow(item: KitItem, parked: boolean, out = false) {
    if (!parked) return this.say('Park a vehicle to use the trunk locker.')
    const used = this.locker.foamBlaster + this.locker.flashBeacon
    if (out ? this.locker[item] <= 0 || this.kit[item] >= KIT_MAX : this.kit[item] <= 0 || used >= LOCKER_SLOTS)
      return this.say(out ? 'Nothing to take.' : 'Cannot stow that.')
    this.kit[item] += out ? 1 : -1; this.locker[item] += out ? -1 : 1
    return this.say(out ? `${shopCatalog[item].name} moved to your pocket.` : `${shopCatalog[item].name} stowed in the trunk.`, true)
  }

  save() { return {kit: {...this.kit}, locker: {...this.locker}} }
  load(raw: unknown) {
    const src = raw && typeof raw === 'object' ? raw as Record<string, Record<string, unknown>> : {}
    for (const bag of ['kit', 'locker'] as const)
      for (const k of ['foamBlaster', 'flashBeacon'] as KitItem[]) {
        const n = src[bag]?.[k]
        this[bag][k] = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(KIT_MAX, Math.trunc(n))) : 0
      }
  }

  private say(text: string, ok = false) { this.notice = text; this.hooks.toast?.(text); return ok }
}
