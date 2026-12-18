// Pass 31: Main's big-box roof reads dark slate; Pass 28-30 kit colours left some roofs teal/green and a few near-black-blue.
// Colour data only (no geometry, no draws). Run ONCE on the Pass 30 architecture state.
// usage: node tools/p31-roof-tone.mjs <architecture dir> [--dry]
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const root = process.argv[2], dry = process.argv.includes('--dry');
const mat = /^(Seamed metal roof|Surveyed roof coping|Distance roof finishes)/;
// Targeted blemishes only (Pass 30 review): upper-left big-box store in aerial-neighborhood, flat dark pad roof in aerial-eighth.
const zones = [{ x: 0, z: 0, r: 1e9, kind: 'teal' }, { x: -713, z: -1534, r: 120, kind: 'tealCoping' }, { x: 1210, z: -108, r: 85, kind: 'dark' }];
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
let teal = 0, dark = 0, total = 0;
for (const [tile, files] of Object.entries(index.tiles ?? index)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
    const doc = await io.read(resolve(root, name)); let touched = 0;
    for (const nd of doc.getRoot().listNodes()) {
      const m = nd.getMesh(); if (!m) continue;
      const t = nd.getTranslation(), sc = nd.getScale();
      for (const p of m.listPrimitives()) {
        const mn = p.getMaterial()?.getName() ?? ''; if (!mat.test(mn)) continue;
        const c = p.getAttribute('COLOR_0'), nrm = p.getAttribute('NORMAL'); if (!c) continue;
        const e = [0, 0, 0, 0], n3 = [0, 0, 0], q = [0, 0, 0], pos = p.getAttribute('POSITION');
        for (let i = 0; i < c.getCount(); i++) {
          total++; pos.getElement(i, q); const wx = q[0] * sc[0] + t[0], wz = q[2] * sc[2] + t[2]; const kinds = new Set(zones.filter(z => Math.hypot(wx - z.x, wz - z.z) < z.r).map(z => z.kind)); c.getElement(i, e); if (nrm) { nrm.getElement(i, n3); if (n3[1] < .8) continue; }
          const r = e[0] * 255, g = e[1] * 255, b = e[2] * 255, a = (r + g + b) / 3;
          if (a > 95) continue;
          let out = null;
          if ((kinds.has('teal') && /^(Seamed|Distance)/.test(mn) || kinds.has('tealCoping')) && g >= r * 1.25 && g >= b - 2 && a > 20) { out = [a * 1.12, a * 1.22, a * 1.50]; teal++; } // teal / green cast -> slate
          else if (kinds.has('dark') && a <= 40 && b > r + 4) { out = [a * 3.8, a * 4.0, a * 4.1]; dark++; } // near-black blue sheet -> mid galvalume
          if (!out) continue;
          touched++; if (!dry) c.setElement(i, [Math.min(1, out[0] / 255), Math.min(1, out[1] / 255), Math.min(1, out[2] / 255), e[3]]);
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
console.log(`roof-tone teal ${teal} dark ${dark} of ${total}${dry ? ' (dry)' : ''}`);
