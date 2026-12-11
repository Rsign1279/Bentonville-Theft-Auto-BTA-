import type {MapEdge, Point} from './mapData'
import type {Fabric} from './props'
import {breakaway,type BreakawayKind} from './breakaway'

export type RegionalStreetFixture = Pick<MapEdge, 'kind' | 'name' | 'width'> & {
  a: Point
  b: Point
  speed?: number
  /** Signed distance from the closest roadway or trail edge. */
  pointDistance: (x: number, z: number) => number
  canPlace?: (x: number, z: number, radius: number) => boolean
}

type Furnishing = 'delineator' | 'fence' | 'bench' | 'waypost' | 'light' | 'hydrant' | 'mailbox' | 'speedSign' | 'vergeBlock'

const intervals = {street: [44, 65], highway: [48, 70], trail: [46, 68]} as const
const footprints: Record<Furnishing, number> = {
  delineator: .31, fence: 1.75, bench: 1.29, waypost: .35, light: .67,
  hydrant: .43, mailbox: .42, speedSign: .46, vergeBlock: .68,
}
const trailFurniture: readonly Furnishing[] = ['waypost', 'fence', 'bench', 'waypost']
const streetFurniture: readonly Furnishing[] = ['vergeBlock', 'light', 'vergeBlock', 'bench']
const arterialFurniture: readonly Furnishing[] = ['hydrant', 'light', 'speedSign', 'bench']
const localFurniture: readonly Furnishing[] = ['mailbox', 'light', 'hydrant', 'speedSign', 'mailbox', 'bench']
const priorLit = new Set(['Central Avenue', 'Main Street', 'Walton Blvd / US-71B'])
const cedar = 0x796547, iron = 0x434d49
/** Thin furniture that a hard hit knocks flat (breakaway.ts): radius and height of each piece. Lamps stay solid. */
const breakaways: Partial<Record<Furnishing, Readonly<{kind: BreakawayKind; radius: number; height: number}>>> = {
  hydrant: {kind: 'hydrant', radius: .24, height: .74},
  mailbox: {kind: 'mailbox', radius: .3, height: 1.2},
  speedSign: {kind: 'sign', radius: .24, height: 2.03},
  waypost: {kind: 'marker', radius: .16, height: 1.3},
  delineator: {kind: 'delineator', radius: .1, height: .92},
}

function furnishingAt(f: Fabric, kind: Furnishing, x: number, z: number, yaw: number, right: boolean, dirt: boolean, speed: number, software: boolean) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw)
  const box = (u: number, y: number, v: number, w: number, h: number, d: number, tint: number) => {
    const px = x + u * cos + v * sin, pz = z - u * sin + v * cos
    if (!software || !dirt) {
      f.box(px, y, pz, w, h, d, tint, 'paint', yaw)
      return
    }
    if (h >= .07 && y + h / 2 > .16 && f.solids) {
      f.solids.boxAt(px, y, pz, w, h, d, yaw)
      breakaway.openPart(px, y, pz)
    }
    // Coler already draws paint tiles for the trail. Side and seat faces live in that batch.
    for (const side of [-1, 1]) {
      if (w >= d * .60) f.shape('tile', px + sin * d * side / 2, y, pz + cos * d * side / 2, w, 1, h, tint, 'paint', yaw, 0, side * Math.PI / 2)
      if (d >= w * .60) f.shape('tile', px + cos * w * side / 2, y, pz - sin * w * side / 2, d, 1, h, tint, 'paint', yaw + Math.PI / 2, 0, side * Math.PI / 2)
    }
    if (h < Math.min(w, d) * .33) f.shape('tile', px, y + h / 2, pz, w, 1, d, tint, 'paint', yaw)
  }

  if (kind === 'delineator') {
    const reflector = right ? 0xe3dfbc : 0xd8b36b
    box(0, .47, 0, .13, .92, .13, 0xaeb0a5)
    box(0, .82, 0, .17, .17, .17, 0x4d534f)
    box(0, .82, -.095, .12, .102, .036, reflector)
    if (!software) box(0, .82, .095, .12, .102, .036, reflector)
  } else if (kind === 'fence') {
    for (const side of [-1, 1]) box(0, .46, side * 1.54, .17, .96, .18, cedar)
    for (const height of [.39, .70]) box(0, height, 0, .12, .14, 3.16, 0xa88b63)
  } else if (kind === 'bench') {
    const sign = right ? 1 : -1
    for (const side of [-1, 1]) box(0, .22, side * .74, .46, .47, .11, iron)
    box(0, .46, 0, .52, .10, 1.92, 0xa78764)
    box(sign * .27, .74, 0, .10, .35, 1.92, 0x9d7c59)
    if (!software) box(sign * .325, .74, 0, .017, .03, 1.82, 0x6c5a48)
  } else if (kind === 'waypost') {
    const marker = dirt ? 0xc59a5e : 0x6ca18a
    box(0, .63, 0, .18, 1.34, .18, cedar)
    box(0, .93, 0, .23, .23, .23, 0x3b523e)
    box(0, .99, 0, .268, .070, .27, marker)
    box(0, .86, 0, .26, .052, .26, 0xe6dec1)
  } else if (kind === 'light') {
    const sign = right ? -1 : 1
    box(0, 1.83, 0, .135, 3.80, .135, iron)
    box(sign * .27, 3.70, 0, .65, .13, .19, iron)
    box(sign * .53, 3.60, 0, .32, .11, .23, 0xb7b59c)
    if (!software) {
      box(0, .16, 0, .32, .39, .32, 0x555c54)
      f.shape('bulb', x + sign * .53 * cos, 3.55, z - sign * .53 * sin, .23, .12, .14, 0xffdfa5, 'lamp', yaw)
    }
  } else if (kind === 'hydrant') {
    const enamel = 0xad412e
    f.post(x, .31, z, .22, .60, enamel)
    f.shape('taper', x, .65, z, .29, .18, .29, enamel, 'paint', yaw)
    box(0, .43, 0, .43, .17, .16, 0xc35f3e)
    if (!software) {
      f.post(x, .12, z, .33, .12, 0x995041)
      box(0, .45, -.12, .13, .12, .086, 0xb38f6b)
    }
  } else if (kind === 'mailbox') {
    const direction = right ? -1 : 1
    box(0, .50, 0, .13, .99, .13, cedar)
    box(0, 1.02, 0, .49, .25, .29, 0x454a4c)
    box(direction * .24, 1.03, 0, .024, .22, .26, 0x656b6a)
    box(direction * .13, 1.08, .156, .12, .044, .021, 0xb44a35)
  } else if (kind === 'speedSign') {
    box(0, .91, 0, .065, 1.82, .07, 0x797f7b)
    box(0, 1.79, 0, .43, .46, .047, 0xdfddd4)
    if (!software) {
      const signYaw = right ? yaw + Math.PI : yaw
      const sx = x + Math.sin(signYaw) * .028, sz = z + Math.cos(signYaw) * .028
      const mph = String(Math.round(speed * 2.237 / 5) * 5)
      f.plaque(sx, 1.88, sz, .34, .12, signYaw, 'SPEED', '#eeede3', '#2c322c', false)
      f.plaque(sx, 1.71, sz, .29, .19, signYaw, mph, '#eeede3', '#2c322c', false)
    }
  } else {
    for (const offset of [-.36, .36]) box(0, .13, offset, .22, .31, .36, 0x9d9c87)
    box(0, .03, 0, .64, .04, 1.25, 0xb2a48d)
  }
}

function drawStreetFixtures(f: Fabric, fixtures: readonly RegionalStreetFixture[], software: boolean,
  streetLook: (width: number) => readonly Furnishing[]) {
  const cellSize = 42, perCell = software ? 1 : 2
  const occupancy = new Map<string, number>()
  f.tier = 'detail'
  for (const {a, b, kind, width, name, speed = 11, pointDistance, canPlace} of fixtures) {
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
    if (length < 16) continue
    const ex = dx / length, ez = dz / length, yaw = Math.atan2(dx, dz)
    const dirt = kind === 'trail' && name.startsWith('Coler')
    const distribution = kind === 'trail' ? trailFurniture : streetLook(width)
    const phase = Math.abs(Math.round(a.x * 31 + a.z * 17 + b.x * 11 + b.z * 23))
    const spacing = intervals[kind][software ? 1 : 0]
    const count = Math.min(12, Math.max(1, Math.round(length / spacing)))
    const endBuffer = Math.min(18, length * .27)

    for (let i = 0; i < count; i++) {
      const position = endBuffer + (i + .5) * (length - endBuffer * 2) / count
      const pathX = a.x + ex * position, pathZ = a.z + ez * position
      const sidewalk = kind === 'highway' ? 0 : Math.abs(pathX) < 250 && Math.abs(pathZ) < 247 ? 4.25 : kind === 'street' ? 1.7 : 0
      let model = kind === 'highway' ? 'delineator' as const : distribution[(phase + i) % distribution.length]
      if (model === 'light' && priorLit.has(name) && Math.abs(pathX) < 270 && Math.abs(pathZ) < 258) model = 'vergeBlock'
      const footprint = footprints[model]
      const offset = width / 2 + sidewalk + footprint + (kind === 'highway' ? 2.35 : .78)
      const preference = (phase + i) % 2 ? 1 : -1

      for (const side of [preference, -preference]) {
        const x = pathX + ez * side * offset, z = pathZ - ex * side * offset
        if (Math.abs(x) < 108 && Math.abs(z) < 102) continue
        const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`
        const used = occupancy.get(key) ?? 0
        if (used >= perCell || pointDistance(x, z) < sidewalk + footprint + .20 || canPlace && !canPlace(x, z, footprint)) continue
        const piece = breakaways[model]
        // A fabric without break-away support (a test stub) draws the piece as it was.
        if (piece && f.breakable) f.breakable(piece.kind, x, z, 0, piece.radius, piece.height, () => furnishingAt(f, model, x, z, yaw, side > 0, dirt, speed, software))
        else furnishingAt(f, model, x, z, yaw, side > 0, dirt, speed, software)
        occupancy.set(key, used + 1)
        break
      }
    }
  }
  f.tier = 'items'
}

/** Populates safe roadside verges with the shared trail, street and highway furniture. */
export function drawRegionalStreetDetail(f: Fabric, fixtures: readonly RegionalStreetFixture[], software: boolean) {
  drawStreetFixtures(f, fixtures, software, () => streetFurniture)
}

/** Uses the same occupancy and setbacks with residential and arterial street models. */
export function drawRegionalRoadFurnishings(f: Fabric, fixtures: readonly RegionalStreetFixture[], software: boolean) {
  drawStreetFixtures(f, fixtures, software, width => width >= 12 ? arterialFurniture : localFurniture)
}
