// Pass 26: bake darker, finely mottled gravel/scraped-yard pads and breakup in
// lawn vertex colours. Rewrites COLOR_0 only (no geometry, no new draws).
// usage: node tools/p26-parcel-recolor.mjs public/replica/v1/parcels
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const hash2 = (i, j) => { let v = (Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801)) >>> 0; v = Math.imul(v ^ (v >>> 16), 2246822507) >>> 0; return ((v ^ (v >>> 13)) & 0xffff) / 65535; };
const noise = (x, z, m) => { x /= m; z /= m; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, s = t => t * t * (3 - 2 * t);
  const a = hash2(i, j) * (1 - s(u)) + hash2(i + 1, j) * s(u), b = hash2(i, j + 1) * (1 - s(u)) + hash2(i + 1, j + 1) * s(u); return a * (1 - s(v)) + b * s(v); };

export function recolor(r, g, b, x, z) {
  const warmPale = r >= 44 && r - b >= 16 && r >= g + 4 && g > b;
  if (warmPale) {
    // Scraped yards and gravel pads: the survey photo shows patchy dry meadow and
    // dark worn aggregate, not beige slabs. Blend sparse olive-straw turf with
    // dark gravel in irregular patches, with fine grain and darker wheel lanes.
    const patch = noise(x + 53, z - 29, 15), fine = noise(x, z, 1.9) * .5 + noise(x + 40, z - 17, 5.3) * .5;
    const grainJ = hash2(Math.round(x * 8) + 5, Math.round(z * 8) - 3) - .5;
    const lane = Math.max(0, 1 - Math.abs(((x * .62 + z * .78) % 9) / 4.5 - 1)) * .5;
    const meadow = Math.max(0, Math.min(1, (patch - .30) * 3.2));
    const k = (.62 + .58 * fine + .22 * grainJ) * (1 - .20 * lane);
    const grass = [46 * k, 52 * k, 24 * k], gravel = [58 * k, 53 * k, 44 * k];
    return [gravel[0] + (grass[0] - gravel[0]) * meadow, gravel[1] + (grass[1] - gravel[1]) * meadow, gravel[2] + (grass[2] - gravel[2]) * meadow];
  }
  const lawn = g >= r && g >= b + 8;
  if (lawn) {
    // Mown lawn was a smooth pale olive wash. Darken it toward the surveyed
    // green, break it into mow/shade/dry patches and add worn grey-brown soil.
    const t = noise(x, z, 2.3) * .24 + noise(x + 11, z + 5, 6.1) * .32 + noise(x - 29, z + 61, 17) * .44;
    const k = .70 + .62 * t;
    const dry = Math.max(0, Math.min(1, (noise(x + 91, z - 43, 9) - .58) * 4.5));
    const wornSoil = Math.max(0, Math.min(1, (noise(x - 203, z + 77, 11) - .60) * 4.5)) * Math.max(0, Math.min(1, (noise(x + 7, z + 9, 41) - .35) * 4));
    // Per-vertex grain: lawn triangles are 2-6 m, so uncorrelated vertex jitter reads as
    // blade-scale mottling from the air instead of a smooth wash.
    const jx = Math.round(x * 8), jz = Math.round(z * 8);
    const grain = hash2(jx, jz) - .5, hue = hash2(jz + 977, jx - 311) - .5;
    const kk = k * (1 + .30 * grain);
    let nr = r * kk * (.90 + .16 * dry + .10 * hue), ng = g * kk * (1.02 - .10 * dry), nb = b * kk * (.80 + .05 * dry - .08 * hue);
    nr += (46 - nr) * wornSoil * .62; ng += (41 - ng) * wornSoil * .62; nb += (30 - nb) * wornSoil * .62;
    return [nr, ng, nb];
  }
  return [r, g, b];
}

if (process.argv[2]) {
  const root = process.argv[2], indexPath = resolve(root, 'index.json');
  const index = JSON.parse(await readFile(indexPath, 'utf8'));
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  let changed = 0, total = 0;
  for (const [tile, files] of Object.entries(index.tiles)) {
    for (const [lod, file] of Object.entries(files)) {
      const path = resolve(root, lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`);
      const doc = await io.read(path);
      for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
        const c = prim.getAttribute('COLOR_0'), p = prim.getAttribute('POSITION');
        const v = [0, 0, 0, 0], q = [0, 0, 0];
        for (let i = 0; i < c.getCount(); i++) {
          c.getElement(i, v); p.getElement(i, q);
          const [r, g, b] = recolor(v[0] * 255, v[1] * 255, v[2] * 255, q[0], q[2]);
          if (Math.abs(r - v[0] * 255) + Math.abs(g - v[1] * 255) + Math.abs(b - v[2] * 255) > 1) changed++;
          total++;
          c.setElement(i, [Math.min(1, r / 255), Math.min(1, g / 255), Math.min(1, b / 255), v[3]]);
        }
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
  console.log(`recoloured ${changed}/${total} vertices`);
}
