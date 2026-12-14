import {clamp} from '../core/time'

type LegacyWaterBodyId = 'northLake' | 'museumPond' | 'colerCreek' | 'memorialPool' | 'commonsPool'
export type WaterBodyId = LegacyWaterBodyId | 'replicaWater'
export type WaterPoint = {x: number; z: number}
export type WaterAccess = WaterPoint & {yaw: number}
export type WaterLadder = {rungs: WaterPoint; exit: WaterAccess; deckHeight?: number}
type CreekPoint = WaterPoint & {halfWidth: number}

export type WaterFootprint =
  | {kind: 'ellipse'; x: number; z: number; radiusX: number; radiusZ: number}
  | {kind: 'rect'; x: number; z: number; halfWidth: number; halfDepth: number}
  | {kind: 'sampled'; margin(x:number,z:number):number; bottom(x:number,z:number):number}
  | {kind: 'ribbon'; points: readonly CreekPoint[]; banks: readonly WaterPoint[]}

export interface WaterBody {
  id: WaterBodyId
  name: string
  surface: number
  minDepth: number
  maxDepth: number
  shape: WaterFootprint
  room?: 'commons' | 'replica'
  exits?: readonly WaterAccess[]
  ladders?: readonly WaterLadder[]
}

export type WaterBedObstacle = WaterPoint & {w: number; d: number; bottom: number; top: number; kind: 'rock' | 'log'}
const dockLadder = {
  rungs: {x: -417.31, z: -1326.34},
  exit: {x: -416.79, z: -1326.34, yaw: Math.PI / 2},
  deckHeight: .407,
} as const satisfies WaterLadder

export const northLakeDock = {
  x: -416, z: -1321.786, w: 2.57, d: 15.548, bottom: .12, top: dockLadder.deckHeight,
  posts: [-1.19, 1.19].flatMap(dx => [-2.3, -6.1, -9.9, -14].map(dz => ({
    x: -416 + dx, z: -1314 + dz, w: .21, d: .21, bottom: -1.66, top: .767,
  }))),
} as const

function creekOutline(points: readonly CreekPoint[]) {
  const sides = [-1, 1].map(side => {
    return points.map(({x, z, halfWidth}, index) => {
      const a = points[Math.max(0, index - 1)], b = points[Math.min(index + 1, points.length - 1)]
      const dx = b.x - a.x, dz = b.z - a.z
      const width = halfWidth * side / Math.hypot(dx, dz)
      return {x: x - dz * width, z: z + dx * width}
    })
  })
  return [...sides[0], ...sides[1].reverse()]
}

// This short fictional creek reach runs inside the Coler loop, off the trail.
const creekPoints: readonly CreekPoint[] = [
  {x: -1036, z: 1013, halfWidth: .25}, {x: -1050, z: 1022, halfWidth: 2.4},
  {x: -1065, z: 1029, halfWidth: 2.8}, {x: -1080, z: 1041, halfWidth: 3.1},
  {x: -1098, z: 1053, halfWidth: 2.3}, {x: -1115, z: 1059, halfWidth: 3.2},
  {x: -1133, z: 1064, halfWidth: 2.7}, {x: -1146, z: 1072, halfWidth: .25},
]

const commonsLadders: readonly WaterLadder[] = [6186.8, 6197.99].map(z => ({
  rungs: {x: 7063.6, z},
  exit: {x: 7064.38, z, yaw: Math.PI / 2},
}))

export const memorialPoolDeckHeight = .152
const memorialLadders: readonly WaterLadder[] = [-413, -397].map(z => ({
  rungs: {x: 1720, z},
  exit: {x: 1720.82, z, yaw: Math.PI / 2},
  deckHeight: memorialPoolDeckHeight,
}))

export const waterBodies: Readonly<Record<LegacyWaterBodyId, WaterBody>> = {
  northLake: {
    id: 'northLake', name: 'Lake Bella Vista', surface: .195, minDepth: .24, maxDepth: 10.74,
    shape: {kind: 'ellipse', x: -416, z: -1490, radiusX: 198.5, radiusZ: 175},
    exits: [dockLadder.exit, {x: -416, z: -1314, yaw: Math.PI}],
    ladders: [dockLadder],
  },
  museumPond: {
    id: 'museumPond', name: 'Crystal Bridges Pond', surface: .207, minDepth: .18, maxDepth: 4.4,
    shape: {kind: 'ellipse', x: 329, z: -751, radiusX: 156.5, radiusZ: 108.5},
    exits: [{x: 206, z: -657, yaw: Math.PI}],
  },
  colerCreek: {
    id: 'colerCreek', name: 'Coler Creek', surface: -.035, minDepth: .10, maxDepth: .65,
    shape: {kind: 'ribbon', points: creekPoints, banks: creekOutline(creekPoints)},
  },
  memorialPool: {
    id: 'memorialPool', name: 'Memorial Park Pool', surface: .12, minDepth: 1.2, maxDepth: 1.95,
    shape: {kind: 'rect', x: 1700, z: -405, halfWidth: 20, halfDepth: 13},
    exits: [...memorialLadders.map(ladder => ladder.exit), {x: 1700, z: -419.1, yaw: Math.PI}],
    ladders: memorialLadders,
  },
  commonsPool: {
    id: 'commonsPool', name: 'Community Center Pool', surface: .125, minDepth: 1.6, maxDepth: 1.85, room: 'commons',
    shape: {kind: 'rect', x: 7057.5, z: 6191.6, halfWidth: 6.1, halfDepth: 7.8},
    exits: [...commonsLadders.map(ladder => ladder.exit), {x: 7057.5, z: 6200.4, yaw: 0}],
    ladders: commonsLadders,
  },
}

const outdoorBodies = [waterBodies.northLake, waterBodies.museumPond, waterBodies.colerCreek, waterBodies.memorialPool]

/** Positive in the water. Ellipse distances use the shorter radius as their scale. */
export function waterMargin(body: WaterBody, x: number, z: number) {
  const shape = body.shape
  if (shape.kind === 'sampled') return shape.margin(x,z)
  if (shape.kind === 'ellipse') {
    const radius = Math.hypot((x - shape.x) / shape.radiusX, (z - shape.z) / shape.radiusZ)
    return (1 - radius) * Math.min(shape.radiusX, shape.radiusZ)
  }
  if (shape.kind === 'rect') return Math.min(shape.halfWidth - Math.abs(x - shape.x), shape.halfDepth - Math.abs(z - shape.z))

  // Reject the common out-of-region case before testing the short polygon boundary.
  if (x < -1152 || x > -1030 || z < 1006 || z > 1079) {
    return -Math.hypot(Math.max(0, -1152 - x, x + 1030), Math.max(0, 1006 - z, z - 1079)) - 3
  }
  const ring = shape.banks
  let inside = false, closest = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b.x - a.x, dz = b.z - a.z
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
    closest = Math.min(closest, (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2)
    if ((a.z > z) !== (b.z > z) && x < a.x + (z - a.z) * dx / dz) inside = !inside
  }
  return Math.sqrt(closest) * (inside ? 1 : -1)
}

export function waterBodyAt(x: number, z: number, room?: string) {
  if (room) return room === 'commons' && waterMargin(waterBodies.commonsPool, x, z) > 0 ? waterBodies.commonsPool : undefined
  return outdoorBodies.find(body => waterMargin(body, x, z) > 0)
}

export function waterBottom(body: WaterBody, x: number, z: number) {
  if (body.shape.kind === 'sampled') return body.shape.bottom(x,z)
  const margin = waterMargin(body, x, z)
  if (body.id === 'northLake') return body.surface - (.24 + 10.5 * clamp(margin / (175 * .43), 0, 1) ** .87)
  const gradient = body.id === 'museumPond' ? 36 : body.id === 'colerCreek' ? 2.5 : 6
  const depth = body.minDepth + (body.maxDepth - body.minDepth) * clamp(margin / gradient, 0, 1)
  return body.surface - depth
}

const bedObject = (id: LegacyWaterBodyId, kind: WaterBedObstacle['kind'], x: number, z: number, w: number, d: number, h: number) => {
  const bottom = waterBottom(waterBodies[id], x, z) - .12
  return {kind, x, z, w, d, bottom, top: bottom + h}
}

export const waterBedObstacles: Readonly<Partial<Record<WaterBodyId, readonly WaterBedObstacle[]>>> = {
  northLake: [
    bedObject('northLake', 'rock', -426.4, -1332.1, 2.3, 2.15, 1.13),
    bedObject('northLake', 'rock', -429.1, -1340.7, 3.07, 2.46, 1.44),
    bedObject('northLake', 'rock', -406.4, -1341, 2.1, 2.7, 1.09),
    bedObject('northLake', 'log', -407.8, -1327.9, 1.18, 5.4, .79),
    bedObject('northLake', 'rock', -436.7, -1358.3, 3.52, 2.93, 1.98),
    bedObject('northLake', 'rock', -403.7, -1352.6, 2.7, 2.3, 1.49),
  ],
  museumPond: [
    bedObject('museumPond', 'rock', 316.4, -649.2, 2.05, 2.39, .57),
    bedObject('museumPond', 'rock', 306.7, -651.2, 2.82, 2.42, .75),
    bedObject('museumPond', 'log', 289.8, -652.5, .59, 3.8, .61),
    bedObject('museumPond', 'rock', 256.5, -664.6, 1.69, 1.57, .76),
  ],
}

export function waterOutline(body: WaterBody, radials = 64): readonly WaterPoint[] {
  const shape = body.shape
  if (shape.kind === 'sampled') return []
  if (shape.kind === 'ribbon') return shape.banks
  if (shape.kind === 'rect') {
    const {x, z, halfWidth: w, halfDepth: d} = shape
    return [{x: x - w, z: z - d}, {x: x + w, z: z - d}, {x: x + w, z: z + d}, {x: x - w, z: z + d}]
  }
  return Array.from({length: radials}, (_, index) => {
    const angle = index / radials * Math.PI * 2
    return {x: shape.x + Math.cos(angle) * shape.radiusX, z: shape.z + Math.sin(angle) * shape.radiusZ}
  })
}
