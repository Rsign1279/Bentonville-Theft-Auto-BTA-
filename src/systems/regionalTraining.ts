export type TrainingPoint = {x: number; z: number}
export type TrainingActor = TrainingPoint & {yaw: number; onFoot: boolean; aiming: boolean; quiet: boolean}

export type TrainingSite = TrainingPoint & {name: string}
export const regionalTrainingSite:TrainingSite = {name: 'Coler Trail Skills', x: -895, z: 982}
const duration = 50
const arenaRadius = 25
const rewards = 115
const reach = 2.25
const targetRange = 15

const courses = [
  {id: 'fern', name: 'Fern', x: -5.4, z: -8, width: 2.4, pace: 1.2, delay: .4, exit: -1},
  {id: 'juniper', name: 'Juniper', x: 0, z: -10.6, width: 4, pace: .84, delay: 1.75, exit: 1},
  {id: 'clover', name: 'Clover', x: 5.4, z: -7, width: 2.9, pace: 1, delay: 2.7, exit: 1},
  {id: 'circuit', name: 'Circuit', x: 0, z: 4.5, width: 4.5, pace: 1.5, delay: .1, exit: -1},
] as const

export type TrainingStatus = 'ready' | 'paused' | 'parked' | 'returning' | 'returned'
export type TrainingTarget = TrainingPoint & {name: string; status: TrainingStatus; closeOnly: boolean}
export type TrainingCover = TrainingPoint & {width: number; depth: number}

type TrainingSave = {version: 1; clears: number; best: number}
type TrainingResult = {text: string; kind: 'idle' | 'start' | 'tag' | 'pulse' | 'leave' | 'complete'}
type TrainingAPI = {reward?: (amount: number) => void; toast?: (text: string) => void}
type Rover = {
  elapsed: number
  pause: number
  retreat: number
  status: TrainingStatus
  x: number
  z: number
}

type Session = {
  elapsed: number
  motion: number
  focus: number
  pulseCooldown: number
  tagCooldown: number
  scored: number
  rovers: Rover[]
  cover: TrainingCover[]
}

const fresh = (): TrainingSave => ({version: 1, clears: 0, best: 0})
const blank = (): TrainingResult => ({kind: 'idle', text: ''})
const sq = (n: number) => n * n
const distance = (a: TrainingPoint, b: TrainingPoint) => Math.hypot(a.x - b.x, a.z - b.z)
const usable = (actor: TrainingActor) => actor.quiet && actor.onFoot &&
  Number.isFinite(actor.x) && Number.isFinite(actor.z) && Number.isFinite(actor.yaw)
const inside = (actor: TrainingActor, centre: TrainingPoint) => usable(actor) && distance(actor, centre) <= arenaRadius
const finiteCount = (n: unknown, max: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0
const roverLocation = (rover: Rover, course: typeof courses[number], centre: TrainingPoint) => {
  rover.x = centre.x + course.x + Math.sin(rover.elapsed * course.pace + course.delay) * course.width
  rover.z = centre.z + course.z + Math.sin(rover.elapsed * course.pace * .84 + course.delay) * .8
  return rover
}
const gap = (point: TrainingPoint, block: TrainingCover) => Math.hypot(
  Math.max(0, Math.abs(point.x - block.x) - block.width * .5),
  Math.max(0, Math.abs(point.z - block.z) - block.depth * .5),
)

function intersects(from: TrainingPoint, to: TrainingPoint, block: TrainingCover) {
  const dx = to.x - from.x, dz = to.z - from.z
  const minX = block.x - block.width * .5, maxX = block.x + block.width * .5
  const minZ = block.z - block.depth * .5, maxZ = block.z + block.depth * .5
  if ((Math.abs(dx) < 1e-7 && (from.x < minX || from.x > maxX)) ||
      (Math.abs(dz) < 1e-7 && (from.z < minZ || from.z > maxZ))) return false
  const startX = Math.abs(dx) < 1e-7 ? -Infinity : ((dx > 0 ? minX : maxX) - from.x) / dx
  const endX = Math.abs(dx) < 1e-7 ? Infinity : ((dx > 0 ? maxX : minX) - from.x) / dx
  const startZ = Math.abs(dz) < 1e-7 ? -Infinity : ((dz > 0 ? minZ : maxZ) - from.z) / dz
  const endZ = Math.abs(dz) < 1e-7 ? Infinity : ((dz > 0 ? maxZ : minZ) - from.z) / dz
  return Math.max(startX, startZ, 0) <= Math.min(endX, endZ, 1)
}

function sessionState(centre: TrainingPoint): Session {
  return {
    elapsed: 0, motion: 0, focus: 1, pulseCooldown: 0, tagCooldown: 0, scored: 0,
    rovers: courses.map(course => roverLocation({
      elapsed: 0, pause: 0, retreat: 0, status: 'ready', x: 0, z: 0,
    }, course, centre)),
    cover: [
      {x: centre.x - 5.6, z: centre.z - 1.7, width: 2.5, depth: 1.2},
      {x: centre.x + 5.4, z: centre.z - 1, width: 2.5, depth: 1.2},
      {x: centre.x, z: centre.z - 3.6, width: 3.2, depth: 1.2},
    ],
  }
}

export class RegionalTraining {
  private progress = fresh()
  private session: Session | null = null
  private readonly centre: TrainingPoint

  constructor(private readonly api: TrainingAPI = {}, readonly site: TrainingSite = regionalTrainingSite) {
    this.centre={x:site.x,z:site.z-12}
  }

  get active() { return this.session !== null }
  get cover(): readonly TrainingCover[] { return this.session?.cover ?? emptyCover }
  get best() { return this.progress.best }
  get clears() { return this.progress.clears }

  save(): TrainingSave { return {...this.progress} }

  load(value: unknown) {
    this.session = null
    this.progress = fresh()
    if (value === null || typeof value !== 'object') return
    const saved = value as Partial<TrainingSave>
    if (saved.version !== 1) return
    this.progress = {
      version: 1,
      clears: finiteCount(saved.clears, 9999),
      best: finiteCount(saved.best, courses.length),
    }
  }

  view(actor: TrainingActor) {
    const session = this.session
    if (!session) {
      return {
        active: false, secondsLeft: 0, focus: 0, inCover: false, objective: '', target: null,
        prompt: usable(actor) && distance(actor, this.site) < 3.1 ? `Start ${this.site.name}` : '',
      }
    }
    const next = this.select(actor, reach, false)
    const lastStage = session.scored === 3
    const inCover = this.inCover(actor)
    const secondsLeft = Math.max(0, Math.ceil(this.progressTime(session)))
    const focus = Math.round(session.focus * 100)
    const prompt = next >= 0 ? `Tap ${courses[next].name}'s panel` :
      distance(actor, this.site) < 2.7 ? `Leave ${this.site.name}` :
      lastStage ? 'Get close to Circuit and tap its panel' : 'X · Focus   V · Tag   G · Pause a rover'
    return {
      active: true, secondsLeft, focus, inCover, prompt,
      target: this.nextTarget(actor),
      objective: `${this.site.name} · ${session.scored}/4 · ${secondsLeft}s · Focus ${focus}%${inCover ? ' · In cover' : ''}`,
    }
  }

  get targets(): TrainingTarget[] {
    const session = this.session
    return session?.rovers.flatMap((rover, i) => i === 3 && session.scored < 3 ? [] : [{
      x: rover.x, z: rover.z, name: courses[i].name, status: rover.status, closeOnly: i === 3,
    }]) ?? []
  }

  private progressTime(session: Session) { return duration - session.elapsed }

  private report(kind: TrainingResult['kind'], text: string): TrainingResult {
    this.api.toast?.(text)
    return {kind, text}
  }

  private inCover(actor: TrainingPoint) { return this.cover.some(block => gap(actor, block) <= 1.05) }

  private nextTarget(actor: TrainingActor): TrainingPoint | null {
    const courseIndex = this.select(actor, arenaRadius * 2, false, true)
    const target = courseIndex < 0 ? null : this.session?.rovers[courseIndex]
    return target ? {x: target.x, z: target.z} : null
  }

  private select(actor: TrainingActor, range: number, aimed: boolean, allowCover = false) {
    const session = this.session
    if (!session || !inside(actor,this.centre)) return -1
    let chosen = -1, best = Infinity
    for (const [i, target] of session.rovers.entries()) {
      if (target.status !== 'ready' && target.status !== 'paused') continue
      if (i === 3 && (session.scored < 3 || aimed)) continue
      const d = distance(actor, target)
      if (d > range || (!allowCover && this.cover.some(block => intersects(actor, target, block)))) continue
      const facing = Math.atan2(target.x - actor.x, target.z - actor.z) - actor.yaw
      if (aimed && d > reach && Math.cos(facing) < .947) continue
      const score = aimed ? d + 15 * (1 - Math.cos(facing)) : d
      if (score < best) { chosen = i; best = score }
    }
    return chosen
  }

  interact(actor: TrainingActor): TrainingResult {
    if (!usable(actor)) return blank()
    if (!this.session) {
      if (distance(actor, this.site) >= 3.1) return blank()
      this.session = sessionState(this.centre)
      return this.report('start', `${this.site.name} · Tap or foam-tag three practice rovers, then reach Circuit.`)
    }
    const next = this.select(actor, reach, false)
    if (next >= 0) return this.score(next)
    if (distance(actor, this.site) < 2.7) return this.leave()
    return this.report('idle', 'Step up to a practice rover to tap its panel.')
  }

  tag(actor: TrainingActor): TrainingResult {
    const session = this.session
    if (!session || !inside(actor,this.centre) || session.tagCooldown > 0) return blank()
    session.tagCooldown = .45
    if (!actor.aiming || session.focus < .03) return this.report('idle', 'Hold X to steady the practice marker.')
    const next = this.select(actor, targetRange, true)
    if (next < 0) return this.report('idle', 'Line up an unobstructed round practice panel.')
    return this.score(next)
  }

  pulse(actor: TrainingActor): TrainingResult {
    const session = this.session
    if (!session || !inside(actor,this.centre) || session.pulseCooldown > 0) return blank()
    const next = this.select(actor, 8, false)
    if (next < 0) return this.report('idle', 'Move closer to a practice rover with a clear line.')
    session.pulseCooldown = 4.5
    session.rovers[next].pause = 2.6
    session.rovers[next].status = 'paused'
    return this.report('pulse', `${courses[next].name} paused · tap its light while it waits.`)
  }

  private score(index: number): TrainingResult {
    const session = this.session
    if (!session) return blank()
    const rover = session.rovers[index]
    rover.status = index % 2 ? 'returning' : 'parked'
    rover.pause = 0
    session.scored++
    if (session.scored !== courses.length)
      return this.report('tag', `${courses[index].name} checked · ${4 - session.scored} to go.`)
    this.progress.best = courses.length
    const first = this.progress.clears === 0
    this.progress.clears = Math.min(9999, this.progress.clears + 1)
    this.session = null
    this.api.reward?.(first ? rewards : 0)
    return this.report('complete', first ? `${this.site.name} cleared · +$${rewards}` : `${this.site.name} cleared.`)
  }

  leave(text = `${this.site.name} ended · no payout.`): TrainingResult {
    if (!this.session) return blank()
    this.progress.best = Math.max(this.progress.best, this.session.scored)
    this.session = null
    return this.report('leave', text)
  }

  update(dt: number, actor: TrainingActor) {
    const session = this.session
    if (!session || !Number.isFinite(dt) || dt <= 0) return
    if (!inside(actor,this.centre)) { this.leave(); return }
    session.elapsed += dt
    if (this.progressTime(session) <= 1e-7) { this.leave(`${this.site.name} time is up.`); return }
    const cost = actor.aiming && this.inCover(actor) ? .24 : .43
    const effective = actor.aiming ? Math.min(dt, session.focus / cost) : 0
    const change = actor.aiming ? -effective * cost : dt * .38
    session.focus = Math.max(0, Math.min(1, session.focus + change))
    const motion = dt - effective * .61
    session.motion += motion
    session.cover[2].x = this.centre.x + Math.sin(session.motion * .65) * 2.4
    session.pulseCooldown = Math.max(0, session.pulseCooldown - dt)
    session.tagCooldown = Math.max(0, session.tagCooldown - dt)
    for (const [i, rover] of session.rovers.entries()) {
      const course = courses[i]
      if (rover.status === 'returning') {
        rover.retreat += motion
        rover.x += course.exit * motion * 1.7
        rover.z += motion * .43
        if (rover.retreat >= 1.35) rover.status = 'returned'
      }
      if (rover.status !== 'ready' && rover.status !== 'paused' || i === 3 && session.scored < 3) continue
      const movingTime = Math.max(0, dt - rover.pause) * motion / dt
      rover.pause = Math.max(0, rover.pause - dt)
      rover.status = rover.pause ? 'paused' : 'ready'
      rover.elapsed += movingTime
      roverLocation(rover, course, this.centre)
    }
  }

  resolveMovement(previousX: number, previousZ: number, nextX: number, nextZ: number): TrainingPoint {
    if (!this.session) return {x: nextX, z: nextZ}
    const radius = .33
    for (const cover of this.cover) {
      const block = {...cover, width: cover.width + radius * 2, depth: cover.depth + radius * 2}
      const from = {x: previousX, z: previousZ}, to = {x: nextX, z: nextZ}
      const xOffset = to.x - block.x, zOffset = to.z - block.z
      const xEdge = block.width * .5 + .001, zEdge = block.depth * .5 + .001
      if (Math.abs(xOffset) < xEdge && Math.abs(zOffset) < zEdge) {
        // Keep the player on the side they approached from, even as the barrier drifts.
        const oldX = from.x - block.x, oldZ = from.z - block.z
        const xBias = Math.abs(oldX) - xEdge, zBias = Math.abs(oldZ) - zEdge
        if (xBias > zBias) nextX = block.x + xEdge * (Math.sign(oldX) || 1)
        else nextZ = block.z + zEdge * (Math.sign(oldZ) || 1)
      } else if (sq(previousX - nextX) + sq(previousZ - nextZ) > .3 && intersects(from, to, block)) {
        return from
      }
    }
    return {x: nextX, z: nextZ}
  }
}

const emptyCover: readonly TrainingCover[] = []
