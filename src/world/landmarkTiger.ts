import {facadeCell} from './blockFacades'
import type {Block, Campus} from './campuses'
import {tigerLandmarkFence} from './landmarkTigerPlan'
import {bench, lamp, roofBox, tree, type Fabric} from './props'
import type {WalkableSurface} from './walkableSurface'

const brick = 0x935849, brickBand = 0x9f5c47, lightPanel = 0xc8c8c0, grayPanel = 0xa4a69e
const roof = 0xdadbd1, concrete = 0xc3baa9, glass = 0x718e8a, aluminum = 0xc7cdc1
const darkMetal = 0x393d39, asphalt = 0x575a5c, line = 0xf2ecdb, redCurb = 0xa3493e

/** Classroom wings and the tall entry use the town's existing masonry and glazing batches. */
export function drawTigerBlock(f: Fabric, b: Block, c: Campus, software: boolean) {
  const {x, z, w, d, h} = b
  const front = z + d / 2
  if (b.kind === 'glass') {
    atrium(f, b, software)
    return
  }

  const isEntranceWing = x === 866
  const isGym = b.kind === 'gym'
  f.box(x, h / 2, z, w, h, d, isGym ? 0x985b49 : brick, 'brick')
  f.box(x, .30, z, w + .12, .60, d + .12, concrete, 'stone')
  for (const level of [4.27, h - .50]) {
    f.box(x, level, z, w + .11, level < 5 ? .45 : .37, d + .11, brickBand, 'brick')
  }
  roofBox(f, x, h + .20, z, w + .37, .40, d + .37, roof, 'stone')
  roofBox(f, x, h + .43, front - .08, w + .36, .13, .22, grayPanel)
  roofBox(f, x, h + .43, z - d / 2 + .08, w + .36, .13, .22, grayPanel)
  if (isGym || z < 1302) {
    const head = h - (isGym ? 2.1 : 1.55)
    f.box(x, head, z, w + .16, isGym ? 2.05 : 1.05, d + .15, grayPanel)
    const band = isGym ? 2 : 1
    for (const side of [-1, 1]) {
      for (let index = 0; index < band; index++) {
        const px = x + (index - (band - 1) / 2) * w * .45
        f.facade(px, h - 3.84, z + side * (d / 2 + .07), w * (isGym ? .26 : .48), 1.45,
          side > 0 ? 0 : Math.PI, facadeCell.office, grayPanel)
      }
    }
  }

  if (isEntranceWing) {
    roofBox(f, x - 6.1, h + 1.68, z - 1.9, w * .77, 2.55, d * .62, lightPanel, 'stone')
    roofBox(f, x - 6.1, h + 3.03, z - 1.9, w * .78, .17, d * .64, roof)
    const slotX = x + 11.2
    ribbon(f, slotX, 6.23, front + .064, w * .50, 1.40, 10, software)
    ribbon(f, slotX, 2.3, front + .064, w * .46, 3.03, 8, software)
    f.plaque(x - 12.5, 8.02, front + .09, 12.4, .79, 0, 'BENTONVILLE HIGH SCHOOL', '#8c5546', '#f6efe0', false)
    f.plaque(x - 12.5, 7.11, front + .09, 3.1, .51, 0, '1801', '#8c5546', '#f6efe0', false)
    f.plaque(slotX, 3.32, front + .115, w * .40, .68, 0, 'HOME OF THE TIGERS', '#e7dfcb', '#3c3830', false)
  }

  const oldTier = f.tier
  f.tier = 'mid'
  for (const side of [-1, 1]) {
    if (side < 0 || !isEntranceWing) classroomBays(f, b, w, side, false, isGym)
    classroomBays(f, b, d, side, true, isGym)
  }
  f.tier = oldTier
  roofPlant(f, b, software)
  if (b === c.blocks.find(block => block.kind === 'gym')) {
    f.plaque(x, 3.91, front + .09, 11, .77, 0, 'TIGER GYM', '#363634', '#ead2a4', false)
  }
}

function classroomBays(f: Fabric, {x, z, w, d}: Block, span: number, side: number, across: boolean, isGym: boolean) {
  const yaw = across ? side * Math.PI / 2 : side > 0 ? 0 : Math.PI
  const margin = side * ((across ? w : d) / 2 + .068)
  const count = Math.max(1, Math.round(span / (isGym ? 12.3 : 7.7)))
  const step = span / count
  for (let index = 0; index < count; index++) {
    const u = (index + .5) * step - span / 2
    const bx = x + (across ? margin : u), bz = z + (across ? u : margin)
    const width = Math.min(isGym ? 4.3 : 4.9, step * .67)
    for (const y of isGym ? [2.65] : [2.65, 6.45]) {
      f.facade(bx, y, bz, width, 1.78, yaw, facadeCell.office, brick)
    }
  }
}

function ribbon(f: Fabric, x: number, y: number, z: number, width: number, height: number, count: number, software: boolean) {
  f.box(x, y, z, width + .25, height + .23, .07, concrete)
  const step = width / count
  for (let i = 0; i < count; i++) {
    const px = x + (i + .5) * step - width * .5
    facadeTrim(f, px, y, z + .045, step - .069, height - .089, .046, i % 4 === 1 ? 0x819b89 : glass, software, 'glass')
  }
}

function atrium(f: Fabric, {x, z, w, d, h}: Block, software: boolean) {
  const front = z + d / 2
  f.box(x, h / 2, z, w, h, d, 0x596a64, 'glass')
  roofBox(f, x, h + .18, z, w + .48, .36, d + .54, roof, 'stone')
  f.box(x, .30, front + .053, w, .61, .12, concrete, 'stone')
  const bay = w / 10
  const upperBottom = 3.82, upperTop = h - .34
  for (let i = 0; i < 10; i++) {
    const px = x + (i - 4.5) * bay
    f.facade(px, 1.97, front + .123, bay - .015, 3.45, 0, facadeCell.entry, 0xb2a497)
    f.facade(px, (upperBottom + upperTop) / 2, front + .123, bay - .015, upperTop - upperBottom,
      0, facadeCell.office, 0xa4a498)
    const edge = x + (i - 5) * bay
    facadeTrim(f, edge, h * .52, front + .145, .105, h - .64, .15, aluminum, software)
  }
  facadeTrim(f, x + w / 2, h * .52, front + .145, .105, h - .64, .15, aluminum, software)
  for (const level of [3.72, 6.56, h - .97]) {
    facadeTrim(f, x, level, front + .145, w, .105, .15, aluminum, software)
  }
  for (const side of [-1, 1]) {
    f.facade(x + side * (w / 2 + .071), (h + .42) / 2, z, d + .03, h - .85,
      side * Math.PI / 2, facadeCell.office, 0xaca99b)
  }
  f.box(x, 3.47, front + .86, 12.4, .19, 1.71, grayPanel)
  f.box(x, 3.34, front + 1.41, 12.43, .079, .40, darkMetal)
  if (!software) {
    for (const offset of [-4.5, -1.5, 1.5, 4.5]) {
      f.box(x + offset, 3.355, front + .69, 1.14, .034, .055, 0xffd597, 'lamp')
    }
  }
}

function facadeTrim(f: Fabric, x: number, y: number, z: number, w: number, h: number, d: number,
  color: number, software: boolean, material: 'paint' | 'glass' = 'paint') {
  if (!software) {
    f.box(x, y, z, w, h, d, color, material)
    return
  }
  // The academic block hides the reverse face and supports the original trim.
  verticalTile(f, x, y, z + d / 2, w, h, color)
  f.solids?.boxAt?.(x, y, z, w, h, d)
}

function verticalTile(f: Fabric, x: number, y: number, z: number, width: number, height: number, color: number, side = 1) {
  f.shape('tile', x, y, z, width, 1, height, color, 'paint', 0, 0, side * Math.PI / 2)
}

function roofPlant(f: Fabric, {x, z, w, d, h}: Block, software: boolean) {
  if (w < 18 || d < 12) return
  const count = w > 38 ? 3 : 1
  const tier = f.tier
  for (let i = 0; i < count; i++) {
    const px = x + (i - (count - 1) / 2) * w * .26
    const pz = z + (i % 2 ? .16 : -.15) * d
    if (software) f.tier = 'mid'
    roofBox(f, px, h + 1.08, pz, 5.32, 1.05, 2.71, 0xa4a493)
    if (software) f.tier = 'detail'
    roofBox(f, px, h + .49, pz, 5.68, .18, 3.07, grayPanel)
    roofBox(f, px, h + 1.63, pz, 5.43, .11, 2.82, lightPanel)
    f.box(px - .55, h + 1.06, pz + 1.37, 3.13, .46, .033, darkMetal)
    if (!software) {
      for (let blade = 0; blade < 3; blade++) {
        f.box(px - .56, h + .87 + blade * .15, pz + 1.396, 3.08, .036, .027, aluminum)
      }
    }
  }
  f.tier = tier
}

/** Parking and walkways frame the academic courtyard without moving its playable entrance. */
export function drawTigerGrounds(f: Fabric, c: Campus, walkable: WalkableSurface, software: boolean) {
  const {x: doorX, z: doorZ} = c.entrance!
  const pave = (x: number, z: number, w: number, d: number, color: number, concretePath = false) => {
    f.box(x, .133, z, w, .017, d, color, software ? 'paint' : concretePath ? 'paving' : 'road')
    walkable.add(x, z, w, d, .140)
  }
  // A drive between the academic frontage and the separate south cluster.
  pave(904.5, 1331, 145, 7.8, asphalt)
  pave(955, 1379, 188, 9.4, asphalt)
  pave(1029.5, 1387, 7.6, 78, asphalt)
  pave(841, 1338, 8.2, 73, asphalt)
  pave(922, 1326.7, 143, 2.65, concrete, true)
  pave(doorX, doorZ + 1.18, 19.1, 4.78, concrete, true)
  pave(891.8, 1291.5, 50, 2.45, concrete, true)
  pave(889.4, 1294, 2.46, 14.2, concrete, true)
  pave(972, 1393.6, 107, 2.58, concrete, true)
  pave(1024.4, 1387.2, 2.52, 5.6, concrete, true)
  pave(822.6, 1351.5, 2.7, 24, concrete, true)
  f.box(923, .139, 1328.09, 141, .016, .21, redCurb)
  f.box(1004, .141, 1390.7, 48, .015, .21, redCurb)
  // Crossings and accessible aisles remain aligned with the actual walking path.
  crossing(f, doorX, 1331.35, false)
  crossing(f, 951.5, 1379, false)
  crossing(f, 1029.5, 1387.2, true)
  for (const offset of [-5.8, -1.9, 1.9, 5.8]) accessibleSpace(f, doorX + offset, 1339.4, offset === -1.9 || offset === 5.8)
  rowStalls(f, 964, 1039, 1344)
  rowStalls(f, 964, 1039, 1364)
  rowStalls(f, 964, 1039, 1369.7)
  rowStalls(f, 840, 945, 1365)
  f.box(1000.6, .148, 1353.1, 73, .014, .12, 0xafa47f)
  f.box(946, .150, 1379, 146, .010, .095, 0xcab884)

  const previousTier = f.tier
  for (const {x, z, w, d} of tigerLandmarkFence) {
    f.tier = 'items'
    for (const level of [.44, 1.68]) {
      f.box(x, level, z, w, .063, d, darkMetal)
    }
    const bays = Math.ceil(w / 2.9), step = w / bays
    for (let i = 0; i <= bays; i++) {
      f.box(x - w * .5 + i * step, .92, z, .11, 1.83, .12, darkMetal)
    }
    f.tier = 'mid'
    for (let u = -w / 2 + .18; u < w / 2 - .15; u += software ? .27 : .19) {
      if (software) {
        // Two faces preserve the picket rhythm on both sides of the solid fence.
        verticalTile(f, x + u, .93, z + .026, .043, 1.82, darkMetal)
        verticalTile(f, x + u, .93, z - .026, .043, 1.82, darkMetal, -1)
      } else f.box(x + u, .93, z, .043, 1.82, .052, darkMetal)
    }
    f.solids?.boxAt?.(x, .97, z, w, 1.91, d)
  }
  f.tier = 'items'
  gateCrest(f, 931.44, 1325.53)

  for (const [x, z] of [[811, 1293], [812, 1321], [812, 1340], [851, 1369], [974, 1333], [1025, 1329], [1039, 1352], [1039, 1373], [1039, 1404]]) {
    tigerTree(f, x, z, 6.6 + (x % 4) * .55, 2.36 + (z % 3) * .20, z % 2 ? 0x708a50 : 0x5c7946, .27 + (x % 5) * .11, software)
  }
  f.tier = 'mid'
  for (const [x, z, height] of [[874, 1291, 4.7], [909, 1293.5, 5.3], [902.4, 1327.1, 3.3], [978, 1394, 5.6]]) {
    drawTigerLamp(f, x, z, height, software)
  }
  for (const [x, z] of [[875.9, 1294], [909.5, 1295.6], [915.4, 1326.45], [1002.6, 1392.5]]) bench(f, x, z, 0)
  for (const [x, z, yaw, tint] of [
    [850, 1340.1, 0, 0xd4dbe0], [857.7, 1340.1, 0, 0x786c57], [919.2, 1340.1, 0, 0x473e3d],
    [975, 1344.6, Math.PI, 0x748184], [986, 1344.6, Math.PI, 0xc6c5b5],
    [1014, 1363.4, 0, 0x77534d], [1001, 1363.4, 0, 0x79867e], [1022, 1369.25, Math.PI, 0xcec6b8],
    [822.8, 1310.9, Math.PI / 2, 0x687d8a], [822.8, 1319, Math.PI / 2, 0xa5aaa7],
  ]) parkedCar(f, x, z, yaw, tint)
  f.tier = previousTier
}

function tigerTree(f: Fabric, x: number, z: number, height: number, radius: number, color: number, seed: number, software: boolean) {
  if (!software) {
    tree(f, x, z, height, radius, color, seed)
    return
  }
  const tier = f.tier
  f.tier = 'mid'
  f.box(x, height * .26, z, height * .054, height * .52, height * .057, 0x725540)
  f.tier = 'items'
  f.shape('crown', x, height * .68, z, radius * 1.72, height * .64, radius * 1.73,
    color, 'paint', seed * 6, seed * .22)
  f.tier = tier
}

export function drawTigerLamp(f: Fabric, x: number, z: number, height: number, software: boolean) {
  if (!software) {
    lamp(f, x, z, height)
    return
  }
  f.box(x, .17, z, .43, .33, .43, darkMetal)
  f.box(x, height / 2, z, .135, height, .135, darkMetal)
  f.box(x, height, z, .49, .10, .47, darkMetal)
  f.box(x, height - .14, z, .37, .18, .36, 0xffdfa4, 'lamp')
}

function crossing(f: Fabric, x: number, z: number, rotate: boolean) {
  for (let i = -3; i <= 3; i++) {
    f.box(x + (rotate ? i * .94 : 0), .145, z + (rotate ? 0 : i * .94),
      3.55, .017, .53, line, 'paint', rotate ? Math.PI / 2 : 0)
  }
}

function rowStalls(f: Fabric, from: number, to: number, z: number) {
  for (let x = from + .7; x < to; x += 2.73) f.box(x, .145, z, .11, .014, 5.18, line)
}

function accessibleSpace(f: Fabric, x: number, z: number, aisle: boolean) {
  f.box(x, .153, z, 3.35, .01, 5.04, 0x4e7395)
  if (aisle) {
    for (let i = -2; i <= 2; i++) f.box(x, .169, z + i * .81, 2.64, .014, .078, line, 'paint', .47)
    return
  }
  const radius = .45
  for (let i = 0; i < 9; i++) {
    const t = (i + .5) * Math.PI * 2 / 9
    f.box(x - .21 + radius * Math.cos(t), .170, z + .22 + radius * Math.sin(t),
      .32, .016, .065, line, 'paint', -t - Math.PI / 2)
  }
  f.box(x + .086, .168, z - .33, .097, .013, .72, line)
  f.box(x + .30, .169, z - .018, .49, .012, .077, line)
  f.box(x + .54, .169, z + .095, .08, .013, .34, line, 'paint', -.39)
  f.box(x + .087, .169, z - .755, .18, .015, .17, line)
}

function gateCrest(f: Fabric, x: number, z: number) {
  const amber = 0xc28145, pale = 0xf1d8ad
  f.box(x, 1.31, z, .87, 1.01, .12, darkMetal)
  f.box(x, 1.38, z + .083, .56, .56, .05, amber)
  f.box(x, 1.145, z + .083, .38, .235, .051, amber)
  for (const side of [-1, 1]) {
    f.shape('box', x + side * .247, 1.613, z + .088, .16, .19, .048, amber, 'paint', 0, side * -.26)
    f.shape('box', x + side * .133, 1.445, z + .116, .136, .05, .022, darkMetal, 'paint', 0, side * .19)
    f.box(x + side * .093, 1.259, z + .118, .15, .112, .023, pale)
  }
  f.box(x, 1.258, z + .141, .109, .057, .027, darkMetal)
}

function parkedCar(f: Fabric, x: number, z: number, yaw: number, color: number) {
  const at = (u: number, v: number) => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)] as const
  f.box(x, .52, z, 1.75, .58, 4.16, color, 'paint', yaw)
  const [cx, cz] = at(0, -.32)
  f.box(cx, .91, cz, 1.48, .52, 2.01, 0x566a6d, 'glass', yaw)
  f.box(cx, 1.16, cz, 1.47, .13, 1.69, color, 'paint', yaw)
  for (const v of [-2.081, 2.081]) for (const side of [-1, 1]) {
    const [lx, lz] = at(side * .71, v)
    f.shape('tile', lx, .57, lz, .23, 1, .15, v > 0 ? 0xe7dec2 : 0xa95850, 'paint',
      v > 0 ? yaw : yaw + Math.PI, 0, Math.PI / 2)
  }
}
