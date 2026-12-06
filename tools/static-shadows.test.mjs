import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/core/staticShadowBatches'; export { BoxGeometry, DirectionalLight, InstancedMesh, Matrix4, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Scene } from 'three';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {attachStaticShadowBatches, BoxGeometry, DirectionalLight, InstancedMesh, Matrix4,
  MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Scene} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

const item = (x, width = 1) => ({
  m: new Float32Array(new Matrix4().makeScale(width, 1, 1).setPosition(x, 0, 0).elements),
});

test('static casters share geometry batches, reject only outside bounds, and restore their main state', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), sun = new DirectionalLight();
  sun.position.set(12, 23, 11);
  scene.add(sun, sun.target);
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const near = new InstancedMesh(geometry, material, 2);
  const mixed = new InstancedMesh(geometry, material, 1);
  near.castShadow = mixed.castShadow = true;
  scene.add(near, mixed);
  scene.updateMatrixWorld();
  const touching = item(10, 20);
  const pools = [[near, [item(0), item(100)]], [mixed, [touching]]];
  const snapshots = [];
  let fail = false;
  const shadowMap = {
    type: PCFShadowMap, enabled: true, needsUpdate: true, autoUpdate: false,
    render() {
      const active = scene.children.filter(object => object.name === 'City shadow casters' && object.visible);
      snapshots.push({
        muted: !near.castShadow && !mixed.castShadow,
        meshes: active.length,
        count: active[0]?.count,
        version: active[0]?.instanceMatrix.version,
      });
      if (fail) throw Error('shadow draw failed');
    },
  };
  attachStaticShadowBatches({shadowMap}, scene, camera, visit => {
    for (const pool of pools) visit(...pool);
  });

  shadowMap.render([sun], scene, camera);
  shadowMap.render([sun], scene, camera);
  assert.deepEqual(snapshots.slice(0, 2), [
    {muted: true, meshes: 1, count: 2, version: 1},
    {muted: true, meshes: 1, count: 2, version: 1},
  ]);
  assert.ok(near.castShadow && mixed.castShadow);

  fail = true;
  assert.throws(() => shadowMap.render([sun], scene, camera), /shadow draw failed/);
  assert.ok(near.castShadow && mixed.castShadow);
  assert.ok(scene.children.filter(object => object.name === 'City shadow casters').every(object => !object.visible));
  fail = false;
  shadowMap.render([sun], scene, new PerspectiveCamera());
  assert.equal(snapshots.at(-1).muted, false);
  assert.equal(snapshots.at(-1).meshes, 0);
});
