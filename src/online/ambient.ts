/** Shared ambient world, first slice. The lobby host snapshots nearby traffic, police and
 * pedestrians a few times a second; guests show them as interpolated, visual-only puppets.
 * This file holds the pure logic (no three.js, no DOM) so it can be unit tested in node. */
import {InterpolationBuffer, type Pose} from './interpolation'
import {
  AMBIENT_CAPS, AMBIENT_RANGE, AMBIENT_STALE_SECONDS, wrapAngle,
  type AmbientCar, type AmbientPed, type AmbientPolice, type AmbientSnapshot,
} from './protocol'

/** Guests draw ambient entities this far in the past: snapshots are 250 ms apart, so two always bracket it. */
export const AMBIENT_DELAY = .35

export interface AmbientSink {
  car(id: number, kind: number, x: number, z: number, yaw: number, generation?: number, paint?: number, y?: number): void
  police(id: number, form: number, x: number, z: number, yaw: number, generation?: number, paint?: number, y?: number): void
  ped(id: number, x: number, z: number, yaw: number): void
}
/** The game calls the sink once for every candidate entity. */
export type AmbientSource = (sink: AmbientSink) => void

const r1 = (v: number) => Math.round(v * 10) / 10
const r2 = (v: number) => Math.round(v * 100) / 100

type Candidate = {d: number; row: number[]}
const byDistance = (a: Candidate, b: Candidate) => a.d - b.d

/** Host side: builds a snapshot of the entities nearest to any centre, within AMBIENT_RANGE and the
 * per-kind caps. Non-finite values are skipped. Runs a few times a second, so it may allocate. */
export function collectAmbient(source: AmbientSource, centers: readonly {x: number; z: number}[], n: number, range = AMBIENT_RANGE, generationPrefix?: (id: number) => number): AmbientSnapshot {
  const cars: Candidate[] = [], police: Candidate[] = [], peds: Candidate[] = []
  const nearest = (x: number, z: number) => {
    let best = Infinity
    for (const c of centers) { const d = Math.hypot(c.x - x, c.z - z); if (d < best) best = d }
    return best
  }
  const keep = (list: Candidate[], id: number, x: number, z: number, yaw: number, row: number[]) => {
    if (!Number.isInteger(id) || id < 0 || id > 255 || !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(yaw)) return
    const d = nearest(x, z)
    if (d <= range) list.push({d, row})
  }
  const vehicleRow = (id: number, kind: number, x: number, z: number, yaw: number, generation: number, paint: number, y: number) => {
    const row = [id, kind, r1(x), r1(z), r2(wrapAngle(yaw))]
    if (generationPrefix) row.push(generationPrefix(generation), paint, r1(y))
    return row
  }
  source({
    car: (id, kind, x, z, yaw, generation = 0, paint = -1, y = -100) =>
      keep(cars, id, x, z, yaw, vehicleRow(id, kind, x, z, yaw, generation, paint, y)),
    police: (id, form, x, z, yaw, generation = 0, paint = -1, y = -100) =>
      keep(police, id, x, z, yaw, vehicleRow(id, form, x, z, yaw, generation, paint, y)),
    ped: (id, x, z, yaw) => keep(peds, id, x, z, yaw, [id, r1(x), r1(z), r2(wrapAngle(yaw))]),
  })
  const take = (list: Candidate[], cap: number) => list.sort(byDistance).slice(0, cap).map(c => c.row)
  return {n: n & 0xffff, c: take(cars, AMBIENT_CAPS.cars) as AmbientCar[], o: take(police, AMBIENT_CAPS.police) as AmbientPolice[],
    d: take(peds, AMBIENT_CAPS.peds) as AmbientPed[]}
}

export type PuppetGroup = 'car' | 'police' | 'ped'
export type Puppet = {
  id: number; group: PuppetGroup
  /** Vehicle kind index (cars), police form index (police) or 0. */
  form: number
  generation: number
  paint?: number
  sceneHeight: boolean
  buffer: InterpolationBuffer
  pose: Pose
  /** Smoothed ground speed in m/s, for walking animation and wheel look. */
  speed: number
  /** Pool slot owned by the view, -1 until it gets one. */
  slot: number
  seen: number
}

/** Guest side: the latest host snapshot as interpolated puppets. Per-frame code (`update`) allocates
 * nothing; snapshots (4 Hz) allocate the samples of new or moved puppets. */
export class AmbientPuppets {
  readonly cars: Puppet[] = []
  readonly police: Puppet[] = []
  readonly peds: Puppet[] = []
  private index = new Map<number, Puppet>()
  private generation = 0
  private lastSeq = -1
  /** Seconds timestamp of the last accepted snapshot. */
  receivedAt = -Infinity
  accepted = 0
  rejected = 0
  constructor(private readonly release: (p: Puppet) => void = () => {}) {}

  get size() { return this.cars.length + this.police.length + this.peds.length }
  fresh(now: number) { return now - this.receivedAt <= AMBIENT_STALE_SECONDS }

  /** Wrap-aware ordering of the 16-bit snapshot counter: stale or repeated snapshots are ignored. */
  private newer(n: number) {
    if (this.lastSeq < 0) return true
    const diff = (n - this.lastSeq) & 0xffff
    return diff !== 0 && diff < 0x8000
  }

  private put(group: PuppetGroup, list: Puppet[], id: number, form: number, x: number, z: number, r: number, t: number, generation = 0, paint = -1, y = -100) {
    const key = (group === 'car' ? 0 : group === 'police' ? 256 : 512) + id
    let p = this.index.get(key)
    if (!p) {
      p = {id, group, form, generation, sceneHeight: y > -100, buffer: new InterpolationBuffer(6), pose: {x, y: 0, z, r}, speed: 0, slot: -1, seen: 0}
      this.index.set(key, p)
      list.push(p)
    }
    // A different look under the same slot id (a respawned unit) starts over rather than sliding.
    if (p.form !== form || p.generation !== generation) {
      p.form = form
      p.generation = generation
      p.speed = 0
      p.buffer = new InterpolationBuffer(6)
      p.pose = {x, y: y > -100 ? y : 0, z, r}
    }
    p.paint = paint < 0 ? undefined : paint
    p.sceneHeight = y > -100
    p.seen = this.generation
    p.buffer.push(t, {x, y: p.sceneHeight ? y : 0, z, r})
  }

  /** `t` is local receive time in seconds. Returns false when the snapshot was ignored as old. */
  apply(s: AmbientSnapshot, t: number) {
    if (!this.newer(s.n)) { this.rejected++; return false }
    this.lastSeq = s.n
    this.receivedAt = t
    this.accepted++
    this.generation++
    for (const e of s.c) this.put('car', this.cars, e[0], e[1], e[2], e[3], e[4], t, e[5], e[6], e[7])
    for (const e of s.o) this.put('police', this.police, e[0], e[1], e[2], e[3], e[4], t, e[5], e[6], e[7])
    for (const e of s.d) this.put('ped', this.peds, e[0], 0, e[1], e[2], e[3], t)
    this.prune(this.cars, 0); this.prune(this.police, 256); this.prune(this.peds, 512)
    return true
  }

  private prune(list: Puppet[], base: number) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]
      if (p.seen === this.generation) continue
      this.index.delete(base + p.id)
      this.release(p)
      list[i] = list[list.length - 1]
      list.pop()
    }
  }

  removeVehicle(group: 'car' | 'police', id: number, generation: number) {
    const key = (group === 'car' ? 0 : 256) + id
    const p = this.index.get(key)
    if (!p || p.generation !== generation) return
    const list = group === 'car' ? this.cars : this.police
    const i = list.indexOf(p)
    this.index.delete(key)
    this.release(p)
    list[i] = list[list.length - 1]
    list.pop()
  }

  clear() {
    for (const list of [this.cars, this.police, this.peds]) { for (const p of list) this.release(p); list.length = 0 }
    this.index.clear()
    this.lastSeq = -1
    this.receivedAt = -Infinity
  }

  private step(list: Puppet[], t: number, dt: number) {
    for (let i = 0; i < list.length; i++) {
      const p = list[i], pose = p.pose
      const px = pose.x, pz = pose.z
      if (!p.buffer.sample(t, pose)) continue
      const speed = dt > 0 ? Math.hypot(pose.x - px, pose.z - pz) / dt : 0
      p.speed += (Math.min(speed, 60) - p.speed) * Math.min(1, dt * 8)
    }
  }

  /** Advances every puppet to render time. No allocation. */
  update(now: number, dt: number) {
    const t = now - AMBIENT_DELAY
    this.step(this.cars, t, dt); this.step(this.police, t, dt); this.step(this.peds, t, dt)
  }
}
