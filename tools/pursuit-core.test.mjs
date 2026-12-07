import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export {Wanted} from './src/systems/wanted';
      export {Vehicle, bodyStyles} from './src/entities/vehicle';
      export {SpatialHash} from './src/core/spatial';
      export {pursuitTuning} from './src/systems/pursuitConfig';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {Wanted, Vehicle, bodyStyles, SpatialHash, pursuitTuning} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'),
)

const dt = .05
const makeWanted = (obstacles = []) => new Wanted(
  Array.from({length: 28}, (_, id) => new Vehicle(id)), new SpatialHash(obstacles),
)

function advance(wanted, seconds, {x = 0, z = 0, yaw = 0, speed = 0, riding = true, interior = false, support} = {}) {
  for (let frame = 0; frame < Math.round(seconds / dt); frame++) {
    if (wanted.update(dt, x, z, yaw, speed, riding, interior, support)) return true
  }
  return false
}

test('patrol witnesses must face the suspect, see within range and have an open line', () => {
  const wanted = makeWanted()
  wanted.units[0].car.place('Patrol', 0, 0, 0).police = true
  assert.equal(wanted.witnesses(0, 12, true), true)
  assert.equal(wanted.witnesses(0, -12, true), false, 'outside the rear of the vision cone')
  assert.equal(wanted.witnesses(16, 6, true), false, 'outside the lateral edge of the vision cone')
  assert.equal(wanted.witnesses(0, 48, true), false, 'outside the standard 46 m range')
  wanted.setDifficulty('challenging')
  assert.equal(wanted.witnesses(0, 48, true), true, 'challenging increases effective range')
  wanted.setMotionGuard(() => 1, undefined, () => true)
  assert.equal(wanted.witnesses(0, 12, true), false, 'the scene geometry callback blocks the open-facing cone')
  const fallback = makeWanted([{x: 0, z: 6, w: 5, d: 1}])
  fallback.units[0].car.place('Patrol', 0, 0, 0).police = true
  assert.equal(fallback.witnesses(0, 12, true), false, 'fallback vision also respects a wall')
})

test('a delayed report sends crews to the incident and permits one-star cooldown while hidden', () => {
  const wanted = makeWanted()
  const reported = {x: 35, z: 16, yaw: Math.PI / 2, speed: 9, riding: true}
  wanted.restorePursuit(2, reported)
  advance(wanted, 2, {x: 600, z: 650})
  assert.equal(wanted.pursuit.status, 'searching')
  assert.deepEqual(wanted.lastReported, reported)
  for (const unit of wanted.units.filter(unit => unit.car.active)) {
    assert.ok(Math.hypot(unit.car.x - reported.x, unit.car.z - reported.z) < 55,
      'responders remain in the search area rather than switching to the hidden live actor')
  }
  advance(wanted, 3, {x: 600, z: 650, interior: true})
  assert.ok(Math.abs(wanted.pursuit.secondsRemaining - 18) < .0001)
  assert.equal(wanted.hideIdentity(), true)
  assert.equal(wanted.pursuit.secondsRemaining, pursuitTuning.forgetVehicleSeconds)
  advance(wanted, 4.4, {interior: true})
  assert.equal(wanted.stars, 2)
  advance(wanted, .15, {interior: true})
  assert.equal(wanted.stars, 1)
  assert.ok(wanted.pursuit.secondsRemaining >= 14.9, 'the next star has its own cooldown')
})

test('a re-spot resets the active timer and records the new vehicle pose', () => {
  const wanted = makeWanted()
  wanted.restorePursuit(3, {x: 0, z: 0})
  advance(wanted, 10, {x: 700, z: 700})
  assert.ok(wanted.clearTime > 9.9)
  const unit = wanted.units[0], observer = unit.foot ? unit.ped : unit.car
  const actor = {x: observer.x + Math.sin(observer.yaw) * 10, z: observer.z + Math.cos(observer.yaw) * 10,
    yaw: Math.PI, speed: 7, riding: true}
  advance(wanted, .2, actor)
  assert.equal(wanted.pursuit.status, 'tracking')
  assert.equal(wanted.clearTime, 0)
  assert.deepEqual(wanted.lastReported, actor)
  assert.equal(wanted.stars, 3)
  assert.equal(wanted.hideIdentity(), false, 'a visible vehicle change does not bypass inspection')
})

test('pressure escalates immediately to six distinct slots and releases each one at the matching reduction', () => {
  const wanted = makeWanted()
  wanted.prepareResponseSlots()
  assert.equal(wanted.units.length, 6)
  assert.equal(new Set(wanted.units.map(unit => unit.car.id)).size, 6)
  const at = {x: 1, z: 2}
  assert.equal(wanted.recordOffense(.3, false, at), false)
  assert.equal(wanted.recordOffense(.7, false, at), true)
  assert.equal(wanted.stars, 1)
  assert.equal(wanted.recordOffense(.08, true, at), true)
  assert.equal(wanted.stars, 2)
  assert.equal(wanted.recordOffense(4, true, at), true)
  assert.equal(wanted.stars, 6)
  advance(wanted, dt, {x: 700, z: 700})
  assert.equal(wanted.units.filter(unit => unit.car.active).length, 6)
  assert.equal(wanted.units[2].car.kind, 'Sprint')
  assert.equal(wanted.units[5].car.kind, 'Wagon')
  assert.ok(wanted.units.every(unit => unit.car.police))
  advance(wanted, pursuitTuning.cooldown[6] + .15, {interior: true})
  assert.equal(wanted.stars, 5)
  assert.equal(wanted.units.filter(unit => unit.car.active).length, 5)
  wanted.set(0)
  assert.equal(wanted.pursuit, null)
  assert.equal(wanted.units.filter(unit => unit.car.active).length, 0)
})

test('the interceptor body is configurable and fit checks see the dedicated response van', () => {
  const wanted = makeWanted()
  const fitKinds = []
  wanted.setInterceptorKind('Patrol')
  wanted.setMotionGuard(() => 1, (x, z, yaw, kind) => { fitKinds.push(kind); return 0 })
  wanted.restorePursuit(6, {x: 0, z: 0, riding: true})
  advance(wanted, .15, {x: 700, z: 700})
  assert.deepEqual(fitKinds, ['Patrol', 'Patrol', 'Patrol', 'Patrol', 'Patrol', 'Wagon'])
  assert.equal(wanted.units[2].car.kind, 'Patrol')
  assert.equal(wanted.units[5].car.kind, 'Wagon')
})

test('the active roadblock sends an existing responder to an open shoulder and releases it when the mat clears', () => {
  const wanted = makeWanted()
  const site = {x: 0, z: 20, yaw: 0, width: 6}
  const observed = {x: 0, z: 0, speed: 10, riding: true}
  let swept = 0
  wanted.setMotionGuard(() => { swept++; return 1 }, (x, z) => (x > 0 && Math.abs(z - 16.4) < .001 ? null : 0))
  wanted.restorePursuit(3, observed)
  const support = {illuminated: false, pinned: false, roadblock: site}
  advance(wanted, 1.2, {x: 700, z: 700, support})
  const response = wanted.roadblockCruiser
  assert.ok(response?.police, 'a dedicated existing police car is dispatched')
  assert.notEqual(response, wanted.units[0].car, 'the primary tail keeps following the search')
  advance(wanted, 7, {x: 700, z: 700, support})
  assert.ok(swept > 0, 'movement uses the fixed-world sweep')
  assert.equal(wanted.roadblockCruiser, response)
  assert.ok(Math.hypot(response.x + 4.25, response.z - 16.4) < 1.5,
    `the cruiser parked behind the left shoulder at (${response.x}, ${response.z})`)
  assert.ok(Math.abs(response.speed) < .6)
  advance(wanted, dt, {x: 700, z: 700})
  assert.equal(wanted.roadblockCruiser, null)
})

test('both police variants keep roof lights at range and placards near the camera', () => {
  for (const kind of ['Sprint', 'Wagon']) {
    const car = new Vehicle(6).place(kind, 0, 0, 0)
    car.police = true
    const parts = []
    const models = {at() {}, part(...args) { parts.push(args) }, segment() {}, remaining() { return 100 }}
    for (const simplified of [false, true]) {
      parts.length = 0
      car.draw(models, 2, false, car, simplified)
      const roofLights = parts.filter(([shape, , y]) => shape === 'lamp' && y > bodyStyles[kind].roof)
      assert.equal(roofLights.length, 2, `${kind} has a two-color lightbar in both LODs`)
      assert.notEqual(roofLights[0][7], roofLights[1][7])
      if (!simplified) assert.equal(parts.filter(([, , , , , , , color]) => color === 0xc69d5a).length, 2)
    }
  }
})

test('the search uses the reported vehicle state and saves a partial cooldown without revealing a new ride', () => {
  const wanted = makeWanted()
  const reported = {x: 12, z: 21, yaw: Math.PI / 3, speed: 8, riding: true}
  wanted.restorePursuit(3, reported)
  advance(wanted, 5, {x: 600, z: -600, riding: false})
  assert.equal(wanted.pursuit.status, 'searching')
  assert.equal(wanted.units.filter(unit => unit.foot).length, 0,
    'blind responders search for the reported ride while the hidden actor is on foot')
  const save = JSON.parse(JSON.stringify(wanted.savePursuit()))
  const loaded = makeWanted()
  const fallback = {x: 600, z: -600, yaw: 0, speed: 0, riding: false}
  loaded.loadPursuit(3, save, fallback)
  assert.deepEqual(loaded.lastReported, reported)
  assert.ok(Math.abs(loaded.pursuit.secondsRemaining - 29) < .0001)
  assert.equal(loaded.pursuit.status, 'searching')
  loaded.loadPursuit(3, {lastKnown: {x: 1e8, z: 0}, clearTime: -400}, fallback)
  assert.deepEqual(loaded.lastReported, fallback)
  assert.equal(loaded.pursuit.secondsRemaining, pursuitTuning.cooldown[3])
})

test('an ambient witness resets low stars, a higher-star searchlight needs an outdoor suspect', () => {
  const wanted = makeWanted()
  const support = {illuminated: true, pinned: false}
  const hidden = {x: 700, z: 700, support}
  wanted.restorePursuit(1, {x: 0, z: 0})
  advance(wanted, .25, hidden)
  assert.equal(wanted.pursuit.status, 'searching')
  advance(wanted, .05, {...hidden, support: {...support, groundSight: true}})
  assert.equal(wanted.pursuit.status, 'tracking')
  wanted.restorePursuit(5, {x: 0, z: 0})
  advance(wanted, .2, {...hidden, interior: true})
  assert.equal(wanted.pursuit.status, 'searching')
  assert.equal(wanted.lastReported.x, 0)
  advance(wanted, .05, hidden)
  assert.equal(wanted.pursuit.status, 'tracking')
  assert.equal(wanted.lastReported.x, 700)
})

test('capture needs sustained safe contact and drains when the player breaks away', () => {
  const wanted = makeWanted()
  wanted.restorePursuit(1, {x: 0, z: 0})
  const {ped} = wanted.units[0]
  wanted.units[0].foot = ped.active = true
  ped.z = -1.5
  assert.equal(advance(wanted, 4, {riding: false}), false)
  assert.ok(wanted.captureProgress > .6)
  assert.equal(advance(wanted, 1.35, {z: 12, speed: 7, riding: false}), false)
  assert.equal(wanted.captureProgress, 0)
  ped.z = -1.5
  ped.x = ped.yaw = 0
  assert.equal(advance(wanted, 6.1, {riding: false}), true)
  assert.equal(wanted.captureProgress, 1)
})
