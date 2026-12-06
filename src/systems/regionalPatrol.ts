type Point = {x: number; z: number}
type Pose = Point & {yaw: number}
type SiteTest = (x: number, z: number, radius: number) => boolean

export interface PatrolActor extends Pose {
  speed: number
  stars: number
  riding: boolean
  outdoor: boolean
  night: number
}

export interface PatrolSupport {
  notice: string
  illuminated: boolean
  pinned: boolean
  slow: number
  bark: boolean
}

type Pad = Pose & {age: number}
type Canine = Pose & {pace: number; barkTimer: number}
type Searchlight = Point & {y: number; yaw: number; beam: number}

const clearSupport: PatrolSupport = Object.freeze({notice:'',illuminated:false,pinned:false,slow:1,bark:false})
const clamp = (value: number, low: number, high: number) => Math.min(high,Math.max(low,value))
const ease = (rate: number, dt: number) => -Math.expm1(-rate*dt)
const distanceSquared = (a: Point, b: Point) => (a.x-b.x)**2 + (a.z-b.z)**2
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b-a),Math.cos(b-a))

/** Arcade pursuit support is opt-in and allocates no actors in ordinary traffic. */
export class RegionalPatrol {
  private timer = 0
  private padCooldown = 0
  private slowTimer = 0
  private previousCar: Point | null = null
  private stars = 0
  private pad: Pad | null = null
  private canine: Canine | null = null
  private air: Searchlight | null = null

  get cautionMat() { return this.pad as Readonly<Pad> | null }
  get searchDog() { return this.canine as Readonly<Canine> | null }
  get searchlight() { return this.air as Readonly<Searchlight> | null }

  reset() {
    this.timer = this.padCooldown = this.slowTimer = this.stars = 0
    this.previousCar = null
    this.pad = this.canine = this.air = null
  }

  step(dt: number, actor: PatrolActor, blocked?: SiteTest): PatrolSupport {
    if (!actor.outdoor || actor.stars < 4 || ![actor.x,actor.z,actor.yaw,actor.speed,actor.stars].every(Number.isFinite)) {
      if (this.stars) this.reset()
      return clearSupport
    }
    if (!Number.isFinite(dt) || dt <= 0 || dt > .25) return clearSupport
    let notice = '', bark = false, pinned = false, illuminated = false
    if (actor.stars > this.stars) {
      notice = actor.stars >= 6 ? 'Patrol dispatch · Searchlight support notified.' :
        actor.stars >= 5 ? 'Patrol dispatch · Search dog team nearby.' : 'Patrol dispatch · Nearby crews received the lookout.'
    }
    this.timer += dt
    this.stars = actor.stars
    this.padCooldown = Math.max(0,this.padCooldown-dt)
    this.slowTimer = Math.max(0,this.slowTimer-dt)

    if (!actor.riding) {
      this.pad = this.previousCar = null
      this.slowTimer = 0
    } else {
      if (this.pad) {
        const pad = this.pad
        pad.age += dt
        if (pad.age > 8 || distanceSquared(actor,pad) > 85**2) this.pad = null
        else if (pad.age >= 1.3 && this.crossesMat(actor,pad)) {
          this.pad = null
          this.slowTimer = 2.1
          notice = 'Caution mat · Vehicle eased down briefly.'
        }
      }
      if (!this.pad && !this.padCooldown && this.timer >= 2.4 && Math.abs(actor.speed) >= 5) {
        const route = actor.yaw + (actor.speed < 0 ? Math.PI : 0)
        const reach = clamp(Math.abs(actor.speed)*2.15,19,45)
        const x = actor.x + Math.sin(route)*reach, z = actor.z + Math.cos(route)*reach
        this.padCooldown = 10
        if (Math.abs(x) < 1975 && Math.abs(z) < 1975 && !blocked?.(x,z,3.2)) {
          this.pad = {x,z,yaw:route,age:0}
          notice ||= 'Caution mat ahead · Amber bands mark the approach.'
        }
      }
      if (!this.previousCar) this.previousCar = {x:actor.x,z:actor.z}
      else {this.previousCar.x=actor.x;this.previousCar.z=actor.z}
    }

    if (actor.stars < 5 || actor.riding) this.canine = null
    else if (this.timer > 1.25) {
      const dog = this.updateCanine(dt,actor,blocked)
      if (dog) {
        const reach = distanceSquared(actor,dog)
        pinned = reach <= 4.35**2 && Math.abs(actor.speed) < 2.4
        if (reach < 12**2 && dog.barkTimer <= 0) {
          dog.barkTimer = 2.9
          bark = true
          notice ||= 'Search dog barking · Stand still to check in or move away.'
        }
      }
    }

    if (actor.stars < 6) this.air = null
    else if (this.timer > .85) {
      const air = this.updateLight(dt,actor)
      illuminated = distanceSquared(actor,air) < 6.8**2 && air.beam > .45
    }

    const slow = this.slowTimer > 0 && Math.abs(actor.speed) > 4 ? Math.exp(-1.18*dt) : 1
    return {notice,illuminated,pinned,slow,bark}
  }

  private crossesMat(actor: Point, pad: Pad) {
    const before = this.previousCar ?? actor
    if (distanceSquared(before,actor) > 11**2) return false
    const sin = Math.sin(pad.yaw), cos = Math.cos(pad.yaw)
    const along = (actor.x-pad.x)*sin + (actor.z-pad.z)*cos
    const from = (before.x-pad.x)*sin + (before.z-pad.z)*cos
    const across = (actor.x-pad.x)*cos - (actor.z-pad.z)*sin
    const previousAcross = (before.x-pad.x)*cos - (before.z-pad.z)*sin
    if (Math.abs(along) < 1 && Math.abs(across) < 3.6) return true
    if (from*along >= 0) return false
    const intersection = previousAcross + (across-previousAcross)*(-from/(along-from))
    return Math.abs(intersection) < 3.6
  }

  private updateCanine(dt: number, actor: PatrolActor, blocked?: SiteTest) {
    if (!this.canine || distanceSquared(this.canine,actor) > 42**2) {
      const x = actor.x + Math.cos(actor.yaw)*9, z = actor.z - Math.sin(actor.yaw)*9
      if (blocked?.(x,z,.5)) return this.canine = null
      return this.canine = {x,z,yaw:actor.yaw,pace:0,barkTimer:0}
    }
    const dog = this.canine, x = actor.x-dog.x, z = actor.z-dog.z, distance = Math.hypot(x,z)
    dog.barkTimer = Math.max(0,dog.barkTimer-dt)
    if (distance > .05) dog.yaw += angleDelta(dog.yaw,Math.atan2(x,z))*ease(9,dt)
    const advance = clamp(distance-3.45,0,dt*4.1)
    const sign = distance < 2.8 ? -1 : 1
    const move = sign < 0 ? Math.min(2.8-distance,dt*3.3) : advance
    const nextX=dog.x+Math.sin(dog.yaw)*move*sign, nextZ=dog.z+Math.cos(dog.yaw)*move*sign
    if (!blocked?.(nextX,nextZ,.45)) {
      dog.x=nextX;dog.z=nextZ
      dog.pace=move/dt
    } else dog.pace=0
    return dog
  }

  private updateLight(dt: number, actor: PatrolActor) {
    const drift = this.timer*.82
    const uncertainty = Math.abs(actor.speed) > 10 ? 8 : 3.2
    const aimX = actor.x + Math.cos(drift)*uncertainty
    const aimZ = actor.z + Math.sin(drift)*uncertainty
    const night = Number.isFinite(actor.night) ? clamp(actor.night,0,1) : 0
    if (!this.air) return this.air = {x:aimX+10,z:aimZ,y:25,yaw:0,beam:night}
    const light = this.air, x = aimX-light.x, z = aimZ-light.z
    light.x+=x*ease(2.25,dt)
    light.z+=z*ease(2.25,dt)
    light.y=24.5 + Math.sin(drift)*1.5
    light.yaw += angleDelta(light.yaw,Math.atan2(Math.cos(drift),Math.sin(drift)))*ease(3.3,dt)
    light.beam = .55 + .39*night + Math.sin(drift*2)*.055
    return light
  }
}
