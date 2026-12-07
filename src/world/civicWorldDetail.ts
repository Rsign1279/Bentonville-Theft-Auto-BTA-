import type {Fabric} from './props'
import type {Block, Campus, Ground} from './campuses'

const graphite = 0x455452
const limestone = 0xcbbfa3
const paleConcrete = 0xbdb6a5
const cream = 0xeee8d7
const bronze = 0x725946
const clearGlass = 0x728f94

/** Exterior finishes follow the playable shell. The museum and library plans are compressed. */
export function drawCivicBlock(f: Fabric, block: Block, campus: Campus): boolean {
  if (block.kind === 'library') {
    library(f, block)
  } else if (block.kind === 'museum') {
    amazeum(f, block)
  } else if (campus.id === 'commons' && block.kind === 'stucco') {
    communityHall(f, block)
  } else if (campus.id === 'commons' && block.kind === 'natatorium') {
    communityPool(f, block)
  } else {
    return false
  }
  return true
}

function library(f: Fabric, {x, z, w, d, h}: Block) {
  // The real plan has jogs and curved bays. Preserve the solid footprint below the glass.
  f.box(x, .44, z, w, .88, d, 0xa4977e, 'stone')
  f.box(x, h / 2 + .44, z, w - 2.2, h - .88, d, limestone, 'stone')
  f.box(x, h / 2 + .44, z, w, h - .88, d - 2.2, limestone, 'stone')
  for (const s of [-1, 1]) {
    const endX = x + s * (w / 2 - .55)
    const longZ = z + s * (d / 2 - .55)
    f.box(endX, h / 2 + .44, longZ, 1.1, h - .88, 1.1, limestone, 'stone')
    f.box(endX, h / 2 + .44, z - s * (d / 2 - .73), 1.55, h - .88, .23, limestone, 'stone', -Math.PI / 4)
  }
  f.box(x, h + .09, z, w + .16, .22, d + .16, graphite)
  f.box(x, h + .34, z, w + 1.5, .28, d + 1.5, 0x926a4c)
  f.box(x, h + .54, z, w + 1.7, .13, d + 1.7, 0x4d625b)
  f.box(x + 13.5, h + 1.10, z - 2.2, 18.5, 1.03, 9.5, 0xadad9b)
  f.box(x + 13.5, h + 1.58, z - 2.2, 18.8, .20, 9.8, 0x61716b)
  f.box(x + 13.5, h + 1.09, z + 2.57, 17.5, .40, .06, clearGlass, 'glass')

  for (const front of [-1, 1]) {
    const wall = z + front * (d / 2 + .055)
    const bayY = 3.96
    for (const offset of [-18, -10.5, 10.5, 18]) {
      const bay = x + offset
      f.box(bay, bayY, wall, 6.35, 5.8, .14, bronze)
      f.box(bay, bayY, wall + front * .08, 5.98, 5.42, .12, clearGlass, 'glass')
      for (const mullion of [-1.99, 0, 1.99]) f.box(bay + mullion, bayY, wall + front * .17, .11, 5.44, .07, graphite)
      f.box(bay, bayY + 1.63, wall + front * .165, 5.98, .13, .11, graphite)
      f.box(bay, .95, wall + front * .11, 6.56, .21, .42, cream, 'stone')
    }
    f.box(x, 7.46, wall, w - 4.6, .18, .30, cream, 'stone')
  }
  for (const s of [-1, 1]) {
    const face = x + s * (w / 2 + .04)
    f.box(face, 3.98, z, .13, 5.2, d - 5.8, bronze)
    f.box(face + s * .085, 3.98, z, .12, 4.88, d - 6.3, clearGlass, 'glass')
    for (const offset of [-4.1, 0, 4.1]) f.box(face + s * .16, 3.98, z + offset, .1, 4.9, .15, graphite)
    f.box(face + s * .15, 2.48, z, .11, .14, d - 6.3, graphite)
  }
}

function amazeum(f: Fabric, {x, z, w, d, h}: Block) {
  const wall = 0xe1d8c1
  const westBay = w * .29
  const west = x - w / 2 + westBay / 2
  const east = x + westBay / 2
  const canopyZ = z + d / 2 + .92
  f.box(x, 2.65, z, w, 5.3, d, wall)
  f.box(west, 6.45, z - 1.15, westBay - .08, 2.3, d - 2.3, 0xcfc7b6)
  f.box(east, (h + 5.3) / 2, z, w - westBay, h - 5.3, d, wall)
  f.box(west, 7.76, z - 1.15, westBay + .4, .33, d - 1.8, 0x566a69)
  f.box(east, h + .12, z + .3, w - westBay + .8, .26, d + 1.1, 0x697878)
  f.box(east + 6, h + .64, z - 7, 11, .9, 15, 0x5f7172)
  f.box(east + 6, h + 1, z - 7, 11.25, .21, 15.25, 0x91988b)

  const frontZ = z + d / 2
  // A playful series of sunshades survives at street distance. The center door stays open.
  const finTints = [0xb46843, 0x4a858a, 0xd4ac56, 0x719064, 0x507080]
  for (const [index, offset] of [-27.3, -24.4, -21.5, -18.6, -15.7, 13.5, 16.4, 19.3, 22.2, 25.1, 28].entries()) {
    const finH = offset < 0 ? 4.45 : 7.65
    f.box(x + offset, finH / 2 + .65, frontZ + .265, .65, finH, .56, finTints[index % finTints.length])
  }
  f.box(west, 3.1, frontZ + .032, westBay - 2.4, 2.7, .07, 0x647d82, 'glass')
  f.box(x + 21, 5.5, frontZ + .035, 17.2, 5.1, .07, 0x668688, 'glass')
  f.box(x + 21, 5.83, frontZ + .10, 17.5, .15, .08, graphite)
  f.box(x + 21, 9.76, frontZ + .035, 17.7, 1.25, .07, 0x92a6a3, 'glass')
  for (const face of [-1, 1]) {
    f.box(x + face * (w / 2 + .045), 3.4, z + .7, .09, 2.22, d - 8.2, 0x668388, 'glass')
    f.box(x + face * (w / 2 + .10), 2.22, z + .7, .19, .19, d - 7.9, 0x7b7870)
    for (const offset of [-12, -6, 0, 6, 12]) f.box(x + face * (w / 2 + .11), 3.4, z + offset, .12, 2.25, .13, graphite)
  }
  f.box(west, 6.02, frontZ - 1.1, westBay - .06, .58, 2.7, bronze)
  f.box(x, 6.02, canopyZ, 61, .58, 2.45, bronze)
  f.box(x, 6.38, canopyZ, 61.32, .16, 2.56, 0x4d5a55)
  f.box(x, 5.68, canopyZ, 60.8, .11, 2.36, 0xb08a68)
  f.tier = 'detail'
  for (let offset = -27; offset < 29; offset += 2.7) f.box(x + offset, 5.57, canopyZ, .11, .12, 2.35, 0x735f47)
  f.tier = 'items'
}

function communityHall(f: Fabric, {x, z, w, d, h}: Block) {
  const cap = 0x747c73
  const face = z - d / 2
  f.box(x, h / 2, z, w, h, d, 0xd0c1a8, 'stone')
  f.box(x, .53, z, w + .09, 1.06, d + .09, 0xa49b87, 'stone')
  f.box(x, h + .22, z, w + .7, .44, d + .7, cap)
  f.box(x, h + .49, z, w + .78, .13, d + .78, bronze)
  f.box(x - 5, h + .89, z + 5.2, 14, .62, 10, cap)
  f.box(x - 5, h + 1.24, z + 5.2, 14.4, .14, 10.4, 0x93958a)
  for (const offset of [-13.2, -4.4, 4.4, 13.2]) {
    const bay = x + offset
    f.box(bay, 4.23, face - .047, 7.43, 4.6, .1, graphite)
    f.box(bay, 4.23, face - .127, 7, 4.19, .09, 0x73908f, 'glass')
    for (const mullion of [-1.75, 0, 1.75]) f.box(bay + mullion, 4.23, face - .19, .11, 4.2, .07, graphite)
    f.box(bay, 4.93, face - .19, 7.05, .12, .08, graphite)
    f.box(bay, 1.89, face - .17, 7.7, .18, .44, cream, 'stone')
  }
  f.box(x - 2.2, 7.97, face - .1, w - 5, .42, .35, 0x58787a)
  f.box(x - w / 2 - .05, 5.75, z, .10, 1.61, d - 6, clearGlass, 'glass')
  f.box(x, 5.75, z + d / 2 + .05, w - 5, 1.61, .10, clearGlass, 'glass')
}

function communityPool(f: Fabric, {x, z, w, d, h}: Block) {
  const roofH = 4.6
  const eaves = h + .3
  const steel = 0x55788b
  f.box(x, h / 2, z, w, h, d, 0xc9c1ab, 'stone')
  f.box(x, .41, z, w + .1, .82, d + .1, 0x8b9391, 'stone')
  f.box(x, h - .45, z, w + .11, .38, d + .11, graphite)
  f.box(x, eaves, z, w + .62, .48, d + .62, 0x647d87)
  f.shape('roof', x, h + 2.6, z, w + 1.2, roofH, d + 1.2, steel)
  f.box(x, eaves + roofH + .025, z, .24, .13, d + 1.22, 0x849eaa)
  for (const face of [-1, 1]) {
    const paneX = x + face * (w / 2 + .05)
    const paneZ = z + face * (d / 2 + .05)
    f.box(paneX, h - 2.51, z, .11, 2.85, d - 4, 0x72969e, 'glass')
    f.box(x, h - 2.51, paneZ, w - 4, 2.85, .11, 0x72969e, 'glass')
    f.box(paneX + face * .09, h - 4, z, .25, .16, d - 3.6, bronze)
    f.box(x, h - 4, paneZ + face * .09, w - 3.6, .16, .25, bronze)
    for (const offset of [-14, -10, -6, -2, 2, 6, 10, 14]) {
      f.box(paneX + face * .065, h - 2.51, z + offset, .1, 2.86, .13, graphite)
      f.box(x + offset, h - 2.51, paneZ + face * .065, .13, 2.86, .1, graphite)
    }
  }
  f.tier = 'detail'
  for (let offset = -d / 2 + 2; offset < d / 2; offset += 3.6) {
    for (const face of [-1, 1]) f.bar(x, eaves + roofH + .065, z + offset, x + face * (w / 2 + .57), eaves + .077, z + offset, .10, 0x6c91a1)
  }
  f.tier = 'items'
}

/** Park work stays in the existing shelters, boundary fixtures and flush landscape. */
export function drawCivicGrounds(f: Fabric, campus: Campus) {
  if (campus.id === 'orchards') {
    for (const ground of campus.grounds ?? []) {
      if (ground.kind === 'pavilion') orchardsPavilion(f, ground)
      if (ground.kind === 'path') orchardsPaths(f, ground)
    }
  }
  if (campus.id === 'memorial') {
    memorialPaths(f, campus)
    for (const ground of campus.grounds ?? []) {
      if (ground.kind === 'field') memorialDiamond(f, ground)
      if (ground.kind === 'courts') memorialCourts(f, ground)
    }
  }
}

function orchardsPavilion(f: Fabric, {x, z, w, d}: Ground) {
  f.box(x, .098, z, w + 4.0, .03, d + 3.2, paleConcrete)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = x + sx * (w / 2 - .5)
    const pz = z + sz * (d / 2 - .5)
    f.box(px, .21, pz, .48, .42, .48, 0xa09b8d)
    f.bar(px, 2.12, pz, px - sx * .82, 3.23, pz, .17, bronze)
    f.bar(px, 2.12, pz, px, 3.23, pz - sz * .82, .14, bronze)
  }
  for (const sz of [-1, 1]) {
    f.box(x, 3.40, z + sz * (d / 2 + .19), w + .94, .17, .28, 0x80654e)
    f.box(x, 3.50, z + sz * (d / 2 + .26), w + 1.5, .095, .21, 0x6c5548)
  }
  f.box(x, 5.23, z, .23, .12, d + 1.45, 0x6c5548)
}

function orchardsPaths(f: Fabric, {x, z, w, d}: Ground) {
  for (const s of [-1, 1]) {
    for (const edge of [-1, 1]) {
      f.box(x, .126, z + s * d / 2 + edge * 1.36, w + 2.83, .008, .17, 0xa89a83)
      f.box(x + s * w / 2 + edge * 1.36, .126, z, .17, .008, d - 3, 0xa89a83)
    }
  }
  // Flat connections join the shelter, play area, and splash pad to the existing loop.
  for (const offset of [-48, 0, 48]) {
    f.box(x + offset, .095, z + 19, 3.5, .034, 27, paleConcrete)
    f.box(x + offset, .12, z + d / 2 - 1.8, 3.6, .01, .35, 0xb6a58b)
  }
  // The mapped park has an outdoor theatre. A lawn stage is compressed into the open north side.
  f.box(x + 23, .055, z - 17, 3, .024, 28, paleConcrete)
  const stageZ = z - 24
  f.box(x + 23, .086, stageZ, 13.5, .03, 6.5, 0xb2a18a)
  f.box(x + 23, .103, stageZ - 2.6, 13.1, .02, .20, bronze)
  for (const [row, width] of [14, 17, 20].entries()) f.box(x + 23, .082, stageZ + 6.1 + 2.05 * row, width, .024, .88, 0x94a074)
}

function memorialPaths(f: Fabric, {parking, grounds}: Campus) {
  const lot = parking[0]
  const courts = grounds?.find(ground => ground.kind === 'courts')
  const fields = grounds?.filter(ground => ground.kind === 'field')
  if (!courts || !fields?.length) return
  const pathX = lot.x + lot.w / 2 + 9
  const branchZ = (courts.z + courts.d / 2 + fields[0].z - fields[0].d / 2) / 2
  f.box(pathX, .068, (branchZ + lot.z) / 2, 3.6, .026, Math.abs(branchZ - lot.z) + 2, paleConcrete)
  const farField = fields[fields.length - 1]
  f.box((pathX + farField.x) / 2, .065, branchZ, farField.x - pathX, .028, 3.6, paleConcrete)
  for (const field of fields) {
    const fieldEdge = field.z - field.d / 2
    f.box(field.x - field.w / 2 - 2, .068, (branchZ + fieldEdge) / 2, 2.8, .026, fieldEdge - branchZ, paleConcrete)
  }
  f.box((pathX + lot.x + lot.w / 2) / 2, .068, lot.z, pathX - lot.x - lot.w / 2, .026, 3.6, paleConcrete)
}

function memorialDiamond(f: Fabric, {x, z, w, d}: Ground) {
  const homeZ = z + d / 2 - 8
  const fence = 0x567465
  const line = 0xdfd4b4
  // Outfield mowing bands are painted geometry. The diamond and backstop stay in place.
  for (const side of [-1, 1]) {
    f.box(x + side * (w / 2 - 6.7), .081, z - 6.5, 7.4, .007, d - 16, 0x64934f)
    f.box(x + side * (w / 2 - .035), 1.25, z, .13, .10, d, fence)
    f.box(x + side * 18, .103, homeZ - 18, 50.9, .014, .12, line, 'paint', side * Math.PI / 4)
  }
  f.box(x, 1.25, z - d / 2 + .025, w, .10, .13, fence)
  for (const offset of [-3.75, -1.25, 1.25, 3.75]) f.box(x + offset, 2, homeZ + 4, .09, 3.85, .075, 0x6c7a70)
  for (const height of [1.03, 2.02, 3.01]) f.box(x, height, homeZ + 4, 9.8, .053, .075, 0x6c7a70)
}

function memorialCourts(f: Fabric, {x, z, w, d}: Ground) {
  const rail = 0x526b61
  for (const side of [-1, 1]) {
    const edge = z + side * d / 2
    f.box(x, .32, edge, w, .24, .13, rail)
    f.box(x, 1.69, edge, w, .052, .074, rail)
    for (const offset of [-.46, -.21, .21, .46]) {
      const center = x + w * offset
      f.box(center, 2.96, edge, .14, .13, .14, 0x81918a)
    }
  }
}
