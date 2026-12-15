import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {coveragePreservingMips, replicaOpenTreeAtlas, replicaTreeAtlas, treeAlphaCut} from './src/world/replicaTreeAtlas'`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {coveragePreservingMips, replicaOpenTreeAtlas, replicaTreeAtlas, treeAlphaCut} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

test('mips keep the share of texels over the alpha cut', () => {
  const cell = 16, columns = 2, rows = 1, w = cell * columns, h = cell;
  const base = new Uint8Array(w * h * 4);
  // Cell 0: scattered thin leaves at 40% opacity-ish coverage with alpha just over the cut.
  for (let y = 0; y < h; y++) for (let x = 0; x < cell; x++) {
    const i = (y * w + x) * 4;
    base[i] = 90; base[i + 1] = 120; base[i + 2] = 60;
    base[i + 3] = ((Math.imul(x * 73 + 1, 2654435761) ^ Math.imul(y * 41 + 7, 1597334677)) >>> 11) % 2 ? 100 : 0;
  }
  const mips = coveragePreservingMips(base, w, h, cell, treeAlphaCut);
  assert.equal(mips.at(-1).width, 1);
  assert.equal(mips.length, 6);
  const share = (level, tile) => {
    const m = mips[level]; let n = 0;
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) if (m.data[(y * m.width + x) * 4 + 3] >= Math.ceil(treeAlphaCut * 255)) n++;
    return n / (tile * tile);
  };
  const want = share(0, cell);
  assert.ok(want > .3 && want < .7);
  assert.ok(share(1, 8) >= want * .6, 'level 1 coverage does not collapse (a plain box mip drops to 0 here)');
  assert.ok(share(2, 4) >= want * .6, 'level 2 coverage does not collapse (a plain box mip drops to 0 here)');
});

test('High atlas gets a custom mip chain, Low 1x atlas stays on generated mips', () => {
  const high = replicaOpenTreeAtlas(2);
  assert.equal(high.generateMipmaps, false);
  assert.equal(high.mipmaps.length, 12);
  const low = replicaTreeAtlas(1);
  assert.equal(low.generateMipmaps, true);
  assert.equal(low.mipmaps.length, 0);
  assert.equal(replicaTreeAtlas(2).generateMipmaps, true);
});
