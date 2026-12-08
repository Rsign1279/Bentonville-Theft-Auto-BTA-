import {waterBodies, waterMargin} from '../systems/waterBodies'
import {WORLD_EDGE, WORLD_WEST} from './campuses'
import {doors, edges, landmarks, nodes, rand, trailCenterline, type MapEdge, type Point} from './mapData'
import {registeredCenterline} from './osmGraft'

export type VergeTreeSite = Point & {
  height: number
  radius: number
  seed: number
  kind: MapEdge['kind']
}
type Segment = {a: Point; dx: number; dz: number; length: number; clearance: number}
type PlantingGroup = {candidates: VergeTreeSite[][]; axis: 'x' | 'z'}
type PlantingBand = {groups: PlantingGroup[]; budget: number}
type RegionQueue = {candidates: VergeTreeSite[][]; next: number}

const roadCellSize = 64
const treeCellSize = 12
const minSpacing = 8
const boundaries = [...landmarks, ...Object.values(doors)]
const surfaceWater = [waterBodies.northLake, waterBodies.museumPond, waterBodies.colerCreek, waterBodies.memorialPool]
const cell = (x: number, z: number) => `${x}:${z}`

function siteAlong(segments: readonly Segment[], distance: number, offset: number, shape: Omit<VergeTreeSite, 'x' | 'z'>): VergeTreeSite | undefined {
  for (const {a, dx, dz, length} of segments) {
    if (distance <= length) return {x: a.x + (dx * distance + dz * offset) / length,
      z: a.z + (dz * distance - dx * offset) / length, ...shape}
    distance -= length
  }
}

/** Plant irregular clusters where the connected street, embankment or trail leaves usable ground. */
export function placeRegionalVergeTrees(canPlace: (site: VergeTreeSite) => boolean, plant: (site: VergeTreeSite) => void) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const roads = new Map<string, Segment[]>()
  const bands: PlantingBand[] = [
    {groups: [], budget: 308}, {groups: [], budget: 96},
    {groups: [], budget: 68}, {groups: [], budget: 48},
  ]
  for (const [index, edge] of edges.entries()) {
    const start = byId.get(edge.a)!, end = byId.get(edge.b)!
    const points = (edge.kind === 'street' ? registeredCenterline(edge.a, edge.b) : trailCenterline(edge)) ?? [start, end]
    const segments: Segment[] = []
    let distance = 0
    const downtown = Math.abs((start.x + end.x) * .5) < 249 && Math.abs((start.z + end.z) * .5) < 246
    const clearance = edge.width / 2 + (edge.kind === 'street' ? downtown ? 4.25 : 1.7 : 1.4)
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z
      const length = Math.hypot(dx, dz)
      if (length < .05) continue
      const segment = {a, dx, dz, length, clearance}
      segments.push(segment)
      distance += length
      const reach = clearance + 7
      const x0 = Math.floor((Math.min(a.x, b.x) - reach) / roadCellSize), x1 = Math.floor((Math.max(a.x, b.x) + reach) / roadCellSize)
      const z0 = Math.floor((Math.min(a.z, b.z) - reach) / roadCellSize), z1 = Math.floor((Math.max(a.z, b.z) + reach) / roadCellSize)
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const key = cell(x, z), items = roads.get(key)
        if (items) items.push(segment)
        else roads.set(key, [segment])
      }
    }
    if (distance < 29 || downtown) continue
    const neighborhood = Math.abs((start.x + end.x) * .5) < 895 && Math.abs((start.z + end.z) * .5) < 945
    const band = bands[edge.kind === 'highway' ? 2 : edge.kind === 'trail' ? 3 : neighborhood ? 0 : 1]
    const random = rand(Math.imul(9127 + index, 104053))
    const endClearance = Math.min(distance * .28, edge.kind === 'trail' ? 12 : 19)
    const spacing = edge.kind === 'street' ? neighborhood ? 42 : 69 : 64
    const firstCluster = edge.kind === 'street' ? 14 + random() * 11 : 6 + random() * 7
    for (let along = endClearance + firstCluster; along + 2 < distance - endClearance; along += spacing + random() * 17) {
      const rows: VergeTreeSite[][][] = []
      const firstSide = random() < .5 ? -1 : 1
      for (const side of [firstSide, -firstSide]) {
        const row: VergeTreeSite[][] = []
        const count = random() < .45 ? 1 : 2
        for (let i = 0; i < count; i++) {
          const anchor = Math.min(distance - endClearance, along + i * (8.6 + 2 * random()) + (random() - .5) * 4)
          const height = (edge.kind === 'trail' ? 8 : 7) + random() * 6.5
          const radius = height * (.28 + random() * .073)
          const setback = edge.kind === 'street' ? .9 + random() * 2.4 : 3.1 + random() * 4.1
          const offset = side * (clearance + radius + setback)
          const shape = {height, radius, seed: random(), kind: edge.kind}
          const alternatives: VergeTreeSite[] = []
          // Tight neighborhood lots may have a front walk or setback corner at the first site.
          for (const shift of neighborhood && edge.kind === 'street' ? [0, 6, -6, 22, -12] : [0]) {
            const position = anchor + shift
            if (position < endClearance || position > distance - endClearance) continue
            const site = siteAlong(segments, position, offset, shape)
            if (site) alternatives.push(site)
          }
          if (alternatives.length) row.push(alternatives)
        }
        rows.push(row)
      }
      const candidates = [rows[0][0], rows[1][0], rows[0][1], rows[1][1]].filter(row => row?.length)
      band.groups.push({candidates, axis: Math.abs(start.x - end.x) > Math.abs(start.z - end.z) ? 'x' : 'z'})
    }
  }

  const planted = new Map<string, VergeTreeSite[]>()
  const valid = (site: VergeTreeSite) => {
    const {x, z, radius} = site
    const edgePad = radius + 9
    if (x - edgePad < WORLD_WEST || x + edgePad > WORLD_EDGE || Math.abs(z) + edgePad > WORLD_EDGE) return false
    if (boundaries.some(anchor => (anchor.x - x) ** 2 + (anchor.z - z) ** 2 < (radius + 17) ** 2)) return false
    if (surfaceWater.some(body => waterMargin(body, x, z) > -radius - 3)) return false
    for (const road of roads.get(cell(Math.floor(x / roadCellSize), Math.floor(z / roadCellSize))) ?? []) {
      const px = x - road.a.x, pz = z - road.a.z
      const fraction = Math.max(0, Math.min(1, (px * road.dx + pz * road.dz) / road.length ** 2))
      if ((px - road.dx * fraction) ** 2 + (pz - road.dz * fraction) ** 2 < (road.clearance + radius) ** 2) return false
    }
    const column = Math.floor(x / treeCellSize), row = Math.floor(z / treeCellSize)
    for (let i = column - 1; i <= column + 1; i++) for (let j = row - 1; j <= row + 1; j++) {
      if (planted.get(cell(i, j))?.some(tree => (tree.x - x) ** 2 + (tree.z - z) ** 2 < minSpacing ** 2)) return false
    }
    return canPlace(site)
  }

  let total = 0
  for (const {groups, budget} of bands) {
    // Take one tree in each quarter-kilometre cell before adding its companions.
    // This spreads visible verge cover beyond the center of the world.
    const byRegion = new Map<string, RegionQueue>()
    for (const {candidates, axis} of groups) {
      const first = candidates[0]?.[0]
      if (!first) continue
      const key = `${axis}:${cell(Math.floor(first.x / 220), Math.floor(first.z / 220))}`
      const existing = byRegion.get(key)
      if (existing) existing.candidates.push(...candidates)
      else byRegion.set(key, {candidates: [...candidates], next: 0})
    }
    let count = 0
    const longest = Math.max(0, ...Array.from(byRegion.values(), queue => queue.candidates.length))
    for (let round = 0; round < longest && count < budget; round++) {
      for (const queue of byRegion.values()) {
        if (count === budget) break
        let site: VergeTreeSite | undefined
        while (!site && queue.next < queue.candidates.length) site = queue.candidates[queue.next++].find(valid)
        if (!site) continue
        const key = cell(Math.floor(site.x / treeCellSize), Math.floor(site.z / treeCellSize))
        const trees = planted.get(key)
        if (trees) trees.push(site)
        else planted.set(key, [site])
        count++
        plant(site)
      }
    }
    total += count
  }
  return total
}
