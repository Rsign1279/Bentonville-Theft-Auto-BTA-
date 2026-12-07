/** Snapshot interpolation for remote players. Samples are stamped with local receive time;
 * rendering happens INTERPOLATION_DELAY seconds in the past so two samples bracket it. */
import {wrapAngle} from './protocol'

export type Pose = {x: number; y: number; z: number; r: number}
type Sample = Pose & {t: number}

/** Never extrapolate further than this past the newest sample. */
export const MAX_EXTRAPOLATION = .25
/** A jump this large between samples is a respawn or fast travel: snap instead of sliding. */
export const SNAP_DISTANCE = 40

export class InterpolationBuffer {
  private samples: Sample[] = []
  constructor(private readonly capacity = 32) {}
  get length() { return this.samples.length }
  get newest(): Sample | undefined { return this.samples[this.samples.length - 1] }

  push(t: number, pose: Pose) {
    const last = this.newest
    if (last && t < last.t) return
    if (last && Math.hypot(pose.x - last.x, pose.z - last.z) > SNAP_DISTANCE) this.samples.length = 0
    if (last && t === last.t) this.samples.pop()
    this.samples.push({t, x: pose.x, y: pose.y, z: pose.z, r: pose.r})
    if (this.samples.length > this.capacity) this.samples.shift()
  }

  /** Writes the pose at time `t` into `out`. Returns false when there are no samples. */
  sample(t: number, out: Pose) {
    const s = this.samples
    if (!s.length) return false
    while (s.length > 2 && s[1].t <= t) s.shift()
    const a = s[0]
    if (s.length === 1 || t <= a.t) { out.x = a.x; out.y = a.y; out.z = a.z; out.r = a.r; return true }
    const b = s[1]
    let k = (t - a.t) / Math.max(1e-6, b.t - a.t)
    // Past the newest sample: extrapolate briefly, then ease back onto it. A player who stopped
    // sends nothing more, so their newest sample is where they are standing.
    if (k > 1) {
      const over = t - b.t
      const ahead = over <= MAX_EXTRAPOLATION ? over : Math.max(0, 2 * MAX_EXTRAPOLATION - over)
      k = 1 + ahead / Math.max(1e-6, b.t - a.t)
    }
    out.x = a.x + (b.x - a.x) * k
    out.y = a.y + (b.y - a.y) * k
    out.z = a.z + (b.z - a.z) * k
    out.r = wrapAngle(a.r + wrapAngle(b.r - a.r) * k)
    return true
  }
}
