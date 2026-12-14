import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `
      export { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three';
      export { createAircraftGeometry } from './src/entities/aircraftGeometry';
      export { Models } from './src/entities/models';
      export { createCompactVehicleShell, createVehicleShell, vehicleShellKinds } from './src/entities/vehicleShells';
      export { applyReplicaParkedFinishes } from './src/world/replicaVehicleAppearance';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const {
  BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Vector3, Models,
  createAircraftGeometry, createCompactVehicleShell, createVehicleShell, vehicleShellKinds, applyReplicaParkedFinishes,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);

test('airframe LODs preserve the wing, nose and tail envelope within their triangle budgets', () => {
  const counts = new Map();
  for (const [level, budget] of [['near', 1250], ['medium', 670], ['far', 220], ['cockpit', 1250]]) {
    const geometry = createAircraftGeometry(level);
    const { position, surfaceStyle, normal } = geometry.attributes;
    const { min, max } = geometry.boundingBox;
    const triangleCount = geometry.index.count / 3;
    assert.ok(triangleCount <= budget, `${level}: ${triangleCount} triangles`);
    assert.ok(min.x >= -5.40 && min.x <= -5.3 && max.x >= 5.3 && max.x <= 5.40, level);
    assert.ok(min.z >= -4.10 && min.z <= -3.90 && max.z >= 3.74 && max.z <= 4.10, level);
    assert.ok(max.y <= 2.38 && max.y >= 2.29 && min.y >= -1e-5, level);
    assert.equal(position.count, surfaceStyle.count);
    assert.equal(position.count, normal.count);
    assert.ok(normal.array.every(Number.isFinite));
    assert.equal(surfaceStyle.array.includes(1), level !== 'cockpit', 'only outside views get opaque glazing');
    counts.set(level, triangleCount);
    geometry.dispose();
  }
  assert.ok(counts.get('near') > counts.get('medium') && counts.get('medium') > counts.get('far'));
});

test('replica road shells retain each vehicle profile and trim in one bounded draw', () => {
  const silhouettes = new Set();
  for (const kind of vehicleShellKinds) {
    const compact = createCompactVehicleShell(kind), full = createVehicleShell(kind);
    const { normal, surfaceStyle } = compact.attributes;
    compact.computeBoundingBox();
    full.computeBoundingBox();
    const { min, max } = compact.boundingBox;
    for (const [actual, original] of [[min, full.boundingBox.min], [max, full.boundingBox.max]]) {
      assert.ok(actual.distanceTo(original) < .065, kind);
    }
    assert.ok(compact.index.count < full.index.count * .55, kind);
    assert.deepEqual(new Set(surfaceStyle.array), new Set([0, 1, 2]), kind);
    assert.ok(normal.array.every(Number.isFinite));
    silhouettes.add([max.x, max.y, max.z].join(','));
    compact.dispose();
    full.dispose();
  }
  assert.equal(silhouettes.size, vehicleShellKinds.length);
});

test('two planes at the same distance share one batch and compact road models stay local', () => {
  const scene = new Scene(), models = new Models(scene, true, true);
  const eye = new Vector3();
  const detail = { eye, range: 12, nearbyActors: 2, compact: true };
  models.begin(eye, detail);
  for (const x of [15, 20]) {
    models.at(x, 0, 0, 0);
    assert.equal(models.airframe(0x12648d, false, false), 'medium');
  }
  models.at(120, 0, 0, 0);
  assert.equal(models.airframe(0x12648d, true, false), 'far');
  assert.equal(models.compactRoadBody('GT', 0x481c12, false), false);
  models.at(10, 0, 0, 0);
  assert.equal(models.compactRoadBody('GT', 0x481c12, true), true);
  models.finish();
  assert.equal(scene.getObjectByName('Airframe medium').geometry.instanceCount, 2);
  assert.equal(scene.getObjectByName('Airframe far').geometry.instanceCount, 1);
  assert.equal(scene.getObjectByName('Street body GT').geometry.instanceCount, 1);
  models.begin(eye, detail);
  models.finish();
  assert.equal(scene.getObjectByName('Street body GT').visible, false);
  assert.equal(scene.getObjectByName('Airframe medium').visible, false);
  assert.equal(new Models(new Scene(), true).compactRoadBody('GT', 0x481c12, true), false);
});

test('parked vehicle finish updates keep stream suppression indices and unrelated finishes intact', () => {
  const shared = new BoxGeometry();
  const paint = new MeshStandardMaterial({ name: 'Vehicle cranberry', roughness: .84 });
  const lamp = new MeshStandardMaterial({ name: 'Galvanized posts' });
  const unrelatedPaint = paint.clone();
  const scene = new Group(), parked = new Mesh(shared, [paint, lamp]);
  parked.userData.group = 'parked';
  const unrelated = new Mesh(shared, unrelatedPaint);
  unrelated.userData.group = 'landmarks';
  scene.add(parked, unrelated);
  const faces = shared.index.array;
  applyReplicaParkedFinishes(scene);
  assert.equal(paint.roughness, .34);
  assert.equal(paint.metalness, .29);
  assert.equal(lamp.roughness, 1);
  assert.equal(unrelatedPaint.roughness, .84);
  assert.equal(shared.index.array, faces);
  assert.equal(parked.geometry, shared);
});
