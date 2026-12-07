import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export * from './src/systems/pursuitOffenses'
      export * from './src/world/pursuitRoadRules'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {PursuitOffenses, northSouthSignalGreen, pursuitRoadObservation, pursuitSignals} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const road = {x: 0, z: 0, yaw: 0, speed: 13, driving: true, roadLimit: 10, surface: 'road'}
const types = events => events.map(event => event.kind)
function run(detector, seconds, sample) {
  return Array.from({length: Math.round(seconds * 20)}, (_, i) => detector.update(.05,
    typeof sample === 'function' ? sample(i) : sample)).flat()
}

test('speeding requires measured excess and time and cannot escalate every frame', () => {
  const detector = new PursuitOffenses()
  assert.deepEqual(run(detector, 12, {...road, speed: 12.9}), [])
  assert.deepEqual(run(detector, 1.2, road), [])
  assert.deepEqual(types(detector.update(.05, road)), ['speeding'])
  assert.deepEqual(run(detector, 7.8, road), [])
  assert.deepEqual(types(run(detector, 1, road)), ['speeding'])
  assert.deepEqual(run(detector, 2, {...road, driving: false}), [])
  assert.deepEqual(run(detector, 2, {...road, roadLimit: undefined}), [])
})

test('red lights count a swept crossing in the correct direction on a rendered approach', () => {
  const approach = pursuitSignals.find(signal => signal.id.startsWith('36:36/') && signal.forwardX === 1)
  assert.ok(approach, 'Central Avenue west approach exists in the signalized Square junction')
  const {x, z, forwardX, forwardZ} = approach
  const direction = Math.atan2(forwardX, forwardZ)
  const sample = (distance, seconds, lateral = 0) => {
    const a = x + distance * forwardX + lateral * forwardZ, b = z + distance * forwardZ - lateral * forwardX
    return {...road, x: a, z: b, yaw: direction, speed: 5, ...pursuitRoadObservation(a, b, direction, seconds)}
  }
  const detector = new PursuitOffenses()
  assert.equal(sample(-.15, 0).signal.red, true)
  assert.equal(sample(-.15, 8).signal.red, false)
  assert.deepEqual([0, 7.99, 8, 15.99, 16].map(northSouthSignalGreen), [true, true, false, false, true])
  assert.deepEqual(detector.update(.05, sample(-.15, 0)), [])
  assert.deepEqual(types(detector.update(.05, sample(.1, 0))), ['red-light'])
  assert.deepEqual(detector.update(.05, sample(.2, 0)), [])
  detector.reset()
  assert.deepEqual(detector.update(.05, sample(.15, 0)), [])
  assert.deepEqual(detector.update(.05, sample(-.1, 0)), [], 'movement away from the intersection does not count')
  assert.deepEqual(detector.update(.05, sample(.1, 8)), [], 'following a green lamp does not count')
  detector.reset()
  assert.deepEqual(detector.update(.05, sample(-.15, 0, 20)), [])
  assert.deepEqual(detector.update(.05, sample(.1, 0, 20)), [], 'crossing the stop-line projection beyond the road does not count')
  detector.reset()
  assert.deepEqual(detector.update(.05, sample(-8, 0)), [])
  assert.deepEqual(detector.update(.05, sample(.1, 0)), [], 'position jumps do not create a crossing')
})

test('tailgating and honking require a police target, moving gap or distinct timed presses', () => {
  const detector = new PursuitOffenses()
  const close = {...road, speed: 8, lead: {police: true, gap: 2, closing: .3}}
  assert.deepEqual(run(detector, 3, {...close, lead: {...close.lead, police: false}}), [])
  assert.deepEqual(run(detector, 3, {...close, speed: 1}), [])
  assert.deepEqual(run(detector, 3, {...close, lead: {...close.lead, closing: -2}}), [])
  assert.deepEqual(types(run(detector, 2, close)), ['tailgating'])
  detector.reset()
  const atPolice = {...close, speed: 0, honkAtPolice: true, honk: true}
  assert.deepEqual(run(detector, 1.5, atPolice), [], 'holding the horn cannot fabricate repeat presses')
  assert.deepEqual(detector.update(.05, {...atPolice, honk: false}), [])
  assert.deepEqual(types(detector.update(.05, atPolice)), ['horn-harassment'])
  assert.deepEqual(detector.update(.05, {...atPolice, honk: false}), [])
  assert.deepEqual(detector.update(.05, atPolice), [])
})

test('brief mistakes, routine parking and ordinary lawns do not count as repeated off-road offenses', () => {
  const detector = new PursuitOffenses()
  const sidewalk = {...road, speed: 5, surface: 'sidewalk'}
  assert.deepEqual(run(detector, .7, sidewalk), [])
  assert.deepEqual(types(run(detector, .2, sidewalk)), ['sidewalk-driving'])
  assert.deepEqual(run(detector, 5, {...sidewalk, surface: 'yard'}), [], 'adjacent pedestrian surfaces share a repeat limit')
  assert.deepEqual(types(run(detector, 1.25, {...sidewalk, surface: 'yard'})), ['yard-driving'])
  detector.reset()
  assert.deepEqual(run(detector, 2, {...sidewalk, surface: 'park', speed: 1.5}), [])
  assert.deepEqual(types(run(detector, 1, {...sidewalk, surface: 'park', speed: 5})), ['park-driving'])
  const museumRoad = pursuitRoadObservation(565, -704, 0, 0)
  assert.equal(museumRoad.surface, 'road')
  assert.equal(pursuitRoadObservation(-556, 374, 0, 0).surface, 'road')
  assert.equal(pursuitRoadObservation(2, 6, 0, 0).surface, 'park')
  assert.equal(pursuitRoadObservation(-1270, 1635, 0, 0).surface, 'road')
  assert.equal(pursuitRoadObservation(1842, 1829, 0, 0).surface, undefined)
})

test('a duty runway is restricted and public terminal parking stays legal', () => {
  const detector = new PursuitOffenses()
  const runway = pursuitRoadObservation(-632, 1412, 0, 0)
  assert.equal(runway.restricted, true)
  assert.equal(pursuitRoadObservation(-432, 1362, 0, 0).restricted, false)
  const sample = {...road, ...runway, x: -632, z: 1412, speed: 1, driving: false}
  assert.deepEqual(run(detector, .95, sample), [])
  assert.deepEqual(types(detector.update(.05, sample)), ['restricted-entry'])
  assert.deepEqual(run(detector, 5, sample), [])
})

test('safety and active-stop inputs clear ongoing evidence with no synthetic offenses', () => {
  const detector = new PursuitOffenses()
  assert.deepEqual(run(detector, 1, {...road, resisting: true}), [])
  assert.deepEqual(run(detector, 1, {...road, resisting: true, safe: true}), [])
  assert.equal(detector.report('officer-impact', 8), null)
  assert.deepEqual(run(detector, 1, {...road, resisting: true}), [])
  assert.deepEqual(types(run(detector, .2, {...road, resisting: true})), ['resisting'])
  const plaza = pursuitRoadObservation(109, -130, 0, 0)
  assert.equal(plaza.spillover, true)
  detector.reset()
  assert.deepEqual(types(run(detector, 1.25, {...road, ...plaza, speed: 9})), ['sidewalk-driving', 'spillover'])
})

test('contacts and observed actions have individual impact floors and repeat limits', () => {
  const detector = new PursuitOffenses()
  assert.equal(detector.report('traffic-impact', 2.4), null)
  assert.equal(detector.report('traffic-impact'), null)
  assert.equal(detector.report('property-impact', Number.POSITIVE_INFINITY), null)
  assert.equal(detector.report('traffic-impact', 2.5).kind, 'traffic-impact')
  assert.equal(detector.report('traffic-impact', 13), null)
  assert.deepEqual(detector.report('officer-impact', 3), {kind: 'officer-impact', heat: 1.2, minor: false})
  assert.equal(detector.report('vehicle-taking', undefined, true), null)
  for (const kind of ['vehicle-taking', 'shoplifting', 'vandalism']) assert.equal(detector.report(kind).kind, kind)
  run(detector, 3, {...road, driving: false})
  assert.equal(detector.report('traffic-impact', 13).kind, 'traffic-impact')
})
