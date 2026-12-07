import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import RAPIER from '@dimforge/rapier3d-compat'

const rapier = '@dimforge/rapier3d-compat'
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {WorldMotion} from './src/world/worldMotion'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'shared-rapier',
    setup(build) {
      build.onResolve({filter: /^@dimforge\/rapier3d-compat$/}, () => ({path: import.meta.resolve(rapier), external: true}))
    },
  }],
})
const {WorldMotion} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
await RAPIER.init()

function fixture(t, boxes) {
  const world = new RAPIER.World({x: 0, y: -9.81, z: 0})
  t.after(() => world.free())
  for (const [x, y, z, width, height, depth] of boxes) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, y, z))
  }
  world.step()
  return new WorldMotion(world)
}

const floor = [0, -.2, 0, 40, .4, 40]
const wall = [0, 1.5, 0, .04, 3, 12]
const parkedCar = {kind: 'Courier', active: true, x: 0, z: 0, yaw: 0, bodyHeight: 0, pitch: 0, roll: 0}

test('a fast capsule sweep reaches a thin wall without passing through it', t => {
  const motion = fixture(t, [floor, wall])
  const hit = motion.moveActor(-8, 0, 0, 8, 0, 0)
  assert.equal(hit.blocked, true)
  assert.ok(hit.x > -.4 && hit.x <= -.33, 'the actor reaches the near face with body clearance')
  assert.ok(Math.abs(hit.y) < .001 && Math.abs(hit.z) < .001)
  assert.equal(motion.canStand(hit.x, hit.y, hit.z), true)
  assert.equal(motion.canStand(0, 0, 0), false)
})

test('an angled sweep stops its inward component and slides along the wall', t => {
  const motion = fixture(t, [floor, wall])
  const slide = motion.moveActor(-4, 0, -2, 4, 0, 2)
  assert.equal(slide.blocked, true)
  assert.ok(slide.x > -.4 && slide.x <= -.33)
  assert.ok(Math.abs(slide.z - 2) < .03, 'tangential movement remains available')
  assert.equal(motion.canStand(slide.x, slide.y, slide.z), true)
})

test('a camera sweeps with height, clearing a low railing and stopping at a full wall', t => {
  const motion = fixture(t, [[0, .36, 0, .08, .72, 6], [2, 1.5, 0, .04, 3, 6]])
  assert.equal(motion.cameraFraction(-3, 1.4, 0, 1, 1.5, 0), 1)
  const low = motion.cameraFraction(-3, .48, 0, 1, .48, 0)
  assert.ok(low > .64 && low < .70, 'the camera stops just before the railing at its height')
  const high = motion.cameraFraction(-3, 1.4, 0, 4, 1.5, 0)
  assert.ok(high > .64 && high < .69, 'the raised camera still stops just before the full wall')
})

test('standing on the floor and moving away from a previous contact stay clear', t => {
  const motion = fixture(t, [floor, wall])
  assert.equal(motion.canStand(-2, 0, 0), true)
  assert.deepEqual(motion.moveActor(-2, 0, 0, -2, 0, 0), {x: -2, y: 0, z: 0, blocked: false})
  assert.equal(motion.cameraFraction(-2, 1.4, 0, -2, 1.4, 0), 1)
  const nearWall = {...motion.moveActor(-2, 0, 0, 2, 0, 0)}
  const retreat = motion.moveActor(nearWall.x, nearWall.y, nearWall.z, -2, 0, 0)
  assert.equal(retreat.blocked, false)
  assert.equal(retreat.x, -2)
})

test('vertical sweeps keep the actor between a floor and a low overhead surface', t => {
  const motion = fixture(t, [floor, [0, 2.4, 0, 4, .2, 4]])
  const jump = motion.moveActor(0, 0, 0, 0, 3, 0)
  assert.equal(jump.blocked, true)
  assert.ok(jump.y > .5 && jump.y < .58, 'the capsule reaches the underside without crossing')
  const fall = motion.moveActor(0, .30, 0, 0, -2, 0)
  assert.equal(fall.blocked, true)
  assert.ok(Math.abs(fall.y) < .02, 'the floor keeps the capsule at ground level')
  assert.equal(fall.x, 0)
  assert.equal(fall.z, 0)
})

test('walking and camera sweeps respect live vehicle height and ignore only the mounted car', t => {
  const motion = fixture(t, [floor])
  const own = {...parkedCar, x: -2}
  const other = {...parkedCar, x: 1.5}
  assert.equal(motion.cameraFraction(-4, .65, 0, 4, .65, 0, [own], own), 1)
  const beside = motion.cameraFraction(-4, .65, 0, 4, .65, 0, [own, other], own)
  assert.ok(beside > .5 && beside < .55, 'the lens clears the mounted car and stops at the next one')
  assert.equal(motion.cameraFraction(-4, 2, 0, 4, 2, 0, [own, other]), 1)
  const bike = {...parkedCar, kind: 'Bike'}
  assert.ok(motion.moveActor(-5, 0, 0, 5, 0, 0, [bike]).blocked)
  assert.equal(motion.moveActor(-5, 1.25, 0, 5, 1.25, 0, [bike]).blocked, false)
})

test('a parked car pivot that would sweep its corner through a thin pole is shortened', t => {
  const motion = fixture(t, [floor, [1.47, .5, 1.47, .074, 1, .074]])
  assert.equal(motion.vehicleFraction(parkedCar, -.02, 0, 0, 0, 0, 0), 1)
  assert.equal(motion.vehicleFraction({...parkedCar, yaw: Math.PI / 2}, -.02, 0, 0, 0, 0, 0), 1)
  const pivot = motion.vehicleFraction(parkedCar, 0, 0, 0, 0, 0, 0, Math.PI / 2)
  assert.ok(pivot > 0 && pivot < .7, 'the unobstructed endpoints still have a collision during the turn')
})
