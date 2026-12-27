// The finishing look for the composite pass: a filmic grade that follows the
// hour and weather, and the camera motion that drives speed blur.
import {Matrix4, MathUtils, Quaternion, Vector3, type PerspectiveCamera} from 'three'

export type Grade = {
  /** Multipliers for the dark and bright ends of the display range. */
  shadow: [number, number, number]
  light: [number, number, number]
  saturation: number
  /** S-curve blend. It pins black and white, so nothing clips. */
  contrast: number
  /** Raises only the darkest values, so night stays readable. */
  lift: number
  vignette: number
}

const day: Grade = {shadow: [.93, .975, 1.075], light: [1.065, 1.022, .945], saturation: 1.14, contrast: .2, lift: 0, vignette: .14}
const golden: Grade = {shadow: [.905, .925, 1.1], light: [1.14, 1.012, .855], saturation: 1.15, contrast: .2, lift: .006, vignette: .18}
const rain: Grade = {shadow: [.915, .985, 1.065], light: [.955, .995, 1.035], saturation: .83, contrast: .13, lift: .006, vignette: .16}
const night: Grade = {shadow: [.92, .975, 1.11], light: [1.06, 1.005, .94], saturation: .95, contrast: 0, lift: .02, vignette: .08}

function toward(a: Grade, b: Grade, t: number): Grade {
  const mix = (x: number, y: number) => MathUtils.lerp(x, y, t)
  const tone = (x: Grade['shadow'], y: Grade['shadow']): Grade['shadow'] => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])]
  return {shadow: tone(a.shadow, b.shadow), light: tone(a.light, b.light), saturation: mix(a.saturation, b.saturation),
    contrast: mix(a.contrast, b.contrast), lift: mix(a.lift, b.lift), vignette: mix(a.vignette, b.vignette)}
}

/** Blends the four looks by the weather system's golden-hour, wetness and night weights. */
export function gradeFor(goldenHour: number, wet: number, nightAmount: number): Grade {
  const clamp = (v: number) => MathUtils.clamp(v, 0, 1)
  return toward(toward(toward(day, golden, clamp(goldenHour)), rain, clamp(wet)), night, clamp(nightAmount))
}

/**
 * Seconds of camera travel to smear. Nothing when strolling or idling, a trace
 * at street speeds, building through highway and flight speeds; fast turns add
 * their own.
 */
export function shutterSeconds(speed: number, turnRate: number) {
  return .004 * MathUtils.smoothstep(speed, 6, 16) + .02 * MathUtils.smoothstep(speed, 16, 48)
    + .012 * MathUtils.smoothstep(turnRate, .7, 2.8)
}

/** Turns successive camera poses into a matrix that says where each pixel came from. */
export class CameraMotion {
  /** Maps a point relative to the current camera into the earlier camera's clip space. */
  readonly reprojection = new Matrix4()
  private readonly position = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly earlier = new Quaternion()
  private readonly offset = new Vector3()
  private readonly unit = new Vector3(1, 1, 1)
  private time = Number.NaN

  /** True when this frame should blur. `time` is simulation time, so pausing stops the smear. */
  update(camera: PerspectiveCamera, time: number, cut: boolean) {
    const step = time - this.time
    let active = false
    // A cut, a teleport or a long hitch has no meaningful motion.
    if (!cut && step > 1e-4 && step < .25) {
      const travel = this.offset.subVectors(this.position, camera.position)
      const speed = travel.length() / step, turn = camera.quaternion.angleTo(this.rotation) / step
      const shutter = speed < 150 ? shutterSeconds(speed, turn) : 0
      if (shutter > .0005) {
        const share = Math.min(shutter / step, 1.5)
        this.earlier.copy(camera.quaternion).slerp(this.rotation, share)
        this.reprojection.compose(travel.multiplyScalar(share), this.earlier, this.unit)
          .invert().premultiply(camera.projectionMatrix)
        active = true
      }
    }
    // Draws between simulation steps keep the last pose to difference against.
    if (cut || !(step >= 0 && step <= 1e-4)) {
      this.position.copy(camera.position)
      this.rotation.copy(camera.quaternion)
      this.time = time
    }
    return active
  }
}
