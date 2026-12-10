// Round three, Package A: branch-and-card tree models. A crown is a handful of
// leaf lobes around boughs that fork off the trunk; each lobe holds several
// crossed leaf cards. Every card carries the outward crown direction, which the
// shader uses as its normal, so a crown shades as one rounded mass (sun side
// bright, underside dark) instead of a pile of flat boards. Pines and cedars
// are whorls of drooping boughs that narrow to a leader.
import * as T from 'three'
import type {CanopyForm} from './leafAtlas'

export type CanopyTree = {
  x: number; y: number; z: number
  height: number
  /** Crown radius in metres. */
  spread: number
  form: CanopyForm
  variant: 0 | 1
  /** Leaf colour relative to the atlas mean (about 1). */
  tint: T.Color
  bark: number
  seed: number
}

export type WoodPart = {matrix: T.Matrix4; color: T.Color}
export type LeafCard = {matrix: T.Matrix4; color: T.Color; cell: number; crown: T.Vector3}
export type CardModel = {wood: WoodPart[]; leaves: LeafCard[]}

export const LEAVES_PER_TREE = 72
export const WOOD_PER_TREE = 24
export const LEAVES_PER_SHRUB = 7

const up = new T.Vector3(0, 1, 0)
const stamp = new T.Object3D()
const offset = new T.Vector3()
const golden = 2.39996323
const tau = Math.PI * 2

export function random(seed: number) {
  let s = (seed * 0xffffffff) >>> 0 ^ 0x5bd1e995
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

const shapes: Record<Exclude<CanopyForm, 'pine'>, {fork: number; top: number; ry: number; lobes: number; lobeR: number; card: number}> = {
  oak: {fork: .34, top: .63, ry: .31, lobes: 9, lobeR: .5, card: .78},
  maple: {fork: .42, top: .67, ry: .33, lobes: 8, lobeR: .46, card: .74},
  dogwood: {fork: .26, top: .6, ry: .3, lobes: 7, lobeR: .5, card: .8},
}

export function buildCardModel(tree: CanopyTree): CardModel {
  return tree.form === 'pine' ? conifer(tree) : broadleaf(tree)
}

function limb(wood: WoodPart[], from: T.Vector3, to: T.Vector3, radius: number, color: T.Color) {
  offset.subVectors(to, from)
  const length = offset.length()
  if (length < 1e-3) return
  stamp.position.copy(from).addScaledVector(offset, .5)
  stamp.quaternion.setFromUnitVectors(up, offset.multiplyScalar(1 / length))
  stamp.scale.set(radius, length, radius)
  stamp.updateMatrix()
  wood.push({matrix: stamp.matrix.clone(), color})
}

function card(leaves: LeafCard[], x: number, y: number, z: number, size: number, rx: number, ry: number, rz: number,
  color: T.Color, cell: number, crown: T.Vector3, stretch = 1) {
  stamp.position.set(x, y, z)
  stamp.rotation.set(rx, ry, rz, 'YXZ')
  stamp.scale.set(size, size * stretch, size)
  stamp.updateMatrix()
  leaves.push({matrix: stamp.matrix.clone(), color, cell, crown})
}

function broadleaf(tree: CanopyTree): CardModel {
  const {x, y, z, height: h, spread, tint, variant} = tree
  const shape = shapes[tree.form as Exclude<CanopyForm, 'pine'>]
  const r = random(tree.seed + .137)
  const wood: WoodPart[] = [], leaves: LeafCard[] = []
  const bark = new T.Color(tree.bark)
  const cell = ({oak: 0, maple: 1, dogwood: 3} as const)[tree.form as 'oak' | 'maple' | 'dogwood'] + variant * 4
  const lean = (r() - .5) * h * .05, leanZ = (r() - .5) * h * .05
  const base = new T.Vector3(x, y - .2, z)
  const fork = new T.Vector3(x + lean * .4, y + h * shape.fork, z + leanZ * .4)
  const centre = new T.Vector3(x + lean, y + h * shape.top, z + leanZ)
  const rx = spread, ry = h * shape.ry
  const leader = new T.Vector3(x + lean, y + h * (shape.top + shape.ry * .55), z + leanZ)
  limb(wood, base, fork, h * .029, bark.clone().multiplyScalar(.92))
  limb(wood, fork, leader, h * .017, bark.clone().multiplyScalar(1.02))
  const yaw = r() * tau
  const crown = new T.Vector3()
  for (let i = 0; i < shape.lobes; i++) {
    const t = (i + .5) / shape.lobes
    // Lobes cover the upper crown and the sides; the lowest hang a little.
    const polar = .25 + t * 1.55 + (r() - .5) * .25, around = yaw + i * golden
    const dx = Math.sin(polar) * Math.cos(around), dy = Math.cos(polar), dz = Math.sin(polar) * Math.sin(around)
    const reach = .6 + r() * .18
    const lobe = new T.Vector3(centre.x + dx * rx * reach, centre.y + dy * ry * reach, centre.z + dz * rx * reach)
    const socket = new T.Vector3(x + lean * .6, y + h * (shape.fork + (shape.top - shape.fork) * (.25 + .5 * r())), z + leanZ * .6)
    const elbow = socket.clone().lerp(lobe, .55)
    elbow.y += h * .04
    limb(wood, socket, elbow, h * (.0105 - t * .002), bark)
    limb(wood, elbow, lobe, h * .006, bark.clone().multiplyScalar(1.08))
    const lobeR = spread * shape.lobeR
    for (let k = 0; k < 7; k++) {
      const a = r() * tau, b = Math.acos(1 - 2 * r()), d = Math.cbrt(r()) * lobeR * .8
      const px = lobe.x + Math.sin(b) * Math.cos(a) * d, py = lobe.y + Math.cos(b) * d * .7, pz = lobe.z + Math.sin(b) * Math.sin(a) * d
      crown.set((px - centre.x) / rx, (py - centre.y) / ry + .25, (pz - centre.z) / rx).normalize()
      const height01 = Math.min(1, Math.max(0, (py - (centre.y - ry)) / (2 * ry)))
      const shade = (.66 + height01 * .38) * (.9 + r() * .2)
      card(leaves, px, py, pz, spread * shape.card * (.8 + r() * .35), (r() - .5) * 1.2, r() * tau, (r() - .5) * 1.1,
        tint.clone().multiplyScalar(shade), cell, crown.clone())
    }
  }
  // Shaded inner cards fill the gaps between lobes so the crown never reads as hollow.
  for (let k = 0; k < 6; k++) {
    const a = yaw + k * golden
    const px = centre.x + Math.cos(a) * rx * .3, py = centre.y + (r() - .35) * ry * .6, pz = centre.z + Math.sin(a) * rx * .3
    crown.set(Math.cos(a), .35, Math.sin(a)).normalize()
    card(leaves, px, py, pz, spread * 1.05, (r() - .5) * .8, r() * tau, (r() - .5) * .8, tint.clone().multiplyScalar(.56), cell, crown.clone())
  }
  return {wood, leaves}
}

function conifer(tree: CanopyTree): CardModel {
  const {x, y, z, height: h, spread, tint, variant} = tree
  const cedar = variant === 1
  const r = random(tree.seed + .517)
  const wood: WoodPart[] = [], leaves: LeafCard[] = []
  const bark = new T.Color(tree.bark).multiplyScalar(cedar ? .9 : 1.05)
  const cell = 2 + variant * 4
  const top = new T.Vector3(x, y + h * .99, z)
  limb(wood, new T.Vector3(x, y - .2, z), new T.Vector3(x, y + h * .55, z), h * (cedar ? .03 : .024), bark)
  limb(wood, new T.Vector3(x, y + h * .55, z), top, h * .012, bark)
  const whorls = cedar ? 11 : 10, first = cedar ? .1 : .3
  const crown = new T.Vector3()
  let around = r() * tau
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1)
    const level = y + h * (first + (.93 - first) * t)
    const radius = spread * (cedar ? .95 * (1 - t * .82) : 1.05 * (1 - t) ** .85 + .12)
    const boughs = cedar ? 6 : 5
    for (let b = 0; b < boughs; b++) {
      around += golden + (r() - .5) * .3
      const cx = Math.cos(around), cz = Math.sin(around)
      const droop = cedar ? .05 : .12 + (1 - t) * .1
      const reach = radius * (.5 + r() * .12)
      const px = x + cx * reach, pz = z + cz * reach, py = level - radius * droop
      if (!cedar && w < 4 && b < 3) limb(wood, new T.Vector3(x, level + .2, z), new T.Vector3(px, py, pz), h * .006, bark)
      crown.set(cx, .45 + t * .6, cz).normalize()
      // Card "up" runs out along the bough; it droops and rolls a little.
      stamp.position.set(px, py, pz)
      const shade = (.62 + t * .42) * (.9 + r() * .2)
      const size = Math.max(radius * (cedar ? 1.05 : 1.15), h * .09)
      const pitch = Math.PI / 2 + droop * 1.5 + (r() - .5) * .25
      card(leaves, px, py, pz, size, pitch, Math.atan2(cx, cz), (r() - .5) * .7, tint.clone().multiplyScalar(shade), cell, crown.clone())
    }
  }
  crown.set(0, 1, 0)
  card(leaves, x, y + h * .93, z, h * .16, 0, r() * tau, 0, tint.clone().multiplyScalar(1.02), cell, crown.clone(), 1.3)
  return {wood, leaves}
}

/** A low shrub: seven cards in a dome. */
export function buildShrubModel(x: number, y: number, z: number, size: number, rise: number, tint: T.Color, seed: number, cell: number): LeafCard[] {
  const r = random(seed + .91)
  const leaves: LeafCard[] = []
  for (let k = 0; k < LEAVES_PER_SHRUB; k++) {
    const a = k * golden + r(), d = k === 0 ? 0 : size * (.35 + r() * .3)
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = y + rise * (k === 0 ? .55 : .35 + r() * .2)
    const crown = new T.Vector3(Math.cos(a) * (k ? 1 : 0), 1.1, Math.sin(a) * (k ? 1 : 0)).normalize()
    card(leaves, px, py, pz, size * (k === 0 ? 1.3 : 1) * (.85 + r() * .3), (r() - .5) * .5, r() * tau, (r() - .5) * .5,
      tint.clone().multiplyScalar(.78 + r() * .3), cell, crown, Math.max(.55, rise / size * .9))
  }
  return leaves
}
