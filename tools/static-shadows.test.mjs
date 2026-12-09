import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/core/staticShadowBatches'; export { CascadedSun } from './src/core/worldPostFX'; export { BoxGeometry, DirectionalLight, InstancedMesh, Matrix4, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Scene } from 'three';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {attachStaticShadowBatches, CascadedSun, BoxGeometry, DirectionalLight, InstancedMesh, Matrix4,
  MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Scene} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

const item = (x, width = 1) => ({
  m: new Float32Array(new Matrix4().makeScale(width, 1, 1).setPosition(x, 0, 0).elements),
});

test('Ultra keeps a full-size near shadow map and two smaller distant maps', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(59, 16 / 9, .07, 2400);
  const sun = new DirectionalLight();
  sun.position.set(4, 7, 6);
  scene.add(sun, sun.target);
  const shadows = new CascadedSun({shadowMap: {enabled: true, needsUpdate: true}}, scene, camera, sun);
  shadows.render(true, () => {
    const cascades = scene.children.filter(object => object.isDirectionalLight && object.visible);
    assert.deepEqual(cascades.map(light => light.shadow.mapSize.toArray()), [[1024, 1024], [512, 512], [512, 512]]);
    const spans = cascades.map(light => light.shadow.camera.right - light.shadow.camera.left);
    assert.ok(spans[0] < spans[1] && spans[1] < spans[2]);
  });
  assert.deepEqual(scene.children.filter(object => object.isDirectionalLight && object.visible), [sun]);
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

test('separate cascade draws include only their own casters and skip cached cascades', () => {
  const scene = new Scene(), camera = new PerspectiveCamera();
  const nearSun = new DirectionalLight(), farSun = new DirectionalLight();
  nearSun.position.set(3, 25, 11);
  farSun.position.set(103, 25, 11);
  farSun.target.position.set(100, 0, 0);
  const pool = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
  pool.castShadow = true;
  scene.add(nearSun, nearSun.target, farSun, farSun.target, pool);
  scene.updateMatrixWorld();
  const instances = [item(0), item(50, 110), item(100), item(200)];
  const captures = [];
  const shadowMap = {
    type: PCFShadowMap, enabled: true, needsUpdate: true, autoUpdate: false,
    render(lights) {
      assert.deepEqual(lights, [nearSun, farSun]);
      const batches = scene.children.filter(object => object.name === 'City shadow casters' && object.visible);
      const active = lights.filter(({shadow}) => shadow.autoUpdate || shadow.needsUpdate);
      assert.equal(batches.length, active.length);
      assert.equal(pool.castShadow, active.length === 0);
      captures.push(active.map(({shadow}) => batches.flatMap(proxy => {
        proxy.onBeforeShadow(undefined, proxy, camera, shadow.camera);
        const {count, instanceMatrix} = proxy;
        const submitted = count ? [{version: instanceMatrix.version,
          positions: Array.from({length: count}, (_, index) => instanceMatrix.array[index * 16 + 12])}] : [];
        proxy.onAfterShadow(undefined, proxy, camera, shadow.camera);
        return submitted;
      })));
    },
  };
  attachStaticShadowBatches({shadowMap}, scene, camera, visit => visit(pool, instances));
  shadowMap.render([nearSun, farSun], scene, camera);
  farSun.shadow.autoUpdate = false;
  farSun.shadow.needsUpdate = false;
  shadowMap.render([nearSun, farSun], scene, camera);
  nearSun.shadow.autoUpdate = false;
  nearSun.shadow.needsUpdate = false;
  shadowMap.render([nearSun, farSun], scene, camera);
  farSun.shadow.needsUpdate = true;
  shadowMap.render([nearSun, farSun], scene, camera);
  assert.deepEqual(captures, [
    [[{version: 1, positions: [0, 50]}], [{version: 1, positions: [50, 100]}]],
    [[{version: 1, positions: [0, 50]}]],
    [],
    [[{version: 1, positions: [50, 100]}]],
  ]);
  assert.equal(pool.castShadow, true);
  assert.ok(scene.children.filter(object => object.name === 'City shadow casters').every(object => !object.visible));
});

test('cutouts, alternate layers and custom depth casters keep the renderer shadow path', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), sun = new DirectionalLight();
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const cutout = new InstancedMesh(geometry, new MeshBasicMaterial({alphaTest: .3}), 1);
  const ordinary = new InstancedMesh(geometry, material, 1);
  const custom = new InstancedMesh(geometry, material, 1);
  const alternate = new InstancedMesh(geometry, material, 1);
  custom.customDepthMaterial = material;
  alternate.layers.enable(1);
  const casters = [ordinary, cutout, custom, alternate];
  for (const caster of casters) caster.castShadow = true;
  scene.add(sun, sun.target, ...casters);
  scene.updateMatrixWorld();
  const shadowMap = {
    type: PCFShadowMap, enabled: true, needsUpdate: true, autoUpdate: false,
    render() {
      assert.deepEqual(casters.map(caster => caster.castShadow), [false, true, true, true]);
    },
  };
  attachStaticShadowBatches({shadowMap}, scene, camera, visit => {
    for (const caster of casters) visit(caster, [item(0)]);
  });
  shadowMap.render([sun], scene, camera);
  assert.ok(casters.every(caster => caster.castShadow));
});

test('disposing streamed geometry evicts its cached shadow proxy', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), sun = new DirectionalLight();
  sun.position.set(3, 25, 11);
  const original = new BoxGeometry(), material = new MeshBasicMaterial();
  let source = new InstancedMesh(original, material, 1);
  source.castShadow = true;
  scene.add(sun, sun.target, source);
  scene.updateMatrixWorld();
  let instances = [item(0)];
  const proxies = () => scene.children.filter(object => object.name === 'City shadow casters');
  const shadowMap = {
    type: PCFShadowMap, enabled: true, needsUpdate: true, autoUpdate: false,
    render() {
      const active = proxies().filter(object => object.visible);
      assert.equal(active.length, 1);
      assert.equal(active[0].count, instances.length);
      assert.equal(source.castShadow, false);
    },
  };
  attachStaticShadowBatches({shadowMap}, scene, camera, visit => visit(source, instances));

  shadowMap.render([sun], scene, camera);
  const retired = proxies()[0];
  let retiredDisposals = 0;
  retired.addEventListener('dispose', () => retiredDisposals++);
  source.removeFromParent();
  const replacement = original.clone();
  original.dispose();
  original.dispose();
  assert.equal(retiredDisposals, 1);
  assert.deepEqual(proxies(), []);

  instances = [item(0), item(1)];
  source = new InstancedMesh(replacement, material, instances.length);
  source.castShadow = true;
  scene.add(source);
  shadowMap.render([sun], scene, camera);
  assert.equal(source.castShadow, true);
  assert.equal(proxies().length, 1);
  assert.equal(proxies()[0].geometry, replacement);
  replacement.dispose();
  assert.deepEqual(proxies(), []);
});
