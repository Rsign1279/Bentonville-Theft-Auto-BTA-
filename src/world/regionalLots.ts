import type {Fabric} from './props'
import {facadeCell} from './blockFacades'
import {rand, roadDistance, type Footprint} from './mapData'
import {drawRefinedResidence} from './refinedResidential'

type Clearance = (x: number, z: number, radius: number) => boolean

const parkColors = [0x69574e, 0x596d77, 0x6d7f70, 0x9a9077, 0x8d5348, 0xc0b7a3]
const hedges = [0x728652, 0x879550, 0x607944, 0x6f8755]
const fenceCedar = 0x8f7a62

/** Adds near-view house fronts and yards without changing the building shell. */
export function drawRegionalHouse(f: Fabric, b: Footprint, siding: number, roof: number, yaw: number,
  frontWidth: number, depth: number, software: boolean, clear: Clearance, drawShell: () => void) {
  const c = Math.cos(yaw), s = Math.sin(yaw), front = depth / 2
  const {x, z, h} = b
  const random = rand((x * 73977 + z * 97187) | 0)
  const point = (u: number, v: number) => [x + u * c + v * s, z - u * s + v * c] as const
  const box = (u: number, y: number, v: number, w: number, h: number, d: number, tint: number, surface: Parameters<Fabric['box']>[7] = 'paint') => {
    const [xx, zz] = point(u, v)
    f.box(xx, y, zz, w, h, d, tint, surface, yaw)
  }
  const clearAt = (u: number, v: number, r: number) => clear(...point(u, v), r)
  const approach = (u: number, start: number, halfWidth: number) => {
    let end = start
    for (let v = start; v <= start + 24; v += .7) {
      const distance = roadDistance(...point(u, v))
      if (distance <= halfWidth + 1.9) return end
      if (!clearAt(u, v, halfWidth)) break
      end = v
    }
    return start
  }

  f.withRefinement(x,z,78,() => {
    drawShell()
    f.tier = 'detail'
    const bays = frontWidth >= 15 ? 3 : 2
    const bay = frontWidth / bays
    for (let i = 0; i < bays; i++) {
      const [xx, zz] = point((i + .5) * bay - frontWidth / 2, front + .042)
      const cell = i === 0 && random() > .58 ? facadeCell.paired : facadeCell.house
      f.facade(xx, h * .51, zz, bay + .005, h * .97, yaw, cell, siding)
    }
    box(0, 1.06, front + .1, 1.12, 2.1, .12, 0x485f57)
    box(0, .12, front + .49, 2.28, .19, .89, 0xafa790)
    const porchRoof = Math.min(2.70, h - .45)
    box(0, porchRoof, front + .58, 2.44, .15, 1.03, roof)
    if (software) return
    const [rx, rz] = point(0, -front - .04)
    f.facade(rx, h * .51, rz, frontWidth - .08, h * .96, yaw + Math.PI, facadeCell.paired, siding)
    for (const side of [-1, 1]) {
      const [xx, zz] = point(side * (frontWidth / 2 + .037), 0)
      f.facade(xx, h * .51, zz, depth - .1, h * .97, yaw + side * Math.PI / 2, facadeCell.house, siding)
    }
    box(-frontWidth * .23, h + .97, -.4, .94, 1.65, 1.03, 0xa07c68)
    box(0, h * .96, front + .09, frontWidth, .15, .23, 0xaca898)
    const columnHeight = porchRoof - .27
    for (const u of [-.97, .97]) box(u, .21 + columnHeight / 2, front + .86, .10, columnHeight, .10, 0xc7bdb0)
    box(0, .05, front + .93, 1.73, .16, .39, 0xb8ac99)
    f.withPremiumDetail(() => {
      const style = rand((Math.imul(x * 100, 35897) ^ Math.imul(z * 100, 89419)) | 0)
      const accent = [0xd4c8b2, 0xb6a98f, 0xd0cec2, 0x9c9d8b][Math.floor(style() * 4)]
      const masonry = [0x908578, 0xaa8f7e, 0x7d8074][Math.floor(style() * 3)]
      const roofYaw = b.w > b.d ? Math.PI / 2 : 0
      const roofWidth = Math.min(b.w, b.d) + 1.1
      const roofLength = Math.max(b.w, b.d) + 1.0
      const roofPitch = -Math.atan2(roofWidth / 2, 2.7)
      const roofSlope = Math.hypot(roofWidth / 2, 2.7)

      // Adjacent slopes meet just under the ridge flashing. The texture follows the roof pitch.
      for (const side of [-1, 1]) {
        const angle = roofYaw + side * Math.PI / 2
        const X = x + Math.sin(angle) * roofWidth / 4, Z = z + Math.cos(angle) * roofWidth / 4
        f.facade(X, h + 1.01, Z, roofLength - .035, roofSlope - .038, angle, facadeCell.roof, roof, roofPitch)
        const [xx, zz] = point(side * (frontWidth / 2 + .048), 0)
        const sideYaw = yaw + side * Math.PI / 2
        const bays = depth >= 14 ? 3 : 2
        const span = (depth - .12) / bays
        // Match the local cladding direction while giving each elevation its own window rhythm.
        for (let bay = 0; bay < bays; bay++) {
          const offset = (bay + .5) * span - (depth - .12) / 2
          const color = bay === 0 && style() > .52 ? accent : siding
          f.facade(xx + Math.cos(sideYaw) * offset, h * .51, zz - Math.sin(sideYaw) * offset,
            span - .005, h * .95, sideYaw, facadeCell.house, color)
        }
        box(side * (frontWidth / 2 + .07), .27, 0, .19, .44, depth + .12, masonry, 'stone')
        box(side * (frontWidth / 2 + .05), h * .49, front - .01, .14, h * .91, .16, accent)
      }
      f.box(x, h + 2.35, z, .17, .087, roofLength - .03, roof, 'paint', roofYaw)
      for (const wing of [-1, 1]) box(wing * (frontWidth / 4 + .4), .27, front + .048,
        frontWidth / 2 - .82, .43, .15, masonry, 'stone')
      box(0, porchRoof - .24, front + 1.09, 2.12, .16, .13, accent)

      // Raised foundation plantings cover curbside gaps between existing house solids and paths.
      for (const wing of [-1, 1]) {
        const u = wing * Math.min(frontWidth * .32, 5.15)
        const v = front + 2.08 + style() * .36
        const [X, Z] = point(u, v)
        if (!clear(X, Z, 1.15)) continue
        const leaf = hedges[Math.floor(style() * hedges.length)]
        const spread = 1.22 + style() * .55
        const height = .63 + style() * .65
        box(u, -.032, v, spread * 1.88, .045, 1.21, 0x67604b)
        f.shape('ball', X, height * .55, Z, spread * 1.18, height * 1.17, 1.12, leaf, 'paint', yaw)
        for (const stem of [-1, 1]) {
          const [px, pz] = point(u + stem * spread * .56, v + stem * .14)
          f.shape('ball', px, height * (.39 + style() * .31), pz, 1.04, height * .81, .93,
            hedges[Math.floor(style() * hedges.length)], 'paint', yaw + stem * .22)
        }
      }
    })
  },() => drawRefinedResidence(f,b,siding,roof,yaw,frontWidth,depth,clear))

  f.tier = 'detail'
  const pathStart = front + 1.05
  const walkEnd = approach(0, front + 2.3, .68)
  if (walkEnd > pathStart + 1.30) {
    box(0, -.01, (pathStart + walkEnd) / 2, 1.38, .05, walkEnd - pathStart, 0xb0a792, software ? 'paint' : 'paving')
  } else if (clearAt(0, front + 2.3, 1.08)) {
    box(0, -.01, front + 2.3, 1.38, .05, 2.50, 0xb3a690)
  }

  const side = random() > .5 ? 1 : -1
  const [carX, carZ] = point(side * (frontWidth / 2 + 1.92), front - 1.7)
  const parkedCar = random() < .23 && clear(carX, carZ, 2.85)
  if (parkedCar) {
    const u = side * (frontWidth / 2 + 1.92), v = front - 1.7
    const paint = parkColors[Math.floor(random() * parkColors.length)]
    box(u, -.006, v, 2.75, .07, 6.5, 0xa9a18f, software ? 'paint' : 'paving')
    box(u, .60, v, 1.78, .54, 4.16, paint)
    box(u, 1.05, v - .14, 1.49, .50, 1.95, 0x63777b)
    box(u, 1.32, v - .18, 1.46, .12, 1.54, paint)
    for (const us of [-1, 1]) for (const vs of [-1, 1]) {
      box(u + us * .82, .30, v + vs * 1.29, .24, .51, .51, 0x343939)
    }
    for (const us of [-1, 1]) box(u + us * .62, .65, v + 2.09, .24, .12, .051, 0xe0dac0)
  }

  const setback = random() > .54 ? 1.6 : -.9
  const u = side * (frontWidth / 2 + 1.1)
  const v = front + setback
  const [yardX, yardZ] = point(u, v)
  if (clear(yardX, yardZ, 1.1)) {
    const leaf = hedges[Math.floor(random() * hedges.length)]
    f.shape('crown', yardX, .42, yardZ, 1.34, .94, 1.25, leaf, 'paint', yaw)
    if (!software) f.shape('crown', yardX + .31, .57, yardZ - .31, .82, .8, .76, 0x8c985c, 'paint', yaw + .7)
  }

  if (parkedCar || random() < (software ? .12 : .32)) {
    const drivewayU = side * (frontWidth / 2 + 1.92)
    const start = front + 1.4, end = approach(drivewayU, start, 1.4)
    if (end - start > 2.2) {
      box(drivewayU, -.003, (start + end) / 2, 2.78, .07, end - start, 0xa8a298, software ? 'paint' : 'paving')
      if (!software) for (let seam = start + 2.6; seam < end - .7; seam += 2.6) {
        box(drivewayU, .028, seam, 2.72, .012, .032, 0x8e897c)
      }
    }
  }

  const frontage = random()
  if (frontage < (software ? .19 : .58)) {
    // Leave a wide central break for the walk and keep the drive outside the wall line.
    const boundary = front + 5.15 + random() * 1.6
    const center = frontWidth * .28, span = Math.min(4.6, frontWidth * .28)
    for (const wing of [-1, 1]) {
      const u = wing * center
      if (!clearAt(u, boundary, span / 2 + .18)) continue
      if (frontage < .18) {
        const finish = software ? 'paint' : siding & 1 ? 'stone' : 'plaster'
        box(u, .32, boundary, span, .63, .29, 0xab9f8b, finish)
        if (!software) box(u, .65, boundary, span + .08, .12, .39, 0xc8bdab, 'paving')
      } else if (frontage < .38) {
        for (const end of [-1, 1]) box(u + end * span / 2, .52, boundary, .17, 1.08, .17, fenceCedar)
        for (const height of [.37, .75]) box(u, height, boundary, span, .115, .105, fenceCedar)
        // A short return beside the footpath reads as a gate left open.
        const edge = u - wing * span / 2
        if (clearAt(edge, boundary - .67, .53)) {
          box(edge, .56, boundary - 1.06, .12, 1.02, .12, fenceCedar)
          for (const height of [.37, .75]) box(edge, height, boundary - .52, .10, .095, 1.07, fenceCedar)
        }
      } else {
        const leaf = hedges[Math.floor(random() * hedges.length)]
        for (let offset = -span / 2; offset <= span / 2 + .01; offset += span / 4) {
          const [xx, zz] = point(u + offset, boundary)
          f.shape('crown', xx, .48 + random() * .09, zz, 1.32, .98, 1.04, leaf, 'paint', yaw)
        }
        const [xx, zz] = point(u, boundary)
        f.solids?.boxAt(xx, .39, zz, span + .67, .76, .79, yaw)
      }
    }
  }
  f.tier = 'items'
}
