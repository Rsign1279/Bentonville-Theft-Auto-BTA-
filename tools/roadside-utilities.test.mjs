import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Scene} from 'three';
      export {Fabric} from './src/world/props';
      export {SolidWorld} from './src/world/solidWorld';
      export {drawRegionalRoadFurnishings} from './src/world/regionalStreetDetail';
      export * from './src/world/roadsideUtilities'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {Scene, Fabric, SolidWorld, drawRegionalRoadFurnishings, drawPavingUtilities, drawRoadsideUtilities} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)

function fabricFor(t, software) {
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
  const solids = new SolidWorld()
  return {fabric: new Fabric(new Scene(), software, solids), solids}
}

const road = (width, canPlace = () => true) => ({a: {x: 510, z: 600}, b: {x: 1100, z: 600}, name: 'Tiger Boulevard',
  width, kind: 'street', speed: width >= 12 ? 21 : 11, pointDistance: (_x, z) => Math.abs(z - 600) - width / 2, canPlace})

const parts = fabric => [...fabric.chunks.values()].flatMap(chunk => [...chunk.items, ...chunk.detail, ...chunk.mid])

function assertVerge(segment, items) {
  assert.ok(items.length > 0)
  for (const {m, b} of items) {
    assert.ok(m.every(Number.isFinite))
    const halfWidth = (Math.abs(m[0]) + Math.abs(m[4]) + (b.shape === 'face' ? 0 : Math.abs(m[8]))) / 2
    const halfDepth = (Math.abs(m[2]) + Math.abs(m[6]) + (b.shape === 'face' ? 0 : Math.abs(m[10]))) / 2
    assert.ok(m[12] - halfWidth > segment.a.x && m[12] + halfWidth < segment.b.x, 'leave room at intersections')
    assert.ok(segment.pointDistance(m[12], m[14]) - halfDepth > 1.7, 'leave the entire sidewalk clear')
  }
}

for (const software of [true, false]) test(`extended roadside structures keep verges and flush roadway details separate (${software ? 'software' : 'hardware'})`, t => {
  const {fabric, solids} = fabricFor(t, software)
  const local = road(9)
  drawRegionalRoadFurnishings(fabric, [local], software)
  assertVerge(local, parts(fabric))
  assert.ok(fabric.buckets.has('post/paint'), 'hydrant bodies are visible')
  assert.ok(solids.counts.cylinders > 0 && solids.counts.boxes > 0, 'furniture uses solid geometry')
  assert.equal(fabric.tier, 'items')

  const asphalt = new Fabric(new Scene(), software, new SolidWorld())
  drawPavingUtilities(asphalt, [road(18)], software)
  assert.ok(parts(asphalt).length > 0)
  assert.ok(parts(asphalt).every(({m}) => m[13] + Math.abs(m[5]) / 2 < .09), 'covers stay flush')
  assert.deepEqual(asphalt.solids.counts, {boxes: 0, cylinders: 0, meshes: 0, driveable: 0}, 'nothing blocks the lane')
})

test('utility poles stay solid beside the road and cables sag out of traffic', t => {
  const {fabric, solids} = fabricFor(t, true)
  const arterial = road(18, x => x < 730 || x > 850)
  drawRoadsideUtilities(fabric, [arterial], true)
  const items = parts(fabric)
  assertVerge(arterial, items)
  const posts = items.filter(({b}) => b.shape === 'taper')
  const cables = items.filter(({b}) => b.shape === 'box')
  assert.ok(cables.length >= 3)
  assert.equal(solids.counts.cylinders, posts.length)
  assert.equal(solids.counts.boxes, 0)
  assert.ok(posts.every(({m}) => arterial.canPlace(m[12], m[14])))
  assert.ok(cables.every(({m}) => arterial.canPlace(m[12], m[14]) && m[13] - Math.abs(m[5]) / 2 > 5.8))
  assert.ok(Math.min(...cables.map(({m}) => m[13])) < Math.min(...posts.map(({m}) => m[13] * 2)) - .7, 'lowest wire visibly sags')
})
