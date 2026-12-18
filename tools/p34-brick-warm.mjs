// Pass 34: kitted masonry west of the Terry Block (x 250-560, z -1100..-700) was a dark saturated rust (linear ~77,14,8) where Main reads warm brown brick (~81,48,32).
// Lift green/blue toward a warm brick ratio per vertex (keeps mottling). Colour data only. Run on the Pass 33 masonry (it is a fixed-point map: re-running moves g,b toward 0.64r/0.44r only). usage: node tools/p34-brick-warm.mjs <architecture dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const root = process.argv[2], box = { x0: 250, x1: 560, z0: -1100, z1: -700 }, tile = '0_-1';
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8')), files = (index.tiles ?? index)[tile]; let n = 0;
for (const [lod, file] of Object.entries(files)) {
  const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`, doc = await io.read(resolve(root, name)); let touched = 0;
  for (const nd of doc.getRoot().listNodes()) {
    const m = nd.getMesh(); if (!m) continue; const t = nd.getTranslation(), s = nd.getScale();
    for (const p of m.listPrimitives()) {
      if (!/^Fired masonry/.test(p.getMaterial()?.getName() ?? '')) continue;
      const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'); if (!c) continue; const q = [0, 0, 0], e = [0, 0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2]; if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
        c.getElement(i, e); const r = e[0] * 255, g = e[1] * 255, b = e[2] * 255; if (r < 40 || r > 125 || g > r * .6) continue;
        c.setElement(i, [Math.min(1, r * 1.12 / 255), Math.min(1, (g + (r * .64 - g) * .85) / 255), Math.min(1, (b + (r * .44 - b) * .85) / 255), e[3]]); touched++;
      }
    }
  }
  if (!touched) continue; n += touched;
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const payload = await io.writeBinary(doc); await writeFile(resolve(root, name), payload);
  files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
}
await writeFile(indexPath, JSON.stringify(index) + '\n'); console.log('brick-warm verts', n);
