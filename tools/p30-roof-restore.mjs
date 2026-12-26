// Pass 30: some kitted commercial roofs lost Main's grey membrane/coping colour and became brown/teal.
// For each 25 m cell, shift the base (non-mechanical) vertex colours of the "Surveyed roof coping" primitive toward
// Main's cell mean (per channel ratio, clamped). Bright appended mechanicals (average > 100) are left alone.
// Colour data only: no geometry, no new draws. Idempotent (a second run finds ratios close to 1).
// usage: node tools/p30-roof-restore.mjs <main architecture dir> <architecture dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [mainRoot, root] = process.argv.slice(2, 4);
const cell = 25, mat = /^(Surveyed roof coping|Seamed metal roof|Milled stone|Gravel and weathered)/, coping = /^(Surveyed roof coping|Seamed metal roof)/;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
function* verts(doc) {
  for (const nd of doc.getRoot().listNodes()) {
    const m = nd.getMesh(); if (!m) continue;
    const t = nd.getTranslation(), s = nd.getScale();
    for (const p of m.listPrimitives()) {
      if (!mat.test(p.getMaterial()?.getName() ?? '')) continue;
      const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), nrm = p.getAttribute('NORMAL'); if (!c) continue;
      const isCoping = coping.test(p.getMaterial()?.getName() ?? ''), n3 = [0, 0, 0];
      const q = [0, 0, 0], e = [0, 0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, q); c.getElement(i, e);
        const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
        // Walls of stone/plaster kits are not touched: only roof-like upward faces of the non-coping materials move, and only darker.
        if (!isCoping) { if (!nrm) continue; nrm.getElement(i, n3); if (n3[1] < .8) continue; }
        yield { c, i, e: [e[0] * 255, e[1] * 255, e[2] * 255, e[3]], key: `${isCoping ? 'c' : 'r'}${Math.floor(x / cell)},${Math.floor(z / cell)}` };
      }
    }
  }
}
const means = doc => { const g = new Map(); for (const v of verts(doc)) { if ((v.e[0] + v.e[1] + v.e[2]) / 3 > 100) continue; const o = g.get(v.key) ?? [0, 0, 0, 0]; o[0] += v.e[0]; o[1] += v.e[1]; o[2] += v.e[2]; o[3]++; g.set(v.key, o); } return g; };
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
let changed = 0, total = 0;
for (const [tile, files] of Object.entries(index.tiles ?? index)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
    let mdoc; try { mdoc = await io.read(resolve(mainRoot, name)); } catch { continue; }
    const M = means(mdoc), doc = await io.read(resolve(root, name)), O = means(doc);
    const gain = new Map();
    for (const [k, o] of O) {
      const m = M.get(k); if (!m || m[3] < 12 || o[3] < 12) continue;
      const mo = [o[0] / o[3], o[1] / o[3], o[2] / o[3]], mm = [m[0] / m[3], m[1] / m[3], m[2] / m[3]];
      if (Math.abs(mo[0] - mm[0]) + Math.abs(mo[1] - mm[1]) + Math.abs(mo[2] - mm[2]) < 20) continue;
      const g = mm.map((v, i) => Math.max(.35, Math.min(3, (v + 2) / (mo[i] + 2))));
      if (k[0] === 'r' && Math.max(...g) > 1) continue; // upward non-coping faces: only darken
      gain.set(k, g);
    }
    for (const v of verts(doc)) {
      total++;
      const g = gain.get(v.key); if (!g || (v.e[0] + v.e[1] + v.e[2]) / 3 > 100) continue;
      const k = g.map(x => 1 + (x - 1) * .94);
      v.c.setElement(v.i, [Math.min(1, v.e[0] * k[0] / 255), Math.min(1, v.e[1] * k[1] / 255), Math.min(1, v.e[2] * k[2] / 255), v.e[3]]);
      changed++;
    }
    if (!gain.size) continue;
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(doc);
    await writeFile(resolve(root, name), payload);
    files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  }
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`roof-restored ${changed}/${total} vertices`);
