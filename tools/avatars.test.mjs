import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {build} from 'esbuild';
import {Scene} from 'three';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './src/entities/avatars';
    export {Models} from './src/entities/models';
    export {PlayerGait} from './src/entities/playerGait';
    export {Ped} from './src/entities/ped';
    export {Vehicle} from './src/entities/vehicle';
    export {leadLooks} from './src/entities/leadLooks';
    export {regionalLeads} from './src/systems/regionalStory';`,
  resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {avatarChoices, defaultAvatarOptions, encodeAvatar, decodeAvatar, isAvatarId, avatarAppearance,
  Models, PlayerGait, Ped, Vehicle, leadLooks, regionalLeads} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

test('avatar IDs pack stable fields and round trip exactly across the full numeric range', () => {
  assert.equal(encodeAvatar({body: 0, face: 0, hair: 0, skin: 0, outfit: 0}), 1);
  assert.equal(encodeAvatar(defaultAvatarOptions), 258);
  assert.equal(isAvatarId(0), true);
  assert.equal(decodeAvatar(0), null);

  const nonzero = new Set();
  for (let id = 1; id <= 16384; id++) {
    const selection = decodeAvatar(id);
    assert.equal(isAvatarId(id), !!selection);
    if (!selection) continue;
    assert.equal(encodeAvatar(selection), id);
    nonzero.add(JSON.stringify(selection));
  }
  const combinations = Object.values(avatarChoices).reduce((count, choices) => count * choices.length, 1);
  assert.equal(nonzero.size, combinations);
});

test('avatar codec rejects non-integers, unknown bits, and unassigned preset indexes', () => {
  const fields = [['body', 0, 2], ['face', 2, 2], ['hair', 4, 3], ['skin', 7, 3], ['outfit', 10, 4]];
  for (const [name, bit, width] of fields) {
    for (let option = avatarChoices[name].length; option < (1 << width); option++) {
      assert.equal(isAvatarId(1 + (option << bit)), false, name + ' unused bits');
      assert.equal(encodeAvatar({...defaultAvatarOptions, [name]: option}), null, name + ' unknown option');
    }
  }
  for (const id of [-1, .5, 16385, 2 ** 32 + 1, Infinity, NaN, '258', true, null, undefined, {}, [258]]) {
    assert.equal(isAvatarId(id), false);
    assert.equal(avatarAppearance(id), null);
  }
  assert.equal(encodeAvatar({...defaultAvatarOptions, hair: '0'}), null);
  assert.equal(encodeAvatar({...defaultAvatarOptions, skin: -1}), null);
  assert.equal(avatarAppearance(0), null);
  const first = avatarAppearance(258);
  assert.equal(avatarAppearance(258), first, 'stable cached renderer lookup');
  assert.ok(Object.isFrozen(first));
});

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

function seated(look) {
  return Object.assign(new Ped(look.variant), {hero: true, heroAppearance: look,
    x: 3, y: .24, z: 6, yaw: .23, rider: true, stride: 1.1, pace: .35, life: 3.5});
}

function captures(look) {
  const scene = new Scene(), models = new Models(scene, true);
  const {gait, root} = walkGait();
  models.begin(); gait.draw(models, root, .6, look); models.finish();
  const walk = digest(scene);
  models.begin(); seated(look).draw(models); models.finish();
  return [walk, digest(scene)];
}

test('all four existing leads retain their Phase 3 walking and seated render buffers', () => {
  // Transforms and tints captured from 5228c5e before the avatar renderer changes; walking
  // buffers re-captured after the gait recovery fix (a recovery step now restarts the stride),
  // and again after the round-four running swing and recovery-step changes, and again in round
  // five for the upright walk (raised hip sockets, forward carriage, earlier heel-off), and again
  // in round seven for the straighter walking stance leg (trailing foot folds, pelvis rises
  // faster, shorter stance; intentional walk pose change only); seated buffers are unchanged.
  const expected = {
    rowan: ['969483977209bfda5bff8ef31290de9af623a7dac15f52a5cd2543da3a79ace8',
      '2078d7f9fbf19943d22418969a41c364387adc4d7ff95591f5709f358eb8f349'],
    drew: ['dafe4b8b2fd0c7ad5632df2f409e488429d9b4f00eefddda5290595c79024b03',
      'ec40f5c0ea0c9c807d4fbd2f020b7c5e2ff52ecff008b1ce50530f11850a7d60'],
    raul: ['78f0c3dc18b0c4bc63749617cd1236413be3ba466b493d5c8114ac0575de9b4e',
      'd9ca159cb0f2bac3e8de9a3e3c5c7d1591883629235cc6c284a7ae5670815cfc'],
    samantha: ['ca2a17b245e04248cb0f52d1cae10823e220016f1be153bb41e7a6b293baf8ba',
      'c10deb9907cf60b9dc7dced4423353f14e7df4de46a0138155b5b6ec597c3a3b'],
  };
  for (const look of Object.values({...regionalLeads, ...leadLooks})) {
    assert.deepEqual(captures(look), expected[look.id], look.id);
  }
});

test('every option changes the local and remote character when selected on its own', () => {
  const original = captures(avatarAppearance(encodeAvatar(defaultAvatarOptions)));
  for (const [key, choices] of Object.entries(avatarChoices)) {
    for (const [option, choice] of choices.entries()) {
      if (option === defaultAvatarOptions[key]) continue;
      const [walk, ride] = captures(avatarAppearance(encodeAvatar({...defaultAvatarOptions, [key]: option})));
      assert.notEqual(walk, original[0], choice.label + ' local');
      assert.notEqual(ride, original[1], choice.label + ' remote');
    }
  }
});

test('32 avatars and 15 local pedestrians fit the existing actor batches', () => {
  const scene = new Scene(), models = new Models(scene, true);
  const {gait, root} = walkGait();
  const look = avatarAppearance(encodeAvatar({...defaultAvatarOptions, hair: 3}));
  const meshes = scene.children.length;
  models.begin();
  gait.draw(models, root, .6, look);
  models.finish();
  const drawBatches = scene.children.filter(mesh => mesh.visible);
  const clothCount = scene.children[1].geometry.instanceCount;

  models.begin();
  gait.draw(models, root, .6, look);
  for (let index = 0; index < 31; index++) {
    const peer = seated(look);
    peer.x += index;
    peer.rider = index % 2 === 0;
    peer.draw(models);
  }
  for (let variant = 0; variant < 15; variant++) new Ped(variant).draw(models);
  models.finish();

  assert.equal(scene.children.length, meshes);
  assert.deepEqual(scene.children.filter(mesh => mesh.visible), drawBatches);
  assert.equal(scene.children[1].geometry.instanceCount, clothCount, 'remote avatars add no cloth');
  assert.ok(models.remaining('round') > 200);
  assert.ok(models.remaining('box') > 1900);
});

test('a full lobby of bikes shares the ring batch with local bikes and a cockpit', () => {
  const scene = new Scene(), models = new Models(scene, true);
  const look = avatarAppearance(encodeAvatar({...defaultAvatarOptions, hair: 3}));
  const meshes = scene.children.length;
  models.begin();
  const available = models.remaining('ring');
  for (let index = 0; index < 38; index++) {
    new Vehicle(index).place('Bike', index * 2, 0, .23).draw(models, 0, false);
    if (index < 31) {
      const rider = seated(look);
      rider.x = index * 2;
      rider.draw(models);
    }
  }
  new Vehicle(38).place('Courier', 0, 3, .23).draw(models, 0, true);
  models.finish();
  assert.equal(scene.children.length, meshes);
  assert.equal(available - models.remaining('ring'), 38 * 4 + 1);
  assert.ok(models.remaining('ring') > 0, 'all 153 ring instances fit in a single batch');
});
