// Pass 29 (wider than Pass 28: no 110 m cap, overlap match, full tint): some kitted commercial/townhouse volumes lost the brick and brown masonry of the surveyed
// baseline (they became cream stone). For every building group whose footprint sat inside a brick
// baseline group, shift the wall vertex colours toward the baseline mean. Colour data only: no geometry,
// no new draw. usage: node tools/p28-brick-restore.mjs <baseline architecture dir> <architecture dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const wallMaterials = /^(?!Daylit|Distance|Clear coated)/;
const roofish = /^(Rough sawn and composition shingles|Seamed metal roof sheets|Gravel and weathered rubber membrane)/;
const wallish = /^(Fired masonry|Aperture-pattern|Milled stone|Weathered siding)/;
const swapToBrick = /^(Milled stone|Weathered siding)/;
const brick = ([r, g, b]) => r - b > 12 && r > g * 1.15;
async function groups(doc, wantVertices) {
  const P = [], C = [], W = [], R = [], par = [], key = new Map(), refs = [];
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const e = [0, 0, 0, 0], q = [0, 0, 0];
  for (const nd of doc.getRoot().listNodes()) {
    const m = nd.getMesh(); if (!m) continue;
    const ts = nd.getTranslation(), sc = nd.getScale();
    for (const p of m.listPrimitives()) {
      const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), idx = p.getIndices().getArray(), map = [];
      for (let v = 0; v < pos.getCount(); v++) {
        pos.getElement(v, q); q[0] = q[0] * sc[0] + ts[0]; q[1] = q[1] * sc[1] + ts[1]; q[2] = q[2] * sc[2] + ts[2];
        const k = q.map(x => Math.round(x * 50)).join(',');
        let id = key.get(k);
        if (id === undefined) { id = P.length; key.set(k, id); P.push([q[0], q[1], q[2]]); par.push(id); C.push([0, 0, 0, 0]); W.push([0, 0, 0, 0]); R.push([0, 0, 0, 0]); }
        map.push(id); c.getElement(v, e); if (roofish.test(p.getMaterial()?.getName() ?? '')) { R[id][0] += e[0]; R[id][1] += e[1]; R[id][2] += e[2]; R[id][3]++; } if (wallish.test(p.getMaterial()?.getName() ?? '')) { W[id][0] += e[0]; W[id][1] += e[1]; W[id][2] += e[2]; W[id][3]++; } C[id][0] += e[0]; C[id][1] += e[1]; C[id][2] += e[2]; C[id][3]++;
      }
      for (let i = 0; i < idx.length; i += 3) { const a = map[idx[i]]; par[find(map[idx[i + 1]])] = find(a); par[find(map[idx[i + 2]])] = find(a); }
      if (wantVertices) refs.push({ prim: p, map, material: p.getMaterial()?.getName() ?? '' });
    }
  }
  const g = new Map();
  for (let v = 0; v < P.length; v++) {
    const r = find(v), o = g.get(r) ?? { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y0: 1e9, y1: -1e9, c: [0, 0, 0, 0], w: [0, 0, 0, 0], r: [0, 0, 0, 0] };
    o.x0 = Math.min(o.x0, P[v][0]); o.x1 = Math.max(o.x1, P[v][0]); o.z0 = Math.min(o.z0, P[v][2]); o.z1 = Math.max(o.z1, P[v][2]);
    o.y0 = Math.min(o.y0, P[v][1]); o.y1 = Math.max(o.y1, P[v][1]);
    for (let k = 0; k < 4; k++) { o.c[k] += C[v][k]; o.w[k] += W[v][k]; o.r[k] += R[v][k]; } g.set(r, o);
  }
  for (const o of g.values()) { o.col = o.c.slice(0, 3).map(x => x / o.c[3] * 255); o.rcol = o.r[3] > 3 ? o.r.slice(0, 3).map(x => x / o.r[3] * 255) : null; o.wcol = o.w[3] > 3 ? o.w.slice(0, 3).map(x => x / o.w[3] * 255) : o.col; }
  return { g, find, refs };
}

const tintedVerts = new WeakMap();
const tintOnce = (c, v, e, k) => {
  let set = tintedVerts.get(c); if (!set) tintedVerts.set(c, set = new Set());
  if (set.has(v)) return false; set.add(v);
  c.getElement(v, e);
  const r = Math.min(1, e[0] * (1 + (k[0] - 1) * .98)), g = Math.min(1, e[1] * (1 + (k[1] - 1) * .98));
  // keep the hue on the warm side: brick is never bluer than 0.9 of its green
  c.setElement(v, [r, g, Math.min(g * .9, e[2] * (1 + (k[2] - 1) * .98)), e[3]]);
  return true;
};
const [baseDir, dir] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(dir, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
let tinted = 0, tiles = 0, roofs = 0;
for (const [tile, files] of Object.entries(index.tiles)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
    const baseBytes = await readFile(resolve(baseDir, name)), curBytes = await readFile(resolve(dir, name));
    if (Buffer.compare(baseBytes, curBytes) === 0) continue;
    const base = await groups(await io.read(resolve(baseDir, name)), false);
    console.log("file", name); const doc = await io.read(resolve(dir, name));
    const cur = await groups(doc, true);
    const baseBrick = [...base.g.values()].filter(o => o.y1 - o.y0 > 3 && o.x1 - o.x0 > 3 && o.x1 - o.x0 < 420 && o.z1 - o.z0 < 420 && brick(o.wcol));
    const target = new Map();
    for (const [r, o] of cur.g) {
      // (no skip: ratio is wall-only, ~1 where already matched)
      const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
      const hit = baseBrick.find(b => cx >= b.x0 - 1 && cx <= b.x1 + 1 && cz >= b.z0 - 1 && cz <= b.z1 + 1);
      if (hit) target.set(r, hit.wcol.map((x, k) => Math.max(.4, Math.min(3.2, x / Math.max(8, o.wcol[k])))));
    }
    // Roofs: where the baseline roof of the same footprint was brighter or more colourful, restore it (the Pass 28 panel called
    // the roofs dark and uniform next to Main). Only the roof materials move; walls use the brick ratio above.
    const sat = c => (Math.max(...c) - Math.min(...c)) / Math.max(8, Math.max(...c)), lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
    const baseAll = [...base.g.values()].filter(o => o.rcol && o.x1 - o.x0 > 3 && o.x1 - o.x0 < 420 && o.z1 - o.z0 < 420);
    const roofTarget = new Map();
    for (const [r, o] of cur.g) {
      if (!o.rcol) continue;
      const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
      const hit = baseAll.find(b => cx >= b.x0 - 1 && cx <= b.x1 + 1 && cz >= b.z0 - 1 && cz <= b.z1 + 1);
      if (hit && (lum(hit.rcol) > lum(o.rcol) * 1.1 || sat(hit.rcol) > sat(o.rcol) + .05))
        roofTarget.set(r, hit.rcol.map((x, k) => Math.max(.6, Math.min(2.2, x / Math.max(8, o.rcol[k])))));
    }
    if (!target.size && !roofTarget.size) continue;
    const e = [0, 0, 0, 0];
    const brickMaterial = doc.getRoot().listMaterials().find(m => /^Fired masonry/.test(m.getName()));
    for (const { prim, map, material } of cur.refs) {
      // Cream stone cladding on a brick baseline building becomes the fired masonry material, so the
      // texture (not only the tint) reads as brick. Triangles move to a sibling primitive that shares
      // the same vertex data; the material already exists in the tile, so no draw is added.
      if (brickMaterial && swapToBrick.test(material)) {
        const index = prim.getIndices(), array = index.getArray(), keep = [], moved = [];
        for (let i = 0; i < array.length; i += 3) {
          (target.has(cur.find(map[array[i]])) ? moved : keep).push(array[i], array[i + 1], array[i + 2]);
        }
        if (moved.length && !keep.length) {
          prim.setMaterial(brickMaterial);
          const c = prim.getAttribute('COLOR_0');
          for (let t = 0; t < moved.length; t++) { const v = moved[t]; tintOnce(c, v, e, target.get(cur.find(map[v]))); }
          tinted += moved.length / 3;
          continue;
        }
        if (moved.length) {
          const ctor = array.constructor;
          const mesh = prim.listParents().find(x => x.propertyType === 'Mesh');
          const sibling = doc.createPrimitive().setMaterial(brickMaterial).setMode(prim.getMode());
          for (const semantic of prim.listSemantics()) sibling.setAttribute(semantic, prim.getAttribute(semantic));
          sibling.setIndices(doc.createAccessor().setType('SCALAR').setArray(new ctor(moved)));
          index.setArray(new ctor(keep));
          mesh.addPrimitive(sibling);
          const c = prim.getAttribute('COLOR_0');
          for (let t = 0; t < moved.length; t++) { const v = moved[t]; tintOnce(c, v, e, target.get(cur.find(map[v]))); }
          tinted += moved.length / 3;
          continue;
        }
      }
      if (roofish.test(material)) {
        const c = prim.getAttribute('COLOR_0');
        for (let v = 0; v < map.length; v++) {
          const t = roofTarget.get(cur.find(map[v])); if (!t) continue;
          let set = tintedVerts.get(c); if (!set) tintedVerts.set(c, set = new Set());
          const key = -1 - v; if (set.has(key)) continue; set.add(key);
          c.getElement(v, e);
          c.setElement(v, [Math.min(1, e[0] * (1 + (t[0] - 1) * .85)), Math.min(1, e[1] * (1 + (t[1] - 1) * .85)), Math.min(1, e[2] * (1 + (t[2] - 1) * .85)), e[3]]);
          roofs++;
        }
        continue;
      }
      if (!wallMaterials.test(material)) continue;
      const c = prim.getAttribute('COLOR_0');
      for (let v = 0; v < map.length; v++) {
        const t = target.get(cur.find(map[v])); if (!t) continue;
        if (tintOnce(c, v, e, t)) tinted++;
      }
    }
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(doc);
    await writeFile(resolve(dir, name), payload);
    files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
    tiles++; console.log(name, 'groups tinted', target.size);
  }
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`tinted ${tinted} wall vertices and ${roofs} roof vertices in ${tiles} files`);
