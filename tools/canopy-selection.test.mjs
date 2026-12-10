// Round three, Package A: which trees draw as branch-and-card models and which
// as impostors (src/canopy/selection.ts). Pure, so the caps, the hysteresis
// and the no-pop band near the range edge are checked directly.
import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './src/canopy/selection'`, resolveDir: root},
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {TreeGrid, pickCards, pickImpostors, nearest, LOD_HOLD} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

function forest(count = 3000, seed = 7) {
  let s = seed
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  return Array.from({length: count}, () => ({x: (r() - .5) * 800, z: (r() - .5) * 800}))
}
const points = forest()
const grid = new TreeGrid(points)
const distance = (i, x, z) => Math.hypot(points[i].x - x, points[i].z - z)
const presets = {medium: [24, 60, 250], high: [90, 110, 265], ultra: [160, 150, 385]}

test('cards never exceed the preset cap and stay inside the range', () => {
  for (const [name, [cap, range]] of Object.entries(presets)) {
    const cards = pickCards(grid, 0, 0, cap, range, new Set())
    assert.ok(cards.length <= cap, name)
    assert.equal(cards.length, cap, `${name}: a dense forest fills the cap`)
    for (const i of cards) assert.ok(distance(i, 0, 0) <= range, name)
    // The nearest trees win.
    const sorted = points.map((p, i) => [Math.hypot(p.x, p.z), i]).sort((a, b) => a[0] - b[0]).slice(0, cap).map(([, i]) => i)
    assert.deepEqual(new Set(cards), new Set(sorted), name)
  }
})

test('impostors take every tree in range that is not a card, and none past it', () => {
  const [cap, range, far] = presets.high
  const cards = new Set(pickCards(grid, 10, -20, cap, range, new Set()))
  const impostors = pickImpostors(grid, 10, -20, far, new Set(), cards)
  for (const i of impostors) {
    assert.ok(!cards.has(i))
    assert.ok(distance(i, 10, -20) <= far)
  }
  const inRange = points.filter(p => Math.hypot(p.x - 10, p.z + 20) <= far).length
  assert.equal(impostors.length + cards.size, inRange, 'each tree in range draws exactly once')
})

test('a tree near the card range edge does not pop as the camera wobbles', () => {
  const [cap, range] = presets.medium
  // Few trees, so the range (not the cap) decides; walk the camera back and forth by up to 10% of the range.
  const sparse = new TreeGrid(forest(200, 3))
  const sparsePoints = sparse.points
  let previous = new Set(pickCards(sparse, 0, 0, cap, range, new Set()))
  const first = new Set(previous)
  for (let step = 0; step < 40; step++) {
    const dx = Math.sin(step * 1.7) * range * .045
    const next = new Set(pickCards(sparse, dx, 0, cap, range, previous))
    for (const i of first) {
      const d = Math.hypot(sparsePoints[i].x - dx, sparsePoints[i].z)
      if (d <= range * (LOD_HOLD - .01)) assert.ok(next.has(i), `tree ${i} at ${d.toFixed(1)} m stays a card`)
    }
    previous = next
  }
})

test('hysteresis: a held card outranks a newcomer that is only slightly closer', () => {
  const pts = [{x: 50, z: 0}, {x: 48, z: 0}]
  const g = new TreeGrid(pts)
  assert.deepEqual(pickCards(g, 0, 0, 1, 60, new Set([0])), [0])
  assert.deepEqual(pickCards(g, 0, 0, 1, 60, new Set()), [1])
  // Far enough past the hold band, the held tree gives way.
  assert.deepEqual(pickCards(g, 0, 0, 1, 60, new Set([0]), i => i !== 0), [1])
  assert.deepEqual(pickCards(new TreeGrid([{x: 67, z: 0}]), 0, 0, 1, 60, new Set([0])), [], 'beyond range * hold it drops')
  assert.deepEqual(pickCards(new TreeGrid([{x: 64, z: 0}]), 0, 0, 1, 60, new Set([0])), [0], 'inside range * hold it stays')
  assert.deepEqual(pickCards(new TreeGrid([{x: 64, z: 0}]), 0, 0, 1, 60, new Set()), [], 'a new tree enters only inside the range')
})

test('impostors hold to range * 1.1 once shown', () => {
  const g = new TreeGrid([{x: 300, z: 0}])
  assert.deepEqual(pickImpostors(g, 0, 0, 280, new Set(), new Set()), [])
  assert.deepEqual(pickImpostors(g, 0, 0, 280, new Set([0]), new Set()), [0])
  assert.deepEqual(pickImpostors(g, 0, 0, 290, new Set(), new Set()), [])
  assert.deepEqual(pickImpostors(g, 0, 0, 300, new Set(), new Set()), [0])
})

test('the solid pool is the 40 nearest trunks', () => {
  const pool = nearest(grid, 5, 5, 40, 70)
  assert.ok(pool.length <= 40)
  const cut = Math.max(...pool.map(i => distance(i, 5, 5)))
  const closer = points.filter(p => Math.hypot(p.x - 5, p.z - 5) < cut).length
  assert.ok(closer <= 40)
  assert.deepEqual(pool, [...pool].sort((a, b) => a - b))
})
