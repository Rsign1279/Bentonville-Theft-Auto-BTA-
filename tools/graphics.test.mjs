import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { AdaptiveResolution, displayDensity, characterBudget, realismBudget, vehicleBudget } from './src/core/graphics';
      export { RenderTiming } from './src/core/renderTiming';
      export { REFLECTION_EXCLUDED_LAYER, WetPuddles } from './src/core/remasterRendering';
      export { PerspectiveCamera, Scene, Vector4 } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const { AdaptiveResolution, displayDensity, characterBudget, realismBudget, vehicleBudget, RenderTiming, PerspectiveCamera, Scene, Vector4, REFLECTION_EXCLUDED_LAYER, WetPuddles } =
  await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));

function frames(adaptive, scale, elapsed, count) {
  for (let i = 0; i < count; i++) scale = adaptive.update(elapsed, scale);
  return scale;
}

test('adaptive hardware resolution responds to sustained load and restores detail gradually', () => {
  const adaptive = new AdaptiveResolution(.6, 1);
  assert.equal(adaptive.reset(1), 1);
  assert.equal(frames(adaptive, 1, .025, 24), .95);
  const minimum = frames(adaptive, .95, .041, 180);
  assert.equal(minimum, .6);
  const stillLow = frames(adaptive, minimum, .016, 100);
  assert.equal(stillLow, minimum);
  assert.equal(frames(adaptive, stillLow, .016, 100), .65);
  assert.equal(frames(adaptive, .65, .016, 2_000), 1);
});

test('software adaptive resolution begins with the current scale and stays in its render budget', () => {
  const adaptive = new AdaptiveResolution(.25, .55);
  assert.equal(adaptive.reset(.4), .4);
  assert.equal(frames(adaptive, .4, .18, 24), .25);
  assert.equal(frames(adaptive, .25, .016, 2_000), .55);
  assert.equal(adaptive.reset(1), .55);
});

test('replica software High and Ultra get bounded ambient rigs while Auto Low and legacy get no assets',()=>{
  const software=realismBudget('ultra',true,false);
  const crowd=characterBudget(software,'ultra',true,false,true);
  assert.equal(crowd.characters.slots,8);
  assert.equal(crowd.characters.lod0,4);
  assert.equal(crowd.characters.lod1Range,62);
  assert.equal(crowd.characters.ragdolls,0);
  assert.equal(crowd.characters.playerRig,true);
  assert.equal(crowd.characters.castShadows,false);
  assert.equal(crowd.probe.size,0);
  assert.equal(crowd.vehicles.lod1,0);
  assert.equal(characterBudget(software,'low',true,false,true),software);
  assert.equal(software.characters.slots,0);
  assert.equal(software.downloadBytes,0);
  assert.equal(characterBudget(software,'medium',true,false,true),software);
  const high=characterBudget(software,'high',true,false,true);
  assert.equal(high.characters.slots,5);
  assert.equal(high.characters.lod0,2);
  assert.equal(high.characters.ragdolls,0);
  assert.equal(high.characters.playerRig,undefined);
  assert.equal(characterBudget(software,'ultra',true,true,true),software);
  assert.equal(characterBudget(software,'ultra',true,false,false),software);
  const hardware=realismBudget('ultra',false,false);
  assert.equal(characterBudget(hardware,'ultra',false,false,true),hardware);
});

test('replica software High and Ultra permit a bounded moving fleet without changing Auto Low or hardware budgets',()=>{
  const software=realismBudget('high',true,false);
  const fleet=vehicleBudget(software,'high',true,false,true);
  assert.equal(fleet.vehicles.lod0,2);
  assert.equal(fleet.vehicles.lod1,8);
  assert.equal(fleet.vehicles.castShadows,false);
  assert.equal(fleet.probe.size,0);
  const ultra=vehicleBudget(software,'ultra',true,false,true);
  assert.equal(ultra.vehicles.lod0,4);
  assert.equal(ultra.vehicles.lod0Range,37);
  assert.equal(ultra.vehicles.lod1,10);
  assert.equal(ultra.vehicles.castShadows,false);
  assert.equal(ultra.probe.size,0);
  assert.equal(vehicleBudget(software,'medium',true,false,true),software);
  assert.equal(vehicleBudget(software,'low',true,false,true),software);
  assert.equal(vehicleBudget(software,'ultra',true,true,true),software);
  assert.equal(vehicleBudget(software,'ultra',true,false,false),software);
  const hardware=realismBudget('ultra',false,false);
  assert.equal(vehicleBudget(hardware,'ultra',false,false,true),hardware);
});

test('timing never reads a pending GPU result and makes software-only metrics explicit', () => {
  const software = new RenderTiming({}, false);
  software.begin();
  software.render(() => {}, false);
  assert.equal(software.stats.frames, 1);
  assert.equal(software.stats.gpuMs, null);

  const queries = [];
  let available = false;
  let reads = 0;
  const gl = {
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
    createQuery() {
      const query = {};
      queries.push(query);
      return query;
    },
    beginQuery() {},
    endQuery() {},
    deleteQuery() {},
    getQueryParameter(_, parameter) {
      if (parameter === this.QUERY_RESULT_AVAILABLE) return available;
      assert.ok(available);
      reads++;
      return 9_500_000;
    },
    getParameter: () => false,
  };
  const hardware = new RenderTiming(gl, true);
  for (let i = 0; i < 7; i++) {
    hardware.begin();
    hardware.render(() => {}, i % 3 === 0);
  }
  assert.equal(queries.length, 6);
  assert.equal(reads, 0);
  assert.equal(hardware.stats.shadowPasses, 3);
  available = true;
  hardware.begin();
  hardware.render(() => {}, false);
  assert.equal(hardware.stats.gpuSamples, 6);
  assert.equal(hardware.stats.gpuMs, 9.5);
});

test('wet reflections cull sites and reuse the capture until its next scheduled pass', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(59, 16 / 9, .07, 100);
  const puddles = new WetPuddles(scene, [{ x: 0, z: 3, w: 4, d: 2 }, { x: 0, z: -8, w: 4, d: 2 }]);
  camera.layers.enable(REFLECTION_EXCLUDED_LAYER);
  const mainCounters = { calls: 2, triangles: 9, lines: 3, points: 0 };
  const mainTarget = {};
  let target = mainTarget;
  let viewport;
  const renderer = {
    xr: { enabled: true },
    shadowMap: { autoUpdate: true, needsUpdate: true },
    state: { buffers: { depth: { setMask: () => {} } } },
    autoClear: true,
    info: { autoReset: true, render: { ...mainCounters, frame: 1 } },
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value; },
    render(renderedScene, reflectedCamera) {
      assert.equal(this.info.autoReset, false);
      assert.deepEqual(this.shadowMap, { autoUpdate: false, needsUpdate: false });
      assert.equal(renderedScene.matrixWorldAutoUpdate, false);
      assert.equal(puddles.mesh.visible, false);
      assert.equal(reflectedCamera.layers.isEnabled(REFLECTION_EXCLUDED_LAYER), false);
      viewport = target.viewport.clone();
      if (target.scissorTest) assert.ok(target.scissor.equals(target.viewport));
      this.info.render.frame++;
      this.info.render.calls += 7;
      this.info.render.triangles += 42;
      this.info.render.lines += 5;
    },
  };
  const aim = (x, z) => {
    camera.lookAt(x, .068, z);
    camera.updateMatrixWorld();
  };
  const frame = (now, cut = false) => {
    assert.ok(puddles.update(1, camera, true, cut, now));
    puddles.mesh.updateMatrixWorld();
    puddles.mesh.onBeforeRender(renderer, scene, camera, puddles.mesh.geometry, puddles.mesh.material, null);
    const { frame: _, ...counts } = renderer.info.render;
    assert.deepEqual(counts, mainCounters);
    assert.equal(renderer.info.autoReset, true);
    assert.deepEqual(renderer.shadowMap, { autoUpdate: true, needsUpdate: true });
    assert.equal(scene.matrixWorldAutoUpdate, true);
    assert.equal(target, mainTarget);
    assert.ok(renderer.xr.enabled);
  };

  camera.position.set(0, 3, 0);
  aim(0, -8);
  assert.equal(puddles.update(.1, camera, true), false);
  assert.equal(puddles.update(1, camera, false), false);
  frame(0);
  assert.equal(puddles.mesh.position.z, -8, 'chooses the visible site over a closer site behind the camera');
  const projection = puddles.mesh.material.uniforms.textureMatrix.value;
  const initialProjection = projection.clone();
  assert.ok(viewport.z * viewport.w < 320 * 160 / 4, 'captures only the map area sampled by the puddle');
  assert.equal(puddles.stats.capturePixels, viewport.z * viewport.w);
  for (const [x, y] of [[-.4, .2], [.35, -.3]]) {
    const position = new Vector4(x, y, 0, 1);
    const screen = position.clone().applyMatrix4(puddles.mesh.matrixWorld)
      .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    const capture = position.applyMatrix4(projection);
    assert.ok(Math.abs(capture.x / capture.w - (.5 - screen.x / screen.w / 2)) < 1e-10);
    assert.ok(Math.abs(capture.y / capture.w - (.5 + screen.y / screen.w / 2)) < 1e-10);
  }
  camera.position.x = .9;
  aim(0, -8);
  frame(17);
  assert.ok(projection.equals(initialProjection));
  assert.equal(puddles.stats.passes, 1);
  frame(84);
  assert.ok(!projection.equals(initialProjection));
  assert.equal(puddles.stats.passes, 2);
  frame(87, true);
  assert.equal(puddles.stats.passes, 3);

  aim(0, 3);
  frame(90);
  assert.equal(puddles.mesh.position.z, 3);
  assert.equal(puddles.stats.passes, 4);
  aim(15, 0);
  assert.equal(puddles.update(1, camera, true, false, 95), false);
  assert.equal(puddles.mesh.visible, false);
  aim(0, 3);
  frame(100);
  const { capturePixels, ...totals } = puddles.stats;
  assert.deepEqual(totals, { passes: 5, calls: 35, triangles: 210, width: 320, height: 160 });
  assert.ok(capturePixels < 5 * 320 * 160);

  camera.position.set(0, .3, -8);
  aim(0, -9);
  frame(110, true);
  assert.equal(viewport.x, 0);
  assert.equal(viewport.z, 320);
  assert.ok(viewport.w < 160 * .6, 'clips the footprint before projecting across the near plane');
  assert.equal(puddles.stats.capturePixels - capturePixels, viewport.z * viewport.w);
  const nearSample = new Vector4(0, .35, 0, 1);
  const nearClip = nearSample.clone().applyMatrix4(puddles.mesh.matrixWorld)
    .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  assert.ok(nearClip.w > 0 && Math.abs(nearClip.y) < nearClip.w);
  nearSample.applyMatrix4(projection);
  assert.ok(Math.abs(nearSample.x / nearSample.w - (.5 - nearClip.x / nearClip.w / 2)) < 1e-10);
  assert.ok(Math.abs(nearSample.y / nearSample.w - (.5 + nearClip.y / nearClip.w / 2)) < 1e-10);

  camera.setViewOffset(1920, 1080, 960, 0, 960, 1080);
  frame(120, true);
  assert.deepEqual(viewport.toArray(), [0, 0, 320, 160], 'retains the full capture for an asymmetric projection');
  puddles.dispose();
});

test('an offscreen puddle outline does not request a reflection even if its bounds intersect', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(59, 16 / 9, .07, 100);
  const puddles = new WetPuddles(scene, [{ x: 0, z: -8, w: 4, d: 4, yaw: Math.PI / 4 }]);
  camera.position.set(0, 3, 0);
  camera.lookAt(.35, -5.66, -4.99);
  camera.updateMatrixWorld();
  assert.ok(puddles.update(1, camera, true, true, 0));
  puddles.mesh.updateMatrixWorld();
  const renderer = { get info() { assert.fail('No nested render for an offscreen outline'); } };
  puddles.mesh.onBeforeRender(renderer, scene, camera, puddles.mesh.geometry, puddles.mesh.material, null);
  assert.equal(puddles.stats.passes, 0);
  puddles.dispose();
});

test('HiDPI detail respects quality, viewport size and conservative profiles', () => {
  assert.equal(displayDensity(2, 1280, 720, 'high', false), 2);
  assert.equal(displayDensity(3, 1920, 1080, 'ultra', false), 2);
  assert.equal(displayDensity(2, 1920, 1080, 'high', false), 1.5);
  assert.equal(displayDensity(2, 3840, 2160, 'ultra', false), 1.5);
  assert.equal(displayDensity(1, 960, 540, 'high', false), 1);
  assert.equal(displayDensity(2, 960, 540, 'medium', false), 1.5);
  assert.equal(displayDensity(2, 960, 540, 'ultra', true), 1.5);
});
