import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {PerspectiveCamera, Scene} from 'three'
export {registerRegionalTree, installRegionalTreeModels} from './src/world/regionalTreeModels'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {PerspectiveCamera, Scene, registerRegionalTree, installRegionalTreeModels} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)

function look(camera, x, y, z) {
  camera.lookAt(x, y, z)
  camera.updateMatrixWorld()
}

test('Ultra trees stay bounded and swap back to the existing town models after an exterior view', t => {
  const previous = globalThis.document
  const context = new Proxy({}, {get: () => () => undefined})
  globalThis.document = {createElement: () => ({getContext: () => context})}
  t.after(() => {
    if (previous) globalThis.document = previous
    else delete globalThis.document
  })
  const scene = new Scene()
  const species = ['oak', 'maple', 'shortleaf pine', 'flowering dogwood']
  for (let i = 0; i < 90; i++) {
    registerRegionalTree(scene, {x: (i % 8 - 3.5) * 2.5, z: -18 - i * .18, height: 10 + i * .01,
      spread: 3, species: species[i % 4], tint: 0x64824f, bark: 0x74624d, seed: i / 90})
  }
  const update = installRegionalTreeModels(scene)
  const camera = new PerspectiveCamera(67, 16 / 9, .1, 220)
  camera.position.set(0, 3, 0)
  look(camera, 0, 5, -40)
  assert.equal(update(camera, false, 0), undefined)
  assert.equal(scene.children.length, 0, 'the existing tiers allocate no refined geometry')

  const mask = update(camera, true, 10)
  assert.equal(mask.size, 28)
  const [leaves, wood] = scene.children
  assert.equal(scene.children.length, 2)
  assert.equal(leaves.visible, true)
  assert.equal(wood.visible, true)
  assert.ok(leaves.count <= 28 * 63)
  assert.ok(wood.count <= 28 * 18)
  assert.equal(leaves.castShadow, true)
  assert.ok(leaves.customDepthMaterial.map)
  assert.equal(update(camera, true, 11), mask, 'wind leaves the fallback selection intact')

  look(camera, 0, 4, 70)
  assert.equal(update(camera, true, 12), undefined, 'objects behind the driver return to ordinary streaming')
  assert.equal(leaves.visible, false)
  assert.equal(wood.visible, false)
  look(camera, 0, 4, -70)
  assert.equal(update(camera, true, 13).size, 28)
  assert.equal(update(camera, false, 14), undefined, 'an interior or preset switch clears the alternate geometry')
  assert.equal(leaves.visible, false)
  assert.equal(scene.children.length, 2)
})
