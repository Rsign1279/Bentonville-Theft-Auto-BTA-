// Decides when vehicles throw smoke, spray, exhaust, sparks and fire. Purely
// visual: it reads the simulation and never changes it.
import type {Color, Scene} from 'three'
import {GpuParticles, particleCapacity, type ParticleKind} from '../world/gpuParticles'
import type {Vehicle} from '../entities/vehicle'
import {bodyStyles} from '../entities/vehicleShells'

export type DriverInput = Readonly<{throttle: number; brake: number; handbrake: boolean}>

type Track = {tire: number; exhaust: number; engine: number; throttle: number; backfire: number}

const engineless = new Set(['Bike', 'Plane'])

export class VehicleEffects {
  private particles?: GpuParticles
  private tracks = new WeakMap<Vehicle, Track>()
  private tier = 0
  private shown = true
  private clock = 0
  private seed = 7
  private lastCrash = {at: -1, strength: 0}

  constructor(private readonly scene: Scene, private readonly layer = 0) {}

  /** Tier 0 (Low, software, legacy quality) removes the system entirely. */
  setTier(tier: number) {
    if (tier === this.tier) return
    this.tier = tier
    this.particles?.dispose()
    const capacity = particleCapacity[tier] ?? 0
    this.particles = capacity ? new GpuParticles(this.scene, capacity) : undefined
    if (this.particles) {
      this.particles.time = this.clock
      this.particles.mesh.layers.set(this.layer)
      this.particles.setVisible(this.shown)
    }
  }

  get active() {return !!this.particles}
  get mesh() {return this.particles?.mesh}

  setVisible(visible: boolean) {
    this.shown = visible
    this.particles?.setVisible(visible)
  }

  update(time: number, light: Color) {
    this.clock = time
    this.particles?.update(time, light)
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  private jitter(amount: number) {return (this.random() - .5) * 2 * amount}

  /** Turns a per-second rate into whole births, carrying the remainder. */
  private births(owed: number, rate: number, dt: number) {
    const total = owed + rate * dt
    return {count: Math.min(4, Math.floor(total)), owed: total % 1}
  }

  private emit(kind: ParticleKind, x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, size: number, grow: number, floor: number, shade = .5, opacity = 1) {
    this.particles!.emit(kind, {x, y, z, vx, vy, vz, life, size, grow, floor, shade, opacity})
  }

  /** Continuous effects for one visible vehicle. `input` is given for the player's car only. */
  vehicle(v: Vehicle, dt: number, wet: number, input?: DriverInput) {
    if (!this.particles || dt <= 0 || v.airborne || v.kind === 'Plane') return
    let track = this.tracks.get(v)
    if (!track) this.tracks.set(v, track = {tire: 0, exhaust: 0, engine: 0, throttle: 0, backfire: 0})
    const style = v.kind === 'Bike' ? {width: .2, length: 1.7, belt: .8} : bodyStyles[v.kind as keyof typeof bodyStyles] ?? bodyStyles.Courier
    const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw)
    const forward = v.vx * sin + v.vz * cos, lateral = Math.abs(v.vx * cos - v.vz * sin)
    const speed = Math.hypot(v.vx, v.vz)
    const floor = v.bodyHeight
    const rear = -style.length * .31
    const at = (side: number, along: number) => ({
      x: v.x + cos * side + sin * along, z: v.z - sin * side + cos * along,
    })

    // Sideways slide, a handbrake skid, or wheels spun against the brakes.
    const burnout = !!input && input.throttle > .5 && (input.handbrake || input.brake > .5) && speed < 7
    const skid = input && input.handbrake && speed > 6 ? .55 : 0
    const slip = v.kind === 'Bike' && !burnout ? Math.max(0, (lateral - 3) / 6)
      : Math.max(burnout ? 1 : 0, skid, Math.min(1, (lateral - 1.8) / 5))
    const spray = wet > .3 && speed > 9 ? wet * Math.min(1, (speed - 9) / 16) : 0
    const smoking = speed > 3 || burnout ? Math.max(0, slip) * (1 - wet * .75) : 0
    if (smoking > 0 || spray > 0) {
      const tire = this.births(track.tire, smoking * 27 + spray * 26, dt)
      track.tire = tire.owed
      for (let i = 0; i < tire.count; i++) {
        const side = (this.random() < .5 ? -1 : 1) * style.width * .46, p = at(side, rear)
        const wetPuff = this.random() * (smoking * 27 + spray * 26) < spray * 26
        if (wetPuff) this.emit('spray', p.x, floor + .2, p.z, v.vx * .45 + this.jitter(1), 1.2 + this.random(),
          v.vz * .45 + this.jitter(1), .5 + this.random() * .35, .35, 1.5 + speed * .03, floor, .85, .32 * spray)
        else this.emit('smoke', p.x, floor + .18, p.z, v.vx * .18 + this.jitter(1.4), .35 + this.random() * .9,
          v.vz * .18 + this.jitter(1.4), 1.5 + this.random() * 1.3, .45, 2.1 + smoking * 1.3 + speed * .02,
          floor, .72, .22 + .3 * smoking)
      }
    }

    const engine = !engineless.has(v.kind) && !v.scooter && (v.occupied || v.traffic)
    if (engine) {
      const throttle = input ? input.throttle : Math.min(1, speed / 20)
      const exhaust = this.births(track.exhaust, (speed < 14 ? 3 + throttle * 9 : throttle * 3) * (input ? 1 : .45), dt)
      track.exhaust = exhaust.owed
      const pipe = at(-style.width * .28, -style.length * .51)
      for (let i = 0; i < exhaust.count; i++) this.emit('smoke', pipe.x, floor + .34, pipe.z,
        -sin * (1 + throttle * 1.6) + v.vx * .3, .12, -cos * (1 + throttle * 1.6) + v.vz * .3,
        .6 + this.random() * .6, .12, .55 + throttle * .35 + (v.kind === 'Bus' ? .5 : 0), floor,
        v.kind === 'Bus' ? .12 : .4, .16 + throttle * .14)
      if (input) {
        // Lifting off at speed lights the unburnt fuel in the pipe.
        track.backfire = Math.max(0, track.backfire - dt)
        if (track.throttle > .75 && input.throttle < .2 && forward > 17 && !track.backfire) {
          track.backfire = 1.6
          this.emit('flash', pipe.x, floor + .34, pipe.z, v.vx, 0, v.vz, .09, .5, .8, floor)
          for (let i = 0; i < 14; i++) this.emit('ember', pipe.x, floor + .34, pipe.z,
            v.vx * .55 - sin * (3 + this.random() * 5) + this.jitter(1.5), this.jitter(1.2) + .4,
            v.vz * .55 - cos * (3 + this.random() * 5) + this.jitter(1.5), .18 + this.random() * .4, .09, .03, floor)
        }
        track.throttle = input.throttle
      }
    }

    // A battered engine smokes; a wrecked one burns.
    if (v.damage > 55 && v.kind !== 'Bike') {
      const hurt = (v.damage - 55) / 45
      const burning = v.damage >= 100
      const births = this.births(track.engine, 3 + hurt * 8 + (burning ? 12 : 0), dt)
      track.engine = births.owed
      const hood = at(0, style.length * .3)
      for (let i = 0; i < births.count; i++) {
        const fire = burning && this.random() < .55
        this.emit(fire ? 'fire' : 'smoke', hood.x + this.jitter(.3), floor + style.belt + .05, hood.z + this.jitter(.3),
          v.vx * .3 + this.jitter(.4), .7 + this.random(), v.vz * .3 + this.jitter(.4),
          fire ? .5 + this.random() * .5 : 1.6 + this.random() * 1.4, fire ? .65 : .35,
          fire ? .45 : burning ? 3 : 1.6 + hurt, floor, burning ? .08 : .35 - hurt * .2, fire ? .95 : burning ? 1 : .5 + hurt * .4)
      }
    }
  }

  /** Sparks and debris where a car strikes something; the hardest hits also flare and smoke. */
  crash(v: Vehicle, strength: number) {
    if (!this.particles || v.kind === 'Plane') return
    // Grinding along a wall reports every step; flare again only for a harder hit.
    if (this.clock - this.lastCrash.at < .3 && strength < this.lastCrash.strength * 1.4) return
    this.lastCrash = {at: this.clock, strength}
    const style = bodyStyles[v.kind as keyof typeof bodyStyles] ?? bodyStyles.Courier
    const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw), end = v.reverseDrive ? -1 : 1
    const x = v.x + sin * end * style.length * .5, z = v.z + cos * end * style.length * .5
    const floor = v.bodyHeight, y = floor + .6
    const s = Math.max(0, Math.min(1, (strength - 3) / 18))
    this.emit('flash', x, y, z, 0, 0, 0, .1, .5 + s, 1.2 + s * 1.6, floor)
    for (let i = 0, n = Math.round(14 + 40 * s); i < n; i++) {
      const spread = this.jitter(7), out = 1 + this.random() * (3 + 6 * s)
      this.emit('spark', x, y + this.jitter(.25), z, -sin * end * out + cos * spread, 1 + this.random() * 5,
        -cos * end * out - sin * spread, .3 + this.random() * .7, .045, .025, floor)
    }
    for (let i = 0, n = Math.round(4 + 14 * s); i < n; i++) this.emit('chip', x, y, z,
      this.jitter(3 + 3 * s), 1 + this.random() * 3.5, this.jitter(3 + 3 * s),
      .7 + this.random() * .8, .05 + this.random() * .06, .05, floor, .1, 1)
    for (let i = 0, n = Math.round(3 + 6 * s); i < n; i++) this.emit('smoke', x + this.jitter(.5), y - .25, z + this.jitter(.5),
      this.jitter(1.8), .4 + this.random(), this.jitter(1.8), 1 + this.random(), .4, 1.6 + s, floor, .42, .4)
    if (s > .55) this.burst(x, y, z, floor, s)
  }

  /** A fire burst with a warm core that rolls into dark smoke. */
  burst(x: number, y: number, z: number, floor: number, strength: number) {
    if (!this.particles) return
    this.emit('flash', x, y + .2, z, 0, 0, 0, .14, 1.5, 3 + strength * 2, floor, .5, .8)
    for (let i = 0, n = Math.round(10 + 12 * strength); i < n; i++) this.emit('fire',
      x + this.jitter(.4), y + this.jitter(.3), z + this.jitter(.4), this.jitter(2.6), .5 + this.random() * 2.4,
      this.jitter(2.6), .55 + this.random() * .65, .5, 1.3 + strength, floor, .5, .95)
    for (let i = 0; i < 8; i++) this.emit('smoke', x + this.jitter(.6), y + .4, z + this.jitter(.6),
      this.jitter(1.2), .9 + this.random() * 1.4, this.jitter(1.2), 2.2 + this.random() * 1.6, .7, 3, floor, .08, .5)
  }

  dispose() {this.setTier(0)}
}
