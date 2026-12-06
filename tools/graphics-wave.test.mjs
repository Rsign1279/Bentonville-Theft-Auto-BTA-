import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { goldenHour, shadowSunFloor, GOLDEN_TOP, CLOUD_WIND_DRIFT } from './src/systems/weather';
      export { blink, idleShift, mouthShape, drawFace } from './src/entities/faces';
      export { planNeonSigns, neonStrength, NEON_NAMES, NEON_MAX_SIGNS, NEON_MIN_HEIGHT } from './src/world/neonSigns';
      export { setNeonReflections, neonReflectionStrength } from './src/core/remasterRendering';
      export { Color } from 'three';
    `,
    resolveDir: root,
  },
  bundle: true, format: 'esm', write: false,
});
const m = await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const altitudeAt = hour => Math.sin((hour - 6) * Math.PI * 2 / 24);

test('golden hour is exactly zero at the matched Classic day hour and peaks near sunset', () => {
  assert.equal(m.goldenHour(altitudeAt(16.15)), 0);
  assert.equal(m.goldenHour(altitudeAt(12)), 0);
  assert.equal(m.goldenHour(altitudeAt(1)), 0);
  const dusk = m.goldenHour(altitudeAt(17.6));
  assert.ok(dusk > .5, `dusk glow ${dusk}`);
  assert.ok(m.goldenHour(altitudeAt(17.6)) > m.goldenHour(altitudeAt(17)));
});

test('shadow sun sits lower (longer shadows) only while golden', () => {
  assert.equal(m.shadowSunFloor(0), 17);
  assert.ok(m.shadowSunFloor(1) < 10);
});

test('clouds drift with the regional wind only (classic offset unchanged)', () => {
  const weather = source('src/systems/weather.ts');
  assert.match(weather, /this\.regionalBlend > 0 && local\) this\.windDrift/);
  assert.match(weather, /local\.windX \* this\.regionalBlend \* CLOUD_WIND_DRIFT/);
  assert.ok(m.CLOUD_WIND_DRIFT > 0);
});

test('faces blink briefly, stagger by seed, and idle shifts fade when walking', () => {
  let closed = 0;
  for (let i = 0; i < 1000; i++) if (m.blink(i * .01, 2) < 1) closed++;
  assert.ok(closed > 0 && closed < 60, `closed frames ${closed}`);
  assert.ok(m.blink(.07, 0) < 1 && m.blink(.07, 0) >= .12);
  assert.notEqual(m.blink(.05, 0), m.blink(.05, 1));
  const still = m.idleShift(3, 1, 0), walking = m.idleShift(3, 1, 1);
  assert.ok(Math.abs(still.hip) > 0 && Math.abs(still.hip) <= .028);
  assert.equal(walking.hip, 0);
  for (let s = 0; s < 3; s++) assert.ok(m.mouthShape(s).w > 0);
});

test('drawFace only adds box instances (no new draw batches)', () => {
  const shapes = new Set();
  m.drawFace({ part: type => shapes.add(type) }, 0, 1.7, .17, 1, 4, 10);
  assert.deepEqual([...shapes], ['box']);
});

test('neon signs use original names, are deterministic, and stay dark by day', () => {
  for (const name of m.NEON_NAMES) assert.match(name, /^[A-Z ]+$/);
  const footprints = Array.from({ length: 30 }, (_, i) => ({ x: (i % 6) * 20 - 50, z: Math.floor(i / 6) * 20 - 40, w: 10, d: 8, h: 6, style: i % 3 ? 'shop' : 'house', face: 'S' }));
  const a = m.planNeonSigns(footprints), b = m.planNeonSigns(footprints);
  assert.deepEqual(a, b);
  assert.ok(a.length > 0 && a.length <= m.NEON_MAX_SIGNS);
  for (const sign of a) {
    // Blade signs hang above the storefront sign band and project off the wall.
    assert.ok(sign.y - sign.height / 2 > 3.7, `sign bottom ${sign.y - sign.height / 2}`);
    assert.ok(m.NEON_MIN_HEIGHT >= 4);
    const footprint = footprints.find(f => Math.abs(f.x - sign.x) < f.w && Math.abs(f.z - sign.z) < 6);
    assert.ok(footprint && sign.z - footprint.z > footprint.d / 2, 'projects out from the facade');
  }
  assert.equal(m.neonStrength(0), 0);
  assert.equal(m.neonStrength(.05), 0);
  assert.equal(m.neonStrength(1), 1);
  m.setNeonReflections([{ x: 0, z: 0, width: 1, color: new m.Color(1, 0, 1) }], 0);
  assert.equal(m.neonReflectionStrength(), 0);
  m.setNeonReflections([], 1);
  assert.equal(m.neonReflectionStrength(), 0);
});

test('software tier builds no neon mesh and the wet sheen skips neon when unlit', () => {
  const storefronts = source('src/world/remasterStorefronts.ts');
  assert.match(storefronts, /this\.neon = software \? null : new NeonSigns/);
  const rendering = source('src/core/remasterRendering.ts');
  assert.match(rendering, /if \( rmNeonStrength > 0\.0 \)/);
  const flat = rendering.slice(rendering.indexOf('const FRAG_FLAT ='), rendering.indexOf('/** Blinn-Phong'));
  assert.doesNotMatch(flat, /rmNeon/);
});
