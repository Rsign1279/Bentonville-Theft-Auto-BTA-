import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {build} from 'esbuild';
import {Color, Scene} from 'three';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export {Models} from './src/entities/models';
    export {Vehicle} from './src/entities/vehicle';
    export {vehiclePaints, vehicleDecals} from './src/core/customization';
    export {RegionalFleet} from './src/systems/regionalFleet';`,
  resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {Models, Vehicle, vehiclePaints, vehicleDecals, RegionalFleet} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

const factory = 0xa36543;

function digest(scene) {
  const hash = createHash('sha256');
  for (const {geometry} of scene.children) {
    const count = geometry.instanceCount;
    const transforms = geometry.getAttribute('actorTransform0').data.array;
    const colors = geometry.getAttribute('instanceColor').array;
    hash.update(String(count) + ':');
    hash.update(Buffer.from(transforms.slice(0, count * 12).buffer));
    hash.update(Buffer.from(colors.slice(0, count * 3).buffer));
  }
  return hash.digest('hex');
}

function fixture(kind = 'Courier') {
  const scene = new Scene(), models = new Models(scene, true);
  const vehicle = new Vehicle(3).place(kind, 4, 11, .6);
  vehicle.color = factory;
  function render({inside = false, simplified = false, bikeReduced = false, reserve = 0} = {}) {
    models.begin();
    if (bikeReduced) vehicle.drawBikeReduced(models, reserve);
    else vehicle.draw(models, .9, inside, vehicle, simplified, true, reserve);
    models.finish();
    return digest(scene);
  }
  return {scene, models, vehicle, render};
}

function hasTint(mesh, tint) {
  const rgb = new Color(tint).toArray().map(Math.fround);
  const {geometry} = mesh;
  const colors = geometry.getAttribute('instanceColor').array;
  for (let index = 0; index < geometry.instanceCount * 3; index += 3) {
    if (rgb.every((component, offset) => colors[index + offset] === component)) return true;
  }
  return false;
}

test('factory vehicles retain the exact Phase 4 transforms and tints', () => {
  // Actual draw buffers captured from 55a33db before cosmetics were added.
  for (const [kind, settings, baseline] of [
    ['Courier', {}, '9fdbe43dbb45f84c52bdb3e893b5e90e0def2089003e5083743feb7fa1cc8c33'],
    ['Wagon', {simplified: true}, '65bc020ff2d441e4a7b77e87effca5573b01434ec8ac52c60ad0166fb19a235e'],
    ['Bike', {}, '80988759da36a66f98831c211a0f6da985955d22149ec9da1e0c13e8530864e8'],
    ['Patrol', {}, 'ccf7bba309d6c5648313de35bc10fffd6ee982fe7d1ec73742285efed52dd91b'],
    ['GT', {inside: true}, '5fb0e0cacbbca517384d0c91c9bc296ec2d44b4bbbd8d2f5b3e09fc6c9767c92'],
  ]) {
    assert.equal(fixture(kind).render(settings), baseline, kind);
  }
});

test('the three paints tint detailed and reduced cars and bikes without changing the factory color', () => {
  for (const [kind, settings, paintBatch] of [
    ['Courier', {}, 2], ['Wagon', {simplified: true}, 0],
    ['Bike', {}, 0], ['Bike', {bikeReduced: true}, 0],
  ]) {
    const {scene, vehicle, render} = fixture(kind);
    const original = render(settings);
    for (const {color} of vehiclePaints.slice(1)) {
      vehicle.paintOverride = color;
      assert.notEqual(render(settings), original, kind);
      assert.ok(hasTint(scene.children[paintBatch], color), kind + ' has the equipped tint');
      assert.equal(vehicle.color, factory);
    }
    vehicle.paintOverride = null;
    assert.equal(render(settings), original, kind + ' factory override reset');
  }
});

test('each decal marks both doors and the roof, or both bike sides, in the existing box batch', () => {
  for (const [kind, settings, expectedBoxes] of [
    ['Courier', {}, 6], ['Wagon', {simplified: true}, 6],
    ['Bike', {}, 4], ['Bike', {bikeReduced: true}, 4],
  ]) {
    const {scene, models, vehicle, render} = fixture(kind);
    const states = new Set([render(settings)]);
    const initialBoxes = models.remaining('box');
    const drawBatches = scene.children.filter(mesh => mesh.visible);
    const meshCount = scene.children.length;
    for (let decal = 1; decal < vehicleDecals.length; decal++) {
      vehicle.decal = decal;
      states.add(render(settings));
      assert.equal(initialBoxes - models.remaining('box'), expectedBoxes, vehicleDecals[decal].name);
      assert.equal(scene.children.length, meshCount);
      assert.deepEqual(scene.children.filter(mesh => mesh.visible), drawBatches);
    }
    assert.equal(states.size, vehicleDecals.length, kind + ' distinct decals');
  }
});

test('tight box budgets degrade from roof marks to doors to factory geometry', () => {
  const {models, vehicle} = fixture();
  vehicle.decal = 2;
  const reserve = 30;
  const draw = available => {
    models.begin();
    models.at(0, 0, 0, 0);
    const padding = models.remaining('box') - available;
    for (let index = 0; index < padding; index++) models.part('box', 0, 0, 0, 1, 1, 1, 0xffffff);
    vehicle.draw(models, .9, false, vehicle, true, false, reserve);
    models.finish();
    return models.remaining('box');
  };
  assert.equal(draw(reserve + 3 + 4), reserve, 'only the four door parts fit');
  assert.equal(draw(reserve + 3 + 2), reserve + 2, 'a partial pair of doors is skipped');
});

test('Patrol style, factory fleet saves, and pooled slots do not retain equipped cosmetics', () => {
  const patrol = fixture('Patrol');
  const paint = vehiclePaints[1].color;
  const patrolFactory = patrol.render();
  patrol.vehicle.paintOverride = paint;
  patrol.vehicle.decal = 3;
  assert.equal(patrol.render(), patrolFactory);

  const {vehicle, render} = fixture();
  const fleet = new RegionalFleet({cash: () => 0, changeCash() {}, autosave() {}});
  const baseline = render();
  fleet.mount(vehicle);
  const saved = fleet.save(vehicle);
  vehicle.paintOverride = paint;
  vehicle.decal = 1;
  vehicle.resetRideMotion();
  assert.equal(vehicle.paintOverride, paint, 'remounting keeps the equipped appearance');
  assert.notEqual(render(), baseline);
  assert.deepEqual(fleet.save(vehicle), saved);

  vehicle.place('Courier', 4, 11, .6);
  assert.equal(vehicle.paintOverride, null);
  assert.equal(vehicle.decal, 0);
  assert.equal(vehicle.color, factory);
  assert.equal(render(), baseline);
});
