import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import RAPIER from '@dimforge/rapier3d-compat'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {RegionalWater, northLake} from './src/systems/regionalWater';
      export {waterBodies, waterMargin} from './src/systems/waterBodies';
      export {waterGeometry, waterMeshOrigin} from './src/world/waterSurfaces';
      export {WorldMotion} from './src/world/worldMotion';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'shared-rapier',
    setup(build) {
      build.onResolve({filter: /^@dimforge\/rapier3d-compat$/}, () =>
        ({path: import.meta.resolve('@dimforge/rapier3d-compat'), external: true}))
    },
  }],
})
const {RegionalWater, northLake, WorldMotion, waterBodies, waterMargin, waterGeometry, waterMeshOrigin} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
await RAPIER.init()

const still = {forward: 0, side: 0, vertical: 0}

function sweepWith(t, boxes, bed) {
  const world = new RAPIER.World({x: 0, y: -9.81, z: 0})
  t.after(() => world.free())
  for (const [x, y, z, width, height, depth] of boxes) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, y, z))
  }
  if (bed) {
    const geometry = waterGeometry(bed, true, true)
    const origin = waterMeshOrigin(bed)
    world.createCollider(RAPIER.ColliderDesc.trimesh(geometry.attributes.position.array, new Uint32Array(geometry.index.array))
      .setTranslation(origin.x, 0, origin.z))
    geometry.dispose()
  }
  world.step()
  const scene = new WorldMotion(world)
  return (x, y, z, toX, toY, toZ) => scene.swimFraction(x, y, z, toX, toY, toZ, [])
}

function advance(water, seconds, controls, sweep) {
  for (let frame = 0; frame < seconds * 60; frame++) {
    const exit = water.step(1 / 60, controls, 0, 0, 0, undefined, sweep)
    if (exit) return exit
  }
}

test('a diagonal stroke reaches a thin wall and continues along its face', t => {
  const {x, z} = northLake
  const sweep = sweepWith(t, [[x, .1, z, .065, 2.6, 30]])
  const water = new RegionalWater()
  assert.ok(water.enterShore(x - 1.5, z, 0))
  advance(water, 3, {forward: 1, side: 1, vertical: 0}, sweep)
  assert.ok(water.pose.x < x - .29 && water.pose.x > x - .34, 'swimmer reaches the face while keeping body clearance')
  assert.ok(water.pose.z > z + 4, `blocked strokes continue along the wall, traveled ${water.pose.z - z} m`)
  advance(water, 2, {forward: 0, side: -1, vertical: 0}, sweep)
  assert.ok(water.pose.x < x - 3.5, 'swimmer can push away from contact')
})

test('an underwater swimmer stays below a deck and surfaces in the opening', t => {
  const {x, z} = northLake
  const sweep = sweepWith(t, [[x, -.27, z, 2, .08, 7]])
  const water = new RegionalWater()
  assert.ok(water.enterShore(x, z, 0))
  water.pose.y = -1.4
  advance(water, 2, {...still, vertical: 1}, sweep)
  assert.ok(water.pose.y < -.62 && water.pose.y > -.67, 'ascent reaches but never passes the bottom of the deck')
  assert.ok(water.submerged)
  advance(water, 2, {...still, side: 1, vertical: 1}, sweep)
  assert.ok(water.pose.x > x + 2)
  assert.equal(water.pose.y, northLake.surface)
  assert.equal(water.submerged, false)
})

test('walking out at a shallow bank cannot skip a solid just beyond the lip', t => {
  const {x, z, radiusX} = northLake
  const edge = x + radiusX
  const sweep = sweepWith(t, [[edge + .4, .7, z, .055, 1.6, 16]])
  const water = new RegionalWater()
  assert.ok(water.enterShore(edge - .13, z, 0))
  assert.equal(advance(water, 3, {...still, side: 1}, sweep), undefined)
  assert.equal(water.mode, 'swim')
  assert.ok(water.pose.x < edge)
  const dry = advance(water, 3, {...still, side: 1}, () => 1)
  assert.ok(dry.x > edge)
})

test('the Coler wader follows the sloping triangle bed and reaches the dry bank', t => {
  const body = waterBodies.colerCreek
  const sweep = sweepWith(t, [], body)
  const water = new RegionalWater()
  assert.ok(water.enterShore(-1080, 1041, 0))
  const dry = advance(water, 5, {...still, forward: 1}, sweep)
  assert.ok(dry && waterMargin(body, dry.x, dry.z) < -.22)
  assert.equal(water.mode, null)
})
