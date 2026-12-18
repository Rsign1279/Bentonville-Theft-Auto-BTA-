// Pass 29: parcel site surfaces were drawn from a few huge triangles, so vertex-colour mottling, mow stripes and
// kerb wear could not show (flat grey pads, bare lots). Split every triangle edge longer than a limit at its
// midpoint (consistent per edge, so no cracks), interpolating all attributes. Geometry only grows inside the
// existing "Site surfaces" primitive: no new material, texture or draw. Run BEFORE p28-parcel-recolor.mjs on
// the pristine Pass 25 parcels. usage: node tools/p29-parcel-subdivide.mjs <parcels dir> [nearEdge=5.5] [farEdge=11]
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [root, nearEdge = '5.5', farEdge = '11'] = process.argv.slice(2);
const limit = { near: Number(nearEdge), far: Number(farEdge) };
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
let before = 0, after = 0;
for (const [tile, files] of Object.entries(index.tiles)) {
  for (const [lod, file] of Object.entries(files)) {
    const path = resolve(root, lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`);
    const doc = await io.read(path);
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      const sems = prim.listSemantics(), attrs = sems.map(s => prim.getAttribute(s));
      const pos = prim.getAttribute('POSITION');
      const n0 = pos.getCount(), comps = attrs.map(a => a.getElementSize());
      // vertex store as float rows per attribute (normalised types read/write as floats)
      const rows = attrs.map((a, k) => { const r = []; const e = new Array(comps[k]).fill(0); for (let v = 0; v < n0; v++) { a.getElement(v, e); r.push(e.slice()); } return r; });
      let tris = Array.from(prim.getIndices().getArray());
      before += tris.length / 3;
      const L = limit[lod], L2 = L * L;
      const mids = new Map();
      const len2 = (a, b) => { const p = rows[0][a], q = rows[0][b]; return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; };
      const mid = (a, b) => {
        const k = a < b ? a * 4294967296 + b : b * 4294967296 + a;
        let m = mids.get(k); if (m !== undefined) return m;
        m = rows[0].length;
        for (let s = 0; s < rows.length; s++) {
          const x = rows[s][a], y = rows[s][b], o = x.map((c, i) => (c + y[i]) / 2);
          if (sems[s] === 'NORMAL') { const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; }
          rows[s].push(o);
        }
        mids.set(k, m); return m;
      };
      for (let pass = 0; pass < 4; pass++) {
        const out = []; let grew = false;
        for (let i = 0; i < tris.length; i += 3) {
          const a = tris[i], b = tris[i + 1], c = tris[i + 2];
          const sab = len2(a, b) > L2, sbc = len2(b, c) > L2, sca = len2(c, a) > L2, n = sab + sbc + sca;
          if (!n) { out.push(a, b, c); continue; }
          grew = true;
          const mab = sab ? mid(a, b) : -1, mbc = sbc ? mid(b, c) : -1, mca = sca ? mid(c, a) : -1;
          if (n === 3) out.push(a, mab, mca, mab, b, mbc, mca, mbc, c, mab, mbc, mca);
          else if (n === 1) {
            if (sab) out.push(a, mab, c, mab, b, c); else if (sbc) out.push(b, mbc, a, mbc, c, a); else out.push(c, mca, b, mca, a, b);
          } else {
            // two split edges: cut the quad off along the shorter diagonal
            if (!sab) out.push(mbc, c, mca, a, b, mbc, a, mbc, mca);
            else if (!sbc) out.push(mca, a, mab, b, c, mca, b, mca, mab);
            else out.push(mab, b, mbc, c, a, mab, c, mab, mbc);
          }
        }
        tris = out; if (!grew) break;
      }
      const n1 = rows[0].length;
      attrs.forEach((a, k) => {
        const Ctor = a.getArray().constructor;
        a.setArray(new Ctor(n1 * comps[k]));
        for (let v = 0; v < n1; v++) a.setElement(v, rows[k][v]);
      });
      prim.getIndices().setArray(new Uint32Array(tris));
      after += tris.length / 3;
    }
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(doc);
    await writeFile(path, payload);
    files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  }
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`parcel triangles ${before} -> ${after}`);
