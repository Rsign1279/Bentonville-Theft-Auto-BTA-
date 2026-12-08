import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const resolveDir = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {PerspectiveCamera, Scene} from 'three'
export {addGrassPatch, installRegionalGrass} from './src/world/regionalGrass'
export {drawRegionalTree} from './src/world/regionalVegetation'`,
    resolveDir,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {PerspectiveCamera, Scene, addGrassPatch, installRegionalGrass, drawRegionalTree} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)

test('native tree silhouettes vary without moving or resizing the solid trunk', () => {
  for (const software of [true, false]) {
    const treeParts = seed => {
      const parts = []
      const premium = []
      const fabric = {
        shape: (...args) => parts.push(args),
        bar: (...args) => premium.push(args),
        withPremiumDetail(draw) {
          if (!software) {
            const basis = this.shape;
            this.shape = (...args) => premium.push(args);
            try { draw(); } finally { this.shape = basis; }
          }
        },
      }
      drawRegionalTree(fabric, 600, 520, 8, 3.4, 0x607c50, seed, software)
      if (software || seed === .92) assert.equal(premium.length, 0)
      else assert.ok(premium.length >= 5 && premium.length <= 6)
      return parts
    }
    const [oak, maple, dogwood, pine] = [.12, .42, .52, .92].map(treeParts)
    for (const parts of [maple, dogwood, pine]) assert.deepEqual(parts[0], oak[0])
    assert.notEqual(oak[1][4], maple[1][4], 'maple and oak have different crown widths')
    assert.ok(dogwood[1][5] < maple[1][5], 'dogwood has a flatter crown than maple')
    assert.equal(pine[1][0], 'cone', 'a shortleaf pine tapers upward')
  }
})

test('grass stays outside water and streams in one bounded visual-only batch', () => {
  const water = new Scene()
  addGrassPatch(water, -416, -1490, 0, 2, .5, 0x668553)
  assert.equal(installRegionalGrass(water), undefined)

  const scene = new Scene()
  for (let i = 0; i < 150; i++) {
    addGrassPatch(scene, 726 + (i % 10) * .35, 457 + Math.floor(i / 10) * .72, i, 2, .8, 0x668553)
  }
  const update = installRegionalGrass(scene)
  const camera = new PerspectiveCamera(65, 1.6, .1, 220)
  camera.position.set(728, 4, 488)
  camera.lookAt(728, 0, 452)
  camera.updateMatrixWorld()
  update(3, camera, true, 76)
  assert.equal(scene.children.length, 1)
  const [grass] = scene.children
  assert.equal(grass.count, 104)
  assert.equal(grass.visible, true)
  assert.equal(grass.castShadow, false)

  camera.lookAt(728, 4, 540)
  camera.updateMatrixWorld()
  update(4, camera, true, 76)
  assert.equal(grass.visible, false, 'off-camera patches are culled')
  camera.lookAt(728, 0, 452)
  camera.updateMatrixWorld()
  update(5, camera, true, 76)
  assert.equal(grass.visible, true)
  update(6, camera, false, 76)
  assert.equal(grass.visible, false, 'interiors skip regional vegetation')
  update(7, camera, true, 0)
  assert.equal(grass.visible, false, 'the low tier skips grass blades')
})

test('nearby grass follows slopes at their sampled elevation and skips ledges', () => {
  const scene = new Scene()
  let samples = 0
  const groundAt = (x, z) => {samples++; return 26 + (x - 728) * .3 + (z - 450) * .4}
  addGrassPatch(scene, 728, 450, 0, 2, .8, 0x668553, groundAt)
  addGrassPatch(scene, 729, 450, 0, 2, .8, 0x668553, x => x >= 729 ? 26 : 22)
  addGrassPatch(scene, 729, 450, 0, 2, .8, 0x668553)
  const update = installRegionalGrass(scene)
  const camera = new PerspectiveCamera(65, 1.6, .1, 220)
  camera.position.set(728, 27, 457)
  camera.lookAt(728, 26, 450)
  camera.updateMatrixWorld()
  update(0, camera, true, 12)

  const [grass] = scene.children
  assert.equal(grass.count, 1, 'a distant grade or a cliff edge does not admit a clump')
  const [slopeX, slopeZ, elevation] = [1, 9, 13].map(index => grass.instanceMatrix.array[index])
  assert.ok(Math.abs(elevation - 26.005) < .001)
  assert.ok(Math.abs(slopeX - .6) < .001)
  assert.ok(Math.abs(slopeZ - .8) < .001)
  assert.equal(samples, 5, 'terrain is sampled only during placement')
})
