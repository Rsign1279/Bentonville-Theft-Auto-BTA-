import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {Box3, Group, Object3D, Vector3} from 'three'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {roomIds, spaces} from './src/world/interiors'
      export {interiorFinishes, interiorHeight, addInteriorBatches} from './src/world/interiorDetails'
      export {mainInteriorDetails} from './src/world/interiorDetailMain'
      export {civicInteriorDetails} from './src/world/interiorDetailCivic'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {roomIds, spaces, interiorFinishes, interiorHeight, addInteriorBatches, mainInteriorDetails, civicInteriorDetails} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

test('every enterable room has a finish and its own fixtures, within the existing shell', () => {
  assert.equal(roomIds.length, 15)
  assert.deepEqual(Object.keys(interiorFinishes).sort(), [...roomIds].sort())
  const matrix = new Object3D()
  const unit = new Box3(new Vector3(-.5, -.5, -.5), new Vector3(.5, .5, .5))
  for (const room of roomIds) {
    const {w, d} = spaces[room]
    const h = interiorHeight(room)
    const main = mainInteriorDetails(room, w, d, h)
    const civic = civicInteriorDetails(room, w, d, h)
    assert.notEqual(main.length > 0, civic.length > 0, `${room} is furnished by one catalog`)
    const details = [...main, ...civic]
    assert.ok(new Set(details.map(part => part[0])).size >= 2, `${room} includes shaped details`)
    const shell = new Box3(new Vector3(-w / 2 - .004, -.004, -d / 2 - .004),
      new Vector3(w / 2 + .004, h + .004, d / 2 + .004))
    for (const [shape, x, y, z, width, height, depth, tint, yaw = 0, pitch = 0, roll = 0] of details) {
      assert.ok(['box', 'bevel', 'round', 'cylinder'].includes(shape))
      assert.ok([x, y, z, width, height, depth, yaw, pitch, roll].every(Number.isFinite))
      assert.ok(width > 0 && height > 0 && depth > 0)
      assert.ok(Number.isInteger(tint) && tint >= 0 && tint <= 0xffffff)
      matrix.position.set(x, y, z)
      matrix.scale.set(width, height, depth)
      matrix.rotation.set(pitch, yaw, roll, 'YXZ')
      matrix.updateMatrix()
      assert.ok(shell.containsBox(unit.clone().applyMatrix4(matrix.matrix)),
        `${room} ${shape} at ${x}, ${y}, ${z} stays inside the shell`)
    }
  }
})

test('room details share a single instanced mesh for each shape that is used', () => {
  const group = new Group()
  addInteriorBatches(group, [
    ['box', 0, .1, 0, .1, .1, .1, 0x111111], ['box', 1, .1, 0, .1, .1, .1, 0x222222],
    ['bevel', 0, .1, 1, .1, .1, .1, 0x333333], ['cylinder', 1, .1, 1, .1, .1, .1, 0x444444],
  ])
  assert.ok(group.children.every(mesh => mesh.isInstancedMesh && mesh.instanceColor))
  assert.deepEqual(group.children.map(mesh => mesh.count), [2, 1, 1])
})
