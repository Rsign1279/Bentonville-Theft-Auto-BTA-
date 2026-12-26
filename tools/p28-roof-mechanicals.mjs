// Pass 28: bake rooftop mechanicals (air handlers, vents, roof hatches, parapet ledge boxes) onto the flat
// membrane roofs of the near architecture tiles. Geometry and vertex colour are appended to the existing
// untextured "Surveyed roof coping, service rooms and solar racks" primitive of the same building, so no
// material, texture or draw is added. usage: node tools/p28-roof-mechanicals.mjs <architecture dir> [maxPerTile]
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const dir = process.argv[2], defaultCap = Number(process.argv[3] ?? 160);
// per-tile caps: node tools/p28-roof-mechanicals.mjs dir 160 0_-1:40,1_0:0
const caps = Object.fromEntries((process.argv[4] ?? '').split(',').filter(Boolean).map(x => x.split(':')).map(([k, v]) => [k, Number(v)]));
const hash = (a, b) => { let v = (Math.imul(a | 0, 1597334677) ^ Math.imul(b | 0, 3812015801)) >>> 0; v = Math.imul(v ^ (v >>> 16), 2246822507) >>> 0; return ((v ^ (v >>> 13)) >>> 0) / 4294967296; };
const kinds = [
  // [width, depth, height, body colour, top colour, weight]
  { w: 2.3, d: 1.3, h: 1.35, body: [150, 154, 152], top: [182, 186, 184], weight: 5 },   // packaged air handler
  { w: 1.5, d: 1.5, h: 1.1,  body: [128, 134, 134], top: [166, 170, 170], weight: 3 },   // condenser
  { w: 1.0, d: 1.0, h: .36,  body: [196, 190, 170], top: [212, 208, 190], weight: 3 },   // roof hatch
  { w: .55, d: .55, h: 1.05, body: [80, 84, 86],    top: [112, 116, 118], weight: 3 },   // vent stack
  { w: 3.6, d: .9,  h: .55,  body: [104, 98, 90],   top: [134, 128, 118], weight: 1 },   // duct run
];
const totalWeight = kinds.reduce((a, k) => a + k.weight, 0);
const pick = r => { let t = r * totalWeight; for (const k of kinds) { if ((t -= k.weight) < 0) return k; } return kinds[0]; };

function box(cx, cy, cz, yaw, k, out, scale, tint) {
  const hw = k.w / 2, hd = k.d / 2, c = Math.cos(yaw), s = Math.sin(yaw);
  const corner = (x, z) => [cx + x * c - z * s, cz + x * s + z * c];
  const P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => corner(x, z));
  const face = (pts, n, col) => out.push({ pts, n, col });
  for (let i = 0; i < 4; i++) {
    const a = P[i], b = P[(i + 1) % 4];
    const nx = (b[1] - a[1]), nz = -(b[0] - a[0]), l = Math.hypot(nx, nz) || 1;
    face([[a[0], cy, a[1]], [b[0], cy, b[1]], [b[0], cy + k.h, b[1]], [a[0], cy + k.h, a[1]]], [nx / l, 0, nz / l], k.body.map((v, j) => v * tint));
  }
  face(P.map(p => [p[0], cy + k.h, p[1]]).reverse(), [0, 1, 0], k.top.map(v => v * tint));
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(dir, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
let grandTris = 0, grandUnits = 0;
for (const [tile, files] of Object.entries(index.tiles)) {
  if (!files.near) continue;
  const name = `${tile}.glb`;
  const doc = await io.read(resolve(dir, name));
  let units = 0, tris = 0;
  const candidates = [];
  let nodeId = 0;
  for (const nd of doc.getRoot().listNodes()) {
    const mesh = nd.getMesh(); if (!mesh) continue;
    nodeId++;
    const prims = mesh.listPrimitives();
    const membrane = prims.filter(p => /^Gravel and weathered/.test(p.getMaterial()?.getName() ?? ''));
    const service = prims.find(p => /^Surveyed roof coping/.test(p.getMaterial()?.getName() ?? ''));
    if (!membrane.length || !service) continue;
    const ts = nd.getTranslation(), sc = nd.getScale()[0], q = 32767;
    for (const m of membrane) {
      const pos = m.getAttribute('POSITION'), nor = m.getAttribute('NORMAL'), idx = m.getIndices().getArray();
      const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], n = [0, 0, 0];
      for (let i = 0; i < idx.length; i += 3) {
        pos.getElement(idx[i], a); pos.getElement(idx[i + 1], b); pos.getElement(idx[i + 2], c); nor.getElement(idx[i], n);
        if (n[1] < .95) continue;
        const A = a.map((v, j) => v * sc + ts[j]), B = b.map((v, j) => v * sc + ts[j]), C = c.map((v, j) => v * sc + ts[j]);
        const ab = [B[0] - A[0], B[2] - A[2]], ac = [C[0] - A[0], C[2] - A[2]], bc = [C[0] - B[0], C[2] - B[2]];
        const area = Math.abs(ab[0] * ac[1] - ab[1] * ac[0]) / 2;
        const longest = Math.max(Math.hypot(...ab), Math.hypot(...ac), Math.hypot(...bc));
        const altitude = 2 * area / Math.max(longest, .01);
        if (area < 16 || altitude < 3.2 || Math.max(A[1], B[1], C[1]) - Math.min(A[1], B[1], C[1]) > .25) continue;
        const edge = Math.hypot(...ab) === longest ? ab : Math.hypot(...ac) === longest ? ac : bc;
        candidates.push({ node: nd, service, A, B, C, area, yaw: Math.atan2(edge[1], edge[0]), seed: nodeId * 7919 + i });
      }
    }
  }
  // Deterministic selection, strongest candidates (larger roofs) first, capped per tile.
  candidates.sort((x, y) => y.area - x.area || x.seed - y.seed);
  const cap = caps[tile] ?? defaultCap;
  const chosen = [];
  for (let planned = 0, i = 0; i < candidates.length && planned < cap; i++) {
    chosen.push(candidates[i]);
    planned += candidates[i].area > 400 ? 3 : candidates[i].area > 140 ? 2 : 1;
  }
  const byService = new Map();
  for (const t of chosen) {
    const list = byService.get(t.service) ?? []; list.push(t); byService.set(t.service, list);
  }
  for (const [service, list] of byService) {
    const faces = [];
    let node = null;
    for (const t of list) {
      node = t.node;
      const count = t.area > 400 ? 3 : t.area > 140 ? 2 : 1;
      for (let u = 0; u < count; u++) {
        const r1 = hash(t.seed, u * 3 + 1), r2 = hash(t.seed, u * 3 + 2), r3 = hash(t.seed, u * 3 + 3);
        // barycentric position kept at least .30 from each edge
        const w0 = .3 + r1, w1 = .3 + r2, w2 = .3 + hash(t.seed, u * 3 + 7), sum = w0 + w1 + w2;
        const l0 = w0 / sum, l1 = w1 / sum, l2 = w2 / sum;
        const x = t.A[0] * l0 + t.B[0] * l1 + t.C[0] * l2, z = t.A[2] * l0 + t.B[2] * l1 + t.C[2] * l2;
        const y = (t.A[1] + t.B[1] + t.C[1]) / 3;
        const kind = pick(r3);
        const tint = .86 + .28 * hash(t.seed, u + 90);
        box(x, y, z, t.yaw + (hash(t.seed, u + 50) > .5 ? 0 : Math.PI / 2) * (kind.w > 3 ? 0 : 1), kind, faces, 1, tint);
        units++;
      }
    }
    if (!faces.length || !node) continue;
    const ts = node.getTranslation(), sc = node.getScale()[0];
    const pos = service.getAttribute('POSITION'), nor = service.getAttribute('NORMAL'), col = service.getAttribute('COLOR_0'), idx = service.getIndices();
    const baseCount = pos.getCount(), add = faces.length * 4;
    if (baseCount + add > 65535) continue;
    const P = new Int16Array((baseCount + add) * 3), N = new Int8Array((baseCount + add) * 3), C = new Uint8Array((baseCount + add) * 3);
    P.set(pos.getArray()); N.set(nor.getArray()); C.set(col.getArray());
    const I = new Uint16Array(idx.getCount() + faces.length * 6); I.set(idx.getArray());
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    let vi = baseCount, ii = idx.getCount();
    for (const f of faces) {
      for (let k = 0; k < 4; k++) {
        const [x, y, z] = f.pts[k];
        P[vi * 3] = clamp(Math.round((x - ts[0]) / sc * 32767), -32767, 32767);
        P[vi * 3 + 1] = clamp(Math.round((y - ts[1]) / sc * 32767), -32767, 32767);
        P[vi * 3 + 2] = clamp(Math.round((z - ts[2]) / sc * 32767), -32767, 32767);
        N[vi * 3] = Math.round(f.n[0] * 127); N[vi * 3 + 1] = Math.round(f.n[1] * 127); N[vi * 3 + 2] = Math.round(f.n[2] * 127);
        C[vi * 3] = clamp(Math.round(f.col[0]), 0, 255); C[vi * 3 + 1] = clamp(Math.round(f.col[1]), 0, 255); C[vi * 3 + 2] = clamp(Math.round(f.col[2]), 0, 255);
        vi++;
      }
      const b = vi - 4;
      I.set([b, b + 1, b + 2, b, b + 2, b + 3], ii); ii += 6; tris += 2;
    }
    pos.setArray(P); nor.setArray(N); col.setArray(C); idx.setArray(I);
  }
  if (!tris) continue;
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const payload = await io.writeBinary(doc);
  await writeFile(resolve(dir, name), payload);
  files.near = { ...files.near, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  grandTris += tris; grandUnits += units;
  console.log(name, 'candidates', candidates.length, 'units', units, 'tris', tris);
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`roof mechanicals: ${grandUnits} units, ${grandTris} triangles total`);
