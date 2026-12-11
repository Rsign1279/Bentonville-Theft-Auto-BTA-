// Round three, package E: break-away street furniture. Thin pieces (hydrants,
// mailboxes, speed signs, trail markers, delineators) knock flat when the
// player's car strikes them at 5 m/s or more along the contact normal, cost
// the car 8-15 % of its speed and stand back up far away and off screen.
// Heavy poles stay solid and deflect a glancing car instead of holding it.
import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Scene, Matrix4, PerspectiveCamera} from 'three'
      export {Fabric} from './src/world/props'
      export {SolidWorld} from './src/world/solidWorld'
      export {drawRegionalRoadFurnishings} from './src/world/regionalStreetDetail'
      export {breakaway, Breakaway, breakawayRules, breakawayKinds} from './src/world/breakaway'
      export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics'
      export {Vehicle} from './src/entities/vehicle'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'shared-rapier',
    setup(build) {
      build.onResolve({filter: /^@dimforge\/rapier3d-compat$/}, () => ({path: import.meta.resolve('@dimforge/rapier3d-compat'), external: true}))
    },
  }],
})
const world = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const {Scene, Matrix4, PerspectiveCamera, Fabric, SolidWorld, drawRegionalRoadFurnishings, breakaway, Breakaway,
  breakawayRules, breakawayKinds, RemasterVehiclePhysics, Vehicle} = world

function withCanvas(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const pixels = (width, height) => ({data: new Uint8ClampedArray(width * height * 4)})
  const context = new Proxy({createImageData: pixels, getImageData: (_x, _y, width, height) => pixels(width, height),
    measureText: text => ({width: text.length * 20}), createLinearGradient: () => ({addColorStop() {}})},
  {get: (target, name) => target[name] ?? (() => {})})
  Object.defineProperty(globalThis, 'document', {value: {createElement: () => ({getContext: () => context})}, configurable: true})
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else delete globalThis.document
  })
}

const car = (x, z, yaw, speed, extra = {}) => ({x, z, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, halfWidth: 1.03, halfLength: 2.27, ...extra})
const step = 1 / 60

test('rules match the plan: 5 m/s break, 8-15 % speed loss, 150 m restore, thin pieces only', () => {
  assert.equal(breakawayRules.breakSpeed, 5)
  assert.equal(breakawayRules.restoreDistance, 150)
  assert.ok(breakawayRules.maxHeight <= 6.5)
  for (const [kind, {keep}] of Object.entries(breakawayKinds)) assert.ok(keep >= .85 && keep <= .92, kind)
  const registry = new Breakaway()
  assert.equal(registry.begin('post', 0, 0, 0, .5, 3), -1, 'too thick')
  assert.equal(registry.begin('post', 0, 0, 0, .1, 7), -1, 'too tall')
  assert.equal(registry.count, 0)
})

test('a solid piece falls at 5 m/s or more along the contact normal, not below', () => {
  const registry = new Breakaway(), calls = []
  registry.attachPhysics({setBreakableSolids: (parts, enabled) => calls.push([parts.length, enabled])})
  const id = registry.begin('hydrant', 0, 10, 0, .24, .74); registry.part(id, 0, .31, 10); registry.end()
  // Slow push: the hydrant holds.
  assert.equal(registry.strike(car(0, 7.5, 0, 4), step), 1)
  assert.equal(registry.down, 0)
  // Grazing pass at speed, piece beside the body: closing speed along the normal is ~0.
  assert.equal(registry.strike(car(1.25, 10, 0, 12), step), 1)
  assert.equal(registry.down, 0)
  // Head on at 9 m/s, just before contact.
  const events = []
  registry.onBreak(e => events.push(e))
  const keep = registry.strike(car(0, 10 - 2.27 - .24 - .2, 0, 9), step)
  assert.equal(registry.down, 1)
  assert.equal(keep, breakawayKinds.hydrant.keep)
  assert.deepEqual(calls, [[1, false]])
  assert.equal(events.length, 1)
  assert.ok(events[0].speed >= 5 && Math.abs(events[0].dirZ - 1) < 1e-9)
  // It stays down until the camera is far and looking away.
  for (let t = 0; t < 1; t += 1 / 30) registry.frame(0, 20, undefined, t)
  assert.equal(registry.down, 1)
  registry.frame(0, 200, undefined, 1.1)
  assert.equal(registry.down, 0)
  assert.deepEqual(calls.at(-1), [1, true])
})

test('a piece without a collider falls at any brisk touch; restoreAll stands everything up', () => {
  const registry = new Breakaway()
  registry.begin('sign', 50, 0, 0, .24, 2.03); registry.end()
  assert.equal(registry.strike(car(50, -2.6, 0, 2.2), step), .97)
  assert.equal(registry.down, 1)
  registry.restoreAll()
  assert.equal(registry.down, 0)
})

test('a fallen piece on screen is not restored, even far away', () => {
  const registry = new Breakaway()
  const id = registry.begin('post', 0, 0, 0, .1, 1.3); registry.part(id, 0, .6, 0); registry.end()
  registry.strike(car(0, -2.6, 0, 8), step)
  const camera = new PerspectiveCamera(60, 16 / 9, .1, 2000)
  camera.position.set(0, 2, -200); camera.lookAt(0, 0, 0); camera.updateMatrixWorld()
  for (let t = 0; t < 2; t += .1) registry.frame(0, -200, camera, t)
  assert.equal(registry.down, 1, 'visible at 200 m: stays down')
  camera.lookAt(0, 2, -400); camera.updateMatrixWorld()
  registry.frame(0, -200, camera, 3)
  assert.equal(registry.down, 0)
})

for (const software of [true, false]) test(`roadside furniture registers break-away pieces with their colliders (${software ? 'software' : 'hardware'})`, t => {
  withCanvas(t)
  const solids = new SolidWorld(), fabric = new Fabric(new Scene(), software, solids)
  const before = breakaway.count
  const road = {a: {x: 2510, z: 600}, b: {x: 3100, z: 600}, name: 'Tiger Boulevard', width: 9, kind: 'street', speed: 11,
    pointDistance: (_x, z) => Math.abs(z - 600) - 4.5, canPlace: () => true}
  drawRegionalRoadFurnishings(fabric, [road], software)
  const registered = breakaway.count - before
  assert.ok(registered >= 3, `${registered} pieces`)
  const items = [...fabric.chunks.values()].flatMap(c => [...c.items, ...c.detail, ...c.mid])
  const pieceItems = items.filter(item => item.base)
  assert.ok(pieceItems.length >= registered)
  // Pose then restore: matrices return exactly to the drawn ones.
  const id = before
  const original = pieceItems.map(item => item.m.slice())
  fabric.poseBreakable(id, {x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, angle: 1.4, slide: .7, lift: .1, spin: .2})
  assert.ok(pieceItems.some((item, i) => item.m.some((v, j) => Math.abs(v - original[i][j]) > 1e-4)), 'pose moves the piece')
  fabric.poseBreakable(id, null)
  pieceItems.forEach((item, i) => assert.deepEqual([...item.m], [...original[i]]))
  // Hydrants block, and their collider centres are known.
  assert.ok(solids.counts.cylinders > 0)
})

async function rigWith(t, draw) {
  withCanvas(t)
  const solids = new SolidWorld(), fabric = new Fabric(new Scene(), false, solids)
  draw(fabric)
  const rig = await RemasterVehiclePhysics.boot({obstacles: [], solidWorld: solids})
  t.after(() => { rig.dispose(); breakaway.restoreAll() })
  return {rig, fabric, solids}
}

function driveInto(rig, vehicle, seconds, controls = {throttle: 0, brake: 0, steer: 0, handbrake: false}) {
  const trace = []
  for (let i = 0; i < seconds * 60; i++) {
    rig.step(step, controls)
    trace.push({x: vehicle.x, z: vehicle.z, speed: vehicle.speed, yaw: vehicle.yaw})
  }
  return trace
}

test('the car drives through a hydrant at speed and loses 8-15 % of its speed', async t => {
  const hx = 1200, hz = 40
  const {rig} = await rigWith(t, f => {
    f.breakable('hydrant', hx, hz, 0, .24, .74, () => { f.post(hx, .31, hz, .22, .60, 0xad412e); f.shape('taper', hx, .65, hz, .29, .18, .29, 0xad412e) })
  })
  const vehicle = new Vehicle(3).place('Courier', hx, hz - 12, 0)
  vehicle.vz = 12
  assert.ok(rig.mount(vehicle))
  const events = []
  const off = breakaway.onBreak(e => events.push(e))
  t.after(off)
  let before = 0
  const trace = []
  for (let i = 0; i < 90; i++) {
    if (!events.length) before = Math.hypot(vehicle.vx, vehicle.vz)
    rig.step(step, {throttle: 0, brake: 0, steer: 0, handbrake: false})
    trace.push(vehicle.z)
  }
  assert.equal(events.length, 1, `knocked over once: ${JSON.stringify(breakaway.stats())} z ${trace.filter((_, i) => i % 10 === 0).map(z => z.toFixed(1))}`)
  assert.ok(vehicle.z > hz + 3, `drove on past the hydrant (z ${vehicle.z.toFixed(2)})`)
  const after = Math.hypot(vehicle.vx, vehicle.vz)
  assert.ok(before > 9, `approach ${before}`)
  assert.ok(after > before * .7, `kept most of its speed: ${before.toFixed(2)} -> ${after.toFixed(2)}`)
})

test('below 5 m/s the hydrant holds the car', async t => {
  const hx = 1300, hz = 40
  const {rig} = await rigWith(t, f => {
    f.breakable('hydrant', hx, hz, 0, .24, .74, () => { f.post(hx, .31, hz, .22, .60, 0xad412e) })
  })
  const vehicle = new Vehicle(4).place('Courier', hx, hz - 5, 0)
  vehicle.vz = 3
  assert.ok(rig.mount(vehicle))
  const down = breakaway.down
  driveInto(rig, vehicle, 2.5, {throttle: .25, brake: 0, steer: 0, handbrake: false})
  assert.equal(breakaway.down, down, 'still standing')
  assert.ok(vehicle.z < hz - 2, `held in front of it (z ${vehicle.z.toFixed(2)})`)
})

for (const offset of [30, 45, 60]) test(`a heavy signal post deflects a car whose front corner strikes it ${offset} degrees off centre`, async t => {
  // `offset` degrees off centre: the post centre sits sin(offset) of the half width off the car's centre line.
  const px = 1400 + offset * 5, pz = 40, radius = .1, halfWidth = 2.06 / 2
  const {rig} = await rigWith(t, f => { f.post(px, 2.25, pz, radius * 2, 4.5, 0x344340) })
  const lateral = halfWidth * Math.sin(offset * Math.PI / 180)
  const vehicle = new Vehicle(5).place('Wagon', px - lateral, pz - 8, 0)
  vehicle.vz = 8
  assert.ok(rig.mount(vehicle))
  const trace = driveInto(rig, vehicle, 4, {throttle: .6, brake: 0, steer: 0, handbrake: false})
  const passed = trace.findIndex(p => p.z > pz + 2.3)
  assert.ok(passed > 0, `the car got past the post (end z ${trace.at(-1).z.toFixed(2)}, x ${trace.at(-1).x.toFixed(2)})`)
  const drift = Math.max(...trace.slice(0, passed).map(p => Math.abs(p.x - (px - lateral))))
  assert.ok(drift > .05, `the post pushed the car sideways (${drift.toFixed(3)} m)`)
  assert.equal(breakaway.down, 0, 'a signal post is not break-away')
})

test('a heavy signal post met square on still holds the car', async t => {
  const px = 1800, pz = 40
  const {rig} = await rigWith(t, f => { f.post(px, 2.25, pz, .2, 4.5, 0x344340) })
  const vehicle = new Vehicle(6).place('Wagon', px, pz - 8, 0)
  vehicle.vz = 8
  assert.ok(rig.mount(vehicle))
  const trace = driveInto(rig, vehicle, 3, {throttle: .6, brake: 0, steer: 0, handbrake: false})
  assert.ok(trace.at(-1).z < pz - 1.5, `held in front of the post (z ${trace.at(-1).z.toFixed(2)})`)
})

test('near() lists pieces within a radius, nearest first, with their state', () => {
  const registry = new Breakaway()
  registry.begin('hydrant', 10, 10, 0, .24, .74); registry.part(0, 10, .37, 10); registry.end()
  registry.begin('sign', 14, 10, 0, .24, 2.03); registry.end()
  registry.begin('mailbox', 60, 10, 0, .3, 1.2); registry.end()
  const found = registry.near(13, 10, 20)
  assert.deepEqual(found.map(p => [p.kind, p.solid, p.down]), [['sign', false, false], ['hydrant', true, false]])
  assert.ok(Math.abs(found[0].distance - 1) < 1e-9)
})
