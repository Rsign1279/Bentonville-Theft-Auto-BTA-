import {Color} from 'three'
import {facadeCell} from './blockFacades'
import type {Block} from './campuses'
import {communityCanopyColumns, communityRetentionPond} from './landmarkCommunityPlan'
import {bench, lamp, roofBox, tree, type Fabric} from './props'
import type {WalkableSurface} from './walkableSurface'

type Point = {x: number; z: number}

const brick = 0x965849, deeperBrick = 0x814538, warmBrick = 0xa66050
const tan = 0xc6b38c, sand = 0xd4c2a4, sill = 0xe3d5b9
const teal = 0x4f7572, deepTeal = 0x385b5b, iron = 0x35484a
const paving = 0xc7bfae, asphalt = 0x51555a, curbRed = 0xaa514b
const windowNeutral = new Color(0xffffff)

const dropOffLane: readonly Point[] = [
  {x: -1318, z: 1644}, {x: -1317.7, z: 1648.8}, {x: -1315.5, z: 1652.6},
  {x: -1311.5, z: 1654.7}, {x: -1305.3, z: 1655.7}, {x: -1296.5, z: 1655.9},
  {x: -1271, z: 1655.9}, {x: -1252, z: 1655.7}, {x: -1246.2, z: 1654.4},
  {x: -1242.3, z: 1651.7}, {x: -1239.9, z: 1647.6}, {x: -1237.3, z: 1643.6},
  {x: -1232.8, z: 1640.8},
]

export function drawCommunityBlock(f: Fabric, block: Block, software = false): boolean {
  const {x, z, w, d, h, kind} = block
  if (kind === 'glass') {
    f.box(x, h / 2, z, w, h, d, deepTeal)
    glassBay(f, x, 2.55, z - d / 2 - .055, w - .65, 4.55, Math.PI, 0x888779, software, 'window')
    for (const side of [-1, 1]) {
      f.box(x + side * (w / 2 + .06), 2.5, z, .12, 4.55, d - .15, 0x587976, 'glass')
    }
    f.box(x, h + .06, z, w + .30, .20, d + .44, teal)
    return true
  }
  if (kind === 'stucco') {
    f.box(x, h / 2, z, w, h, d, tan, 'stone')
    f.box(x, h + .08, z, w + .26, .22, d + .26, deepTeal)
    for (const direction of [-1, 1]) {
      glassBay(f, x + direction * 4.5, 3.1, z + d / 2 + .055, 3.6, 5.6, 0, 0x658982, software)
      f.box(x + direction * (w / 2 + .05), h * .70, z + 2.4, .14, 1.35, 2.8, 0x596a63)
    }
    return true
  }
  if (kind !== 'brick' && kind !== 'gym' && kind !== 'natatorium') return false

  const tall = kind !== 'brick', waterWing = kind === 'natatorium'
  const brickHeight = h - (tall ? 1.75 : 1.22), base = waterWing ? warmBrick : brick
  f.box(x, (brickHeight - .09) / 2, z, w, brickHeight + .09, d, base, 'stone')
  f.box(x, (brickHeight + h) / 2, z, w, h - brickHeight, d, tan)
  f.box(x, .48, z, w + .03, .96, d + .03, deeperBrick, 'stone')
  for (const height of tall ? [1.03, 4.26, brickHeight + .10] : [1.05, brickHeight + .10]) {
    f.box(x, height, z, w + .095, .15, d + .095, sill)
  }
  roofBox(f, x, h + .035, z, w + .28, .13, d + .28, 0xaaa294)
  roofBox(f, x, h + .20, z, w + .61, .24, d + .55, teal)
  roofBox(f, x, h + .35, z, w + .63, .08, d + .58, 0x708882)

  for (const side of [-1, 1]) {
    const straight = z + side * (d / 2 + .065), yaw = side > 0 ? 0 : Math.PI
    const bays = Math.max(2, Math.floor((w - 6) / (tall ? 9.4 : 8.3)))
    const spacing = (w - 5) / bays
    for (let i = 0; i < bays; i++) {
      const wx = x + (i - (bays - 1) / 2) * spacing
      if (tall) {
        glassBay(f, wx, 6.55, straight, Math.min(spacing - 1.1, waterWing ? 4.25 : 5.15), 3.66, yaw, 0x769891, software)
        if (!waterWing || i % 3 === 1) glassBay(f, wx, 2.48, straight, Math.min(spacing - 1.4, 4.6), 2.44, yaw, 0x607d73, software)
      } else {
        const widths = [1.8, 4.10, 2.55, 5.22]
        glassBay(f, wx, 2.53, straight, Math.min(spacing - 1.30, widths[(i + (side + 1)) % widths.length]), 1.53, yaw, 0x758f84, software)
      }
    }
    if (!tall && side < 0) roofDrainage(f, x, w, straight - .16, h)
    if (tall) {
      const grid = Math.max(2, Math.floor((d - 5) / 10))
      for (let i = 0; i < grid; i++) {
        const wz = z + ((i + .5) / grid - .5) * (d - 5)
        glassBay(f, x + side * (w / 2 + .065), 6.35, wz, 3.1, 3.22, side * Math.PI / 2, 0x688587, software)
      }
    }
  }
  if (tall) {
    for (const [offsetX, offsetZ] of [[-w * .23, -d * .21], [w * .18, d * .18]]) {
      roofBox(f, x + offsetX, h + .63, z + offsetZ, 6.1, .87, 4.0, 0x838985)
      roofBox(f, x + offsetX, h + 1.13, z + offsetZ, 6.22, .16, 4.12, 0xa9aba0)
    }
  }
  return true
}

function glassBay(f: Fabric, x: number, y: number, z: number, w: number, h: number, yaw: number, tint: number,
  software: boolean, surface: 'paint' | 'window' = 'paint') {
  const normalX = Math.sin(yaw), normalZ = Math.cos(yaw)
  const trim = (localX: number, localY: number, depth: number, width: number, height: number, color: number,
    thickness = .063, finish: 'paint' | 'window' = 'paint') => {
    const partX = x + localX * normalZ + depth * normalX, partZ = z - localX * normalX + depth * normalZ
    if (software) f.solids?.boxAt?.(partX, y + localY, partZ, width, height, thickness, yaw)
    else f.box(partX, y + localY, partZ, width, height, thickness, color, finish, yaw)
  }
  if (software) {
    // The procedural atlas supplies the frame, panes and dusk lighting in one face.
    const cell = surface === 'window' ? facadeCell.entry : w < 2.15 ? facadeCell.lintel : facadeCell.office
    const shade = new Color(tint).lerp(windowNeutral, .66).getHex()
    f.facade(x + .16 * normalX, y, z + .16 * normalZ, w + .16, h + .16, yaw, cell, shade)
  }
  trim(0, 0, 0, w + .16, h + .16, sill, .14)
  trim(0, 0, .076, w, h, tint, .079, surface)
  const panes = w < 2.15 ? 1 : w > 7 ? 7 : 3
  f.tier = 'mid'
  for (let i = 1; i < panes; i++) trim((i / panes - .5) * w, 0, .125, .082, h, iron)
  if (h > 2.8) {
    trim(0, h * .17, .128, w, .11, iron)
    trim(0, -h * .22, .128, w, .086, iron)
  }
  f.tier = 'items'
  trim(0, -h / 2, .129, w + .31, .155, sill)
}

function roofDrainage(f: Fabric, x: number, w: number, front: number, h: number) {
  f.box(x, h - .035, front - .14, w + .38, .27, .31, deepTeal)
  f.tier = 'mid'
  for (let u = -w / 2 + 1.1; u < w / 2 - .8; u += 9.45) {
    f.bar(x + u, .12, front, x + u, h - .65, front, .12, deepTeal)
    f.bar(x + u, h - .65, front, x + u, h - .08, front - .30, .12, teal)
  }
  f.tier = 'items'
}

function groundPatch(f: Fabric, walkable: WalkableSurface, x: number, z: number, w: number, d: number, top: number,
  color: number, yaw = 0, surface: 'paint' | 'paving' | 'road' = 'paint') {
  f.box(x, top - .011, z, w, .022, d, color, surface, yaw)
  walkable.add(x, z, w, d, top, yaw)
}

function driveway(f: Fabric, walkable: WalkableSurface, software: boolean) {
  const road = software ? 'paint' : 'road', sidewalk = software ? 'paint' : 'paving'
  for (let index = 1; index < dropOffLane.length; index++) {
    const start = dropOffLane[index - 1], end = dropOffLane[index]
    const dx = end.x - start.x, dz = end.z - start.z, length = Math.hypot(dx, dz)
    const x = (start.x + end.x) / 2, z = (start.z + end.z) / 2, yaw = Math.atan2(dx, dz)
    groundPatch(f, walkable, x, z, 8.8, length + 1.2, .105 + index * .00044, asphalt, yaw, road)
    for (const side of [-1, 1]) {
      const signX = side * dz / length, signZ = -side * dx / length
      const curbX = x + signX * 4.43, curbZ = z + signZ * 4.43
      groundPatch(f, walkable, curbX, curbZ, .26, length + .56, .153 + index * .00035, curbRed, yaw)
      if (side < 0 || index < 10) groundPatch(f, walkable, x + signX * 5.65, z + signZ * 5.65,
        2.18, length + .9, .145 + index * .00027, paving, yaw, sidewalk)
    }
  }
  groundPatch(f, walkable, -1270, 1660.0, 24.5, 3.6, .17, paving, 0, sidewalk)
  for (const x of [-1282, -1271, -1260]) for (let stripe = 0; stripe < 7; stripe++) {
    f.box(x + (stripe - 3) * .52, .124, 1656.0, .27, .014, 7.8, 0xded9ce)
  }
}

function arrivalCanopy(f: Fabric, software: boolean) {
  const x = -1269.6, z = 1655.25, width = 29.1, depth = 13.65
  f.box(x, 6.82, z, width, .35, depth, deepTeal)
  f.box(x, 7.045, z, width + .21, .092, depth + .20, teal)
  f.box(x, 6.59, z, width - .26, .155, depth - .28, sand)
  f.box(-1270, 4.77, 1661.74, 15.3, .84, .32, deepTeal)
  f.plaque(-1270, 4.77, 1661.56, 14.9, .67, Math.PI, 'BENTONVILLE COMMUNITY CENTER', '#344742', '#eee3c6', false)
  for (const {x: cx, z: cz} of communityCanopyColumns) {
    f.box(cx, 2.45, cz, .88, 4.9, .88, deeperBrick, software ? 'stone' : 'brick')
    f.box(cx, .24, cz, 1.07, .48, 1.07, 0x9d8d76)
    f.box(cx, 4.92, cz, 1.0, .16, 1.0, sill)
    f.box(cx, 5.78, cz, .18, 1.61, .21, iron)
    f.box(cx, 6.48, z, .17, .16, depth - .29, deepTeal)
    if (software) f.shape('stone', cx, 6.39, 1655.45, .54, .17, .30, 0xffd8ac, 'lamp')
    else f.box(cx, 6.49, 1655.45, .72, .055, .24, 0xffd8ac, 'lamp')
  }
}

/** Outline horizontal ovals using the low renderer's existing pavement batch. */
function paintedOval(f: Fabric, x: number, y: number, z: number, w: number, d: number,
  color: number, yaw: number, strips: number) {
  for (let index = 0; index < strips; index++) {
    const offset = (index + .5) / strips * 2 - 1, along = offset * d / 2
    f.box(x + along * Math.sin(yaw), y, z + along * Math.cos(yaw), w * Math.sqrt(1 - offset * offset),
      .015, d / strips, color, 'paint', yaw)
  }
}

function plantedBerm(f: Fabric, walkable: WalkableSurface, x: number, z: number, w: number, d: number,
  height: number, yaw: number, software: boolean) {
  if (!software) {
    f.shape('hill', x, -.07, z, w, height, d, 0x7a914f, 'paint', yaw)
    f.shape('circle', x + .9, .045, z + .1, w * .85, .021, d * .70, 0x59483a, 'paint', yaw)
    return
  }
  // Low slabs retain the planted rise and its walking surface in the box batch.
  const profile = [[1, .045, 0x7a914f], [.82, .04 + .13 * height, 0x81784d], [.64, Math.max(.165, -.07 + height / 2), 0x5a4b3e]]
  for (const [span, top, color] of profile) {
    const width = w * span, depth = d * span
    f.box(x, top - .15, z, width, .30, depth * .68, color, 'paint', yaw)
    walkable.add(x, z, width, depth * .68, top, yaw)
  }
}

export function drawCommunityLamp(f: Fabric, x: number, z: number, h: number, software: boolean) {
  if (!software) { lamp(f, x, z, h); return }
  f.post(x, .25, z, .48, .50, iron)
  f.post(x, h / 2, z, .148, h, iron)
  f.shape('stone', x, h + .12, z, .48, .61, .48, 0xffe5bb, 'lamp')
  f.box(x, h + .45, z, .53, .12, .53, iron)
}

function landscapedApproach(f: Fabric, walkable: WalkableSurface, software: boolean) {
  for (const [x, z, w, d, height, yaw] of [[-1249, 1643, 16, 8, .51, -.22], [-1260, 1645, 13, 6.5, .42, .3],
    [-1333, 1646.4, 14, 6.8, .35, -.32]]) {
    plantedBerm(f, walkable, x, z, w, d, height, yaw, software)
    for (let i = 0; i < 9; i++) {
      const phase = i * 2.399, radius = .8 + i * .68
      const bedX = x + Math.cos(phase) * radius, bedZ = z + Math.sin(phase) * radius * .39
      f.shape('crown', bedX, .23, bedZ, 1.19, .55, .92, [0x6d8c49, 0x77954e, 0x526f40][i % 3])
      if (i % 3 === 0) f.shape('crown', bedX, .43, bedZ, .59, .27, .48, 0xbda44b)
    }
  }
  const garden = [[-1327, 1655, 3.8], [-1308, 1660, 3.6], [-1294, 1660, 4.35], [-1249, 1642, 3.55],
    [-1260, 1645, 4.1], [-1229, 1654, 3.65], [-1212, 1651.1, 4.4], [-1198, 1655.2, 3.92]]
  for (const [index, [x, z, height]] of garden.entries()) {
    if (software) paintedOval(f, x, .07, z, 1.35, 1.22, 0x66513d, 0, 3)
    else f.shape('circle', x, .035, z, 1.35, .073, 1.22, 0x66513d)
    tree(f, x, z, height, .80 + .07 * (index % 3), [0x6c894a, 0x769348, 0x885d57][index % 3], index * .13 % .81,
      software ? .001 : 0)
  }
  for (const [x, z, yaw] of [[-1303.4, 1660.45, Math.PI], [-1289.5, 1660.93, Math.PI], [-1234.6, 1654.3, -.65]]) {
    groundPatch(f, walkable, x, z, 2.8, 1.42, .163, paving, yaw, software ? 'paint' : 'paving')
    bench(f, x, z, yaw)
  }
  for (const [x, z] of [[-1321, 1658.74], [-1297, 1661.2], [-1244.4, 1660.1], [-1225.5, 1649.0]]) {
    drawCommunityLamp(f, x, z, 4.15, software)
  }
}

function rearGrounds(f: Fabric, walkable: WalkableSurface, software: boolean) {
  const sidewalk = software ? 'paint' : 'paving'
  groundPatch(f, walkable, -1270, 1753.6, 112, 2.8, .143, paving, 0, sidewalk)
  groundPatch(f, walkable, -1294.6, 1750.4, 3, 9.8, .14, paving, 0, sidewalk)
  groundPatch(f, walkable, -1225.8, 1749.7, 3, 10.0, .14, paving, 0, sidewalk)
  for (const [index, [x, z]] of [[-1328, 1755.7], [-1307, 1764], [-1291, 1757.8], [-1233, 1756.8], [-1218, 1755.9], [-1200, 1766.5]].entries()) {
    tree(f, x, z, 3.65 + index % 3 * .65, .90 + .12 * (index % 3), [0x648d46, 0x759a4e, 0x70874b][index % 3], .13 + index * .137,
      software ? .001 : 0)
  }

  const pond = communityRetentionPond
  const x = pond.x + 26, z = pond.z + 9.75
  if (software) {
    paintedOval(f, pond.x, .01, pond.z, pond.w + 2.1, pond.d + 1.65, 0x687d4c, 0, 16)
    paintedOval(f, pond.x, .03, pond.z, pond.w, pond.d, 0x526967, 0, 16)
    paintedOval(f, x, .05, z, 6.2, 3.12, 0x65817c, 0, 4)
    f.box(x, .115, z, .63, .24, .63, iron)
    for (let i = 0; i < 12; i++) {
      const streakX = pond.x - 28 + (i * 6.31) % 52, streakZ = pond.z - 6 + (i * 2.73) % 13
      f.box(streakX, .049, streakZ, 2.6 + i % 5 * .92, .012, .07, [0x607570, 0x70837b, 0x536d6a][i % 3])
    }
  } else {
    f.shape('circle', pond.x, .011, pond.z, pond.w + 2.1, .04, pond.d + 1.65, 0x687d4c)
    f.shape('circle', pond.x, .028, pond.z, pond.w, .043, pond.d, 0x596c5e, 'water')
    f.shape('circle', x, .053, z, 5.6, .015, 2.95, 0x6d8276, 'water')
    f.shape('circle', x, .108, z, .63, .17, .63, iron)
  }

  const rays = software ? 8 : 11, segments = software ? 3 : 5, jet = software ? 'paint' : 'water'
  const arcHeight = (along: number) => .15 + 2.83 * Math.sin(Math.PI * along) * (1 - .42 * along)
  for (let ray = 0; ray < rays; ray++) {
    const angle = ray * Math.PI * 2 / rays, radius = 2.65 + .34 * (ray % 3)
    for (let step = 0; step < segments; step++) {
      const t = step / segments, next = (step + 1) / segments
      f.bar(x + Math.sin(angle) * radius * t, arcHeight(t), z + Math.cos(angle) * radius * t,
        x + Math.sin(angle) * radius * next, arcHeight(next), z + Math.cos(angle) * radius * next, .066, 0xc9d9d4, jet)
    }
  }
  f.bar(x, .15, z, x + .36, 3.55, z + .24, .066, 0xcbd8cd, jet)
}

function slideTower(f: Fabric, software: boolean) {
  const x = -1245, z = 1748.7
  f.box(x + 2.15, 4.65, z + .45, 3.1, 9.3, 3.0, tan, software ? 'stone' : 'brick')
  f.box(x + 2.15, 9.55, z + .45, 3.26, .50, 3.17, teal)
  f.box(x + 2.15, 7.59, z + 2.0, 2.16, 1.54, .12, 0x788e86, software ? 'paint' : 'window')
  const rails = [-1, 1], supports = [0, .45, .92]
  const turns = 1.50, chuteSegments = software ? 26 : 38
  const curve = (u: number) => ({x: x - .4 + 2.47 * Math.cos(u * turns * Math.PI * 2),
    y: 8.6 - u * 6.5, z: z + 3.25 + 2.55 * Math.sin(u * turns * Math.PI * 2)})
  for (let i = 1; i <= chuteSegments; i++) {
    const a = curve((i - 1) / chuteSegments), b = curve(i / chuteSegments)
    f.bar(a.x, a.y, a.z, b.x, b.y, b.z, .88, i % 4 ? 0xb94136 : 0xcf5547)
  }
  const outlet = curve(1)
  f.bar(outlet.x, outlet.y, outlet.z, outlet.x - 3.4, 1.11, outlet.z - .29, .86, 0xba483b)
  for (const t of supports) {
    const point = curve(t)
    for (const side of rails) f.post(point.x + side * .39, (point.y - .35) / 2, point.z + .51,
      .20, point.y - .35, 0xb4afb0)
  }
}

export function drawCommunityCampus(f: Fabric, walkable: WalkableSurface, software: boolean) {
  driveway(f, walkable, software)
  arrivalCanopy(f, software)
  landscapedApproach(f, walkable, software)
  rearGrounds(f, walkable, software)
  slideTower(f, software)
}
