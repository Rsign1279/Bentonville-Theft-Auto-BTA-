// Pass 27 (supersedes p26-parcel-recolor): keeps the Pass 26 pad recolour, tames the pale lawn
// blotches (polygon base colours pulled toward one lawn mean, narrower value range), adds subtle
// mow-stripe banding and asphalt/driveway wear. Run ONCE on pristine Pass 25 parcels
// (git checkout abfb22c -- public/replica/v1/parcels). Rewrites COLOR_0 only (no geometry, no new draws).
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
    // Pull every lawn polygon toward the surveyed lawn mean so neighbouring parcels stop
    // forming pale or lime blotches, then rebuild the variation as a narrow value range.
    const mean = [34, 45, 16], ratio = (.3 * r + .59 * g + .11 * b) / 41.4;
    // Polygons paler than the surveyed lawn (the Pass 25 olive courts) are pulled almost all the way in.
    const pull = .5 + .42 * Math.max(0, Math.min(1, (ratio - 1.1) / .3));
    const br = r + (mean[0] - r) * pull, bg = g + (mean[1] - g) * pull, bb = b + (mean[2] - b) * pull;
    const t = noise(x, z, 2.3) * .22 + noise(x + 11, z + 5, 6.1) * .30 + noise(x - 29, z + 61, 17) * .48;
    // Mow stripes: alternating passes ~4.5 m wide whose direction changes per 60 m block.
    const ang = hash2(Math.floor(x / 60) + 7, Math.floor(z / 60) - 3) * Math.PI;
    const band = Math.cos((x * Math.cos(ang) + z * Math.sin(ang)) * (Math.PI / 4.5));
    const stripe = .12 * band * (.4 + .6 * noise(x + 5, z - 9, 38));
    const k = .84 + .32 * t + stripe;
    const dry = Math.max(0, Math.min(1, (noise(x + 91, z - 43, 9) - .60) * 4));
    const wornSoil = Math.max(0, Math.min(1, (noise(x - 203, z + 77, 11) - .62) * 4.5)) * Math.max(0, Math.min(1, (noise(x + 7, z + 9, 41) - .35) * 4));
    const jx = Math.round(x * 8), jz = Math.round(z * 8);
    const grain = hash2(jx, jz) - .5, hue = hash2(jz + 977, jx - 311) - .5;
    const kk = k * (1 + .20 * grain);
    let nr = br * kk * (.90 + .10 * dry + .08 * hue), ng = bg * kk * (1.07 - .08 * dry), nb = bb * kk * (.86 + .04 * dry - .08 * hue);
    nr += (44 - nr) * wornSoil * .55; ng += (40 - ng) * wornSoil * .55; nb += (30 - nb) * wornSoil * .55;
    return [nr, ng, nb];
  }
  if (Math.max(r, g, b) - Math.min(r, g, b) < 10 && r < 90) {
    // Asphalt, drives and kerb surfaces: oil-dark wheel lanes, sun-bleached patches, aggregate grain.
    const lane = Math.max(0, 1 - Math.abs(((x * .70 + z * .71) % 6.2) / 3.1 - 1));
    const patch = noise(x - 17, z + 83, 9), grain = hash2(Math.round(x * 6) + 3, Math.round(z * 6) + 11) - .5;
    const k = 1 + .30 * (patch - .5) - .16 * lane * noise(x, z, 23) + .26 * grain;
    return [r * k, g * k, b * k * 0.98];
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
