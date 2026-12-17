// Pass 30: anchor parcel ground colours to Main's surveyed colours (same positions) and rebuild only the
// micro-variation on top, so asphalt, pads and lots are no longer lighter or flatter than Main.
// Colour data only (COLOR_0): no geometry, no new draws. Idempotent: output depends on Main's sampled colour,
// position and (for painted lines / lawn) the current colour, and lawn is only pulled, never re-lightened.
// usage: node tools/p30-parcel-anchor.mjs <main parcels dir> <parcels dir> [--stats]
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
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function anchored(M, cur, x, z) {
  const [r, g, b] = M;
  const warmPale = r >= 44 && r - b >= 16 && r >= g + 4 && g > b;
  const neutral = Math.max(r, g, b) - Math.min(r, g, b) < 22 && !warmPale && g <= r + 8 && r < 96;
  const grain = hash2(Math.round(x * 6) + 3, Math.round(z * 6) + 11) - .5;
  if (neutral) {
    // Dark weathered asphalt: Main's tone with wheel-lane darkening, sun-bleached patches and aggregate grain.
    const lane = Math.max(0, 1 - Math.abs(((x * .70 + z * .71) % 6.2) / 3.1 - 1));
    const patch = noise(x - 17, z + 83, 9), worn = noise(x + 31, z - 71, 19), scuff = noise(x - 13, z + 5, 3.4);
    const k = 1 + .30 * (patch - .5) + .26 * (worn - .5) + .20 * (scuff - .5) - .20 * lane * noise(x, z, 23) + .22 * grain;
    const lift = 3 + 7 * Math.max(0, worn - .55);
    const dark = .86;
    return [(r + lift) * k * dark, (g + lift) * k * dark, (b + lift) * k * dark * 1.01];
  }
  if (warmPale) {
    // Dirt / gravel / dry-grass pads: darker than the flat survey tone, broken into patches with grass edges.
    const patch = noise(x + 53, z - 29, 15), fine = noise(x, z, 1.9) * .5 + noise(x + 40, z - 17, 5.3) * .5;
    const worn = noise(x - 61, z + 37, 23), scuff = noise(x + 7, z + 19, 3.1);
    const meadow = clamp((patch - .34) * 2.6);
    const k = (.74 + .50 * fine + .22 * grain + .30 * (worn - .5) + .20 * (scuff - .5));
    const gravel = [r * .86 * k, g * .86 * k, b * .90 * k], grass = [40 * k, 49 * k, 23 * k];
    return gravel.map((v, i) => v + (grass[i] - v) * meadow * .6);
  }
  // Lawn: Passes 26-29 pulled lawn polygons toward one mean, which flattened the variation Main's survey colours carry
  // (mown fields, lighter and darker yards). Take 60 % of Main's lawn colour back; the mean was already equal.
  if (g >= r && g >= b + 8) return cur.map((v, i) => v * .4 + M[i] * .6);
  return cur;
}

// Ground that Main does not have at all (pads added in later passes) has no surveyed colour to anchor to; its pale grey and
// tan finish is darkened to the worn asphalt / dirt-and-grass tone of the surroundings. Not idempotent: run once on the Pass 29 parcels.
export function unanchored(cur, x, z) {
  const [r, g, b] = cur, spread = Math.max(r, g, b) - Math.min(r, g, b);
  const warmPale = r >= 44 && r - b >= 14 && r >= g + 2 && g > b, coolPale = spread < 22 && r >= 38 && r < 110 && g <= r + 8;
  if (!warmPale && !coolPale) return cur;
  const patch = noise(x + 53, z - 29, 14), fine = noise(x, z, 1.9) * .5 + noise(x + 40, z - 17, 5.3) * .5, worn = noise(x - 61, z + 37, 21);
  const grain = hash2(Math.round(x * 6) + 3, Math.round(z * 6) + 11) - .5, scuff = noise(x + 7, z + 19, 3.1);
  const k = (.60 + .42 * fine + .20 * grain + .26 * (worn - .5) + .18 * (scuff - .5));
  const meadow = clamp((patch - .36) * 2.8) * (warmPale ? .7 : .35);
  const base = warmPale ? [r * .82, g * .80, b * .84] : [r * .66, g * .68, b * .70];
  const grass = [38 * k / .8, 48 * k / .8, 22 * k / .8];
  return base.map((v, i) => (v * k / .8) * (1 - meadow) + grass[i] * meadow);
}

function paintVertices(prim) {
  const c = prim.getAttribute('COLOR_0'), p = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray(), n = c.getCount();
  const e = [0, 0, 0, 0], q = [0, 0, 0], P = [], bright = new Uint8Array(n), par = Array.from({ length: n }, (_, i) => i);
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const seen = new Map();
  for (let v = 0; v < n; v++) {
    c.getElement(v, e); p.getElement(v, q); P.push([q[0], q[1], q[2]]);
    bright[v] = (e[0] + e[1] + e[2]) / 3 > .5 ? 1 : 0;
    const k = `${Math.round(q[0] * 100)},${Math.round(q[1] * 100)},${Math.round(q[2] * 100)}`;
    if (seen.has(k)) par[find(v)] = find(seen.get(k)); else seen.set(k, v);
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], d = idx[i + 2];
    if (bright[a] && bright[b] && bright[d]) { par[find(b)] = find(a); par[find(d)] = find(a); }
  }
  const box = new Map();
  for (let v = 0; v < n; v++) if (bright[v]) {
    const r = find(v), o = box.get(r) ?? { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    o.x0 = Math.min(o.x0, P[v][0]); o.x1 = Math.max(o.x1, P[v][0]); o.z0 = Math.min(o.z0, P[v][2]); o.z1 = Math.max(o.z1, P[v][2]);
    box.set(r, o);
  }
  const paint = new Uint8Array(n);
  for (let v = 0; v < n; v++) if (bright[v]) { const o = box.get(find(v)); if (o.x1 - o.x0 < 12 && o.z1 - o.z0 < 12) paint[v] = 1; }
  return paint;
}

// Top-down colour raster of Main's ground triangles (1 m cells, later triangles overwrite earlier ones).
function raster(doc) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  const prims = [];
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const p = prim.getAttribute('POSITION'), q = [0, 0, 0];
    for (let i = 0; i < p.getCount(); i++) { p.getElement(i, q); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
    prims.push(prim);
  }
  const W = Math.ceil(x1 - x0) + 2, H = Math.ceil(z1 - z0) + 2, img = new Float32Array(W * H * 3).fill(-1);
  const e = [0, 0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], d = [0, 0, 0];
  for (const prim of prims) {
    const p = prim.getAttribute('POSITION'), c = prim.getAttribute('COLOR_0'), idx = prim.getIndices().getArray();
    for (let t = 0; t < idx.length; t += 3) {
      p.getElement(idx[t], a); p.getElement(idx[t + 1], b); p.getElement(idx[t + 2], d);
      const ca = [0, 0, 0, 0], cb = [0, 0, 0, 0], cd = [0, 0, 0, 0];
      c.getElement(idx[t], ca); c.getElement(idx[t + 1], cb); c.getElement(idx[t + 2], cd);
      const minx = Math.floor(Math.min(a[0], b[0], d[0]) - x0), maxx = Math.ceil(Math.max(a[0], b[0], d[0]) - x0);
      const minz = Math.floor(Math.min(a[2], b[2], d[2]) - z0), maxz = Math.ceil(Math.max(a[2], b[2], d[2]) - z0);
      const den = (b[2] - d[2]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[2] - d[2]);
      if (Math.abs(den) < 1e-9) continue;
      for (let iz = minz; iz <= maxz; iz++) for (let ix = minx; ix <= maxx; ix++) {
        const px = ix + x0 + .5, pz = iz + z0 + .5;
        const l1 = ((b[2] - d[2]) * (px - d[0]) + (d[0] - b[0]) * (pz - d[2])) / den;
        const l2 = ((d[2] - a[2]) * (px - d[0]) + (a[0] - d[0]) * (pz - d[2])) / den;
        const l3 = 1 - l1 - l2;
        if (l1 < -.02 || l2 < -.02 || l3 < -.02) continue;
        const o = (iz * W + ix) * 3;
        img[o] = (ca[0] * l1 + cb[0] * l2 + cd[0] * l3) * 255; img[o + 1] = (ca[1] * l1 + cb[1] * l2 + cd[1] * l3) * 255; img[o + 2] = (ca[2] * l1 + cb[2] * l2 + cd[2] * l3) * 255;
      }
    }
  }
  return { img, W, H, x0, z0 };
}
function sample(R, x, z, out) {
  const ix = Math.floor(x - R.x0), iz = Math.floor(z - R.z0);
  for (let r = 0; r <= 3; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (r && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
    const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= R.W || jz >= R.H) continue;
    const o = (jz * R.W + jx) * 3; if (R.img[o] < 0) continue;
    out[0] = R.img[o]; out[1] = R.img[o + 1]; out[2] = R.img[o + 2]; return true;
  }
  return false;
}

if (process.argv[2] && process.argv[3]) {
  const [mainRoot, root] = process.argv.slice(2, 4), stats = process.argv.includes('--stats');
  const indexPath = resolve(root, 'index.json');
  const index = JSON.parse(await readFile(indexPath, 'utf8'));
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  let changed = 0, total = 0, miss = 0;
  const S = { neutral: [0, 0, 0, 0, 0, 0, 0], warm: [0, 0, 0, 0, 0, 0, 0], lawn: [0, 0, 0, 0, 0, 0, 0] };
  for (const [tile, files] of Object.entries(index.tiles)) {
    for (const [lod, file] of Object.entries(files)) {
      const name = lod === 'far' ? `${tile}.far.glb` : `${tile}.glb`;
      const path = resolve(root, name);
      let mainDoc; try { mainDoc = await io.read(resolve(mainRoot, name)); } catch { continue; }
      const R = raster(mainDoc);
      const doc = await io.read(path);
      for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
        const c = prim.getAttribute('COLOR_0'), p = prim.getAttribute('POSITION');
        const v = [0, 0, 0, 0], q = [0, 0, 0], M = [0, 0, 0];
        const paint = paintVertices(prim);
        for (let i = 0; i < c.getCount(); i++) {
          total++;
          if (paint[i]) continue;
          c.getElement(i, v); p.getElement(i, q);
          if (!sample(R, q[0], q[2], M)) { miss++; { const cur = [v[0] * 255, v[1] * 255, v[2] * 255]; const [r, g, b] = unanchored(cur, q[0], q[2]); if (!stats && (r !== cur[0] || g !== cur[1] || b !== cur[2])) { changed++; c.setElement(i, [clamp(r / 255), clamp(g / 255), clamp(b / 255), v[3]]); } } if (process.env.MISSLOG && tile === process.env.MISSLOG) { const kk = [v[0], v[1], v[2]].map(x => Math.round(x * 255 / 24) * 24).join(','); (globalThis.MH ??= {})[kk] = (globalThis.MH[kk] ?? 0) + 1; } continue; }
          const cur = [v[0] * 255, v[1] * 255, v[2] * 255];
          const [r, g, b] = anchored(M, cur, q[0], q[2]);
          if (stats) { const cls = (M[1] >= M[0] && M[1] >= M[2] + 8) ? 'lawn' : (Math.max(...M) - Math.min(...M) < 22 && M[0] < 96 && !(M[0] >= 44 && M[0] - M[2] >= 16 && M[0] >= M[1] + 4 && M[1] > M[2]) && M[1] <= M[0] + 8) ? 'neutral' : (M[0] >= 44 && M[0] - M[2] >= 16 && M[0] >= M[1] + 4 && M[1] > M[2]) ? 'warm' : null;
            if (cls) { const s = S[cls]; s[0]++; s[1] += M[0] + M[1] + M[2]; s[2] += cur[0] + cur[1] + cur[2]; s[3] += r + g + b; } continue; }
          if (Math.abs(r - cur[0]) + Math.abs(g - cur[1]) + Math.abs(b - cur[2]) > 1) changed++;
          c.setElement(i, [clamp(r / 255), clamp(g / 255), clamp(b / 255), v[3]]);
        }
      }
      if (stats) continue;
      await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
      doc.createExtension(EXTMeshoptCompression).setRequired(true)
        .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
      const payload = await io.writeBinary(doc);
      await writeFile(path, payload);
      files[lod] = { ...file, bytes: payload.byteLength, sha256: createHash('sha256').update(payload).digest('hex') };
    }
  }
  if (globalThis.MH) console.log('missed colours', JSON.stringify(Object.entries(globalThis.MH).sort((a, b) => b[1] - a[1]).slice(0, 10)));
  if (stats) for (const [k, s] of Object.entries(S)) console.log(k, 'n', s[0], 'mainMean', (s[1] / s[0] / 3).toFixed(1), 'curMean', (s[2] / s[0] / 3).toFixed(1), 'newMean', (s[3] / s[0] / 3).toFixed(1));
  else await writeFile(indexPath, JSON.stringify(index) + '\n');
  console.log(`anchored ${changed}/${total} vertices, ${miss} unmatched`);
}
