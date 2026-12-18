// Pass 33: the midground townhouse/commercial strip right of the main arterial in aerial-neighborhood lost Main's warm red brick:
// the kitted "Fired masonry" walls there baked to dark brown (cell mean luma ~50). Lift each 25 m cell whose brick luma is below
// the target toward a warm Main-like red (per-channel gain, clamped). Colour data only: no geometry, no new draws.
// Run ONCE on the Pass 32 architecture state (git checkout 1c7f5b4 -- public/replica/v1/architecture first).
// usage: node tools/p33-brick-strip.mjs <architecture dir>
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const root = process.argv[2], cell = 25;
const box = { x0: -900, x1: -380, z0: -1380, z1: -1040 }; // strip right of the arterial, world metres
const target = [112, 50, 30], hue = [150, 62, 40], minLuma = 62;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
const luma = (r, g, b) => .3 * r + .59 * g + .11 * b;
let changed = 0, coped = 0;
// The two long apartment rows (about x -620..-330, z -1220..-1120) are built from grey-green "Surveyed roof coping" wall faces in the
// kit; Main read them as red brick. Their wall vertices are re-hued to brick at their own luma (roofs and trim >75 luma untouched).
const wall = { x0: -700, x1: -120, z0: -1260, z1: -1080 };
const rows = { x0: -620, x1: -330, z0: -1220, z1: -1120 };
for (const [tile, files] of Object.entries(index.tiles ?? index)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
    const doc = await io.read(resolve(root, name)), cells = new Map(), items = [];
    for (const nd of doc.getRoot().listNodes()) {
      const m = nd.getMesh(); if (!m) continue; const t = nd.getTranslation(), s = nd.getScale();
      for (const p of m.listPrimitives()) {
        const mname = p.getMaterial()?.getName() ?? '', coping = /^Surveyed roof coping/.test(mname), aperture = /^Aperture-pattern wall/.test(mname);
        if (!coping && !aperture && !/^Fired masonry/.test(mname)) continue;
        const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), nrm = p.getAttribute('NORMAL'); if (!c) continue; const q = [0, 0, 0], e = [0, 0, 0, 0], n3 = [0, 0, 0];
        if (aperture) {
          // Window-wall faces of the two rows: pale mauve-brown in the render. Stretch toward red brick (r up, g/b down).
          for (let i = 0; i < pos.getCount(); i++) {
            pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
            if (x < wall.x0 || x > wall.x1 || z < wall.z0 || z > wall.z1 || !nrm) continue; nrm.getElement(i, n3); if (n3[1] > .5) continue;
            c.getElement(i, e); const r = e[0] * 255, g = e[1] * 255, b = e[2] * 255; if (luma(r, g, b) > 110) continue;
            c.setElement(i, [Math.min(1, r * 1.55 / 255), g * .66 / 255, b * .52 / 255, e[3]]); coped++;
          }
          continue;
        }
        if (coping) {
          for (let i = 0; i < pos.getCount(); i++) {
            pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
            if (x < rows.x0 || x > rows.x1 || z < rows.z0 || z > rows.z1 || !nrm) continue; nrm.getElement(i, n3); if (n3[1] > .5) continue;
            c.getElement(i, e); const r = e[0] * 255, g = e[1] * 255, b = e[2] * 255, L = luma(r, g, b); if (L > 75 || b < r - 4) continue;
            const l = Math.max(L, 40), jitter = 1 + ((Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1) * .12;
            c.setElement(i, [Math.min(1, 2.2 * l * jitter / 255), Math.min(1, .98 * l * jitter / 255), Math.min(1, .62 * l * jitter / 255), e[3]]); coped++;
          }
          continue;
        }
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, q); const x = q[0] * s[0] + t[0], z = q[2] * s[2] + t[2];
          if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
          c.getElement(i, e); const key = Math.floor(x / cell) + ',' + Math.floor(z / cell), o = cells.get(key) ?? [0, 0, 0, 0];
          o[0] += e[0] * 255; o[1] += e[1] * 255; o[2] += e[2] * 255; o[3]++; cells.set(key, o); items.push({ c, i, key, e: [e[0] * 255, e[1] * 255, e[2] * 255, e[3]] });
        }
      }
    }
    const gain = new Map();
    for (const [k, o] of cells) {
      if (o[3] < 10) continue; const mean = [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; if (luma(...mean) >= minLuma && mean[0] / Math.max(mean[2], 1) >= 2.4) continue; if (luma(...mean) >= minLuma) { gain.set(k, [1, 1, 1]); continue; }
      gain.set(k, mean.map((v, i) => Math.max(1, Math.min(2.1, (target[i] + 2) / (v + 2)))));
    }
    let n = 0;
    for (const v of items) { const g = gain.get(v.key); if (!g || (v.e[0] + v.e[1] + v.e[2]) / 3 > 140) continue; let rgb = [0, 1, 2].map(j => v.e[j] * g[j]);
      // Lime-washed kit brick (r/b < 2.4) is pulled toward a red-brick hue at its own luma so the rows read red from flight height.
      if (rgb[0] / Math.max(rgb[2], 1) < 2.4) { const L = Math.max(luma(...rgb), 66), k = L / luma(...hue); rgb = rgb.map((x, j) => x * .3 + hue[j] * k * .7); }
      v.c.setElement(v.i, rgb.map(x => Math.min(1, x / 255)).concat(v.e[3])); n++; }
    if (!n && !coped) continue; changed += n; if (!n) { /* coping edits only */ }
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    const payload = await io.writeBinary(doc); await writeFile(resolve(root, name), payload);
    files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
  }
}
await writeFile(indexPath, JSON.stringify(index) + '\n');
console.log(`lifted ${changed} brick vertices, re-hued ${coped} coping wall vertices`);
