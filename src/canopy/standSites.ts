// Round three, Package A: forest stands at the three wooded places (museum
// ravine, Coler hollow, Compton Gardens). Data only and free of three.js, so
// sites.ts (the keep-out list) and the module share one deterministic layout.
import {buildingNear, edges, nodes, tireRoadDistance, type MapEdge} from '../world/mapData'
import {waterBodies, waterMargin} from '../systems/waterBodies'
import {ground, junctionCornerClearance, treeGrates, type Rect} from '../world/r3Sites'

/** Late-summer Ozark woodland: oak-hickory canopy, dogwood and redbud below, cedar on bluffs and edges. */
export type StandSpecies = 'oak' | 'hickory' | 'cedar' | 'dogwood' | 'redbud'
export type StandTree = Readonly<{x: number; z: number; height: number; spread: number; species: StandSpecies; seed: number
  /** Trunk diameter of the solid footprint (h * .048, like the city's trees). */
  trunk: number; forest: 'museumRavine' | 'colerHollow' | 'compton' | 'mainStreet'}>

/** Stand trees keep this far (metres) from any carriageway, trail or service road edge. */
export const STAND_ROAD_CLEARANCE = 3
/** The most stand trees any preset draws (Ultra); lower presets take the first ones. */
export const STAND_CAP = 2500

function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const byId = new Map(nodes.map(n => [n.id, n]))
const segment = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - ax - t * dx, z - az - t * dz)
}
const trailSegments = (name: MapEdge['name']) => edges.filter(e => e.name === name).map(e => [byId.get(e.a)!, byId.get(e.b)!] as const)
const bands = ground.C.trailBands.map(band => ({reach: band.halfWidth + band.band, segments: trailSegments(band.trail)}))
/** Outside C's furniture bands beside the Coler loop and the Greenway (straight-segment geometry, as the keep-out test). */
const clearOfBands = (x: number, z: number, radius: number) =>
  bands.every(({reach, segments}) => segments.every(([a, b]) => segment(x, z, a.x, a.z, b.x, b.z) > reach + radius + .5))

const corners: {x: number; z: number}[] = []
for (const node of nodes) {
  let halfX = 0, halfZ = 0
  for (const e of edges) {
    if (e.kind !== 'street' || (e.a !== node.id && e.b !== node.id)) continue
    const a = byId.get(e.a)!, b = byId.get(e.b)!
    if (a.x === b.x) halfX = Math.max(halfX, e.width / 2)
    else if (a.z === b.z) halfZ = Math.max(halfZ, e.width / 2)
  }
  if (!halfX || !halfZ) continue
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corners.push({x: node.x + sx * halfX, z: node.z + sz * halfZ})
}

const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 + pad && x <= r.x1 - pad && z >= r.z0 + pad && z <= r.z1 - pad
const outsideC = (x: number, z: number, radius: number) =>
  Object.values(ground.C.rects).every(r => !(x > r.x0 - radius - 1 && x < r.x1 + radius + 1 && z > r.z0 - radius - 1 && z < r.z1 + radius + 1))

/** Museum grounds the stands leave open: pond and pavilions, the plaza and lawn, the north apron. */
function museumOpen(x: number, z: number) {
  if (((x - 329) / 178) ** 2 + ((z + 751) / 128) ** 2 < 1) return true
  if (x > 180 && x < 495 && z > -655 && z < -595) return true
  if (x > 395 && x < 470 && z > -700 && z < -620) return true
  // Boardwalk landing and the sculpture lawn north of the pond.
  if (x > 185 && x < 235 && z > -668 && z < -598) return true
  return false
}

/** Compton Gardens keeps its ring walk and flower beds open; trees close in around them. */
function comptonOpen(x: number, z: number) {
  const ring = Math.hypot((x - 102) / 32, (z + 316) / 34)
  return ring > .56 && ring < 1.16
}

type Mix = readonly (readonly [StandSpecies, number])[]
const mixes: Record<Exclude<StandTree['forest'], 'mainStreet'>, Mix> = {
  museumRavine: [['oak', .33], ['hickory', .25], ['cedar', .14], ['dogwood', .16], ['redbud', .12]],
  colerHollow: [['oak', .34], ['hickory', .27], ['cedar', .13], ['dogwood', .15], ['redbud', .11]],
  compton: [['oak', .26], ['hickory', .16], ['cedar', .06], ['dogwood', .30], ['redbud', .22]],
}
const forms: Record<StandSpecies, {h0: number; h1: number; crown: number}> = {
  oak: {h0: 13, h1: 21, crown: .36},
  hickory: {h0: 14, h1: 22, crown: .29},
  cedar: {h0: 7.5, h1: 13, crown: .2},
  dogwood: {h0: 4.6, h1: 7.6, crown: .44},
  redbud: {h0: 4.8, h1: 7.2, crown: .46},
}
const pick = (mix: Mix, u: number) => {
  for (const [species, share] of mix) {
    if (u < share) return species
    u -= share
  }
  return mix[mix.length - 1][0]
}

/** Can a stand tree of this trunk radius stand at x,z? */
export function standClear(x: number, z: number, radius: number) {
  if (tireRoadDistance(x, z) - radius < STAND_ROAD_CLEARANCE) return false
  if (corners.some(c => Math.hypot(c.x - x, c.z - z) - radius < junctionCornerClearance + 1)) return false
  if (!clearOfBands(x, z, radius) || !outsideC(x, z, radius)) return false
  if (buildingNear(x, z, 9, 9)) return false
  for (const body of [waterBodies.museumPond, waterBodies.colerCreek, waterBodies.northLake]) if (waterMargin(body, x, z) > -3.5) return false
  return true
}

function plant(): StandTree[] {
  const out: (StandTree & {order: number})[] = []
  // Keeps trunks at least 2.2 m apart (canopy and understory layers interleave).
  const taken = new Map<string, {x: number; z: number}[]>()
  const crowded = (x: number, z: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of taken.get(`${Math.floor(x / 4) + i}:${Math.floor(z / 4) + j}`) ?? []) if (Math.hypot(o.x - x, o.z - z) < 2.2) return true
    }
    return false
  }
  const forests = ground.A.forests
  for (const [name, rect] of Object.entries(forests) as [Exclude<StandTree['forest'], 'mainStreet'>, Rect][]) {
    const r = random(name.length * 7919 + Math.round(rect.x0 * 13 + rect.z0 * 7))
    const spacing = name === 'compton' ? 8.5 : 9.5
    for (let gx = rect.x0 + spacing / 2; gx < rect.x1; gx += spacing) for (let gz = rect.z0 + spacing / 2; gz < rect.z1; gz += spacing) {
      // A canopy tree on a jittered grid and an understory tree beside it.
      for (let layer = 0; layer < 2; layer++) {
        const u = r(), v = r(), w = r(), s = r(), keep = r(), order = r()
        if (keep > (layer === 0 ? .78 : .42)) continue
        const x = gx + (u - .5) * spacing * .86 + (layer ? spacing * .5 : 0)
        const z = gz + (v - .5) * spacing * .86 + (layer ? spacing * .37 : 0)
        if (!inRect(rect, x, z, 1.5)) continue
        if (name === 'museumRavine' && museumOpen(x, z)) continue
        if (name === 'compton' && comptonOpen(x, z)) continue
        const understory = layer === 1
        const species = understory ? (w < .55 ? 'dogwood' : w < .9 ? 'redbud' : 'cedar') : pick(mixes[name], w)
        const form = forms[species]
        const height = +(form.h0 + (form.h1 - form.h0) * s).toFixed(2)
        const trunk = +(height * .048).toFixed(3)
        if (!standClear(x, z, trunk * .75) || crowded(x, z)) continue
        const key = `${Math.floor(x / 4)}:${Math.floor(z / 4)}`
        if (!taken.has(key)) taken.set(key, [])
        taken.get(key)!.push({x, z})
        out.push({x: +x.toFixed(2), z: +z.toFixed(2), height, spread: +(height * form.crown * (.86 + u * .28)).toFixed(2),
          species, seed: +s.toFixed(4), trunk, forest: name, order})
      }
    }
  }
  // Presets take the first N, so spread every preset's share over all three places.
  out.sort((a, b) => a.order - b.order)
  return out.slice(0, STAND_CAP).map(({order: _, ...tree}) => Object.freeze(tree))
}

/**
 * Street trees in the Main Street grates Package C marks (r3Sites.treeGrates): young oaks and
 * hickories, 7.5 to 9.5 m, crowns kept narrow enough to clear the storefront awnings.
 */
function grateTrees(): StandTree[] {
  return treeGrates.map((g, i) => {
    const r = random(9001 + i * 31), u = r(), s = r()
    const species: StandSpecies = u < .6 ? 'oak' : 'hickory'
    const height = +(7.5 + 2 * s).toFixed(2)
    return Object.freeze({x: g.x, z: g.z, height, spread: +(height * (species === 'oak' ? .34 : .3)).toFixed(2), species,
      seed: +s.toFixed(4), trunk: +(height * .048).toFixed(3), forest: 'mainStreet' as const})
  })
}

/** Every stand tree, in preset order (Medium draws the first 600, High 1500, Ultra 2500). */
export const standTrees: readonly StandTree[] = plant()
/** The Main Street grate trees; every preset that draws stands plants all of them. */
export const streetTrees: readonly StandTree[] = grateTrees()
