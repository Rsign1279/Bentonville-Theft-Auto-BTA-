// Pass 34: baked "Seamed metal roof sheets" vertex colours (linear!) were blue/teal, so flat commercial roofs lit as pale cyan under the sky.
// Pull upward faces of that material to a matte weathered membrane/gravel tone (Main's flat roofs: warm grey), keep per-vertex luminance
// variation, and give the 8th Street commercial roof Main's warm matte brown. Colour data only. Run ONCE.
// usage: node tools/p34-roof-neutral.mjs <architecture dir> [--dry]
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const root = process.argv[2], dry = process.argv.includes('--dry');
const brown = { x0: 1455, x1: 1525, z0: 15, z1: 85 }; // 8th Street commercial roof (Gravel membrane): Main reads warm matte brown
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
const hash = (x, z) => { let h = Math.imul(Math.floor(x * 1.3), 0x45d9f3b) ^ Math.imul(Math.floor(z * 1.3), 0x119de1f3); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
let n = 0, nb = 0;
for (const [tile, files] of Object.entries(index.tiles ?? index)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
    const doc = await io.read(resolve(root, name)); let touched = 0;
    for (const nd of doc.getRoot().listNodes()) {
      const m = nd.getMesh(); if (!m) continue; const t = nd.getTranslation(), s = nd.getScale();
      for (const p of m.listPrimitives()) {
        const mn = p.getMaterial()?.getName() ?? '', seamed = /^Seamed metal roof/.test(mn);
        if (!seamed && !/^Gravel and weathered/.test(mn)) continue;
        const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), nr = p.getAttribute('NORMAL'); if (!c || !nr) continue;
        const q = [0, 0, 0], e = [0, 0, 0, 0], nn = [0, 0, 0];
        for (let i = 0; i < pos.getCount(); i++) {
          nr.getElement(i, nn); if (nn[1] < .8) continue;
          pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2]; c.getElement(i, e);
          const L = (.30 * e[0] + .59 * e[1] + .11 * e[2]) * 255, j = hash(x, z) - .5; let out;
          if (!seamed) { if (!(x > brown.x0 && x < brown.x1 && z > brown.z0 && z < brown.z1)) continue; }
          if (x > brown.x0 && x < brown.x1 && z > brown.z0 && z < brown.z1) { const k = 78 * (1 + .10 * j); out = [k * 1.18, k * .74, k * .56]; nb++; }
          else { const k = Math.max(44, Math.min(98, L * .55 + 38)) * (1 + .08 * j); out = [k * 1.05, k * 1.0, k * .90]; }
          touched++; n++;
          if (!dry) c.setElement(i, [Math.min(1, out[0] / 255), Math.min(1, out[1] / 255), Math.min(1, out[2] / 255), e[3]]);
        }
      }
    }
    if (dry || !touched) continue;
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(doc); await writeFile(resolve(root, name), payload);
    files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  }
}
if (!dry) await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`roof-neutral verts ${n} (brown ${nb})${dry ? ' (dry)' : ''}`);
