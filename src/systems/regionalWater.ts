import { angleDelta, clamp } from '../core/time'

export const northLake = { x: -416, z: -1490, radiusX: 198.5, radiusZ: 175, surface: .195 } as const
export const northLakeLaunch = { x: -416, z: -1314, yaw: Math.PI } as const

export type WaterMode = 'swim' | 'scuba' | 'kayak'
export interface WaterControls { forward: number; side: number; vertical: number }
export interface WaterPose { x: number; y: number; z: number; yaw: number; speed: number; stroke: number; roll: number }
const launchRadius = 6
const craftMargin = .962
const damp = (rate: number, dt: number) => -Math.expm1(-rate * dt)
const finite = (value: number) => Number.isFinite(value) ? value : 0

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
    yaw: northLakeLaunch.yaw, speed: 0, stroke: 0, roll: 0 }
}

export class RegionalWater {
  mode: WaterMode | null = null
  readonly safeExit = northLakeLaunch
  readonly pose: WaterPose = launchPose()
  private readonly previous = launchPose()
  private readonly blended = launchPose()
  private vx = 0
  private vz = 0
  private vy = 0

  nearLaunch(x: number, z: number) {
    return Math.hypot(x - northLakeLaunch.x, z - northLakeLaunch.z) < launchRadius
  }

  enter(mode: WaterMode, x: number, z: number) {
    if (this.mode || !this.nearLaunch(x, z)) return false
    this.mode = mode
    Object.assign(this.pose, launchPose())
    Object.assign(this.previous, this.pose)
    this.vx = this.vz = this.vy = 0
    return true
  }

  leave() {
    if (!this.mode) return null
    this.reset()
    return this.safeExit
  }

  reset() {
    this.mode = null
    this.vx = this.vz = this.vy = 0
  }

  get submerged() { return this.mode === 'scuba' && this.pose.y < northLake.surface - .46 }

  get prompt() {
    if (this.mode === 'scuba') return this.submerged ? 'Dive along the rocks · ascend to surface' : 'Hold dive to explore beneath the surface'
    return this.mode === 'kayak' ? 'Paddle out and steer across the lake' : 'Swim in any direction'
  }

  step(dt: number, controls: WaterControls, viewYaw: number, windX = 0, windZ = 0) {
    const mode = this.mode
    if (!mode || !(dt > 0) || !Number.isFinite(dt)) return
    Object.assign(this.previous, this.pose)
    const forward = clamp(finite(controls.forward), -1, 1)
    const side = clamp(finite(controls.side), -1, 1)
    const vertical = clamp(finite(controls.vertical), -1, 1)
    const yaw = finite(viewYaw)
    const windSpeed = Math.hypot(finite(windX), finite(windZ))
    const boundedWind = windSpeed > 0 ? Math.min(windSpeed, 24) / windSpeed : 0
    let remaining = Math.min(dt, .15)
    while (remaining > 1e-7) {
      const step = Math.min(remaining, 1 / 120)
      this.integrate(step, mode, forward, side, vertical, yaw, finite(windX) * boundedWind, finite(windZ) * boundedWind)
      remaining -= step
    }
  }

  private integrate(dt: number, mode: WaterMode, forward: number, side: number, vertical: number, viewYaw: number, windX: number, windZ: number) {
    const pose = this.pose
    const craft = mode === 'kayak'
    const pace = craft ? (forward < 0 ? 1.8 : 5.05) : mode === 'scuba' ? 2.05 : 2.32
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
    pose.x += this.vx * dt
    pose.z += this.vz * dt

    const radius = lakeRadius(pose.x, pose.z)
    if (radius > craftMargin) {
      pose.x = northLake.x + (pose.x - northLake.x) * craftMargin / radius
      pose.z = northLake.z + (pose.z - northLake.z) * craftMargin / radius
      // Keep the tangent so a stroke along the bank does not stall the craft.
      const nx = (pose.x - northLake.x) / northLake.radiusX ** 2
      const nz = (pose.z - northLake.z) / northLake.radiusZ ** 2
      const outward = Math.max(0, (this.vx * nx + this.vz * nz) / (nx * nx + nz * nz))
      this.vx -= outward * nx
      this.vz -= outward * nz
    }

    const lower = Math.min(northLake.surface, lakeBottom(pose.x, pose.z) + .74)
    this.vy += (vertical * 1.68 - this.vy) * damp(5.7, dt)
    if (mode === 'scuba') {
      const height = pose.y + this.vy * dt
      pose.y = clamp(height, lower, northLake.surface)
      if (pose.y !== height) this.vy = 0
    }
    pose.speed = Math.hypot(this.vx, this.vz)
    const strokeRate = (craft ? 2.55 : 4.5) * Math.min(1.5, pose.speed / 2.9)
    pose.stroke += strokeRate * dt
    pose.roll += ((craft ? -side * Math.min(pose.speed * .032, .13) : 0) - pose.roll) * damp(6, dt)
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
    return result
  }
}
