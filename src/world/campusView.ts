import type {Fabric} from './props'
import {lamp, tree} from './props'
import type {WalkableSurface} from './walkableSurface'
import {campusList, campusSolids, stadiumParts, type Block, type Campus} from './campuses'
import {facadeCell} from './blockFacades'

type Obstacle = {x: number; z: number; w: number; d: number}
const iron = 0x3c4746, white = 0xf4f2ea, trim = 0xd8d0bd

/** Builds the three civic campuses into the shared static batches (no new materials). */
export function buildCampuses(f: Fabric, walkable: WalkableSurface, obstacles: Obstacle[]) {
  for (const c of campusList) {
    lot(f, walkable, c)
    for (const b of c.blocks) block(f, b, c)
    facadeSigns(f, c)
    monument(f, c)
    if (c.stadium) stadium(f, walkable, c.stadium)
    if (c.board) eventsBoard(f, c.board.x, c.board.z)
    obstacles.push(...campusSolids(c))
  }
}

function lot(f: Fabric, walkable: WalkableSurface, c: Campus) {
  const {drive} = c
  f.box(drive.x, .1, drive.z, drive.w, .04, drive.d, 0x55585a)
  walkable.add(drive.x, drive.z, drive.w, drive.d, .12)
  for (const p of c.parking) {
    f.box(p.x, .1, p.z, p.w, .04, p.d, 0x55585a)
    walkable.add(p.x, p.z, p.w, p.d, .12)
    // Two rows of 2.7 m stalls with a centre aisle.
    for (let x = p.x - p.w / 2 + 2; x <= p.x + p.w / 2 - 2; x += 2.7) for (const s of [-1, 1])
      f.box(x, .145, p.z + s * (p.d / 2 - 2.8), .12, .016, 5.2, white)
    f.box(p.x, .13, p.z - p.d / 2 + .3, p.w - 2, .016, .12, white)
    f.box(p.x, .13, p.z + p.d / 2 - .3, p.w - 2, .016, .12, white)
    for (const s of [-1, 1]) for (let x = p.x - p.w / 2 + 6; x < p.x + p.w / 2; x += 22) lamp(f, x, p.z + s * (p.d / 2 + 1.2), 6.5)
  }
  // Walk from the lot to the doors.
  const e = c.entrance, p = c.parking[0]
  const z0 = Math.min(e.z, p.z), z1 = Math.max(e.z, p.z)
  f.box(e.x, .105, (z0 + z1) / 2, 7, .04, z1 - z0, 0xc7bea8)
}

function block(f: Fabric, b: Block, c: Campus) {
  const {x, z, w, d, h} = b
  if (b.kind === 'glass') {
    const front = c.id === 'commons' ? -1 : 1
    const bays = Math.max(3, Math.round(w / 4.5)), span = w / bays
    f.box(x, h / 2, z, w, h, d, 0x6f8281, 'glass')
    for (const sign of [-1, 1]) {
      const yaw = sign > 0 ? 0 : Math.PI, face = z + sign * (d / 2 + .035)
      for (let i = 0; i < bays; i++) {
        f.facade(x + (i + .5) * span - w / 2, h / 2, face, span - .015, h - .07, yaw, facadeCell.office, 0xa5a397)
      }
      f.box(x, .27, face, w + .06, .52, .11, 0x8c8981)
      f.box(x, h - .48, face, w + .10, .18, .15, 0xada996)
    }
    f.box(x, 3.27, z + front * (d / 2 + .52), Math.min(w - 2, 8.4), .21, 1.23, 0x737e78)
    f.box(x, 3.16, z + front * (d / 2 + .54), Math.min(w - 2.14, 8.26), .035, 1.17, 0xa9a896)
    f.box(x, h + .20, z, w + .6, .4, d + .6, trim)
    return
  }
  const brick = b.kind === 'brick' || b.kind === 'gym'
  const wall = b.kind === 'brick' ? 0xa45a3e : b.kind === 'gym' ? 0x9b5038 : b.kind === 'natatorium' ? 0xcfc4ad : 0xd9cdb4
  f.box(x, h / 2, z, w, h, d, wall, brick ? 'brick' : 'paint')
  f.box(x, h + .3, z, w + .6, .6, d + .6, brick ? trim : 0x8b9aa0, 'stone')
  const accent = c.stadium?.color ?? 0x3f7fa8
  if (b.kind === 'natatorium') {
    // Pool hall: tall clerestory glass under a pitched standing-seam roof.
    for (const s of [-1, 1]) f.box(x + s * (w / 2 + .03), h - 2, z, .08, 2.2, d - 4, 0x7fb2c2, 'glass', 0)
    f.box(x, h - 2, z - d / 2 - .03, w - 4, 2.2, .08, 0x7fb2c2, 'glass')
    f.shape('roof', x, h + 2.6, z, w + 1.2, 4.6, d + 1.2, 0x557a8e)
    return
  }
  if (b.kind === 'gym') {
    f.box(x, h - 1.4, z, w + .12, 1.1, d + .12, accent)
    for (const s of [-1, 1]) f.box(x, h - 3.4, z + s * (d / 2 + .04), w - 8, 1.3, .08, 0x5f7f8c, 'glass')
    return
  }
  const floors = b.kind === 'brick' ? 2 : 1
  for (let k = 0; k < floors; k++) {
    const y = 2.4 + k * 4.2
    for (const s of [-1, 1]) {
      f.box(x, y, z + s * (d / 2 + .04), w - 6, 1.7, .08, 0x5f7f8c, 'glass')
      f.box(x + s * (w / 2 + .04), y, z, .08, 1.7, d - 6, 0x5f7f8c, 'glass')
    }
  }
  if (b.kind === 'stucco') f.box(x, h - 1.2, z, w + .12, .9, d + .12, accent)
}

function facadeSigns(f: Fabric, c: Campus) {
  const e = c.entrance, north = c.id === 'commons'
  const face = north ? -1 : 1, yaw = north ? Math.PI : 0
  const glass = c.blocks.find(b => b.kind === 'glass')!
  f.plaque(e.x, glass.h + 1.3, glass.z + face * (glass.d / 2 + .35), Math.min(24, glass.w + 6), 1.5, yaw, c.name.toUpperCase())
  f.box(e.x, glass.h + 1.3, glass.z + face * (glass.d / 2 + .18), Math.min(24, glass.w + 6) + .4, 1.8, .3, 0x263e39)
  const gym = c.blocks.find(b => b.kind === 'gym')
  if (gym && c.stadium) {
    const label = c.stadium.home === 'TIGERS' ? 'TIGER GYM' : 'WOLVERINE GYM'
    f.plaque(gym.x, gym.h - 3.4, gym.z + gym.d / 2 + .12, 16, 1.6, 0, label, '#1f2326', '#f2c063', false)
  }
  // Flag pole by the entrance.
  const px = e.x + (north ? -12 : -16), pz = e.z + face * 6
  f.post(px, 5.5, pz, .16, 11, 0xc9cdcf)
  f.box(px + .9, 10, pz, 1.7, 1, .04, 0x2c4f8f)
}

function monument(f: Fabric, c: Campus) {
  const {x, z, yaw, lines} = c.sign
  const nx = Math.sin(yaw), nz = Math.cos(yaw)
  f.box(x, 1.05, z, 6.6, 2.1, .9, 0xb4a68c, 'stone', yaw)
  f.box(x, 2.2, z, 6.9, .2, 1.05, 0x8b7f6a, 'stone', yaw)
  for (const s of [1, -1]) {
    const ox = nx * s * .47, oz = nz * s * .47, ry = s > 0 ? yaw : yaw + Math.PI
    f.plaque(x + ox, 1.45, z + oz, 6, .7, ry, lines[0])
    f.plaque(x + ox, .75, z + oz, 5.2, .5, ry, lines[1], '#2b3436', '#f0d28c', false)
  }
  for (const s of [-1, 1]) f.box(x + nz * s * 3.6, .25, z - nx * s * 3.6 + 0, 1.2, .5, 1.6, 0x6f8f4f)
}

function eventsBoard(f: Fabric, x: number, z: number) {
  f.post(x - 1.3, 1, z - .4, .12, 2, iron); f.post(x + 1.3, 1, z - .4, .12, 2, iron)
  f.box(x, 1.55, z - .4, 2.9, 1.3, .12, 0x8c6a4b)
  f.plaque(x, 1.9, z - .48, 2.7, .42, Math.PI, 'COMMUNITY EVENTS', '#2f4f6f', '#f7e7b0', false)
  for (let i = 0; i < 4; i++) f.box(x - 1 + i * .66, 1.35, z - .47, .5, .5, .02, [0xf2c76a, 0x9fd0e6, 0xe79a8c, 0xc8e08a][i])
}

function stadium(f: Fabric, walkable: WalkableSurface, s: NonNullable<Campus['stadium']>) {
  const {x, z} = s, parts = stadiumParts(s)
  // Six-lane track: straights plus semicircular ends.
  f.box(x, .03, z, 110, .06, 65, 0xa4553d)
  for (const e of [-1, 1]) f.shape('circle', x + e * 55, .03, z, 65, .06, 65, 0xa4553d)
  walkable.add(x, z, 175, 65, .06)
  for (const e of [-1, 1]) f.shape('circle', x + e * 55, .05, z, 49, .04, 49, 0x5f8f45)
  for (let k = 1; k < 6; k++) for (const side of [-1, 1]) f.box(x, .07, z + side * (24.5 + k * 1.33), 110, .01, .07, white)
  // Football field with end zones and yard lines.
  f.box(x, .06, z, 110, .04, 49, 0x5f9a48, 'turf')
  for (const e of [-1, 1]) f.box(x + e * 50.5, .085, z, 9, .01, 48.4, s.color)
  for (let i = -45; i <= 45; i += 5) f.box(x + i, .09, z, i % 10 ? .1 : .18, .01, 48, white)
  for (const side of [-1, 1]) f.box(x, .09, z + side * 24.3, 110, .01, .2, white)
  f.shape('circle', x, .095, z, 9, .01, 9, s.color)
  f.shape('circle', x, .1, z, 6, .01, 6, s.trim)
  // Goal posts.
  for (const e of [-1, 1]) {
    const gx = x + e * 55.4
    f.post(gx, 1.6, z, .22, 3.2, 0xf2d23a)
    f.box(gx, 3.2, z, .18, .18, 5.6, 0xf2d23a)
    for (const sz of [-1, 1]) f.post(gx, 6.1, z + sz * 2.8, .14, 5.8, 0xf2d23a)
  }
  // Bleachers: stepped tiers rising away from the field; home side has a press box.
  for (const [i, b] of parts.bleachers.entries()) {
    const dir = Math.sign(b.z - z), rows = Math.round(b.d / 2)
    for (let r = 0; r < rows; r++) {
      const zz = b.z - dir * b.d / 2 + dir * (r * 2 + 1), hh = .6 + r * .7
      f.box(x, hh / 2, zz, b.w, hh, 2, r % 2 ? 0x8f9699 : 0x7d8487, 'stone')
      f.box(x, hh + .08, zz - dir * .3, b.w - .4, .16, .6, 0xc5ccd0)
    }
    f.box(x, rows * .7 + .5, b.z + dir * (b.d / 2 - .1), b.w, 1, .15, i ? s.trim : s.color)
    if (!i) {
      const back = b.z + dir * (b.d / 2 + 2)
      f.box(x, rows * .7 + 2.4, back, 26, 3.4, 4, 0xa45a3e, 'brick')
      f.box(x, rows * .7 + 2.6, back - dir * 2.04, 22, 1.4, .08, 0x5f7f8c, 'glass')
      f.plaque(x, rows * .7 + 4.6, back - dir * 2.06, 18, 1.1, dir > 0 ? Math.PI : 0, s.name, '#1f2326', '#f2c063', false)
      f.box(x, rows * .7 + 4.6, back - dir * 1.95, 18.4, 1.3, .12, s.trim)
    }
  }
  // Scoreboard at the east end, facing the field.
  const sb = parts.scoreboard
  for (const sz of [-6, 6]) f.post(sb.x, 4.5, sb.z + sz, .5, 9, iron)
  f.box(sb.x, 10.5, sb.z, .7, 5.4, 17, 0x1b1f22)
  f.plaque(sb.x - .38, 12.3, sb.z, 16, 1.4, -Math.PI / 2, s.name, '#1b1f22', '#f2c063', false)
  f.plaque(sb.x - .38, 10.4, sb.z, 16, 1.6, -Math.PI / 2, `HOME 21   GUEST 14`, '#111416', '#ff9c3c', false)
  f.plaque(sb.x - .38, 8.6, sb.z, 16, 1.1, -Math.PI / 2, `GO ${s.home}!`, '#111416', '#f4f2ea', false)
  f.box(sb.x - .3, 13.4, sb.z, .2, .6, 17, s.color)
  // Light towers at the corners.
  for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
    const lx = x + ex * 70, lz = z + ez * 46
    f.post(lx, 9, lz, .5, 18, iron)
    f.box(lx, 18.4, lz, 3.4, 1.6, .5, 0xf6f0d8, 'lamp')
  }
  // A few shade trees at the gates.
  tree(f, x - 91, z + 30, 8, 3.4, 0x67814c, .3); tree(f, x - 91, z - 30, 8.5, 3.6, 0x7d9055, .6)
}
