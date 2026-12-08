import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/surfaceCompression.ts', import.meta.url))],
  bundle: true, format: 'esm', write: false,
});
const { encodeGrayBc1 } = await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));

function decodeBlock(data) {
  const view = new DataView(data.buffer, data.byteOffset, 8);
  const high = (view.getUint16(0, true) >> 5) & 63;
  const low = (view.getUint16(2, true) >> 5) & 63;
  const palette = [high, low, (2 * high + low) / 3, (high + 2 * low) / 3];
  const indices = view.getUint32(4, true);
  return Array.from({ length: 16 }, (_, pixel) => Math.round(palette[(indices >>> (2 * pixel)) & 3] * 255 / 63));
}

test('BC1 encodes grayscale selectors and retains neutral constant blocks', () => {
  const pixels = Uint8Array.from({ length: 64 }, (_, i) => i % 8 < 4 ? 183 + i % 4 * 18 : 255);
  const [mip] = encodeGrayBc1(pixels, 8);
  const left = decodeBlock(mip.data);
  assert.ok(left.every((value, i) => Math.abs(value - (183 + i % 4 * 18)) <= 4));
  assert.ok(decodeBlock(mip.data.subarray(8)).every(value => value === 255));
});

test('BC1 retains every mip through 1 texel in the compressed byte budget', () => {
  const mips = encodeGrayBc1(new Uint8Array(512 * 512).fill(177), 512);
  assert.deepEqual(mips.map(({ width }) => width), [512, 256, 128, 64, 32, 16, 8, 4, 2, 1]);
  assert.equal(mips.reduce((total, { data }) => total + data.length, 0), 174776);
  assert.ok(decodeBlock(mips.at(-1).data).every(value => Math.abs(value - 177) <= 4));
  assert.throws(() => encodeGrayBc1(new Uint8Array(9), 3), RangeError);
});
