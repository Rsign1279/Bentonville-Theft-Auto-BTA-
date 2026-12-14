import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Scene, PerspectiveCamera} from 'three';
      export {Models} from './src/entities/models';
      export {Player} from './src/entities/player';
      export {Vehicle} from './src/entities/vehicle';
      export {avatarAppearance, encodeAvatar} from './src/entities/avatars';
      export {REPLICA_ONLINE_MAP, REPLICA_ROOM_ORIGIN, replicaRoom} from './src/online/mapIdentity';
      export {RemoteView} from './src/online/remoteView';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {Scene, PerspectiveCamera, Models, Player, Vehicle, avatarAppearance, encodeAvatar, RemoteView,
  REPLICA_ONLINE_MAP, REPLICA_ROOM_ORIGIN, replicaRoom} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

function testElement() {
  return {children: [], textContent: '', style: {}, classList: {toggle() {}},
    appendChild(child) { this.children.push(child); }, setAttribute() {}};
}

function renderer(t, software = true) {
  const original = globalThis.document;
  const body = testElement();
  globalThis.document = {body, createElement: testElement};
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const camera = new PerspectiveCamera(60, 1, .01, 300);
  camera.position.set(0, 3, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const scene = new Scene();
  const models = new Models(scene, software);
  const view = new RemoteView();
  return {body, camera, scene, models, view};
}

const curlyAvatar = encodeAvatar({outfit: 0, body: 2, face: 2, hair: 3, skin: 5});
const player = (p, vehicle = 0) => ({p, name: 'Teal Heron 42', pose: {x: p % 7, y: 0, z: -p / 6, r: 0},
  k: vehicle, a: vehicle === 5 ? 4 : 0, l: 0, av: curlyAvatar, speed: 0, stride: 0});
const render = ({view, models, camera}, players) =>
  view.draw(models, camera, players, () => true, new Set(), {w: 960, h: 600});

for (const [label, k] of [['walking avatars', 0], ['Wagons', 2], ['Bikes', 5], ['Patrol cars', 6]]) {
  test(`31 visible peers with ${label} share actor batches with local traffic and the local lead`, t => {
    const context = renderer(t);
    const {models, scene} = context;
    const batches = [...scene.children];
    models.begin();
    for (let i = 1; i <= 14; i++) {
      const localTraffic = new Vehicle(i);
      localTraffic.place('Wagon', i, 3, 0);
      localTraffic.draw(models, 0, false, localTraffic, false, true);
    }

    const peers = new Map(Array.from({length: 31}, (_, i) => [i + 1, player(i + 1, k)]));
    render(context, peers);
    new Player().draw(models, 1);
    models.finish();

    assert.deepEqual(scene.children, batches, 'the full lobby uses the original mesh batches');
    assert.equal(context.body.children[0].children.length, 31, 'all peers have a slot');
  });
}

function leaveRounds(models, count) {
  while (models.remaining('round') > count) models.part('round', 0, 0, 0, 1, 1, 1, 0x403c38);
}

test('remote avatars leave enough round parts for the local curly-haired fallback', t => {
  const context = renderer(t);
  const {models} = context;
  models.begin();
  leaveRounds(models, 23);
  render(context, new Map([[1, player(1)]]));
  assert.equal(models.remaining('round'), 23);

  const local = new Player();
  local.setLeadAppearance(avatarAppearance(curlyAvatar));
  local.draw(models, 1);
  assert.equal(models.remaining('round'), 8);
  models.finish();
});

test('Ultra peers use simpler faces near the local sculpted player reserve', t => {
  const context = renderer(t, false);
  const {camera, models} = context;
  const detail = {eye: camera.position, range: 24, nearbyActors: 6, regional: true, ultra: true};
  const peers = new Map([1, 2, 3].map(id => [id, player(id)]));
  const local = new Player();
  local.setLeadAppearance(avatarAppearance(curlyAvatar));

  for (const [available, remaining] of [[57, 41], [65, 36]]) {
    models.begin(camera.position, detail);
    leaveRounds(models, available);
    render(context, peers);
    assert.equal(models.remaining('round'), remaining);

    const heads = models.remaining('pedHead');
    const torsos = models.remaining('pedTorso');
    local.draw(models, 1);
    assert.equal(models.remaining('pedHead'), heads - 1);
    assert.equal(models.remaining('pedTorso'), torsos - 1);
    models.finish();
  }
});

test('a generated nameplate updates when the next occupant reuses a seat between frames', t => {
  const context = renderer(t);
  const {body, models} = context;
  models.begin();
  render(context, new Map([[1, player(1)]]));
  const plate = body.children[0].children[0];
  assert.equal(plate.textContent, 'Teal Heron 42');

  models.begin();
  render(context, new Map([[1, {...player(1), name: 'Silver Heron 22'}]]));
  assert.equal(body.children[0].children[0], plate, 'no extra DOM slot is created');
  assert.equal(plate.textContent, 'Silver Heron 22');
});

test('replica room rendering uses room-local poses and hides peers in other scopes', t => {
  const {body, camera, models, view} = renderer(t);
  const room = replicaRoom(10, 0);
  const origin = REPLICA_ROOM_ORIGIN;
  camera.position.set(origin, 1.9, origin + 6);
  camera.lookAt(origin, 1.6, origin - 2);
  camera.updateMatrixWorld();
  const neighbors = new Map([
    [1, {...player(1), b: room, pose: {x: 0, y: .1, z: 2, r: 0}}],
    [2, {...player(2), b: replicaRoom(10, 1)}],
    [3, {...player(3), b: 0}],
  ]);
  const checked = [];
  models.begin();
  view.draw(models, camera, neighbors, (x, z, y) => { checked.push({x, z, y}); return true; }, new Set(), {w: 960, h: 600}, REPLICA_ONLINE_MAP, room);
  const plates = body.children[0].children;
  assert.deepEqual(checked, [{x: origin, z: origin + 2, y: 1.1}]);
  assert.equal(plates.length, 1);
  assert.equal(plates[0].hidden, false);
  assert.match(plates[0].style.transform, /^translate\(/);
});
