// Pass 31: the far-left flat pad in aerial-eighth (parcels 1_0, x 1275-1335, z -175..-65) read as a flat blue-slate slab.
// Lift the dark olive site surface toward Main's pale gravel-lot tone with per-vertex mottling. Colour data only, run ONCE.
// usage: node tools/p31-pad-lift.mjs <parcels dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const root = process.argv[2];
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
const hash = (x, z) => { let h = Math.imul(Math.floor(x * 1.7), 0x45d9f3b) ^ Math.imul(Math.floor(z * 1.7), 0x119de1f3); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const tile = '1_0', files = (index.tiles ?? index)[tile]; let n = 0;
for (const [lod, file] of Object.entries(files)) {
  const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
  const doc = await io.read(resolve(root, name)); let touched = 0;
  for (const nd of doc.getRoot().listNodes()) {
    const m = nd.getMesh(); if (!m) continue; const t = nd.getTranslation(), s = nd.getScale();
    for (const p of m.listPrimitives()) {
      if (!/^Site surfaces/.test(p.getMaterial()?.getName() ?? '')) continue;
      const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), q = [0, 0, 0], e = [0, 0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
        if (x < 1275 || x > 1335 || z < -175 || z > -65) continue; c.getElement(i, e);
        const r = e[0] * 255, g = e[1] * 255, b = e[2] * 255, a = (r + g + b) / 3; if (a > 62) continue;
        const k = 2.05 + .55 * (hash(x, z) - .5), tint = [1.04, 1.0, .86];
        c.setElement(i, [Math.min(1, r * k * tint[0] / 255), Math.min(1, (g * .55 + a * .45) * k * tint[1] / 255), Math.min(1, (b * .5 + a * .5) * k * tint[2] / 255), e[3]]); touched++;
      }
    }
  }
  if (!touched) continue; n += touched;
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const payload = await io.writeBinary(doc); await writeFile(resolve(root, name), payload);
  files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
}
await writeFile(indexPath, JSON.stringify(index) + '\n'); console.log('pad-lift verts', n);
