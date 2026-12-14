import { campaignLeadLooks } from '../../entities/leadLooks'
import type { LeadAppearance } from '../../entities/leadAppearance'
import type { Models } from '../../entities/models'
import { Ped } from '../../entities/ped'
import { views } from '../../world/mapData'
import { detourMayaLook } from './castLooks'
import { DETOUR_PLACES, type DetourMap } from './places'
import type { LeadId } from './types'

type Point = readonly [x: number, y: number, z: number]
type Floor = (x: number, z: number) => number
type CameraPose = (eye: Point, aim: Point) => void
type Clearance = (x: number, z: number, toX: number, toZ: number, y: number, toY: number) => number
type Shadow = (x: number, y: number, z: number, yaw: number) => void
type Location = Readonly<{x: number; z: number}>
type Actor = Location & Readonly<{yaw?: number; vehicle?: string | null; lead?: LeadId}>
export type DialogueFraming = Readonly<{speaker: string; actor: Actor; target?: Location | null; shop?: boolean}>

type Shot = {eye: Point; aim: Point; drift: Point}
type Mark = {x: number; z: number; yaw: number}
type CastId = LeadId | 'maya'
type IntroCoverage = 'square' | 'couple' | 'shop'
const {x: garageX, z: garageZ} = DETOUR_PLACES.garage
const castMarks: Record<CastId, Mark> = {
  raul: {x: garageX - 1.24, z: garageZ - 2.40, yaw: Math.PI - .55},
  samantha: {x: garageX + .82, z: garageZ - 2.56, yaw: -Math.PI + .52},
  maya: {x: garageX + 2.45, z: garageZ - 1.74, yaw: -Math.PI + .62},
}
const loanMarks = {
  lead: {x: garageX - .84, z: garageZ - 2.33, yaw: Math.PI - .66},
  maya: {x: garageX + .98, z: garageZ - 2.13, yaw: -Math.PI + .68},
} as const

// Authored against the shop's open apron. The scene does not move the saved cast or the van.
const coverage: Record<'wide' | CastId, Shot> = {
  wide: {eye: [garageX - .25, 2.05, garageZ - 7.3], aim: [garageX - .21, .96, garageZ - 2.52], drift: [.60, -.12, .22]},
  raul: {eye: [garageX - 2.95, 1.86, garageZ - 6], aim: [garageX - .82, 1.04, garageZ - 2.54], drift: [.33, .03, .19]},
  samantha: {eye: [garageX + 2.15, 1.77, garageZ - 5.9], aim: [garageX + .50, 1.03, garageZ - 2.56], drift: [-.30, .025, .2]},
  maya: {eye: [garageX + 4.15, 1.98, garageZ - 5.6], aim: [garageX + 1.67, 1.03, garageZ - 2.22], drift: [-.21, -.08, .19]},
}
const portraitCoverage: Record<Exclude<IntroCoverage, 'square'>, Shot> = {
  couple: {eye: [garageX - .25, 1.96, garageZ - 8.2], aim: [garageX - .21, .96, garageZ - 2.48], drift: [.15, -.07, .16]},
  shop: {eye: [garageX + .59, 2.16, garageZ - 10.4], aim: [garageX + .58, .95, garageZ - 2.23], drift: [.13, -.08, .17]},
}
const loanCoverage: Record<'lead' | 'maya' | 'wide', Shot> = {
  lead: {eye: [garageX - 2.16, 2.05, garageZ - 7.25], aim: [garageX - .27, .98, garageZ - 2.28], drift: [.20, -.06, .16]},
  maya: {eye: [garageX + 2.04, 1.98, garageZ - 7.18], aim: [garageX + .35, .98, garageZ - 2.22], drift: [-.18, -.07, .16]},
  wide: {eye: [garageX + .06, 1.94, garageZ - 7.8], aim: [garageX + .06, .96, garageZ - 2.22], drift: [.10, -.05, .14]},
}

class StagedActor extends Ped {
  constructor(look: LeadAppearance) {
    super(look.variant)
    this.hero = true
    this.heroAppearance = look
  }
}

function castId(speaker: string): CastId | undefined {
  const name = speaker.trim().toLowerCase().split(/\s+/, 1)[0]
  return name === 'raul' || name === 'samantha' || name === 'maya' ? name : undefined
}

const fixed = (x: number, y: number, z: number): Point => [x, y, z]
const clipAmount = (amount: number) => Number.isFinite(amount) ? Math.min(1, Math.max(amount, 0)) : 0
const smooth = (linear: number) => linear * linear * (3 - 2 * linear)

/** Local cinematography, driven by the subtitle's beat instead of the simulation clock. */
export class DetourCinematics {
  private mode: 'intro' | 'loan' | 'exchange' | null = null
  private shot = 0
  private introCoverage: IntroCoverage = 'square'
  private speaker: CastId | undefined
  private time = 0
  private motion = true
  private exchange: {left: Point; right: Point; behind: Point; aim: Point} | null = null
  private loanLead: LeadId = 'raul'
  private cast: Record<CastId, StagedActor> | null = null

  constructor(private readonly ground: Floor, private readonly map?: DetourMap) {}

  get active() { return this.mode !== null }
  get intro() { return this.mode === 'intro' }
  get stagesCast() { return this.mode === 'intro' || this.mode === 'loan' }

  beginIntro() {
    this.end()
    this.mode = 'intro'
  }

  setBeat(index: number, speaker = '', authoredCoverage?: IntroCoverage) {
    if (!this.intro) return
    this.shot = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0
    this.speaker = castId(speaker)
    this.introCoverage = authoredCoverage ?? (this.shot === 0 ? 'square' : this.speaker === 'maya' ? 'shop' : 'couple')
    this.time = 0
  }

  beginDialogue({speaker, actor, target, shop}: DialogueFraming) {
    this.end()
    if (actor.vehicle || !Number.isFinite(actor.x) || !Number.isFinite(actor.z)) return false

    const listedSpeaker = castId(speaker)
    const garage = this.map?.places.garage ?? DETOUR_PLACES.garage
    if (shop && target && Math.hypot(target.x - garage.x, target.z - garage.z) < 1 &&
        Math.hypot(actor.x - garage.x, actor.z - garage.z) <= 5) {
      this.loanLead = actor.lead ?? 'raul'
      this.speaker = listedSpeaker
      this.mode = 'loan'
      return true
    }

    const heading = typeof actor.yaw === 'number' && Number.isFinite(actor.yaw) ? actor.yaw : 0
    let dx = Math.sin(heading), dz = Math.cos(heading), separation = 0
    if (target) {
      const distance = Math.hypot(target.x - actor.x, target.z - actor.z)
      if (distance >= .8 && distance <= 5.2) {
        dx = (target.x - actor.x) / distance
        dz = (target.z - actor.z) / distance
        separation = distance
      }
    }

    const bias = listedSpeaker === 'raul' || listedSpeaker === 'samantha' ? .41 : .56
    const x = actor.x + dx * separation * bias, z = actor.z + dz * separation * bias
    const base = this.ground(actor.x, actor.z)
    if (!Number.isFinite(base)) return false
    const range = 2.8 + Math.min(1.55, separation * .24)
    const near = separation ? -.58 : range * .84
    const side = separation ? range : range * .54
    this.exchange = {
      left: fixed(x + dx * near + dz * side, base + 1.92, z + dz * near - dx * side),
      right: fixed(x + dx * near - dz * side, base + 1.92, z + dz * near + dx * side),
      behind: fixed(x - dx * range - dz * .45, base + 1.96, z - dz * range + dx * .45),
      aim: fixed(x, base + 1.04, z),
    }
    this.mode = 'exchange'
    return true
  }

  end() {
    this.mode = null
    this.shot = 0
    this.introCoverage = 'square'
    this.time = 0
    this.speaker = undefined
    this.exchange = null
  }

  frame(dt: number, setCamera: CameraPose, clearance: Clearance, reducedMotion = false, aspect = 16 / 9) {
    if (!this.active) return false
    this.motion = !reducedMotion
    if (Number.isFinite(dt) && dt > 0) this.time += Math.min(dt, .1)

    if (this.exchange) {
      const {left, right, behind, aim} = this.exchange
      const sideA = this.portraitOffset(left, aim, aspect, .75)
      const sideB = this.portraitOffset(right, aim, aspect, .75)
      const a = this.visibleFraction(clearance, aim, sideA), b = this.visibleFraction(clearance, aim, sideB)
      const eye = a >= b ? sideA : sideB, fraction = Math.max(a, b)
      if (fraction >= .72) return this.clippedCamera(setCamera, eye, aim, fraction)
      const rear = this.portraitOffset(behind, aim, aspect, .75)
      const c = this.visibleFraction(clearance, aim, rear)
      return c > fraction ? this.clippedCamera(setCamera, rear, aim, c) : this.clippedCamera(setCamera, eye, aim, fraction)
    }

    if (this.mode === 'loan') {
      const primary = aspect < .78 ? loanCoverage.wide : loanCoverage[this.speaker === 'maya' ? 'maya' : 'lead']
      return this.authoredCamera(setCamera, clearance, primary, loanCoverage.wide, reducedMotion, aspect)
    }

    if (this.introCoverage === 'square') {
      // The established title camera is already a clear, elevated view of the Square.
      const overview = this.map?.overview ?? views.square
      setCamera(overview.eye, overview.look)
      return true
    }

    const wide = aspect < .78 ? portraitCoverage[this.introCoverage] : coverage.wide
    const primary = aspect < .78 || this.shot === 1 ? wide : coverage[this.speaker ?? 'wide']
    return this.authoredCamera(setCamera, clearance, primary, wide, reducedMotion, aspect)
  }

  draw(models: Models, shadow?: Shadow) {
    if (!this.stagesCast || this.intro && this.introCoverage === 'square') return
    this.cast ??= {raul: new StagedActor(campaignLeadLooks.raul), samantha: new StagedActor(campaignLeadLooks.samantha), maya: new StagedActor(detourMayaLook)}
    if (this.mode === 'loan') {
      this.drawActor(models, this.loanLead, shadow, loanMarks.lead)
      this.drawActor(models, 'maya', shadow, loanMarks.maya)
      return
    }
    this.drawActor(models, 'raul', shadow)
    this.drawActor(models, 'samantha', shadow)
    if (this.introCoverage === 'shop') this.drawActor(models, 'maya', shadow)
  }

  private portraitOffset(eye: Point, aim: Point, aspect: number, designAspect: number): Point {
    if (!(aspect > 0 && aspect < designAspect)) return eye
    const scale = Math.min(1.7, designAspect / aspect)
    return fixed(aim[0] + (eye[0] - aim[0]) * scale, eye[1], aim[2] + (eye[2] - aim[2]) * scale)
  }

  private authoredCamera(setCamera: CameraPose, clearance: Clearance, shot: Shot, wide: Shot, reduced: boolean, aspect: number) {
    if (this.map) {
      const garage = this.map.places.garage
      const translate = ([x,y,z]: Point): Point => [x+garage.x-garageX,y+this.ground(garage.x,garage.z),z+garage.z-garageZ]
      shot = {...shot,eye:translate(shot.eye),aim:translate(shot.aim)}
      wide = {...wide,eye:translate(wide.eye),aim:translate(wide.aim)}
    }
    const drift = shot.drift
    const progress = reduced ? 0 : smooth(Math.min(1, this.time / 3.2))
    const moved = fixed(shot.eye[0] + drift[0] * progress, shot.eye[1] + drift[1] * progress, shot.eye[2] + drift[2] * progress)
    const eye = this.portraitOffset(moved, shot.aim, aspect, .46)
    if (this.clippedCamera(setCamera, eye, shot.aim, this.visibleFraction(clearance, shot.aim, eye))) return true
    const fallback = this.portraitOffset(wide.eye, wide.aim, aspect, .46)
    return this.clippedCamera(setCamera, fallback, wide.aim, this.visibleFraction(clearance, wide.aim, fallback))
  }

  private visibleFraction(clearance: Clearance, aim: Point, eye: Point) {
    return clipAmount(clearance(aim[0], aim[2], eye[0], eye[2], aim[1], eye[1]))
  }

  private clippedCamera(setCamera: CameraPose, eye: Point, aim: Point, fraction: number) {
    if (fraction < .46) return false
    setCamera(fraction === 1 ? eye : fixed(aim[0] + (eye[0] - aim[0]) * fraction,
      aim[1] + (eye[1] - aim[1]) * fraction, aim[2] + (eye[2] - aim[2]) * fraction), aim)
    return true
  }

  private drawActor(models: Models, id: CastId, shadow?: Shadow, mark = castMarks[id]) {
    if (models.remaining('box') < 32 || models.remaining('round') < 12) return
    const actor = this.cast![id]
    if(this.map){
      const garage=this.map.places.garage
      mark={...mark,x:mark.x+garage.x-garageX,z:mark.z+garage.z-garageZ}
    }
    const y = this.ground(mark.x, mark.z)
    if (!Number.isFinite(y)) return
    const focus = this.speaker === 'maya' && id !== 'maya' ? .13 : 0
    const time = this.motion ? this.time : 0
    const yaw = mark.yaw + focus + Math.sin(time * 1.2) * .06
    const nod = id === this.speaker ? .024 * Math.sin(time * 6) : 0
    actor.life = time + (id === 'samantha' ? .6 : 0)
    actor.draw(models, {x: mark.x, y, z: mark.z, yaw, pitch: nod})
    shadow?.(mark.x, y, mark.z, yaw)
  }
}
