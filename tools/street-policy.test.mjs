import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export {StreetActivity, streetActivityAllowed, streetInteractionClear} from './src/systems/streetActivity'
    export {streetJobs} from './src/systems/streetJobs'
    export {campusList, lakeBellaVista, WORLD_EDGE, WORLD_WEST} from './src/world/campuses'
    export {streetProps} from './src/world/streetMischiefView'
  `, resolveDir: process.cwd()},
  bundle: true, write: false, platform: 'node', format: 'esm',
})
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64')
const {StreetActivity, streetActivityAllowed, streetInteractionClear, streetJobs, streetProps,
  campusList, lakeBellaVista, WORLD_EDGE, WORLD_WEST} = await import(moduleUrl)

test('real campus grounds, car parks and approach drives are protected', () => {
  for (const campus of campusList) {
    for (const point of [campus.center, campus.drive, ...campus.parking]) {
      assert.equal(streetActivityAllowed(point.x, point.z), false, campus.name)
    }
  }
  for (const point of [lakeBellaVista.center, lakeBellaVista.drive, lakeBellaVista.parking]) {
    assert.equal(streetActivityAllowed(point.x, point.z), false, lakeBellaVista.name)
  }
})

test('downtown property anchors stay protected while ordinary public lanes allow street actions', () => {
  const protectedAddresses = [
    ['Bentonville Square', 0, 0],
    ['Five & Dime', -49, 5],
    ['Terry Block north lot', -57, 5],
    ['Terry Block south lot', -57, 22],
    ['Crystal Bridges gallery', 330, -742],
    ['Crystal Bridges entrance', 429, -651],
    ['Compton Gardens', 113, -317],
    ['Lawrence Plaza', 107, -128],
    ['Water tower and church', -149, -136],
    ['Courthouse plaza', 81.7, 4],
    ['Police front desk lot', -140, 1],
    ['Home Office campus', -555, 340],
    ['The Momentary', 454, 465],
    ['8th Street Market', 453, 513],
    ['Coler preserve', -1010, 1030],
  ]
  for (const [name, x, z] of protectedAddresses) {
    assert.equal(streetActivityAllowed(x, z), false, name)
  }
  assert.equal(streetActivityAllowed(7, 33), true)
  assert.equal(streetActivityAllowed(WORLD_WEST, 0), false)
  assert.equal(streetActivityAllowed(WORLD_EDGE, 0), false)
  assert.equal(streetActivityAllowed(0, -WORLD_EDGE), false)
  assert.equal(streetActivityAllowed(NaN, 33), false)
})

test('the action path blocks a protected target or a crossing between otherwise eligible points', () => {
  const south = {x: 0, z: 33}
  const north = {x: 0, z: -33}
  assert.equal(streetActivityAllowed(south.x, south.z), true)
  assert.equal(streetActivityAllowed(north.x, north.z), true)
  assert.equal(streetInteractionClear(south, {x: 0, z: 31}), false)
  assert.equal(streetInteractionClear(south, north), false)
  assert.equal(streetInteractionClear(north, south), false)
  assert.equal(streetInteractionClear({x: NaN, z: 33}, south), false)
  assert.equal(streetInteractionClear(south, {x: 0, z: Infinity}), false)
  assert.equal(streetInteractionClear(south, {x: 5, z: 33}), true)
})

test('all authored props, assignment vehicles and named job checkpoints remain eligible', () => {
  for (const prop of streetProps) {
    assert.equal(streetActivityAllowed(prop.x, prop.z), true, prop.name)
  }
  for (const job of streetJobs) {
    for (const stage of job.stages) {
      if (stage.kind !== 'escape') {
        const {x, z, name} = stage.point
        assert.equal(streetActivityAllowed(x, z), true, `${job.name} · ${name}`)
      }
    }
    if (job.assignment) {
      const {x, z, name} = job.assignment.point
      assert.equal(streetActivityAllowed(x, z), true, `${job.name} · ${name}`)
    }
  }
})

test('the street journal restores known item receipts without paying them again', () => {
  const knownIds = new Set(streetProps.map(prop => prop.id))
  const kiosk = streetProps.find(prop => prop.kind === 'shop')
  const blaster = streetProps.find(prop => prop.kind === 'blaster')
  assert.ok(kiosk && blaster)
  const street = new StreetActivity()
  assert.equal(street.take(kiosk.id), true)
  assert.equal(street.take(kiosk.id), false)
  street.cooldown(50)
  assert.equal(street.ready(50), false)

  const saved = street.save(5)
  street.load({...saved, used: [kiosk.id, 'unknown', kiosk.id, 42, blaster.id], hasBlaster: true}, knownIds)
  assert.deepEqual(street.save(5), {used: [kiosk.id, blaster.id], hasBlaster: true, walletMask: 5})
  assert.equal(street.ready(0), true)
  assert.equal(street.take(kiosk.id), false)
  assert.equal(street.take(blaster.id), false)

  street.load(null, knownIds)
  assert.deepEqual(street.save(0), {used: [], hasBlaster: false, walletMask: 0})
  assert.equal(street.take(kiosk.id), true)
})
