import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {PerspectiveCamera, Scene} from 'three'
export {registerRegionalTree, installRegionalTreeModels, sprayLeafShader} from './src/world/regionalTreeModels'`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {PerspectiveCamera, Scene, registerRegionalTree, installRegionalTreeModels, sprayLeafShader} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

function stage(t) {
  const previous = globalThis.document;
  globalThis.document = {createElement: () => ({getContext: () => new Proxy({}, {get: () => () => undefined})})};
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const scene = new Scene();
  const camera = new PerspectiveCamera(67, 16 / 9, .1, 220);
  camera.position.set(0, 3, 0);
  camera.lookAt(0, 4, -60);
  camera.updateMatrixWorld();
  return {scene, camera};
}

test('near trees keep a crossed card cluster per spray and far trees collapse to one impostor', t => {
  const {scene, camera} = stage(t);
  registerRegionalTree(scene, {x: -1.5, z: -12, height: 11, spread: 3.4, species: 'oak', tint: 0x64824f, bark: 0x74624d, seed: .31});
  registerRegionalTree(scene, {x: 2.5, z: -70, height: 12, spread: 3.8, species: 'maple', tint: 0x64824f, bark: 0x74624d, seed: .62});
  const update = installRegionalTreeModels(scene);
  update(camera, true, 4);
  const [canopy] = scene.children;
  const cards = canopy.geometry.index.count / 6;
  const spray = canopy.geometry.getAttribute('aSprayCell');
  assert.equal(cards, 2, 'each spray is two crossed quads');
  assert.equal(canopy.geometry.getAttribute('position').count, 8, 'four corners per crossed card');
  assert.equal(spray.count, canopy.instanceMatrix.count, 'the card sheet is shared by every instance');
  assert.ok(canopy.geometry.getAttribute('aImpostor'), 'the impostor switch travels with the instances');

  const near = canopy.instanceMatrix.array.slice(0, 16);
  assert.ok(near.every(Number.isFinite));
  assert.ok(canopy.count >= 40 && canopy.count <= 56 + 1,
    `the near tree keeps its spray budget and the far tree spends one card (${canopy.count})`);
  const impostor = canopy.geometry.getAttribute('aImpostor').array;
  assert.equal(impostor[canopy.count - 1], 1, 'the far tree is one billboard impostor');
  assert.equal(impostor[canopy.count - 2], 0, 'the near tree keeps its cards');
  assert.equal(canopy.castShadow, true);
  assert.ok(canopy.customDepthMaterial.map, 'shadow depth keeps the alpha cutout');
  assert.equal(canopy.count <= 28 * 63, true, 'the per-tree budget is unchanged');
});

test('the spray program slices one atlas cell per instance and billboards impostors', () => {
  const treeTime = {value: 0};
  const shader = {uniforms: {}, vertexShader: ['#include <common>', '#include <uv_vertex>', '#include <project_vertex>',
    '#include <worldpos_vertex>'].join('\n')};
  sprayLeafShader(treeTime)(shader);
  assert.equal(shader.uniforms.regionalTreeTime, treeTime);
  assert.match(shader.vertexShader, /#include <uv_vertex>\s+vMapUv = \(vMapUv \* \.972/);
  assert.match(shader.vertexShader, /vec3 sprayed = \(instanceMatrix \* vec4\(transformed, 1\.0\)\)\.xyz;/);
  assert.match(shader.vertexShader, /gl_Position = projectionMatrix \* mvPosition;/);
  assert.match(shader.vertexShader, /vec2\(mod\(aSprayCell, 4\.\), floor\(aSprayCell \* \.25\)\)\) \/ vec2\(4\., 2\.\)/);
  assert.match(shader.vertexShader, /if \(aImpostor > \.5\)/);
  assert.match(shader.vertexShader, /normalize\(cameraPosition - centre\)/);
});
