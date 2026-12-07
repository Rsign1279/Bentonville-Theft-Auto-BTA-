import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import RAPIER from '@dimforge/rapier3d-compat'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export {WorldMotion} from './src/world/worldMotion'",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'shared-rapier',
    setup(build) {
      build.onResolve({filter: /^@dimforge\/rapier3d-compat$/}, () => ({
        path: import.meta.resolve('@dimforge/rapier3d-compat'), external: true,
      }))
    },
  }],
})
const {WorldMotion} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
await RAPIER.init()

function sweepFixture(t, obstacles) {
  const world = new RAPIER.World({x: 0, y: 0, z: 0})
  t.after(() => world.free())
  for (const {x, z, width, depth} of obstacles) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, .8, depth / 2).setTranslation(x, .8, z))
  }
  world.step()
  const motion = new WorldMotion(world)
  return kind => motion.vehicleFraction({kind, yaw: 0}, 0, 0, -5, 0, 0, 5)
}

test('a Wagon reaches a thin fence before the older sedan and the shorter Sprint', t => {
  const sweep = sweepFixture(t, [{x: 0, z: 0, width: 8, depth: .08}])
  const wagon = sweep('Wagon'), sedan = sweep('Courier'), sprint = sweep('Sprint')
  assert.ok(wagon > 0 && wagon < sedan && sedan < sprint && sprint < 1)
  assert.equal(sweep('Patrol'), sedan)
})

test('a Wagon cannot sweep through a gap that clears the smaller Sprint', t => {
  const sweep = sweepFixture(t, [
    {x: -1.56, z: 0, width: 1, depth: 1},
    {x: 1.56, z: 0, width: 1, depth: 1},
  ])
  assert.ok(sweep('Wagon') < 1)
  assert.equal(sweep('Sprint'), 1)
  assert.equal(sweep('Courier'), 1)
})
