import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export {Scene} from 'three'
    export {streetProps, nearestStreetProp, StreetMischiefView} from './src/world/streetMischiefView'
    export {campusAt, campusList} from './src/world/campuses'
    export {buildingNear, landmarks, roadDistance} from './src/world/mapData'
    export {WorldMotion} from './src/world/worldMotion'
    export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics'
  `, resolveDir: process.cwd()},
  bundle: true, write: false, platform: 'node', format: 'esm',
})
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64')
const {Scene, streetProps, nearestStreetProp, StreetMischiefView, campusAt, campusList,
  buildingNear, landmarks, roadDistance, WorldMotion, RemasterVehiclePhysics} = await import(moduleUrl)

const prop = id => streetProps.find(entry => entry.id === id)
const eye = (x, z) => ({position: {x, z}})

function makeView() {
  const priorDocument = globalThis.document
  globalThis.document = {createElement: () => ({getContext: () => ({fillRect() {}, strokeRect() {}, fillText() {}})})}
  try {
    const scene = new Scene()
    return {scene, view: new StreetMischiefView(scene, () => 0)}
  } finally {
    if (priorDocument === undefined) delete globalThis.document
    else globalThis.document = priorDocument
  }
}

test('authored props and fictional kiosks stay off the road and outside landmarks and safe zones', () => {
  const addresses = [...campusList.map(campus => campus.center), ...landmarks]
  const ids = new Set()
  for (const site of streetProps) {
    assert.ok(!ids.has(site.id), site.id)
    ids.add(site.id)
    assert.equal(campusAt(site.x, site.z), null, site.id)
    assert.ok(!buildingNear(site.x, site.z, 6), site.id)
    assert.ok(roadDistance(site.x, site.z) >= 2, site.id)
    assert.ok(addresses.every(address => Math.hypot(site.x - address.x, site.z - address.z) > 140), site.id)
  }
  assert.equal(streetProps.filter(site => site.kind === 'blaster').length, 3)
  assert.deepEqual(streetProps.filter(site => site.kind === 'shop').map(site => [site.name, site.value]), [
    ['Thimblefern Paper Cart', 4], ['Buttonpine Pocket Goods', 7],
  ])
})

test('a used fixture is unavailable for interaction and leaves the shop standing without stock', () => {
  const used = new Set()
  const shop = prop('west-paper-cart')
  const {view} = makeView()
  const stock = view.root.children[4]
  assert.equal(nearestStreetProp(shop.x, shop.z + 2, used), shop)
  assert.equal(nearestStreetProp(shop.x, shop.z + 2.5, used), null)
  view.update(eye(shop.x, shop.z), true, used, 0)
  assert.equal(stock.count, 1)
  used.add(shop.id)
  view.update(eye(shop.x, shop.z), true, used, .1)
  assert.equal(nearestStreetProp(shop.x, shop.z, used), null)
  assert.equal(stock.count, 0)
  assert.equal(view.root.children[3].count, 1)
})

test('distant benchmark scenes and interiors add no prop draws, while a pulse is independently visible and pooled', () => {
  const {scene, view} = makeView()
  const pulse = scene.getObjectByName('Prism Wave')
  const used = new Set()
  const camera = eye(7, 33)
  view.update(camera, true, used, 0)
  assert.equal(view.root.visible, false)
  assert.equal(pulse.visible, false)
  view.emitPulse({x: 7, z: 33, yaw: 0}, {x: 7, z: 42}, 1)
  view.update(camera, true, used, 1.1)
  assert.equal(view.root.visible, false)
  assert.equal(pulse.visible, true)
  assert.ok(pulse.position.z > 34 && pulse.position.z < 42)
  view.update(camera, false, used, 1.2)
  assert.equal(pulse.visible, false)
  view.update(camera, true, used, 1.5)
  assert.equal(pulse.visible, false)
})

test('the original bench blocker moves with the settled bench and restores on a journal reset', async () => {
  const {view} = makeView(), used = new Set()
  const bench = prop('west-bench')
  const physics = await RemasterVehiclePhysics.boot({obstacles: []})
  view.attachCollisions(physics)
  const motion = new WorldMotion(physics.queryWorld)
  const path = () => motion.moveActor(bench.x - 3, 0, bench.z, bench.x + 3, 0, bench.z)
  const upright = {...path()}
  assert.equal(upright.blocked, true)
  view.topple(bench.id, 2)
  used.add(bench.id)
  view.update(eye(bench.x, bench.z), true, used, 2.1)
  view.update(eye(0, 0), true, used, 2.5)
  view.update(eye(bench.x, bench.z), true, used, 2.6)
  const tipped = {...path()}
  assert.equal(tipped.blocked, true)
  assert.ok(tipped.x > upright.x + .35, {tipped, upright})
  view.reset(new Set())
  assert.ok(Math.abs(path().x - upright.x) < .01)
})

test('the moving bench changes its Rapier clearance before it settles and reset stops the motion', async () => {
  const {view} = makeView()
  const bench = prop('west-bench')
  const eyeAtBench = eye(bench.x, bench.z)
  const physics = await RemasterVehiclePhysics.boot({obstacles: []})
  view.attachCollisions(physics)
  const motion = new WorldMotion(physics.queryWorld)
  const stop = () => motion.moveActor(bench.x - 3, 0, bench.z, bench.x + 3, 0, bench.z).x
  const upright = stop()

  view.topple(bench.id, 10)
  view.update(eyeAtBench, true, new Set([bench.id]), 10.18)
  assert.ok(stop() > upright + .1, 'the blocker follows the bench during its tip')

  view.reset()
  view.update(eyeAtBench, true, new Set(), 10.8)
  assert.ok(Math.abs(stop() - upright) < .01, 'reset reconciles and cancels an in-flight tip')
})
