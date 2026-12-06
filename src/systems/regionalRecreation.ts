import {RegionalPool} from './regionalPool'

export type RecreationVenue = 'shop' | 'diner' | 'gym' | 'pool'
export type RecreationActivity = 'workout' | 'shift' | 'pool'
export interface RecreationAPI {
  cash(): number
  changeCash(amount: number): void
  health(): number
  heal(amount: number): void
  autosave(): void
  completed?(activity: RecreationActivity): void
}

export const refreshments = [
  {id: 'smoothie', label: 'Ozark Berry Smoothie', cost: 18, recovery: 32},
  {id: 'soda', label: 'Ginger Soda', cost: 9, recovery: 12},
  {id: 'snack', label: 'Apple and Oat Snack', cost: 12, recovery: 20},
] as const
export type Refreshment = typeof refreshments[number]['id']

type SavedProgress = {
  version: 1
  fitness: number
  walkingMetres: number
  shiftRest: number
  shifts: number
  workouts: number
  bestPool: number
}
type Workout = {start: number; hits: number; lastBeat: number; guided: boolean}
type Shift = {index: number}
const newProgress = (): SavedProgress => ({
  version: 1, fitness: 0, walkingMetres: 0, shiftRest: 0, shifts: 0, workouts: 0, bestPool: 0,
})
const bounded = (value: unknown, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0
const period = 1.25
const beatCount = 8
const targetReps = 5
const shiftPay = 48
export const shelfLabels = ['Fresh shelf', 'Chilled shelf', 'Pantry shelf'] as const
const stock = [
  {label: 'Oat snack boxes', shelf: 2},
  {label: 'Apple bags', shelf: 0},
  {label: 'Ginger soda bottles', shelf: 1},
  {label: 'Pretzel packs', shelf: 2},
  {label: 'Berry smoothie cups', shelf: 1},
] as const

export class RegionalRecreation {
  private progress = newProgress()
  private workout: Workout | null = null
  private shift: Shift | null = null
  private rack: RegionalPool | null = null
  private countedRack = false
  notice = ''

  constructor(private readonly api: RecreationAPI) {}

  get fitness() { return Math.floor(this.progress.fitness) }
  get cash() { return Math.floor(this.api.cash()) }
  get health() { return Math.ceil(this.api.health()) }
  get shiftRest() { return Math.ceil(this.progress.shiftRest) }
  get shifts() { return this.progress.shifts }
  get workouts() { return this.progress.workouts }
  get bestPool() { return this.progress.bestPool }
  get pool() { return this.rack }
  get order() {
    if (!this.shift) return null
    return {item: stock[this.shift.index].label, packed: this.shift.index, total: stock.length}
  }

  save(): SavedProgress { return {...this.progress} }

  load(value: unknown) {
    this.leave()
    this.progress = newProgress()
    if (value === null || typeof value !== 'object') return
    const saved = value as Partial<SavedProgress>
    if (saved.version !== 1) return
    this.progress = {
      version: 1,
      fitness: bounded(saved.fitness, 100),
      walkingMetres: bounded(saved.walkingMetres, 239.999),
      shiftRest: bounded(saved.shiftRest, 75),
      shifts: Math.floor(bounded(saved.shifts, 10_000)),
      workouts: Math.floor(bounded(saved.workouts, 10_000)),
      bestPool: Math.floor(bounded(saved.bestPool, 10_000)),
    }
  }

  observeActivity(dt: number, worldWalkingMetres: number) {
    if (!Number.isFinite(dt) || dt <= 0 || dt > .25) return
    this.progress.shiftRest = Math.max(0, this.progress.shiftRest - dt)
    this.progress.walkingMetres += bounded(worldWalkingMetres, dt * 10)
    if (this.progress.walkingMetres < 240) return
    this.progress.walkingMetres -= 240
    this.progress.fitness = Math.min(100, this.progress.fitness + 2)
  }

  buy(id: Refreshment) {
    const item = refreshments.find(r => r.id === id)
    if (!item) return false
    const health = this.api.health()
    if (!Number.isFinite(health) || health >= 100) { this.notice = 'You are already at full health.'; return false }
    if (!Number.isFinite(this.api.cash()) || this.api.cash() < item.cost) {
      this.notice = `You need $${item.cost} for this item.`
      return false
    }
    const recovery = Math.min(100 - health, item.recovery + Math.floor(this.progress.fitness / 25))
    this.api.changeCash(-item.cost)
    this.api.heal(recovery)
    this.notice = `${item.label} restored ${Math.ceil(recovery)} health.`
    this.api.autosave()
    return true
  }

  startWorkout(now: number, guided = false) {
    if (this.workout || !Number.isFinite(now)) return false
    this.workout = {start: now, hits: 0, lastBeat: -1, guided}
    this.notice = guided ? 'Complete five steady reps.' : 'Aim for five reps in eight beats.'
    return true
  }

  workoutView(now: number) {
    const workout = this.workout
    if (!workout) return null
    const elapsed = Math.max(0, now - workout.start)
    if (!workout.guided && elapsed >= period * beatCount) {
      this.workout = null
      this.notice = `Practice complete · ${workout.hits}/${targetReps} reps. Try again when ready.`
      return null
    }
    const beat = Math.floor(elapsed / period)
    const phase = (elapsed / period) % 1
    return {
      reps: workout.hits, target: targetReps, guided: workout.guided, phase, beat,
      ready: workout.guided || (phase >= .34 && phase <= .71 && beat !== workout.lastBeat),
    }
  }

  rep(now: number) {
    if (!Number.isFinite(now) || !this.workout || now < this.workout.start) return false
    const view = this.workoutView(now)
    const workout = this.workout
    if (!view?.ready || !workout) return false
    workout.lastBeat = view.beat
    workout.hits++
    if (workout.hits < targetReps) {
      this.notice = `Rep ${workout.hits} of ${targetReps}.`
      return true
    }
    this.workout = null
    this.progress.workouts = Math.min(10_000, this.progress.workouts + 1)
    const before = this.fitness
    this.progress.fitness = Math.min(100, this.progress.fitness + (workout.guided ? 4 : 6))
    this.notice = this.fitness > before ? `Circuit complete · fitness +${this.fitness - before}.` : 'Circuit complete · fitness is at its peak.'
    this.complete('workout')
    return true
  }

  startShift() {
    if (this.shift || this.progress.shiftRest > 0) return false
    this.shift = {index: 0}
    this.notice = 'Sort each delivery into its shelf.'
    return true
  }

  sort(shelf: number) {
    if (!this.shift || !Number.isInteger(shelf) || shelf < 0 || shelf >= shelfLabels.length) return false
    if (stock[this.shift.index].shelf !== shelf) {
      this.notice = 'Try another shelf. Fruit goes fresh, drinks go chilled and dry snacks go in the pantry.'
      return false
    }
    this.shift.index++
    if (this.shift.index < stock.length) {
      this.notice = 'Sorted. Here comes the next item.'
      return true
    }
    this.shift = null
    this.progress.shiftRest = 75
    this.progress.shifts = Math.min(10_000, this.progress.shifts + 1)
    this.api.changeCash(shiftPay)
    this.notice = `Shift complete · earned $${shiftPay}.`
    this.complete('shift')
    return true
  }

  startPool() {
    if (this.rack?.rolling) return false
    this.rack = new RegionalPool()
    this.countedRack = false
    this.notice = 'Sink the three colored balls. A scratch adds a stroke.'
    return true
  }

  updatePool(dt: number) {
    const rack = this.rack
    if (!rack) return
    rack.advance(dt)
    if (!rack.complete || this.countedRack) return
    this.countedRack = true
    const strokes = rack.shots + rack.scratches
    if (!this.progress.bestPool || strokes < this.progress.bestPool) this.progress.bestPool = strokes
    this.notice = `Rack cleared in ${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}.`
    this.complete('pool')
  }

  leave() {
    this.workout = this.shift = this.rack = null
    this.notice = ''
  }

  private complete(activity: RecreationActivity) {
    this.api.completed?.(activity)
    this.api.autosave()
  }
}
