// Pass 29: bake extra real geometry into the tile GLB that Auto Low actually draws (tiles/<id>.glb; the
// architecture and parcel GLBs are only fetched by richer presets). Every addition is appended to an
// existing primitive (same material, same node), so Auto Low draw calls do not change:
//  * rooftop mechanicals (air handlers, condensers, hatches, skylights, vent stacks, duct runs) on flat roofs,
//    appended to the roof_* primitives of the landmarks group;
//  * window trim (sill, lintel, jambs, mullion cross) around every "Window glass" quad, appended to the
//    tile's "Painted joinery" primitive with a per-window colour;
//  * facade relief on the textured "Facade and footing" walls (plinth, belt courses, cornice cap, pilasters) with UVs that
//    continue the wall's brick bay mapping.
// usage: node tools/p29-lowtile-detail.mjs <tiles dir> <tileId> [roofDensity=1] [zMax=1e9] [trim=1] [facade=1]
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [dir, tile, densityArg = '1', zMaxArg = '1e9', trimArg = '1', facadeArg = '1', xMinArg = '-1e9', xMaxArg = '1e9'] = process.argv.slice(2);
// Pass 31 trims (all default on = the Pass 29/30 tile): P31_NO_DENTILS, P31_NO_SILLBAND, P31_NO_MULLION, P31_NO_JAMBS, P31_NO_MIDPIL
const zMin = Number(process.env.P31_ZMIN ?? -1e9); // skip detail on distant (low-visibility) geometry north of this z
const off = k => process.env['P31_NO_' + k] === '1';
const westX = Number(process.env.P29_WEST_X ?? -1e9), facade = Number(facadeArg), xMin = Number(xMinArg), xMax = Number(xMaxArg);
const density = Number(densityArg), zMax = Number(zMaxArg), trim = Number(trimArg);
const hash = (a, b) => { let v = (Math.imul(a | 0, 1597334677) ^ Math.imul(b | 0, 3812015801)) >>> 0; v = Math.imul(v ^ (v >>> 16), 2246822507) >>> 0; return ((v ^ (v >>> 13)) >>> 0) / 4294967296; };
const kinds = [
  { w: 2.4, d: 1.4, h: 1.3, weight: 5 },   // packaged air handler
  { w: 1.6, d: 1.6, h: 1.1, weight: 3 },   // condenser
  { w: 1.0, d: 1.0, h: .4, weight: 3 },    // roof hatch
  { w: 2.2, d: 1.4, h: .5, weight: 2 },    // skylight
  { w: .55, d: .55, h: 1.1, weight: 3 },   // vent stack
  { w: 3.6, d: .9, h: .55, weight: 1 },    // duct run
];
const total = kinds.reduce((a, k) => a + k.weight, 0);
const pick = r => { let t = r * total; for (const k of kinds) if ((t -= k.weight) < 0) return k; return kinds[0]; };

// Faces are {p:[4 xyz], uv?:[4 uv], col?:[r,g,b]}; every face becomes its own 4 vertices and 2 triangles.
const quadF = (out, a, b, c, d, extra = {}) => out.push({ p: [a, b, c, d], ...extra });
// An open box (no bottom): four sides + top.
function box(out, cx, cy, cz, yaw, w, d, h) {
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = d / 2;
  const P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
  for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; quadF(out, [a[0], cy, a[1]], [b[0], cy, b[1]], [b[0], cy + h, b[1]], [a[0], cy + h, a[1]]); }
  quadF(out, [P[0][0], cy + h, P[0][1]], [P[1][0], cy + h, P[1][1]], [P[2][0], cy + h, P[2][1]], [P[3][0], cy + h, P[3][1]]);
}
// A box in a wall frame: origin o on the wall base, u along the wall, n outward; parts: 1 front, 2 top, 4 underside, 8 right end, 16 left end.
function wallBox(out, o, u, n, u0, u1, v0, v1, d, extra = () => ({}), parts = 31) {
  const pt = (a, b, c) => [o[0] + u[0] * a + n[0] * c, o[1] + b, o[2] + u[2] * a + n[2] * c];
  const A = pt(u0, v0, 0), B = pt(u1, v0, 0), C = pt(u1, v1, 0), D = pt(u0, v1, 0);
  const A2 = pt(u0, v0, d), B2 = pt(u1, v0, d), C2 = pt(u1, v1, d), D2 = pt(u0, v1, d);
  if (parts & 1) quadF(out, A2, B2, C2, D2, extra(A2, B2, C2, D2));
  if (parts & 2) quadF(out, D2, C2, C, D, extra(D2, C2, C, D));
  if (parts & 4) quadF(out, A, B, B2, A2, extra(A, B, B2, A2));
  if (parts & 8) quadF(out, B, B2, C2, C, extra(B, B2, C2, C));
  if (parts & 16) quadF(out, A2, A, D, D2, extra(A2, A, D, D2));
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const name = `${tile}.glb`, path = resolve(dir, name);
const doc = await io.read(path);
const nodes = doc.getRoot().listNodes().filter(n => n.getMesh());
const appended = new Map(); // primitive -> {tris:number[], cols:number[]|null}
const add = (prim, faces) => { const e = appended.get(prim) ?? { faces: [] }; for (const f of faces) e.faces.push(f); appended.set(prim, e); };
let roofUnits = 0, windows = 0;

// ---- rooftop mechanicals (roofs are fine grids of tiny flat triangles, so work per connected flat component)
let roofSeed = 0;
for (const nd of nodes) {
  if (nd.getExtras().group !== 'landmarks') continue;
  for (const prim of nd.getMesh().listPrimitives()) {
    if (!/^roof_/.test(prim.getMaterial()?.getName() ?? '')) continue;
    const pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray();
    const n = pos.getCount(), P = [], key = new Map(), merged = new Int32Array(n);
    const q = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      pos.getElement(v, q); const k = `${Math.round(q[0] * 50)},${Math.round(q[1] * 50)},${Math.round(q[2] * 50)}`;
      let id = key.get(k); if (id === undefined) { id = P.length; key.set(k, id); P.push([q[0], q[1], q[2]]); }
      merged[v] = id;
    }
    const par = Array.from({ length: P.length }, (_, i) => i);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const flat = [], edges = new Map();
    for (let i = 0; i < idx.length; i += 3) {
      const t = [merged[idx[i]], merged[idx[i + 1]], merged[idx[i + 2]]];
      const ys = t.map(v => P[v][1]);
      if (Math.max(...ys) - Math.min(...ys) > .2) continue;
      flat.push(t);
      par[find(t[1])] = find(t[0]); par[find(t[2])] = find(t[0]);
      for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], k = a < b ? a * 4294967296 + b : b * 4294967296 + a; edges.set(k, (edges.get(k) ?? 0) + 1); }
    }
    // distance (in edges) from the roof boundary
    const dist = new Int32Array(P.length).fill(99), adj = Array.from({ length: P.length }, () => []);
    for (const t of flat) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; adj[a].push(b); adj[b].push(a);
      const k = a < b ? a * 4294967296 + b : b * 4294967296 + a; if (edges.get(k) === 1) { dist[a] = 0; dist[b] = 0; } }
    for (let d = 0, frontier = P.map((_, i) => i).filter(i => dist[i] === 0); frontier.length && d < 4; d++) {
      const next = []; for (const v of frontier) for (const w of adj[v]) if (dist[w] > d + 1) { dist[w] = d + 1; next.push(w); } frontier = next;
    }
    const comps = new Map();
    for (const t of flat) {
      const r = find(t[0]), c = comps.get(r) ?? { area: 0, tris: [] }, a = P[t[0]], b = P[t[1]], cc = P[t[2]];
      c.area += Math.abs((b[0] - a[0]) * (cc[2] - a[2]) - (b[2] - a[2]) * (cc[0] - a[0])) / 2; c.tris.push(t); comps.set(r, c);
    }
    const out = [];
    for (const [r, c] of comps) {
      if (c.area < 45) continue;
      const interior = c.tris.filter(t => Math.min(dist[t[0]], dist[t[1]], dist[t[2]]) >= 2 && P[t[0]][2] <= zMax && P[t[0]][2] >= zMin);
      if (!interior.length) continue;
      const count = Math.min(Math.round(46 * density), Math.max(1, Math.round(density * c.area / 55)));
      for (let u = 0; u < count; u++) {
        roofSeed++;
        const t = interior[Math.floor(hash(roofSeed, 1) * interior.length) % interior.length];
        const a = P[t[0]], b = P[t[1]], cc = P[t[2]], cx = (a[0] + b[0] + cc[0]) / 3, cz = (a[2] + b[2] + cc[2]) / 3;
        const ed = [[b[0] - a[0], b[2] - a[2]], [cc[0] - b[0], cc[2] - b[2]], [a[0] - cc[0], a[2] - cc[2]]].sort((x, y) => Math.hypot(...x) - Math.hypot(...y))[0];
        const k = pick(hash(roofSeed, 2));
        box(out, cx, (a[1] + b[1] + cc[1]) / 3, cz, Math.atan2(ed[1], ed[0]) + (hash(roofSeed, 3) > .5 ? 0 : Math.PI / 2), k.w, k.d, k.h);
        roofUnits++;
      }
    }
    if (out.length) add(prim, out);
  }
}

// ---- window trim from the surveyed "Window glass" quads
if (trim) {
  {
    const allPrims = nodes.flatMap(nd => nd.getMesh().listPrimitives());
    const glass = allPrims.find(p => p.getMaterial()?.getName() === 'Window glass');
    const joinery = allPrims.find(p => p.getMaterial()?.getName() === 'Painted joinery' && p.getAttribute('COLOR_0'));
    if (!glass || !joinery) throw Error('window prims not found');
    const pos = glass.getAttribute('POSITION'), idx = glass.getIndices().getArray();
    const jc = joinery.getAttribute('COLOR_0'), jcol = [0, 0, 0, 0]; jc.getElement(0, jcol);
    const faces = [];
    const p0 = [0, 0, 0], p1 = [0, 0, 0], p2 = [0, 0, 0];
    const done = new Set();
    for (let i = 0; i < idx.length; i += 3) {
      // quads are two triangles sharing a diagonal; use the first triangle of each pair and its pair's extents
      const key = Math.floor(i / 6); if (done.has(key)) continue; done.add(key);
      const q = [idx[i], idx[i + 1], idx[i + 2], idx[i + 3] ?? idx[i], idx[i + 4] ?? idx[i + 1], idx[i + 5] ?? idx[i + 2]];
      const vs = [...new Set(q)].map(v => { const p = [0, 0, 0]; pos.getElement(v, p); return p; });
      if (vs.length < 4) continue;
      let y0 = 1e9, y1 = -1e9; for (const v of vs) { y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
      const h = y1 - y0; if (h < .5 || h > 5) continue;
      const lows = vs.filter(v => v[1] < y0 + .05).slice(0, 2); if (lows.length < 2) continue;
      const dx = lows[1][0] - lows[0][0], dz = lows[1][2] - lows[0][2], w = Math.hypot(dx, dz); if (w < .5 || w > 8) continue;
      const u = [dx / w, 0, dz / w];
      // outward normal from the first triangle's winding
      pos.getElement(idx[i], p0); pos.getElement(idx[i + 1], p1); pos.getElement(idx[i + 2], p2);
      let n = [(p1[1] - p0[1]) * (p2[2] - p0[2]) - (p1[2] - p0[2]) * (p2[1] - p0[1]), 0, (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0])];
      const nl = Math.hypot(n[0], n[2]); if (nl < 1e-6) continue; n = [n[0] / nl, 0, n[2] / nl];
      if (lows[0][2] > zMax || lows[0][2] < zMin) continue;
      // origin at the left end of the base edge (u points along the wall)
      const o = lows[0];
      const rnd = hash(Math.round(o[0] * 10), Math.round(o[2] * 10));
      const tone = [.82 + .16 * rnd, .80 + .16 * rnd, .74 + .14 * rnd];
      const col = tone.map(x => Math.round(x * 255)), ex = () => ({ col });
      wallBox(faces, o, u, n, -.12, w + .12, -.14, -.02, .16, ex);               // sill
      wallBox(faces, o, u, n, -.1, w + .1, h + .02, h + .14, .12, ex);           // lintel
      if (!off('JAMBS')) {
        wallBox(faces, o, u, n, -.09, .03, -.02, h + .02, .07, ex);                // jambs
        wallBox(faces, o, u, n, w - .03, w + .09, -.02, h + .02, .07, ex);
      }
      if (!off('MULLION')) {
        wallBox(faces, o, u, n, w / 2 - .03, w / 2 + .03, 0, h, .05, ex, 3);          // mullion cross
        wallBox(faces, o, u, n, 0, w, h / 2 - .03, h / 2 + .03, .05, ex, 3);
      }
      windows++;
    }
    if (faces.length) add(joinery, faces);
  }
}

// ---- facade relief on the textured wall prims; UVs follow the wall's bay mapping (u per bay, v per floor)
let facadeBays = 0;
if (facade) {
  for (const nd of nodes) for (const prim of nd.getMesh().listPrimitives()) {
    if (prim.getMaterial()?.getName() !== 'Facade and footing' || !prim.getAttribute('TEXCOORD_0')) continue;
    const pos = prim.getAttribute('POSITION'), uvA = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices().getArray();
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], D = [0, 0, 0], uA = [0, 0], uB = [0, 0], uD = [0, 0], faces = [];
    for (let i = 0; i + 5 < idx.length; i += 6) {
      pos.getElement(idx[i], A); pos.getElement(idx[i + 1], B); pos.getElement(idx[i + 2], C); pos.getElement(idx[i + 5], D);
      if (Math.abs(A[1] - B[1]) > .05 || Math.abs(C[1] - D[1]) > .2 || Math.abs(A[0] - D[0]) > .05 || Math.abs(A[2] - D[2]) > .05) continue;
      const L = Math.hypot(B[0] - A[0], B[2] - A[2]), H = C[1] - A[1];
      if (L < 3 || L > 12 || H < 3.2 || H > 40) continue;
      if (A[2] > zMax || A[2] < zMin || A[0] < xMin || A[0] > xMax) continue;
      uvA.getElement(idx[i], uA); uvA.getElement(idx[i + 1], uB); uvA.getElement(idx[i + 2], uD);
      const u = [(B[0] - A[0]) / L, 0, (B[2] - A[2]) / L];
      const n = [(B[1] - A[1]) * 0 + (C[1] - A[1]) * (B[2] - A[2]) * 0 + 0, 0, 0];
      // outward normal from the winding of (A, B, C): (B-A) x (C-A), horizontal part
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], fx = C[0] - A[0], fy = C[1] - A[1], fz = C[2] - A[2];
      const nx = ey * fz - ez * fy, nz = ex * fy - ey * fx, nl = Math.hypot(nx, nz); if (nl < 1e-6) continue;
      n[0] = nx / nl; n[2] = nz / nl;
      const du = (uB[0] - uA[0]) / L, dv = (uD[1] - uA[1]) / H;      // uv per metre along the wall / up the wall
      const uvOf = (p, base) => [uA[0] + du * ((p[0] - A[0]) * u[0] + (p[2] - A[2]) * u[2]), uA[1] + dv * (p[1] - A[1])];
      const ex2 = (a, b, c, d) => ({ uv: [a, b, c, d].map(p => uvOf(p)) });
      const o = A, floors = Math.max(1, Math.round(H / 3.3));
      const seed = Math.round(A[0] * 7 + A[2] * 13);
      const tall = (v0, v1, w0, w1, depth, parts) => wallBox(faces, o, u, n, w0, w1, v0, v1, depth, ex2, parts);
      tall(0, .7, 0, L, .14, 3);                                   // plinth
      for (let f = 1; f < floors; f++) tall(f * H / floors - .17, f * H / floors + .17, 0, L, .1, 7);   // belt courses
      tall(H - .55, H - .1, 0, L, .32, 7);                          // cornice
      tall(H - .1, H + .12, -.04, L + .04, .38, 3);                 // parapet cap
      if (hash(seed, 5) > .15) tall(.7, H - .55, 0, .5, .2, 3 + 8 + 16);   // pilaster on the bay line
      if (A[0] < westX) {
        // West-side canyon walls face the Auto Low spawn view (it looks north along the street) but not the walk or the
        // drive, so they carry the extra relief: mid-bay pilasters and window-sill bands.
        if (!off('MIDPIL')) {
          tall(.7, H - .55, L / 3 - .22, L / 3 + .22, .16, 3 + 8 + 16);
          tall(.7, H - .55, 2 * L / 3 - .22, 2 * L / 3 + .22, .16, 3 + 8 + 16);
        }
        if (!off('SILLBAND')) for (let f = 0; f < floors; f++) tall(f * H / floors + 1.0, f * H / floors + 1.4, 0, L, .08, 3);
        if (!off('DENTILS')) for (let k = 0; k * .6 + .3 < L; k++) tall(H - .9, H - .55, k * .6 + .12, k * .6 + .42, .2, 1 + 4);   // cornice dentils
      }
      facadeBays++;
    }
    if (faces.length) add(prim, faces);
  }
}

// ---- write appended faces (own vertices, 4 per face) into their primitives
let triTotal = 0;
for (const [prim, { faces }] of appended) {
  const pos = prim.getAttribute('POSITION'), idx = prim.getIndices(), col = prim.getAttribute('COLOR_0'), uv = prim.getAttribute('TEXCOORD_0');
  const base = pos.getCount(), nAdd = faces.length * 4;
  const grow = (a, fill) => {
    const comps = a.getElementSize(), A = new (a.getArray().constructor)((base + nAdd) * comps); A.set(a.getArray());
    faces.forEach((f, fi) => { for (let k = 0; k < 4; k++) fill(A, (base + fi * 4 + k) * comps, f, k, comps); }); a.setArray(A);
  };
  grow(pos, (A, o, f, k) => { A[o] = f.p[k][0]; A[o + 1] = f.p[k][1]; A[o + 2] = f.p[k][2]; });
  if (col) { const norm = col.getComponentType() === 5121 ? 1 : 1 / 255, one = col.getComponentType() === 5121 ? 255 : 1;
    grow(col, (A, o, f, k, comps) => { const c = f.col ?? [255, 255, 255]; A[o] = c[0] * norm; A[o + 1] = c[1] * norm; A[o + 2] = c[2] * norm; if (comps === 4) A[o + 3] = one; }); }
  if (uv) grow(uv, (A, o, f, k) => { const t = f.uv?.[k] ?? [0, 0]; A[o] = t[0]; A[o + 1] = t[1]; });
  for (const sem of prim.listSemantics()) {
    if (['POSITION', 'COLOR_0', 'TEXCOORD_0'].includes(sem)) continue;
    const a = prim.getAttribute(sem); grow(a, (A, o, f, k) => { if (sem === 'NORMAL') A[o + 1] = 1; });
  }
  const I = new Uint32Array(idx.getCount() + faces.length * 6); I.set(idx.getArray());
  faces.forEach((f, fi) => { const b = base + fi * 4, o = idx.getCount() + fi * 6; I.set([b, b + 1, b + 2, b, b + 2, b + 3], o); });
  idx.setArray(I); triTotal += faces.length * 2;
}
console.log(`${name}: roof units ${roofUnits}, windows trimmed ${windows}, facade bays ${facadeBays}, triangles added ${triTotal}`);
if (!triTotal) process.exit(0);
// tiles/*.glb are stored uncompressed (the tile loader has no meshopt path), so write plain GLB
const payload = await io.writeBinary(doc);
await writeFile(path, payload);
const sha = createHash('sha256').update(payload).digest('hex');
console.log('bytes', payload.byteLength, 'sha256', sha);
const manifestPath = resolve(dir, '..', 'manifest.json'), text = await readFile(manifestPath, 'utf8');
// Patch only this tile's entry in the manifest text so every other byte of the file stays as it was.
const start = text.indexOf(`{"id":"${tile}",`);
if (start >= 0) {
  let depth = 0, end = start;
  for (let i = start; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) { end = i + 1; break; } }
  const entry = JSON.parse(text.slice(start, end));
  entry.bytes.near = payload.byteLength; entry.sha256.near = sha; entry.nearTriangles += triTotal;
  await writeFile(manifestPath, text.slice(0, start) + JSON.stringify(entry) + text.slice(end));
  console.log('manifest updated for', tile);
}
