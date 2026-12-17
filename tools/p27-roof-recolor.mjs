// Pass 27 (supersedes p26-roof-recolor): gentler lift and warm/cool drift (about half of Pass 26) so large commercial roofs keep contrast against lots; bake lighter, more varied roof tones into the baked architecture tiles.
// Rewrites COLOR_0 on roof-facing vertices only (no geometry, texture or draw-group change).
// usage: node tools/p27-roof-recolor.mjs public/replica/v1/architecture   (run once on pristine tiles)
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const hash2 = (i, j) => { let v = (Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801)) >>> 0; v = Math.imul(v ^ (v >>> 16), 2246822507) >>> 0; return ((v ^ (v >>> 13)) & 0xffff) / 65535; };
const noise = (x, z, m) => { x /= m; z /= m; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, s = t => t * t * (3 - 2 * t);
  const a = hash2(i, j) * (1 - s(u)) + hash2(i + 1, j) * s(u), b = hash2(i, j + 1) * (1 - s(u)) + hash2(i + 1, j + 1) * s(u); return a * (1 - s(v)) + b * s(v); };

function roof(r, g, b, x, z) {
  const lum = .2126 * r + .7152 * g + .0722 * b;
  const block = noise(x, z, 46), patch = noise(x + 311, z - 97, 13);
  // dark membranes and shingles lift toward weathered grey; light ones stay light
  const lift = Math.max(0, .30 - lum) * (.30 + .40 * block);
  const warm = (patch - .5) * .20 + .03, tone = .96 + .15 * noise(x - 71, z + 29, 27);
  let nr = (r + lift * .97) * tone * (1 + warm), ng = (g + lift) * tone * (1 + warm * .25), nb = (b + lift * 1.02) * tone * (1 - warm);
  return [nr, ng, nb];
}

const root = process.argv[2], indexPath = resolve(root, 'index.json');
const index = JSON.parse(await readFile(indexPath, 'utf8'));
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
let changed = 0, total = 0;
const tiles = index.tiles ?? index;
for (const [tile, files] of Object.entries(tiles)) {
  for (const [lod, file] of Object.entries(files)) {
    if (!file || typeof file !== 'object' || !('sha256' in file)) continue;
    const path = resolve(root, lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`);
    const doc = await io.read(path);
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh(); if (!mesh) continue;
      const [tx, , tz] = node.getTranslation(), [sx, , sz] = node.getScale();
      for (const prim of mesh.listPrimitives()) {
        const c = prim.getAttribute('COLOR_0'), n = prim.getAttribute('NORMAL'), p = prim.getAttribute('POSITION');
        if (!c || !n || !p) continue;
        const name = prim.getMaterial()?.getName() ?? '';
        if (/glaz/i.test(name)) continue;
        const isRoofMat = /roof/i.test(name);
        const v = [0, 0, 0, 0], q = [0, 0, 0], nn = [0, 0, 0];
        for (let i = 0; i < c.getCount(); i++) {
          n.getElement(i, nn);
          if (!(isRoofMat || nn[1] > .85)) continue;
          if (nn[1] < .4) continue;
          c.getElement(i, v); p.getElement(i, q);
          const [r, g, b] = roof(v[0], v[1], v[2], tx + sx * q[0], tz + sz * q[2]);
          c.setElement(i, [Math.min(1, r), Math.min(1, g), Math.min(1, b), v[3]]);
          changed++;
        }
        total += c.getCount();
      }
    }
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(doc);
    await writeFile(path, payload);
    files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  }
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`roof-recoloured ${changed}/${total} vertices`);
