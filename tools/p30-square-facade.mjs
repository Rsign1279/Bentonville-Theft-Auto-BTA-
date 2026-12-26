// Pass 30: the commercial building across the Square (street-square camera, x 573-620, z -1053..-1003) was swapped to fired
// masonry by the Pass 29 brick restore and read dark brown with teal glass next to Main's tan stone. Lift and warm its masonry
// vertex colours (colour data only; the brick texture stays). Run once on the Pass 29 architecture/0_-1.glb.
// usage: node tools/p30-square-facade.mjs <architecture dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const dir = process.argv[2], box = { x0: 572, x1: 621, z0: -1054, z1: -1002 }, gain = [1.9, 2.25, 2.55];
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(dir, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
const doc = await io.read(resolve(dir, '0_-1.glb')), q = [0, 0, 0], e = [0, 0, 0, 0];
let n = 0;
for (const nd of doc.getRoot().listNodes()) {
  const m = nd.getMesh(); if (!m) continue;
  const t = nd.getTranslation(), s = nd.getScale();
  for (const p of m.listPrimitives()) {
    if (!/^Fired masonry/.test(p.getMaterial()?.getName() ?? '')) continue;
    const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0');
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, q);
      const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
      if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
      c.getElement(i, e); c.setElement(i, [Math.min(1, e[0] * gain[0]), Math.min(1, e[1] * gain[1]), Math.min(1, e[2] * gain[2]), e[3]]); n++;
    }
  }
}
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
const payload = await io.writeBinary(doc);
await writeFile(resolve(dir, '0_-1.glb'), payload);
index.tiles['0_-1'].near = { ...index.tiles['0_-1'].near, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`lifted ${n} masonry vertices`);
