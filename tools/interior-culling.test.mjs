import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {Color, Group, Matrix4, PerspectiveCamera} from 'three'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export {addInteriorBatches} from './src/world/interiorDetails'",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {addInteriorBatches} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const furnishings = Array.from({length: 14}, (_, index) => {
  const x = index % 2 ? 1 : -1
  const z = (index % 2 ? 1 : -1) * (5 + Math.floor(index / 2))
  return ['box', x, 1, z, .5 + index / 16, 1, .75, 0x254060 + index * 0x070501]
})
furnishings.push(['box', 20, 1, 0, 1, 1, 1, 0xf1d83b])

function roomGroup() {
  const group = new Group()
  group.position.set(6200, 0, 6200)
  group.updateMatrixWorld()
  return group
}

function checkInstances(mesh, expected) {
  assert.equal(mesh.count, expected.length)
  const matrix = new Matrix4()
  const color = new Color()
  for (const [index, [, x, y, z, w, h, d, tint]] of expected.entries()) {
    mesh.getMatrixAt(index, matrix)
    mesh.getColorAt(index, color)
    assert.deepEqual(matrix.elements, new Matrix4().makeScale(w, h, d).setPosition(x, y, z).elements)
    assert.equal(color.getHex(), tint)
  }
}

test('software room batches restore the correct transforms and colors across camera turns', () => {
  const group = roomGroup()
  const update = addInteriorBatches(group, furnishings, true)
  assert.equal(typeof update, 'function')
  const [batch] = group.children
  const camera = new PerspectiveCamera(45, 1, .1, 100)
  const pointCamera = (x, z) => {
    camera.lookAt(camera.position.x + x, camera.position.y, camera.position.z + z)
    camera.updateMatrixWorld()
    update(camera)
  }
  camera.position.copy(group.position)
  camera.position.y = 1
  const north = furnishings.filter(furnishing => furnishing[3] < 0)
  const south = furnishings.filter(furnishing => furnishing[3] > 0)

  pointCamera(0, -1)
  checkInstances(batch, north)
  camera.position.x += .08
  pointCamera(0, -1)
  checkInstances(batch, north)
  pointCamera(0, 1)
  checkInstances(batch, south)
  pointCamera(-1, 0)
  checkInstances(batch, [])
  pointCamera(1, 0)
  checkInstances(batch, [furnishings.at(-1)])
  pointCamera(0, -1)
  checkInstances(batch, north)
})

test('hardware room batches retain their original full instance data', () => {
  const group = roomGroup()
  const update = addInteriorBatches(group, furnishings, false)
  assert.equal(update, undefined)
  const [batch] = group.children
  assert.equal(batch.frustumCulled, true)
  checkInstances(batch, furnishings)
})
