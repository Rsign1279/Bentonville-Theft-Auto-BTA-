import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {placeRegionalVergeTrees} from './src/world/regionalVergeTrees'
export {WORLD_EDGE, WORLD_WEST, onCampusLot} from './src/world/campuses'
export {buildingNear, edges, nodes, trailCenterline, tireRoadDistance} from './src/world/mapData'
export {registeredCenterline} from './src/world/osmGraft'
export {waterBodies, waterMargin} from './src/systems/waterBodies'`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {placeRegionalVergeTrees, WORLD_EDGE, WORLD_WEST, onCampusLot, buildingNear, edges, nodes, trailCenterline,
  tireRoadDistance, registeredCenterline, waterBodies, waterMargin} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)

function sample(clearance) {
  const sites = []
  const count = placeRegionalVergeTrees(clearance, site => sites.push(site))
  assert.equal(count, sites.length)
  return sites
}

const canPlace = ({x, z, radius}) => !buildingNear(x, z, radius * 2) && !onCampusLot(x, z, radius) && tireRoadDistance(x, z) > radius + 2

test('verge planting is deterministic, distributed, and bounded', () => {
  const trees = sample(canPlace)
  assert.deepEqual(trees, sample(canPlace))
  assert.ok(trees.length >= 300 && trees.length <= 520, `${trees.length} verge trees`)
  for (const kind of ['street', 'highway', 'trail']) assert.ok(trees.filter(tree => tree.kind === kind).length >= 25, kind)
  const quadrants = new Set(trees.filter(tree => tree.kind === 'street').map(tree => `${Math.sign(tree.x)}:${Math.sign(tree.z)}`))
  assert.equal(quadrants.size, 4)
  const eastResidential = trees.filter(tree => Math.abs(tree.x - 587) < 28 && tree.z > 257 && tree.z < 387)
  assert.ok(eastResidential.some(tree => tree.x < 587) && eastResidential.some(tree => tree.x > 587),
    'both residential verges have canopy ahead of the east chase view')
  for (let i = 1; i < trees.length; i++) {
    const tree = trees[i]
    assert.ok(trees.slice(0, i).every(other => Math.hypot(other.x - tree.x, other.z - tree.z) >= 8))
  }
})

test('each accepted canopy leaves roads, sidewalks, site vetoes, water and world edges clear', () => {
  const blocked = tree => tree.x > 300 && tree.x < 800 && tree.z > 150 && tree.z < 400
  const trees = sample(tree => canPlace(tree) && !blocked(tree))
  const byId = new Map(nodes.map(node => [node.id, node]))
  const segments = edges.flatMap(edge => {
    const a = byId.get(edge.a), b = byId.get(edge.b)
    const downtown = Math.abs((a.x + b.x) * .5) < 249 && Math.abs((a.z + b.z) * .5) < 246
    const sidewalk = edge.kind === 'street' ? downtown ? 4.25 : 1.7 : 1.4
    const points = (edge.kind === 'street' ? registeredCenterline(edge.a, edge.b) : trailCenterline(edge)) ?? [a, b]
    return points.slice(1).map((end, i) => ({start: points[i], end, clearance: edge.width / 2 + sidewalk}))
  })
  for (const tree of trees) {
    const {x, z, radius} = tree
    assert.ok(!blocked(tree))
    assert.ok(x - radius - 9 >= WORLD_WEST && x + radius + 9 <= WORLD_EDGE && Math.abs(z) + radius + 9 <= WORLD_EDGE)
    assert.ok(Object.values(waterBodies).every(body => body.room || waterMargin(body, x, z) <= -radius - 3))
    for (const {start, end, clearance} of segments) {
      const dx = end.x - start.x, dz = end.z - start.z
      const lengthSq = dx * dx + dz * dz
      if (lengthSq < .0025) continue
      const u = Math.max(0, Math.min(1, ((x - start.x) * dx + (z - start.z) * dz) / lengthSq))
      assert.ok(Math.hypot(x - start.x - dx * u, z - start.z - dz * u) >= clearance + radius - 1e-6)
    }
  }
})
