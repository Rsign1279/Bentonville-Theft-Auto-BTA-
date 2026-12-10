// Round three, Package D: street life placement. Parked slots sit in the
// parking lanes (never a travel lane), clear of junctions and doors; rider and
// jogger paths stay on their trail surfaces (the Square loop off the
// carriageways and out of buildings); the extra crowd visitors stand clear of
// buildings and traffic; selection respects caps and keeps near cars.
import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'

const root = new URL('..', import.meta.url).pathname
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './src/streetlife/sites'; export * from './src/streetlife/paths'; export * from './src/streetlife/pick';
    export {solveTwoBone} from './src/streetlife/riders';
    export {extraCrowdLocations, setCrowdBudget, crowdExtraCount} from './src/world/regionalCrowds';
    export {buildingNear, roadDistance, tireRoadDistance, laneCount, buildings} from './src/world/mapData';
    export {Vector3} from 'three';`, resolveDir: root},
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

test('parked slots: in the parking lane only, clear of junctions, doors and the travel lanes', () => {
  const street = m.parkedSlots.filter(s => s.zone === 'parking')
  assert.ok(street.length > 200, `${street.length} street slots`)
  // A 12 m street has two travel lanes plus two 2.5 m parking lanes.
  assert.equal(m.laneCount(12, 'street'), 2)
  for (const s of street) {
    const off = s.street === 'Main Street' ? Math.abs(s.x - 36) : Math.abs(s.z - 36)
    // The body (2.08 m wide) stays inside 3.5..6 m from the centre line: never over the travel lane line.
    assert.ok(off - 1.04 >= 3.5 - .05 && off + 1.04 <= 6 + .05, `${s.label} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} offset ${off.toFixed(2)}`)
    for (const j of m.junctions) assert.ok(Math.hypot(j.x - s.x, j.z - s.z) >= 12, `${s.label} near junction ${j.id}`)
    assert.equal(m.heldByPlaces(s.x, s.z), false)
    // Parallel to the kerb, facing the flow of its side (right-hand traffic).
    const along = s.street === 'Main Street' ? Math.abs(Math.sin(s.yaw)) : Math.abs(Math.cos(s.yaw))
    assert.ok(along < .05)
  }
  // No car within 6 m (along the kerb) of a door or driveway of a building fronting the street.
  for (const b of m.buildings) {
    const across = b.x - 36, gap = Math.abs(across) - b.w / 2
    if (gap < 0 || gap > 32 || (b.face && b.face !== (across > 0 ? 'W' : 'E'))) continue
    for (const s of street) if (s.street === 'Main Street' && Math.sign(s.x - 36) === Math.sign(across)) {
      assert.ok(Math.abs(s.z - b.z) >= m.doorClear - .31, `${s.label} at z ${s.z.toFixed(1)} blocks ${b.label ?? b.style} door at z ${b.z}`)
    }
  }
  const ids = new Set(m.parkedSlots.map(s => s.seed))
  assert.equal(ids.size, m.parkedSlots.length, 'seeds are unique')
  // Busy downtown, quieter in town, sparse out of town.
  const count = f => street.filter(f).length
  assert.ok(count(s => s.street === 'Main Street' && s.z > 60 && s.z < 520) >= 20)
})

test('rider and jogger paths stay on their surfaces', () => {
  const p = {x: 0, z: 0, dx: 0, dz: 0}
  for (const name of ['greenway', 'coler']) {
    const path = m.paths[name]
    assert.ok(path.length > 500, `${name} length ${path.length}`)
    for (let s = 0; s <= path.length; s += 2) {
      for (const [dir, lateral] of [[1, .85 + .3], [-1, .85 + .3], [1, -.1]]) {
        if (name === 'coler' && lateral > .8) continue
        m.samplePath(path, s, dir, name === 'coler' ? .3 + .2 : lateral, p)
        assert.ok(m.tireRoadDistance(p.x, p.z) <= .05, `${name} s=${s} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} off the surface`)
      }
    }
  }
  const square = m.paths.square
  for (let s = 0; s <= square.length; s += 1) {
    for (const lateral of [1.25 - .42, 1.25 + .42]) {
      m.samplePath(square, s, 1, lateral, p)
      assert.ok(m.streetDistance(p.x, p.z) > 1, `square loop at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} on a street`)
      assert.equal(m.buildingNear(p.x, p.z, .5), false, `square loop in a building at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`)
    }
  }
  assert.deepEqual(square.crossings, [])
  assert.ok(m.paths.greenway.crossings.length >= 8, 'the Greenway crosses streets where riders yield')
})

test('extra crowd visitors: tiers add 0, 3 and 7; all clear of buildings and lanes', () => {
  m.setCrowdBudget(0); assert.equal(m.crowdExtraCount(), 0)
  m.setCrowdBudget(7); assert.equal(m.crowdExtraCount(), 0)
  m.setCrowdBudget(10); assert.equal(m.crowdExtraCount(), 3)
  m.setCrowdBudget(14); assert.equal(m.crowdExtraCount(), 7)
  m.setCrowdBudget(0)
  for (const location of m.extraCrowdLocations) for (const v of location.visitors) {
    assert.equal(m.buildingNear(v.x, v.z, .6), false, `${location.name} in a building`)
    assert.ok(m.roadDistance(v.x, v.z) > 1.5, `${location.name} in a lane`)
    if (v.action === 'walk') for (let a = -18; a <= 18; a += 2) {
      const x = v.x + Math.sin(v.angle) * a, z = v.z + Math.cos(v.angle) * a
      assert.equal(m.buildingNear(x, z, .5), false, `${location.name} walk into a building`)
      assert.ok(m.roadDistance(x, z) > .5, `${location.name} walk into a lane at ${x.toFixed(1)}, ${z.toFixed(1)}`)
    }
  }
})

test('parked selection: cap, near cars always, view preference and no flicker', () => {
  const pts = []
  for (let i = 0; i < 60; i++) pts.push({x: 0, z: i * 6 - 180, id: i})
  const grid = new m.PointGrid(pts, 64)
  const out = []
  m.pickParked(grid, {x: 3, z: 0}, {x: 0, z: 1}, 8, 90, 18, new Set(), out)
  assert.equal(out.length, 8)
  assert.ok(out.every(p => Math.hypot(p.x - 3, p.z) <= 90))
  for (const p of pts) if (Math.hypot(p.x - 3, p.z) < 18) assert.ok(out.includes(p), 'a car within 18 m is always picked')
  assert.ok(out.filter(p => p.z > 0).length > out.filter(p => p.z < -18).length, 'ahead of the camera first')
  const again = m.pickParked(grid, {x: 3, z: .5}, {x: 0, z: 1}, 8, 90, 18, new Set(out), [])
  assert.deepEqual(new Set(again), new Set(out), 'a small move keeps the same cars')
  assert.deepEqual(m.pickParked(grid, {x: 3, z: 0}, null, 0, 90, 18, new Set(), []), [])
  const weights = m.bodyWeights(['Courier', 'Wagon', 'Sprint', 'GT', 'Patrol'])
  assert.ok(Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 1e-9)
  const withPickup = m.bodyWeights(['Courier', 'Wagon', 'Sprint', 'GT', 'Pickup'])
  assert.equal(withPickup.Pickup, .45)
})

test('two-bone IK keeps limb lengths and bends toward the pole', () => {
  const {Vector3} = m
  const root = new Vector3(0, 1, 0), target = new Vector3(0, .3, .3), out = new Vector3()
  m.solveTwoBone(root, target, .45, .45, new Vector3(0, 0, 1), out)
  assert.ok(Math.abs(out.distanceTo(root) - .45) < 1e-6)
  assert.ok(Math.abs(out.distanceTo(target) - .45) < 1e-6)
  assert.ok(out.z > .3, 'knee forward')
  m.solveTwoBone(root, new Vector3(0, -2, 0), .45, .45, new Vector3(0, 0, 1), out)
  assert.ok(Number.isFinite(out.x + out.y + out.z))
})
