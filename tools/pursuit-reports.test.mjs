import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export {PursuitReports} from './src/systems/pursuitReports';
      export {pursuitTuning} from './src/systems/pursuitConfig';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {PursuitReports, pursuitTuning: tuning} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'),
)

const point = {x: -120, z: 82, yaw: 1.8, speed: 9}
const saved = (witness, values = {}) => ({witness, point, heat: 1, remaining: 1, ...values})
const journal = (...pending) => ({version: 1, pending})
function dispatch(reports, now) {
  const delivered = []
  reports.dispatch(now, (heat, location) => delivered.push({heat, location}))
  return delivered
}

test('a pending call keeps its own position and remaining delay after a save and resume', () => {
  const live = new PursuitReports(), location = {...point}
  assert.equal(live.call(12, 'walker-2', .74, location), true)
  location.x = 500
  const snapshot = live.save(13.25)
  assert.deepEqual(snapshot.pending[0].point, point)
  assert.ok(Math.abs(snapshot.pending[0].remaining - (tuning.witnessDelay - 1.25)) < .00001)
  const restored = new PursuitReports()
  restored.load(JSON.parse(JSON.stringify(snapshot)), 0)
  assert.deepEqual(restored.onPhone('walker-2'), point)
  assert.deepEqual(dispatch(restored, snapshot.pending[0].remaining - .001), [])
  assert.deepEqual(dispatch(restored, snapshot.pending[0].remaining), [{heat: .74, location: point}])
  assert.equal(restored.onPhone('walker-2'), undefined)
  assert.deepEqual(dispatch(restored, 5), [])
})

test('rehydrating validates call identities and locations and bounds heat, delay and speed', () => {
  const reports = new PursuitReports()
  reports.load(journal(
    saved('walker-1', {heat: NaN}),
    saved('walker-2', {point: {...point, x: 50_000}}),
    saved('walker-3', {point: {...point, z: Infinity}}),
    saved('walker-4', {remaining: -3}),
    saved('walker 5'),
    saved('driver-2', {point: {...point, speed: -999}, heat: 98, remaining: 99}),
    saved('driver-2', {point: {...point, x: 213}, heat: .8, remaining: 0}),
    saved('walker-6', {remaining: .2}),
  ), 2)
  assert.deepEqual(reports.save(2).pending.map(call => call.witness), ['walker-6', 'driver-2'])
  assert.deepEqual(dispatch(reports, 2.21), [{heat: 1, location: point}])
  assert.deepEqual(dispatch(reports, 2 + tuning.witnessDelay - .001), [])
  assert.deepEqual(dispatch(reports, 2 + tuning.witnessDelay), [{
    heat: 2.3 * tuning.heatPerStar, location: {...point, speed: -160},
  }])
})

test('repeated calls merge without postponing the original report', () => {
  const reports = new PursuitReports(), next = {...point, z: 90}
  assert.equal(reports.call(0, 'walker-0', 1.5, point), true)
  assert.equal(reports.call(1, 'walker-0', 1.5, next), false)
  assert.deepEqual(dispatch(reports, tuning.witnessDelay), [{heat: 2.3 * tuning.heatPerStar, location: next}])
  assert.deepEqual(dispatch(reports, tuning.witnessDelay + 1), [])
})

test('only a bounded queue persists and older or zero-pursuit receipt saves never start a call', () => {
  const reports = new PursuitReports()
  const entries = Array.from({length: tuning.witnessLimit + 4}, (_, i) => saved(`walker-${i}`))
  reports.load(journal(...entries), 0)
  assert.equal(reports.save(0).pending.length, tuning.witnessLimit)
  assert.equal(reports.call(0, 'driver-1', 1, point), false)
  for (const legacy of [undefined, {}, {regionalPursuit: true, stars: 6}, {version: 0, pending: entries}]) {
    reports.load(legacy, 0)
    assert.deepEqual(dispatch(reports, 5), [])
  }
})
