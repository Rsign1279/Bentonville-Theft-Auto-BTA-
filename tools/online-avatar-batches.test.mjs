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
      export {encodeAvatar} from './src/entities/avatars';
      export {RemoteView} from './src/online/remoteView';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {Scene, PerspectiveCamera, Models, Player, Vehicle, encodeAvatar, RemoteView} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

function testElement() {
  return {children: [], textContent: '', style: {}, classList: {toggle() {}},
    appendChild(child) { this.children.push(child); }, setAttribute() {}};
}

function renderer(t) {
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
  const models = new Models(scene, true);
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
