import type {Fabric} from './props'
import type {Scene} from 'three'
import {WORLD_EDGE, WORLD_WEST} from './campuses'
import {edges, nodes, roadDistance, trailCenterline} from './mapData'
import {addGrassPatch, type GrassGround} from './regionalGrass'
import {registerRegionalShrub, registerRegionalTree} from './regionalTreeModels'

type Biome = 'upland' | 'shore' | 'town' | 'meadow'
type NativeTree = 'oak' | 'maple' | 'shortleaf pine' | 'flowering dogwood'
type FloraProfile = {
  leaves: readonly number[]
  undergrowth: readonly number[]
  accent: number
  bark: number
  spread: number
  height: number
  evergreen: number
}

const profiles: Record<Biome, FloraProfile> = {
  upland: {leaves: [0x527143, 0x5a7c48, 0x3f6348, 0x708354], undergrowth: [0x435b3a, 0x617344, 0x7e8652], accent: 0x9b9665, bark: 0x685342, spread: .94, height: 1.05, evergreen: .68},
  shore: {leaves: [0x61845a, 0x7b975f, 0x486e53, 0x859c64], undergrowth: [0x607f59, 0x799276, 0x8a9560], accent: 0xa6a46a, bark: 0x7a6a58, spread: 1.07, height: 1.04, evergreen: .91},
  town: {leaves: [0x627f4c, 0x7d9957, 0x436940, 0x869660], undergrowth: [0x617548, 0x768853, 0x88915e], accent: 0xc3ad70, bark: 0x785946, spread: .90, height: .95, evergreen: .86},
  meadow: {leaves: [0x72804f, 0x809357, 0x496748, 0x899e68], undergrowth: [0x6d804a, 0x839752, 0x9c9f63], accent: 0xc6b280, bark: 0x765b47, spread: 1.10, height: .93, evergreen: .93},
}

const TAU = 2 * Math.PI
const inOval = (x: number, z: number, cx: number, cz: number, width: number, depth: number) =>
  ((x - cx) / width) ** 2 + ((z - cz) / depth) ** 2 < 1

function biomeAt(x: number, z: number): Biome {
  if (inOval(x, z, -416, -1490, 400, 355) || inOval(x, z, 330, -750, 360, 260)) return 'shore'
  if (inOval(x, z, -1050, 1110, 545, 490) || z < -980 || Math.abs(x) > 1750) return 'upland'
  if (Math.abs(x) < 805 && Math.abs(z) < 790) return 'town'
  return 'meadow'
}

function mix(a: number, b: number, weight: number) {
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - weight) + ((b >> shift) & 255) * weight)
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

const treeForms: Record<NativeTree, {color: number; top: number; width: number; height: number; layer: number; lighter: number}> = {
  oak: {color: 0, top: .68, width: 1.79, height: .59, layer: .38, lighter: 0xa7b56d},
  maple: {color: 1, top: .70, width: 1.50, height: .72, layer: .29, lighter: 0xb6b875},
  'shortleaf pine': {color: 2, top: .61, width: 1.39, height: .70, layer: .24, lighter: 0x9aa876},
  'flowering dogwood': {color: 3, top: .63, width: 1.69, height: .43, layer: .50, lighter: 0xd4d6a7},
}

function speciesAt(seed: number, height: number, biome: Biome, software: boolean): NativeTree {
  const pineThreshold = software ? .87 : profiles[biome].evergreen
  if (seed > pineThreshold) return 'shortleaf pine'
  if (height < 9 && seed > .45 && seed < .63) return 'flowering dogwood'
  if (seed > .34 && seed < .71) return 'maple'
  return 'oak'
}

/** Redraws an existing map tree at its original collision footprint. */
export function drawRegionalTree(f: Fabric, x: number, z: number, height: number, radius: number, originalTint: number, seed: number, software: boolean) {
  const biome = biomeAt(x, z), profile = profiles[biome]
  const species = speciesAt(seed, height, biome, software), form = treeForms[species]
  const tint = mix(originalTint, profile.leaves[form.color], .78)
  const spread = radius * profile.spread
  const yaw = seed * TAU
  const lobes = height * profile.height
  const left = Math.cos(yaw) * spread
  const far = Math.sin(yaw) * spread

  const draw = () => {
    f.tier = 'mid'
    f.shape('taper', x, height * .26, z, height * .054, height * .52, height * .057, profile.bark)
    f.tier = 'items'
    if (species === 'shortleaf pine') {
      // The longer exposed trunk and staggered upper needles read from the road.
      f.shape('cone', x, height * form.top, z, spread * form.width, height * form.height, spread * form.width, tint, 'paint', yaw)
      f.tier = 'mid'
      f.shape('cone', x + left * .06, height * .81, z + far * .06, spread * .85, height * .43, spread * .78, mix(tint, form.lighter, .13), 'paint', yaw + .45)
    } else {
      f.shape('crown', x, height * form.top, z, spread * form.width, lobes * form.height, spread * form.width * .93, tint, 'paint', yaw, (seed - .4) * .26)
      f.tier = 'detail'
      f.shape('crown', x + left * form.layer, height * (form.top + .025), z + far * form.layer, spread * 1.18, lobes * form.height * .69, spread * 1.15, mix(tint, form.lighter, .23), 'paint', yaw + .7, -.20)
      if (seed < .54) {
        const layerTop = species === 'flowering dogwood' ? .63 : .82
        f.shape('crown', x - left * form.layer, height * layerTop, z - far * form.layer, spread * 1.13, lobes * form.height * .61, spread * 1.20, mix(tint, form.lighter, .18), 'paint', yaw, .15)
      }
      if (!software && seed < .28) {
        f.shape('taper', x + left * .14, height * .51, z + far * .14, height * .032, height * .32, height * .033, profile.bark, 'paint', -yaw, .61)
      }
    }
    if (!software && species !== 'shortleaf pine') f.withPremiumDetail(() => {
      f.tier = 'mid'
      // Match the collided trunk. The broad boughs grow out at different angles so they
      // hold their layered silhouette in an avenue and through the forest LOD change.
      const boughs = seed < .48 ? 4 : 3
      for (let branch = 0; branch < boughs; branch++) {
        const angle = yaw + branch * 2.39996
        const run = spread * (.42 + .095 * (branch % 3))
        const xx = x + Math.cos(angle) * run, zz = z + Math.sin(angle) * run
        const h = height * (form.top + (branch % 2) * .056 + (branch === 2 ? -.084 : 0))
        const nextTint = mix(tint, branch % 2 ? form.lighter : profile.undergrowth[0], .13 + branch * .035)
        f.tier = branch < 2 ? 'mid' : 'detail'
        f.shape(branch < 2 ? 'crown' : 'ball', xx, h, zz, spread * 1.19, lobes * form.height * .63,
          spread * 1.10, nextTint, 'paint', angle, (branch - 2) * .12)
        if (branch === 0 || branch === 2) {
          f.tier = 'detail'
          f.bar(x, height * .44, z, xx, h - lobes * form.height * .20, zz,
            height * .018, profile.bark, 'paint', 'post')
        }
      }
    })
    f.tier = 'items'
  }
  if (!software && f.scene) {
    const tag = registerRegionalTree(f.scene, {x, z, height, spread, species, tint, bark: profile.bark, seed})
    f.withTreeModel(tag, draw)
  } else draw()
}

type CanPlace = (x: number, z: number, radius: number) => boolean

/**
 * Tags a plain city tree (square, plaza, museum hills) on hardware so the
 * round-three canopy can redraw it with leaf cards. Software draws it untagged,
 * exactly as before; the drawn shapes and their collision never change.
 */
export function tagPlainTree(f: Fabric, x: number, z: number, y: number, height: number, radius: number, tint: number, seed: number, draw: () => void) {
  if (!f.hardwareDetail || !f.scene) {
    draw()
    return
  }
  const species: NativeTree = seed > .87 ? 'shortleaf pine' : height < 9 && seed > .45 && seed < .63 ? 'flowering dogwood' : seed > .34 && seed < .71 ? 'maple' : 'oak'
  const tag = registerRegionalTree(f.scene, {x, z, y, height, spread: radius, species, tint, bark: 0x725540, seed})
  f.withTreeModel(tag, draw)
}

/** Tags a blob-crown shrub on hardware; see tagPlainTree. */
export function tagShrub(f: Fabric, x: number, y: number, z: number, size: number, rise: number, tint: number, yaw: number, draw: () => void) {
  if (!f.hardwareDetail || !f.scene) {
    draw()
    return
  }
  f.withTreeModel(registerRegionalShrub(f.scene, {x, y, z, size, rise, tint, yaw}), draw)
}

function cellRandom(x: number, z: number) {
  let state = (Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca77) ^ 0x4ae763b7) >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Adds low-growing, visual-only vegetation in the existing close-distance crown pool. */
export function drawRegionalUnderstory(f: Fabric, canPlace: CanPlace, software: boolean, grassScene?: Scene,
  groundAt?: GrassGround) {
  const step = 72
  const firstRow = Math.floor(-WORLD_EDGE / step), firstColumn = Math.floor(WORLD_WEST / step)
  const lastCell = Math.floor(WORLD_EDGE / step)
  const attempts = software ? 1 : 2
  f.tier = 'detail'
  for (let row = firstRow; row <= lastCell; row++) for (let col = firstColumn; col <= lastCell; col++) {
    const r = cellRandom(col, row)
    for (let attempt = 0; attempt < attempts; attempt++) {
      const x = (col + .16 + r() * .68) * step, z = (row + .16 + r() * .68) * step
      if (Math.abs(x) < 104 && Math.abs(z) < 104) continue
      const biome = biomeAt(x, z), profile = profiles[biome]
      const size = 1.0 + r() * 1.5
      const yaw = r() * TAU
      const first = profile.undergrowth[Math.floor(r() * profile.undergrowth.length)]
      const clearance = size * 1.25
      if (x - clearance < WORLD_WEST || x + clearance > WORLD_EDGE || Math.abs(z) + clearance > WORLD_EDGE || !canPlace(x, z, clearance)) continue

      const roadside = biome === 'town' && roadDistance(x, z) < 18
      const rise = size * (biome === 'shore' ? .36 : biome === 'town' ? .34 : .30)
      const spread = roadside ? 1.70 : 1.45
      tagShrub(f, x, 0, z, size * spread * .5, rise, first, yaw, () => {
        f.shape('crown', x, rise * .39, z, size * spread, rise, size * 1.24, first, 'paint', yaw, .12)
        f.shape('crown', x + Math.cos(yaw) * size * .45, rise * .35, z + Math.sin(yaw) * size * .45, size * .86, rise * .80, size, profile.undergrowth[1], 'paint', yaw + .4, -.14)
        if (!software) f.shape('crown', x - Math.cos(yaw) * size * .40, rise * .46, z - Math.sin(yaw) * size * .40, size * .65, rise * .70, size * .70, mix(first, profile.accent, .47), 'paint', yaw + .8, .19)
      })
      if (!software) {
        const height = .70 + r() * .46
        if (grassScene) addGrassPatch(grassScene, x, z, yaw, size, height, first, groundAt)
      }
    }
  }
  f.tier = 'items'
  if (!software && grassScene) plantVerges(grassScene, canPlace, groundAt)
}

/** Place loose grass drifts along embankments, verges and trail shoulders. */
function plantVerges(scene: Scene, canPlace: CanPlace, groundAt: GrassGround | undefined) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  for (const [edgeIndex, edge] of edges.entries()) {
    const start = byId.get(edge.a), end = byId.get(edge.b)
    if (!start || !end) continue
    const line = trailCenterline(edge) ?? [start, end]
    const r = cellRandom(edgeIndex, 313)
    for (let section = 1; section < line.length; section++) {
      const a = line[section - 1], b = line[section], dx = b.x - a.x, dz = b.z - a.z
      const length = Math.hypot(dx, dz)
      const spacing = edge.kind === 'highway' ? 13 : edge.kind === 'trail' ? 7 : 11
      const yaw = Math.atan2(dx, dz)
      for (let along = 7 + 6 * r(); along < length - 7; along += spacing + 5 * r()) {
        for (const side of [-1, 1]) {
          const setBack = edge.width / 2 + 6.1 + r() * 5
          const x = a.x + (dx * along + dz * side * setBack) / length
          const z = a.z + (dz * along - dx * side * setBack) / length
          const spread = 1.45 + r() * 1.35
          if (!canPlace(x, z, spread * .87)) continue
          const profile = profiles[biomeAt(x, z)]
          const color = profile.undergrowth[Math.floor(r() * profile.undergrowth.length)]
          addGrassPatch(scene, x, z, yaw + r() * .9, spread, .54 + r() * .74, color, groundAt)
        }
      }
    }
  }
}
