import type {InteriorDetail} from './interiorDetails'
import type {InteriorPlan, InteriorSign, InteriorSolid} from './interiorPlan'

type RoomBuild = {parts: InteriorDetail[]; solids: InteriorSolid[]}

const limestone = 0xe1dbcc, charcoal = 0x415155, cream = 0xeee9d8
const oak = 0xb89169, oakEdge = 0x88694c, teal = 0x4f7776, courtBlue = 0x4d7784
const poolBlue = 0x459cb9, copper = 0xbe8f65

function block(b: RoomBuild, x: number, y: number, z: number, w: number, h: number, d: number, color: number, round = false) {
  b.parts.push([round ? 'bevel' : 'box', x, y, z, w, h, d, color])
}

function solid(b: RoomBuild, x: number, z: number, w: number, h: number, d: number, color: number) {
  block(b, x, h / 2, z, w, h, d, color)
  b.solids.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2])
}

function floor(b: RoomBuild, x: number, z: number, w: number, d: number, color: number, y = .014) {
  block(b, x, y, z, w, .016, d, color)
}

function paintLine(b: RoomBuild, x1: number, z1: number, x2: number, z2: number, color: number, y = .054) {
  b.parts.push(['box', (x1 + x2) / 2, y, (z1 + z2) / 2, Math.hypot(x2 - x1, z2 - z1) + .026,
    .008, .054, color, -Math.atan2(z2 - z1, x2 - x1)])
}

function arc(b: RoomBuild, x: number, z: number, radius: number, start: number, end: number, count: number, color: number) {
  for (let i = 0; i < count; i++) {
    const a = start + (end - start) * i / count, c = start + (end - start) * (i + 1) / count
    paintLine(b, x + Math.cos(a) * radius, z + Math.sin(a) * radius,
      x + Math.cos(c) * radius, z + Math.sin(c) * radius, color)
  }
}

function partition(b: RoomBuild, x: number, z: number, w: number, d: number, accent: number) {
  solid(b, x, z, w, 3.55, d, limestone)
  block(b, x, .62, z, w + .045, 1.23, d + .044, accent)
  block(b, x, 1.26, z, w + .075, .075, d + .075, oakEdge)
  block(b, x, 3.56, z, w + .08, .096, d + .08, oak)
}

function roomCanopy(b: RoomBuild, x: number, z: number, w: number, d: number, height: number) {
  block(b, x, height, z, w, .13, d, cream)
  for (const offset of [-w * .25, w * .25]) {
    block(b, x + offset, height - .10, z, .15, .075, d * .62, charcoal)
    block(b, x + offset, height - .148, z, .104, .022, d * .60, 0xfff2cb)
  }
}

function bench(b: RoomBuild, x: number, z: number, color: number) {
  for (const side of [-1, 1]) block(b, x + side * .86, .235, z, .11, .47, .61, charcoal)
  block(b, x, .49, z, 2.42, .125, .72, color, true)
  block(b, x, .75, z - .31, 2.40, .39, .10, color, true)
  b.solids.push([x - 1.25, x + 1.25, z - .42, z + .40])
}

function lobby(b: RoomBuild) {
  floor(b, 0, 12.24, 26.3, 9.2, 0xb4c5b8)
  floor(b, 0, 12.63, 6.6, 7.65, 0xded3b7, .026)
  floor(b, 0, 15.75, 3.35, 1.35, 0x647a74, .039)
  for (const x of [-5.06, 5.06]) floor(b, x, 11.1, .103, 10.15, copper, .029)
  for (const x of [-8.4, 8.4]) bench(b, x, 13.55, x < 0 ? 0x9d755e : 0x648782)

  // Registration has a lowered end at the right and a clear approach from the entrance.
  block(b, -.64, .52, 7.77, 4.2, 1.04, 1.20, 0x617d78, true)
  block(b, -.64, 1.07, 7.77, 4.37, .105, 1.33, oak, true)
  block(b, 2.06, .40, 7.79, 1.27, .80, 1.16, 0x617d78, true)
  block(b, 2.06, .83, 7.79, 1.43, .085, 1.30, oak, true)
  for (let i = 0; i < 13; i++) block(b, -2.55 + i * .32, .52, 8.39, .044, .73, .026, 0x435e5b)
  block(b, -1.52, 1.27, 7.67, .72, .33, .116, charcoal, true)
  block(b, -1.52, 1.285, 7.734, .63, .246, .024, 0x92aaa0)
  block(b, .63, 1.145, 8.03, .51, .049, .36, 0x6f8672)
  block(b, 2.09, .894, 8.04, .34, .031, .27, cream)
  b.solids.push([-2.86, 2.81, 7.07, 8.47])
  roomCanopy(b, 0, 11.04, 12.2, 6.55, 4.64)
  block(b, 0, 2.67, 7.935, 3.46, .61, .084, charcoal)
  for (const x of [-1.43, 1.43]) block(b, x, 3.80, 7.935, .033, 1.68, .033, charcoal)
  for (const side of [-1, 1]) {
    b.parts.push(['cylinder', side * 12.08, .32, 15.9, .54, .62, .54, 0xa59a80],
      ['round', side * 12.08, .91, 15.9, .75, .85, .71, 0x708765])
  }
}

function hoop(b: RoomBuild, x: number, z: number, toward: number) {
  block(b, x, 4.81, z - .45 * toward, .13, 2.37, .13, charcoal)
  block(b, x, 3.85, z - .36 * toward, .12, .12, .44, charcoal)
  block(b, x, 3.58, z - .22 * toward, 1.89, 1.08, .12, charcoal)
  block(b, x, 3.60, z - .14 * toward, 1.69, .89, .055, 0xdfdfcc)
  block(b, x, 3.40, z - .096 * toward, .59, .05, .034, 0xaab2a4)
  block(b, x, 3.05, z + .28 * toward, .47, .045, .048, 0xc36e43)
  block(b, x, 3.05, z + .62 * toward, .47, .045, .048, 0xc36e43)
  for (const side of [-1, 1]) {
    block(b, x + side * .22, 3.05, z + .44 * toward, .048, .045, .31, 0xc36e43)
    block(b, x + side * .15, 2.94, z + .47 * toward, .018, .22, .02, cream)
  }
}

function sportsHall(b: RoomBuild) {
  for (let i = 0; i < 16; i++) {
    floor(b, -14.12 + i * .84, -6.73, .834, 19.68, [0xcaa477, 0xc59c6f, 0xbb9066, 0xd1ac7b][i % 4])
  }
  for (const z of [-15.65, 2.17]) paintLine(b, -13.65, z, -1.38, z, cream)
  for (const x of [-13.65, -1.38]) paintLine(b, x, -15.65, x, 2.17, cream)
  paintLine(b, -13.65, -6.74, -1.38, -6.74, cream)
  arc(b, -7.5, -6.74, 1.37, 0, Math.PI * 2, 20, cream)
  for (const end of [-1, 1]) {
    const key = -6.74 + end * 6.87, base = -6.74 + end * 8.91
    floor(b, -7.5, (key + base) / 2, 3.15, Math.abs(base - key), courtBlue, .041)
    paintLine(b, -9.07, key, -5.93, key, cream)
    arc(b, -7.5, key, 1.55, end < 0 ? 0 : Math.PI, end < 0 ? Math.PI : Math.PI * 2, 11, cream)
    hoop(b, -7.5, base + .10 * end, -end)
  }
  // Blue sideline marks identify a transverse practice court.
  for (const x of [-11.34, -3.69]) paintLine(b, x, -10.19, x, -3.28, 0x657b8c, .064)
  for (const z of [-10.19, -3.28]) paintLine(b, -11.34, z, -3.69, z, 0x657b8c, .064)

  for (const x of [-12.9, -11.3, -9.7, -5.3, -3.7, -2.1]) block(b, x, 1.01, -16.84, 1.44, 1.91, .21, courtBlue, true)
  for (const z of [-13.1, -7.3, -1.5]) {
    block(b, -7.5, 5.77, z, 12.6, .20, .16, 0x6e7d77)
    block(b, -7.5, 5.54, z, 6.77, .066, .16, 0xfff8df)
  }
}

function swimmingHall(b: RoomBuild) {
  floor(b, 8.5, -7.51, 16.2, 18.59, 0xd5d9ce)
  // Campus collision supplies the original 1.4…13.6 by -16.2…-.6 water rectangle.
  floor(b, 7.5, -8.4, 12.2, 15.6, poolBlue, .038)
  for (let i = 0; i < 5; i++) {
    const x = 2.62 + i * 2.44
    floor(b, x, -8.4, 2.36, 15.35, i % 2 ? 0x429bb8 : 0x50a6c0, .047)
    floor(b, x, -8.4, .104, 13.6, 0x3583a2, .061)
    for (const z of [-14.85, -2.02]) floor(b, x, z, .54, .095, 0x3583a2, .062)
    block(b, x, .155, -16.54, .66, .268, .51, 0x7495a0, true)
    block(b, x, .298, -16.55, .59, .044, .44, cream)
  }
  for (let lane = 1; lane < 5; lane++) {
    const x = 1.4 + lane * 2.44
    block(b, x, .096, -8.4, .070, .056, 15.28, lane % 2 ? 0xc4ad56 : 0xc57150)
    for (let i = 0; i < 8; i++) block(b, x, .12, -14.86 + i * 1.86, .111, .071, .69, lane % 2 ? 0xe6d184 : 0xe6b394)
  }
  for (const x of [1.29, 13.71]) block(b, x, .10, -8.4, .24, .14, 15.83, cream)
  for (const z of [-16.3, -.50]) block(b, 7.5, .10, z, 12.4, .14, .24, cream)
  for (const z of [-13.2, -2.01]) {
    for (const offset of [-.38, .38]) {
      b.parts.push(['cylinder', 13.88, .59, z + offset, .068, 1.18, .068, 0xbccbd0],
        ['cylinder', 13.69, 1.17, z + offset, .070, .39, .070, 0xbccbd0, 0, 0, Math.PI / 2])
    }
    block(b, 13.42, .43, z, .058, .06, .69, 0xaabdc4)
  }
  for (const z of [-13.0, -7.6, -2.2]) {
    block(b, 8.25, 5.75, z, 10.6, .16, .12, 0x849a9c)
    block(b, 8.25, 5.62, z, 6.9, .057, .13, 0xedf9ec)
  }
  for (let i = 0; i < 9; i++) floor(b, 3.18 + 1.08 * i, 1.45, .62, .115, 0x719da3, .028)
}

function studyTable(b: RoomBuild, x: number, z: number, west: boolean) {
  block(b, x, .79, z, 3.25, .105, 1.38, oak, true)
  for (const side of [-1, 1]) block(b, x + side * 1.18, .38, z, .119, .76, 1.09, charcoal)
  b.solids.push([x - 1.72, x + 1.72, z - .75, z + .75])
  for (const side of [-1, 1]) {
    const seatZ = z + side * 1.22, seatX = x + side * .68
    block(b, seatX, .43, seatZ, .58, .13, .57, west ? 0xa17058 : teal, true)
    block(b, seatX, .67, seatZ + side * .22, .56, .34, .084, west ? 0xa17058 : teal)
    block(b, seatX, .21, seatZ, .17, .41, .19, charcoal)
    b.solids.push([seatX - .31, seatX + .31, seatZ - .31, seatZ + .31])
  }
  for (let i = 0; i < 3; i++) {
    block(b, x - .84 + i * .74, .859, z - .16, .37, .036, .30, [0xc0a377, 0x6e9087, 0xa08e6c][i])
    block(b, x - .84 + i * .74, .882, z - .16, .29, .018, .22, cream)
  }
}

function studios(b: RoomBuild) {
  for (const side of [-1, 1]) {
    const x = side * 18.39, wall = side * 14.80
    floor(b, x, 10.68, 6.86, 11.93, side < 0 ? 0xc99875 : 0xb4c2b0)
    partition(b, wall, 7.37, .22, 5.16, side < 0 ? 0xa9896f : 0x74938b)
    partition(b, wall, 14.86, .22, 3.48, side < 0 ? 0xa9896f : 0x74938b)
    partition(b, x, 4.78, 6.89, .22, side < 0 ? 0xa9896f : 0x74938b)
    roomCanopy(b, x, 10.78, 6.95, 11.90, 3.65)
    studyTable(b, x, 8.51, side < 0)
    studyTable(b, x, 13.81, side < 0)
    solid(b, side * 21.18, 11.28, .75, 1.65, 2.73, 0x78877a)
    for (let i = 0; i < 7; i++) block(b, side * 20.77, 1.41, 10.17 + i * .34, .12, .31, .21,
      [0xa9664a, 0x668a88, 0xd3ac77, 0xaca284][i % 4])
  }

  // The original events station remains outside the west studio entrance.
  block(b, -14.63, 1.62, 8.95, .13, 1.47, 2.48, oakEdge, true)
  block(b, -14.55, 1.62, 8.95, .045, 1.32, 2.31, 0xc5ad88)
  for (let i = 0; i < 6; i++) {
    block(b, -14.52, 1.33 + Math.floor(i / 3) * .53, 8.24 + i % 3 * .70, .019, .36, .54,
      [0xdaceaf, 0x91aaa2, 0xcfab84][i % 3])
  }
}

function wings(b: RoomBuild) {
  partition(b, -.19, -7.09, .33, 19.68, teal)
  partition(b, -12.96, 3.86, 3.58, .24, courtBlue)
  partition(b, -2.56, 3.86, 4.23, .24, courtBlue)
  partition(b, 2.22, 2.65, 4.28, .24, 0x769c9a)
  partition(b, 12.63, 2.65, 3.83, .24, 0x769c9a)
  for (const [x, z, w, tint] of [[-7.76, 3.86, 7.22, courtBlue], [7.5, 2.65, 6.67, 0x769c9a]] as const) {
    block(b, x, 3.59, z, w, .37, .35, tint)
    block(b, x, 3.36, z, w, .075, .36, oak)
  }
  partition(b, -14.95, -10.72, .20, 12.15, courtBlue)
  partition(b, -14.95, .86, .20, 4.86, courtBlue)
  partition(b, 14.89, -9.10, .19, 15.58, 0x769c9a)
  floor(b, -18.44, -6.37, 6.85, 19.91, 0x9cae9d)
  floor(b, 18.33, -6.52, 6.72, 19.65, 0xd3d6c9)
  for (const z of [-12.7, -8.33, -3.96]) floor(b, -18.13, z, 2.05, 3.01, 0x62877d, .029)
  for (const z of [-11.75, -6.01, -.27]) bench(b, 18.4, z, 0x72918d)
}

export function communityInteriorPlan(): InteriorPlan {
  const b: RoomBuild = {parts: [], solids: []}
  wings(b)
  lobby(b)
  sportsHall(b)
  swimmingHall(b)
  studios(b)
  const signs: InteriorSign[] = [
    {label: 'FRONT DESK', x: 0, y: 2.67, z: 7.99, w: 3.35, h: .55, ink: '#d2e4d4'},
    {label: 'GYM COURTS', x: -7.76, y: 3.56, z: 4.05, w: 3.3, h: .54, ink: '#edd3aa'},
    {label: 'LAP POOL', x: 7.5, y: 3.56, z: 2.85, w: 2.67, h: .54, ink: '#b0d9dc'},
    {label: 'COMMUNITY STUDIO', x: -14.675, y: 2.79, z: 8.74, w: 2.4, h: .47, yaw: Math.PI / 2, ink: '#e8c8a7'},
    {label: 'STUDY ROOM', x: 14.675, y: 2.79, z: 8.74, w: 2.15, h: .47, yaw: -Math.PI / 2, ink: '#cfddba'},
    {label: 'FITNESS STUDIO', x: -14.80, y: 2.75, z: -5.0, w: 2.5, h: .43, yaw: Math.PI / 2, ink: '#d2ddaa'},
  ]
  return {
    parts: b.parts, solids: b.solids, signs,
    people: [
      {x: .14, z: 6.64, yaw: 0, action: 'desk'},
      {x: -11.6, z: 11.9, yaw: Math.PI / 2, action: 'chat'},
      {x: -10.1, z: 11.84, yaw: -Math.PI / 2, action: 'chat'},
      {x: 4.72, z: 6.85, action: 'walk', to: [8.42, 5.73]},
      {x: -12.1, z: -10.63, yaw: .27, action: 'stretch'},
      {x: -18.17, z: -8.26, yaw: .62, action: 'stretch'},
      {x: 11.92, z: .79, yaw: -.78, action: 'work'},
      {x: -17.8, z: 10.62, yaw: Math.PI, action: 'work'},
      {x: 19.07, z: 9.73, yaw: Math.PI, action: 'read'},
    ],
  }
}
