import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
      export { replicaAtmosphere } from './src/systems/weather';
      export * from './src/world/replicaLighting';
      export { batchReplicaScenery } from './src/world/replicaSceneryBatches';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', write: false,
});
const {
  BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene,
  replicaAtmosphere, replicaFixtureKind, prepareReplicaShadows, prepareReplicaLights,
  setReplicaNightLighting, updateReplicaLights, batchReplicaScenery, ReplicaLampPools,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

function panel(name, group = 'frontages') {
  const material = new MeshStandardMaterial();
  material.name = name;
  const mesh = new Mesh(new BoxGeometry(.35, .25, .4), material);
  mesh.userData.group = group;
  return mesh;
}

test('flight fog follows loaded visual range and strengthens in humid weather', () => {
  const street = replicaAtmosphere(720, 7, 0, false);
  const takeoff = replicaAtmosphere(3600, 15, 0, true);
  const high = replicaAtmosphere(8500, 240, 0, true);
  const humid = replicaAtmosphere(8500, 240, 1, true);
  assert.ok(street.far < takeoff.far);
  assert.ok(takeoff.near < high.near);
  assert.ok(high.loft > takeoff.loft);
  assert.ok(high.far < 8500 && high.far > 8000);
  assert.ok(humid.near > 0 && humid.far < high.far && humid.far > humid.near);
});

test('near replica walls can cast shadows while native windows light independently at dusk', () => {
  const tile = new Group();
  const wall = panel('Façade and footing', 'buildings');
  const glazing = panel('Window glass', 'buildings');
  const windshield = panel('Vehicle glazing', 'parked');
  const customFacade = panel('Replica original panels', 'new_shells');
  customFacade.material.userData.replicaWindow = true;
  tile.add(wall, glazing, windshield, customFacade);
  prepareReplicaShadows(tile, 'near', true);
  assert.equal(wall.castShadow, false);
  prepareReplicaShadows(tile, 'near', false);
  assert.equal(wall.castShadow, true);
  assert.equal(glazing.receiveShadow, true);
  assert.equal(glazing.castShadow, false);
  assert.equal(windshield.castShadow, false);
  assert.equal(replicaFixtureKind(customFacade.material), 0);
  setReplicaNightLighting(0);
  prepareReplicaLights(tile, 'near');
  assert.equal(glazing.material.emissiveIntensity, 0);
  setReplicaNightLighting(.48);
  updateReplicaLights(tile);
  const dusk = glazing.material.emissiveIntensity;
  setReplicaNightLighting(1);
  updateReplicaLights(tile);
  assert.ok(dusk > 0 && glazing.material.emissiveIntensity > dusk);
  assert.equal(windshield.material.emissive.getHex(), 0);
});

test('a tile packs glazing, walls and emissive material into a single draw', () => {
  const tile = new Group();
  tile.add(panel('Window glass'), panel('Brick'), panel('Lintel'));
  batchReplicaScenery(tile);
  assert.equal(tile.children.length, 1);
  const emission = tile.children[0].geometry.getAttribute('replicaSurfaceEmission');
  assert.equal(emission.itemSize, 4);
  assert.ok(emission.array.some((value, index) => index % 4 === 3 && value === 1));
});

test('streamed lamp pools are night-only and release with streamed bulbs', () => {
  const scene = new Scene(), tile = new Group();
  const lens = panel('Lamp glass', 'furniture');
  lens.position.set(0, 103.8, -14);
  tile.add(lens);
  prepareReplicaShadows(tile, 'near', true);
  const stream = { tileVersion: 0, tiles: new Map([['fixture', { scene: tile }]]) };
  const camera = new PerspectiveCamera(57, 1.6, .15, 200);
  camera.position.set(0, 104, 0);
  camera.lookAt(0, 100, -14);
  camera.updateMatrixWorld(true);
  const lighting = new ReplicaLampPools(scene, () => 100, 5);
  lighting.update(camera, stream, 0, 0, true);
  assert.equal(scene.children.length, 0);
  lighting.update(camera, stream, 1, 0, true);
  assert.equal(scene.children.length, 1);
  const [pool] = scene.children;
  assert.equal(pool.visible, true);
  assert.equal(pool.layers.mask, 1 << 5);
  assert.equal(pool.geometry.drawRange.count, 150);
  lighting.update(camera, stream, 1, 0, false);
  assert.equal(pool.visible, false);
  stream.tiles.clear();
  stream.tileVersion++;
  lighting.update(camera, stream, 1, 0, true);
  assert.equal(pool.visible, false);
  lighting.dispose();
  assert.equal(scene.children.length, 0);
});
