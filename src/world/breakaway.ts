// Break-away street furniture (round three, package E). Thin posts, hydrants,
// mailboxes, speed signs, trail markers and highway delineators knock flat when
// the player's car strikes them hard enough, instead of wedging the car. Heavy
// poles (signal masts, lamp posts, utility poles, trees) are never registered
// here and stay solid.
//
// One registry for the whole game, in the main bundle, so behaviour is the
// same on every preset: the city fabric registers each piece as it draws it
// (Fabric.breakable), the vehicle physics calls strike() before every step and
// owns the colliders, the fabric calls frame() once per streamed frame to
// animate and restore. Local only: nothing is saved or synced.
import type {Camera} from 'three'

export type BreakawayKind = 'hydrant' | 'mailbox' | 'sign' | 'marker' | 'delineator' | 'post'

/** Per kind: speed kept after the strike, lift so the fallen piece rests on its side, and whether it blocks. */
export const breakawayKinds: Readonly<Record<BreakawayKind, Readonly<{keep: number; lift: number; clank: number}>>> = {
  hydrant: {keep: .85, lift: .15, clank: 1},
  mailbox: {keep: .90, lift: .15, clank: .7},
  post: {keep: .91, lift: .08, clank: .8},
  marker: {keep: .91, lift: .09, clank: .45},
  sign: {keep: .92, lift: .05, clank: .6},
  delineator: {keep: .92, lift: .07, clank: .4},
}

/** Plan section 3.6 item 4. */
export const breakawayRules = Object.freeze({
  /** Closing speed along the contact normal that knocks a blocking piece over, m/s. */
  breakSpeed: 5,
  /** A piece with no collider (sign plate on a thin pole) falls at any brisk touch. */
  brushSpeed: 1.5,
  /** Restored when the camera is farther than this and the piece is off screen. */
  restoreDistance: 150,
  /** Largest radius and height of a registered piece (thin posts only). */
  maxRadius: .45, maxHeight: 6.5,
  /** Seconds a piece takes to fall. */
  fallSeconds: .42,
  /** Fall angle, radians: not quite flat, so the piece reads as resting on its side. */
  fallAngle: Math.PI / 2 * .96,
  /** Slide along the travel direction while falling, m. */
  slide: .7,
})

/** Plan section 3.6 item 5: heavy round poles stay solid, but a hit off centre turns the car aside. */
export const glanceRules = Object.freeze({
  /** The pole must sit at least this share of the half width off the car's centre line. */
  offCentre: .4,
  /** ...and in the front part of the car (share of the half length ahead of the centre). */
  ahead: .3,
  /** Forward speed below which a pole simply holds the car, m/s. */
  minSpeed: 1.5,
  /** Sideways speed away from the pole: base plus share of the forward speed, capped, m/s. */
  push: 1, pushShare: .45, pushMax: 4.5,
  /** Forward speed kept per 1/60 s step while sliding off the pole. */
  keep: .96,
  /** Yaw rate turning the nose away from the pole, rad/s, and the cap on any turn toward it. */
  turnAway: .45,
})

export type GlanceTurn = {vx: number; vz: number; spin: number}

/**
 * A car touching a heavy round pole (centre px, pz, radius r) off centre at its
 * front: returns the velocity and yaw rate that let it glance off instead of
 * pivoting its nose into the pole, or null when the pole should simply hold it
 * (a square hit, a slow nudge, a pole beside or behind the car). `approach` is
 * the car's forward speed before the contact step; the contact itself has
 * already taken the speed into the pole, and none is given back.
 */
export function glance(car: BreakawayCar, px: number, pz: number, radius: number, spin: number, approach: number, dt: number): GlanceTurn | null {
  const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw)
  const dx = px - car.x, dz = pz - car.z
  const along = dx * sin + dz * cos, side = dx * cos - dz * sin
  if (along < car.halfLength * glanceRules.ahead) return null
  if (Math.abs(side) < car.halfWidth * glanceRules.offCentre || Math.abs(side) > car.halfWidth + radius + .25) return null
  if (approach < glanceRules.minSpeed) return null
  const away = side > 0 ? -1 : 1
  const forward = car.vx * sin + car.vz * cos, lateral = car.vx * cos - car.vz * sin
  const push = Math.min(glanceRules.pushMax, glanceRules.push + approach * glanceRules.pushShare)
  const sideways = away * Math.max(lateral * away, push)
  const ahead = Math.max(0, forward) * Math.pow(glanceRules.keep, dt * 60)
  // A turn toward the pole is what wedges the car: replace it with a gentle turn away.
  const turn = spin * away < 0 ? away * glanceRules.turnAway : spin
  return {vx: ahead * sin + sideways * cos, vz: ahead * cos - sideways * sin, spin: turn}
}

export type BreakawayEvent = Readonly<{id: number; kind: BreakawayKind; x: number; y: number; z: number;
  dirX: number; dirZ: number; speed: number; clank: number}>

/** The car striking furniture: centre, heading, velocity and half size (m). */
export type BreakawayCar = Readonly<{x: number; z: number; yaw: number; vx: number; vz: number; halfWidth: number; halfLength: number}>

/** The drawn instances of each piece (the city fabric). */
export interface BreakawayView {
  /** Lay the piece over: rotate `angle` about the horizontal axis normal to (dirX, dirZ) through its base, then move it. null restores it. */
  poseBreakable(id: number, pose: Readonly<{x: number; y: number; z: number; dirX: number; dirZ: number; angle: number; slide: number; lift: number; spin: number}> | null): void
}

/** The colliders of each piece (the vehicle physics). */
export interface BreakawayPhysics {
  setBreakableSolids(parts: readonly Readonly<{x: number; y: number; z: number}>[], enabled: boolean): void
}

type Piece = {
  id: number; kind: BreakawayKind; x: number; z: number; y: number; radius: number; height: number
  parts: {x: number; y: number; z: number}[]
  broken: boolean; fall: number; dirX: number; dirZ: number; spin: number; posed: number
}

const cell = 8
const key = (x: number, z: number) => Math.floor(x / cell) * 65536 + Math.floor(z / cell)

export class Breakaway {
  private readonly pieces: Piece[] = []
  private readonly cells = new Map<number, Piece[]>()
  private readonly fallen = new Set<Piece>()
  private readonly listeners = new Set<(event: BreakawayEvent) => void>()
  private view: BreakawayView | null = null
  private physics: BreakawayPhysics | null = null
  private open: Piece | null = null
  private last = -1
  private breaks = 0
  private restores = 0

  /** Pieces registered so far. */
  get count() { return this.pieces.length }
  /** Pieces lying down now. */
  get down() { return this.fallen.size }

  /** Starts a piece; parts and instances recorded until end() belong to it. Returns its id, or -1 when it does not qualify. */
  begin(kind: BreakawayKind, x: number, z: number, y: number, radius: number, height: number) {
    if (this.open) this.end()
    if (!(radius > 0 && radius <= breakawayRules.maxRadius && height > 0 && height <= breakawayRules.maxHeight)) return -1
    if (![x, y, z].every(Number.isFinite)) return -1
    const piece: Piece = {id: this.pieces.length, kind, x, z, y, radius, height, parts: [], broken: false, fall: 0, dirX: 0, dirZ: 1, spin: 0, posed: 0}
    this.pieces.push(piece)
    const k = key(x, z), list = this.cells.get(k)
    if (list) list.push(piece); else this.cells.set(k, [piece])
    this.open = piece
    return piece.id
  }
  /** A collider centre of the open piece. */
  part(id: number, x: number, y: number, z: number) {
    const piece = this.pieces[id]
    if (piece && piece === this.open) piece.parts.push({x, y, z})
  }
  /** A collider centre added straight to the solid world while a piece is open (software trail furniture). */
  openPart(x: number, y: number, z: number) { if (this.open) this.open.parts.push({x, y, z}) }
  end() { this.open = null }

  attachView(view: BreakawayView) { this.view = view }
  attachPhysics(physics: BreakawayPhysics) {
    this.physics = physics
    // A physics world built after a strike starts with those pieces already down.
    for (const piece of this.fallen) if (piece.parts.length) physics.setBreakableSolids(piece.parts, false)
    return () => { if (this.physics === physics) this.physics = null }
  }
  onBreak(listener: (event: BreakawayEvent) => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Knocks over every standing piece the car is about to touch with enough
   * closing speed. Returns the factor to keep of the car's speed (1 when nothing
   * fell). Called before each physics step, so a fallen piece never holds the car.
   */
  strike(car: BreakawayCar, dt: number) {
    if (!this.pieces.length) return 1
    const speed = Math.hypot(car.vx, car.vz)
    if (speed < breakawayRules.brushSpeed) return 1
    const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw)
    const reach = Math.hypot(car.halfWidth, car.halfLength) + breakawayRules.maxRadius + speed * dt * 2 + .1
    let keep = 1
    for (let i = Math.floor((car.x - reach) / cell); i <= Math.floor((car.x + reach) / cell); i++)
      for (let j = Math.floor((car.z - reach) / cell); j <= Math.floor((car.z + reach) / cell); j++) {
        for (const piece of this.cells.get(i * 65536 + j) ?? []) {
          if (piece.broken) continue
          const dx = piece.x - car.x, dz = piece.z - car.z
          // Car frame: along the heading and to its right.
          const along = dx * sin + dz * cos, side = dx * cos - dz * sin
          const margin = piece.radius + speed * dt * 2 + .04
          if (Math.abs(along) > car.halfLength + margin || Math.abs(side) > car.halfWidth + margin) continue
          // Contact normal from the nearest point of the body outline to the piece.
          const ca = Math.max(-car.halfLength, Math.min(car.halfLength, along))
          const cs = Math.max(-car.halfWidth, Math.min(car.halfWidth, side))
          let na = along - ca, ns = side - cs
          const length = Math.hypot(na, ns)
          if (length > 1e-4) { na /= length; ns /= length } else {
            const l = Math.hypot(along, side) || 1
            na = along / l; ns = side / l
          }
          const nx = na * sin + ns * cos, nz = na * cos - ns * sin
          const closing = car.vx * nx + car.vz * nz
          const blocking = piece.parts.length > 0
          if (closing < (blocking ? breakawayRules.breakSpeed : breakawayRules.brushSpeed)) continue
          this.knock(piece, car.vx / speed, car.vz / speed, closing)
          keep = Math.min(keep, blocking ? breakawayKinds[piece.kind].keep : .97)
        }
      }
    return keep
  }

  private knock(piece: Piece, dirX: number, dirZ: number, speed: number) {
    piece.broken = true
    piece.fall = 0
    piece.dirX = dirX
    piece.dirZ = dirZ
    // A small, repeatable twist so a row of pieces does not fall in lockstep.
    piece.spin = ((piece.id * 2654435761 >>> 0) / 4294967296 - .5) * .7
    this.fallen.add(piece)
    this.breaks++
    if (piece.parts.length) this.physics?.setBreakableSolids(piece.parts, false)
    this.pose(piece, 1e-3)
    const event: BreakawayEvent = {id: piece.id, kind: piece.kind, x: piece.x, y: piece.y + Math.min(.6, piece.height * .3), z: piece.z,
      dirX, dirZ, speed, clank: breakawayKinds[piece.kind].clank}
    for (const listener of this.listeners) listener(event)
  }

  private pose(piece: Piece, fall: number) {
    piece.posed = fall
    const eased = fall * fall
    this.view?.poseBreakable(piece.id, {x: piece.x, y: piece.y, z: piece.z, dirX: piece.dirX, dirZ: piece.dirZ,
      angle: breakawayRules.fallAngle * eased, slide: breakawayRules.slide * Math.sin(fall * Math.PI / 2),
      lift: breakawayKinds[piece.kind].lift * eased, spin: piece.spin * fall})
  }

  private restore(piece: Piece) {
    piece.broken = false
    piece.fall = piece.posed = 0
    this.fallen.delete(piece)
    this.restores++
    if (piece.parts.length) this.physics?.setBreakableSolids(piece.parts, true)
    this.view?.poseBreakable(piece.id, null)
  }

  /** Stands every fallen piece back up (teleport, mission reset). */
  restoreAll() { for (const piece of [...this.fallen]) this.restore(piece) }

  /**
   * Once per drawn frame: finishes falls and stands up pieces that are far
   * away and off screen. `now` is in seconds.
   */
  frame(eyeX: number, eyeZ: number, camera: Camera | undefined, now: number) {
    if (!this.fallen.size) { this.last = now; return }
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(.1, now - this.last))
    this.last = now
    const far = breakawayRules.restoreDistance ** 2
    for (const piece of [...this.fallen]) {
      if (piece.fall < 1) {
        piece.fall = Math.min(1, piece.fall + dt / breakawayRules.fallSeconds)
        if (piece.fall !== piece.posed) this.pose(piece, piece.fall)
        continue
      }
      if ((piece.x - eyeX) ** 2 + (piece.z - eyeZ) ** 2 > far && !this.onScreen(piece, camera)) this.restore(piece)
    }
  }

  private onScreen(piece: Piece, camera: Camera | undefined) {
    if (!camera) return false
    const e = camera.matrixWorld.elements
    // Behind the camera is off screen; ahead, only a wide cone counts as visible.
    const dx = piece.x - e[12], dy = piece.y + piece.height / 2 - e[13], dz = piece.z - e[14]
    const ahead = -(dx * e[8] + dy * e[9] + dz * e[10])
    if (ahead <= 0) return false
    return ahead / Math.hypot(dx, dy, dz) > .55
  }

  stats() {
    return {pieces: this.pieces.length, down: this.fallen.size, breaks: this.breaks, restores: this.restores}
  }

  /** Standing or fallen pieces within `radius` m of (x, z), nearest first (verify and capture use). */
  near(x: number, z: number, radius = 30) {
    const found: {id: number; kind: BreakawayKind; x: number; z: number; y: number; solid: boolean; down: boolean; distance: number}[] = []
    for (let i = Math.floor((x - radius) / cell); i <= Math.floor((x + radius) / cell); i++)
      for (let j = Math.floor((z - radius) / cell); j <= Math.floor((z + radius) / cell); j++)
        for (const piece of this.cells.get(i * 65536 + j) ?? []) {
          const distance = Math.hypot(piece.x - x, piece.z - z)
          if (distance <= radius) found.push({id: piece.id, kind: piece.kind, x: piece.x, z: piece.z, y: piece.y,
            solid: piece.parts.length > 0, down: piece.broken, distance})
        }
    return found.sort((a, b) => a.distance - b.distance)
  }
}

/** The game's one registry. */
export const breakaway = new Breakaway()

// The ?verify build exposes the registry to test and capture scripts (read and restore only).
if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('verify'))
  (globalThis as {__breakaway?: Pick<Breakaway, 'stats' | 'near' | 'restoreAll'>}).__breakaway = breakaway
