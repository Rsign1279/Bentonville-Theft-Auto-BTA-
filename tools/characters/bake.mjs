#!/usr/bin/env node
// Character bake: CharacterCreator CC0 outputs -> public/characters/ (bodies LOD0/LOD1, shared clips, atlas, manifest).
// Usage: node tools/characters/bake.mjs   (CC_OUTPUT_DIR overrides the source folder)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { readJson, sourceDir } from './lib/source.mjs';
import { assembleVariant, prunedSkeleton, KEEP_JOINTS, REGIONS } from './lib/assemble.mjs';
import { ATLAS, shelfPack, cropFor, bakeAlbedo, bakeNormal, fillEmpty, solidHairColor, finishEyeAlbedo } from './lib/atlas.mjs';
import { ready as simplifierReady, simplifyMesh } from './lib/simplify.mjs';
import { writeBodies, writeAnim, jointWorld } from './lib/write.mjs';
import { loadClips, LOCOMOTION } from './lib/clips.mjs';
import { qrot } from './lib/math.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = process.env.CHARACTERS_OUT || path.join(REPO, 'public/characters');
const LOD = {
  lod0: { tris: 7500, hairShare: 0.2, lashes: true, lockBorders: true, coverInset: 0.002, eyeRecess: 0, hairCap: false },
  lod1: { tris: 2400, hairShare: 0.2, lashes: false, lockBorders: true, coverInset: 0.012, eyeRecess: 0.004, hairCap: true },
};
const log = (...a) => console.log('[bake]', ...a);

const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'variants.json'), 'utf8'));
for (const v of spec.variants) if ((v.body.age ?? 0) < 0) throw new Error(`${v.id}: adults only`);
fs.mkdirSync(OUT, { recursive: true });
await simplifierReady();

// ---------------------------------------------------------------- 1. assemble every variant (full res)
const built = [];
for (const v of spec.variants) {
  const a = await assembleVariant({ body: v.body, outfit: v.outfit, hair: v.hair });
  // Ground: shift every part and every joint below Root so the lowest rest vertex sits on y = 0.
  let minY = Infinity;
  for (const p of a.parts) for (let i = 1; i < p.pos.length; i += 3) minY = Math.min(minY, p.pos[i]);
  const dy = -minY;
  for (const p of a.parts) for (let i = 1; i < p.pos.length; i += 3) p.pos[i] += dy;
  for (const [b, h] of Object.entries(a.heads)) if (b !== 'Root') h[1] += dy;
  built.push({ v, a, dy });
  log(v.id, 'parts', a.parts.map((p) => `${p.id}:${p.index.length / 3}`).join(' '), 'dy', dy.toFixed(4), 'occluded', JSON.stringify(a.occluded));
}

// ---------------------------------------------------------------- 2. texture pieces (skin split: head island at higher density)
function islands(index, n) {
  const par = Int32Array.from({ length: n }, (_, i) => i);
  const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < index.length; t += 3) { const r = f(index[t]); par[f(index[t + 1])] = r; par[f(index[t + 2])] = r; }
  return Uint32Array.from({ length: n }, (_, i) => f(i));
}
const pieces = new Map(); // key -> piece
function pieceFor(part, key, mode, extra = {}) {
  if (!pieces.has(key)) pieces.set(key, { key, part, mode, uv: [1, 1, 0, 0], users: new Set(), ...extra });
  return pieces.get(key);
}
function growBox(piece, part, tris) {
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const i = part.index[t * 3 + k];
    const u = part.src.uv[i * 2], w = part.src.uv[i * 2 + 1];
    piece.uv[0] = Math.min(piece.uv[0], u); piece.uv[1] = Math.min(piece.uv[1], w);
    piece.uv[2] = Math.max(piece.uv[2], u); piece.uv[3] = Math.max(piece.uv[3], w);
  }
}
for (const { v, a } of built) {
  for (const part of a.parts) {
    const ntri = part.index.length / 3;
    part.triPiece = new Array(ntri);
    const mat = part.src.mat;
    if (part.kind === 'skin') {
      const isl = islands(part.src.index, part.src.pos.length / 3);
      // head island = island of the highest vertex; mouth interior island (lowest-front, red gums) is dropped.
      let top = 0;
      for (let i = 0; i < part.src.pos.length / 3; i++) if (part.src.pos[i * 3 + 1] > part.src.pos[top * 3 + 1]) top = i;
      const headIsl = isl[top];
      const keep = [];
      for (let t = 0; t < ntri; t++) {
        const i0 = part.index[t * 3];
        const u = part.src.uv[i0 * 2], w = part.src.uv[i0 * 2 + 1];
        if (u > 0.755 && w > 0.86 && isl[i0] !== headIsl) continue; // mouth interior (never visible: lips closed)
        keep.push(t);
      }
      part.index = Uint32Array.from(keep.flatMap((t) => [part.index[t * 3], part.index[t * 3 + 1], part.index[t * 3 + 2]]));
      part.triPiece = [];
      const common = { albedo: mat.albedo, normal: mat.normal, normalScale: mat.normalScale, gain: mat.tint.gain };
      const head = pieceFor(part, 'skin_head', 'tint', { ...common, density: 0.85 });
      const body = pieceFor(part, 'skin_body', 'tint', { ...common, density: 0.5 });
      const ht = [], bt = [];
      for (let t = 0; t < part.index.length / 3; t++) {
        const p = isl[part.index[t * 3]] === headIsl ? head : body;
        part.triPiece[t] = p.key; (p === head ? ht : bt).push(t);
      }
      growBox(head, part, ht); growBox(body, part, bt);
      head.users.add(v.id); body.users.add(v.id);
      // Hair cap: scalp triangles under the hair take a solid hair-coloured patch (see assemble.mjs).
      const hairPart = a.parts.find((q) => q.kind === 'hair');
      part.capTri = new Uint8Array(part.index.length / 3);
      if (hairPart && part.scalp) {
        part.capKey = `cap_${hairPart.id}`;
        for (let t = 0; t < part.index.length / 3; t++) {
          const [i0, i1, i2] = [part.index[t * 3], part.index[t * 3 + 1], part.index[t * 3 + 2]];
          if (part.scalp[i0] && part.scalp[i1] && part.scalp[i2]) part.capTri[t] = 1;
        }
      }
      continue;
    }
    let p;
    if (part.kind === 'eye') p = pieceFor(part, part.id, 'fixed', { albedo: mat.albedo, factor: mat.baseColorFactor.slice(0, 3), density: part.id === 'iris' ? 0.25 : 0.12 });
    else if (part.kind === 'brow' || part.kind === 'lash') p = pieceFor(part, part.id, 'tint-alpha', { albedo: mat.albedo, gain: mat.tint.gain, density: part.kind === 'brow' ? 0.4 : 0.25 });
    else if (part.kind === 'hair') p = pieceFor(part, part.id, 'tint-alpha', { albedo: mat.albedo, gain: mat.tint.gain, density: 0.5 });
    else {
      // A variant may bake its own copy of a garment with another secondary colour (officer: no white collar).
      const ov = v.garmentOverrides?.[part.id];
      p = pieceFor(part, ov ? `${part.id}@${v.id}` : part.id, mat.mask ? 'tint-mask' : 'tint', {
      albedo: mat.albedo, normal: mat.normal, normalScale: mat.normalScale, mask: mat.mask, gain: mat.tint.gain,
      secondary: ov?.secondary ?? mat.tint.secondaryDefault ?? part.item?.colors?.secondary, density: part.item.slot === 'shoes' ? 0.3 : 0.5,
    });
    }
    part.triPiece.fill(p.key);
    growBox(p, part, [...Array(ntri).keys()]);
    p.users.add(v.id);
  }
}

// Solid hair-cap patches, one per hair style (16 px at 2k: survives three mip levels opaque).
for (const p of [...pieces.values()]) {
  if (!p.key.startsWith('hair_')) continue;
  const color = await solidHairColor(p.albedo.image, p.gain ?? 1);
  pieces.set(`cap_${p.key}`, { key: `cap_${p.key}`, mode: 'solid', color, fixedSize: 16, users: p.users, uv: [0, 0, 1, 1] });
}

// ---------------------------------------------------------------- 3. pack + bake atlas
for (const p of pieces.values()) {
  if (p.mode === 'solid') continue;
  if (p.fullUv) p.uv = [0, 0, 1, 1];
  p.rect = await cropFor(p.albedo.image, p.uv);
  if (p.normal) p.normalRect = await cropFor(p.normal.image, p.uv);
  if (p.mask) p.maskRect = await cropFor(p.mask.image, p.uv);
}
let scale = 1, placed = null;
for (; scale > 0.2; scale *= 0.97) {
  const list = [...pieces.values()].map((p) => {
    if (p.fixedSize) { p.w = p.h = p.fixedSize; return p; }
    p.w = Math.max(8, Math.round(p.rect.width * p.density * scale));
    p.h = Math.max(8, Math.round(p.rect.height * p.density * scale));
    return p;
  });
  placed = shelfPack(list);
  if (placed) break;
}
if (process.env.BAKE_RECTS) fs.writeFileSync(process.env.BAKE_RECTS, JSON.stringify(Object.fromEntries(placed)));
log('atlas scale', scale.toFixed(3), [...pieces.values()].map((p) => `${p.key}:${p.w}x${p.h}`).join(' '));
const albedo = Buffer.alloc(ATLAS * ATLAS * 4), normal = Buffer.alloc(ATLAS * ATLAS * 3);
const covered = new Uint8Array(ATLAS * ATLAS);
// Texels of a piece that no triangle of any variant uses are refilled from their used neighbours, so an LOD
// triangle stretched across a UV gap samples cloth colour instead of the source's unpainted (often white) space.
const usedTris = new Map();
for (const { a } of built) for (const part of a.parts) {
  for (let t = 0; t < part.index.length / 3; t++) {
    if (part.capTri?.[t]) continue;
    const key = part.triPiece[t];
    if (!usedTris.has(key)) usedTris.set(key, []);
    const list = usedTris.get(key);
    for (let k = 0; k < 3; k++) { const i = part.index[t * 3 + k]; list.push(part.src.uv[i * 2], part.src.uv[i * 2 + 1]); }
  }
}
for (const p of pieces.values()) {
  const r = placed.get(p.key); p.at = r;
  const a = await bakeAlbedo(p, r.w, r.h), nm = await bakeNormal(p, r.w, r.h);
  const pupils = finishEyeAlbedo(p.key, a, r.w, r.h);
  if (pupils !== undefined) log('iris pupils', pupils);
  const mask = p.mode === 'solid' ? null : texelMask(p, usedTris.get(p.key) || [], r.w, r.h, 2);
  for (let y = 0; y < r.h; y++) {
    a.copy(albedo, ((r.y + y) * ATLAS + r.x) * 4, y * r.w * 4, (y + 1) * r.w * 4);
    nm.copy(normal, ((r.y + y) * ATLAS + r.x) * 3, y * r.w * 3, (y + 1) * r.w * 3);
    for (let x = 0; x < r.w; x++) covered[(r.y + y) * ATLAS + r.x + x] = mask ? mask[y * r.w + x] : 1;
  }
}
fillEmpty(albedo, covered, ATLAS, 4);
fillEmpty(normal, covered, ATLAS, 3);
const rawA = { raw: { width: ATLAS, height: ATLAS, channels: 4 } };
const files = {};
const save = async (name, buf) => { fs.writeFileSync(path.join(OUT, name), buf); files[name] = buf.length; };
await save('atlas-2k.webp', await sharp(albedo, rawA).webp({ quality: 92, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer());
await save('atlas-1k.webp', await sharp(albedo, rawA).resize(1024, 1024, { kernel: 'lanczos3' }).webp({ quality: 88, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer());
await save('normal-1k.webp', await sharp(normal, { raw: { width: ATLAS, height: ATLAS, channels: 3 } }).resize(1024, 1024, { kernel: 'lanczos3' }).webp({ quality: 92, effort: 6 }).toBuffer());

/** Coverage of a piece's w x h bake by source-UV triangles (flat list u,v x3 per tri), dilated by `grow` px. */
function texelMask(p, uvs, w, h, grow) {
  const m = new Uint8Array(w * h);
  const r = p.rect;
  const px = (u) => ((u * r.imgW - r.left) / r.width) * w, py = (v) => ((v * r.imgH - r.top) / r.height) * h;
  for (let t = 0; t < uvs.length; t += 6) {
    const x = [px(uvs[t]), px(uvs[t + 2]), px(uvs[t + 4])], y = [py(uvs[t + 1]), py(uvs[t + 3]), py(uvs[t + 5])];
    const x0 = Math.max(0, Math.floor(Math.min(...x))), x1 = Math.min(w - 1, Math.ceil(Math.max(...x)));
    const y0 = Math.max(0, Math.floor(Math.min(...y))), y1 = Math.min(h - 1, Math.ceil(Math.max(...y)));
    const d = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      if (Math.abs(d) < 1e-9) { m[yy * w + xx] = 1; continue; }
      const cx = xx + 0.5, cy = yy + 0.5;
      const l1 = ((x[1] - cx) * (y[2] - cy) - (x[2] - cx) * (y[1] - cy)) / d;
      const l2 = ((x[2] - cx) * (y[0] - cy) - (x[0] - cx) * (y[2] - cy)) / d;
      const l3 = 1 - l1 - l2;
      const e = -0.05;
      if (l1 >= e && l2 >= e && l3 >= e) m[yy * w + xx] = 1;
    }
  }
  for (let g = 0; g < grow; g++) {
    const n = Uint8Array.from(m);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (m[y * w + x]) continue;
      if ((x > 0 && m[y * w + x - 1]) || (x < w - 1 && m[y * w + x + 1]) || (y > 0 && m[(y - 1) * w + x]) || (y < h - 1 && m[(y + 1) * w + x])) n[y * w + x] = 1;
    }
    m.set(n);
  }
  return m;
}

// UV remap: source uv inside piece crop -> atlas uv.
function atlasUv(p, u, w) {
  const r = p.rect, at = p.at;
  const px = (u * r.imgW - r.left) / r.width, py = (w * r.imgH - r.top) / r.height;
  return [(at.x + px * at.w) / ATLAS, (at.y + py * at.h) / ATLAS];
}

// ---------------------------------------------------------------- 4. per variant merged mesh + LODs
/**
 * Vertices on a part's own open borders in its source mesh, welded by position: garment hems, cuffs, collars and
 * coat fronts; on the skin the eyelid rims and lips. Locking them keeps openings from shrinking in the LODs
 * (an eyeball or a sleeve poking through). Borders cut by hidden-surface removal are not locked.
 */
function sourceBorder(part) {
  if (part._border) return part._border;
  const src = part.src, n = src.pos.length / 3;
  const weld = new Map(), id = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${src.pos[i * 3].toFixed(5)},${src.pos[i * 3 + 1].toFixed(5)},${src.pos[i * 3 + 2].toFixed(5)}`;
    if (!weld.has(k)) weld.set(k, i);
    id[i] = weld.get(k);
  }
  const edges = new Map();
  for (let t = 0; t < src.index.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = id[src.index[t + k]], b = id[src.index[t + ((k + 1) % 3)]];
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    edges.set(key, (edges.get(key) || 0) + 1);
  }
  const onBorder = new Uint8Array(n);
  const welded = new Uint8Array(n);
  for (const [key, c] of edges) if (c === 1) for (const v of key.split('|')) welded[+v] = 1;
  for (let i = 0; i < n; i++) onBorder[i] = welded[id[i]];
  return (part._border = onBorder);
}

function mergeVariant(a, lodSpec) {
  const out = { pos: [], nrm: [], uv: [], joints: [], weights: [], region: [], imp: [], anchor: [], hair: [], lock: [], index: [] };
  const headH = a.heads.head, neckH = a.heads.neck_01;
  for (const part of a.parts) {
    if (part.kind === 'lash' && !lodSpec.lashes) continue;
    // Vertices are split per piece (a vertex can only have one atlas uv).
    const remap = new Map();
    const border = (part.kind === 'garment' || part.kind === 'skin') && lodSpec.lockBorders ? sourceBorder(part) : null;
    const tris = part.index.length / 3;
    for (let t = 0; t < tris; t++) {
      const cap = lodSpec.hairCap && part.capTri?.[t] === 1;
      const p = pieces.get(cap ? part.capKey : part.triPiece[t]);
      for (let k = 0; k < 3; k++) {
        const i = part.index[t * 3 + k];
        const key = `${i}|${p.key}`;
        let o = remap.get(key);
        if (o === undefined) {
          o = out.pos.length / 3; remap.set(key, o);
          // Coarser LODs flatten the outer layer: push covered inner layers (skin, under-garments) further in,
          // and recess the eyeballs behind the simplified eyelids.
          const push = (part.cover ? part.cover[i] * lodSpec.coverInset : 0);
          const recess = part.kind === 'eye' ? lodSpec.eyeRecess : 0;
          out.pos.push(part.pos[i * 3] - part.nrm[i * 3] * push, part.pos[i * 3 + 1] - part.nrm[i * 3 + 1] * push, part.pos[i * 3 + 2] - part.nrm[i * 3 + 2] * push - recess);
          out.nrm.push(part.nrm[i * 3], part.nrm[i * 3 + 1], part.nrm[i * 3 + 2]);
          out.uv.push(...(cap ? [(p.at.x + p.at.w / 2) / ATLAS, (p.at.y + p.at.h / 2) / ATLAS] : atlasUv(p, part.src.uv[i * 2], part.src.uv[i * 2 + 1])));
          for (let c = 0; c < 4; c++) { out.joints.push(part.joints[i * 4 + c]); out.weights.push(part.weights[i * 4 + c]); }
          out.region.push(cap ? REGIONS.hair : part.region);
          // Importance: face (head bone dominant, in front of the neck) x3, hands x2.
          let wHead = 0, wHand = 0;
          for (let c = 0; c < 4; c++) {
            const j = KEEP_JOINTS[part.joints[i * 4 + c]];
            if (j === 'head') wHead += part.weights[i * 4 + c];
            if (j === 'hand_l' || j === 'hand_r') wHand += part.weights[i * 4 + c];
          }
          let imp = 1, anc = [0, 0.9, 0];
          if (part.kind !== 'hair' && wHead > 0.5) { imp = 3; anc = headH; }
          else if (wHand > 0.5) { imp = 2.2; anc = a.heads[part.joints[i * 4] === KEEP_JOINTS.indexOf('hand_l') ? 'hand_l' : 'hand_r']; }
          if (part.kind === 'eye' || part.kind === 'brow' || part.kind === 'lash') imp = 4, anc = headH;
          out.imp.push(imp); out.anchor.push(...anc);
          out.hair.push(part.kind === 'hair' ? 1 : 0);
          out.lock.push(border ? border[i] : 0);
        }
        out.index.push(o);
      }
    }
  }
  void neckH;
  return out;
}
function finalize(m, idx) {
  // compact
  const map = new Int32Array(m.pos.length / 3).fill(-1);
  const r = { pos: [], nrm: [], uv: [], joints: [], weights: [], region: [], index: [] };
  for (const i of idx) {
    if (map[i] < 0) {
      map[i] = r.pos.length / 3;
      r.pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
      r.nrm.push(m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]);
      r.uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
      for (let c = 0; c < 4; c++) { r.joints.push(m.joints[i * 4 + c]); r.weights.push(m.weights[i * 4 + c]); }
      r.region.push(m.region[i]);
    }
    r.index.push(map[i]);
  }
  return r;
}
function lodMesh(a, lodSpec) {
  const m = mergeVariant(a, lodSpec);
  const all = { pos: Float32Array.from(m.pos), nrm: Float32Array.from(m.nrm), uv: Float32Array.from(m.uv), region: Float32Array.from(m.region), importance: Float32Array.from(m.imp), anchor: Float32Array.from(m.anchor), lock: Uint8Array.from(m.lock) };
  const hairIdx = [], restIdx = [];
  for (let t = 0; t < m.index.length; t += 3) (m.hair[m.index[t]] ? hairIdx : restIdx).push(m.index[t], m.index[t + 1], m.index[t + 2]);
  const hairT = hairIdx.length / 3, restT = restIdx.length / 3;
  const hairBudget = Math.min(hairT, Math.round(lodSpec.tris * lodSpec.hairShare));
  const restBudget = lodSpec.tris - hairBudget;
  const rest = simplifyMesh({ ...all, index: Uint32Array.from(restIdx) }, restBudget);
  const hair = hairIdx.length ? simplifyMesh({ ...all, index: Uint32Array.from(hairIdx), importance: null, lock: null }, hairBudget, { weights: [0.2, 0.2, 0.2, 3, 3, 0] }) : new Uint32Array(0);
  return finalize(m, [...rest, ...hair]);
}

// ---------------------------------------------------------------- 5. skeletons, measurements
const skel = built[0].a.skel;
const neutralHeads = (await import('./lib/morph.mjs')).jointHeads(readJson('base_body.joints.json'), {});
const sharedJoints = prunedSkeleton(skel, neutralHeads);
const clips = await loadClips();

function fkHeads(joints, rotOverride, rootT) {
  const js = joints.map((j) => ({ ...j, rotation: rotOverride?.[j.name] ?? j.rotation, translation: j.name === 'Root' && rootT ? rootT : j.translation }));
  return jointWorld(js).map((w) => [w[12], w[13], w[14]]);
}
function clipFrame(c, i) {
  const rot = {}; for (const [j, a] of Object.entries(c.rot)) rot[j] = Array.from(a.subarray(i * 4, i * 4 + 4));
  return { rot, rootT: Array.from(c.rootT.subarray(i * 3, i * 3 + 3)) };
}
const idx = (n) => KEEP_JOINTS.indexOf(n);
function measure(joints, meshes) {
  const h = fkHeads(joints);
  const len = (a, b) => Math.hypot(...h[idx(a)].map((x, k) => x - h[idx(b)][k]));
  return {
    hipHeight: +h[idx('pelvis')][1].toFixed(4),
    legLength: +(len('thigh_l', 'calf_l') + len('calf_l', 'foot_l') + h[idx('foot_l')][1]).toFixed(4),
    eyeHeight: null, // filled from the eye meshes below
    height: +Math.max(...meshes.flatMap((m) => m.pos.filter((_, i) => i % 3 === 1))).toFixed(4),
  };
}
/** Planted-foot travel of a locomotion clip on a given skeleton -> speed / stride for that body. */
function clipGait(joints, c) {
  const axis = c.json.rootMotion.axis;
  const n = c.times.length - 1;
  let travel = 0, time = 0;
  for (const side of ['l', 'r']) {
    const flags = c.contacts[side === 'l' ? 'left' : 'right'];
    for (let i = 0; i < n; i++) {
      if (!flags[i] || !flags[i + 1]) continue;
      const a = clipFrame(c, i), b = clipFrame(c, i + 1);
      const pa = fkHeads(joints, a.rot, a.rootT)[idx(`ball_${side}`)], pb = fkHeads(joints, b.rot, b.rootT)[idx(`ball_${side}`)];
      travel += -((pb[0] - pa[0]) * axis[0] + (pb[2] - pa[2]) * axis[2]);
      time += c.times[i + 1] - c.times[i];
    }
  }
  const speed = time ? travel / time : 0;
  return { speed: +speed.toFixed(4), stride: +(speed * c.duration).toFixed(4) };
}
function groundClearance(joints, meshFootMinRel, c) {
  // lowest ball/foot joint height over the clip (diagnostic)
  let mn = Infinity;
  for (let i = 0; i < c.times.length; i++) {
    const f = clipFrame(c, i); const h = fkHeads(joints, f.rot, f.rootT);
    mn = Math.min(mn, h[idx('ball_l')][1], h[idx('ball_r')][1]);
  }
  return mn;
}

// ---------------------------------------------------------------- licence data
const clothingCat = readJson('clothing.json'), hairCat = readJson('hair.json');
const BODY_ASSETS = ['young_caucasian_female', 'high-poly', 'lightblue', 'eyebrow001', 'eyelashes01'];
const packIds = (text) => [...new Set([...(text || '').matchAll(/(?:clothes|hair)\/([A-Za-z0-9_-]+)/g)].map((m) => m[1]))];
function variantSources(v) {
  const out = ['base_body', 'base_body_anim'];
  for (const id of v.outfit) out.push(`clothing_${id}`);
  if (v.hair) out.push(`hair_${v.hair}`);
  return out;
}
/** Every output asset file of CharacterCreator the bake reads, with its licence and MakeHuman pack sources. */
function sourceTable() {
  const used = new Set(spec.variants.flatMap(variantSources));
  const rows = [];
  rows.push({ id: 'base_body', file: 'base_body.glb (+ base_body.joints.json)', licence: 'CC0-1.0', pack: BODY_ASSETS, note: 'MakeHuman base mesh, targets and game_engine rig; skin, eyes, eyebrows, eyelashes' });
  rows.push({ id: 'base_body_anim', file: 'base_body_anim.glb (+ animations/*.json)', licence: 'CC0-1.0', pack: [], note: 'procedural clips generated by CharacterCreator (its own data)' });
  for (const it of clothingCat.items) if (used.has(`clothing_${it.id}`)) rows.push({ id: `clothing_${it.id}`, file: it.file, licence: 'CC0-1.0', pack: packIds(it.source), note: `${it.license}: ${it.source}` });
  for (const h of hairCat.styles) if (used.has(`hair_${h.id}`)) rows.push({ id: `hair_${h.id}`, file: h.file, licence: 'CC0-1.0', pack: packIds(h.source), note: `${h.license}: ${h.source}` });
  const missing = [...used].filter((u) => !rows.some((r) => r.id === u));
  if (missing.length) throw new Error(`no licence row for ${missing.join(', ')}`);
  for (const r of rows) if (!/CC0/.test(r.note) && !/procedural/.test(r.note) && !/MakeHuman base/.test(r.note)) throw new Error(`${r.id}: not CC0 (${r.note})`);
  return rows;
}
const sources = sourceTable();
function licencesMd(rows) {
  const L = [];
  L.push('# Licences: public/characters/', '');
  L.push('Every file in this folder (`manifest.json`, `bodies-lod0.glb`, `bodies-lod1.glb`, `anim.glb`, `atlas-1k.webp`,');
  L.push('`atlas-2k.webp`, `normal-1k.webp`) is **CC0-1.0** (public domain dedication,');
  L.push('<https://creativecommons.org/publicdomain/zero/1.0/>). No attribution is required; the credit below is a courtesy.', '');
  L.push('They are baked by `tools/characters/bake.mjs` (this repository) from the generated output files of');
  L.push('CharacterCreator (Kasper Olesen). Its owner released those generated files as CC0-1.0 where all their sources are');
  L.push('CC0 (its LICENSE-NOTES.md, "Generated files", 2026-10-03). CharacterCreator\'s program code is GPL-3.0-or-later;');
  L.push('none of it is copied here: the bake only reads its output data (GLB, JSON).', '');
  L.push('The meshes, morph targets, skin weights and textures derive from the MakeHuman "system assets" CC0 pack');
  L.push('(author `makehuman_system`, <http://www.makehumancommunity.org>), released as CC0 in September 2020. Parts that');
  L.push('CharacterCreator generated itself (coat skirt, hood, dress skirt, belts, procedural textures, clips) are its own');
  L.push('CC0 data. No CC-BY or community asset is used. No underwear, teeth or tongue meshes are shipped.', '');
  L.push('## Source files and MakeHuman assets', '');
  L.push('| Source id | CharacterCreator output file | Licence | MakeHuman CC0 assets | Notes |');
  L.push('|---|---|---|---|---|');
  for (const r of rows) L.push(`| \`${r.id}\` | \`${r.file}\` | ${r.licence} | ${r.pack.map((x) => `\`${x}\``).join(', ') || 'none (generated)'} | ${r.note.replace(/\|/g, '/')} |`);
  L.push('', '## Variants', '');
  L.push('| Variant | Sources |', '|---|---|');
  for (const v of spec.variants) L.push(`| \`${v.id}\` | ${variantSources(v).map((x) => `\`${x}\``).join(', ')} |`);
  L.push('', 'Regenerated by the bake; edit `tools/characters/bake.mjs`, not this file.', '');
  return L.join('\n');
}

// ---------------------------------------------------------------- 6. LODs + GLBs
const variantsOut = [];
const lodMeshes = { lod0: [], lod1: [] };
for (const { v, a, dy } of built) {
  const joints = prunedSkeleton(skel, a.heads);
  for (const lod of ['lod0', 'lod1']) {
    const mesh = lodMesh(a, LOD[lod]);
    lodMeshes[lod].push({ id: v.id, joints, mesh });
  }
  const meas = measure(joints, [lodMeshes.lod0.at(-1).mesh]);
  const gait = {};
  for (const c of clips) if (LOCOMOTION.has(c.name)) gait[c.name] = clipGait(joints, c);
  const restBall = fkHeads(joints)[idx('ball_l')][1];
  const eyes = a.parts.filter((p) => p.kind === 'eye');
  let ey = 0, en = 0;
  for (const p of eyes) for (let i = 1; i < p.pos.length; i += 3) { ey += p.pos[i]; en++; }
  meas.eyeHeight = en ? +(ey / en).toFixed(4) : null;
  // Lowest toe-ball height over a clip relative to the rest pose (negative: the foot dips below the rest sole).
  const footDrop = {};
  for (const c of clips) if (['idle', 'walk', 'run', 'walk_back', 'strafe_left', 'land'].includes(c.name)) footDrop[c.name] = +(groundClearance(joints, 0, c) - restBall).toFixed(4);
  variantsOut.push({
    id: v.id, index: variantsOut.length, roles: v.roles, sex: v.sex, age: v.body.age >= 0.6 ? 'old' : 'adult',
    outfit: v.outfit, hair: v.hair, tints: v.tints,
    ...meas, groundOffset: 0, footClearanceRest: +restBall.toFixed(4),
    tris: { lod0: lodMeshes.lod0.at(-1).mesh.index.length / 3, lod1: lodMeshes.lod1.at(-1).mesh.index.length / 3 },
    joints: joints.map((j) => j.translation.map((x) => +x.toFixed(5))),
    gait, footDrop,
    groundShift: +dy.toFixed(4),
    sources: variantSources(v),
  });
  log(v.id, 'lod0', variantsOut.at(-1).tris.lod0, 'lod1', variantsOut.at(-1).tris.lod1, 'height', meas.height, 'walk', JSON.stringify(gait.walk));
}
const credits = { licence: 'CC0-1.0', source: 'CharacterCreator generated outputs (CC0); see LICENSES.md' };
await save('bodies-lod0.glb', await writeBodies('bodies-lod0.glb', lodMeshes.lod0, sharedJoints, { characters: credits, lod: 0 }));
await save('bodies-lod1.glb', await writeBodies('bodies-lod1.glb', lodMeshes.lod1, sharedJoints, { characters: credits, lod: 1 }));

// ---------------------------------------------------------------- 7. clips
const clipMeta = clips.map((c) => {
  const rm = c.json.rootMotion;
  const ev = c.json.events || null;
  return {
    name: c.name, loop: c.loop, duration: +c.duration.toFixed(4), fps: c.fps, keys: c.times.length,
    speed: rm.speed, stride: rm.stride, axis: rm.axis, locomotion: LOCOMOTION.has(c.name),
    leftContactAt: LOCOMOTION.has(c.name) ? 0 : null,
    contacts: c.contacts && LOCOMOTION.has(c.name) ? { left: c.contacts.left.map((x) => x ? 1 : 0).join(''), right: c.contacts.right.map((x) => x ? 1 : 0).join('') } : null,
    next: c.json.next ?? null, events: ev,
  };
});
await save('anim.glb', await writeAnim(sharedJoints, clips.map((c, i) => ({ ...c, extras: clipMeta[i] })), { characters: credits }));

// ---------------------------------------------------------------- 8. manifest
const manifest = {
  format: 'bta.characters', version: 2,
  licence: 'CC0-1.0',
  generatedFrom: 'CharacterCreator CC0 outputs (see LICENSES.md)',
  units: 'metres', up: '+Y', forward: '+Z',
  ground: 'y = 0 is the lowest rest-pose vertex (shoe sole) of every variant; place the rig root at the ground point plus variants[i].groundOffset (0).',
  scale: 'true size: variants[i].height is the rest standing height in metres; scale the rig uniformly to change it',
  rig: {
    joints: KEEP_JOINTS, parents: sharedJoints.map((j) => j.parent), root: 'Root',
    note: 'Root has the -90 deg X rest rotation (Z-up source rig) and takes the clips\' Root translation in parent (world, +Y up) axes; clips are in place (no forward travel). On rebind set bone.position from variants[i].joints (parent-local, per body) and keep the shared rest rotations of the GLB bones. Fingers are merged into hand_l / hand_r.',
  },
  lods: { lod0: { maxTris: LOD.lod0.tris, file: 'bodies-lod0.glb', atlas: 'atlas2k' }, lod1: { maxTris: LOD.lod1.tris, file: 'bodies-lod1.glb', atlas: 'atlas1k' } },
  files: {
    lod1: { file: 'bodies-lod1.glb', bytes: files['bodies-lod1.glb'] },
    lod0: { file: 'bodies-lod0.glb', bytes: files['bodies-lod0.glb'] },
    anim: { file: 'anim.glb', bytes: files['anim.glb'] },
    atlas1k: { file: 'atlas-1k.webp', bytes: files['atlas-1k.webp'], size: 1024 },
    atlas2k: { file: 'atlas-2k.webp', bytes: files['atlas-2k.webp'], size: 2048 },
    normal1k: { file: 'normal-1k.webp', bytes: files['normal-1k.webp'], size: 1024 },
  },
  material: {
    regions: REGIONS, tintOrder: Object.keys(REGIONS), regionAttribute: '_REGION', threeAttributeName: '_region', alphaRegion: REGIONS.hair, alphaCutoff: 0.5, doubleSided: true,
    albedo: 'linear albedo = tex.rgb * mix(vec3(1), 2.0 * regionTint[region], w); w = clamp(2.0 * tex.a - 1.0, 0.0, 1.0) and alpha = 1 outside the hair region; w = 1 and alpha = tex.a in the hair region (cutout 0.5). Atlas is sRGB; tints are linear. Use white (1,1,1) for the fixed region (eyes).',
    roughness: { skin: 0.55, top: 0.85, bottom: 0.85, shoes: 0.6, hair: 0.6, fixed: 0.3, outer: 0.8 },
    normal: 'normal-1k.webp, tangent space, OpenGL convention (+Y up), material normal scales already folded in; no TANGENT attribute (use derivative tangents). Subtle (pores, weave): optional, Ultra only.',
    hairCap: 'LOD1 paints the scalp under the hair with a solid hair texel (hair region, opaque), so thinned hair shows hair colour, not skin.',
    doubleSidedWhy: 'open garments (coat fronts, skirt hems) and hair cards show their back faces.',
  },
  clips: clipMeta,
  variants: variantsOut,
  sources: sources.map(({ id, file, licence, pack }) => ({ id, file, licence, makehumanAssets: pack })),
};
await save('manifest.json', Buffer.from(JSON.stringify(manifest, null, 1)));
await save('LICENSES.md', Buffer.from(licencesMd(sources)));
log('files', JSON.stringify(files));
log('source', sourceDir());
