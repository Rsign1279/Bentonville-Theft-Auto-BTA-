import { angleDelta, clamp } from '../core/time'
import { circleBox } from '../core/spatial'
import { waterBedObstacles, waterBodies, waterBodyAt, waterBottom, waterMargin, waterOutline, type WaterAccess, type WaterBody, type WaterLadder } from './waterBodies'

export const northLake = { x: -416, z: -1490, radiusX: 198.5, radiusZ: 175, surface: .195 } as const
export const northLakeLaunch = { x: -416, z: -1314, yaw: Math.PI } as const

export type WaterMode = 'swim' | 'scuba' | 'kayak'
export interface WaterControls { forward: number; side: number; vertical: number; freestyle?: boolean }
export interface WaterPose { x: number; y: number; z: number; yaw: number; speed: number; stroke: number; roll: number; freestyle: number }
type DryPoint = (x: number, z: number) => boolean
/** Fraction of the straight 3D path available before contact with a solid. */
export type WaterSweep = (x: number, y: number, z: number, toX: number, toY: number, toZ: number) => number
type Climb = { from: WaterPose; ladder: WaterLadder; time: number }
const launchRadius = 6
const craftMargin = .962
const climbTime = .68
const shoreGap = .78
const ladderReach = 1.85
const damp = (rate: number, dt: number) => -Math.expm1(-rate * dt)
const finite = (value: number) => Number.isFinite(value) ? value : 0
const contactGap = .002
const ease = (time: number) => {
  const position = clamp(time, 0, 1)
  return position * position * (3 - 2 * position)
}

function sweepFraction(sweep: WaterSweep | undefined, x: number, y: number, z: number,
  toX: number, toY: number, toZ: number) {
  if (!sweep) return 1
  const dx = toX - x, dy = toY - y, dz = toZ - z
  const length = Math.hypot(dx, dy, dz)
  if (length <= 1e-6) return 1
  // Check beyond the desired endpoint so even the last unobstructed step
  // keeps enough space for a parallel cast on the next stroke.
  const reach = 1 + contactGap / length
  const fraction = sweep(x, y, z, x + dx * reach, y + dy * reach, z + dz * reach)
  return fraction >= 1 ? 1 : Math.max(0, fraction * reach - (reach - 1))
}

function wadingSweepHeight(body: WaterBody, x: number, y: number, z: number) {
  const depth = body.surface - waterBottom(body, x, z)
  const afloat = 1 - clamp((body.surface - y) * 2.7, 0, 1)
  const wading = clamp((1.08 - depth) / .81, 0, 1) * afloat
  // The rig stands up over shallow beds. Lift its swept torso with that pose.
  return y + Math.max(0, wading * .32 - Math.max(0, y - body.surface))
}

export function lakeRadius(x: number, z: number) {
  return Math.hypot((x - northLake.x) / northLake.radiusX, (z - northLake.z) / northLake.radiusZ)
}

export function lakeBottom(x: number, z: number) {
  const shore = clamp((1 - lakeRadius(x, z)) / .43, 0, 1)
  return northLake.surface - (.24 + 10.5 * shore ** .87)
}

export function lakeWave(x: number, z: number, time: number) {
  const edge = clamp((1 - lakeRadius(x, z)) * 16, 0, 1)
  return edge * (.062 * Math.sin(x * .29 + z * .19 + time * 1.55) +
    .035 * Math.sin(x * -.22 + z * .48 - time * 1.25))
}

function launchPose(): WaterPose {
  return { x: northLakeLaunch.x, z: northLakeLaunch.z - 17.85, y: northLake.surface,
    yaw: northLakeLaunch.yaw, speed: 0, stroke: 0, roll: 0, freestyle: 0 }
}

function bankDirection(body: WaterBody, x: number, z: number) {
  const h = .25
  const dx = waterMargin(body, x - h, z) - waterMargin(body, x + h, z)
  const dz = waterMargin(body, x, z - h) - waterMargin(body, x, z + h)
  const length = Math.hypot(dx, dz)
  return length > 1e-6 ? { x: dx / length, z: dz / length } : { x: 0, z: 1 }
}

/** Find a point beyond the local lip of a walkable bank. Clearance checks belong to the world. */
function bankExit(body: WaterBody, x: number, z: number, clear?: DryPoint) {
  const margin = waterMargin(body, x, z)
  const n = bankDirection(body, x, z)
  for (const extra of [0, .75, 1.5]) {
    for (const along of [0, .88, -.88]) {
      const reach = Math.max(0, margin) + shoreGap + extra
      const dryX = x + n.x * reach + n.z * along, dryZ = z + n.z * reach - n.x * along
      if (waterMargin(body, dryX, dryZ) > -.22 || clear && !clear(dryX, dryZ)) continue
      return {x: dryX, z: dryZ, yaw: Math.atan2(n.x, n.z)}
    }
  }
  return null
}

function nearestDryBank(body: WaterBody, x: number, z: number, clear?: DryPoint) {
  const direct = bankExit(body, x, z, clear)
  if (direct) return direct
  let nearest: WaterAccess | null = null
  let distance = Infinity
  for (const point of waterOutline(body, 32)) {
    const distanceSquared = (point.x - x) ** 2 + (point.z - z) ** 2
    if (distanceSquared >= distance) continue
    const exit = bankExit(body, point.x, point.z, clear)
    if (!exit) continue
    nearest = exit
    distance = distanceSquared
  }
  return nearest
}

export class RegionalWater {
  constructor(private readonly sampleBody: (x:number,z:number,room?:string)=>WaterBody|undefined = waterBodyAt) {}
  mode: WaterMode | null = null
  readonly pose: WaterPose = launchPose()
  private readonly previous = launchPose()
  private readonly blended = launchPose()
  private body: WaterBody | null = null
  private resume: WaterAccess = northLakeLaunch
  private climb: Climb | null = null
  private air = 1
  private dampClothes = 0
  private recovering = false
  private readonly contact = { x: 0, z: 0, hit: false, nx: 0, nz: 0 }
  private vx = 0
  private vz = 0
  private vy = 0

  get safeExit() { return this.resume }
  get currentBody() { return this.body }
  get bodyId() { return this.body?.id ?? null }
  get surface() { return this.body?.surface ?? northLake.surface }
  get depth() { return Math.max(0, this.surface - this.pose.y) }
  get breath() { return this.air }
  get wetness() { return this.dampClothes }
  get resurfacing() { return this.recovering }
  get climbProgress() { return this.climb ? clamp(this.climb.time / climbTime, 0, 1) : 0 }
  /** Surface stroke transition, from breaststroke at zero to freestyle at one. */
  get freestyle() { return this.mode === 'swim' ? this.pose.freestyle : 0 }

  bottom(x: number, z: number) { return this.body ? waterBottom(this.body, x, z) : lakeBottom(x, z) }
  wave(x: number, z: number, time: number) {
    return this.body?.id === 'northLake' || !this.body ? lakeWave(x, z, time) : 0
  }

  nearLaunch(x: number, z: number) {
    return Math.hypot(x - northLakeLaunch.x, z - northLakeLaunch.z) < launchRadius
  }

  nearShore(x: number, z: number, room = '') {
    return !!this.sampleBody(x, z, room)
  }

  enter(mode: WaterMode, x: number, z: number) {
    if (this.mode || !this.nearLaunch(x, z)) return false
    this.begin(mode, waterBodies.northLake, launchPose(), northLakeLaunch)
    return true
  }

  enterShore(x: number, z: number, yaw: number, room = '', clear?: DryPoint, selected?: WaterBody) {
    if (this.mode || !Number.isFinite(x) || !Number.isFinite(z)) return false
    const body = selected ?? this.sampleBody(x, z, room)
    if (!body) return false
    const resume = body.room ? body.exits?.at(-1) : nearestDryBank(body, x, z, clear) ?? body.exits?.at(-1)
    if (!resume) return false
    this.begin('swim', body, {x, z, yaw: finite(yaw), y: body.surface, speed: 0, stroke: 0, roll: 0, freestyle: 0}, resume)
    return true
  }

  /** Launch the gear modes on a body supplied by the streamed replica. */
  launchAt(mode:WaterMode,body:WaterBody|undefined,water:WaterAccess,resume:WaterAccess){
    if(this.mode||!body||body.room||waterMargin(body,water.x,water.z)<=0)return false
    this.begin(mode,body,{...water,y:body.surface,speed:0,stroke:0,roll:0,freestyle:0},resume)
    return true
  }

  private begin(mode: WaterMode, body: WaterBody, pose: WaterPose, resume: WaterAccess) {
    this.mode = mode
    this.body = body
    this.resume = resume
    this.air = 1
    this.recovering = false
    this.climb = null
    if (mode !== 'kayak') this.dampClothes = 1
    Object.assign(this.pose, pose)
    Object.assign(this.previous, this.pose)
    this.vx = this.vz = this.vy = 0
  }

  private ladder() {
    const body = this.body
    if (!body?.ladders || this.mode === 'kayak' || this.depth > .35) return null
    let best: WaterLadder | null = null
    let distance = ladderReach
    for (const ladder of body.ladders) {
      const {exit, rungs} = ladder
      const across = (this.pose.x - rungs.x) * Math.sin(exit.yaw) + (this.pose.z - rungs.z) * Math.cos(exit.yaw)
      if (across > .06) continue
      const reach = Math.hypot(exit.x - this.pose.x, exit.z - this.pose.z)
      if (reach >= distance) continue
      best = ladder
      distance = reach
    }
    return best
  }

  get exitKind() {
    if (this.climb || this.ladder()) return 'ladder'
    if (!this.body?.room && this.body && this.mode !== 'kayak' && this.depth <= .35 &&
      waterMargin(this.body, this.pose.x, this.pose.z) < 1.8) return 'shore'
    return null
  }

  leave(animate = false, clear?: DryPoint) {
    const body = this.body
    if (!this.mode || !body || this.climb) return null
    const ladder = this.ladder()
    if (animate && ladder && (!clear || clear(ladder.exit.x, ladder.exit.z))) {
      this.climb = { from: {...this.pose}, ladder, time: 0 }
      this.vx = this.vz = this.vy = this.pose.speed = 0
      return null
    }
    const bank = this.exitKind === 'shore' ? bankExit(body, this.pose.x, this.pose.z, clear) : null
    return this.finish(bank ?? this.resume)
  }

  private finish(exit: WaterAccess) {
    this.clear()
    return exit
  }

  reset() {
    this.clear()
    this.dampClothes = 0
  }

  private clear() {
    this.mode = null
    this.body = null
    this.resume = northLakeLaunch
    this.climb = null
    this.air = 1
    this.recovering = false
    this.pose.freestyle = this.previous.freestyle = this.blended.freestyle = 0
    this.vx = this.vz = this.vy = 0
  }

  dry(dt: number) {
    if (!this.mode && dt > 0 && Number.isFinite(dt)) this.dampClothes = Math.max(0, this.dampClothes - dt / 30)
  }

  get submerged() { return !!this.mode && this.mode !== 'kayak' && this.depth > .46 }

  get prompt() {
    if (this.climb) return this.body?.room ? 'Climbing onto the pool deck' : 'Climbing onto the dock'
    if (this.recovering) return 'Catch your breath at the surface'
    if (this.mode === 'kayak') return 'Paddle out and steer across the lake'
    if (this.submerged) return 'Swim underwater · ascend to the surface'
    return this.mode === 'scuba' ? 'Hold dive to explore beneath the surface' : 'Swim, tread water or dive'
  }

  step(dt: number, controls: WaterControls, viewYaw: number, windX = 0, windZ = 0, clear?: DryPoint, sweep?: WaterSweep) {
    const mode = this.mode
    const body = this.body
    if (!mode || !body || !(dt > 0) || !Number.isFinite(dt)) return
    Object.assign(this.previous, this.pose)
    if (this.climb) return this.advanceClimb(Math.min(dt, .15), body)
    const forward = clamp(finite(controls.forward), -1, 1)
    const side = clamp(finite(controls.side), -1, 1)
    const vertical = clamp(finite(controls.vertical), -1, 1)
    const yaw = finite(viewYaw)
    const windSpeed = Math.hypot(finite(windX), finite(windZ))
    const boundedWind = windSpeed > 0 ? Math.min(windSpeed, 24) / windSpeed : 0
    let remaining = Math.min(dt, .15)
    const freestyle = mode === 'swim' && controls.freestyle ? 1 : 0
    const solidSweep: WaterSweep | undefined = sweep && mode !== 'kayak' && !body.room
      ? (x, y, z, toX, toY, toZ) => sweep(x, wadingSweepHeight(body, x, y, z), z,
        toX, wadingSweepHeight(body, toX, toY, toZ), toZ)
      : sweep
    while (remaining > 1e-7) {
      const step = Math.min(remaining, 1 / 120)
      this.pose.freestyle += (freestyle - this.pose.freestyle) * damp(8, step)
      const exit = this.integrate(step, mode, body, forward, side, vertical, yaw,
        finite(windX) * boundedWind, finite(windZ) * boundedWind, clear, solidSweep)
      if (exit) return this.finish(exit)
      remaining -= step
    }
  }

  private advanceClimb(dt: number, body: WaterBody) {
    const climb = this.climb!
    climb.time += dt
    const {from, ladder} = climb
    const destination = ladder.exit
    if (climb.time >= climbTime) return this.finish(destination)
    const progress = climb.time / climbTime, sweep = ease(progress)
    const pose = this.pose
    if (ladder.deckHeight !== undefined) {
      const approach = ease(progress / .24)
      const board = ease((progress - .72) / .28)
      const rise = ease((progress - .12) / .6)
      const ladderX = ladder.rungs.x - Math.sin(destination.yaw) * .33
      const ladderZ = ladder.rungs.z - Math.cos(destination.yaw) * .33
      const approachX = from.x + (ladderX - from.x) * approach
      const approachZ = from.z + (ladderZ - from.z) * approach
      pose.x = approachX + (destination.x - approachX) * board
      pose.z = approachZ + (destination.z - approachZ) * board
      // The swimming rig roots above the soles while upright. Clear the boards before stepping in.
      pose.y = from.y + (ladder.deckHeight + .36 - from.y) * rise
    } else {
      pose.x = from.x + (destination.x - from.x) * sweep
      pose.z = from.z + (destination.z - from.z) * sweep
      pose.y = from.y + (body.surface - from.y) * sweep + Math.sin(progress * Math.PI / 2) * .22
    }
    pose.yaw = from.yaw + angleDelta(from.yaw, destination.yaw) * sweep
    pose.stroke += dt * 4.4
    pose.roll *= 1 - damp(8, dt)
  }

  private integrate(dt: number, mode: WaterMode, body: WaterBody, forward: number, side: number,
    vertical: number, viewYaw: number, windX: number, windZ: number, clear?: DryPoint, sweep?: WaterSweep) {
    const pose = this.pose
    const craft = mode === 'kayak'
    const pace = craft ? (forward < 0 ? 1.8 : 5.05) : mode === 'scuba' ? 2.05 : this.submerged ? 1.74 : 2.32
    let targetX: number, targetZ: number
    if (craft) {
      pose.yaw += side * (1.3 - Math.min(.5, pose.speed * .092)) * dt * (forward < -.12 ? -.76 : 1)
      targetX = Math.sin(pose.yaw) * forward * pace + windX * .043
      targetZ = Math.cos(pose.yaw) * forward * pace + windZ * .043
    } else {
      const length = Math.max(1, Math.hypot(forward, side))
      const sin = Math.sin(viewYaw), cos = Math.cos(viewYaw)
      targetX = (sin * forward + cos * side) * pace / length
      targetZ = (cos * forward - sin * side) * pace / length
      if (Math.hypot(targetX, targetZ) > .06) pose.yaw += angleDelta(pose.yaw, Math.atan2(targetX, targetZ)) * damp(6.4, dt)
    }
    const drag = damp(craft ? 1.55 : 3.4, dt)
    this.vx += (targetX - this.vx) * drag
    this.vz += (targetZ - this.vz) * drag
    const fromX=pose.x,fromZ=pose.z
    this.moveAcross(dt, sweep)
    if(body.shape.kind==='sampled'&&waterMargin(body,pose.x,pose.z)<0){
      // A rendered triangle edge may join another triangle, or bound the whole body.
      // Return to the previous wet point if the stroke crossed the true shoreline.
      pose.x=fromX
      pose.z=fromZ
    }

    if (craft) {
      const radius = body.shape.kind==='sampled'?0:lakeRadius(pose.x, pose.z)
      if (radius > craftMargin) {
        pose.x = northLake.x + (pose.x - northLake.x) * craftMargin / radius
        pose.z = northLake.z + (pose.z - northLake.z) * craftMargin / radius
        const nx = (pose.x - northLake.x) / northLake.radiusX ** 2
        const nz = (pose.z - northLake.z) / northLake.radiusZ ** 2
        const length = Math.hypot(nx, nz)
        this.keepTangent(nx / length, nz / length)
      }
    } else {
      const margin = waterMargin(body, pose.x, pose.z)
      const edge = body.room ? .28 : .075
      if (margin <= edge) {
        const n = bankDirection(body, pose.x, pose.z)
        const outward = Math.max(this.vx * n.x + this.vz * n.z, targetX * n.x + targetZ * n.z)
        if (!body.room && margin <= .075 && outward > .28 && this.depth < .31) {
          const exit = bankExit(body, pose.x, pose.z, (x, z) =>
            (!clear || clear(x, z)) &&
            // Check the upper-body path over the walkable lip before boarding.
            (!sweep || sweep(pose.x, body.surface + .25, pose.z, x, body.surface + .25, z) >= 1))
          if (exit) return exit
        }
        pose.x -= n.x * (edge - margin)
        pose.z -= n.z * (edge - margin)
        this.keepTangent(n.x, n.z)
      }
      this.updateBreath(dt, vertical, mode)
      const clearance = mode === 'scuba' ? .74 : .35
      const lower = this.bedLevel(body, clearance, sweep)
      const buoyancy = mode === 'swim' && vertical === 0 ? .56 : 0
      const effort = this.recovering ? 1.75 : vertical * (mode === 'scuba' ? 1.68 : 1.12) + buoyancy
      this.vy += (effort - this.vy) * damp(5.7, dt)
      const height = pose.y + this.vy * dt
      const targetY = clamp(height, lower, body.surface)
      const rise = targetY - pose.y
      const fraction = sweepFraction(sweep, pose.x, pose.y, pose.z, pose.x, targetY, pose.z)
      pose.y += rise * fraction
      if (pose.y !== height) this.vy = 0
    }
    pose.speed = Math.hypot(this.vx, this.vz)
    const strokeRate = craft ? 2.55 * Math.min(1.5, pose.speed / 2.9) : 1.9 + Math.min(1, pose.speed / 2.32) * 3
    pose.stroke += strokeRate * dt
    const surfaceBlend = mode === 'swim' ? 1 - clamp(this.depth * 2.7, 0, 1) : 0
    const rollScale = 1 - .85 * surfaceBlend * (1 - pose.freestyle)
    const tilt = craft ? -side * Math.min(pose.speed * .032, .13) : Math.sin(pose.stroke) * Math.min(.20, pose.speed * .08) * rollScale
    pose.roll += (tilt - pose.roll) * damp(6, dt)
  }

  private moveAcross(dt: number, sweep?: WaterSweep) {
    const pose = this.pose
    const dx = this.vx * dt, dz = this.vz * dt
    const fraction = sweepFraction(sweep, pose.x, pose.y, pose.z, pose.x + dx, pose.y, pose.z + dz)
    pose.x += dx * fraction
    pose.z += dz * fraction
    if (!sweep || fraction >= 1) return

    // Try the unconsumed axes from contact so a blocked stroke can slide along a wall.
    const xSlide = dx * (1 - fraction), zSlide = dz * (1 - fraction)
    let xFraction = 1, zFraction = 1
    if (Math.abs(xSlide) > 1e-6) {
      xFraction = sweepFraction(sweep, pose.x, pose.y, pose.z, pose.x + xSlide, pose.y, pose.z)
      pose.x += xSlide * xFraction
    }
    if (Math.abs(zSlide) > 1e-6) {
      zFraction = sweepFraction(sweep, pose.x, pose.y, pose.z, pose.x, pose.y, pose.z + zSlide)
      pose.z += zSlide * zFraction
    }

    // A short tangent cast can see the padding of the face it touches at the
    // start. Try a swept retreat before repeating the tangent, never a warp.
    if (xFraction < 1 && zFraction < 1) {
      const retreat = 2 * contactGap
      if (this.slideOffContact(sweep, -Math.sign(dx) * retreat, 0, 0, zSlide * (1 - zFraction))) zFraction = 1
      else if (this.slideOffContact(sweep, 0, -Math.sign(dz) * retreat, xSlide * (1 - xFraction), 0)) xFraction = 1
    }
    if (xFraction < 1) this.vx = 0
    if (zFraction < 1) this.vz = 0
  }

  private slideOffContact(sweep: WaterSweep, awayX: number, awayZ: number, slideX: number, slideZ: number) {
    const pose = this.pose
    const x = pose.x + awayX, z = pose.z + awayZ
    if (sweep(pose.x, pose.y, pose.z, x, pose.y, z) < 1 ||
      sweepFraction(sweep, x, pose.y, z, x + slideX, pose.y, z + slideZ) < 1) return false
    pose.x = x + slideX
    pose.z = z + slideZ
    return true
  }

  private keepTangent(nx: number, nz: number) {
    const outward = Math.max(0, this.vx * nx + this.vz * nz)
    this.vx -= outward * nx
    this.vz -= outward * nz
  }

  private bedLevel(body: WaterBody, clearance: number, sweep?: WaterSweep) {
    const pose = this.pose
    let raised = -Infinity
    for (const obstacle of waterBedObstacles[body.id] ?? []) {
      if (pose.y + .3 < obstacle.bottom || pose.y - clearance > obstacle.top + .025) continue
      if (!circleBox(pose.x - obstacle.x, pose.z - obstacle.z, .28, obstacle.w / 2, obstacle.d / 2, this.contact)) continue
      const level = obstacle.top + clearance
      if (pose.y >= level - .027) {
        raised = Math.max(raised, level)
      } else {
        const x = obstacle.x + this.contact.x, z = obstacle.z + this.contact.z
        const fraction = sweepFraction(sweep, pose.x, pose.y, pose.z, x, pose.y, z)
        pose.x += (x - pose.x) * fraction
        pose.z += (z - pose.z) * fraction
        this.keepTangent(-this.contact.nx, -this.contact.nz)
      }
    }
    return Math.min(body.surface, Math.max(raised, waterBottom(body, pose.x, pose.z) + clearance))
  }

  private updateBreath(dt: number, vertical: number, mode: WaterMode) {
    if (this.submerged) {
      this.air = Math.max(0, this.air - dt / (mode === 'scuba' ? 100 : 14))
      if (this.air <= .05) this.recovering = true
    } else if (this.depth < .17) {
      this.air = Math.min(1, this.air + dt * .54)
      // Releasing Dive at the surface ends the safe recovery before another dive.
      if (this.recovering && vertical >= 0 && this.air >= .35) this.recovering = false
    }
  }

  sample(alpha: number) {
    const next = this.pose, prev = this.previous, result = this.blended
    const blend = clamp(finite(alpha), 0, 1)
    result.x = prev.x + (next.x - prev.x) * blend
    result.y = prev.y + (next.y - prev.y) * blend
    result.z = prev.z + (next.z - prev.z) * blend
    result.yaw = prev.yaw + angleDelta(prev.yaw, next.yaw) * blend
    result.speed = prev.speed + (next.speed - prev.speed) * blend
    result.roll = prev.roll + (next.roll - prev.roll) * blend
    result.stroke = prev.stroke + (next.stroke - prev.stroke) * blend
    result.freestyle = prev.freestyle + (next.freestyle - prev.freestyle) * blend
    return result
  }
}
