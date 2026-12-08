import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { Matrix3, Matrix4, Vector3 } from 'three'

const { outputFiles: [bundle] } = await build({
  stdin: { contents: "export * from './src/core/facingBox'", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const { boxFacing, facingBoxGeometry, orientBox } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64')
)

test('each camera octant keeps its original box planes and their outward winding', () => {
  const geometry = facingBoxGeometry()
  const { position, normal } = geometry.attributes, indices = geometry.index.array
  assert.equal(indices.length, 18)
  const original = new Matrix4().makeRotationY(.61).scale(new Vector3(3, 2, .6)).setPosition(4, 6, 8)
  const inverse = original.clone().invert()
  const center = new Vector3().setFromMatrixPosition(original)
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const eye = new Vector3(x, y, z).multiplyScalar(8).applyMatrix4(original).sub(center)
    const instance = Float32Array.from(original.elements)
    orientBox(instance, 0, boxFacing(instance, eye.x, eye.y, eye.z))
    const oriented = new Matrix4().fromArray(instance)
    const angle = new Matrix3().getNormalMatrix(oriented)
    assert.ok(oriented.determinant() > 0)
    const planes = new Set()
    for (let first = 0; first < indices.length; first += 3) {
      const vertex = indices[first]
      const outward = new Vector3().fromBufferAttribute(normal, vertex).applyNormalMatrix(angle)
      assert.ok(outward.dot(eye) > 0, 'every submitted normal faces the intended camera octant')
      const points = Array.from(indices.slice(first, first + 3), index =>
        new Vector3().fromBufferAttribute(position, index).applyMatrix4(oriented).applyMatrix4(inverse).toArray())
      const limit = [x / 2, y / 2, z / 2]
      const axis = limit.findIndex((value, axis) => points.every(point => Math.abs(point[axis] - value) < 1e-5))
      assert.ok(axis >= 0, 'the extra axis exchange leaves vertices on the original visible face')
      planes.add(axis)
    }
    assert.equal(planes.size, 3)
  }
  geometry.dispose()
})
