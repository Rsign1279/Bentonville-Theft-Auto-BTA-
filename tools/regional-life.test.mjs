import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { Scene } from 'three'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export * from './src/world/regionalLife';
      export { regionalLandmarks, transitStops } from './src/world/regionalPlaces';
      export { roadDistance, buildingNear } from './src/world/mapData';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const {
  activeTransit, boardTransit, buildingNear, RegionalLife, regionalLandmarks, roadDistance,
  transitClock, transitDeparture, transitPassenger, transitStops, wildlifePoses,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

test('Walton Link publishes repeatable station times including the next service day', () => {
  const [first] = transitStops
  assert.equal(transitClock(transitDeparture(5, first.id).leavesAt), '06:08')
  assert.equal(transitClock(transitDeparture(6.15, first.id).leavesAt), '08:08')
  assert.equal(transitClock(transitDeparture(22, first.id).leavesAt), '06:08')
  assert.equal(transitDeparture(22, first.id).minutes, 488)
  assert.equal(transitDeparture(3, first.id).boarding, false)
  assert.equal(transitDeparture(6, first.id).boarding, true)
  assert.equal(transitDeparture(5.999, first.id).boarding, false)
  assert.equal(transitDeparture(6 + 8 / 60, first.id).boarding, true)
  assert.equal(transitDeparture(6 + 8.1 / 60, first.id).boarding, false)
  assert.equal(transitDeparture(12, 'unknown'), undefined)
  assert.equal(transitDeparture(NaN, first.id), undefined)
  assert.deepEqual(activeTransit(2), [])
})

test('each stop offers a ride to the next stop and safe sidewalk arrivals', () => {
  for (const [index, stop] of transitStops.entries()) {
    const departure = transitDeparture(5, stop.id)
    const time = departure.leavesAt / 60 - 3 / 60
    const ride = boardTransit(time, stop.x, stop.z)
    assert.ok(ride)
    assert.equal(boardTransit(time, stop.x + 5.1, stop.z), undefined)
    assert.equal(boardTransit(3, stop.x, stop.z), undefined)
    const initial = transitPassenger(time, ride)
    const rolling = transitPassenger((ride.leavesAt + ride.arrivalAt) / 120, ride)
    assert.equal(initial.arrived, false)
    assert.equal(rolling.arrived, false)
    assert.ok(Math.hypot(initial.x - rolling.x, initial.z - rolling.z) > 10)
    const expected = transitStops[(index + 1) % transitStops.length]
    const final = transitPassenger(ride.arrivalAt / 60, ride)
    assert.equal(final.arrived, true)
    assert.equal(final.id, expected.id)
    assert.equal(buildingNear(final.x, final.z, 1.5), false)
    assert.ok(roadDistance(final.x, final.z) >= .15)
    assert.ok(regionalLandmarks.some(place => place.x === final.x && place.z === final.z))
  }
})

test('scheduled buses travel on existing roads throughout the day', () => {
  let maxActive = 0
  for (let minute = 360; minute < 1440; minute += .5) {
    const poses = activeTransit(minute / 60)
    maxActive = Math.max(maxActive, poses.length)
    for (const pose of poses) {
      assert.ok(Number.isFinite(pose.yaw))
      assert.ok(roadDistance(pose.x, pose.z) < -.2, `shuttle departed the lane at ${JSON.stringify(pose)}`)
    }
  }
  assert.equal(maxActive, 3)
})

test('wildlife is bounded, deterministic and culled outside habitats', () => {
  const kinds = (x, z, daylight) => {
    const rows = []
    wildlifePoses(7, x, z, daylight, (kind, pose) => rows.push([kind, pose]))
    return rows
  }
  const lake = kinds(-416, -1314, true)
  assert.deepEqual(lake, kinds(-416, -1314, true))
  assert.ok(lake.some(([kind]) => kind === 'fish'))
  assert.ok(lake.some(([kind]) => kind === 'birds'))
  assert.ok(lake.some(([kind]) => kind === 'deer'))
  assert.ok(kinds(-997, 1035, true).some(([kind]) => kind === 'squirrels'))
  assert.ok(kinds(-416, -1314, false).every(([kind]) => kind !== 'birds' && kind !== 'squirrels'))
  assert.deepEqual(kinds(7, 33, true), [])
})

test('regional props submit no draws in matched downtown, museum or indoor scenes', () => {
  const scene = new Scene()
  const life = new RegionalLife(scene)
  for (const [x, z] of [[7, 33], [14, 33], [201, -652], [6380, 6200]]) {
    life.update(14, 12, x, z, true)
    assert.deepEqual(life.stats, { buses: 0, stops: 0, wildlife: 0 })
    assert.equal(scene.children.filter(mesh => mesh.visible).length, 0)
  }
  life.update(6, 7, -371.2, 318, true)
  assert.equal(life.stats.buses, 1)
  assert.equal(life.stats.stops, 1)
  life.update(6, 7, -371.2, 318, false)
  assert.equal(scene.children.filter(mesh => mesh.visible).length, 0)
})
