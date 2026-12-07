import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import RAPIER from '@dimforge/rapier3d-compat'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export {WorldMotion} from './src/world/worldMotion'`,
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
const { WorldMotion } = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
await RAPIER.init()

test('actor and camera sweeps stop at the scooter casing while clearing a pedal bike', t => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  t.after(() => world.free())
  const motion = new WorldMotion(world)
  const bike = { kind: 'Bike', active: true, scooter: false, x: 0, z: 0, yaw: 0, bodyHeight: 0, pitch: 0, roll: 0 }
  const scooter = { ...bike, scooter: true }

  assert.equal(motion.cameraFraction(.36, .66, -1.4, .36, .66, 0, [bike]), 1)
  assert.ok(motion.cameraFraction(.36, .66, -1.4, .36, .66, 0, [scooter]) < 1)
  assert.equal(motion.moveActor(.49, 0, -1.4, .49, 0, 0, [bike]).blocked, false)
  assert.equal(motion.moveActor(.49, 0, -1.4, .49, 0, 0, [scooter]).blocked, true)
})
