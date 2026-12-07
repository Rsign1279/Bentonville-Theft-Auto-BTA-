import {northLake} from '../systems/regionalWater'
import {campuses, damPoints, lakeBellaVista, type Box} from './campuses'
import type {Fabric} from './props'
import type {WalkableSurface} from './walkableSurface'

const runwayFeet = 5053
const grassRunwayFeet = 2448
const edgeWhite = 0xf1ecdb
const wood = 0x76604b
type Position = {x: number; z: number}
type Side = -1 | 1

// The game keeps its compressed runway footprint. These distances are the
// original displaced thresholds, measured from their respective runway ends.
const runwayEnds = [
  {side: -1, displacedFeet: 227, digits: [1, 8]},
  {side: 1, displacedFeet: 600, digits: [3, 6]},
] as const

const digitStrokes = [
  [0, 1.4, 1.45, .22], [.72, .7, .22, 1.4], [.72, -.7, .22, 1.4],
  [0, -1.4, 1.45, .22], [-.72, -.7, .22, 1.4], [-.72, .7, .22, 1.4], [0, 0, 1.45, .22],
] as const
const digitSegments = {1: [1, 2], 3: [0, 1, 2, 3, 6], 6: [0, 2, 3, 4, 5, 6], 8: [0, 1, 2, 3, 4, 5, 6]} as const

function runwayNumber(f: Fabric, x: number, z: number, side: Side, digits: readonly (keyof typeof digitSegments)[]) {
  digits.forEach((digit, i) => {
    for (const segment of digitSegments[digit]) {
      const [u, v, w, d] = digitStrokes[segment]
      f.box(x + side * ((i - .5) * 2.25 + u), .14, z - side * v, w, .009, d, edgeWhite)
    }
  })
}

export function drawThadenRunway(f: Fabric, walkable: WalkableSurface, {x, z, w, d}: Box) {
  f.box(x, .1, z, w, .04, d, 0x3a3d40)
  walkable.add(x, z, w, d, .12)
  for (const side of [-1, 1]) {
    f.box(x + side * (w / 2 + .8), .067, z, 1.65, .026, d - 3, 0x676b5c)
    f.box(x + side * (w / 2 - .6), .139, z, .16, .009, d - 4, 0xd1cec0)
    for (let along = -d / 2 + 3; along < d / 2; along += 17) {
      f.post(x + side * (w / 2 + .55), .14, z + along, .27, .25, 0xd9d1ac)
    }
  }
  const near = z - d / 2 + d * runwayEnds[0].displacedFeet / runwayFeet
  const far = z + d / 2 - d * runwayEnds[1].displacedFeet / runwayFeet
  for (let at = near + 12; at < far - 8; at += 11) f.box(x, .139, at, .36, .009, 5, edgeWhite)
  for (const {side, displacedFeet, digits} of runwayEnds) {
    const threshold = z + side * (d / 2 - d * displacedFeet / runwayFeet)
    f.box(x, .139, threshold, w - 1.6, .009, .46, edgeWhite)
    for (const offset of [-3, -2, -1, 1, 2, 3]) {
      f.box(x + offset * (w / 9), .139, threshold - side * 2.5, .67, .009, 3, edgeWhite)
    }
    runwayNumber(f, x, threshold - side * 7, side, digits)
    const arrowCount = Math.max(1, Math.floor((d * displacedFeet / runwayFeet - 3) / 8))
    for (let i = 0; i < arrowCount; i++) {
      const tip = threshold + side * (2.8 + i * 7.6)
      f.box(x, .139, tip + side * 2.4, .22, .009, 3.5, edgeWhite)
      for (const wing of [-1, 1]) {
        f.box(x + wing * .37, .139, tip + side * .85, .23, .009, 1.84, edgeWhite, 'paint', wing * side * .42)
      }
    }
    for (const edge of [-1, 1]) {
      f.post(x + edge * (w / 2 + .61), .15, threshold, .3, .28, 0x8ecaa0)
      f.post(x + edge * (w / 2 - .3), .15, z + side * (d / 2 + .36), .3, .28, 0xcb765d)
    }
  }
  f.post(x + w / 2 + 6, 3, z - 40, .14, 6, edgeWhite)
  f.shape('cone', x + w / 2 + 7.2, 5.8, z - 40, .8, 2.2, .8, 0xe36f1e, 'paint', 0, Math.PI / 2)
}

export function drawThadenFieldDetail(f: Fabric) {
  const grounds = campuses.airport.grounds ?? []
  const runway = grounds.find(ground => ground.kind === 'runway')
  const apron = grounds.find(ground => ground.kind === 'apron')
  if (!runway || !apron) return

  // The grass strip shares the published width and uses the same length scale.
  // Its position alongside 18/36 is approximate because the data omit coordinates.
  const grassX = runway.x - runway.w - 9, grassZ = runway.z + 5, heading = Math.PI / 18
  const grassLength = runway.d * grassRunwayFeet / runwayFeet
  f.box(grassX, -.067, grassZ, runway.w, .025, grassLength, 0x788b5c, 'paint', heading)
  for (const offset of [-.27, .27]) {
    const lateral = runway.w * offset
    f.box(grassX + lateral * Math.cos(heading), -.051, grassZ - lateral * Math.sin(heading),
      2.1, .015, grassLength - 4, 0x7e9060, 'paint', heading)
  }
  for (const side of [-1, 1]) {
    const along = side * (grassLength / 2 - 2)
    const x = grassX + along * Math.sin(heading), z = grassZ + along * Math.cos(heading)
    f.box(x, -.034, z, 5, .012, .24, 0xc2c0a0, 'paint', heading)
  }

  const tier = f.tier
  f.tier = 'mid'
  for (let z = apron.z - apron.d / 2 + 27; z < apron.z + apron.d / 2 - 10; z += 24) {
    f.box(apron.x, .144, z, apron.w - 5, .01, .10, 0x616567)
  }
  for (const plane of grounds.filter(ground => ground.kind === 'plane')) {
    f.box(plane.x, .146, plane.z - 4.5, .25, .01, 3.7, 0xd8b46a)
    f.box(plane.x, .146, plane.z - 6.35, 4.8, .01, .21, 0xd8b46a)
  }
  f.tier = tier
}

function span(f: Fabric, a: Position, b: Position, width: number, y: number, h: number, color: number) {
  f.box((a.x + b.x) / 2, y, (a.z + b.z) / 2, width, h, Math.hypot(b.x - a.x, b.z - a.z) + .23,
    color, 'paint', Math.atan2(b.x - a.x, b.z - a.z))
}

function drawBellaTrail(f: Fabric) {
  const {trail} = lakeBellaVista
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1], b = trail[i]
    span(f, a, b, 3.85, .058, .024, 0x9d8e71)
    span(f, a, b, 2.95, .095, .022, 0x827e71)
  }
  for (const [i, {x, z}] of trail.entries()) {
    if (i === 0 || i === trail.length - 1) continue
    // Square aggregate at bends joins the thin trail segments without gaps.
    f.box(x, .058, z, 3.78, .024, 3.78, 0x9d8e71)
    f.box(x, .095, z, 2.86, .022, 2.86, 0x827e71)
    f.post(x + 2.25, .4, z + .25, .17, .84, wood)
    f.box(x + 2.25, .74, z + .35, .15, .16, .024, 0xf0d39d)
  }
}

function damSegment(f: Fabric, a: Position, b: Position, trimStart: number, trimEnd: number) {
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
  const center = (length + trimStart - trimEnd) / (2 * length)
  const x = a.x + center * dx, z = a.z + center * dz, yaw = Math.atan2(-dz, dx)
  const span = length - trimStart - trimEnd + .13
  f.box(x, .16, z, span, .42, 8, 0x6b7951, 'paint', yaw)
  f.box(x, .60, z, span, .50, 4.55, 0x859061, 'paint', yaw)
  f.box(x, 1.045, z, span, .4, 1.16, 0xaaa58f, 'stone', yaw)
  const tier = f.tier
  f.tier = 'detail'
  f.box(x, .36, z, span, .42, 6.3, 0x7b8357, 'paint', yaw)
  f.box(x, 1.28, z, span, .09, 1.37, 0xc2bcaa, 'stone', yaw)
  f.tier = tier
}

function drawSpillway(f: Fabric, {x, z, yaw}: Position & {yaw: number}, next: Position) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw)
  const local = (along: number, across: number) => ({x: x + along * cos + across * sin, z: z - along * sin + across * cos})
  for (let step = 0; step < 4; step++) {
    const across = 2.9 - 1.9 * step, top = .97 - step * .21
    const floor = local(0, across)
    f.box(floor.x, (top - .09) / 2, floor.z, 6.2 + step * .3, top + .09, 1.94, 0xa09e8f, 'stone', yaw)
    for (const side of [-1, 1]) {
      const lip = local(side * (3.15 + step * .15), across)
      f.box(lip.x, top + .07, lip.z, .31, .32, 1.97, 0xb6b19d, 'stone', yaw)
    }
  }
  const dx = next.x - x, dz = next.z - z, at = 6.4 / Math.hypot(dx, dz), signYaw = Math.atan2(-dz, dx)
  const signX = x + at * dx - .59 * Math.sin(signYaw), signZ = z + at * dz - .59 * Math.cos(signYaw)
  f.plaque(signX, 1.045, signZ, 5.6, .36, signYaw + Math.PI, 'LAKE BELLA VISTA DAM', '#2b3436', '#f0d28c', false)
}

function shorePoint(degrees: number, radial: number) {
  const angle = degrees * Math.PI / 180
  return {x: northLake.x + radial * Math.cos(angle) * northLake.radiusX,
    z: northLake.z + radial * Math.sin(angle) * northLake.radiusZ}
}

function drawBellaShore(f: Fabric) {
  const tier = f.tier
  f.tier = 'mid'
  for (let angle = 20; angle < 82; angle += 4) {
    const a = shorePoint(angle, 1.01), b = shorePoint(angle + 4, 1.01)
    span(f, a, b, 2.25, -.038, .03, angle % 3 ? 0xa49676 : 0x8f846b)
  }
  f.tier = 'detail'
  for (let i = 0; i < 21; i++) {
    const angle = 21 + i * 3 + (i % 3) * .58
    const p = shorePoint(angle, 1.004 + i % 4 * .004)
    f.shape('box', p.x, .045, p.z, .63 + i % 4 * .24, .19 + i % 3 * .04, .45 + i % 5 * .07,
      [0x828274, 0xa29c89, 0x697063, 0x8d856f][i % 4], 'paint', i * .46, .24, -.17)
  }
  f.tier = tier
}

export function drawBellaTrailAndDam(f: Fabric) {
  drawBellaTrail(f)
  const points = damPoints(), middle = Math.floor(points.length / 2)
  for (let i = 0; i < points.length - 1; i++) {
    damSegment(f, points[i], points[i + 1], i === middle ? 3.75 : 0, i + 1 === middle ? 3.75 : 0)
  }
  drawSpillway(f, points[middle], points[middle + 1])
  drawBellaShore(f)
}
