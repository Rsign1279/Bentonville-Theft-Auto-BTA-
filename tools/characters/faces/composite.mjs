#!/usr/bin/env node
// Face bake, step 3: paints the baked face masks into the shipped atlases and re-encodes them.
// Reads the pristine atlases, manifest and LICENSES.md from the base commit (base.json), never the working copy,
// so a rerun gives the same bytes instead of stacking. Needs out/masks.bin from bake_faces.py.
// Usage: node tools/characters/faces/composite.mjs [--dry]   (--dry: measure and write out/ previews only)
//
// Edits (all multiplicative on the linear colour, skin alpha untouched):
//   head island (skin, tinted by skin tone at runtime): warm-tinted short AO + weak 0.25 m AO (under the chin),
//   brow shading from the projected brow cards, upper / lower lash line along the lid margins, lip tint, lip seam;
//   sclera: lid shadow, corner shading, limbal ring;
//   iris: neutral grey at half brightness with alpha 255 (tinted by tints[5] at runtime), pupils stay black at 128.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { FACE as FACE0, gates, halfRects } from './params.mjs';
import { eyeColors, defaultEyeColor } from '../../../src/characters/appearance.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const OUT = path.join(HERE, 'out');
const PUB = path.join(REPO, 'public/characters');
const base = JSON.parse(fs.readFileSync(path.join(HERE, 'base.json'), 'utf8'));
const dry = process.argv.includes('--dry');
// FACE_OVERRIDE='{"ao":0.4}' tries other strengths (forces --dry: the shipped files always use params.mjs)
const FACE = { ...FACE0, ...JSON.parse(process.env.FACE_OVERRIDE || '{}') };
if (process.env.FACE_OVERRIDE && !dry) throw new Error('FACE_OVERRIDE is for --dry runs only');
const pristine = (file) => execFileSync('git', ['-C', REPO, 'show', `${base.commit}:public/characters/${file}`], { maxBuffer: 64 << 20 });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055);
const LUT = Float32Array.from({ length: 256 }, (_, i) => s2l(i / 255));
const byte = (lin) => Math.max(0, Math.min(255, Math.round(255 * l2s(Math.min(1, lin)))));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ inputs
for (const [f, want] of Object.entries(base.pristine)) {
  const b = pristine(f);
  if (sha(b) !== want.sha256 || b.length !== want.bytes) throw new Error(`${f} at ${base.commit} is not the recorded pristine file`);
}
const decode = async (buf) => (await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
const p2 = await decode(pristine('atlas-2k.webp'));
const p1 = await decode(pristine('atlas-1k.webp'));
const S = p2.info.width, S1 = p1.info.width;
const L = JSON.parse(fs.readFileSync(path.join(OUT, 'masks.json'), 'utf8'));
const mbuf = fs.readFileSync(path.join(OUT, 'masks.bin'));
const plane = (k) => new Float32Array(mbuf.buffer, mbuf.byteOffset + L.planes.indexOf(k) * S * S * 4, S * S);
const P = Object.fromEntries(L.planes.map((k) => [k, plane(k)]));

// ------------------------------------------------------------------ helpers on a rect
function rectGrid([x0, y0, x1, y1]) { return { x0, y0, w: x1 - x0, h: y1 - y0 }; }
/** Chamfer distance (px) to the nearest texel where src is true, within a w x h grid. */
function distance(src, w, h) {
  const d = new Float32Array(w * h).fill(1e9);
  for (let i = 0; i < w * h; i++) if (src[i]) d[i] = 0;
  const a = 1, b = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + a);
    if (y > 0) { v = Math.min(v, d[i - w] + a); if (x > 0) v = Math.min(v, d[i - w - 1] + b); if (x < w - 1) v = Math.min(v, d[i - w + 1] + b); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + a);
    if (y < h - 1) { v = Math.min(v, d[i + w] + a); if (x < w - 1) v = Math.min(v, d[i + w + 1] + b); if (x > 0) v = Math.min(v, d[i + w - 1] + b); }
    d[i] = v;
  }
  return d;
}
/** Separable Gaussian blur of a w x h float grid, weighted by `weight` (normalised convolution). */
function blur(src, weight, w, h, sigma) {
  const r = Math.ceil(sigma * 3), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const pass = (v, wt, horiz) => {
    const ov = new Float32Array(w * h), ow = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sv = 0, sw = 0;
      for (let j = -r; j <= r; j++) {
        const xx = horiz ? x + j : x, yy = horiz ? y : y + j;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx, c = k[j + r] * wt[q];
        sv += c * v[q]; sw += c;
      }
      ov[y * w + x] = sv; ow[y * w + x] = sw;
    }
    for (let i = 0; i < w * h; i++) ov[i] = ow[i] > 1e-6 ? ov[i] / ow[i] : 0;
    return [ov, ow];
  };
  const [a, wa] = pass(src, weight, true);
  return pass(a, wa.map((x) => (x > 1e-6 ? 1 : 0)), false)[0];
}
/** Connected components (4-neighbour) of a boolean grid. */
function components(mask, w, h) {
  const id = new Int32Array(w * h).fill(-1), list = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || id[s] >= 0) continue;
    const stack = [s], texels = []; id[s] = list.length; let edge = false;
    while (stack.length) {
      const i = stack.pop(); texels.push(i);
      const x = i % w, y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]]) if (ok && mask[j] && id[j] < 0) { id[j] = list.length; stack.push(j); }
    }
    list.push({ texels, edge });
  }
  return { id, list };
}

// ------------------------------------------------------------------ head island
const head = rectGrid(L.headRect.map((v, i) => v + (i < 2 ? -FACE.pad : FACE.pad)));
const H = head.w * head.h;
const at = (i) => (head.y0 + ((i / head.w) | 0)) * S + head.x0 + (i % head.w);
const cov = new Uint8Array(H), covF = new Float32Array(H);
for (let i = 0; i < H; i++) { const c = P.head[at(i)]; covF[i] = c >= 0.5 ? 1 : 0; cov[i] = c >= 0.5 ? 1 : 0; }
const pos = (i) => [P.px[at(i)], P.py[at(i)], P.pz[at(i)]];
// Holes in the island (eyes, mouth): uncovered components that do not touch the rect border.
const holes = components(cov.map((c) => 1 - c), head.w, head.h).list.filter((c) => !c.edge && c.texels.length > 20);
function rimCentre(c) {
  const ring = new Set();
  for (const i of c.texels) for (const j of [i - 1, i + 1, i - head.w, i + head.w]) if (j >= 0 && j < H && cov[j]) ring.add(j);
  const p = [0, 0, 0]; for (const j of ring) { const q = pos(j); for (let k = 0; k < 3; k++) p[k] += q[k] / ring.size; }
  return p;
}
for (const c of holes) c.centre = rimCentre(c);
const mouthHole = holes.filter((c) => Math.abs(c.centre[0]) < 0.01 && c.centre[1] < -0.03).reduce((b, c) => (!b || c.texels.length > b.texels.length ? c : b), null);
if (!mouthHole || Math.abs(mouthHole.centre[0]) > 0.01 || mouthHole.centre[1] > -0.04) throw new Error(`mouth hole not found ${JSON.stringify(mouthHole?.centre)}`);
const holeMask = (c) => { const m = new Uint8Array(H); for (const i of c.texels) m[i] = 1; return m; };
const dMouth = distance(holeMask(mouthHole), head.w, head.h);

// Ambient occlusion: short range (creases, sockets, nostrils, ears) and weak 0.25 m (under the chin, sockets).
const F = Array.from({ length: 3 }, () => new Float32Array(H).fill(1));
const parts = {};
// Brow mask: the projected card coverage, blurred to brow-hair density and normalised so the brow core is 1.
const browRaw = blur(Float32Array.from({ length: H }, (_, i) => P.brow[at(i)]), covF, head.w, head.h, FACE.browBlur);
const browN = (() => { const v = []; for (let i = 0; i < H; i++) if (cov[i] && browRaw[i] > 0.02) v.push(browRaw[i]); v.sort((a, b) => a - b); return v[(v.length * 0.9) | 0] || 1; })();
const browB = browRaw.map((v) => Math.min(1, v / browN));
const lashB = blur(Float32Array.from({ length: H }, (_, i) => P.lash[at(i)]), covF, head.w, head.h, FACE.lashBlur);
// Lip mask: the source skin paints the lips pinker (R/G above the skin's) around the mouth.
const ratio = new Float32Array(H);
const ratios = [];
for (let i = 0; i < H; i++) {
  if (!cov[i]) continue;
  const o = at(i) * 4, r = LUT[p2.data[o]], g = LUT[p2.data[o + 1]];
  ratio[i] = r / Math.max(1e-4, g);
  if (Math.hypot(...pos(i).map((v, k) => v - [0, -0.02, 0][k])) < 0.05) ratios.push(ratio[i]);
}
ratios.sort((a, b) => a - b);
const skinRatio = ratios[(ratios.length / 2) | 0];
const lipRaw = Float32Array.from({ length: H }, (_, i) => {
  if (!cov[i]) return 0;
  const p = pos(i), m = mouthHole.centre;
  const near = 1 - smooth(FACE.lipReach * 0.7, FACE.lipReach, Math.hypot(p[0] - m[0], (p[1] - m[1]) * 1.6, p[2] - m[2]));
  return near * smooth(skinRatio * FACE.lipRatio[0], skinRatio * FACE.lipRatio[1], ratio[i]);
});
const lip = blur(lipRaw, covF, head.w, head.h, 1.2);
// The bake's AO is Monte Carlo; a light blur keeps its grain out of the encoder (it costs bytes and shows as noise).
const aoS = blur(Float32Array.from({ length: H }, (_, i) => P.ao_s[at(i)]), covF, head.w, head.h, FACE.aoBlur);
const aoL = blur(Float32Array.from({ length: H }, (_, i) => P.ao_l[at(i)]), covF, head.w, head.h, FACE.aoBlur * 2);
// Skin inside the eyeball (behind it, never seen) carries a painted eye in the source texture; a smooth fill from
// the lid around it saves bytes for the face edits and keeps its average skin-coloured in the mipmaps.
const hidden = Uint8Array.from({ length: H }, (_, i) => (cov[i] && P.eyed[at(i)] < FACE.hiddenDepth ? 1 : 0));
const fill = Array.from({ length: 3 }, (_, k) => blur(Float32Array.from({ length: H }, (_, i) => LUT[p2.data[at(i) * 4 + k]]),
  Float32Array.from({ length: H }, (_, i) => (cov[i] && !hidden[i] ? 1 : 0)), head.w, head.h, FACE.hiddenBlur));
for (let i = 0; i < H; i++) {
  if (!cov[i]) continue;
  const g = at(i);
  const occ = Math.max(0, 1 - (1 - aoS[i]) - FACE.aoLong * (1 - aoL[i]));
  // lash line: the lid margin, where the skin meets the eyeball (signed distance from its surface; the skin
  // tucked behind the eyeball counts as margin, so the eye reads dark once mipmapped), upper lid full,
  // lower lid light, faded toward the corners; the projected lash cards add density
  const d = P.eyed[g], up = smooth(-0.002, 0.003, P.eyey[g]);
  const side = 1 - smooth(0.6, 1.05, P.eyex[g] / FACE.eyeHalfWidth);
  const line = 1 - smooth(FACE.lashWidth[0], FACE.lashWidth[1], Math.max(0, d));
  const dens = 0.6 + 0.4 * Math.min(1, lashB[i] * 3);
  const lash = line * dens * (up * FACE.upperLash + (1 - up) * FACE.lowerLash) * (0.35 + 0.65 * side);
  const seam = (1 - smooth(FACE.seamWidth[0], FACE.seamWidth[1], dMouth[i])) * FACE.seam;
  const brow = Math.min(1, browB[i]) * FACE.brow;
  for (let k = 0; k < 3; k++) {
    let f = 1 - FACE.ao * FACE.warm[k] * (1 - occ);
    f *= 1 - brow * FACE.browHue[k];
    f *= 1 - lash;
    f *= 1 - lip[i] * FACE.lipTint[k];
    f *= 1 - seam * FACE.seamHue[k];
    // Darkening below the floor is dropped (and the rest shifted down by it): most of the face keeps its texels
    // exactly, which the encoder rewards; the floor is under one 8-bit step on mid-tone skin.
    F[k][i] = 1 - Math.max(0, 1 - f - FACE.floor) / (1 - FACE.floor);
  }
}
// Spread the factors over the gutter and into the eye / mouth holes, so filtering at the island border and the
// lid / lip rims never mixes edited with unedited texels.
{
  const near = new Int32Array(H).fill(-1);
  for (let i = 0; i < H; i++) if (cov[i]) near[i] = i;
  const inHole = new Uint8Array(H);
  for (const c of holes) for (const i of c.texels) inHole[i] = 1;
  for (let ring = 0; ring < 64; ring++) {
    let changed = false;
    const next = Int32Array.from(near);
    for (let i = 0; i < H; i++) {
      if (near[i] >= 0) continue;
      if (!inHole[i] && ring >= FACE.pad) continue;
      const x = i % head.w, y = (i / head.w) | 0;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < head.w - 1], [i - head.w, y > 0], [i + head.w, y < head.h - 1]]) if (ok && near[j] >= 0) { next[i] = near[j]; changed = true; break; }
    }
    near.set(next);
    if (!changed) break;
  }
  for (let i = 0; i < H; i++) if (!cov[i] && near[i] >= 0) for (let k = 0; k < 3; k++) F[k][i] = F[k][near[i]];
}

// ------------------------------------------------------------------ composite (2k, sRGB bytes)
const out = Buffer.from(p2.data);
let headTexels = 0;
for (let i = 0; i < H; i++) {
  if (F[0][i] === 1 && F[1][i] === 1 && F[2][i] === 1 && !hidden[i]) continue;
  const o = at(i) * 4; headTexels++;
  for (let k = 0; k < 3; k++) out[o + k] = byte((hidden[i] ? fill[k][i] : LUT[p2.data[o + k]]) * F[k][i]);
}
// Sclera: lid shadow (eyeball-up), darker toward the corners, limbal ring just outside the iris.
const eye = rectGrid(L.eyeRect.map((v, i) => v + (i < 2 ? -3 : 3)));
let scleraTexels = 0;
{
  const E = eye.w * eye.h, ea = (i) => (eye.y0 + ((i / eye.w) | 0)) * S + eye.x0 + (i % eye.w);
  const ecov = Uint8Array.from({ length: E }, (_, i) => (P.eye[ea(i)] >= 0.5 ? 1 : 0));
  const f = new Float32Array(E).fill(1);
  for (let i = 0; i < E; i++) {
    if (!ecov[i]) continue;
    const up = P.lid[ea(i)], rel = P.axis[ea(i)];
    // the back of the eyeball (beyond ~70 degrees from the iris axis) is never seen: left as it was
    const front = 1 - smooth(2.6, 3.0, rel);
    const lid = FACE.lid * smooth(FACE.lidFrom, 0.95, up) * front;
    const corner = FACE.corner * smooth(1.3, 2.4, rel) * front;
    const ring = FACE.limbal * (1 - smooth(1.0, 1.32, rel));
    f[i] = (1 - lid) * (1 - corner) * (1 - ring);
  }
  // spread into the pieces' gutters (3 px)
  for (let ring = 0; ring < 3; ring++) {
    const next = Float32Array.from(f), nc = Uint8Array.from(ecov);
    for (let i = 0; i < E; i++) {
      if (ecov[i]) continue;
      const x = i % eye.w, y = (i / eye.w) | 0;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < eye.w - 1], [i - eye.w, y > 0], [i + eye.w, y < eye.h - 1]]) if (ok && ecov[j]) { next[i] = f[j]; nc[i] = 1; break; }
    }
    f.set(next); ecov.set(nc);
  }
  for (let i = 0; i < E; i++) {
    if (f[i] === 1) continue;
    const o = ea(i) * 4; scleraTexels++;
    if (p2.data[o + 3] !== 128) throw new Error('sclera texel is not a fixed (alpha 128) texel');
    for (let k = 0; k < 3; k++) out[o + k] = byte(LUT[p2.data[o + k]] * f[i] * FACE.scleraWarm[k]);
  }
}
// Iris: grey at half brightness (mean linear 0.5 over the iris ring) with alpha 255; the pupil keeps its colour at 128.
const irisRects = [];
let irisMean = [0, 0, 0];
{
  for (const [cx, cy, r] of L.irisDiscs) {
    const x0 = Math.floor(cx - r - 2), y0 = Math.floor(cy - r - 2), x1 = Math.ceil(cx + r + 2), y1 = Math.ceil(cy + r + 2);
    irisRects.push([x0, y0, x1, y1]);
    // pupil radius: the dark core
    let n = 0, lumSum = 0; const col = [0, 0, 0];
    const lum = (o) => 0.2126 * LUT[p2.data[o]] + 0.7152 * LUT[p2.data[o + 1]] + 0.0722 * LUT[p2.data[o + 2]];
    let dark = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d < r * 0.5 && lum((y * S + x) * 4) < 0.004) dark++; }
    const rp = Math.sqrt(dark / Math.PI);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), o = (y * S + x) * 4;
      if (d > rp + 1.5 && d < r - 1) { lumSum += lum(o); for (let k = 0; k < 3; k++) col[k] += LUT[p2.data[o + k]]; n++; }
    }
    const mean = lumSum / n;
    irisMean = irisMean.map((v, k) => v + col[k] / n / L.irisDiscs.length);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), o = (y * S + x) * 4;
      if (d > r + 1.5) continue;
      const w = smooth(rp - 0.5, rp + 1.5, d); // 0 in the pupil, 1 on the iris
      if (w <= 0) continue;
      const grey = Math.min(1, 0.5 * Math.pow(lum(o) / mean, FACE.irisContrast));
      for (let k = 0; k < 3; k++) out[o + k] = byte(grey * w + LUT[p2.data[o + k]] * (1 - w));
      // two alpha levels only (tinted iris 255, pupil 128): the lossless alpha plane stays cheap
      out[o + 3] = w >= 0.5 ? 255 : 128;
    }
  }
}

// ------------------------------------------------------------------ 1k: pristine 1k + the 2k edit, downsampled
const delta2 = new Float32Array(S * S * 4);
const touched = new Uint8Array(S * S);
for (let i = 0; i < S * S; i++) for (let k = 0; k < 4; k++) { const d = out[i * 4 + k] - p2.data[i * 4 + k]; if (d) { delta2[i * 4 + k] = d; touched[i] = 1; } }
const out1 = Buffer.from(p1.data);
{
  const tap = [1, 3, 3, 1].map((v) => v / 8);
  for (let y = 0; y < S1; y++) for (let x = 0; x < S1; x++) {
    let any = false;
    for (let j = -1; j <= 2 && !any; j++) for (let i = -1; i <= 2; i++) { const xx = 2 * x + i, yy = 2 * y + j; if (xx >= 0 && yy >= 0 && xx < S && yy < S && touched[yy * S + xx]) { any = true; break; } }
    if (!any) continue;
    for (let k = 0; k < 4; k++) {
      let v = 0, wsum = 0;
      for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) {
        const xx = 2 * x + i, yy = 2 * y + j;
        if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
        const w = tap[i + 1] * tap[j + 1]; v += w * delta2[(yy * S + xx) * 4 + k]; wsum += w;
      }
      const o = (y * S1 + x) * 4 + k;
      out1[o] = Math.max(0, Math.min(255, Math.round(p1.data[o] + v / wsum)));
    }
  }
}

// ------------------------------------------------------------------ encode, gates
await sharp(out, { raw: { width: S, height: S, channels: 4 } }).png({ compressionLevel: 1 }).toFile(path.join(OUT, 'composite-2k.png'));
await sharp(out1, { raw: { width: S1, height: S1, channels: 4 } }).png({ compressionLevel: 1 }).toFile(path.join(OUT, 'composite-1k.png'));
const enc = (buf, size, o) => sharp(buf, { raw: { width: size, height: size, channels: 4 } }).webp(o).toBuffer();
const { from: _f, ...o2 } = base.encode['atlas-2k.webp'];
const { from: _g, ...o1 } = base.encode['atlas-1k.webp'];
const files = { 'atlas-2k.webp': await enc(out, S, o2), 'atlas-1k.webp': await enc(out1, S1, o1) };
const edited2 = [[head.x0, head.y0, head.x0 + head.w, head.y0 + head.h], [eye.x0, eye.y0, eye.x0 + eye.w, eye.y0 + eye.h], ...irisRects];
const result = await gates({ files, pristine2k: p2.data, pristine1k: p1.data, edited2, irisRects, S, S1 });
const report = {
  base: base.commit, params: FACE, skinRatio: +skinRatio.toFixed(4), browNorm: +browN.toFixed(4),
  irisMeanLinear: irisMean.map((v) => +v.toFixed(4)), irisMeanSrgb: '#' + irisMean.map((v) => byte(v).toString(16).padStart(2, '0')).join(''),
  holes: holes.map((c) => ({ texels: c.texels.length, centre: c.centre.map((v) => +v.toFixed(4)) })),
  editedTexels: { head: headTexels, sclera: scleraTexels }, edited2k: edited2, ...result,
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log('[faces]', JSON.stringify({ sizes: result.sizes, psnr: result.psnr, alpha: result.alpha, pass: result.pass }));
// Decoded atlases for the Blender previews (what the game samples).
for (const [f, buf] of Object.entries(files)) await sharp(buf).ensureAlpha().png({ compressionLevel: 1 }).toFile(path.join(OUT, `new-${f.replace('.webp', '.png')}`));
// Preview tints: the variants' authored tints and an illustrative eye colour each (light eyes on light skin only,
// as appearance.ts draws them).
{
  const variants = JSON.parse(pristine('manifest.json').toString('utf8')).variants;
  const light = eyeColors.slice(2).map(([c]) => c), dark = eyeColors.slice(0, 2).map(([c]) => c);
  let li = 0, di = 0;
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  fs.writeFileSync(path.join(OUT, 'preview.json'), JSON.stringify({ defaultEye: hex(defaultEyeColor), variants: variants.map((v) => {
    const t = v.tints.skin, lum = [1, 3, 5].reduce((a, i) => a + parseInt(t.slice(i, i + 2), 16), 0) / 3;
    return { id: v.id, tints: v.tints, eye: hex(lum > 150 ? light[li++ % light.length] : dark[di++ % dark.length]) };
  }) }, null, 1));
}
if (!result.pass) { console.error('[faces] gates failed', JSON.stringify(result)); process.exit(1); }
if (dry) process.exit(0);

// ------------------------------------------------------------------ write the shipped files
for (const [f, buf] of Object.entries(files)) fs.writeFileSync(path.join(PUB, f), buf);
let manifest = pristine('manifest.json').toString('utf8');
for (const [key, f] of [['atlas2k', 'atlas-2k.webp'], ['atlas1k', 'atlas-1k.webp']]) {
  const re = new RegExp(`("${key}": \\{\\s*"file": "${f.replace('.', '\\.')}",\\s*"bytes": )(\\d+)`);
  const m = manifest.match(re);
  if (!m || String(files[f].length).length !== m[2].length) throw new Error(`manifest ${key}: byte field missing or changes length`);
  manifest = manifest.replace(re, `$1${files[f].length}`);
}
fs.writeFileSync(path.join(PUB, 'manifest.json'), manifest);
const lic = pristine('LICENSES.md').toString('utf8');
const marker = 'none of it is copied here: the bake only reads its output data (GLB, JSON).\n';
if (!lic.includes(marker)) throw new Error('LICENSES.md anchor moved');
fs.writeFileSync(path.join(PUB, 'LICENSES.md'), lic.replace(marker, marker + FACE.licenceLine + '\n'));
// What the test checks the shipped atlases against (tools/character-faces.test.mjs).
const pristineDigest = (data, size, rects) => {
  const h = crypto.createHash('sha256'), row = Buffer.alloc(size);
  const inside = (x, y) => rects.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
  for (let y = 0; y < size; y++) { for (let x = 0; x < size; x++) row[x] = inside(x, y) ? 0 : data[(y * size + x) * 4 + 3]; h.update(row); }
  return h.digest('hex');
};
fs.writeFileSync(path.join(HERE, 'edits.json'), JSON.stringify({
  note: 'Written by composite.mjs. Rects are [x0, y0, x1, y1) in 2k atlas texels; the 1k rects are these halved and grown by 2.',
  base: base.commit, edited2k: edited2, irisRects2k: irisRects, irisDiscs2k: L.irisDiscs.map((d) => d.map((v) => +v.toFixed(2))),
  defaultEyeLinear: report.irisMeanLinear,
  pristineAlphaDigest: { 'atlas-2k.webp': pristineDigest(p2.data, S, irisRects), 'atlas-1k.webp': pristineDigest(p1.data, S1, halfRects(irisRects)) },
  shipped: Object.fromEntries(Object.entries(files).map(([f, b]) => [f, { bytes: b.length, sha256: sha(b), psnrOutsideEdits: result.psnr[f] }])),
}, null, 1) + '\n');
console.log('[faces] wrote', Object.entries(files).map(([f, b]) => `${f} ${b.length}`).join(', '));
