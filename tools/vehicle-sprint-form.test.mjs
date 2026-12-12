// Round six: the Sprint reads as a sport hatchback. Checks the shipped sprint.glb for a long roof
// that peaks over the front seats and falls to a steep hatch, the roof height the decals use, a raked
// tail, flared rear haunches and a wide track that fills the arches.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
const dir = new URL('../public/vehicles/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
const styleIds = Object.fromEntries(manifest.styles.map(s => [s.name, s.id]));

// Positions in vehicle space (quantization node transforms applied), style ids and indices.
async function readCar(file) {
  const doc = await io.read(new URL(file, dir).pathname);
  const out = {};
  for (const node of doc.getRoot().listNodes()) {
    const prim = node.getMesh().listPrimitives()[0], m = node.getWorldMatrix();
    const pos = prim.getAttribute('POSITION'), col = prim.getAttribute('COLOR_0'), n = pos.getCount();
    const p = new Float64Array(n * 3), style = new Uint8Array(n), v = [], e = [];
    for (let i = 0; i < n; i++) {
      pos.getElement(i, v);
      for (let k = 0; k < 3; k++) p[i * 3 + k] = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k];
      col.getElement(i, e); style[i] = Math.round(e[0] * 255);
    }
    out[node.getName()] = {p, style, n, index: prim.getIndices().getArray()};
  }
  return out;
}
const isPaint = s => s === styleIds.paint || s === styleIds.paint2;
// Highest paint point over the decal window (the runtime's decalSurface roof).
function paintRoof(m) {
  let roof = 0;
  for (let i = 0; i < m.n; i++) if (isPaint(m.style[i]) && Math.abs(m.p[i * 3 + 2] + .2) < .6 && Math.abs(m.p[i * 3]) < .3) roof = Math.max(roof, m.p[i * 3 + 1]);
  return roof;
}
// Roof surface on the centreline: a vertical ray at x = 0 every 2 cm, highest paint hit.
function roofProfile(m, z0, z1) {
  const {p, index, style} = m; let apexZ = 0, apexY = -Infinity;
  for (let z = z0; z <= z1 + 1e-9; z += .02) {
    let best = -Infinity;
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      if (!isPaint(style[a])) continue;
      const ax = p[a * 3], az = p[a * 3 + 2], e1x = p[b * 3] - ax, e1z = p[b * 3 + 2] - az, e2x = p[c * 3] - ax, e2z = p[c * 3 + 2] - az;
      const den = e1x * e2z - e1z * e2x;
      if (Math.abs(den) < 1e-12) continue;
      const px = -ax, pz = z - az, u = (px * e2z - pz * e2x) / den, w = (e1x * pz - e1z * px) / den;
      if (u < -1e-9 || w < -1e-9 || u + w > 1 + 1e-9) continue;
      const y = p[a * 3 + 1] + u * (p[b * 3 + 1] - p[a * 3 + 1]) + w * (p[c * 3 + 1] - p[a * 3 + 1]);
      best = Math.max(best, y);
    }
    if (best > apexY) { apexY = best; apexZ = z; }
  }
  return {apexZ, apexY};
}
// Glass vertices on the centreline (windshield and rear glass), lamp lenses excluded.
function glassCentreline(m) {
  const out = [];
  const used = new Set(m.index);
  for (const i of used) if (m.style[i] === styleIds.glass && Math.abs(m.p[i * 3]) < .03) out.push([m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]]);
  return out;
}
// Rake of a glass panel from horizontal: chord from its lowest to its highest centreline point.
function glassAngle(vs) {
  let lo = vs[0], top = vs[0];
  for (const v of vs) { if (v[1] < lo[1]) lo = v; if (v[1] > top[1]) top = v; }
  return {deg: Math.atan2(top[1] - lo[1], Math.abs(top[2] - lo[2])) * 180 / Math.PI, lo, top};
}
// Widest body point in a height band around z = zc (|z - zc| < dz).
function halfWidthAt(m, zc, dz, ylo, yhi) {
  let w = 0;
  const used = new Set(m.index);
  for (const i of used) {
    const y = m.p[i * 3 + 1];
    if (Math.abs(m.p[i * 3 + 2] - zc) < dz && y >= ylo && y <= yhi) w = Math.max(w, Math.abs(m.p[i * 3]));
  }
  return w;
}

const info = manifest.kinds.Sprint;
const car = await readCar(info.file);
const body = car.body_lod0, glass = car.glass_lod0;

test('Sprint roof sits at the low visual roof with a paint roof the decals can use', () => {
  let top = -Infinity;
  for (const m of [body, glass]) for (let i = 0; i < m.n; i++) top = Math.max(top, m.p[i * 3 + 1]);
  assert.ok(top >= 1.325 && top <= 1.365, `top ${top}`);
  assert.ok(paintRoof(body) >= 1.27, `paint roof ${paintRoof(body)}`);
});

test('Sprint greenhouse is a hatchback: apex over the front seats, roof falling to a steep hatch', () => {
  const prof = roofProfile(body, -1.2, .3);
  assert.ok(prof.apexZ >= -.25 && prof.apexZ <= .05, `apex z ${prof.apexZ}`);
  const cl = glassCentreline(glass);
  const ws = glassAngle(cl.filter(v => v[2] > prof.apexZ)), hatch = glassAngle(cl.filter(v => v[2] < prof.apexZ));
  assert.ok(ws.deg >= 29 && ws.deg <= 33, `windshield ${ws.deg.toFixed(1)} deg`);
  assert.ok(hatch.deg >= 31 && hatch.deg <= 36, `hatch ${hatch.deg.toFixed(1)} deg`);
  // the hatch starts far back: a long roof, not a fastback
  assert.ok(hatch.top[2] <= -1.15 && hatch.lo[2] <= -1.65, `hatch ${hatch.top[2].toFixed(2)} .. ${hatch.lo[2].toFixed(2)}`);
});

test('Sprint tail is raked 7-11 deg and the rear haunches carry the wide rear track', () => {
  const used = [...new Set(body.index)];
  const face = used.filter(i => body.style[i] === styleIds.paint && Math.abs(body.p[i * 3]) < .01 && body.p[i * 3 + 2] < -1.8
    && body.p[i * 3 + 1] >= .40 && body.p[i * 3 + 1] <= .80);
  // most rearward centreline point per height row, then a least-squares slope dz/dy
  const rows = new Map();
  for (const i of face) {
    const y = body.p[i * 3 + 1].toFixed(3), z = body.p[i * 3 + 2];
    rows.set(y, Math.min(rows.get(y) ?? Infinity, z));
  }
  const pts = [...rows].map(([y, z]) => [Number(y), z]);
  assert.ok(pts.length >= 3, `tail rows ${pts.length}`);
  const my = pts.reduce((a, p) => a + p[0], 0) / pts.length, mz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const slope = pts.reduce((a, p) => a + (p[0] - my) * (p[1] - mz), 0) / pts.reduce((a, p) => a + (p[0] - my) ** 2, 0);
  const rake = Math.atan(slope) * 180 / Math.PI;
  assert.ok(rake >= 7 && rake <= 11, `tail rake ${rake.toFixed(1)} deg`);
  const axle = Math.abs(info.wheels.find(w => w.name === 'rearLeft').position[2]);
  const haunch = halfWidthAt(body, -axle, .25, .40, .80);
  assert.ok(haunch >= .97 && haunch <= .995, `rear haunch half-width ${haunch.toFixed(3)}`);
  const front = info.wheels.find(w => w.name === 'frontLeft').position[0], rear = info.wheels.find(w => w.name === 'rearLeft').position[0];
  assert.ok(front >= .82 && front <= .8675, `front track ${front}`);
  assert.ok(rear >= .855 && rear <= .8675, `rear track ${rear}`);
});

test('Sprint stays inside its download and triangle budgets', () => {
  assert.ok(info.bytes <= 136792, `${info.bytes} bytes`);
  assert.ok(info.lods[0].tris <= 16000, `lod0 ${info.lods[0].tris}`);
  assert.ok(info.lods[1].tris <= 3719, `lod1 ${info.lods[1].tris}`);
});
