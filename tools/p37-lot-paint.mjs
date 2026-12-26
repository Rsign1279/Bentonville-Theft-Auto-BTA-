// Pass 37 (builds on Pass 34): even crisper baked commercial parking-lot striping. Bright, low-saturation, small "Site surfaces" components (stall lines, curbs paint)
// are pulled toward a clean traffic-paint white so they survive the aerial minification; dark asphalt gets a faint per-vertex wear mottle.
// Colour data only (no geometry/draws). Run ONCE. usage: node tools/p37-lot-paint.mjs <parcels dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const root = process.argv[2], dry = process.argv.includes('--dry');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const hash = (x, z) => { let h = Math.imul(Math.floor(x * .9), 0x45d9f3b) ^ Math.imul(Math.floor(z * .9), 0x119de1f3); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8')); let paint = 0, wear = 0;
for (const [tile, files] of Object.entries(index.tiles ?? index)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`, doc = await io.read(resolve(root, name)); let touched = 0;
    for (const nd of doc.getRoot().listNodes()) {
      const m = nd.getMesh(); if (!m) continue; const t = nd.getTranslation(), s = nd.getScale();
      for (const p of m.listPrimitives()) {
        if (!/^Site surfaces/.test(p.getMaterial()?.getName() ?? '')) continue;
        const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), nr = p.getAttribute('NORMAL'); if (!c) continue;
        const q = [0, 0, 0], e = [0, 0, 0, 0], nn = [0, 0, 0];
        for (let i = 0; i < pos.getCount(); i++) {
          if (nr) { nr.getElement(i, nn); if (nn[1] < .8) continue; }
          c.getElement(i, e); const r = e[0] * 255, g = e[1] * 255, b = e[2] * 255, a = (r + g + b) / 3, sat = Math.max(r, g, b) - Math.min(r, g, b);
          pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2]; let out = null;
          if (a > 165 && sat < 120) { const k = .66; out = [r + (240 - r) * k, g + (238 - g) * k, b + (226 - b) * k]; paint++; }
          else if (a >= 26 && a < 58 && sat < 22) { const k = (1 + (hash(x, z) - .5) * .16) * .88; out = [r * k, g * k, b * k * .99]; wear++; }
          if (!out) continue; touched++;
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
console.log(`lot-paint paint ${paint} wear ${wear}${dry ? ' (dry)' : ''}`);
