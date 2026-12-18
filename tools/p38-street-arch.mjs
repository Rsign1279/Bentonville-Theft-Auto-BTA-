// Pass 38 (derived from p37): glass sky tint toned down so window recesses stay dark/crisp; flat roof luminance fully flattened. Pass 37: colour-only street-level architecture depth on the baked architecture tiles (no geometry/index/draw change).
//  - window glass: per-pane vertical sky-reflection gradient (pane = welded vertex component) + deeper interior at the sill
//  - masonry/trim: stronger brick-course contrast; cornice/parapet ledges catch light, soffits/undersides sit in shadow
//  - flat roofs (Gravel/TPO + seamed membrane): luminance variance collapsed so the baked large-triangle gradients read as clean membrane
// Run ONCE on the pristine Pass 36 architecture dir. usage: node tools/p37-street-arch.mjs <architecture dir> [--dry]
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
const indexPath = resolve(root, 'index.json'), index = JSON.parse(await readFile(indexPath, 'utf8'));
const cnt = { roof: 0, glass: 0, panes: 0, brick: 0, trimUp: 0, trimDown: 0 };
const SURV = /^Surveyed roof coping/, GLASS = /^(Daylit glass|Distance glazing|Clear coated market)/, ROOF = /^(Gravel and weathered|Seamed metal roof)/, BRICK = /^Fired masonry/, TRIM = /^Milled stone, trim/;
const clamp = (v) => Math.max(0, Math.min(1, v));
function components(p, pos, sc) {
  const idx = p.getIndices(); const n = pos.getCount(); const parent = Array.from({ length: n }, (_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const weld = new Map(); const q = [0, 0, 0];
  for (let i = 0; i < n; i++) { pos.getElement(i, q); const k = `${Math.round(q[0] * sc * 12)},${Math.round(q[1] * sc * 12)},${Math.round(q[2] * sc * 12)}`; const f = weld.get(k); if (f === undefined) weld.set(k, i); else parent[find(i)] = find(f); }
  if (idx) for (let t = 0; t + 2 < idx.getCount(); t += 3) { const a = idx.getScalar(t), b = idx.getScalar(t + 1), c = idx.getScalar(t + 2); parent[find(b)] = find(a); parent[find(c)] = find(a); }
  return (i) => find(i);
}
for (const [tile, files] of Object.entries(index.tiles ?? index)) {
  for (const [lod, file] of Object.entries(files)) {
    const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`, doc = await io.read(resolve(root, name)); let touched = 0;
    for (const nd of doc.getRoot().listNodes()) {
      const m = nd.getMesh(); if (!m) continue;
      for (const p of m.listPrimitives()) {
        const mn = p.getMaterial()?.getName() ?? ''; const pos = p.getAttribute('POSITION'), c = p.getAttribute('COLOR_0'), nr = p.getAttribute('NORMAL'); if (!c || !nr) continue;
        const e = [0, 0, 0, 0], nn = [0, 0, 0], q = [0, 0, 0], N = pos.getCount();
        const set = (i, r, g, b) => { if (!dry) c.setElement(i, [clamp(r), clamp(g), clamp(b), e[3]]); touched++; };
        if (ROOF.test(mn) || SURV.test(mn)) {
          const surv = SURV.test(mn);
          for (let i = 0; i < N; i++) { nr.getElement(i, nn); if (nn[1] < .6) continue; if (!dry && !surv && nn[1] < .999) { nr.setElement(i, [0, 1, 0]); cnt.flatN = (cnt.flatN || 0) + 1; } c.getElement(i, e);
            const L = (.3 * e[0] + .59 * e[1] + .11 * e[2]) * 255; if (L < 4) continue; if (surv && (L < 44 || L > 112)) continue; const T = L > 52 ? 68 : L; const out = T + (L - T) * (surv ? .12 : .04); const k = out / L; set(i, e[0] * k, e[1] * k, e[2] * k); cnt.roof++; }
        } else if (GLASS.test(mn)) {
          const sc = nd.getScale()[1]; const comp = components(p, pos, sc); const lo = new Map(), hi = new Map();
          for (let i = 0; i < N; i++) { pos.getElement(i, q); const r = comp(i); if (!lo.has(r) || q[1] < lo.get(r)) lo.set(r, q[1]); if (!hi.has(r) || q[1] > hi.get(r)) hi.set(r, q[1]); }
          cnt.panes += lo.size;
          for (let i = 0; i < N; i++) { nr.getElement(i, nn); if (Math.abs(nn[1]) > .5) continue; pos.getElement(i, q); const r = comp(i); const span = (hi.get(r) - lo.get(r)) * sc; if (span < .3 || span > 4.5) continue;
            c.getElement(i, e); const t = clamp((q[1] - lo.get(r)) * sc / span); const sky = Math.pow(t, 1.6) * .20;
            // linear-space sky tint (cool, slightly brighter at the head), warm dark interior at the sill
            const dark = .72 - (1 - t) * .12;
            set(i, e[0] * dark * (1 - sky) + .05 * sky, e[1] * dark * (1 - sky) + .10 * sky, e[2] * dark * (1 - sky) + .18 * sky); cnt.glass++; }
        } else if (BRICK.test(mn)) {
          let sum = 0, k = 0; for (let i = 0; i < N; i += 7) { c.getElement(i, e); sum += (.3 * e[0] + .59 * e[1] + .11 * e[2]); k++; } const mean = sum / Math.max(1, k);
          for (let i = 0; i < N; i++) { nr.getElement(i, nn); if (Math.abs(nn[1]) > .5) continue; c.getElement(i, e); const L = .3 * e[0] + .59 * e[1] + .11 * e[2]; if (L < .01) continue; const out = Math.max(.012, mean + (L - mean) * 1.22); const f = out / L; set(i, e[0] * f, e[1] * f, e[2] * f); cnt.brick++; }
        } else if (TRIM.test(mn)) {
          for (let i = 0; i < N; i++) { nr.getElement(i, nn); c.getElement(i, e);
            if (nn[1] > .55) { set(i, e[0] * 1.14, e[1] * 1.13, e[2] * 1.10); cnt.trimUp++; }
            else if (nn[1] < -.45) { set(i, e[0] * .66, e[1] * .66, e[2] * .68); cnt.trimDown++; } }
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
console.log('street-arch', JSON.stringify(cnt), dry ? '(dry)' : '');
