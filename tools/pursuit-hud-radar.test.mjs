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

function fixture(t) {
  const operations = []
  const window = globalThis.window
  const Path2D = globalThis.Path2D
  globalThis.window = { devicePixelRatio: 1, matchMedia: () => ({ matches: true }) }
  globalThis.Path2D = class { moveTo() {} lineTo() {} }
  t.after(() => {
    if (window === undefined) delete globalThis.window
    else globalThis.window = window
    if (Path2D === undefined) delete globalThis.Path2D
    else globalThis.Path2D = Path2D
  })
  const context = new Proxy({}, {
    get(target, key) { return target[key] ?? ((...args) => operations.push([key, ...args])) },
    set(target, key, value) { target[key] = value; operations.push([key, value]); return true },
  })
  const canvas = { clientWidth: 144, clientHeight: 144, width: 144, height: 144, getContext: () => context }
  const radar = new Radar(canvas)
  return { radar, operations, state: { x: 5, z: 33, yaw: Math.PI / 2, stars: 3, target: null }, radius: 71 }
}

test('search paints a clipped world-space area and stops immediately when sight returns', t => {
  const { radar, operations, state, radius } = fixture(t)
  const search = { x: 33, z: 4, radius: 62, progress: .15 }
  const searching = { ...state, pursuit: { phase: 'searching', search } }
  radar.render(searching, null, 0)
  const scale = radius / 120
  const center = radarOffset(search.x - state.x, search.z - state.z, state.yaw, scale)
  const arc = operations.findIndex(([name, x, y, size]) =>
    name === 'arc' && x === center.x && y === center.y && size === search.radius * scale)
  assert.ok(arc > operations.findIndex(([name]) => name === 'clip'), 'the search tint is confined to the clipped radar')
  const outline = operations.slice(arc).filter(([name]) => name === 'setLineDash' || name === 'strokeStyle').slice(0, 3)
  assert.deepEqual(outline, [['setLineDash', [6, 3]], ['strokeStyle', '#15272c'], ['strokeStyle', '#99caff']])
  assert.equal(radar.lastFrame.searchArea, true)

  const paints = operations.length
  radar.render({ ...searching, pursuit: { phase: 'searching', search: { ...search, progress: .75 } } }, null, 1000)
  assert.equal(operations.length, paints, 'progress meter changes do not repaint a static map')

  radar.render({ ...searching, pursuit: { phase: 'pursuit', search } }, null, 1000)
  assert.equal(radar.lastFrame.searchArea, false)
  assert.ok(!operations.slice(paints).some(([name, color]) => name === 'strokeStyle' && color === '#99caff'))
})

test('live pursuit cones follow supplied range and angle while blind patrols keep contact markers', t => {
  const { radar, operations, state, radius } = fixture(t)
  const patrol = { x: 20, z: 18, yaw: .5, range: 56, halfAngle: .67 }
  radar.render({ ...state, police: [patrol, { x: 21, z: 18, yaw: 0, range: 0 }] }, null, 0)
  assert.equal(radar.lastFrame.police, 2)
  assert.equal(radar.lastFrame.cones, 1)
  const arc = operations.find(([name, , , r]) => name === 'arc' && r === patrol.range * radius / 120)
  assert.ok(arc, 'cone radius matches its world-space sight range')
  assert.ok(Math.abs(arc[5] - arc[4] - 2 * patrol.halfAngle) < 1e-12, 'cone spans its stated angle')
})

test('the aircraft and open beam stay separate as the spotlight moves or closes', t => {
  const { radar, operations, state, radius } = fixture(t)
  const air = { x: 24, z: 49 }, beam = { x: 40, z: 24, radius: 27 }
  const support = { ...state, pursuit: {
    phase: 'pursuit', air, beam, roadblock: { x: 60, z: 23 },
  } }
  radar.render(support, null, 0)
  const scale = radius / 120
  const marker = radarOffset(air.x - state.x, air.z - state.z, state.yaw, scale)
  const center = radarOffset(beam.x - state.x, beam.z - state.z, state.yaw, scale)
  assert.equal(radar.lastFrame.air, true)
  assert.equal(radar.lastFrame.beam, true)
  assert.equal(radar.lastFrame.roadblock, true)
  assert.ok(operations.some(([name, x, y, r]) => name === 'arc' && x === marker.x && y === marker.y && r === 5))
  const beamArc = operations.findIndex(([name, x, y, r]) => name === 'arc' && x === center.x && y === center.y && r === beam.radius * scale)
  assert.ok(beamArc >= 0, 'the projected beam is centered on the ground target')
  const outline = operations.slice(beamArc).filter(([name]) => name === 'setLineDash' || name === 'strokeStyle').slice(0, 3)
  assert.deepEqual(outline, [['setLineDash', [2, 3]], ['strokeStyle', '#15272c'], ['strokeStyle', '#f9d99c']])
  assert.ok(operations.some(([name, , , width, height]) => name === 'strokeRect' && width === 12 && height === 6))

  radar.render({ ...support, pursuit: { ...support.pursuit, air: { ...air, radius: 37 }, beam: undefined } }, null, 100)
  assert.equal(radar.lastFrame.air, true, 'closing the beam preserves the aircraft marker')
  assert.equal(radar.lastFrame.beam, false, 'a radius on an older aircraft point never paints a beam')

  const farAir = { x: 480, z: 510 }
  const farMark = radarAnchor(radarOffset(farAir.x - state.x, farAir.z - state.z, state.yaw, scale), radius - 8)
  const paints = operations.length
  radar.render({ ...support, pursuit: { ...support.pursuit, roadblock: { x: 500, z: 500 }, air: farAir, beam: { ...farAir, radius: 27 } } }, null, 200)
  assert.equal(radar.lastFrame.air, true)
  assert.ok(operations.slice(paints).some(([name, x, y, r]) => name === 'arc' && x === farMark.x && y === farMark.y && r === 5))
  assert.equal(radar.lastFrame.beam, false)
  assert.equal(radar.lastFrame.roadblock, false)

  radar.render({ ...support, stars: 0 }, null, 300)
  assert.equal(radar.lastFrame.air, false)
  assert.equal(radar.lastFrame.beam, false)
  assert.equal(radar.lastFrame.roadblock, false)
})
