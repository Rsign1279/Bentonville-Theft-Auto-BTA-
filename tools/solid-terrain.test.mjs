import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export {default as Rapier} from '@dimforge/rapier3d-compat'
      export {DodecahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry,
        Raycaster, SphereGeometry, Vector3} from 'three'
      export {SolidWorld} from './src/world/solidWorld'
      export {WalkableSurface} from './src/world/walkableSurface'
      export {WorldMotion} from './src/world/worldMotion'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {
  Rapier, DodecahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry,
  Raycaster, SphereGeometry, Vector3, SolidWorld, WalkableSurface, WorldMotion,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
await Rapier.init()

function installed(solids, check) {
  const world = new Rapier.World({x: 0, y: -9.81, z: 0})
  const support = new Map()
  try {
    solids.install(world, (collider, driveable) => support.set(collider.handle, driveable))
    world.step()
    check(world, support)
  } finally {
    world.free()
  }
}

function downward(world, x, z, y = 70) {
  const hit = world.castRayAndGetNormal(new Rapier.Ray({x, y, z}, {x: 0, y: -1, z: 0}), 100, true)
  return hit && {height: y - hit.timeOfImpact, collider: hit.collider}
}

function near(actual, expected, description, tolerance = .0005) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${description}: expected ${expected}, got ${actual}`)
}

test('transformed hill and mountain contact the same triangles the renderer shows', () => {
  const shapes = [
    {geometry: new SphereGeometry(.5, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2),
      transform: new Matrix4().makeRotationY(.53).scale(new Vector3(21, 14, 11)).setPosition(32, -1, -32),
      samples: [[30.8, -31.7], [32.2, -33.4], [34.6, -29.1], [36.3, -33.3]]},
    {geometry: new DodecahedronGeometry(.59),
      transform: new Matrix4().makeRotationX(.14).multiply(new Matrix4().makeRotationY(.67))
        .scale(new Vector3(35, 28, 21)).setPosition(-71, 2.3, 32),
      samples: [[-72.9, 30.4], [-70.4, 30.2], [-68.6, 33.1], [-63.3, 33.8]]},
  ]
  assert.ok(shapes[0].geometry.index, 'hill uses indexed triangles')
  assert.equal(shapes[1].geometry.index, null, 'mountain uses nonindexed triangles')
  const solids = new SolidWorld()
  const material = new MeshBasicMaterial()
  try {
    for (const shape of shapes) solids.terrainGeometry(shape.geometry, shape.transform)
    installed(solids, (world, support) => {
      assert.deepEqual(solids.counts, {boxes: 0, cylinders: 0, meshes: 2, driveable: 2})
      for (const {geometry, transform, samples} of shapes) {
        const visible = new Mesh(geometry, material)
        visible.matrixAutoUpdate = false
        visible.matrix.copy(transform)
        visible.updateMatrixWorld(true)
        for (const [x, z] of samples) {
          const ray = new Raycaster(new Vector3(x, 70, z), new Vector3(0, -1, 0))
          const [renderedHit] = ray.intersectObject(visible, false)
          assert.ok(renderedHit, 'sample must be on the visible terrain')
          const physicsHit = downward(world, x, z)
          assert.ok(physicsHit, 'same sample must contact Rapier terrain')
          assert.equal(support.get(physicsHit.collider.handle), true)
          near(physicsHit.height, renderedHit.point.y, 'Rapier contact matches raised art')
          near(solids.height(x, z), renderedHit.point.y, 'walking support matches raised art')
        }
      }
      assert.equal(downward(world, 76, 32), null, 'space beyond the terrain is clear')
      assert.equal(solids.height(76, 32, -.09), -.09)
    })
  } finally {
    for (const {geometry} of shapes) geometry.dispose()
    material.dispose()
  }
})

test('finite ground and an elevated deck preserve the same gap and support levels', () => {
  const ground = new PlaneGeometry(10, 10).rotateX(-Math.PI / 2)
  const solids = new SolidWorld()
  try {
    solids.terrainGeometry(ground, new Matrix4().makeTranslation(-7, -.09, 0))
    solids.terrainGeometry(ground, new Matrix4().makeTranslation(7, -.09, 0))
    solids.boxAt(-7, 2, 0, 4, .4, 2, Math.PI / 4, true)
    installed(solids, (world, support) => {
      assert.equal(downward(world, 0, 0), null, 'ground does not seal the open channel')
      assert.equal(downward(world, 12.2, 0), null, 'finite ground does not extend past the boundary')
      assert.equal(solids.height(0, 0, -3), -3)
      const deck = downward(world, -7, 0)
      const beneath = downward(world, -7, 0, 1.6)
      near(deck.height, 2.2, 'deck above the terrain')
      near(beneath.height, -.09, 'terrain beneath the deck remains reachable')
      near(solids.height(-7, 0), deck.height, 'highest valid support')
      near(solids.height(-7, 0, -Infinity, 1.6), beneath.height, 'headroom excludes the deck overhead')
      assert.equal(support.get(deck.collider.handle), true)
      assert.equal(support.get(beneath.collider.handle), true)
    })
  } finally {
    ground.dispose()
  }
})

test('walkable paving below a deck supports the player without snapping to the deck', () => {
  const walkable = new WalkableSurface()
  const solids = new SolidWorld()
  walkable.add(-416, -1315.85, 2.57, 3.9, .287)
  walkable.add(-416, -1315.85, 3.50, 4.2, .11)
  solids.boxAt(-416, .247, -1315.85, 2.57, .08, 3.9, 0, true)
  const height = ceiling => solids.height(-416, -1315.85, walkable.height(-416, -1315.85, ceiling), ceiling)
  near(height(undefined), .287, 'a player on the deck uses its top')
  near(height(.16), .11, 'a player below the deck uses the lower paving')
  near(height(.08), -.09, 'a ceiling below both patches keeps the underlying floor')
})

test('a rotated thin fence blocks a walking capsule and camera without filling the aisle', () => {
  const solids = new SolidWorld()
  const yaw = Math.PI / 6
  const x = 13, z = -7
  const width = .12, height = 1.4, depth = 6
  solids.boxAt(x, height / 2, z, width, height, depth, yaw)
  const point = (across, along = 0) => ({
    x: x + across * Math.cos(yaw) + along * Math.sin(yaw),
    z: z - across * Math.sin(yaw) + along * Math.cos(yaw),
  })
  const perpendicular = (p) => (p.x - x) * Math.cos(yaw) - (p.z - z) * Math.sin(yaw)
  installed(solids, (world, support) => {
    const movement = new WorldMotion(world)
    const start = point(-4), end = point(4), lowerFace = -width / 2
    const walking = movement.moveActor(start.x, 0, start.z, end.x, 0, end.z)
    assert.equal(walking.blocked, true)
    assert.ok(perpendicular(walking) < lowerFace - .29 && perpendicular(walking) > lowerFace - .38,
      'walking sweeps to the fence and keeps capsule clearance')
    assert.ok(movement.canStand(walking.x, walking.y, walking.z))
    const fraction = movement.cameraFraction(start.x, 1.1, start.z, end.x, 1.1, end.z)
    assert.ok(fraction > .4 && 8 * fraction - 4 < lowerFace - .19,
      'camera boom ends on the safe side of the visible fence')
    const rail = downward(world, x, z)
    near(rail.height, height, 'fence geometry has the authored height')
    assert.equal(support.get(rail.collider.handle), false)
    assert.equal(solids.height(x, z, -.09), -.09, 'fence must not become a walking surface')
    const aisleStart = point(-4, 4), aisleEnd = point(4, 4)
    assert.equal(movement.cameraFraction(aisleStart.x, 1.1, aisleStart.z, aisleEnd.x, 1.1, aisleEnd.z), 1)
  })
})
