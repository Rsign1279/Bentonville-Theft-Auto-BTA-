import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {build} from 'esbuild';
import {Color, Scene} from 'three';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export {Models} from './src/entities/models';
    export {PlayerGait} from './src/entities/playerGait';
    export {Ped} from './src/entities/ped';
    export {Companion} from './src/entities/companion';
    export {leadLooks} from './src/entities/leadLooks';
    export {SpatialHash} from './src/core/spatial';
    export {regionalLeads} from './src/systems/regionalStory';`,
  resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {Models, PlayerGait, Ped, Companion, leadLooks, SpatialHash, regionalLeads} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

// Capture the actual transforms and colors uploaded by each actor batch.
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

function walkGait() {
  const root = {x: 3, y: 0, z: 6, yaw: .23, ground: 0};
  const gait = new PlayerGait();
  gait.reset(root);
  for (let frame = 0; frame < 32; frame++) {
    root.x += .015;
    root.z += .048;
    gait.step(root, 1 / 60, .9, 2.88, false, .1, .2, 0);
  }
  return {gait, root};
}

test('Rowan and Drew retain their original walking and seated render batches', () => {
  // Captured from 45b161d before introducing campaign looks; gait buffers re-captured after the
  // round-four running swing and recovery-step changes, and again in round five for the upright
  // walk (raised hip sockets, forward carriage, earlier heel-off), and again in round seven for the
  // straighter walking stance leg (intentional walk pose change only). Seated buffers are unchanged.
  const expected = {
    rowan: ['969483977209bfda5bff8ef31290de9af623a7dac15f52a5cd2543da3a79ace8',
      '2078d7f9fbf19943d22418969a41c364387adc4d7ff95591f5709f358eb8f349'],
    drew: ['dafe4b8b2fd0c7ad5632df2f409e488429d9b4f00eefddda5290595c79024b03',
      'ec40f5c0ea0c9c807d4fbd2f020b7c5e2ff52ecff008b1ce50530f11850a7d60'],
  };
  for (const look of Object.values(regionalLeads)) {
    const scene = new Scene(), models = new Models(scene, true);
    const {gait, root} = walkGait();
    models.begin(); gait.draw(models, root, .6, look); models.finish();
    assert.equal(digest(scene), expected[look.id][0], look.id + ' gait');
    const seated = Object.assign(new Ped(look.variant), {hero: true, heroAppearance: look,
      x: 3, y: .24, z: 6, yaw: .23, rider: true, stride: 1.1, pace: .35, life: 3.5});
    models.begin(); seated.draw(models); models.finish();
    assert.equal(digest(scene), expected[look.id][1], look.id + ' seated');
  }
});

test('new lead hair and companion rendering reuse existing box and round batches', () => {
  const scene = new Scene(), models = new Models(scene, true);
  const {gait, root} = walkGait();
  const [box, cloth, , round] = scene.children.map(mesh => mesh.geometry);
  const meshes = scene.children.length;
  const captures = [];
  models.begin(); gait.draw(models, root, .6, regionalLeads.rowan); models.finish();
  const defaultClothCount = cloth.instanceCount;

  for (const look of Object.values(leadLooks)) {
    const companion = new Companion(look);
    companion.place({x: 0, y: 0, z: 0, yaw: 0});
    models.begin(); gait.draw(models, root, .6, look); models.finish();
    assert.ok(cloth.instanceCount <= defaultClothCount);
    assert.ok(cloth.instanceCount > 0, 'the local gait still uses its existing cloth batch');

    models.begin(); companion.draw(models); models.finish();
    assert.equal(scene.children.length, meshes, 'a companion creates no scene objects');
    assert.equal(cloth.instanceCount, 0, 'the companion uses no cloth slots');
    assert.ok(box.instanceCount > 0 && round.instanceCount > 0);
    const colors = round.getAttribute('instanceColor').array.slice(0, round.instanceCount * 3);
    const tints = [look.hair, look.skin].map(tint => new Color(tint).toArray().map(Math.fround));
    assert.ok(tints.every(tint => colors.some((_, i) => i % 3 === 0 && tint.every((c, j) => colors[i + j] === c))));
    captures.push({rounds: round.instanceCount, digest: digest(scene)});
  }
  assert.ok(leadLooks.raul.height > leadLooks.samantha.height);
  assert.ok(leadLooks.raul.skin < leadLooks.samantha.skin);
  assert.ok(captures[1].rounds > captures[0].rounds, 'Samantha has flowing hair sections');
  assert.notEqual(captures[0].digest, captures[1].digest);
});

const origin = {x: 0, y: 0, z: 0, yaw: 0};
const openSpace = {follow: true, vehicle: null, moveCircle: (_x, _z, x, z) => ({x, z}), groundHeight: () => .3};

test('Meet Up follows at walking range and saves the position when splitting up', () => {
  const companion = new Companion(leadLooks.raul);
  companion.place({...origin, z: -12});
  companion.update(.2, origin, openSpace);
  assert.ok(Math.abs(companion.z + 12) <= 1.4 + 1e-8, 'speed is bounded at seven metres per second');
  for (let i = 0; i < 120; i++) companion.update(1 / 60, origin, openSpace);
  assert.ok(Math.abs(companion.z + 1.8) < .12);
  assert.equal(companion.y, .3);
  const parked = companion.pose;
  companion.update(.2, {...origin, x: 20}, {...openSpace, follow: false});
  assert.deepEqual(companion.pose, parked);
  const scene = new Scene(), models = new Models(scene, true);
  models.begin(); companion.draw(models); models.finish();
  assert.ok(scene.children[0].geometry.instanceCount > 0, 'a stationary companion remains visible');
});

test('a companion goes around an obstacle on the approach to the lead', () => {
  const companion = new Companion(leadLooks.samantha);
  companion.place({...origin, z: -8});
  const wall = new SpatialHash([{x: 0, z: -5, w: 3, d: 1}]);
  for (let i = 0; i < 420; i++) {
    companion.update(1 / 60, origin, {...openSpace, moveCircle: (...args) => wall.moveCircle(...args)});
    assert.ok(Math.abs(companion.x) >= 1.5 || Math.abs(companion.z + 5) >= .5,
      'the companion stays outside the solid wall');
  }
  assert.ok(Math.hypot(companion.x, companion.z + 1.8) < .55, 'the lead can reunite across the obstacle');
});

test('a nearby companion boards and follows the ride, then steps out and can stay put', () => {
  const companion = new Companion(leadLooks.raul);
  companion.place({...origin, z: -1.8});
  const car = {x: 0, z: 0, yaw: 0, speed: 0, bodyHeight: .1};
  companion.update(1 / 60, origin, {...openSpace, vehicle: car});
  assert.equal(companion.riding, true);
  const scene = new Scene(), models = new Models(scene, true);
  models.begin(); companion.draw(models); models.finish();
  assert.ok(scene.children.every(mesh => mesh.geometry.instanceCount === 0));

  car.x = 40;
  car.speed = 16;
  const driver = {...origin, x: car.x};
  companion.update(1 / 60, driver, {...openSpace, vehicle: car, follow: false});
  assert.deepEqual(companion.pose, {...driver, y: .1});
  companion.update(1 / 60, driver, {...openSpace, follow: false});
  assert.equal(companion.riding, false);
  assert.deepEqual(companion.pose, {...driver, z: -1.8, y: .3});
});

test('Models resets an actor scale and reserves only available slots', () => {
  const scene = new Scene(), models = new Models(scene, true);
  models.begin();
  const available = models.remaining('round');
  models.at(1, 2, 3, 0, 0, 0, 1.2, .9);
  models.part('round', 0, 1, 0, 1, 1, 1, 0xffffff);
  models.at(4, 5, 6, 0);
  models.part('round', 0, 1, 0, 1, 1, 1, 0xffffff);
  assert.equal(models.remaining('round'), available - 2);
  const transforms = scene.children[3].geometry.getAttribute('actorTransform0').data.array;
  assert.deepEqual(Array.from(transforms.slice(21, 24)), [4, 6, 6]);
  models.begin();
  assert.equal(models.remaining('round'), available);
});
