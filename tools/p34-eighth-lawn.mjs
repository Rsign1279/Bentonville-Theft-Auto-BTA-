// Pass 34: the 8th Street mid-left site surfaces (tile 1_0, x 1230-1360, z -210..-20) were lifted ~1.4x brighter than Main
// (Pass 26-31 pad recolours), reading as a washed-out cream/grey blotch where Main has dark olive soil and clean lawn.
// Per 25 m cell, scale "Site surfaces" vertex colours back toward Main's cell mean (darken only, 88% of the way), keeping per-vertex mottling.
// Colour data only. Run ONCE. usage: node tools/p34-eighth-lawn.mjs <main parcels dir> <parcels dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const [mainRoot, root] = process.argv.slice(2, 4), tile = '1_0', cell = 25, box = { x0: 1230, x1: 1360, z0: -210, z1: -20 };
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
function* verts(doc) {
  for (const nd of doc.getRoot().listNodes()) {
    const m = nd.getMesh(); if (!m) continue; const t = nd.getTranslation(), s = nd.getScale();
    for (const p of m.listPrimitives()) {
      if (!/^Site surfaces/.test(p.getMaterial()?.getName() ?? '')) continue;
      const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'); if (!c) continue; const q = [0, 0, 0], e = [0, 0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
        if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue; c.getElement(i, e);
        yield { c, i, e: [e[0] * 255, e[1] * 255, e[2] * 255, e[3]], key: `${Math.floor(x / cell)},${Math.floor(z / cell)}` };
      }
    }
  }
}
const means = doc => { const g = new Map(); for (const v of verts(doc)) { const o = g.get(v.key) ?? [0, 0, 0, 0]; o[0] += v.e[0]; o[1] += v.e[1]; o[2] += v.e[2]; o[3]++; g.set(v.key, o); } return g; };
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8')), files = (index.tiles ?? index)[tile];
let changed = 0;
for (const [lod, file] of Object.entries(files)) {
  const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
  let mdoc; try { mdoc = await io.read(resolve(mainRoot, name)); } catch { continue; }
  const M = means(mdoc), doc = await io.read(resolve(root, name)), O = means(doc), gain = new Map();
  for (const [k, o] of O) {
    const m = M.get(k); if (!m || m[3] < 8 || o[3] < 8) continue;
    const g = [0, 1, 2].map(i => Math.max(.5, Math.min(1, ((m[i] / m[3]) + 2) / ((o[i] / o[3]) + 2)))); if (Math.min(...g) > .96) continue; gain.set(k, g);
  }
  for (const v of verts(doc)) {
    const g = gain.get(v.key); if (!g) continue; const k = g.map(x => 1 + (x - 1) * .88);
    v.c.setElement(v.i, [Math.min(1, v.e[0] * k[0] / 255), Math.min(1, v.e[1] * k[1] / 255), Math.min(1, v.e[2] * k[2] / 255), v.e[3]]); changed++;
  }
  if (!gain.size) continue;
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const payload = await io.writeBinary(doc); await writeFile(resolve(root, name), payload);
  files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
}
await writeFile(indexPath, JSON.stringify(index) + '\n'); console.log('eighth-lawn verts', changed);
