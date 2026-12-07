import type {InteriorDetail} from './interiorDetails'
import type {InteriorPerson, InteriorPlan, InteriorSign, InteriorSolid} from './interiorPlan'

type SchoolRoom = 'tigerGym' | 'wolverineGym'
type Side = -1 | 1
type WingRoom = {
  side: Side; minZ: number; maxZ: number; title: string;
  use: 'office' | 'cafeteria' | 'library' | 'science' | 'art' | 'media' | 'design'
}
type SchoolBuild = {
  parts: InteriorDetail[]; signs: InteriorSign[]; solids: InteriorSolid[]; people: InteriorPerson[];
  theme: typeof themes[SchoolRoom]; tiger: boolean
}

const inside = 17.4, outside = 27, gymSide = 14, gymFront = 6.7
const cream = 0xeee5d6, maple = 0xc8a170, graphite = 0x3c494c, metal = 0x82908c
const paper = [0xd3b86f, 0x73a5a7, 0xa55f55, 0x7e956b]
const themes = {
  tigerGym: {wall: 0xe8d4b7, base: 0xa48a6a, hall: 0xbfb09a, team: 0xa95235, muted: 0x537b75, seat: 0x8e563a, lit: 0xffe1ad, ink: '#ffc784'},
  wolverineGym: {wall: 0xd7e1dc, base: 0x738887, hall: 0xb5c3be, team: 0x486a90, muted: 0x668991, seat: 0x455e83, lit: 0xe1eee4, ink: '#a8d9fb'},
}

// Original compressed layouts. Both route through the same public game exit.
const rooms: Record<SchoolRoom, readonly WingRoom[]> = {
  tigerGym: [
    {side: -1, minZ: -15, maxZ: -6.5, title: 'School Library', use: 'library'},
    {side: -1, minZ: -6.5, maxZ: .4, title: 'Science Classroom', use: 'science'},
    {side: -1, minZ: .4, maxZ: gymFront, title: 'Front Office', use: 'office'},
    {side: 1, minZ: -15, maxZ: -3.2, title: 'Cafeteria', use: 'cafeteria'},
    {side: 1, minZ: -3.2, maxZ: gymFront, title: 'Art Classroom', use: 'art'},
  ],
  wolverineGym: [
    {side: -1, minZ: -15, maxZ: -2.4, title: 'Cafeteria', use: 'cafeteria'},
    {side: -1, minZ: -2.4, maxZ: gymFront, title: 'Media Classroom', use: 'media'},
    {side: 1, minZ: -15, maxZ: -7.2, title: 'School Library', use: 'library'},
    {side: 1, minZ: -7.2, maxZ: .3, title: 'Design Classroom', use: 'design'},
    {side: 1, minZ: .3, maxZ: gymFront, title: 'Front Office', use: 'office'},
  ],
}

function box(b: SchoolBuild, x: number, y: number, z: number, w: number, h: number, d: number, tint: number, yaw = 0) {
  b.parts.push(['box', x, y, z, w, h, d, tint, yaw])
}

function solid(b: SchoolBuild, x: number, z: number, w: number, d: number, margin: number) {
  b.solids.push([x - w / 2 - margin, x + w / 2 + margin, z - d / 2 - margin, z + d / 2 + margin])
}

function sign(b: SchoolBuild, label: string, x: number, y: number, z: number, w: number, yaw = 0) {
  b.signs.push({label, x, y, z, w, h: .43, yaw, ink: b.theme.ink})
}

function wall(b: SchoolBuild, axis: 'x' | 'z', center: number, from: number, to: number, height: number) {
  const middle = (from + to) / 2, length = to - from
  const x = axis === 'x' ? middle : center, z = axis === 'x' ? center : middle
  const w = axis === 'x' ? length : .22, d = axis === 'x' ? .22 : length
  box(b, x, height / 2, z, w, height, d, b.theme.wall)
  const across = axis === 'x' ? d : w
  const trim = (y: number, h: number, extra: number, color: number) =>
    box(b, x, y, z, axis === 'x' ? w : across + extra, h, axis === 'x' ? across + extra : d, color)
  trim(.51, 1.02, .014, b.theme.base)
  trim(1.04, .065, .026, b.theme.team)
  solid(b, x, z, w, d, .25)
}

function partition(b: SchoolBuild, axis: 'x' | 'z', center: number, from: number, to: number, threshold: number, opening: number, height: number) {
  const left = threshold - opening / 2, right = threshold + opening / 2, head = 2.63
  wall(b, axis, center, from, left, height)
  wall(b, axis, center, right, to, height)
  const x = axis === 'x' ? threshold : center, z = axis === 'x' ? center : threshold
  const along = axis === 'x'
  box(b, x, (height + head) / 2, z, along ? opening : .22, height - head, along ? .22 : opening, b.theme.wall)
  box(b, x, head, z, along ? opening + .14 : .30, .12, along ? .30 : opening + .14, graphite)
  for (const side of [-1, 1]) {
    const edge = side * (opening / 2 - .034)
    box(b, x + (along ? edge : 0), head / 2, z + (along ? 0 : edge), along ? .07 : .30, head, along ? .30 : .07, graphite)
  }
}

function hall(b: SchoolBuild) {
  box(b, 0, .01, 10.85, 54, .02, 8.3, b.theme.hall)
  box(b, 0, .028, 13.82, 4.05, .023, 1.62, b.theme.team)
  box(b, 0, .023, 10.5, 49.2, .012, .16, b.theme.team)
  for (const side of [-1, 1] as const) {
    const corridor = side * (gymSide + inside) / 2
    box(b, corridor, .012, -4.15, inside - gymSide, .02, 21.7, b.theme.hall)
    box(b, corridor, .025, -4.15, .09, .012, 21.45, b.theme.team)
    box(b, corridor, 3.93, -4.15, inside - gymSide + .04, .14, 21.7, b.theme.wall)
    for (const z of [-12.8, -7.0, -1.2, 4.35]) box(b, corridor, 3.83, z, .22, .05, 2.6, b.theme.lit)
    box(b, corridor, 3.36, 6.67, inside - gymSide, .92, .24, b.theme.wall)
    sign(b, side < 0 ? 'WEST HALL' : 'EAST HALL', corridor, 3.05, 6.82, 2.5)
    for (const [first, last] of [[-13.6, -5.3], [-1.2, 5.75]] as const) {
      const next = side * (gymSide + .35), length = last - first
      const tint = side > 0 && !b.tiger ? b.theme.muted : b.theme.team
      box(b, next, 1.04, (first + last) / 2, .44, 2.02, length, tint)
      box(b, next + side * .232, 1.75, (first + last) / 2, .025, .067, length - .16, b.theme.lit)
      solid(b, next, (first + last) / 2, .44, length, .18)
      for (let z = first + .24; z < last - .18; z += .62) {
        const face = next + side * .230
        box(b, face, 1.06, z + .288, .021, 1.81, .027, graphite)
        box(b, face + side * .014, 1.10, z + .13, .045, .11, .11, metal)
      }
    }
    const x = side * 8.2
    box(b, x, 1.65, 14.776, 5.12, 1.26, .12, b.theme.base)
    for (let i = 0; i < 5; i++) box(b, x - 1.9 + i * .93, 1.63 + (i % 2) * .17, 14.692, .68, .76, .026, paper[i % paper.length])
  }
  sign(b, 'GYM  ·  FREE THROWS', 0, 3.13, gymFront + .15, 4.7)
  box(b, -6.2, .74, 9.45, 2.35, .08, .95, maple)
  box(b, -6.2, .39, 9.45, 1.72, .65, .52, b.theme.base)
  solid(b, -6.2, 9.45, 2.35, .95, .20)
  box(b, -6.52, .803, 9.5, .36, .033, .24, b.theme.muted)
  sign(b, 'STUDY HALL', -6.2, 1.6, gymFront + .16, 2.85)
  b.people.push({x: -15.9, z: 5.2, action: 'walk', to: [-15.9, -10.8]}, {x: 12, z: 11.6, yaw: 1.1, action: 'chat'})
}

function gym(b: SchoolBuild) {
  const line = 0xf8ecda
  partition(b, 'x', gymFront, -gymSide, gymSide, 0, 4.4, 5.3)
  for (const side of [-1, 1] as const) {
    partition(b, 'z', side * gymSide, -15, gymFront, -3.25, 2.9, 5.25)
    box(b, side * 13.82, 5.77, -4.15, .28, .52, 21.7, b.theme.base)
    box(b, side * 11, .04, -4, .09, .012, 20, line)
  }
  box(b, 0, .036, -4, 22, .012, .10, line)
  b.parts.push(['cylinder', 0, .043, -4, 3.4, .009, 3.4, line],
    ['cylinder', 0, .05, -4, 3.26, .009, 3.26, b.theme.team])
  for (const end of [-1, 1] as const) {
    const base = -4 + end * 10, face = -end, backboard = base + face * 1.16
    box(b, 0, .04, base, 22, .012, .11, line)
    box(b, 0, .037, base + face * 2.8, 4.85, .01, 5.6, b.theme.team)
    box(b, 0, .049, base + face * 5.6, 4.89, .012, .10, line)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 8, next = (i + 1) * Math.PI / 8
      const fromX = 1.74 * Math.cos(a), toX = 1.74 * Math.cos(next)
      const fromZ = face * 1.74 * Math.sin(a), toZ = face * 1.74 * Math.sin(next)
      box(b, (fromX + toX) / 2, .049, base + face * 5.6 + (fromZ + toZ) / 2,
        Math.hypot(toX - fromX, toZ - fromZ) + .025, .011, .08, line, -Math.atan2(toZ - fromZ, toX - fromX))
    }
    box(b, 0, 4.39, backboard - face * .42, .16, 2.16, .16, graphite)
    box(b, 0, 5.49, backboard - face * .42, .18, .13, .8, graphite)
    box(b, 0, 3.42, backboard, 1.78, 1.04, .10, cream)
    box(b, 0, 3.29, backboard + face * .058, .62, .39, .014, b.theme.muted)
    for (const offset of [-1, 1]) {
      box(b, offset * .229, 3.05, backboard + face * .46, .04, .037, .45, 0xb95e3e)
      box(b, 0, 3.05, backboard + face * (.46 + offset * .21), .45, .037, .043, 0xb95e3e)
    }
  }
  const stands = b.tiger ? 1 : -1
  for (const [min, max] of [[-13.0, -5], [-1.5, 5.1]]) {
    const z = (min + max) / 2, length = max - min
    for (let row = 0; row < 3; row++) {
      const x = stands * (11.78 + row * .72), rise = .47 + row * .48
      box(b, x, rise / 2, z, .71, rise, length, b.theme.base)
      box(b, x, rise, z, .75, .095, length, row === 1 ? b.theme.team : maple)
    }
    box(b, stands * 13.5, 1.86, z, .10, .09, length, metal)
    for (const end of [min + .18, max - .18]) box(b, stands * 13.5, 1.45, end, .095, .87, .095, metal)
    solid(b, stands * 12.5, z, 2.30, length, .20)
  }
  box(b, 0, 5.62, -14.83, 7.52, 1.03, .22, graphite)
  sign(b, b.tiger ? 'TIGER GYM' : 'WOLVERINE GYM', 0, 5.65, -14.698, 6.9)
  b.people.push({x: -stands * 8.5, z: -3.8, action: 'stretch', yaw: stands * 1.28})
}

function wing(b: SchoolBuild, r: WingRoom) {
  const z = (r.minZ + r.maxZ) / 2, d = r.maxZ - r.minZ
  const x = r.side * (inside + outside) / 2, w = outside - inside
  const roomFloor = r.use === 'library' ? 0xa49778 : r.use === 'cafeteria' ? 0xc9c3a4 : r.use === 'office' ? 0xb1a28e : b.theme.hall
  box(b, x, .009, z, w, .018, d, roomFloor)
  box(b, x, 3.94, z, w, .14, d, b.theme.wall)
  for (const offset of [-1.8, 1.8]) box(b, x + offset, 3.845, z, .24, .06, Math.min(4.6, d * .65), b.theme.lit)
  partition(b, 'z', r.side * inside, r.minZ, r.maxZ, z, 2.55, 3.9)
  wall(b, 'x', r.maxZ, Math.min(r.side * inside, r.side * outside), Math.max(r.side * inside, r.side * outside), 3.9)
  sign(b, r.title.toUpperCase(), r.side * (inside - .13), 2.98, z, 2.57, -r.side * Math.PI / 2)
  if (r.use === 'library') library(b, r, z)
  else if (r.use === 'cafeteria') cafeteria(b, r, z)
  else if (r.use === 'office') office(b, r, z)
  else classroom(b, r, z)
}

function library(b: SchoolBuild, r: WingRoom, z: number) {
  const x = r.side * 25.94
  for (const offset of [-2.29, 2.29]) {
    const bz = z + offset
    box(b, x, 1.13, bz, .62, 2.26, 2.9, 0x89694e)
    for (let shelf = 0; shelf < 3; shelf++) {
      box(b, x - r.side * .33, .36 + shelf * .68, bz, .20, .065, 2.86, maple)
      for (let i = 0; i < 6; i++) {
        box(b, x - r.side * .36, .57 + shelf * .68, bz - 1.13 + i * .44,
          .15, .31 + (i % 3) * .06, .28, paper[(i + shelf) % paper.length])
      }
    }
    solid(b, x, bz, .65, 2.9, .27)
  }
  const readingX = r.side * 23.37
  box(b, readingX, .021, z, 3.9, .018, 4.85, b.theme.muted)
  table(b, readingX, z + 1.22, 2.36, .97, maple)
  table(b, readingX, z - 1.22, 2.36, .97, maple)
  for (const offset of [-1.22, 1.37]) chair(b, r.side * 21.7, z + offset, r.side, b.theme.seat)
  b.people.push({x: r.side * 21.7, z: z + 1.37, yaw: r.side * 1.56, action: 'read'})
}

function chair(b: SchoolBuild, x: number, z: number, facing: number, tint: number) {
  box(b, x, .205, z, .27, .41, .29, graphite)
  box(b, x, .46, z, .48, .095, .54, tint)
  box(b, x - facing * .22, .67, z, .085, .43, .52, tint)
  solid(b, x, z, .55, .58, .15)
}

function table(b: SchoolBuild, x: number, z: number, w: number, d: number, top: number) {
  box(b, x, .78, z, w, .09, d, top)
  for (const end of [-1, 1]) box(b, x + end * (w / 2 - .22), .37, z, .09, .74, d * .72, graphite)
  solid(b, x, z, w, d, .21)
}

function cafeteria(b: SchoolBuild, r: WingRoom, z: number) {
  const centerX = r.side * 23.23, counterX = r.side * 26.04
  box(b, counterX, .48, z, 1.23, .96, 4.8, b.theme.muted)
  box(b, counterX - r.side * .06, .986, z, 1.35, .12, 4.98, cream)
  solid(b, counterX, z, 1.35, 4.98, .21)
  for (const offset of [-1.6, -.8, 0, .8, 1.6]) box(b, counterX - r.side * .16, 1.075, z + offset, .67, .047, .53, paper[Math.round(offset / .8 + 2) % paper.length])
  sign(b, 'LUNCH COUNTER', r.side * 26.71, 2.18, z, 3.0, -r.side * Math.PI / 2)
  for (const offset of [-3.28, 3.28]) {
    const bz = z + offset
    table(b, centerX - r.side * 1.47, bz, 2.64, .95, maple)
    for (const side of [-1, 1]) {
      box(b, centerX - r.side * 1.47, .45, bz + side * .83, 2.48, .11, .33, b.theme.seat)
      box(b, centerX - r.side * 1.47, .226, bz + side * .83, 1.78, .44, .12, graphite)
      solid(b, centerX - r.side * 1.47, bz + side * .83, 2.45, .33, .18)
    }
    for (const end of [-1, 1]) box(b, centerX - r.side * 1.47 + end * .66, .84, bz, .48, .028, .33, end > 0 ? cream : b.theme.muted)
  }
  b.people.push({x: r.side * 23.2, z: z - .84, yaw: r.side * .52, action: 'chat'},
    {x: r.side * 24.1, z: z + .02, yaw: -r.side * 2.48, action: 'chat'})
}

function office(b: SchoolBuild, r: WingRoom, z: number) {
  const x = r.side * 24.48
  box(b, x, .48, z + .59, 1.04, .96, 3.28, b.theme.muted)
  box(b, x, .998, z + .59, 1.22, .10, 3.45, maple)
  solid(b, x, z + .59, 1.22, 3.45, .21)
  box(b, x + r.side * .11, 1.20, z + .83, .095, .36, .48, graphite)
  box(b, x - r.side * .20, 1.077, z + .12, .25, .042, .37, cream)
  box(b, r.side * 26.59, 1.32, z - 1.36, .48, 2.64, 1.49, b.theme.base)
  solid(b, r.side * 26.59, z - 1.36, .48, 1.49, .20)
  box(b, r.side * 20.45, .46, r.minZ + .65, 2.84, .18, .65, b.theme.seat)
  box(b, r.side * 20.45, .71, r.minZ + .38, 2.82, .48, .12, b.theme.seat)
  solid(b, r.side * 20.45, r.minZ + .61, 2.84, .76, .19)
  b.people.push({x: r.side * 25.62, z: z + .57, yaw: -r.side * Math.PI / 2, action: 'work'})
}

function classroom(b: SchoolBuild, r: WingRoom, z: number) {
  const boardX = r.side * 26.78, color = r.use === 'art' ? 0x886875 : r.use === 'science' ? 0x507579 : b.theme.team
  box(b, boardX, 1.97, z, .12, 1.28, 4.77, maple)
  box(b, boardX - r.side * .073, 1.98, z, .044, 1.11, 4.59, r.use === 'art' ? 0xe2d6bb : 0x495f5b)
  for (const mark of [-1.25, -.35, .56, 1.42]) box(b, boardX - r.side * .104, 1.95, z + mark, .015, .046, .52, paper[Math.round((mark + 1.25) * 1.14) % paper.length])
  const rowOffset = Math.min(2.02, (r.maxZ - r.minZ) * .29)
  for (const end of [-1, 1]) for (const depth of [4.6, 6.6]) {
    const x = r.side * (inside + depth), dz = z + end * rowOffset
    table(b, x, dz, 1.14, 1.35, r.use === 'science' ? color : maple)
    chair(b, x - r.side * .82, dz, r.side, color)
    if (r.use === 'media' || r.use === 'design') {
      box(b, x + r.side * .19, 1.01, dz, .054, .35, .56, graphite)
      box(b, x + r.side * .153, 1.012, dz, .022, .26, .45, b.theme.muted)
    } else {
      box(b, x, .843, dz + .23, .29, .028, .33, cream)
      b.parts.push(['cylinder', x, .93, dz - .33, .13, .19, .13, color])
    }
  }
  const cabinet = r.side * 25.58
  box(b, cabinet, .59, r.maxZ - .61, 1.63, 1.09, .73, color)
  box(b, cabinet, 1.165, r.maxZ - .61, 1.72, .09, .80, maple)
  solid(b, cabinet, r.maxZ - .61, 1.72, .80, .19)
  if (r.use === 'art') {
    for (let i = 0; i < 3; i++) box(b, cabinet - r.side * .18, 1.51 + i * .02, r.maxZ - .88 + i * .18, .62, .41, .087, paper[i], -.16)
  }
  if (r.use === 'science' || r.use === 'media') {
    b.people.push({x: r.side * (inside + 6.6 - .82), z: z + rowOffset, yaw: r.side * Math.PI / 2, action: 'read'})
  }
}

export function schoolInteriorPlan(room: SchoolRoom): InteriorPlan {
  const b: SchoolBuild = {parts: [], signs: [], solids: [], people: [], theme: themes[room], tiger: room === 'tigerGym'}
  hall(b)
  gym(b)
  for (const wingRoom of rooms[room]) wing(b, wingRoom)
  return {parts: b.parts, signs: b.signs, solids: b.solids, people: b.people}
}
