import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {Scene, Vector3} from 'three';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export {Models} from './src/entities/models';
    export {faceMotion} from './src/entities/detailedFace';
    export {PlayerGait} from './src/entities/playerGait';
    export {Ped} from './src/entities/ped';
    export {leadLooks} from './src/entities/leadLooks';
    export {avatarAppearance,encodeAvatar,defaultAvatarOptions} from './src/entities/avatars';`,
  resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {Models, faceMotion, PlayerGait, Ped, leadLooks, avatarAppearance, encodeAvatar, defaultAvatarOptions} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

const eye = new Vector3(0, 1.7, 4);
const detail = {eye, range: 8, nearbyActors: 2};
const stock = {x: 0, y: 0, z: 0, yaw: 0, ground: 0};
const show = scene => scene.children.filter(mesh => mesh.visible);
const counts = scene => scene.children.map(mesh => mesh.geometry.instanceCount);

function frame(models, actorDetail, draw) {
  models.begin(undefined, actorDetail);
  draw();
  models.finish();
}

function character(look = leadLooks.samantha) {
  return Object.assign(new Ped(look.variant), {hero: true, heroAppearance: look, life: 3.53});
}

test('close faces use existing draw batches and fall back outside range, with a lighter software option', () => {
  const scene = new Scene(), models = new Models(scene, true);
  const ped = character();
  const originalMeshCount = scene.children.length;
  frame(models, undefined, () => ped.draw(models));
  const originalBatches = show(scene), originalCounts = counts(scene);
  frame(models, {...detail, eye: new Vector3(0, 1.7, 40)}, () => ped.draw(models));
  assert.deepEqual(counts(scene), originalCounts, 'a far head keeps the original shape');
  frame(models, {...detail, compact: true}, () => ped.draw(models));
  const compact = counts(scene);
  assert.notDeepEqual(compact, originalCounts);
  assert.deepEqual(show(scene), originalBatches);
  frame(models, detail, () => ped.draw(models));
  const full = counts(scene);
  assert.ok(full[3] > compact[3], 'the close hardware path has extra round contour parts');
  assert.ok(compact[3] > originalCounts[3], 'software still gets a refined face');
  assert.equal(scene.children.length, originalMeshCount);
  assert.deepEqual(show(scene), originalBatches);
});

test('only nearby actor slots are capped and the local gait retains its close-up', () => {
  const scene = new Scene(), models = new Models(scene, true);
  const ped = character();
  const gait = new PlayerGait();
  gait.reset(stock);
  frame(models, undefined, () => {ped.draw(models); gait.draw(models, stock, 1, leadLooks.raul);});
  const batches = show(scene);
  frame(models, detail, () => {
    const previous = () => models.remaining('round');
    const before = previous();
    ped.draw(models);
    const refined = before - previous();
    const next = previous();
    ped.draw(models);
    assert.equal(next - previous(), refined);
    const after = previous();
    ped.draw(models);
    assert.ok(after - previous() < refined);
    gait.draw(models, stock, 1, leadLooks.raul);
    assert.ok(after - previous() > refined, 'local rendering still uses the detailed head');
  });
  assert.deepEqual(show(scene), batches);
});

test('blinks and gaze are repeatable, staggered, finite and bounded', () => {
  assert.ok(faceMotion(2.972, 0, 0).open < .08);
  assert.equal(faceMotion(2.972, 2, 0).open, 1);
  assert.equal(faceMotion(11.4, 0, 0).open, 1);
  assert.ok(faceMotion(11.572, 0, 0).open < .08);
  assert.ok(faceMotion(11.852, 0, 0).open < .08);
  assert.deepEqual(faceMotion(2.972, 3, .2), faceMotion(2.972, 3, .2));
  for (let i = 0; i < 10 * 60; i++) {
    const motion = faceMotion(i / 60, i % 7, .2);
    assert.ok(Object.values(motion).every(Number.isFinite));
    assert.ok(motion.open > 0 && motion.open <= 1);
    assert.ok(Math.abs(motion.glance) <= .008);
    assert.ok(Math.abs(motion.breath) <= .007);
  }
  assert.equal(faceMotion(1.3, 1, 1).breath, 0);
});

test('a full lobby and a local crowd cannot exceed shared actor capacity with close-up detail', () => {
  const scene = new Scene(), models = new Models(scene);
  const look = avatarAppearance(encodeAvatar({...defaultAvatarOptions, hair: 3}));
  const gait = new PlayerGait();
  gait.reset(stock);
  const actors = Array.from({length: 31}, () => character(look));
  const peds = Array.from({length: 15}, (_, index) => new Ped(index));
  const populate = () => {
    for (const actor of [...peds, ...actors]) actor.draw(models);
    gait.draw(models, stock, 1, look);
  };
  frame(models, undefined, populate);
  const original = counts(scene), batches = show(scene);
  frame(models, {...detail, range: 24, nearbyActors: 6}, populate);
  assert.deepEqual(show(scene), batches);
  const full = counts(scene);
  assert.ok(full[3] > original[3]);
  assert.ok(full[3] <= 500 && full[0] <= 3200 && full[1] <= 48);
  assert.equal(full[1], original[1], 'face refinement adds no cloth parts');
});

test('stunned actors keep the original pose and face even during a close-up', () => {
  const scene = new Scene(), models = new Models(scene, true);
  const ped = character();
  ped.stun = .4;
  frame(models, undefined, () => ped.draw(models));
  const original = counts(scene);
  frame(models, detail, () => ped.draw(models));
  assert.deepEqual(counts(scene), original);
});
