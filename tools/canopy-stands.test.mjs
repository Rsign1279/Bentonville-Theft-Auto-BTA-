// Round three, Package A: forest stands (src/canopy/standSites.ts). Every stand
// tree sits in A's ground, at least 3 m off carriageway, trail and service road
// edges (plan 3.0 rule 7), and the preset counts fill from all three places.
import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/canopy/standSites'
      export {edges, nodes, tireRoadDistance, buildingNear} from './src/world/mapData'
      export {waterBodies, waterMargin} from './src/systems/waterBodies'
      export {ground, treeGrates} from './src/world/r3Sites'
      export {bluffs, farm} from './src/canopy/scenerySites'`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const {standTrees, streetTrees, treeGrates, STAND_CAP, STAND_ROAD_CLEARANCE, edges, nodes, tireRoadDistance, waterBodies, waterMargin, ground} = m
const byId = new Map(nodes.map(n => [n.id, n]))
const segDistance = (x, z, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - a.x - t * dx, z - a.z - t * dz)
}

test('the stand list is capped, deterministic and in A ground', () => {
  assert.ok(standTrees.length <= STAND_CAP)
  assert.ok(standTrees.length >= 1500, `High needs 1500 stand trees, got ${standTrees.length}`)
  for (const t of standTrees) {
    const rect = ground.A.forests[t.forest]
    assert.ok(t.x >= rect.x0 - 1.5 && t.x <= rect.x1 + 1.5 && t.z >= rect.z0 - 1.5 && t.z <= rect.z1 + 1.5, `${t.forest} ${t.x},${t.z}`)
    assert.ok(Math.abs(t.trunk - t.height * .048) < .002, 'trunk footprint is h * .048')
  }
})

test('stand trees keep 3 m off road, trail and service road edges, and out of the water', () => {
  const trails = ['Coler MTB Trail', 'Razorback Regional Greenway'].map(name =>
    edges.filter(e => e.name === name).map(e => [byId.get(e.a), byId.get(e.b)]))
  for (const t of standTrees) {
    assert.ok(tireRoadDistance(t.x, t.z) - t.trunk / 2 >= STAND_ROAD_CLEARANCE - .01, `road ${t.x},${t.z}`)
    for (const segments of trails) for (const [a, b] of segments) {
      assert.ok(segDistance(t.x, t.z, a, b) - 2 - t.trunk / 2 >= STAND_ROAD_CLEARANCE, `trail ${t.x},${t.z}`)
    }
    for (const body of [waterBodies.museumPond, waterBodies.colerCreek, waterBodies.northLake]) {
      assert.ok(waterMargin(body, t.x, t.z) <= -3.5, `water ${t.x},${t.z}`)
    }
  }
})

test('every preset share draws from all three wooded places with a mixed oak-hickory canopy', () => {
  for (const n of [600, 1500, 2500]) {
    const share = standTrees.slice(0, n)
    const places = new Set(share.map(t => t.forest))
    assert.deepEqual([...places].sort(), ['colerHollow', 'compton', 'museumRavine'], `${n}`)
    const species = new Set(share.map(t => t.species))
    for (const s of ['oak', 'hickory', 'cedar', 'dogwood', 'redbud']) assert.ok(species.has(s), `${n}: ${s}`)
  }
})

test('no two stand trunks overlap', () => {
  const cells = new Map()
  for (const t of standTrees) {
    const key = `${Math.floor(t.x / 4)}:${Math.floor(t.z / 4)}`
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of cells.get(`${Math.floor(t.x / 4) + i}:${Math.floor(t.z / 4) + j}`) ?? []) {
        assert.ok(Math.hypot(o.x - t.x, o.z - t.z) > (o.trunk + t.trunk) / 2 + .3, `${t.x},${t.z}`)
      }
    }
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(t)
  }
})

test('Main Street street trees stand on the grates Package C marks, clear of the kerb', () => {
  const trees = streetTrees
  assert.equal(trees.length, treeGrates.length)
  for (const t of trees) {
    assert.ok(treeGrates.some(g => Math.hypot(g.x - t.x, g.z - t.z) < .01), `${t.x},${t.z}`)
    assert.ok(Math.abs(t.trunk - t.height * .048) < .002)
    assert.ok(tireRoadDistance(t.x, t.z) - t.trunk / 2 >= .6, `kerb ${t.x},${t.z}`)
    assert.ok(t.height <= 9.5 && t.height >= 7.5)
  }
})
