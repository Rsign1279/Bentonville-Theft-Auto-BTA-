import {patrolTuning} from './pursuitConfig'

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

type Lead = Pose & {speed: number; riding?: boolean}
type RoadSite = Pose & {width?: number}
export interface PatrolEnvironment {
  aim?: Lead
  searching?: boolean
  routeRoadblock?: (x: number, z: number, yaw: number) => RoadSite | null
  covered?: (craftX: number, craftZ: number, lampY: number, targetX: number, targetZ: number) => boolean
  safeAt?: (x: number, z: number) => boolean
  ground?: (x: number, z: number) => number
}

type Pad = Pose & {age: number; width: number; ground?: number}
type Canine = Pose & {pace: number; barkTimer: number}
type Searchlight = Pose & {y: number; lampX: number; lampZ: number; targetX: number; targetZ: number; beam: number; open: boolean}
type CoverSample = {test?: PatrolEnvironment['covered']; next: number; blocked: boolean}

const clearSupport: PatrolSupport = Object.freeze({notice:'',illuminated:false,pinned:false,slow:1,bark:false})
const {roadblock: matTuning, searchDog: dogTuning, searchlight: lightTuning, lookoutStars} = patrolTuning
export const PATROL_BEAM_RADIUS = lightTuning.radius
export const PATROL_MAT_WIDTH = matTuning.width
export const PATROL_LAMP_OFFSET = lightTuning.lampOffset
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
  private lastAim: Lead | null = null
  private readonly groundCover: CoverSample = {next:0,blocked:false}
  private readonly suspectCover: CoverSample = {next:0,blocked:false}

  get cautionMat() { return this.pad as Readonly<Pad> | null }
  get roadblock() { return this.cautionMat }
  get searchDog() { return this.canine as Readonly<Canine> | null }
  get searchlight() { return this.air as Readonly<Searchlight> | null }

  reset() {
    this.timer = this.padCooldown = this.slowTimer = this.stars = 0
    this.previousCar = null
    this.pad = this.canine = this.air = null
    this.lastAim = null
    this.groundCover.test = this.suspectCover.test = undefined
  }

  step(dt: number, actor: PatrolActor, blocked?: SiteTest, environment?: PatrolEnvironment): PatrolSupport {
    if (!actor.outdoor || actor.stars < matTuning.stars || ![actor.x,actor.z,actor.yaw,actor.speed,actor.stars].every(Number.isFinite) ||
      environment?.safeAt?.(actor.x,actor.z)) {
      if (this.stars) this.reset()
      return clearSupport
    }
    if (!Number.isFinite(dt) || dt <= 0 || dt > .25) return clearSupport
    const nextAim = environment?.aim ?? (environment?.searching ? null : actor)
    if (nextAim && [nextAim.x,nextAim.z,nextAim.yaw,nextAim.speed].every(Number.isFinite)) {
      const {x,z,yaw,speed,riding} = nextAim
      if (this.lastAim) Object.assign(this.lastAim,{x,z,yaw,speed,riding})
      else this.lastAim = {x,z,yaw,speed,riding}
    }
    const aim = this.lastAim
    let notice = '', bark = false, pinned = false, illuminated = false
    if (actor.stars > this.stars) {
      notice = actor.stars >= lightTuning.stars ? 'Patrol dispatch · Searchlight support notified.' :
        actor.stars >= lookoutStars ? 'Patrol dispatch · Nearby crews received the lookout.' :
          'Patrol dispatch · Road crews on standby.'
    }
    this.timer += dt
    this.stars = actor.stars
    this.padCooldown = Math.max(0,this.padCooldown-dt)
    this.slowTimer = Math.max(0,this.slowTimer-dt)

    if (this.pad) {
      const pad = this.pad
      pad.age += dt
      if (pad.age > matTuning.duration) this.pad = null
      else if (actor.riding && pad.age >= matTuning.armedAfter && this.crossesMat(actor,pad)) {
        this.pad = null
        this.slowTimer = matTuning.slowDuration
        notice = 'Caution mat · Vehicle eased down briefly.'
      }
    }
    if (!this.pad && !this.padCooldown && this.timer >= matTuning.delay && aim && aim.riding !== false && Math.abs(aim.speed) >= matTuning.minimumSpeed) {
      this.pad = this.placeMat(aim,blocked,environment)
      this.padCooldown = this.pad ? matTuning.cooldown : matTuning.retryAfter
      if (this.pad) notice ||= 'Roadblock ahead · The amber mat slows vehicles.'
    }
    if (actor.riding) {
      if (!this.previousCar) this.previousCar = {x:actor.x,z:actor.z}
      else {this.previousCar.x=actor.x;this.previousCar.z=actor.z}
    } else {
      this.previousCar = null
      this.slowTimer = 0
    }

    if (actor.stars < dogTuning.stars || !aim || aim.riding || environment?.safeAt?.(aim.x,aim.z)) this.canine = null
    else if (this.timer > dogTuning.delay) {
      const dog = this.updateCanine(dt,aim,blocked,environment?.safeAt)
      if (dog) {
        const reach = distanceSquared(actor,dog)
        pinned = !actor.riding && reach <= dogTuning.pinRadius**2 && Math.abs(actor.speed) < 2.4 &&
          !blocked?.((actor.x+dog.x)*.5,(actor.z+dog.z)*.5,.45)
        if (reach < dogTuning.barkRadius**2 && dog.barkTimer <= 0) {
          dog.barkTimer = dogTuning.barkCooldown
          bark = true
          notice ||= 'Search dog barking · Stand still to check in or move away.'
        }
      }
    }

    if (actor.stars < lightTuning.stars || !aim) {
      this.air = null
      this.groundCover.test = this.suspectCover.test = undefined
    } else if (this.timer > lightTuning.delay) {
      const air = this.updateLight(dt,aim,actor.night,environment)
      if (air.open && air.beam > .4 && (actor.x-air.targetX)**2+(actor.z-air.targetZ)**2 < PATROL_BEAM_RADIUS**2) {
        illuminated = !this.covered(this.suspectCover,environment?.covered,air,actor.x,actor.z)
      } else this.suspectCover.test = undefined
    }

    const slow = this.slowTimer > 0 && Math.abs(actor.speed) > 4 ? Math.exp(-matTuning.slowRate*dt) : 1
    return {notice,illuminated,pinned,slow,bark}
  }

  private placeMat(aim: Lead, blocked?: SiteTest, environment?: PatrolEnvironment): Pad | null {
    const route = aim.yaw + (aim.speed < 0 ? Math.PI : 0)
    const tx = Math.sin(route), tz = Math.cos(route)
    const chooseSite = environment?.routeRoadblock
    let site: RoadSite | null
    if (chooseSite) site = chooseSite(aim.x,aim.z,route)
    else {
      const reach = clamp(Math.abs(aim.speed)*2.15,19,65)
      const x = aim.x + tx*reach, z = aim.z + tz*reach
      if (Math.abs(x) >= 1975 || Math.abs(z) >= 1975) return null
      site = {x,z,yaw:route}
    }
    if (!site || ![site.x,site.z,site.yaw].every(Number.isFinite)) return null
    const lead = (site.x-aim.x)*tx+(site.z-aim.z)*tz
    if (lead < 12 || lead > 85 || Math.abs(Math.sin(site.yaw-route)) > .6) return null
    const candidateWidth = site.width ?? PATROL_MAT_WIDTH
    const width = clamp(Number.isFinite(candidateWidth) ? candidateWidth : PATROL_MAT_WIDTH,2.5,PATROL_MAT_WIDTH), half = width*.5
    const sx = Math.sin(site.yaw), sz = Math.cos(site.yaw)
    let low = Infinity, high = -Infinity
    for (const across of [-half,-half*.5,0,half*.5,half]) {
      for (const along of [-1.7,0,1.7]) {
        const edgeX = site.x+sz*across+sx*along, edgeZ = site.z-sx*across+sz*along
        if (environment?.safeAt?.(edgeX,edgeZ) || blocked?.(edgeX,edgeZ,.62)) return null
        if (environment?.ground) {
          const height = environment.ground(edgeX,edgeZ)
          if (!Number.isFinite(height)) return null
          low = Math.min(low,height)
          high = Math.max(high,height)
        }
      }
    }
    if (high-low > .10) return null
    return {x:site.x,z:site.z,yaw:site.yaw,width,age:0,ground:Number.isFinite(high) ? high : undefined}
  }

  private crossesMat(actor: Point, pad: Pad) {
    const before = this.previousCar ?? actor
    if (distanceSquared(before,actor) > 11**2) return false
    const sin = Math.sin(pad.yaw), cos = Math.cos(pad.yaw)
    const along = (actor.x-pad.x)*sin + (actor.z-pad.z)*cos
    const from = (before.x-pad.x)*sin + (before.z-pad.z)*cos
    const across = (actor.x-pad.x)*cos - (actor.z-pad.z)*sin
    const previousAcross = (before.x-pad.x)*cos - (before.z-pad.z)*sin
    const half = pad.width/2+.15
    if (Math.abs(along) < 1 && Math.abs(across) < half) return true
    if (from*along >= 0) return false
    const intersection = previousAcross + (across-previousAcross)*(-from/(along-from))
    return Math.abs(intersection) < half
  }

  private updateCanine(dt: number, actor: Pose, blocked?: SiteTest, safeAt?: PatrolEnvironment['safeAt']) {
    if (!this.canine || distanceSquared(this.canine,actor) > 42**2) {
      const x = actor.x + Math.cos(actor.yaw)*9, z = actor.z - Math.sin(actor.yaw)*9
      if (safeAt?.(x,z) || blocked?.(x,z,.5)) return this.canine = null
      return this.canine = {x,z,yaw:actor.yaw,pace:0,barkTimer:0}
    }
    const dog = this.canine, x = actor.x-dog.x, z = actor.z-dog.z, distance = Math.hypot(x,z)
    dog.barkTimer = Math.max(0,dog.barkTimer-dt)
    if (distance > .05) dog.yaw += angleDelta(dog.yaw,Math.atan2(x,z))*ease(9,dt)
    const advance = clamp(distance-3.45,0,dt*4.1)
    const sign = distance < 2.8 ? -1 : 1
    const move = sign < 0 ? Math.min(2.8-distance,dt*3.3) : advance
    const nextX=dog.x+Math.sin(dog.yaw)*move*sign, nextZ=dog.z+Math.cos(dog.yaw)*move*sign
    if (!safeAt?.(nextX,nextZ) && !blocked?.(nextX,nextZ,.45)) {
      dog.x=nextX;dog.z=nextZ
      dog.pace=move/dt
    } else dog.pace=0
    return dog
  }

  private updateLight(dt: number, aim: Pose, night: number, environment?: PatrolEnvironment) {
    const drift = this.timer*.7
    const sweep = environment?.searching ? 16 : 8.8
    const orbitX = aim.x + Math.cos(drift*.62)*19
    const orbitZ = aim.z + Math.sin(drift*.62)*19
    const y = Math.max(environment?.ground?.(orbitX,orbitZ) ?? 0,environment?.ground?.(aim.x,aim.z) ?? 0)+28
    const light = this.air ??= {x:orbitX,z:orbitZ,y,yaw:aim.yaw,lampX:orbitX,lampZ:orbitZ,
      targetX:aim.x,targetZ:aim.z,beam:0,open:false}
    const dx = orbitX-light.x, dz = orbitZ-light.z
    const progress = Math.min(ease(2.25,dt),dt*32/Math.max(.01,Math.hypot(dx,dz)))
    light.x += dx*progress
    light.z += dz*progress
    const floor = (environment?.ground?.(light.x,light.z) ?? 0)+19
    light.y = Math.max(floor,light.y+(y-light.y)*ease(1.8,dt))
    light.yaw += angleDelta(light.yaw,Math.atan2(-Math.sin(drift*.62),Math.cos(drift*.62)))*ease(3.3,dt)
    light.lampX = light.x+Math.sin(light.yaw)*.72
    light.lampZ = light.z+Math.cos(light.yaw)*.72
    const scan = ease(2.7,dt)
    light.targetX += (aim.x + Math.cos(drift)*sweep-light.targetX)*scan
    light.targetZ += (aim.z + Math.sin(drift*1.72)*sweep-light.targetZ)*scan
    light.beam = .64 + .33*(Number.isFinite(night) ? clamp(night,0,1) : 0) + Math.sin(drift*2)*.03
    if (environment?.safeAt?.(light.targetX,light.targetZ)) {
      light.open = false
      this.groundCover.test = undefined
    } else {
      light.open = !this.covered(this.groundCover,environment?.covered,light,light.targetX,light.targetZ)
    }
    return light
  }

  private covered(sample: CoverSample, test: PatrolEnvironment['covered'], light: Searchlight, x: number, z: number) {
    if (!test) {
      sample.test = undefined
      return false
    }
    if (sample.test !== test || this.timer + 1e-8 >= sample.next) {
      sample.test = test
      sample.next = this.timer + lightTuning.coverInterval
      sample.blocked = test(light.lampX,light.lampZ,light.y-PATROL_LAMP_OFFSET,x,z)
    }
    return sample.blocked
  }
}
