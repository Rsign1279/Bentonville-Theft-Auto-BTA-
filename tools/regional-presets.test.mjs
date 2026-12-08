import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [module]} = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/graphics.ts', import.meta.url))],
  format: 'esm', write: false,
});
const {getGraphicsProfile, graphicsDefaults, graphicsLabels, isGraphicsPreset, saveGraphicsPreset} =
  await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));

const gpu = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060, OpenGL 4.6)';
const cpu = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)';
const preferenceKey = 'bta6ix.graphics-preset';

function renderer(adapter, exposeExtension = true, textureSize = 8192) {
  return {
    RENDERER: 0x1f01,
    MAX_TEXTURE_SIZE: 0x0d33,
    getExtension(name) {
      assert.equal(name, 'WEBGL_debug_renderer_info');
      return exposeExtension ? {UNMASKED_RENDERER_WEBGL: 0x9246} : null;
    },
    getParameter(parameter) {
      if (parameter === this.MAX_TEXTURE_SIZE) return textureSize;
      assert.equal(parameter, exposeExtension ? 0x9246 : this.RENDERER);
      return adapter;
    },
  };
}

function preferences(t, initial, deviceMemory) {
  const window = {location: {search: ''}};
  const values = new Map(initial ? [[preferenceKey, initial]] : []);
  const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
  const navigator = {deviceMemory};
  for (const [key, value] of Object.entries({window, localStorage: storage, navigator})) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  return {window, storage, navigator};
}

test('auto uses High on hardware and the Low fallback on software renderers', t => {
  preferences(t);
  const capable = graphicsDefaults(renderer(gpu));
  assert.equal(capable.adapter, gpu);
  assert.equal(capable.software, false);
  assert.equal(capable.preset, 'high');
  assert.deepEqual(capable.profile, {quality: 'balanced', resolution: 1, distance: 265, shadows: 1});

  for (const adapter of [cpu, 'llvmpipe (LLVM 19.1.7)', 'Microsoft Basic Render Driver']) {
    const fallback = graphicsDefaults(renderer(adapter, adapter === cpu));
    assert.equal(fallback.adapter, adapter);
    assert.equal(fallback.software, true);
    assert.equal(fallback.preset, 'low');
    assert.deepEqual(fallback.profile, {quality: 'performance', resolution: .4, distance: 180, shadows: 0});
  }
});

test('all four menu presets resolve to usable hardware and software profiles', () => {
  assert.deepEqual(graphicsLabels, {low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra'});
  const labels = Object.keys(graphicsLabels);
  assert.ok(labels.every(isGraphicsPreset));
  assert.equal(isGraphicsPreset('constructor'), false);
  assert.deepEqual(labels.map(preset => getGraphicsProfile(preset, false)), [
    {quality: 'performance', resolution: .7, distance: 180, shadows: 0},
    {quality: 'balanced', resolution: .8, distance: 250, shadows: 0},
    {quality: 'balanced', resolution: 1, distance: 265, shadows: 1},
    {quality: 'cinematic', resolution: 1, distance: 385, shadows: 1},
  ]);
  assert.deepEqual(labels.map(preset => getGraphicsProfile(preset, true)), [
    {quality: 'performance', resolution: .4, distance: 180, shadows: 0},
    {quality: 'balanced', resolution: .4, distance: 180, shadows: 0},
    {quality: 'balanced', resolution: .55, distance: 180, shadows: 0},
    {quality: 'cinematic', resolution: .7, distance: 180, shadows: 0},
  ]);
});

test('constrained hardware automatically uses Medium and still accepts an explicit choice', t => {
  const {window, navigator} = preferences(t, null, 4);
  assert.equal(graphicsDefaults(renderer(gpu)).preset, 'medium');
  assert.equal(graphicsDefaults(renderer(cpu)).preset, 'low');

  navigator.deviceMemory = 8;
  assert.equal(graphicsDefaults(renderer(gpu, true, 2048)).preset, 'medium');
  assert.equal(graphicsDefaults(renderer('ANGLE (Intel(R) HD Graphics 4000)')).preset, 'medium');
  assert.equal(graphicsDefaults(renderer('ANGLE (Qualcomm, Adreno (TM) 420)')).preset, 'medium');
  assert.equal(graphicsDefaults(renderer('ANGLE (Intel(R) Iris(R) Xe Graphics)')).preset, 'high');
  assert.equal(graphicsDefaults(renderer('WebKit WebGL', false, null)).preset, 'high');

  window.location.search = '?quality=high';
  assert.equal(graphicsDefaults(renderer(gpu, true, 2048)).preset, 'high');
});

test('explicit quality overrides preferences and the legacy URLs keep their software budget', t => {
  const {window} = preferences(t, 'medium');
  window.location.search = '?quality=ultra';
  let result = graphicsDefaults(renderer(cpu));
  assert.equal(result.preset, 'ultra');
  assert.equal(result.legacyQuery, false);
  assert.equal(result.resolution, .7);

  for (const [quality, preset] of Object.entries({performance: 'low', balanced: 'high', cinematic: 'ultra'})) {
    window.location.search = `?quality=${quality}`;
    result = graphicsDefaults(renderer(cpu));
    assert.equal(result.preset, preset);
    assert.equal(result.legacyQuery, true);
    assert.deepEqual(result.profile, {quality, resolution: .4, distance: 180, shadows: 0});
  }

  window.location.search = '?quality=cinematic';
  assert.deepEqual(graphicsDefaults(renderer(gpu)).profile,
    {quality: 'cinematic', resolution: 1, distance: 385, shadows: 1});
});

test('saving a menu choice survives a later load and blocked storage falls back to auto', t => {
  const {window, storage} = preferences(t, 'invalid');
  assert.equal(graphicsDefaults(renderer(gpu)).preset, 'high');
  saveGraphicsPreset('medium');
  window.location.search = '?quality=invalid';
  assert.equal(graphicsDefaults(renderer(gpu)).preset, 'medium');
  assert.equal(graphicsDefaults(renderer(cpu)).preset, 'medium');

  storage.getItem = storage.setItem = () => { throw new Error('storage denied'); };
  assert.doesNotThrow(() => saveGraphicsPreset('ultra'));
  assert.equal(graphicsDefaults(renderer(cpu)).preset, 'low');
});
