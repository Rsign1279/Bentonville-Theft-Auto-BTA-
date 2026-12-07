import {facadeCell} from './blockFacades'
import type {Block, Box, Campus} from './campuses'
import {roofBox, tree, type Fabric} from './props'
import type {WalkableSurface} from './walkableSurface'

const brick = 0xa4573c, darkBrick = 0x88472f, slate = 0x767c7b, flashing = 0x646b6c
const white = 0xe4e6de, roof = 0xd2d5cf, concrete = 0xc8c8bb
const glass = 0x496d70, mullion = 0x323e42, curb = 0x9d493e
const asphalt = 0x565859, paint = 0xe5dfcd, yellow = 0xe7b757
type Point = readonly [x: number, z: number]

/** White roof membranes, gray metal bays and red masonry on the stepped wings. */
export function drawWestBlock(f: Fabric, b: Block, software: boolean) {
  if (b.kind === 'glass') {
    glazedEntry(f, b)
    return
  }

  const {x, z, w, d, h} = b
  f.box(x, h / 2, z, w, h, d, b.kind === 'gym' ? darkBrick : brick, 'brick')
  roofBox(f, x, h + .14, z, w + .48, .28, d + .48, roof)
  const previousTier = f.tier
  f.tier = 'mid'
  for (const side of [-1, 1]) {
    roofBox(f, x, h + .43, z + side * (d / 2 + .12), w + .43, .31, .21, white)
    roofBox(f, x + side * (w / 2 + .12), h + .43, z, .21, .31, d + .4, white)
  }
  f.tier = previousTier

  const gym = b.kind === 'gym'
  for (const side of [-1, 1]) {
    metalElevation(f, x, z + side * d / 2, w, h, side > 0 ? 0 : Math.PI, gym, software)
    metalElevation(f, x + side * w / 2, z, d, h, side * Math.PI / 2, gym, software)
  }

  for (const side of w > 45 && !software ? [-1, 1] : [1]) {
    const unitX = x + side * w * .22, unitZ = z - d * .15, span = Math.min(11, w * .27)
    const deck = h + (software ? .28 : .58)
    roofBox(f, unitX, deck + .65, unitZ, span, 1.30, 3.51, 0x858d7d)
    roofBox(f, unitX, deck + 1.31, unitZ, span + .21, .13, 3.66, 0xa5ab9c)
    if (!software) {
      roofBox(f, unitX, h + .51, unitZ, span + .55, .43, 3.8, flashing)
      for (const offset of [-.34, 0, .34]) {
        f.box(unitX + span * offset, h + 1.25, unitZ + 1.775, span * .19, .73, .043, 0x56605a)
      }
    }
  }
}

function metalElevation(f: Fabric, x: number, z: number, span: number, h: number, yaw: number, gym: boolean, software: boolean) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw)
  const side = (offset: number, front: number): Point => [x + offset * cos + front * sin, z - offset * sin + front * cos]
  const width = span * (gym ? .83 : .76)
  const [px, pz] = side(0, .032)
  const panelY = h * .5 + .37, panelHeight = h - 2.05, panelDepth = .068
  const panelColor = gym ? 0x929793 : 0x878e90
  if (software) {
    const [outerX, outerZ] = side(0, .032 + panelDepth / 2)
    f.shape('tile', outerX, panelY, outerZ, width, 1, panelHeight, panelColor, 'paint', yaw, 0, Math.PI / 2)
    f.solids?.boxAt?.(px, panelY, pz, width, panelHeight, panelDepth, yaw)
  } else f.box(px, panelY, pz, width, panelHeight, panelDepth, panelColor, 'paint', yaw)
  const bays = Math.max(2, Math.round(width / (gym ? 15 : 8.25)))
  for (let i = 0; i < bays; i++) {
    const slot = (i + .5) / bays - .5
    const [wx, wz] = side(slot * width, .09)
    if (gym) {
      f.facade(wx, h - 2.7, wz, Math.min(7.2, width / bays * .72), 1.18, yaw, facadeCell.office, slate)
    } else {
      for (const y of [3.22, 7.44]) f.facade(wx, y, wz, 2.89, 1.89, yaw, facadeCell.office, slate)
    }
  }
  if (software) return
  for (let y = 1.6; y < h - .5; y += .87) {
    f.shape('face', px + .055 * sin, y, pz + .055 * cos, width - .04, .037, 1, 0x646c6d, 'paint', yaw)
  }
}

function glazedEntry(f: Fabric, b: Block) {
  const {x, z, w, d, h} = b, front = z + d / 2
  f.box(x, h * .5, z, w, h, d, mullion)
  f.box(x, h + .16, z, w + .43, .32, d + .40, flashing)
  // The middle pair aligns with the existing playable exterior door.
  for (let i = 0; i < 8; i++) {
    const bx = x + (i - 3.5) * (w / 8)
    for (const y of [1.76, 4.59]) f.facade(bx, y, front + .06, w / 8 - .09, 2.68, 0, facadeCell.office, 0x6b7674)
  }
  f.box(x, 3.19, front + .081, w, .131, .12, flashing)

  const canopyFront = front + 2.83, canopyBack = front - 8.08, canopyZ = (canopyFront + canopyBack) / 2
  const span = 48.4, depth = canopyFront - canopyBack
  f.box(x - 1.0, 5.89, canopyZ, span, .27, depth, 0x555d60)
  f.box(x - 1.0, 8.51, canopyZ, span, 5.0, depth, slate)
  f.box(x - 1.0, 11.06, canopyZ, span + .52, .19, depth + .62, roof)
  f.box(x - 1.0, 8.48, canopyFront + .066, span - 3.9, 2.93, .146, white)
  for (let i = 0; i < 4; i++) {
    f.facade(x - 17.6 + i * 9.5, 9.12, canopyFront + .151, 4.08, .45, 0, facadeCell.office, white)
  }
  f.plaque(x - 1.0, 7.79, canopyFront + .153, 23, .91, 0, 'BENTONVILLE WEST HIGH SCHOOL', '#e4e6de', '#38474e', false)
  for (const offset of [-22.9, -13.6, 13.6, 20.9]) {
    f.box(x + offset, 2.90, canopyFront - .62, .48, 5.80, .49, concrete)
    f.box(x + offset, .28, canopyFront - .62, .62, .56, .64, 0xa3a69c)
  }
}

function ground(f: Fabric, walkable: WalkableSurface, box: Box, color: number, surface: 'road' | 'paving' | 'paint') {
  f.box(box.x, .10, box.z, box.w, .04, box.d, color, surface)
  walkable.add(box.x, box.z, box.w, box.d, .12)
}

function ribbon(f: Fabric, points: readonly Point[], width: number, y: number, color: number,
  surface: 'paint' | 'paving' | 'road' = 'paint', walkable?: WalkableSurface) {
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i]
    const x = (ax + bx) / 2, z = (az + bz) / 2, yaw = Math.atan2(bx - ax, bz - az)
    const length = Math.hypot(bx - ax, bz - az) + .30
    f.box(x, y, z, width, .024, length, color, surface, yaw)
    walkable?.add(x, z, width, length, y + .012, yaw)
  }
}

function offsetRibbon(points: readonly Point[], distance: number): Point[] {
  const normals: Point[] = []
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0], dz = points[i][1] - points[i - 1][1]
    const length = Math.hypot(dx, dz)
    normals.push([dz / length, -dx / length])
  }
  return points.map(([x, z], i) => {
    const [ax, az] = normals[Math.max(0, i - 1)], [bx, bz] = normals[Math.min(i, normals.length - 1)]
    const scale = distance / (1 + ax * bx + az * bz)
    return [x + (ax + bx) * scale, z + (az + bz) * scale]
  })
}

const arrival: readonly Point[] = [
  [-2157,-77],[-2148,-87],[-2136,-93],[-2123,-95],[-2105,-94],[-2088,-92],
  [-2070,-93],[-2053,-91],[-2038,-85],[-2022,-81],[-2004,-81],[-1989,-86],[-1968,-86],
]

/** Curved arrival lanes, bus court, open grass and the newer houses at the campus edge. */
export function drawWestGrounds(f: Fabric, walkable: WalkableSurface, c: Campus, software: boolean) {
  const road = software ? 'paint' : 'road', sidewalk = software ? 'paint' : 'paving'
  ground(f, walkable, c.drive, asphalt, road)
  for (const p of c.parking) ground(f, walkable, p, asphalt, road)
  const plaza = {x: -2033, z: -99.7, w: 76, d: 13}
  ground(f, walkable, plaza, concrete, sidewalk)
  const leftApproach: readonly Point[] = [[-2140,-104],[-2123,-104],[-2104,-103],[-2082,-101],[-2059,-103],[-2000,-103],[-1986,-107]]
  ribbon(f, leftApproach, 2.4, .116, concrete, sidewalk, walkable)
  ribbon(f, arrival, 6.7, .157, asphalt, road, walkable)
  for (const side of [-1, 1]) {
    // Offset both edges to the joins, with a few centimetres of overlap at
    // each material seam. The concrete and red paint only cover the shoulder.
    ribbon(f, offsetRibbon(arrival, side * 3.685), .345, .125, concrete, sidewalk, walkable)
    ribbon(f, offsetRibbon(arrival, side * 3.435), .20, .139, curb)
  }

  const previousTier = f.tier
  f.tier = 'mid'
  for (const p of c.parking) {
    for (const side of [-1, 1]) {
      const columnZ = p.z + side * (p.d / 2 - 2.8)
      for (let x = p.x - p.w / 2 + 2.6; x < p.x + p.w / 2 - .4; x += 2.72) {
        // The curved circulation lane crosses the front lot. Leave the
        // moving lane and the school doorway clear of marked stalls.
        if (side < 0 && x >= -2048 && x <= -2011) continue
        f.box(x, .183, columnZ, .082, .012, 5.22, paint)
      }
    }
  }
  for (let i = 0; i < 7; i++) {
    f.box(-2020 + (i - 3) * .39, .181, -94.8, .20, .013, 3.3, paint)
  }
  for (let i = 0; i < 5; i++) {
    f.box(-2007.8 + i * .38, .183, -92.1, .058, .013, 2.90, 0x5494b4, 'paint', .32)
  }
  for (let i = 0; i < 5; i++) {
    const x = -2000 + i * 4.1
    f.box(x, .179, -82.3, .081, .012, 8.67, yellow, 'paint', .47)
  }
  f.box(-1991.7, .178, -86.16, 20.16, .012, .085, yellow)
  f.tier = previousTier

  for (const [x, z] of [[-2141,-75],[-2091,-87],[-2049,-87],[-1982,-91],[-2012,-72]] as const) parkingLight(f, x, z)
  for (const x of [-2048.5, -2041.8, -2035.1]) {
    const height = x === -2041.8 ? 9.0 : 7.7, z = -98.1
    f.box(x, .14, z, .64, .28, .67, concrete)
    f.post(x, height / 2, z, .14, height, 0xb9bec0)
    f.box(x + .83, height - .66, z + .022, 1.66, .83, .046, x === -2041.8 ? 0xe5e2d6 : 0x406083)
    if (x === -2041.8) {
      for (const heightOffset of [-.39, -.66, -.93]) f.box(x + .84, height + heightOffset, z + .050, 1.66, .077, .012, curb)
      f.box(x + .36, height - .45, z + .058, .71, .44, .018, 0x354f71)
    }
  }
  const previousDetail = f.detail
  f.detail = true
  for (const x of [-2041, -2036, -2001, -1996]) {
    f.box(x, .47, -102, 2.2, .10, .31, 0x416b8a)
    f.box(x, .83, -102.16, 2.2, .27, .07, 0x416b8a)
    for (const side of [-1, 1]) f.box(x + side * .84, .30, -102.065, .08, .58, .48, flashing)
  }
  f.detail = previousDetail
  parkedSchoolBus(f, -1991.2, -78.6)

  for (const [x, z, h] of [[-2148,-102,4.1],[-2113,-100,3.5],[-2103,-80,3.7],[-2070,-101,4],
    [-2044,-73.5,3.3],[-2009,-101,3.1],[-1978,-105,4.3],[-2165,-153,6.7],[-2143,-197,6.1],[-1982,-182,5.9]] as const) {
    tree(f, x, z, h, h * .35, z > -110 ? 0x73924e : 0x608347, .44)
  }

  // Small, widely spaced new homes along the edge of a maintained field.
  for (const [i, z] of [-193, -173, -153].entries()) {
    const x = -2156
    f.box(x, -.017, z, 20.0, .025, 17.3, i === 1 ? 0x7c8950 : 0x74864c, 'turf')
    f.box(x, 2.10, z, 11.36, 4.2, 8.42, [0xbec1b2, 0xcfc5a8, 0xa8aeaa][i])
    f.shape('roof', x, 5.14, z, 12.02, 1.88, 9.27, [0x6e7472, 0x6c6558, 0x535e5e][i])
    f.box(x + 6.22, 1.58, z + 1.25, 3.89, 3.16, 5.39, 0xb4b5a6)
    f.box(x + 6.22, 3.22, z + 1.25, 4.04, .14, 5.65, roof)
    f.facade(x - 3.45, 2.44, z + 4.26, 2.42, 1.22, 0, facadeCell.office, 0xbec1b2)
    f.box(x + 6.22, .055, z + 6.49, 3.43, .025, 5.13, concrete)
  }
}

function parkingLight(f: Fabric, x: number, z: number) {
  f.box(x, .29, z, .6, .58, .64, concrete)
  f.post(x, 3.81, z, .16, 7.62, 0xaeb5b7)
  f.box(x, 7.50, z, 2.19, .11, .12, 0xaeb5b7)
  for (const dx of [-1.0, 1.0]) {
    f.box(x + dx, 7.54, z, .54, .18, .29, flashing)
    f.shape('ball', x + dx, 7.42, z, .42, .12, .25, 0xffdbc0, 'lamp')
  }
}

function parkedSchoolBus(f: Fabric, x: number, z: number) {
  const busYellow = 0xe2a732, skirt = 0x353331
  f.box(x, 1.52, z, 2.57, 2.44, 8.85, busYellow)
  f.box(x, 2.75, z, 2.48, .28, 8.88, 0xf0bf4a)
  f.box(x, .48, z + 3.96, 2.68, .35, .38, skirt)
  f.box(x, 1.38, z + 4.60, 2.38, 1.23, .84, busYellow)
  f.box(x, 2.09, z + 4.42, 2.18, .98, .12, glass, 'glass')
  f.box(x, 2.10, z - 4.47, 2.18, .88, .12, glass, 'glass')
  for (const side of [-1, 1]) {
    f.box(x + side * 1.299, 1.44, z, .073, .115, 8.62, skirt)
    for (const offset of [-1.76, 1.76]) {
      f.facade(x + side * 1.325, 2.09, z + offset, 3.46, .95, side * Math.PI / 2, facadeCell.office, busYellow)
    }
    for (const dz of [-2.71, 2.64]) {
      f.shape('post', x + side * 1.18, .49, z + dz, .98, .34, .98, skirt, 'paint', 0, Math.PI / 2)
    }
    f.box(x + side * .91, 1.14, z + 5.04, .28, .15, .064, 0xe8dcc4)
    f.box(x + side * .93, 1.19, z - 4.48, .26, .17, .055, 0xb34636)
  }
}
