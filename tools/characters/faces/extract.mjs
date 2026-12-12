#!/usr/bin/env node
// Face bake, step 1: decode the shipped bodies (meshopt + quantised) and dump each variant's rest-pose mesh
// (world positions, normals, UVs, region bytes, indices) for Blender, which cannot read meshopt GLBs.
// Also writes the pristine atlases from the base commit (base.json) so every rerun starts from the same pixels.
// Usage: node tools/characters/faces/extract.mjs   -> tools/characters/faces/out/ (git-ignored)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const OUT = path.join(HERE, 'out');
const base = JSON.parse(fs.readFileSync(path.join(HERE, 'base.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });

/** A shipped file as it was at the base commit (never the working copy, which may already hold a composite). */
export function pristine(file) {
  return execFileSync('git', ['-C', REPO, 'show', `${base.commit}:public/characters/${file}`], { maxBuffer: 64 << 20 });
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const manifest = JSON.parse(pristine('manifest.json').toString('utf8'));

// --- small column-major 4x4 helpers
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const compose = ([tx, ty, tz], [x, y, z, w]) => [
  1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
  2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
  2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
  tx, ty, tz, 1,
];
const apply = (m, x, y, z, w = 1) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);

const lodMeta = {};
for (const lod of ['lod0', 'lod1']) {
  const file = manifest.files[lod].file;
  const tmp = path.join(OUT, `pristine-${file}`);
  fs.writeFileSync(tmp, pristine(file));
  const doc = await io.read(tmp);
  fs.rmSync(tmp);
  const nodes = doc.getRoot().listNodes();
  const byName = new Map(nodes.map((n) => [n.getName(), n]));
  const joints = manifest.rig.joints, parents = manifest.rig.parents;
  const rest = joints.map((j) => byName.get(j).getRotation());
  lodMeta[lod] = [];
  for (const v of manifest.variants) {
    const node = byName.get(`variant_${v.id}`);
    const skin = node.getSkin();
    const order = joints.map((j) => skin.listJoints().findIndex((n) => n.getName() === j));
    const ibmAcc = skin.getInverseBindMatrices();
    const world = [];
    for (let i = 0; i < joints.length; i++) {
      const local = compose(v.joints[i], rest[i]);
      world[i] = parents[i] < 0 ? local : mul(world[parents[i]], local);
    }
    // Rest pose: every joint's world * inverse bind is the same mesh -> world matrix (checked).
    const skinMat = joints.map((_, i) => mul(world[i], Array.from(ibmAcc.getElement(order[i], []))));
    let err = 0;
    for (const m of skinMat) for (let k = 0; k < 16; k++) err = Math.max(err, Math.abs(m[k] - skinMat[6][k]));
    if (err > 1e-4) throw new Error(`${v.id} ${lod}: rest skin matrices disagree by ${err}`);
    const M = skinMat[6];
    const prim = node.getMesh().listPrimitives()[0];
    const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), UV = prim.getAttribute('TEXCOORD_0'), R = prim.getAttribute('_REGION');
    const n = P.getCount();
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), region = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = apply(M, ...P.getElement(i, []));
      pos.set(p, i * 3);
      const q = apply(M, ...N.getElement(i, []), 0), l = Math.hypot(...q) || 1;
      nor.set(q.map((x) => x / l), i * 3);
      uv.set(UV.getElement(i, []), i * 2);
      region[i] = R.getElement(i, [])[0];
    }
    const index = Uint32Array.from(prim.getIndices().getArray());
    const stem = `${lod}-${v.id}`;
    fs.writeFileSync(path.join(OUT, `${stem}.bin`), Buffer.concat([pos, nor, uv].map((a) => Buffer.from(a.buffer)).concat([Buffer.from(region.buffer), Buffer.from(index.buffer)])));
    lodMeta[lod].push({ id: v.id, file: `${stem}.bin`, vertices: n, indices: index.length, skinError: err });
  }
}
fs.writeFileSync(path.join(OUT, 'meshes.json'), JSON.stringify({ layout: 'float32 pos[3n], nor[3n], uv[2n]; uint8 region[n]; uint32 index[m] (n, m below)', ...lodMeta }, null, 1));
for (const f of ['atlas-2k.webp', 'atlas-1k.webp']) {
  const buf = pristine(f);
  fs.writeFileSync(path.join(OUT, `pristine-${f}`), buf);
  // lossless decode for Blender (the bake reads the brow / lash coverage from its alpha)
  await sharp(buf).ensureAlpha().png({ compressionLevel: 1 }).toFile(path.join(OUT, `pristine-${f.replace('.webp', '.png')}`));
}
console.log('[faces] extracted', Object.entries(lodMeta).map(([k, l]) => `${k}: ${l.length} variants`).join(', '));
