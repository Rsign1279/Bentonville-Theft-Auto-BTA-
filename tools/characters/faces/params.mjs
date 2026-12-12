// Face bake strengths and the shipping gates (shared by composite.mjs and tools/character-faces.test.mjs).
import crypto from 'node:crypto';
import sharp from 'sharp';

/** Strengths. Factors multiply the linear texel colour; distances in 2k texels unless noted. */
export const FACE = Object.freeze({
  pad: 4, floor: 0, // gutter the edit factors spread into around the head island (the atlas gutter)
  ao: 0.55, aoLong: 0.6, warm: [0.78, 1.0, 1.1], aoBlur: 1.2, // AO depth, share of the 0.25 m term, per-channel (warm) scale
  hiddenDepth: -0.001, hiddenBlur: 4, // metres inside the eyeball sphere; fill blur (texels)
  brow: 0.45, browHue: [0.92, 1.0, 1.04], browBlur: 2.0,
  upperLash: 0.55, lowerLash: 0.18, lashWidth: [0.0008, 0.0025], lashBlur: 1.5, eyeHalfWidth: 0.0145, // metres
  lipReach: 0.03, lipRatio: [1.08, 1.35], lipTint: [0.04, 0.16, 0.12], // metres; R/G vs skin; darkening per channel
  seam: 0.35, seamWidth: [0.8, 3.0], seamHue: [0.85, 1.0, 1.0],
  irisContrast: 1.0, lid: 0.35, lidFrom: 0.2, corner: 0.18, limbal: 0.3, scleraWarm: [0.96, 0.94, 0.93],
  licenceLine: 'The face shading in `atlas-2k.webp` and `atlas-1k.webp` (ambient occlusion, brow and lash shading, lips, sclera, grey iris for the per-person eye colour) is baked on top by `tools/characters/faces/` (this repository) from these same shipped CC0 files; it is CC0-1.0 as well.',
});

/** Ceilings: the shipped sizes before the face bake. */
export const CEILING = Object.freeze({ 'atlas-2k.webp': 716542, 'atlas-1k.webp': 217724 });
export const MIN_PSNR = Object.freeze({ 'atlas-2k.webp': 42, 'atlas-1k.webp': 40 });

const inside = (rects, x, y) => rects.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
/** 1k rects of 2k rects (halved, grown by the downsample filter's reach). */
export const halfRects = (rects, grow = 2) => rects.map(([x0, y0, x1, y1]) => [Math.floor(x0 / 2) - grow, Math.floor(y0 / 2) - grow, Math.ceil(x1 / 2) + grow, Math.ceil(y1 / 2) + grow]);

/** PSNR (dB) of RGB outside `rects`, and the alpha digests outside `alphaRects`. */
export function compare(a, b, size, rects, alphaRects) {
  let se = 0, n = 0, alphaDiff = 0;
  const ha = crypto.createHash('sha256'), hb = crypto.createHash('sha256');
  const rowA = Buffer.alloc(size), rowB = Buffer.alloc(size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const keepAlpha = !inside(alphaRects, x, y);
      rowA[x] = keepAlpha ? a[o + 3] : 0; rowB[x] = keepAlpha ? b[o + 3] : 0;
      if (keepAlpha && a[o + 3] !== b[o + 3]) alphaDiff++;
      if (inside(rects, x, y)) continue;
      for (let k = 0; k < 3; k++) { const d = a[o + k] - b[o + k]; se += d * d; n++; }
    }
    ha.update(rowA); hb.update(rowB);
  }
  return { psnr: se ? 10 * Math.log10((255 * 255 * n) / se) : Infinity, alphaDiff, digestA: ha.digest('hex'), digestB: hb.digest('hex') };
}

/** Checks encoded atlases against the pristine decoded ones. */
export async function gates({ files, pristine2k, pristine1k, edited2, irisRects, S, S1 }) {
  const dec = async (b) => (await sharp(b).ensureAlpha().raw().toBuffer());
  const c2 = compare(pristine2k, await dec(files['atlas-2k.webp']), S, edited2, irisRects);
  const c1 = compare(pristine1k, await dec(files['atlas-1k.webp']), S1, halfRects(edited2), halfRects(irisRects));
  const sizes = Object.fromEntries(Object.entries(files).map(([f, b]) => [f, { bytes: b.length, ceiling: CEILING[f] }]));
  const psnr = { 'atlas-2k.webp': +c2.psnr.toFixed(2), 'atlas-1k.webp': +c1.psnr.toFixed(2) };
  const alpha = { 'atlas-2k.webp': { diffOutsideIris: c2.alphaDiff, digest: c2.digestB }, 'atlas-1k.webp': { diffOutsideIris: c1.alphaDiff, digest: c1.digestB } };
  const pass = Object.entries(files).every(([f, b]) => b.length <= CEILING[f]) && c2.psnr >= MIN_PSNR['atlas-2k.webp'] && c1.psnr >= MIN_PSNR['atlas-1k.webp'] &&
    c2.alphaDiff === 0 && c1.alphaDiff === 0;
  return { sizes, psnr, alpha, pass };
}
