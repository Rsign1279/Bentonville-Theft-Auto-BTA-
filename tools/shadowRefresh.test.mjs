import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/shadowRefresh.ts', import.meta.url))],
  bundle: true, format: 'esm', write: false,
});
const {ShadowRefresh} = await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function view(x = 0, turn = 0) {
  const matrix = new Float32Array(16);
  matrix[8] = Math.sin(turn);
  matrix[10] = Math.cos(turn);
  matrix[12] = x;
  return matrix;
}

test('steady shadow refreshes are bounded and rain reuses the depth map longer', () => {
  const captures = (quality, wet) => {
    const budget = new ShadowRefresh();
    const camera = view();
    let passes = 0;
    for (let frame = 0; frame < 60; frame++) {
      if (budget.update(frame/60, 0, 0, camera, quality, wet, frame === 0)) passes++;
    }
    return passes;
  };
  assert.equal(captures('balanced', 0), 8);
  assert.ok(captures('cinematic', 0) > captures('cinematic', 1));
  assert.ok(captures('cinematic', 1) < captures('balanced', 0));
});

test('shadow time bounds yield to camera cuts, large moves, turns and resets', () => {
  const budget = new ShadowRefresh();
  assert.equal(budget.update(5, 0, 0, view(), 'cinematic', 0, false), true);
  assert.equal(budget.update(5.02, .2, 0, view(.2, .012), 'cinematic', 0, false), false);
  assert.equal(budget.update(5.04, 0, 0, view(0, .3), 'cinematic', 1, false), true);
  assert.equal(budget.update(5.05, 6, 0, view(6, .3), 'cinematic', 1, false), true);
  assert.equal(budget.update(5.06, 6, 0, view(6, .3), 'cinematic', 1, true), true);
  assert.equal(budget.update(0, 6, 0, view(6, .3), 'cinematic', 1, false), true);
  budget.invalidate();
  assert.equal(budget.update(.01, 6, 0, view(6, .3), 'cinematic', 1, false), true);
});
