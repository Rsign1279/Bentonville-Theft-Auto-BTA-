import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const root = process.argv[2];
const indexPath = resolve(root, 'index.json');
const index = JSON.parse(await readFile(indexPath, 'utf8'));
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
let before = 0, after = 0;
for (const [tile, files] of Object.entries(index.tiles)) {
  for (const [lod, file] of Object.entries(files)) {
    const path = resolve(root, lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`);
    const document = await io.read(path);
    await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    document.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(document);
    before += file.bytes;
    after += payload.byteLength;
    await writeFile(path, payload);
    files[lod] = { bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  }
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`Parcel meshes: ${before.toLocaleString()} uncompressed, ${after.toLocaleString()} bytes shipped`);
