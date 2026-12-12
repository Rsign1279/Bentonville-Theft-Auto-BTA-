// Round six face bake (tools/characters/faces/): the shipped atlases keep their size ceilings, their alpha
// outside the irises and their pixels outside the edited rects; the iris is a tintable grey; every person gets
// an eye colour (tints[5]) and the runtime's default is the baked brown.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { CEILING, MIN_PSNR, compare, halfRects } from './characters/faces/params.mjs';
import { appearanceFor, seedFor, regionOrder, eyeColors, defaultEyeColor, eyeColorFor } from '../src/characters/appearance.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'public/characters');
const edits = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/characters/faces/edits.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
const decode = async (f) => (await sharp(path.join(PUB, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const fixed = regionOrder.indexOf('fixed');

test('face atlases: within the size ceilings, recorded in the manifest and edits.json', () => {
  for (const [f, cap] of Object.entries(CEILING)) {
    const bytes = fs.statSync(path.join(PUB, f)).size;
    assert.ok(bytes <= cap, `${f} ${bytes} > ${cap}`);
    assert.equal(edits.shipped[f].bytes, bytes, `${f}: edits.json is stale (rerun composite.mjs)`);
    assert.ok(edits.shipped[f].psnrOutsideEdits >= MIN_PSNR[f], `${f} PSNR ${edits.shipped[f].psnrOutsideEdits}`);
  }
  assert.equal(manifest.files.atlas2k.bytes, fs.statSync(path.join(PUB, 'atlas-2k.webp')).size);
  assert.equal(manifest.files.atlas1k.bytes, fs.statSync(path.join(PUB, 'atlas-1k.webp')).size);
});

test('face atlases: alpha unchanged outside the irises', async () => {
  for (const [f, rects] of [['atlas-2k.webp', edits.irisRects2k], ['atlas-1k.webp', halfRects(edits.irisRects2k)]]) {
    const { data, info } = await decode(f);
    const { digestB } = compare(data, data, info.width, [], rects);
    assert.equal(digestB, edits.pristineAlphaDigest[f], `${f}: alpha changed outside the irises`);
  }
});

test('face atlases: pixels outside the edited rects match the pre-face atlases', async (t) => {
  const show = (f) => { try { return execFileSync('git', ['-C', ROOT, 'show', `${edits.base}:public/characters/${f}`], { maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
  for (const [f, rects] of [['atlas-2k.webp', edits.edited2k], ['atlas-1k.webp', halfRects(edits.edited2k)]]) {
    const before = show(f);
    if (!before) { t.skip(`base commit ${edits.base} not in this clone`); return; }
    const a = await sharp(before).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const b = await decode(f);
    const { psnr } = compare(a.data, b.data, a.info.width, rects, []);
    assert.ok(psnr >= MIN_PSNR[f], `${f} PSNR outside edits ${psnr.toFixed(2)} dB`);
  }
});

test('face atlases: the iris is neutral grey at half brightness with alpha 255, the pupil untinted (128)', async () => {
  const { data, info } = await decode('atlas-2k.webp');
  const S = info.width;
  for (const [cx, cy, r] of edits.irisDiscs2k) {
    let n = 0, lum = 0, chroma = 0;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < 0.55 * r || d > 0.85 * r) continue;
      const o = (y * S + x) * 4;
      assert.equal(data[o + 3], 255, `iris texel ${x},${y} alpha ${data[o + 3]}`);
      const c = [0, 1, 2].map((k) => s2l(data[o + k] / 255));
      lum += (c[0] + c[1] + c[2]) / 3; chroma += Math.max(...c) - Math.min(...c); n++;
    }
    assert.ok(n > 300, `${n} iris texels`);
    assert.ok(lum / n > 0.35 && lum / n < 0.65, `iris mean linear ${(lum / n).toFixed(3)}`);
    assert.ok(chroma / n < 0.02, `iris chroma ${(chroma / n).toFixed(3)}`);
    const o = (Math.floor(cy) * S + Math.floor(cx)) * 4;
    assert.equal(data[o + 3], 128, 'pupil keeps the fixed (untinted) alpha');
    assert.ok(data[o] < 40 && data[o + 1] < 40 && data[o + 2] < 40, 'pupil stays dark');
  }
  // the runtime default reproduces the old baked iris (its mean colour) on the grey: tint = mean / (2 * 0.5)
  const def = [16, 8, 0].map((s) => s2l(((defaultEyeColor >> s) & 255) / 255));
  edits.defaultEyeLinear.forEach((v, k) => assert.ok(Math.abs(def[k] - v) < 0.004, `default eye channel ${k}: ${def[k]} vs baked ${v}`));
});

test('eye colour: tints[5] on every path, seeded and weighted, default dark brown', () => {
  const variants = manifest.variants;
  const palette = new Set(eyeColors.map(([c]) => c));
  const counts = new Map();
  for (let i = 0; i < 4000; i++) {
    const a = appearanceFor({ seed: seedFor(i, { variant: i }) }, variants);
    assert.ok(palette.has(a.tints[fixed]), `street eye ${a.tints[fixed].toString(16)}`);
    assert.deepEqual(a, appearanceFor({ seed: seedFor(i, { variant: i }) }, variants));
    counts.set(a.tints[fixed], (counts.get(a.tints[fixed]) ?? 0) + 1);
    assert.equal(a.tints[fixed], eyeColorFor(seedFor(i, { variant: i }), a.tints[0]), 'drawn from the person\'s skin tone');
  }
  assert.equal(counts.size, eyeColors.length, 'every palette colour appears on the street');
  const brown = (counts.get(defaultEyeColor) ?? 0) / 4000;
  assert.ok(brown > 0.4 && brown < 0.75, `dark brown share ${brown}`);
  for (let i = 0; i < 200; i++) {
    const cop = appearanceFor({ seed: i, cop: true }, variants);
    assert.ok(palette.has(cop.tints[fixed]));
    const lead = appearanceFor({ seed: i, lead: { jacket: 0x3f5a78, trousers: 0x6b6250, hairStyle: 'short' } }, variants);
    assert.equal(lead.tints[fixed], defaultEyeColor);
    const cast = appearanceFor({ seed: i, palette: { jacket: 0x3f5a78, trousers: 0x6b6250, skin: 0x8d5a40, hair: 0x140e0b } }, variants);
    assert.equal(cast.tints[fixed], defaultEyeColor);
  }
  for (let s = 0; s < 500; s++) assert.ok(eyeColors.slice(0, 2).some(([c]) => c === eyeColorFor(s, 0x573626)), 'deep skin draws browns only');
});
