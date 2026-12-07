import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {InteriorNavigation} from './src/world/interiorNavigation'
      export {interiorSolids} from './src/world/interiorPlan'
      export {regionalVenues} from './src/world/regionalVenues'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {InteriorNavigation, interiorSolids, regionalVenues} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

function assertClear({x, z}, rectangles, clearance = .08) {
  for (const obstacle of rectangles) {
    const [minX, maxX, minZ, maxZ] = obstacle
    assert.ok(x <= minX - clearance || x >= maxX + clearance ||
      z <= minZ - clearance || z >= maxZ + clearance, `(${x}, ${z}) remains inside ${obstacle}`)
  }
}

test('a saved point inside overlapping furniture resolves to a nearby untangled position', () => {
  const furniture = [[-2, 1, -.4, 2], [-.4, 2, -2, 1]]
  const navigation = new InteriorNavigation(10, 8, furniture)
  const result = {...navigation.move(0, 0, 0, 0)}
  assertClear(result, furniture)
  assert.ok(Math.hypot(result.x, result.z) < .8, 'use the open corner near the original position')
  assert.deepEqual(navigation.recover(result.x, result.z), result)
})

test('an older Tiger Gym save remains clear of rebuilt partitions and within its room', () => {
  const {w, d} = regionalVenues.tigerGym
  const solids = interiorSolids('tigerGym')
  const navigation = new InteriorNavigation(w, d, solids)
  const saved = {x: 12.58, z: -11.82}
  const result = {...navigation.recover(saved.x, saved.z)}
  assertClear(result, solids)
  assert.ok(Math.abs(result.x) <= w / 2 - .48)
  assert.ok(Math.abs(result.z) <= d / 2 - .48)
  assert.ok(Math.hypot(result.x - saved.x, result.z - saved.z) < 1.5)
  assert.deepEqual(navigation.move(result.x, result.z, result.x, result.z), result)
})

test('furniture against an outside wall cannot push the player past the room boundary', () => {
  const furniture = [[4.25, 5.35, -.7, .7]]
  const navigation = new InteriorNavigation(10, 8, furniture)
  const result = {...navigation.recover(5.12, 0)}
  assertClear(result, furniture)
  assert.ok(Math.abs(result.x) <= 5 - .48)
  assert.equal(result.z, 0)

  const atWall = navigation.move(0, 2, 50, 2)
  assert.ok(atWall.x > 4.4 && atWall.x <= 5 - .48)
  assert.equal(atWall.z, 2)
})

test('player and camera stay on the near side of a thin partition while a clear aisle stays open', () => {
  const wall = [.03, .065, -.8, .8]
  const navigation = new InteriorNavigation(10, 8, [wall])
  const blocked = navigation.move(-2, 0, 2, 0)
  assert.ok(blocked.x > -2, 'approach the partition during the movement')
  assertClear(blocked, [wall])
  assert.ok(blocked.x < wall[0], 'avoid tunneling through the partition')
  const cameraTravel = navigation.clipCamera(-2, 0, 2, 0)
  assert.ok(cameraTravel > 0 && cameraTravel < .5)
  assert.ok(-2 + cameraTravel * 4 < wall[0])

  assert.deepEqual(navigation.move(-2, 1.4, 2, 1.4), {x: 2, z: 1.4})
  assert.equal(navigation.clipCamera(-2, 1.4, 2, 1.4), 1)
})
