import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

const {outputFiles: [bundle]} = await build({
  bundle: true, write: false, format: 'esm',
  define: {'import.meta.env.BASE_URL': '"/"'},
  stdin: {
    contents: `import { Scene, Texture, TextureLoader } from 'three';
      import { buildCrystalBridgesDetail } from './src/world/crystalBridgesDetail';
      export function fixture(software) {
        const scene = new Scene(), collisions = [], maps = [];
        const ignore = () => {};
        const originalLoad = TextureLoader.prototype.load;
        TextureLoader.prototype.load = path => { maps.push(path); return new Texture(); };
        try {
          const fabric = {scene, box: ignore, shape: ignore, plaque: ignore, post: ignore, bar: ignore,
            mat: {window: {emissiveIntensity: 0}}, solids: {terrainGeometry: (geometry, matrix, walkable) =>
              collisions.push([geometry.attributes.position.count, walkable])}};
          return {...buildCrystalBridgesDetail(fabric, software), scene, collisions, maps};
        } finally { TextureLoader.prototype.load = originalLoad; }
      }`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
});
const {fixture} = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

test('Ultra switches the existing museum draw without rebuilding its collision', () => {
  const {mesh, scene, setRefined, collisions, maps} = fixture(false);
  const {geometry, material} = mesh;
  const installed = collisions.map(([count, walkable]) => [count, walkable]);
  assert.ok(installed.some(([count, walkable]) => count > 0 && !walkable));
  assert.ok(installed.some(([count, walkable]) => count > 0 && walkable));
  setRefined(true);
  assert.notEqual(mesh.geometry, geometry);
  assert.equal(mesh.geometry.attributes.position, geometry.attributes.position);
  assert.equal(mesh.geometry.boundingSphere, geometry.boundingSphere);
  assert.ok(mesh.geometry.index.count <= geometry.index.count * 1.25);
  assert.equal(mesh.geometry.attributes.pavilionFinish.count, mesh.geometry.attributes.position.count);
  const baseVertices = new Set(geometry.index.array);
  const trim = [...new Set(mesh.geometry.index.array)].filter(vertex => !baseVertices.has(vertex));
  const normals = mesh.geometry.attributes.normal;
  assert.ok(trim.length > 0);
  assert.ok(trim.every(i => Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) > .99));
  assert.deepEqual(scene.children, [mesh]);
  assert.deepEqual(collisions, installed);
  assert.equal(mesh.material.map, material.map);
  assert.deepEqual(maps, ['/world-detail/crystal-bridges-materials.webp']);
  const refinedGeometry = mesh.geometry;
  setRefined(false);
  assert.equal(mesh.geometry, geometry);
  assert.equal(mesh.material, material);
  setRefined(true);
  assert.equal(mesh.geometry, refinedGeometry);
});

test('software rendering retains the compact museum mesh even when refinement is requested', () => {
  const {mesh, scene, setRefined} = fixture(true);
  const {geometry, material} = mesh;
  setRefined(true);
  assert.equal(mesh.geometry, geometry);
  assert.equal(mesh.material, material);
  assert.equal(mesh.castShadow, false);
  assert.deepEqual(scene.children, [mesh]);
});
