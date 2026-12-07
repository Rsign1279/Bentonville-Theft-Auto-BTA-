import type {Fabric} from './props'
import {WORLD_EDGE, WORLD_WEST} from './campuses'

type Biome = 'upland' | 'shore' | 'town' | 'meadow'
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
  upland: {leaves: [0x587449, 0x65773e, 0x4a6847, 0x73854c], undergrowth: [0x435b3a, 0x617344, 0x7e8652], accent: 0x9b9665, bark: 0x685342, spread: .94, height: 1.05, evergreen: .64},
  shore: {leaves: [0x648658, 0x7b965e, 0x718d63, 0x526e57], undergrowth: [0x607f59, 0x799276, 0x8a9560], accent: 0xa6a46a, bark: 0x7a6a58, spread: 1.07, height: 1.04, evergreen: .91},
  town: {leaves: [0x6b814b, 0x81965a, 0x5d7a53, 0x9d9654], undergrowth: [0x617548, 0x768853, 0x88915e], accent: 0xc3ad70, bark: 0x785946, spread: .90, height: .95, evergreen: .86},
  meadow: {leaves: [0x73804a, 0x7b8d54, 0x627e52, 0x8c9b61], undergrowth: [0x6d804a, 0x839752, 0x9c9f63], accent: 0xc6b280, bark: 0x765b47, spread: 1.10, height: .93, evergreen: .93},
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

/** Redraws an existing map tree at its original collision footprint. */
export function drawRegionalTree(f: Fabric, x: number, z: number, height: number, radius: number, originalTint: number, seed: number, software: boolean) {
  const profile = profiles[biomeAt(x, z)]
  const tint = mix(originalTint, profile.leaves[Math.floor(seed * profile.leaves.length)], .73)
  const spread = radius * profile.spread
  const yaw = seed * TAU
  const lobes = height * profile.height
  const left = Math.cos(yaw) * spread
  const far = Math.sin(yaw) * spread

  f.tier = 'mid'
  f.shape('taper', x, height * .26, z, height * .054, height * .52, height * .057, profile.bark)
  f.tier = 'items'
  // Match the existing software shape residency and reserve species changes for hardware.
  if (seed > (software ? .87 : profile.evergreen)) {
    f.shape('cone', x, height * .56, z, spread * 1.62, height * .84, spread * 1.62, tint, 'paint', yaw)
    f.tier = 'mid'
    f.shape('cone', x, height * .77, z, spread * .95, height * .51, spread, mix(tint, 0xa2aa72, .18), 'paint', yaw + .3)
  } else {
    f.shape('crown', x, height * .68, z, spread * 1.73, lobes * .63, spread * 1.68, tint, 'paint', yaw, (seed - .4) * .26)
    f.tier = 'detail'
    f.shape('crown', x + left * .39, height * .69, z + far * .39, spread * 1.18, lobes * .47, spread * 1.19, mix(tint, 0xbbbc7a, .22), 'paint', yaw + .7, -.20)
    if (seed < .54) {
      f.shape('crown', x - left * .32, height * .81, z - far * .32, spread * 1.13, lobes * .44, spread * 1.20, mix(tint, 0x9ba764, .15), 'paint', yaw, .15)
    }
    if (!software && seed < .28) {
      f.shape('taper', x + left * .14, height * .51, z + far * .14, height * .032, height * .32, height * .033, profile.bark, 'paint', -yaw, .61)
    }
  }
  f.tier = 'items'
}

type CanPlace = (x: number, z: number, radius: number) => boolean

function cellRandom(x: number, z: number) {
  let state = (Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca77) ^ 0x4ae763b7) >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Adds low-growing, visual-only vegetation in the existing close-distance crown pool. */
export function drawRegionalUnderstory(f: Fabric, canPlace: CanPlace, software: boolean) {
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

      const rise = size * (biome === 'shore' ? .36 : biome === 'town' ? .24 : .30)
      f.shape('crown', x, rise * .39, z, size * 1.55, rise, size * 1.3, first, 'paint', yaw, .12)
      f.shape('crown', x + Math.cos(yaw) * size * .39, rise * .35, z + Math.sin(yaw) * size * .39, size * .86, rise * .80, size, profile.undergrowth[1], 'paint', yaw + .4, -.14)
      if (!software) {
        f.shape('crown', x - Math.cos(yaw) * size * .33, rise * .46, z - Math.sin(yaw) * size * .33, size * .57, rise * .70, size * .64, profile.accent, 'paint', yaw + .8, .19)
      }
    }
  }
  f.tier = 'items'
}
