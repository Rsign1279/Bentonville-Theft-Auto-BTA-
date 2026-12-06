import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { AdaptiveResolution } from './src/core/graphics';
      export { RenderTiming } from './src/core/renderTiming';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const { AdaptiveResolution, RenderTiming } =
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
