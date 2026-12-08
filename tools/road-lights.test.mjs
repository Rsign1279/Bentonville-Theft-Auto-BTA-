import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `export {PerspectiveCamera, Scene} from 'three'; export * from './src/world/roadLights'`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', write: false,
});
const {PerspectiveCamera, Scene, registerRoadLight, installRoadLights} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`,
);

function camera() {
  const view = new PerspectiveCamera(54, 16 / 9, .08, 500);
  view.position.set(0, 4, 12);
  view.lookAt(0, 0, 0);
  view.updateMatrixWorld(true);
  return view;
}

test('nearby road lamps share one bounded mesh without adding world lights', () => {
  const scene = new Scene();
  const view = camera();
  for (let z = -6; z > -65; z -= 3) for (const x of [-4, 3]) {
    registerRoadLight(scene, x, z, 5, 0xffdfa5);
  }
  registerRoadLight(scene, 0, -24, 1.1, 0xffffaa);
  const update = installRoadLights(scene, () => .06, 5);
  update(view, 1, .3, true);
  assert.equal(scene.children.length, 1);
  const [mesh] = scene.children;
  assert.equal(mesh.visible, true);
  assert.equal(mesh.geometry.drawRange.count, 24 * 150);
  assert.equal(mesh.layers.mask, 1 << 5);
  assert.equal(scene.children.some(child => child.isLight), false);
  assert.equal(mesh.castShadow, false);
});

test('ground updates track seeded elevation and exclude duplicate or decorative fixtures', () => {
  const scene = new Scene();
  registerRoadLight(scene, .10, 0, 4.8, 0xffe0af);
  registerRoadLight(scene, 0, 0, 5.2, 0xffe0af);
  registerRoadLight(scene, 3, -3, 1.7, 0xffe0af);
  const groundAt = (x, z) => x * .08 - z * .06;
  const update = installRoadLights(scene, groundAt);
  update(camera(), .8, 0, true);
  const {geometry} = scene.children[0];
  assert.equal(geometry.drawRange.count, 150);
  const p = geometry.attributes.position;
  for (let i = 0; i < 36; i++) {
    assert.ok(Math.abs(p.getY(i) - groundAt(p.getX(i), p.getZ(i)) - .036) < .00001);
  }
});

test('daylight, disabled mode and distant or behind-camera fixtures produce no draw', () => {
  const scene = new Scene();
  registerRoadLight(scene, 0, -200, 5, 0xffe7ae);
  registerRoadLight(scene, 0, 43, 5, 0xffe7ae);
  registerRoadLight(scene, 1, -3, 5, 0xffe7ae);
  const update = installRoadLights(scene, () => .06);
  const view = camera();
  const [mesh] = scene.children;
  update(view, 1, 0, true);
  assert.equal(mesh.geometry.drawRange.count, 150);
  assert.equal(mesh.visible, true);
  update(view, 1, 0, false);
  assert.equal(mesh.visible, false);
  update(view, 0, 0, true);
  assert.equal(mesh.visible, false);
  update(view, 1, 0, true);
  assert.equal(mesh.visible, true);
});
