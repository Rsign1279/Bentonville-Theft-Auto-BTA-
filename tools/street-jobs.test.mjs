import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export { StreetJobs, streetJobs } from './src/systems/streetJobs'
      export { buildingNear, landmarks, roadDistance } from './src/world/mapData'
      export { campusAt, campusList } from './src/world/campuses'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { StreetJobs, streetJobs, buildingNear, landmarks, roadDistance, campusAt, campusList } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`,
)

function fixture(id) {
  const jobs = new StreetJobs()
  assert.equal(jobs.start(id), true)
  return jobs
}

function at(jobs, patch = {}, dt = 0) {
  const { x, z } = jobs.active.target
  return jobs.update(dt, { x, z, stars: 0, ...patch })
}

test('the organizer supplies all seven job categories using reachable street pins outside named properties', () => {
  assert.deepEqual(new Set(streetJobs.map(job => job.category)), new Set([
    'retrieval', 'bike', 'getaway', 'pursuit', 'collectibles', 'race', 'odd-job',
  ]))
  assert.equal(new Set(streetJobs.map(job => job.id)).size, streetJobs.length)
  for (const { id, stages, assignment } of streetJobs) {
    for (const { point } of stages) {
      if (!point) continue
      const { x, z, name } = point
      assert.ok(roadDistance(x, z) < 4, name)
      assert.equal(buildingNear(x, z, 1.2), false, name)
      assert.equal(campusAt(x, z), null, name)
      assert.equal(campusList.some(({ lot }) => x >= lot.x0 && x <= lot.x1 && z >= lot.z0 && z <= lot.z1), false, name)
      assert.ok(landmarks.every(landmark => Math.hypot(landmark.x - x, landmark.z - z) > 100), name)
    }
    if (assignment) assert.ok(assignment.value > streetJobs.find(job => job.id === id).payout)
  }
})

test('retrieval only accepts the assigned matching vehicle and pays once after reload', () => {
  const jobs = fixture('juniper-courier')
  assert.equal(jobs.start('spoke-wagon'), false)
  assert.equal(jobs.active.assignment.kind, 'Courier')
  assert.equal(jobs.view().rows.find(row => row.id === 'juniper-courier').value, 1250)
  assert.equal(at(jobs, { vehicleKind: 'Courier' }), null)
  assert.equal(at(jobs, { jobVehicle: true, vehicleKind: 'Wagon' }), null)
  assert.deepEqual(at(jobs, { jobVehicle: true, vehicleKind: 'Courier' }), { job: 'juniper-courier', payout: 0, checkpoint: true })
  assert.equal(jobs.active.stageIndex, 1)
  const restored = new StreetJobs()
  restored.load(JSON.parse(JSON.stringify(jobs.save())))
  assert.equal(restored.active.stageIndex, 1)
  assert.equal(at(restored, { vehicleKind: 'Courier' }), null)
  assert.equal(at(restored, { jobVehicle: true, vehicleKind: 'Courier' }).payout, 160)
  assert.equal(restored.active, null)
  assert.equal(restored.view().rows[0].status, 'completed')
  jobs.load(restored.save())
  assert.equal(jobs.start('juniper-courier'), false)
  assert.equal(jobs.view().rows[0].progress, 'Complete')
})

test('bikes and scooters work while walking and ordinary cars cannot complete the bike run', () => {
  for (const vehicleKind of ['Bike', 'Scooter']) {
    const jobs = fixture('sparrow-parts')
    assert.equal(at(jobs, { vehicleKind: 'Courier' }), null)
    assert.equal(at(jobs), null)
    assert.equal(at(jobs, { vehicleKind }).payout, 0)
    assert.equal(at(jobs, { vehicleKind }).payout, 0)
    assert.equal(at(jobs, { vehicleKind }).payout, 100)
  }
})

test('the pursuit must begin, gain stars, and escape far enough through the regular clear signal', () => {
  const jobs = fixture('blue-light-break')
  const origin = jobs.active.target
  assert.equal(at(jobs), null)
  assert.equal(at(jobs, { interact: true }).wanted, 2)
  assert.equal(jobs.active.target, null)
  const away = { x: origin.x + 85, z: origin.z }
  assert.equal(jobs.update(0, { ...away, stars: 0, escaped: true }), null)
  assert.equal(jobs.update(0, { ...away, stars: 2 }), null)
  assert.equal(jobs.update(0, { ...away, stars: 0, escaped: true }).payout, 175)
  assert.equal(jobs.start('blue-light-break'), false)
})

test('an arrest, stand-down, or close-by clear keeps the pursuit reward unclaimed', () => {
  for (const reason of ['arrest', 'stand-down', 'too-close']) {
    const jobs = fixture('blue-light-break')
    const origin = jobs.active.target
    assert.equal(at(jobs, { interact: true }).wanted, 2)
    jobs.update(0, { ...origin, stars: 2 })
    const change = reason === 'arrest' ? jobs.interrupt() : jobs.update(0, {
      x: origin.x + (reason === 'too-close' ? 60 : 90), z: origin.z, stars: 0, escaped: reason === 'too-close',
    })
    assert.deepEqual(change, { job: 'blue-light-break', payout: 0, checkpoint: true, failed: true })
    assert.equal(jobs.start('blue-light-break'), true)
  }
})

test('the getaway requires both route stops and can remember a verified escape before the drop', () => {
  const jobs = fixture('quick-turn')
  assert.equal(at(jobs, { interact: true, vehicleKind: 'Bike' }), null)
  assert.equal(at(jobs, { interact: true, vehicleKind: 'Sprint' }).wanted, 1)
  assert.equal(at(jobs, { vehicleKind: 'Sprint', stars: 1 }).payout, 0)
  assert.deepEqual(jobs.update(0, { x: -463, z: -268, vehicleKind: 'Sprint', stars: 0, escaped: true }),
    { job: 'quick-turn', payout: 0, checkpoint: true })
  const restored = new StreetJobs()
  restored.load(jobs.save())
  assert.equal(restored.active.stageIndex, 2)
  assert.equal(at(restored, { vehicleKind: 'Sprint' }).payout, 0)
  assert.equal(restored.active.stage.kind, 'escape')
  assert.equal(restored.update(0, { x: -460, z: -116, stars: 0 }).payout, 210)
})

test('the getaway records a protected-area escape but pays only after checkpoints and a clear eligible finish', () => {
  const jobs = fixture('quick-turn')
  assert.equal(at(jobs, { interact: true, vehicleKind: 'Sprint' }).wanted, 1)
  assert.equal(at(jobs, { vehicleKind: 'Sprint', stars: 1 }).payout, 0)
  assert.deepEqual(at(jobs, { vehicleKind: 'Sprint', escaped: true, checkpointAllowed: false }),
    { job: 'quick-turn', payout: 0, checkpoint: true })
  assert.equal(jobs.active.stageIndex, 2)

  const restored = new StreetJobs()
  restored.load(jobs.save())
  const drop = restored.active.target
  assert.equal(at(restored, { vehicleKind: 'Sprint', stars: 1 }).payout, 0)
  assert.equal(restored.active.stage.kind, 'escape')
  assert.equal(restored.update(0, { ...drop, stars: 1 }), null)
  assert.equal(restored.update(0, { ...drop, stars: 0, checkpointAllowed: false }), null)
  assert.equal(restored.update(0, { ...drop, stars: 0 }).payout, 210)
})

test('collectibles require individual pickup inputs, persist their order, and cannot pay twice', () => {
  const jobs = fixture('tin-trail')
  assert.equal(jobs.approach({ ...jobs.active.target, stars: 0 }), 'Collect the wren token')
  assert.equal(at(jobs), null)
  assert.equal(at(jobs, { interact: true, vehicleKind: 'Courier' }), null)
  assert.equal(at(jobs, { interact: true }).payout, 0)
  const restored = new StreetJobs()
  restored.load(jobs.save())
  assert.equal(restored.active.target.name, 'Leaf Token')
  assert.equal(at(restored, { interact: true }).payout, 0)
  assert.equal(at(restored, { interact: true }).payout, 85)
  assert.equal(restored.start('tin-trail'), false)
})

test('the time trial starts its clock at the marker, saves remaining time, and lets the player retry', () => {
  const jobs = fixture('bramble-sprint')
  const drive = { interact: true, vehicleKind: 'GT' }
  assert.equal(at(jobs, { vehicleKind: 'GT' }, 60), null)
  assert.equal(at(jobs, drive).payout, 0)
  assert.equal(jobs.active.timeLeft, 48)
  const next = jobs.active.target
  jobs.update(17.5, { x: next.x - 100, z: next.z, vehicleKind: 'GT', stars: 0 })
  const restored = new StreetJobs()
  restored.load(jobs.save())
  assert.equal(restored.active.timeLeft, 31)
  assert.equal(at(restored, drive, 30.6).failed, true)
  assert.equal(restored.start('bramble-sprint'), true)
  assert.equal(at(restored, drive).payout, 0)
  assert.equal(at(restored, drive, 8).payout, 0)
  assert.equal(at(restored, drive, 8).payout, 0)
  assert.equal(at(restored, drive, 8).payout, 135)
})

test('restricted play blocks timed checkpoints without pausing an active race clock', () => {
  const jobs = fixture('bramble-sprint')
  const drive = { interact: true, vehicleKind: 'GT' }
  assert.equal(jobs.approach({ ...jobs.active.target, ...drive, stars: 0, checkpointAllowed: false }), '')
  assert.equal(at(jobs, { ...drive, checkpointAllowed: false }), null)
  assert.equal(jobs.active.stageIndex, 0)
  assert.equal(at(jobs, drive).payout, 0)
  assert.equal(at(jobs, { ...drive, checkpointAllowed: false }, 15), null)
  assert.equal(jobs.active.stageIndex, 1)
  assert.equal(jobs.active.timeLeft, 33)
  assert.equal(at(jobs, { ...drive, checkpointAllowed: false }, 33).failed, true)
})

test('odd-job dropoffs advance only at their authored points and invalid saves fall back cleanly', () => {
  const jobs = fixture('pocket-press')
  assert.equal(at(jobs, { interact: true, x: 750 }), null)
  assert.equal(at(jobs, { interact: true }).payout, 0)
  assert.equal(at(jobs, { interact: true }).payout, 65)
  jobs.load({ version: 1, completed: ['pocket-press', 'pocket-press', 'bogus'],
    active: { id: 'bramble-sprint', stage: 1, timeLeft: Infinity, seenPursuit: true, escaped: true } })
  assert.deepEqual(jobs.save(), { version: 1, completed: ['pocket-press'], active: null })
  assert.equal(jobs.start('bogus'), false)
  assert.equal(jobs.start('pocket-press'), false)
  assert.equal(jobs.start('kestrel-supply'), true)
  assert.equal(jobs.cancel(), true)
  assert.equal(jobs.cancel(), false)
  jobs.load(undefined)
  assert.equal(jobs.view().rows.every(row => row.status === 'available'), true)
})
