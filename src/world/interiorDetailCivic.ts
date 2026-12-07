import type {InteriorDetail} from './interiorDetails'
import type {Room} from './interiors'

const oak = 0xad855f
const darkOak = 0x644b39
const brass = 0xa08a61
const metal = 0x4e5c60
const cream = 0xe8e0d0
const paper = [0xe7d9b9, 0xb2cacc, 0xd8bd8b, 0x9db0a3] as const
const halfTurn = Math.PI / 2

function noticeBoard(parts: InteriorDetail[], x: number, y: number, z: number, width: number, height: number, yaw: number, frame = darkOak) {
  const push = (u: number, v: number, depth: number, w: number, h: number, thickness: number, color: number) => {
    parts.push(['box', x + Math.cos(yaw) * u + Math.sin(yaw) * depth, y + v,
      z - Math.sin(yaw) * u + Math.cos(yaw) * depth, w, h, thickness, color, yaw])
  }
  push(0, 0, 0, width, height, .08, frame)
  push(0, 0, .05, width - .11, height - .11, .035, 0xb49c78)
  for (let i = 0; i < 6; i++) {
    const u = (i % 3 - 1) * width * .25, v = (i < 3 ? 1 : -1) * height * .21
    push(u, v, .075, width * .176, height * .29, .014, paper[i % paper.length])
    for (let line = 0; line < 2; line++) {
      push(u - .025, v + .04 - line * .075, .085, width * (.116 - line * .026), .014, .01, 0x788782)
    }
  }
}

function planter(parts: InteriorDetail[], x: number, z: number, base: number) {
  parts.push(['cylinder', x, .31, z, .51, .61, .51, base],
    ['cylinder', x, .605, z, .55, .075, .55, base],
    ['cylinder', x, .656, z, .46, .032, .46, 0x4f4737],
    ['round', x, .95, z, .45, .56, .46, 0x607d5d],
    ['round', x - .16, .86, z + .08, .29, .34, .32, 0x80956b, .1, -.17, -.23],
    ['round', x + .13, 1.04, z + .04, .25, .48, .29, 0x6c8b61, -.2, .06, .32],
    ['round', x + .05, .79, z - .13, .35, .26, .24, 0x455e4a, .28])
}

function waitingChair(parts: InteriorDetail[], x: number, z: number, fabric: number) {
  parts.push(['bevel', x, .48, z, .76, .13, .76, fabric],
    ['bevel', x, .79, z - .34, .75, .55, .115, fabric, 0, -.12])
  for (const side of [-1, 1]) {
    parts.push(['box', x + side * .27, .23, z + .23, .055, .46, .056, metal],
      ['box', x + side * .27, .23, z - .24, .055, .46, .056, metal],
      ['bevel', x + side * .38, .65, z, .067, .075, .56, oak])
  }
}

function deskFront(parts: InteriorDetail[], z: number, hue: number, accent: number, slatted = false) {
  parts.push(['bevel', 0, .115, z, 5.44, .14, .16, 0x495454],
    ['bevel', 0, .63, z + .025, 5.51, .79, .092, hue],
    ['bevel', 0, 1.15, z - .51, 5.82, .074, 1.25, accent])
  if (slatted) for (let i = 0; i < 20; i++) {
    parts.push(['box', -2.52 + i * .263, .63, z + .082, .026, .69, .017, darkOak])
  }
  // Closed folios and a compact counter screen are visible from the approach.
  parts.push(['bevel', 1.48, 1.205, z - .18, .38, .035, .27, 0x698e87, -.06],
    ['bevel', 1.56, 1.225, z - .185, .32, .025, .23, cream, .04],
    ['box', -.83, 1.32, z - .48, .065, .31, .075, metal],
    ['bevel', -.83, 1.508, z - .477, .67, .39, .075, 0x333e44, 0, -.12],
    ['box', -.83, 1.509, z - .437, .57, .295, .012, 0x778b91, 0, -.12])
}

function squarePatrol(parts: InteriorDetail[], halfWidth: number, halfDepth: number) {
  const blue = 0x657b77
  deskFront(parts, -6.31, 0x71604d, 0xc2a87f, true)
  for (const x of [-5.45, -4.35, 4.35, 5.45]) waitingChair(parts, x, 2.55, blue)
  const left = -halfWidth + .08
  noticeBoard(parts, left, 1.68, -3.3, 2.55, 1.35, halfTurn)
  parts.push(['bevel', -5.44, .52, -3.56, 1.34, 1.01, 1.45, blue],
    ['bevel', -5.44, 1.04, -3.56, 1.46, .065, 1.55, oak],
    ['bevel', 5.44, .47, -3.52, 1.03, .90, 1.58, 0x665f52],
    ['bevel', 5.44, .94, -3.52, 1.13, .09, 1.64, oak])
  for (let i = 0; i < 3; i++) {
    parts.push(['bevel', 5.31, 1.075 + i * .14, -3.55 - i * .085, .82, .11, .19, 0x4e6560],
      ['box', 5.31, 1.17 + i * .14, -3.55 - i * .085, .69, .205, .045, paper[i], 0, -.24])
  }
  parts.push(['bevel', 0, .013, halfDepth - 1.38, 2.55, .025, 1.03, 0x5a6a67],
    ['box', 0, .031, halfDepth - 1.72, 2.24, .011, .023, brass])
  planter(parts, halfWidth - .8, 4.55, 0xb59d80)
}

function museumLobby(parts: InteriorDetail[], halfWidth: number, halfDepth: number, height: number) {
  deskFront(parts, -6.31, 0x9c7654, 0xb7a99a, true)
  const glass = -halfWidth + .16
  for (let i = 0; i < 5; i++) {
    const z = -6 + i * 3
    parts.push(['box', glass, .32, z, .12, .63, 2.93, 0x8a9b93],
      ['box', glass - .02, 2.23, z, .035, 3.07, 2.8, i % 2 ? 0x8ca9aa : 0x9eb8b8],
      ['box', glass + .018, 1.27, z, .095, .06, 2.93, 0x6b8681],
      ['box', glass + .018, 3.15, z, .095, .06, 2.93, 0x6b8681],
      ['box', glass - .001, 2.74, z + .54, .027, 2.06, .115, 0xb3c8c1])
  }
  for (const side of [-1, 1]) {
    const x = side * 7
    parts.push(['bevel', x, .491, 1.5, 1.07, .085, 4.09, 0xc29c70],
      ['box', x, .535, -.2, .86, .01, .019, darkOak], ['box', x, .535, 3.2, .86, .01, .019, darkOak])
    for (const z of [5.9, -4.1]) planter(parts, side * (halfWidth - 1.36), z, 0x7c8278)
  }
  parts.push(['bevel', halfWidth - .22, 1.79, 4.75, .19, 1.36, 2.57, 0x796a58],
    ['bevel', halfWidth - .342, 1.79, 4.75, .09, 1.26, 2.45, 0xbcaa87],
    ['round', halfWidth - .408, 1.69, 4.68, .043, .53, 1.81, 0x708884, 0, .2],
    ['round', halfWidth - .422, 1.965, 5.22, .04, .33, 1.22, 0x8c9f92, 0, -.32],
    ['box', 0, height - .54, -halfDepth + .055, 7.8, .075, .1, 0x95806e])
}

function policeLobby(parts: InteriorDetail[], halfWidth: number, halfDepth: number) {
  const navy = 0x465975
  deskFront(parts, -5.7, navy, 0xafb0a4)
  for (const x of [-2.79, 0, 2.79]) parts.push(['box', x, 1.73, -6.235, .059, .92, .08, 0x6e858b])
  parts.push(['box', 0, 2.226, -6.235, 5.62, .054, .063, 0x6e858b])
  for (let i = 0; i < 4; i++) {
    const x = -4.4 + i * 1.1
    parts.push(['bevel', x, .528, 3.6, .85, .067, .85, 0x526a87],
      ['bevel', x, .861, 3.992, .83, .74, .071, 0x526a87],
      ['box', x - .28, .21, 3.42, .056, .42, .055, metal],
      ['box', x + .28, .21, 3.79, .056, .42, .055, metal])
  }
  parts.push(['bevel', 6.17, .44, 3.95, 1.13, .85, 1.62, 0x7d817b],
    ['bevel', 6.17, .9, 3.95, 1.19, .075, 1.72, 0xbdbaa9])
  for (let i = 0; i < 3; i++) parts.push(['box', 5.589, .54, 3.48 + i * .45, .025, .49, .41, navy],
    ['box', 5.562, .64, 3.48 + i * .45, .032, .036, .13, 0xaeb5ae])
  noticeBoard(parts, -halfWidth + .14, 1.81, -1.15, 2.48, 1.35, halfTurn, 0x536476)
  parts.push(['bevel', 0, .014, halfDepth - 1.5, 2.36, .026, 1.03, 0x63717e])
  planter(parts, halfWidth - .83, -3.02, 0xb1a79a)
}

function paintArc(parts: InteriorDetail[], x: number, z: number, radius: number, start: number, end: number, count: number, color: number) {
  for (let i = 0; i < count; i++) {
    const a = start + (end - start) * i / count, b = start + (end - start) * (i + 1) / count
    const ax = x + radius * Math.cos(a), az = z + radius * Math.sin(a)
    const bx = x + radius * Math.cos(b), bz = z + radius * Math.sin(b)
    parts.push(['box', (ax + bx) / 2, .041, (az + bz) / 2, Math.hypot(bx - ax, bz - az) + .032,
      .009, .059, color, -Math.atan2(bz - az, bx - ax)])
  }
}

function communityCenter(parts: InteriorDetail[], halfWidth: number, halfDepth: number, height: number) {
  deskFront(parts, 8.29, 0x806a55, 0xb49b75, true)
  paintArc(parts, -7.5, -11.0, 1.73, 0, Math.PI, 12, cream)
  paintArc(parts, -7.5, -15.3, 5.4, .32, 2.82, 18, cream)
  for (let lane = 0; lane < 5; lane++) {
    const x = 2.67 + lane * 2.43
    parts.push(['box', x, .044, -8.4, .12, .01, 13.42, 0x367f9d],
      ['box', x, .046, -14.49, .60, .01, .105, 0x367f9d],
      ['box', x, .046, -2.17, .60, .01, .105, 0x367f9d],
      ['bevel', x, .141, -16.57, .68, .225, .52, 0x628b9e],
      ['box', x, .265, -16.57, .62, .032, .47, 0xe0e4d8])
  }
  // Compact deck handrails hug the side of the water, leaving the lane prompt open.
  for (const z of [-1.26, -1.9]) {
    parts.push(['cylinder', 13.83, .54, z, .063, 1.06, .063, 0xadbabe],
      ['cylinder', 13.72, 1.07, z, .061, .26, .061, 0xadbabe, 0, 0, halfTurn])
  }
  parts.push(['box', 13.60, 1.069, -1.58, .065, .065, .68, 0xaebbc0],
    ['bevel', -6, .515, 13, 2.97, .115, .89, 0xb99569],
    ['bevel', 6, .515, 13, 2.97, .115, .89, 0xb99569],
    ['box', 7.9, height - .46, -halfDepth + .13, 8.3, .18, .2, 0x7aa1a6],
    ['box', -7.7, height - .46, -halfDepth + .13, 8.2, .18, .2, 0xa38667])
  for (const x of [-halfWidth + 1.15, halfWidth - 1.15]) planter(parts, x, halfDepth - 2.42, 0xa39c86)
}

function schoolGym(parts: InteriorDetail[], halfWidth: number, halfDepth: number, height: number, tiger: boolean) {
  const team = tiger ? 0xb85d32 : 0x42658e
  const rail = tiger ? 0x3f4747 : 0x62727f
  const accent = tiger ? 0xeec28c : 0xceae6b
  const wood = tiger ? 0xa68260 : 0x98a2a2
  parts.push(['cylinder', 0, .04, -4, 3.6, .009, 3.6, cream],
    ['cylinder', 0, .046, -4, 3.46, .008, 3.46, team],
    ['box', 0, .051, -4, 3.48, .006, .059, cream])
  paintArc(parts, 0, -8.2, 1.76, 0, Math.PI, 12, cream)
  paintArc(parts, 0, .2, 1.76, Math.PI, Math.PI * 2, 12, cream)
  for (const z of [-13, 4.95]) {
    parts.push(['bevel', halfWidth - 1.93, .97, z, .12, 1.88, .12, rail],
      ['bevel', halfWidth - .42, 1.54, z, .12, 1.35, .12, rail],
      ['bevel', halfWidth - 1.2, 1.77, z, 1.57, .074, .074, rail, 0, 0, .34])
  }
  for (let row = 0; row < 3; row++) {
    const x = 12.15 + row * .55, y = .55 + row * .9
    parts.push(['bevel', x, y, -4, .28, .075, 17.77, wood],
      ['box', x - .163, y - .048, -4, .046, .075, 17.44, team])
  }
  for (const x of [-6, 6]) {
    parts.push(['bevel', x + .29, .843, 11.74, .72, .044, .25, cream, .09],
      ['box', x + .19, .87, 11.74, .38, .008, .016, 0x637876, .09],
      ['bevel', x + .83, .865, 11.5, .13, .03, .23, accent, -.04])
  }
  const scoreboard = -halfDepth + .065
  const y = height - 1.03
  parts.push(['bevel', 5.45, y, scoreboard, 4.04, .91, .13, rail],
    ['box', 5.45, y, scoreboard + .073, 3.82, .72, .027, 0x333d41],
    ['box', 5.45, y + .26, scoreboard + .093, 3.48, .032, .016, team])
  for (let i = 0; i < 6; i++) {
    const x = 4.13 + i * .475
    parts.push(['box', x, y + .05, scoreboard + .096, .25, .038, .02, accent],
      ['box', x, y - .12, scoreboard + .096, .23, .041, .02, 0x987956])
  }
  for (const x of [-halfWidth + .53, halfWidth - .53]) {
    parts.push(['bevel', x, .73, halfDepth - 3.81, .78, 1.41, 1.76, rail],
      ['box', x, 1.48, halfDepth - 3.81, .82, .075, 1.79, team])
  }
}

export function civicInteriorDetails(room: Room, width: number, depth: number, height: number): InteriorDetail[] {
  const halfWidth = width / 2, halfDepth = depth / 2
  const parts: InteriorDetail[] = []
  switch (room) {
    case 'station': squarePatrol(parts, halfWidth, halfDepth); break
    case 'lobby': museumLobby(parts, halfWidth, halfDepth, height); break
    case 'precinct': policeLobby(parts, halfWidth, halfDepth); break
    case 'commons': communityCenter(parts, halfWidth, halfDepth, height); break
    case 'tigerGym': schoolGym(parts, halfWidth, halfDepth, height, true); break
    case 'wolverineGym': schoolGym(parts, halfWidth, halfDepth, height, false); break
  }
  return parts
}
