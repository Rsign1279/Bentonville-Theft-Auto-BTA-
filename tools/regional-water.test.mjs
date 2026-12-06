import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { Fog, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export * from './src/systems/regionalWater';
      export * from './src/world/regionalWaterView';
      export { buildingNear, roadDistance } from './src/world/mapData';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { RegionalWater, RegionalWaterView, buildingNear, lakeBottom, lakeRadius, lakeTerrainGeometry,
  lakeWave, northLake, northLakeLaunch, northLakeVisible, roadDistance } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const neutral = { forward: 0, side: 0, vertical: 0 }
const run = (water, seconds, fps, controls = neutral, yaw = Math.PI, windX = 0, windZ = 0) => {
  for (let i = 0; i < seconds * fps; i++) water.step(1 / fps, controls, yaw, windX, windZ)
}
const launch = mode => {
  const water = new RegionalWater()
  assert.ok(water.enter(mode, northLakeLaunch.x, northLakeLaunch.z))
  return water
}

test('recreation starts at a clear marked lakeside launch and returns to dry land', () => {
  const { x, z } = northLakeLaunch
  const water = new RegionalWater()
  assert.ok(roadDistance(x, z) > .3)
  assert.equal(buildingNear(x, z, 1, 1), false)
  assert.ok(lakeRadius(x, z) > 1)
  assert.equal(water.leave(), null)
  assert.equal(water.enter('swim', 7, 33), false)
  assert.equal(water.enter('kayak', x + 8, z), false)
  assert.equal(water.enter('scuba', x, z), true)
  assert.equal(water.enter('kayak', x, z), false)
  assert.ok(lakeRadius(water.pose.x, water.pose.z) < .95)
  assert.deepEqual(water.leave(), northLakeLaunch)
  assert.equal(water.mode, null)
  assert.equal(water.submerged, false)
})

test('swim and kayak movement stays consistent at 30, 60, and 144 render frames per second', () => {
  for (const mode of ['swim', 'kayak']) {
    const results = [30, 60, 144].map(fps => {
      const water = launch(mode)
      run(water, 2, fps, { ...neutral, forward: .85, side: .22 })
      run(water, 4, fps, { ...neutral, forward: .63, side: -.15 }, -1, 5, 2)
      run(water, 2, fps)
      return { ...water.pose }
    })
    for (const result of results.slice(1)) {
      assert.ok(Math.hypot(result.x - results[0].x, result.z - results[0].z) < .04)
      assert.ok(Math.abs(result.speed - results[0].speed) < .005)
      assert.ok(Math.abs(result.yaw - results[0].yaw) < .005)
    }
  }
})

test('shore bounds retain tangential movement and resolve severe weather and dropped frames', () => {
  const water = launch('kayak')
  run(water, 12, 60, { ...neutral, forward: -1 }, Math.PI, 0, 24)
  const boundary = { ...water.pose }
  assert.ok(lakeRadius(boundary.x, boundary.z) <= .962001)
  assert.ok(boundary.speed < .2)
  run(water, 3, 60, { ...neutral, side: .9 }, Math.PI, 14, 22)
  assert.ok(Math.abs(water.pose.x - boundary.x) > .7)
  water.step(15, { forward: Infinity, side: NaN, vertical: 10 }, Infinity, -Infinity, 1500)
  assert.ok(Object.values(water.pose).every(Number.isFinite))
  assert.ok(lakeRadius(water.pose.x, water.pose.z) <= .962001)
})

test('diving keeps a floor clearance, can move in three dimensions and returns to the surface', () => {
  const water = launch('scuba')
  run(water, 14, 60, { forward: 1, side: 0, vertical: -1 })
  assert.ok(water.submerged)
  assert.ok(water.pose.y < -3)
  assert.ok(water.pose.y >= lakeBottom(water.pose.x, water.pose.z) + .739)
  const depth = water.pose.y
  const x = water.pose.x
  run(water, 2, 60, { forward: 0, side: 1, vertical: 1 })
  assert.ok(water.pose.x < x - 3)
  assert.ok(water.pose.y > depth + 2)
  run(water, 8, 60, { ...neutral, vertical: 1 })
  assert.equal(water.pose.y, northLake.surface)
  assert.equal(water.submerged, false)
})

test('regional wind drives kayak drift and leaves swimming control stable', () => {
  const calm = launch('kayak'), breezy = launch('kayak'), swimmer = launch('swim')
  run(calm, 12, 60)
  run(breezy, 12, 60, neutral, Math.PI, 10, -6)
  run(swimmer, 12, 60, neutral, Math.PI, 10, -6)
  assert.ok(breezy.pose.x > calm.pose.x + 4)
  assert.ok(breezy.pose.z < calm.pose.z - 2.5)
  assert.equal(swimmer.pose.x, calm.pose.x)
  assert.equal(swimmer.pose.z, calm.pose.z)
  assert.equal(lakeWave(northLakeLaunch.x, northLakeLaunch.z, 0), 0)
  assert.ok(Math.abs(lakeWave(calm.pose.x, calm.pose.z, 40)) < .098)
})

test('the lens exposes a real terrain opening while retaining the visible lake bed', () => {
  const scene = new Scene()
  const water = launch('scuba')
  const camera = new PerspectiveCamera(65, 16 / 9, .05, 1350)
  const view = new RegionalWaterView(scene)
  view.camera(camera, water, 12, 1, Math.PI, .19, true, 1 / 60)
  view.update(camera, water, 12, 1, 0, 0, true, false)
  scene.updateMatrixWorld(true)
  assert.equal(view.root.visible, true)
  assert.ok(camera.position.y > northLake.surface)
  const [bed, surface] = view.root.children
  const down = new Raycaster(new Vector3(northLake.x, 2, northLake.z), new Vector3(0, -1, 0))
  assert.equal(down.intersectObject(bed).length > 0, true)
  assert.equal(down.intersectObject(surface).length > 0, true)
  assert.ok(lakeTerrainGeometry().index.count < 235)
  const ground = bed.clone()
  ground.geometry = lakeTerrainGeometry()
  ground.position.set(0, -.09, 0)
  ground.rotation.x = -Math.PI / 2
  ground.updateMatrixWorld(true)
  assert.equal(down.intersectObject(ground).length, 0)
  down.ray.origin.x += northLake.radiusX + 1
  assert.equal(down.intersectObject(ground).length > 0, true)
  assert.ok(surface.material.transparent)
  assert.equal(surface.material.depthWrite, false)
})

test('day, night, storms and software use bounded layers and restore scene fog', () => {
  const scene = new Scene()
  const water = launch('scuba')
  const camera = new PerspectiveCamera()
  const view = new RegionalWaterView(scene)
  scene.fog = new Fog(0xabcdea, 100, 1000)
  const original = scene.fog
  run(water, 2, 60, { forward: .7, side: 0, vertical: -1 })
  view.camera(camera, water, 27, 1, Math.PI, .15, true, 1 / 60)
  assert.ok(camera.position.y < northLake.surface - .18)
  view.update(camera, water, 27, 1, 0, .17, true, false)
  const visible = () => view.root.children.filter(node => node.visible)
  assert.ok(visible().length <= 6)
  view.render(camera, () => assert.notEqual(scene.fog, original))
  assert.equal(scene.fog, original)
  assert.throws(() => view.render(camera, () => { throw new Error('draw failed') }), /draw failed/)
  assert.equal(scene.fog, original)
  view.update(camera, water, 27, 1, 1, .95, true, true)
  assert.ok(visible().length <= 5)
  assert.equal(visible().filter(node => node.isInstancedMesh).some(node => node.count === 9), true)
  for (const [x, z] of [[0, 0], [100, 105], [6000, 6000]]) {
    camera.position.set(x, 2, z)
    view.update(camera, water, 27, 1, 1, .95, true, true)
    assert.equal(view.root.visible, false)
    assert.equal(northLakeVisible(x, z), false)
  }
  view.update(camera, water, 27, 1, 0, 0, false, false)
  assert.equal(view.root.visible, false)
})
