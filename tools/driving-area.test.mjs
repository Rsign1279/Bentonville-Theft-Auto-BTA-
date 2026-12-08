import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import RAPIER from '@dimforge/rapier3d-compat'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export { RemasterVehiclePhysics } from './src/entities/remasterVehiclePhysics'
      export { Vehicle } from './src/entities/vehicle'
      export { WorldMotion } from './src/world/worldMotion'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'shared-rapier',
    setup(build) {
      build.onResolve({ filter: /^@dimforge\/rapier3d-compat$/ }, () => ({
        path: import.meta.resolve('@dimforge/rapier3d-compat'), external: true,
      }))
    },
  }],
})
const { RemasterVehiclePhysics, Vehicle, WorldMotion } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64')
)

const drive = { throttle: 1, brake: 0, steer: 0, handbrake: false }
const idle = { ...drive, throttle: 0 }
const step = 1 / 60

test('a thin distant wall stays visible to queries and stops a fast car after driving across areas', async t => {
  const rig = await RemasterVehiclePhysics.boot({ obstacles: [{ x: 0, z: 103, w: 16, d: .10 }] })
  t.after(() => rig.dispose())
  const motion = new WorldMotion(rig.queryWorld)
  const car = new Vehicle(0).place('Sprint', 0, 0, 0)
  assert.ok(rig.mount(car))
  assert.ok(motion.sightBlocked(0, 1.4, 94, 0, 1.4, 112), 'remote world sight already sees the wall')
  let impact = 0, speed = 0
  for (let frame = 0; frame < 720 && impact === 0; frame++) {
    impact = rig.step(step, drive).wall
    speed = Math.max(speed, car.speed)
  }
  assert.ok(speed > 24 && car.z > 95 && car.z < 101.5 && impact > 4, `Peak speed ${speed}, stopping z ${car.z}, impact ${impact}`)
  assert.ok(motion.sightBlocked(0, 1.4, 94, 0, 1.4, 112))
})

test('moving furniture and replacing mission obstacles update both collision worlds', async t => {
  const rig = await RemasterVehiclePhysics.boot({ obstacles: [] })
  t.after(() => rig.dispose())
  const motion = new WorldMotion(rig.queryWorld)
  const car = new Vehicle(1).place('Patrol', 0, 0, 0)
  assert.ok(rig.mount(car))
  const fixture = rig.addStreetFixture({ x: 8, y: 2, z: .12 }, { x: 0, y: 1, z: 9 }, { x: 0, y: 0, z: 0, w: 1 })
  rig.refreshStreetFixtures()
  rig.step(step, idle)
  assert.ok(motion.sightBlocked(0, 1.4, 5, 0, 1.4, 14))
  fixture.setTranslation({ x: 15, y: 1, z: 9 })
  rig.refreshStreetFixtures()
  rig.step(step, idle)
  assert.equal(motion.sightBlocked(0, 1.4, 5, 0, 1.4, 14), false)

  rig.setExtraObstacles([{ x: 0, z: 22, w: 8, d: .10, height: 3 }])
  rig.step(step, idle)
  assert.ok(motion.sightBlocked(0, 1.4, 15, 0, 1.4, 25))
  let impact = 0
  for (let frame = 0; frame < 360 && impact === 0; frame++) impact = rig.step(step, drive).wall
  assert.ok(car.z > 15 && car.z < 20.5 && impact > 4, `Stopping z ${car.z}, impact ${impact}`)

  rig.setExtraObstacles([])
  rig.step(step, idle)
  assert.equal(motion.sightBlocked(0, 1.4, 15, 0, 1.4, 25), false)
  for (let frame = 0; frame < 240 && car.z < 33; frame++) rig.step(step, drive)
  assert.ok(car.z >= 33, `replacement and moved furniture must vacate the track, reached ${car.z}`)
})
