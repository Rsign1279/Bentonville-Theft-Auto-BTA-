import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Scene} from 'three'
export {installOzarkFoliage, OZARK_CANOPY_ANCHORS} from './src/world/remasterFoliage'`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {Scene, installOzarkFoliage, OZARK_CANOPY_ANCHORS} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

function stage(t) {
  const previous = globalThis.document;
  const paint = new Proxy({}, {get: () => () => new Proxy({}, {get: () => () => undefined})});
  globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => paint})};
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const scene = new Scene();
  installOzarkFoliage(scene);
  return scene;
}

test('square canopy is alpha-tested card clusters with wind that grows toward every leaf tip', t => {
  const scene = stage(t);
  const meshes = scene.children.filter(child => child.name.startsWith('ozark-canopy-mesh-'));
  assert.equal(meshes.length, 3, 'three quality tiers share one card sheet');
  for (const mesh of meshes) {
    assert.equal(mesh.material.alphaTest > .3, true, 'cards cut out instead of blending');
    assert.equal(mesh.material.transparent, false, 'no transparent sorting');
  }
  const [performance, balanced, cinematic] = meshes;
  assert.equal(performance.material.type, 'MeshLambertMaterial', 'the software tier stays cheapest');
  assert.ok(cinematic.geometry.drawRange.count > balanced.geometry.drawRange.count, 'higher tiers draw more cards');

  const wind = balanced.geometry.getAttribute('aWind');
  const uv = balanced.geometry.getAttribute('uv');
  const position = balanced.geometry.getAttribute('position');
  const cell = balanced.geometry.getAttribute('aCell');
  const centre = balanced.geometry.getAttribute('aCentre');
  assert.ok(cell && centre, 'every card carries its atlas cell and centre for the near-range switch');
  let tips = 0, roots = 0;
  const edges = [];
  for (let quad = 0; quad + 3 < position.count; quad += 4) {
    const top = Math.max(wind.getY(quad), wind.getY(quad + 1));
    const bottom = Math.max(wind.getY(quad + 2), wind.getY(quad + 3));
    assert.ok(top > bottom, 'the leaf tips move more than the card roots');
    if (bottom > 0) { tips += top; roots += bottom; }
    assert.ok(wind.getY(quad) < 4, 'wind weight stays inside the shader amplitude');
    for (let corner = 0; corner < 4; corner++) {
      assert.ok(uv.getX(quad + corner) >= 0 && uv.getX(quad + corner) <= 1);
      assert.ok(uv.getY(quad + corner) >= 0 && uv.getY(quad + corner) <= 1);
      assert.ok(cell.getX(quad + corner) >= 0 && cell.getX(quad + corner) < 4);
      assert.ok(cell.getY(quad + corner) >= 0 && cell.getY(quad + corner) < 2, 'coarse row; the shader adds the fine row');
    }
    const width = Math.hypot(position.getX(quad) - position.getX(quad + 1), position.getY(quad) - position.getY(quad + 1),
      position.getZ(quad) - position.getZ(quad + 1));
    assert.ok(width < 2.4, `cards stay under 2.4 m so no leaf reads oversized up close (${width.toFixed(2)})`);
    edges.push(width);
  }
  assert.ok(tips > roots, 'leaf tips carry the larger sway on every card');
  const meanEdge = edges.reduce((sum, edge) => sum + edge, 0) / edges.length;
  assert.ok(meanEdge < 1.85, `the average card is a spray fragment, not a crown (${meanEdge.toFixed(2)} m)`);

  const phase = new Set();
  for (let i = 0; i < position.count; i += 4) phase.add(Math.round(wind.getX(i) * 1e4));
  assert.ok(phase.size > OZARK_CANOPY_ANCHORS.length, 'each cluster keeps its own wind phase');
});

test('the square bed shrubs reuse the card sheet as one merged, alpha-cutout layer', t => {
  const scene = stage(t);
  const [mesh] = scene.children.filter(child => child.name === 'ozark-canopy-mesh-0');
  const {geometry} = mesh;
  const {starts, bounds} = mesh.userData;
  assert.equal(starts, undefined);
  const position = geometry.getAttribute('position');
  let shrubs = 0;
  for (let i = 0; i < position.count; i++) if (position.getY(i) < .6) shrubs++;
  assert.ok(shrubs > 200, `the hedges add low cards near the beds (${shrubs})`);
  assert.equal(mesh.material.name, 'bentonville-canopy-leaves-performance');
  assert.ok(geometry.boundingSphere.radius > 40);
});

test('canopy cards sample the fine atlas row inside 22 m and the coarse row beyond it', t => {
  const scene = stage(t);
  const mesh = scene.children.find(child => child.name === 'ozark-canopy-mesh-1');
  const shader = {uniforms: {}, vertexShader: ['#include <common>', '#include <uv_vertex>', '#include <begin_vertex>'].join('\n'),
    fragmentShader: ['#include <common>', '#include <lights_fragment_end>'].join('\n')};
  mesh.material.onBeforeCompile(shader);
  assert.ok(shader.uniforms.uEye, 'the program reads the main camera, not the shadow camera');
  assert.match(shader.vertexShader, /attribute vec2 aCell;/);
  assert.match(shader.vertexShader, /attribute vec2 aCentre;/);
  assert.match(shader.vertexShader, /1\.0 - step\(22\.0, distance\(uEye\.xz, aCentre\)\)/);
  assert.match(shader.vertexShader, /\(aCell\.x \+ uv\.x\) \/ 4\.0/);
  assert.match(shader.fragmentShader, /reflectedLight\.directSpecular \+= sunColor \* sunColor \* leafGlint/, 'leaves keep the sun glint');
  const depth = {uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>\n#include <begin_vertex>'};
  mesh.customDepthMaterial.onBeforeCompile(depth);
  assert.equal(depth.vertexShader.includes('aCell'), true, 'shadows cut the same cells as the colour pass');
});
