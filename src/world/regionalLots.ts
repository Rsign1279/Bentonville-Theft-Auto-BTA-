import type {Fabric} from './props'
import {facadeCell} from './blockFacades'
import {rand, type Footprint} from './mapData'

type Clearance = (x: number, z: number, radius: number) => boolean

const parkColors = [0x69574e, 0x596d77, 0x6d7f70, 0x9a9077, 0x8d5348, 0xc0b7a3]
const hedges = [0x728652, 0x879550, 0x607944, 0x6f8755]

/** Adds near-view house fronts and yards without changing the building shell. */
export function drawRegionalHouse(f: Fabric, b: Footprint, siding: number, roof: number, yaw: number,
  frontWidth: number, depth: number, software: boolean, clear: Clearance) {
  const c = Math.cos(yaw), s = Math.sin(yaw), front = depth / 2
  const {x, z, h} = b
  const random = rand((x * 73977 + z * 97187) | 0)
  const point = (u: number, v: number) => [x + u * c + v * s, z - u * s + v * c] as const
  const box = (u: number, y: number, v: number, w: number, h: number, d: number, tint: number) => {
    const [xx, zz] = point(u, v)
    f.box(xx, y, zz, w, h, d, tint, 'paint', yaw)
  }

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
  box(0, Math.min(2.70, h - .45), front + .58, 2.44, .15, 1.03, roof)
  if (!software) {
    const [rx, rz] = point(0, -front - .04)
    f.facade(rx, h * .51, rz, frontWidth - .08, h * .96, yaw + Math.PI, facadeCell.paired, siding)
    for (const side of [-1, 1]) {
      const [xx, zz] = point(side * (frontWidth / 2 + .037), 0)
      f.facade(xx, h * .51, zz, depth - .1, h * .97, yaw + side * Math.PI / 2, facadeCell.house, siding)
    }
    box(-frontWidth * .23, h + .97, -.4, .94, 1.65, 1.03, 0xa07c68)
    box(0, h * .96, front + .09, frontWidth, .15, .23, 0xaca898)
  }

  const [entryX, entryZ] = point(0, front + 2.3)
  if (clear(entryX, entryZ, 1.08)) box(0, -.01, front + 2.3, 1.38, .05, 2.50, 0xb3a690)

  const side = random() > .5 ? 1 : -1
  const [carX, carZ] = point(side * (frontWidth / 2 + 1.92), front - 1.7)
  if (random() < .23 && clear(carX, carZ, 2.85)) {
    const u = side * (frontWidth / 2 + 1.92), v = front - 1.7
    const paint = parkColors[Math.floor(random() * parkColors.length)]
    box(u, -.006, v, 2.75, .07, 6.5, 0xa9a18f)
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
  f.tier = 'items'
}
