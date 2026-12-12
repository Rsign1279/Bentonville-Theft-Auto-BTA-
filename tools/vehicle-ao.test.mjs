// Baked ambient occlusion on the shipped car bodies (public/vehicles/*.glb, COLOR_0.B):
// - the cabin (greenhouse) and its glass face out of the car, so the AO rays went outward;
// - roofs read open sky (mean AO >= .85), while arch liners and the underbody stay dark;
// - LOD1 (Medium, and parked cars on every tier) is smooth: mean AO step along same-surface edges is bounded.
// Set AO_REPORT=1 to print the measured numbers.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';

const dir = new URL('../public/vehicles/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
const sid = new Map(manifest.styles.map(s => [s.name, s.id]));
const S = name => sid.get(name);
const report = process.env.AO_REPORT === '1';

// Mesh in vehicle space: positions (node transform applied), unit normals, style id and AO byte per vertex, indices.
async function load(file) {
  const doc = await io.read(new URL(file, dir).pathname);
  const out = {};
  for (const node of doc.getRoot().listNodes()) {
    const prim = node.getMesh().listPrimitives()[0];
    const m = node.getWorldMatrix();
    const pa = prim.getAttribute('POSITION'), na = prim.getAttribute('NORMAL'), ca = prim.getAttribute('COLOR_0');
    const n = pa.getCount(), p = new Float64Array(n * 3), nr = new Float64Array(n * 3), style = new Uint8Array(n), ao = new Uint8Array(n);
    const v = [], w = [], c = [];
    for (let i = 0; i < n; i++) {
      pa.getElement(i, v); na.getElement(i, w); ca.getElement(i, c);
      for (let k = 0; k < 3; k++) p[i * 3 + k] = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k];
      const l = Math.hypot(w[0], w[1], w[2]) || 1;
      for (let k = 0; k < 3; k++) nr[i * 3 + k] = w[k] / l;
      style[i] = Math.round(c[0] * 255); ao[i] = Math.round(c[2] * 255);
    }
    out[node.getName()] = {p, nr, style, ao, n, idx: prim.getIndices().getArray()};
  }
  return out;
}

const kinds = Object.keys(manifest.kinds);
const cars = {};
for (const kind of kinds) cars[kind] = await load(manifest.kinds[kind].file);

const cabinStyles = new Set([S('paint'), S('paint2'), S('gloss_black')]);
// Highest point of the roof skin near the centre line (a light bar or rails do not count).
function roofTop(body) {
  let top = -Infinity;
  for (let i = 0; i < body.n; i++)
    if (cabinStyles.has(body.style[i]) && Math.abs(body.p[i * 3]) < .3) top = Math.max(top, body.p[i * 3 + 1]);
  return top;
}

function roofAO(body) {
  const top = roofTop(body);
  let sum = 0, n = 0;
  for (let i = 0; i < body.n; i++) {
    if (!cabinStyles.has(body.style[i]) || Math.abs(body.p[i * 3]) >= .3 || body.p[i * 3 + 1] < top - .05) continue;
    sum += body.ao[i]; n++;
  }
  return {mean: sum / n / 255, n};
}

// Triangle list helpers.
function tris(mesh, keep) {
  const out = [];
  const {p, idx, style} = mesh;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (!keep(style[a], a, b, c)) continue;
    out.push([p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2], p[c * 3], p[c * 3 + 1], p[c * 3 + 2]]);
  }
  return out;
}

// Ray against a triangle soup (Moller-Trumbore); true when something is hit within maxT.
function hits(soup, ox, oy, oz, dx, dy, dz, maxT) {
  for (const q of soup) {
    const e1x = q[3] - q[0], e1y = q[4] - q[1], e1z = q[5] - q[2];
    const e2x = q[6] - q[0], e2y = q[7] - q[1], e2z = q[8] - q[2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const sx = ox - q[0], sy = oy - q[1], sz = oz - q[2];
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-4 && t < maxT) return true;
  }
  return false;
}

// Area share of the cabin's upper skin and its glass whose geometric normal (from the winding) points out of the
// car: a ray from the face along that normal escapes instead of hitting the cabin, its glass or the interior.
function outwardShare(body, glass) {
  const top = roofTop(body), low = top - .38;
  const above = (a, b, c, m) => (m.p[a * 3 + 1] + m.p[b * 3 + 1] + m.p[c * 3 + 1]) / 3 > low;
  const cabin = tris(body, (s, a, b, c) => cabinStyles.has(s) && above(a, b, c, body));
  const panes = tris(glass, s => s === S('glass'));
  const inside = new Set([S('interior'), S('interior_light'), S('underbody')]);
  const occluders = [...cabin, ...tris(glass, () => true), ...tris(body, s => inside.has(s))];
  let out = 0, all = 0;
  for (const q of [...cabin, ...panes]) {
    const e1 = [q[3] - q[0], q[4] - q[1], q[5] - q[2]], e2 = [q[6] - q[0], q[7] - q[1], q[8] - q[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const area = Math.hypot(...n);
    if (area < 1e-10) continue;
    const d = n.map(x => x / area);
    const cx = (q[0] + q[3] + q[6]) / 3 + d[0] * 1e-3, cy = (q[1] + q[4] + q[7]) / 3 + d[1] * 1e-3, cz = (q[2] + q[5] + q[8]) / 3 + d[2] * 1e-3;
    all += area;
    if (!hits(occluders, cx, cy, cz, d[0], d[1], d[2], 4)) out += area;
  }
  return out / all;
}

// LOD1 roughness: median, over the painted hull sides (y .25-.75, where the winding never changed), of
// |AO - mean AO of the edge neighbours of the same style whose normals are within 25 degrees|, in bytes.
// A linear gradient cancels out, ray noise does not; a median keeps the few real steps (a panel running
// into an arch) from dominating.
function roughness(body) {
  const {idx, nr, ao, style, p, n} = body, cos = Math.cos(25 * Math.PI / 180);
  const dot = (a, b) => nr[a * 3] * nr[b * 3] + nr[a * 3 + 1] * nr[b * 3 + 1] + nr[a * 3 + 2] * nr[b * 3 + 2];
  const sum = new Float64Array(n), cnt = new Float64Array(n);
  for (let t = 0; t < idx.length; t += 3) for (const [a, b] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) {
    if (style[a] !== style[b] || dot(a, b) < cos) continue;
    sum[a] += ao[b]; cnt[a]++; sum[b] += ao[a]; cnt[b]++;
  }
  const r = [], seen = new Set();
  for (let i = 0; i < n; i++) {
    const y = p[i * 3 + 1];
    if (!cnt[i] || style[i] !== S('paint') || y < .25 || y > .75) continue;
    const k = `${Math.round(p[i * 3] * 1e4)},${Math.round(y * 1e4)},${Math.round(p[i * 3 + 2] * 1e4)}`;
    if (seen.has(k)) continue;
    seen.add(k); r.push(Math.abs(ao[i] - sum[i] / cnt[i]));
  }
  r.sort((a, b) => a - b);
  return r[r.length >> 1];
}

function meanAO(mesh, styleId) {
  let s = 0, n = 0;
  for (let i = 0; i < mesh.n; i++) if (mesh.style[i] === styleId) { s += mesh.ao[i]; n++; }
  return s / n / 255;
}

const numbers = {};
for (const kind of kinds) {
  const m = cars[kind], r = numbers[kind] = {};
  for (const lod of [0, 1]) {
    const body = m[`body_lod${lod}`], glass = m[`glass_lod${lod}`];
    r[`roof${lod}`] = +roofAO(body).mean.toFixed(3);
    r[`out${lod}`] = +outwardShare(body, glass).toFixed(3);
    r[`rough${lod}`] = +roughness(body).toFixed(2);
    r[`under${lod}`] = +meanAO(body, S('underbody')).toFixed(3);
  }
}
if (report) console.table(numbers);

test('the cabin and its glass face out of the car', () => {
  for (const kind of kinds) for (const lod of [0, 1])
    assert.ok(numbers[kind][`out${lod}`] >= .95, `${kind} LOD${lod} greenhouse+glass outward share ${numbers[kind][`out${lod}`]}`);
});

test('roofs are open to the sky in the baked AO', () => {
  for (const kind of kinds) for (const lod of [0, 1])
    assert.ok(numbers[kind][`roof${lod}`] >= .85, `${kind} LOD${lod} roof AO mean ${numbers[kind][`roof${lod}`]}`);
});

test('arch liners and the underbody stay dark after smoothing', () => {
  for (const kind of kinds) for (const lod of [0, 1])
    assert.ok(numbers[kind][`under${lod}`] <= .45, `${kind} LOD${lod} underbody AO mean ${numbers[kind][`under${lod}`]}`);
});

// Round five (16 rays, one sample set shared by every vertex): 6.3-9.5 bytes. Round six (96 stratified rays,
// rotated per vertex, smoothed): 2.0-8.3; the rest is real AO structure at LOD1's 15-30 cm vertex spacing.
// Offline, against a 1024-ray reference, Sprint LOD1 RMS error fell from .054 to .014 (tools/cars/README.md).
const ROUGH1_MAX = 9;
test('LOD1 AO is smooth along same-surface edges', () => {
  for (const kind of kinds)
    assert.ok(numbers[kind].rough1 <= ROUGH1_MAX, `${kind} LOD1 AO roughness ${numbers[kind].rough1} > ${ROUGH1_MAX}`);
});
