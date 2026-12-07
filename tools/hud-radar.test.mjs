import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: 'export { Radar, radarOffset, radarAnchor } from "./src/ui/radar"',
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const { Radar, radarOffset, radarAnchor } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)

function fixture(t, reduced = false, observeSize = false) {
  const operations = []
  const originals = { window: globalThis.window, Path2D: globalThis.Path2D, ResizeObserver: globalThis.ResizeObserver }
  let resize
  globalThis.window = { devicePixelRatio: 3, matchMedia: () => ({ matches: reduced }) }
  globalThis.Path2D = class { moveTo() {} lineTo() {} }
  if (observeSize) {
    globalThis.ResizeObserver = class {
      constructor(callback) { resize = (width, height) => callback([{ contentRect: { width, height } }]) }
      observe() {}
    }
  } else delete globalThis.ResizeObserver
  t.after(() => {
    for (const [name, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
  })
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop]
      return (...args) => operations.push([prop, ...args])
    },
    set(target, prop, value) {
      target[prop] = value
      operations.push([prop, value])
      return true
    },
  })
  const canvas = { clientWidth: 144, clientHeight: 144, width: 0, height: 0, getContext: () => ctx }
  const state = {
    x: 5, z: 33, yaw: Math.PI, heading: Math.PI, stars: 0,
    missions: [{ x: 16, z: 38 }], target: { x: 200, z: -200 },
    players: [{ x: 1, z: 26 }],
  }
  return { operations, canvas, radar: new Radar(canvas), state, resize }
}

test('radar points ahead at all four bearings and edge hints stay on the round rim', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const { x, y } = radarOffset(Math.sin(yaw) * 10, Math.cos(yaw) * 10, yaw, 2)
    assert.ok(Math.abs(x) < 1e-8)
    assert.ok(Math.abs(y + 20) < 1e-8)
  }
  const limit = radarAnchor({ x: 36, y: -48 }, 10)
  assert.deepEqual(limit, { x: 6, y: -8 })
  assert.deepEqual(radarAnchor({ x: 2, y: 3 }, 10), { x: 2, y: 3 })
})

test('radar draws existing roads and positions, clips to a circle, and skips unchanged frames', t => {
  const { radar, operations, canvas, state } = fixture(t)
  radar.render(state, { x: 22, z: 42 }, 0)
  assert.equal(canvas.width, 288)
  assert.ok(operations.some(([op, x, y, radius]) => op === 'arc' && x === 0 && y === 0 && radius === 71))
  assert.ok(operations.some(([op]) => op === 'clip'))
  assert.ok(operations.some(([op, color]) => op === 'fillStyle' && color === '#73e1cb'), 'online dots are drawn')
  const frame = radar.lastFrame
  assert.ok(frame.roads > 0 && frame.shops > 0 && frame.pois > 0)
  assert.equal(frame.missions, 2)
  assert.equal(frame.police, 0)
  const count = operations.length
  radar.render({ ...state }, { x: 22, z: 42 }, 500)
  assert.equal(operations.length, count)
  canvas.clientWidth = canvas.clientHeight = 95
  radar.render(state, { x: 22, z: 42 }, 500)
  assert.equal(canvas.width, 190)
  assert.ok(operations.length > count)
})

test('nearby police paint two colored phases and search cones only while wanted', t => {
  const { radar, operations, state } = fixture(t)
  state.police = [
    { x: 22, z: 38, yaw: Math.PI / 2 },
    { x: 30, z: 58, yaw: Math.PI, foot: true },
    { x: 800, z: 37, yaw: Math.PI },
  ]
  radar.render(state, null, 0)
  assert.equal(radar.lastFrame.police, 0)
  state.stars = 2
  radar.render(state, null, 0)
  assert.equal(radar.lastFrame.police, 2)
  assert.equal(radar.lastFrame.cones, 2)
  assert.ok(operations.some(([op, color]) => op === 'fillStyle' && color === '#6eafff'))
  assert.ok(operations.some(([op, alpha]) => op === 'globalAlpha' && alpha === .19))
  const end = operations.length
  radar.render(state, null, 500)
  assert.ok(operations.slice(end).some(([op, color]) => op === 'fillStyle' && color === '#ff817d'))
  state.stars = 0
  radar.render(state, null, 500)
  assert.equal(radar.lastFrame.police, 0)
  assert.equal(radar.lastFrame.cones, 0)
})

test('waypoint ring remains outside the active mission marker at a shared map pin', t => {
  const { radar, operations, state } = fixture(t)
  radar.render(state, state.target, 0)
  const ring = operations.findIndex(([op, , , radius]) => op === 'arc' && radius === 8.15)
  assert.ok(ring >= 0)
  const [, x, y, radius] = operations[ring]
  assert.ok(operations.slice(ring).some(([op, color]) => op === 'strokeStyle' && color === '#85dfd5'))
  assert.ok(operations.slice(ring).some(([op, px, py]) => op === 'moveTo' && px === x && py === y - 6.3))
  assert.ok(Math.hypot(x, y) + radius + 1.65 < 71, 'the dark outline clears the circular clip')
})

test('ResizeObserver avoids repeated layout reads and updates canvas dimensions', t => {
  const { radar, operations, canvas, state, resize } = fixture(t, false, true)
  let reads = 0
  for (const name of ['clientWidth', 'clientHeight']) {
    Object.defineProperty(canvas, name, { get() { reads++; return 144 } })
  }
  radar.render(state, null, 0)
  assert.equal(reads, 2, 'start with the current dimensions before observation arrives')
  radar.render({ ...state, x: state.x + 5 }, null, 500)
  assert.equal(reads, 2, 'moving frames reuse the known size')
  resize(133.5, 80)
  radar.render(state, null, 500)
  assert.equal(reads, 2)
  assert.equal(canvas.width, 267)
  assert.equal(canvas.height, 160)
  assert.ok(operations.some(([op, x, y, radius]) => op === 'arc' && x === 0 && y === 0 && radius === 39))
})

test('reduced motion keeps wanted blips and cones visible without flashing', t => {
  const { radar, operations, state } = fixture(t, true)
  state.stars = 2
  state.police = [{ x: 22, z: 38, yaw: 0 }]
  radar.render(state, null, 0)
  const count = operations.length
  radar.render(state, null, 500)
  assert.equal(operations.length, count)
  assert.equal(radar.lastFrame.cones, 1)
  assert.equal(radar.lastFrame.police, 1)
})
