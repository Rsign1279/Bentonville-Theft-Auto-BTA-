import {Matrix4, Quaternion, Vector3} from 'three'
import type {Fabric} from './props'
import {flowerbed, lamp, tree} from './props'
import type {SolidWorld} from './solidWorld'
import type {WalkableSurface} from './walkableSurface'
import {campusList, campusSolids, lakeBellaVista, lakeSolids, stadiumParts, type Block, type Box, type Campus, type Ground} from './campuses'
import {facadeCell} from './blockFacades'
import {drawSchoolBlock, drawSchoolStadium} from './schoolCampusDetail'
import {drawBellaTrailAndDam, drawThadenFieldDetail, drawThadenRunway} from './airfieldLakeDetail'
import {drawCivicBlock, drawCivicGrounds} from './civicWorldDetail'
import {drawCommunityBlock, drawCommunityCampus, drawCommunityLamp} from './landmarkCommunity'
import {drawTigerBlock, drawTigerGrounds, drawTigerLamp} from './landmarkTiger'
import {drawWestBlock, drawWestGrounds} from './landmarkWest'
import {memorialPoolDeckHeight, waterBodies} from '../systems/waterBodies'

type Obstacle = {x: number; z: number; w: number; d: number}
type Sign = {x: number; z: number; yaw: number; lines: [string, string]}
const iron = 0x3c4746, white = 0xf4f2ea, trim = 0xd8d0bd, asphalt = 0x55585a, walk = 0xc7bea8

/** Builds the civic landmarks into the shared static batches. */
export function buildCampuses(f: Fabric, walkable: WalkableSurface, obstacles: Obstacle[], software: boolean,
  solids?: SolidWorld, detailedObstacle: (shape: Obstacle) => void = shape => { obstacles.push(shape) }) {
  for (const c of campusList) {
    const revised = c.id === 'commons' || c.id === 'tigers' || c.id === 'wolverines'
    if (c.id === 'wolverines') drawWestGrounds(f, walkable, c, software)
    else lot(f, walkable, c, software)
    if (c.id === 'commons') drawCommunityCampus(f, walkable, software)
    if (c.id === 'tigers') drawTigerGrounds(f, c, walkable, software)
    for (const b of c.blocks) block(f, b, c, software)
    for (const g of c.grounds ?? []) ground(f, walkable, g, solids)
    drawCivicGrounds(f, c)
    if (c.id === 'airport') drawThadenFieldDetail(f)
    if (c.entrance && !revised) facadeSigns(f, c)
    monument(f, c.sign)
    if (c.stadium) stadium(f, walkable, c.stadium, software)
    if (c.board) eventsBoard(f, c.board.x, c.board.z)
    const footprints = campusSolids(c)
    // The redesigned walls already register their actual geometry in Fabric.
    // Keep their two-dimensional outlines for legacy navigation and traffic.
    for (const [index, footprint] of footprints.entries()) {
      if (revised && (index < c.blocks.length || index === footprints.length - 1)) detailedObstacle(footprint)
      else obstacles.push(footprint)
    }
  }
  lake(f, walkable)
  obstacles.push(...lakeSolids())
}

function paved(f: Fabric, walkable: WalkableSurface, p: Box, color = asphalt) {
  f.box(p.x, .1, p.z, p.w, .04, p.d, color)
  walkable.add(p.x, p.z, p.w, p.d, .12)
}
function parkingLot(f: Fabric, walkable: WalkableSurface, p: Box, installLamp: typeof lamp = lamp) {
  paved(f, walkable, p)
  // Two rows of 2.7 m stalls with a centre aisle, along the lot's long side.
  const across = p.d > p.w, len = across ? p.d : p.w, dep = across ? p.w : p.d
  for (let u = -len / 2 + 2; u <= len / 2 - 2; u += 2.7) for (const s of [-1, 1]) {
    const v = s * (dep / 2 - 2.8)
    if (across) f.box(p.x + v, .145, p.z + u, 5.2, .016, .12, white)
    else f.box(p.x + u, .145, p.z + v, .12, .016, 5.2, white)
  }
  for (const s of [-1, 1]) {
    if (across) f.box(p.x + s * (p.w / 2 - .3), .13, p.z, .12, .016, p.d - 2, white)
    else f.box(p.x, .13, p.z + s * (p.d / 2 - .3), p.w - 2, .016, .12, white)
  }
  for (const s of [-1, 1]) for (let u = -len / 2 + 6; u < len / 2; u += 22) {
    if (across) installLamp(f, p.x + s * (p.w / 2 + 1.2), p.z + u, 6.5)
    else installLamp(f, p.x + u, p.z + s * (p.d / 2 + 1.2), 6.5)
  }
}

const faceOf = (c: Campus) => c.face ?? (c.id === 'commons' ? 'N' : 'S')
function lot(f: Fabric, walkable: WalkableSurface, c: Campus, software: boolean) {
  paved(f, walkable, c.drive)
  const campusLamp = c.id === 'tigers' ? drawTigerLamp : c.id === 'commons' ? drawCommunityLamp : null
  const installLamp: typeof lamp = campusLamp ? (f, x, z, h = 6.5) => campusLamp(f, x, z, h, software) : lamp
  for (const p of c.parking) {
    if (c.id === 'tigers' && Math.min(p.w, p.d) < 10) paved(f, walkable, p)
    else parkingLot(f, walkable, p, installLamp)
  }
  // Walk from the lot to the doors.
  const e = c.entrance, p = c.parking[0]
  if (!e) return
  if (faceOf(c) === 'E' || faceOf(c) === 'W') {
    const x0 = Math.min(e.x, p.x), x1 = Math.max(e.x, p.x)
    f.box((x0 + x1) / 2, .105, e.z, x1 - x0, .04, 7, walk)
    return
  }
  const z0 = Math.min(e.z, p.z), z1 = Math.max(e.z, p.z)
  f.box(e.x, .105, (z0 + z1) / 2, 7, .04, z1 - z0, walk)
}

function block(f: Fabric, b: Block, c: Campus, software: boolean) {
  if (c.id === 'wolverines') { drawWestBlock(f, b, software); return }
  if (c.id === 'tigers') { drawTigerBlock(f, b, c, software); return }
  if (drawSchoolBlock(f, b, c, software) || drawCivicBlock(f, b, c, software)) return
  if (c.id === 'commons' && drawCommunityBlock(f, b, software)) return
  const {x, z, w, d, h} = b
  if (b.kind === 'glass') {
    const face = faceOf(c), across = face === 'E' || face === 'W'
    const front = face === 'N' || face === 'W' ? -1 : 1
    const width = across ? d : w, depth = across ? w : d
    const bays = Math.max(3, Math.round(width / 4.5)), span = width / bays
    const frontYaw = across ? front * Math.PI / 2 : front < 0 ? Math.PI : 0
    f.box(x, h / 2, z, w, h, d, 0x6f8281, 'glass')
    for (const sign of [-1, 1]) {
      const yaw = across ? sign * Math.PI / 2 : sign < 0 ? Math.PI : 0
      const offset = sign * (depth / 2 + .035)
      const faceX = x + (across ? offset : 0), faceZ = z + (across ? 0 : offset)
      for (let i = 0; i < bays; i++) {
        const u = (i + .5) * span - width / 2
        f.facade(faceX + (across ? 0 : u), h / 2, faceZ + (across ? u : 0), span - .015, h - .07, yaw, facadeCell.office, 0xa5a397)
      }
      f.box(faceX, .27, faceZ, width + .06, .52, .11, 0x8c8981, 'paint', yaw)
      f.box(faceX, h - .48, faceZ, width + .10, .18, .15, 0xada996, 'paint', yaw)
    }
    const awning = front * (depth / 2 + .52)
    const awningX = x + (across ? awning : 0), awningZ = z + (across ? 0 : awning)
    f.box(awningX, 3.27, awningZ, Math.min(width - 2, 8.4), .21, 1.23, 0x737e78, 'paint', frontYaw)
    f.box(awningX, 3.16, awningZ, Math.min(width - 2.14, 8.26), .035, 1.17, 0xa9a896, 'paint', frontYaw)
    f.box(x, h + .20, z, w + .6, .4, d + .6, trim)
    return
  }
  if (b.kind === 'hangar' || b.kind === 'terminal' || b.kind === 'bathhouse') landmarkBlock(f, b)
}

/** Hangars, terminal and the park pool house. */
function landmarkBlock(f: Fabric, b: Block) {
  const {x, z, w, d, h} = b
  if (b.kind === 'hangar') {
    // Metal hangar: pitched roof, big sliding doors on the apron (west) side.
    f.box(x, h / 2, z, w, h, d, 0xb9c0c4)
    f.shape('roof', x, h + 1.4, z, w + .8, 2.8, d + .8, 0x6d7f8c)
    f.box(x - w / 2 - .06, h / 2 - .6, z, .12, h - 1.6, d - 3, 0x5d6a70)
    for (let i = 1; i < 4; i++) f.box(x - w / 2 - .14, h / 2 - .6, z - d / 2 + 1.5 + i * (d - 3) / 4, .06, h - 1.6, .12, 0x8b979c)
    f.box(x - w / 2 - .1, h - .3, z, .1, .6, d - 2, 0x2c4f8f)
    return
  }
  if (b.kind === 'terminal') {
    // Small-field terminal: stucco walls, runway-facing glass, blue trim.
    f.box(x, h / 2, z, w, h, d, 0xe3d7c0)
    f.box(x - w / 2 - .04, h / 2 + .3, z, .08, 2.6, d - 3, 0x5f7f8c, 'glass')
    for (const s of [-1, 1]) f.box(x, h / 2 + .3, z + s * (d / 2 + .04), w - 6, 1.8, .08, 0x5f7f8c, 'glass')
    f.box(x, h + .3, z, w + 1.4, .6, d + 1.4, 0x2c4f8f)
    f.box(x - w / 2 - 2, h - .4, z, 4, .25, d - 2, 0x2c4f8f)
    f.plaque(x - w / 2 - .12, h - 1.3, z, 12, 1, -Math.PI / 2, 'HANGAR CAFE', '#2c4f8f', '#f7e7b0', false)
    return
  }
  f.box(x, h / 2, z, w, h, d, 0xd9cdb4)
  f.box(x, h + .25, z, w + .6, .5, d + .6, 0x3f7fa8)
  for (const s of [-1, 1]) f.box(x + s * (w / 4), 2.2, z + d / 2 + .04, w / 3, 1, .08, 0x5f7f8c, 'glass')
}

function facadeSigns(f: Fabric, c: Campus) {
  const e = c.entrance!, face = faceOf(c), north = face === 'N'
  const glass = c.blocks.find(b => b.kind === 'glass')!
  if (face === 'E' || face === 'W') {
    const dir = face === 'E' ? 1 : -1, yaw = dir * Math.PI / 2, span = Math.min(24, glass.d + 6)
    f.plaque(glass.x + dir * (glass.w / 2 + .35), glass.h + 1.3, e.z, span, 1.5, yaw, c.name.toUpperCase())
    f.box(glass.x + dir * (glass.w / 2 + .18), glass.h + 1.3, e.z, .3, 1.8, span + .4, 0x263e39)
    const px = e.x + dir * 6, pz = e.z - 12
    f.post(px, 5.5, pz, .16, 11, 0xc9cdcf)
    f.box(px, 10, pz + .9, .04, 1, 1.7, 0x2c4f8f)
    return
  }
  const sz = north ? -1 : 1, yaw = north ? Math.PI : 0
  f.plaque(e.x, glass.h + 1.3, glass.z + sz * (glass.d / 2 + .35), Math.min(24, glass.w + 6), 1.5, yaw, c.name.toUpperCase())
  f.box(e.x, glass.h + 1.3, glass.z + sz * (glass.d / 2 + .18), Math.min(24, glass.w + 6) + .4, 1.8, .3, 0x263e39)
  const gym = c.blocks.find(b => b.kind === 'gym')
  if (gym && c.stadium) {
    const label = c.stadium.home === 'TIGERS' ? 'TIGER GYM' : 'WOLVERINE GYM'
    f.plaque(gym.x, gym.h - 3.4, gym.z + gym.d / 2 + .12, 16, 1.6, 0, label, '#1f2326', '#f2c063', false)
  }
  // Flag pole by the entrance.
  const px = e.x + (north ? -12 : -16), pz = e.z + sz * 6
  f.post(px, 5.5, pz, .16, 11, 0xc9cdcf)
  f.box(px + .9, 10, pz, 1.7, 1, .04, 0x2c4f8f)
}

function monument(f: Fabric, sign: Sign) {
  const {x, z, yaw, lines} = sign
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

function pavilion(f: Fabric, x: number, z: number, w: number, d: number, roof = 0x8a4b3a) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.post(x + sx * (w / 2 - .5), 1.6, z + sz * (d / 2 - .5), .35, 3.2, 0x7d5a3c)
  f.box(x, 3.25, z, w + .6, .3, d + .6, 0x7d5a3c)
  f.shape('roof', x, 4.3, z, w + 1.6, 1.8, d + 1.4, roof)
  f.box(x, .1, z, w, .04, d, 0xb8b0a0)
  for (let i = -1; i <= 1; i++) {
    const tx = x + i * w / 3.4, td = Math.min(4, d - 3)
    f.box(tx, .78, z, 1.1, .08, td, 0x9a6b4a)
    for (const s of [-1, 1]) f.box(tx + s * .95, .45, z, .35, .08, td, 0x9a6b4a)
    f.box(tx, .38, z, .2, .76, .2, iron)
  }
}

/** Outdoor grounds: park features, sports fields and the airfield. */
function ground(f: Fabric, walkable: WalkableSurface, g: Ground, solids?: SolidWorld) {
  const {x, z, w, d} = g
  if (g.kind === 'path') {
    // Walking loop: a 3 m path around the park, with distance posts and shade trees.
    for (const s of [-1, 1]) {
      f.box(x, .105, z + s * d / 2, w + 3, .04, 3, walk)
      f.box(x + s * w / 2, .105, z, 3, .04, d - 3, walk)
    }
    for (let i = 0; i < 6; i++) f.post(x - w / 2 + 2.6 + i * (w - 5) / 5, .5, z - d / 2 - 2.2, .22, 1, 0xd9a531)
    for (const [tx, tz] of [[-.44, -.3], [.44, -.3], [-.44, .3], [.44, .3], [-.22, -.36], [.22, .36]]) tree(f, x + tx * w, z + tz * d, 7, 3, 0x6f8f4f, Math.abs(tx * tz * 7) % 1)
  } else if (g.kind === 'playground') {
    f.box(x, .1, z, w, .04, d, 0xb5643f)
    const deck = 0x3f7fa8, rail = 0xf2c14b
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.post(x + sx * 4, 1.6, z + sz * 2.4, .3, 3.2, rail)
    f.box(x, 1.6, z, 8.6, .2, 5.4, deck)
    f.shape('roof', x, 3.9, z, 9, 1.5, 5.8, 0xd8452f)
    f.shape('box', x + 6.6, .9, z, 5.6, .12, 1.3, 0x6fae4f, 'paint', 0, -.3)
    f.box(x - 7, 2.4, z - 7, .25, .25, 8, iron)
    for (const s of [-1, 1]) f.box(x - 7, 1.2, z - 7 + s * 3.8, .25, 2.4, .25, iron)
    for (const s of [-1, 1]) f.box(x - 7, .7, z - 7 + s * 1.4, .6, .08, .3, 0x2b3436)
  } else if (g.kind === 'splash') {
    f.box(x, .1, z, w, .04, d, 0xcfd6d8)
    f.shape('circle', x, .13, z, w - 6, .02, d - 6, 0x7fc6e6)
    const colors = [0xf2c14b, 0xe36f1e, 0x6fae4f, 0xd8452f, 0x3fa8b8]
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2, sx = x + Math.cos(a) * 6, sz = z + Math.sin(a) * 6
      f.post(sx, 1.2, sz, .4, 2.4, colors[i])
      f.shape('cone', sx, 2.8, sz, 1.6, .8, 1.6, colors[(i + 2) % 5])
    }
    f.post(x, 1.8, z, .5, 3.6, 0x3fa8b8)
    f.shape('cone', x, 4.1, z, 3.2, 1.2, 3.2, 0xf2c14b)
  } else if (g.kind === 'pavilion') {
    pavilion(f, x, z, w, d)
  } else if (g.kind === 'field') {
    // Ball field: grass, a dirt diamond from home plate (south), backstop and fence.
    f.box(x, .06, z, w, .04, d, 0x5f9a48, 'turf')
    const hx = x, hz = z + d / 2 - 8, r = 13.4
    f.box(hx, .085, hz - r, 19, .01, 19, 0xb98a5a, 'paint', Math.PI / 4)
    f.box(hx, .09, hz - r, 12.5, .01, 12.5, 0x5f9a48, 'paint', Math.PI / 4)
    for (const [bx, bz] of [[0, 0], [r, -r], [0, -2 * r], [-r, -r]]) f.box(hx + bx, .1, hz + bz, .5, .06, .5, white)
    f.shape('circle', hx, .095, hz - r, 3, .02, 3, 0xb98a5a)
    for (let i = -2; i <= 2; i++) f.post(hx + i * 2.5, 2, hz + 4, .1, 4, iron)
    f.box(hx, 4, hz + 4, 10, .08, .08, iron)
    for (const s of [-1, 1]) f.box(x + s * w / 2, .6, z, .08, 1.2, d, 0x2f6f4f)
    f.box(x, .6, z - d / 2, w, 1.2, .08, 0x2f6f4f)
    f.box(hx + 12, .5, hz + 2, 8, .8, 1.2, 0x8f9699, 'stone')
  } else if (g.kind === 'courts') {
    f.box(x, .1, z, w, .04, d, 0x4f7d5a)
    for (let i = 0; i < 4; i++) {
      const cx = x - w / 2 + 8 + i * (w - 16) / 3
      f.box(cx, .13, z, 11, .02, 24, 0x3f6f9f)
      for (const s of [-1, 1]) {
        f.box(cx + s * 5.5, .145, z, .1, .01, 24, white)
        f.box(cx, .145, z + s * 12, 11, .01, .1, white)
        f.box(cx, .145, z + s * 6.4, 8.2, .01, .08, white)
      }
      f.box(cx, .145, z, .08, .01, 12.8, white)
      f.box(cx, .5, z, 12, .9, .05, 0x2b3436)
      for (const s of [-1, 1]) f.post(cx + s * 6, .55, z, .1, 1.1, iron)
    }
    for (const s of [-1, 1]) for (let i = 0; i <= 8; i++) f.post(x - w / 2 + i * w / 8, 1.6, z + s * d / 2, .1, 3.2, iron)
    for (const s of [-1, 1]) f.box(x, 3.2, z + s * d / 2, w, .08, .08, iron)
    f.plaque(x, 2.5, z + d / 2 + .1, 12, .8, 0, 'TENNIS  ·  PICKLEBALL', '#2f4f6f', '#f7e7b0', false)
  } else if (g.kind === 'pool') {
    const deck = (cx: number, cz: number, width: number, depth: number) => {
      const thickness = .048, centerY = memorialPoolDeckHeight - thickness / 2
      f.box(cx, centerY, cz, width, thickness, depth, 0xd8d4c8, 'paving')
      walkable.add(cx, cz, width, depth, memorialPoolDeckHeight)
      solids?.boxAt(cx, centerY, cz, width, thickness, depth, 0, true)
    }
    // Deck and coping sit outside the shared basin and leave the water and bed visible.
    for (const s of [-1, 1]) {
      deck(x + s * (w / 2 + 2), z, 4, d)
      deck(x, z + s * (d / 2 + 2), w + 8, 4)
      f.box(x + s * (w / 2 + .14), memorialPoolDeckHeight + .008, z, .28, .018, d, 0xf0e8d7, 'stone')
      f.box(x, memorialPoolDeckHeight + .008, z + s * (d / 2 + .14), w + .56, .018, .28, 0xf0e8d7, 'stone')
    }
    const axis = new Vector3(), position = new Vector3(), scale = new Vector3(), up = new Vector3(0,1,0)
    const transform = new Matrix4(), rotation = new Quaternion()
    const ladderBar = (ax: number, ay: number, az: number, bx: number, by: number, bz: number,
      width: number, depth: number, color: number) => {
      f.bar(ax, ay, az, bx, by, bz, width, color, 'paint', 'box', depth)
      if (!solids) return
      axis.set(bx - ax, by - ay, bz - az)
      const length = axis.length()
      position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
      rotation.setFromUnitVectors(up, axis.divideScalar(length))
      solids.box(transform.compose(position, rotation, scale.set(width, length, depth)))
    }
    for (const {rungs} of waterBodies.memorialPool.ladders ?? []) {
      const rail = 0xbcc9ca, step = 0x819293, riserX = rungs.x - .15
      for (const s of [-1, 1]) {
        const railZ = rungs.z + s * .34
        ladderBar(riserX, -.86, railZ, riserX, .69, railZ, .052, .052, rail)
        ladderBar(riserX, .69, railZ, rungs.x + .12, .89, railZ, .052, .052, rail)
        ladderBar(rungs.x + .12, .89, railZ, rungs.x + .37, .81, railZ, .052, .052, rail)
        ladderBar(rungs.x + .37, .81, railZ, rungs.x + .42, memorialPoolDeckHeight, railZ, .052, .052, rail)
      }
      for (const height of [-.78, -.56, -.34, -.14])
        ladderBar(riserX, height, rungs.z - .37, riserX, height, rungs.z + .37, .11, .042, step)
    }
    for (const s of [-1, 1]) f.box(x + s * (w / 2 + 4), .6, z, .08, 1.2, d + 8, 0x9aa3a5)
    f.box(x, .6, z + d / 2 + 4, w + 8, 1.2, .08, 0x9aa3a5)
    f.post(x + w / 2 + 1.5, 1.2, z + 2, .2, 2.4, white)
    f.box(x + w / 2 + 1.5, 2.5, z + 2, 1, .2, 1, 0xd8452f)
  } else if (g.kind === 'cage') {
    f.box(x, .1, z, w, .04, d, 0x6f8f4f)
    for (const sx of [-1, 1]) for (let i = 0; i <= 4; i++) f.post(x + sx * w / 2, 1.8, z - d / 2 + i * d / 4, .12, 3.6, iron)
    for (const sx of [-1, 1]) f.box(x + sx * w / 2, 3.6, z, .1, .1, d, iron)
    for (let i = 0; i <= 4; i++) f.box(x, 3.6, z - d / 2 + i * d / 4, w, .1, .1, iron)
    f.box(x, .55, z - d / 2 + 2, 1.2, 1.1, 1, 0xd8452f)
    f.box(x, .13, z + d / 2 - 2, .6, .02, .6, white)
    f.plaque(x, 3, z + d / 2 + .1, 5, .6, 0, 'BATTING CAGE', '#2f4f6f', '#f7e7b0', false)
  } else if (g.kind === 'runway') {
    drawThadenRunway(f, walkable, g)
  } else if (g.kind === 'taxiway') {
    f.box(x, .1, z, w, .04, d, 0x4a4d50)
    walkable.add(x, z, w, d, .12)
    f.box(x, .125, z, .2, .01, d, 0xf2c14b)
    for (const e of [-1, 1]) f.box(x - 9, .1, z + e * (d / 2 - 4), 18, .04, 8, 0x4a4d50)
  } else if (g.kind === 'apron') {
    paved(f, walkable, g, 0x6d7073)
    for (let k = -d / 2 + 15; k < d / 2; k += 35) f.box(x - 13, .125, z + k, 8, .01, .2, 0xf2c14b)
  } else if (g.kind === 'plane') {
    // Parked single-engine plane: a static prop, never a vehicle.
    const body = 0xf4f2ea, stripe = [0xd8452f, 0x2c4f8f, 0x6fae4f][Math.abs(Math.round(z)) % 3]
    f.box(x, 1.3, z, 1.4, 1.4, 7, body)
    f.box(x, 1.5, z - 1.4, 1.2, .5, 1.6, 0x5f7f8c, 'glass')
    f.box(x, 1.95, z - .6, 11, .14, 1.6, body)
    f.box(x, 1.25, z, 1.46, .2, 7.04, stripe)
    f.box(x, 2.2, z + 3.2, .12, 1.6, 1.2, stripe)
    f.box(x, 1.5, z + 3.3, 3.6, .1, .9, body)
    f.box(x, 1.3, z - 3.6, .1, 1.8, .14, 0x2b3436)
    for (const s of [-1, 1]) f.post(x + s * 1.4, .35, z - .4, .5, .4, 0x2b3436)
    f.post(x, .35, z - 2.8, .4, .4, 0x2b3436)
  } else if (g.kind === 'tower') {
    f.post(x, 6, z, w * .6, 12, 0xe3d7c0)
    f.box(x, 12.8, z, w + 1.2, 2, d + 1.2, 0x5f7f8c, 'glass')
    f.box(x, 14, z, w + 1.8, .4, d + 1.8, 0x2c4f8f)
    f.post(x, 15.2, z, .1, 2, iron)
  } else if (g.kind === 'garden') {
    flowerbed(f, x, z, w, d)
  }
}

/** Lake Bella Vista extras on the existing North Lake: trailhead, trail, pavilion, dam. */
function lake(f: Fabric, walkable: WalkableSurface) {
  const l = lakeBellaVista
  paved(f, walkable, l.drive)
  parkingLot(f, walkable, l.parking)
  monument(f, l.sign)
  // Trailhead kiosk with a map board.
  const k = {x: l.parking.x + 12, z: l.parking.z + l.parking.d / 2 + 3}
  for (const s of [-1, 1]) f.post(k.x + s * 1.4, 1.3, k.z, .2, 2.6, 0x7d5a3c)
  f.shape('roof', k.x, 2.9, k.z, 3.8, .8, 1.4, 0x5b4636)
  f.box(k.x, 1.5, k.z, 2.6, 1.3, .1, 0x8c6a4b)
  f.plaque(k.x, 1.85, k.z + .07, 2.4, .4, 0, 'LAKESIDE LOOP', '#2f4f6f', '#f7e7b0', false)
  f.box(k.x, 1.3, k.z + .07, 2.2, .6, .02, 0x8fb5a0)
  drawBellaTrailAndDam(f)
  const p = l.pavilion
  pavilion(f, p.x, p.z, p.w, p.d, 0x4f6d5a)
  f.plaque(p.x, 3.25, p.z + p.d / 2 + .35, p.w - 1, .32, 0, 'LAKE BELLA VISTA PAVILION', '#3b2f25', '#f7e7b0', false)
  // Lake sign by the launch dock.
  f.post(-433.5, 1, -1302, .14, 2, iron); f.post(-428.5, 1, -1302, .14, 2, iron)
  f.plaque(-431, 1.7, -1301.9, 5, .8, 0, 'LAKE BELLA VISTA')
}

function eventsBoard(f: Fabric, x: number, z: number) {
  f.post(x - 1.3, 1, z - .4, .12, 2, iron); f.post(x + 1.3, 1, z - .4, .12, 2, iron)
  f.box(x, 1.55, z - .4, 2.9, 1.3, .12, 0x8c6a4b)
  f.plaque(x, 1.9, z - .48, 2.7, .42, Math.PI, 'COMMUNITY EVENTS', '#2f4f6f', '#f7e7b0', false)
  for (let i = 0; i < 4; i++) f.box(x - 1 + i * .66, 1.35, z - .47, .5, .5, .02, [0xf2c76a, 0x9fd0e6, 0xe79a8c, 0xc8e08a][i])
}

function stadium(f: Fabric, walkable: WalkableSurface, s: NonNullable<Campus['stadium']>, software: boolean) {
  const {x, z} = s, parts = stadiumParts(s)
  // Six-lane track: straights plus semicircular ends.
  f.box(x, .03, z, 110, .06, 65, 0xa4553d)
  for (const e of [-1, 1]) f.shape('circle', x + e * 55, .03, z, 65, .06, 65, 0xa4553d)
  walkable.add(x, z, 175, 65, .06)
  for (const e of [-1, 1]) f.shape('circle', x + e * 55, .05, z, 49, .04, 49, 0x5f8f45)
  for (let k = 1; k < 6; k++) for (const side of [-1, 1]) f.box(x, .07, z + side * (24.5 + k * 1.33), 110, .01, .07, white)
  // Separate field and markings enough to stay readable from above the campus.
  const turfHeight = .20
  f.box(x, turfHeight - .02, z, 110, .04, 49, 0x5f9a48, 'turf')
  walkable.add(x, z, 110, 49, turfHeight)
  for (const e of [-1, 1]) f.box(x + e * 50.5, .275, z, 9, .01, 48.4, s.color)
  for (let i = -45; i <= 45; i += 5) f.box(x + i, .275, z, i % 10 ? .1 : .18, .01, 48, white)
  for (const side of [-1, 1]) f.box(x, .275, z + side * 24.3, 110, .01, .2, white)
  f.shape('circle', x, .275, z, 9, .01, 9, s.color)
  f.shape('circle', x, .35, z, 6, .01, 6, s.trim)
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
  drawSchoolStadium(f, s, software)
}
