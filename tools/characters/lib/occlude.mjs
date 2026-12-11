// Ray-based hidden-surface tests on the rest pose (our own code).
//  - dropOccluded: removes inner triangles (skin, lower garment layers) that an outer garment covers from every
//    view a street camera has (outwards, outwards-and-up, outwards-and-down along the vertex normal).
//    Removing them saves triangles for the visible surface and leaves nothing that can poke through the cloth
//    once the LOD simplifier or the skinning moves the layers apart.
//  - coveredBy: per-vertex "is there an occluder surface within d along these directions" test (scalp under hair).

const CELL = 0.05;

/** Uniform grid over a set of triangles: { tris: Float32Array(9 per tri), cells: Map(key -> int[]) }. */
export function triGrid(meshes) {
  const list = [];
  for (const m of meshes) {
    for (let t = 0; t < m.index.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = m.index[t + k];
        list.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
      }
    }
  }
  const tris = Float32Array.from(list);
  const cells = new Map();
  const n = tris.length / 9;
  for (let t = 0; t < n; t++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < 3; k++) {
      const x = tris[t * 9 + k * 3], y = tris[t * 9 + k * 3 + 1], z = tris[t * 9 + k * 3 + 2];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++)
      for (let b = Math.floor(y0 / CELL); b <= Math.floor(y1 / CELL); b++)
        for (let c = Math.floor(z0 / CELL); c <= Math.floor(z1 / CELL); c++) {
          const key = `${a},${b},${c}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(t);
        }
  }
  return { tris, cells };
}

/** Distance to the first triangle hit by the segment o + s*d, 0 < s <= maxD (d unit length), or Infinity. */
export function rayHit(grid, o, d, maxD) {
  const { tris, cells } = grid;
  const e = [o[0] + d[0] * maxD, o[1] + d[1] * maxD, o[2] + d[2] * maxD];
  const seen = new Set();
  let best = Infinity;
  for (let a = Math.floor(Math.min(o[0], e[0]) / CELL); a <= Math.floor(Math.max(o[0], e[0]) / CELL); a++)
    for (let b = Math.floor(Math.min(o[1], e[1]) / CELL); b <= Math.floor(Math.max(o[1], e[1]) / CELL); b++)
      for (let c = Math.floor(Math.min(o[2], e[2]) / CELL); c <= Math.floor(Math.max(o[2], e[2]) / CELL); c++) {
        const list = cells.get(`${a},${b},${c}`);
        if (!list) continue;
        for (const t of list) {
          if (seen.has(t)) continue;
          seen.add(t);
          const s = hitTri(tris, t * 9, o, d);
          if (s > 1e-4 && s <= maxD && s < best) best = s;
        }
      }
  return best;
}

// Moller-Trumbore, both faces.
function hitTri(T, k, o, d) {
  const ax = T[k], ay = T[k + 1], az = T[k + 2];
  const e1x = T[k + 3] - ax, e1y = T[k + 4] - ay, e1z = T[k + 5] - az;
  const e2x = T[k + 6] - ax, e2y = T[k + 7] - ay, e2z = T[k + 8] - az;
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return Infinity;
  const inv = 1 / det;
  const tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** View directions for a vertex: its normal, and the normal tilted up / down by `tilt` (in the vertical plane). */
export function viewDirs(n, tilt) {
  const h = Math.hypot(n[0], n[2]);
  if (h < 1e-3) return [norm(n)];
  const hx = n[0] / h, hz = n[2] / h;
  // rotate within the plane spanned by the horizontal direction and +Y
  const rot = (sg) => {
    const ang = Math.atan2(n[1], h) + sg * tilt;
    return [hx * Math.cos(ang), Math.sin(ang), hz * Math.cos(ang)];
  };
  return [norm(n), rot(1), rot(-1)];
}

/** Per-vertex flag: every view direction hits the grid within maxD. */
export function coveredVerts(part, grid, maxD, tilt = 0.6) {
  const n = part.pos.length / 3;
  const out = new Uint8Array(n);
  const used = new Uint8Array(n);
  for (const i of part.index) used[i] = 1;
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const o = [part.pos[i * 3], part.pos[i * 3 + 1], part.pos[i * 3 + 2]];
    const nn = [part.nrm[i * 3], part.nrm[i * 3 + 1], part.nrm[i * 3 + 2]];
    const md = typeof maxD === 'function' ? maxD(i) : maxD;
    if (md <= 0) continue;
    let all = true;
    for (const d of viewDirs(nn, tilt)) if (rayHit(grid, o, d, md) === Infinity) { all = false; break; }
    out[i] = all ? 1 : 0;
  }
  return out;
}

/**
 * Drops inner triangles whose three vertices are covered by outer garments.
 * Skin is tested against every garment, a garment against garments of a higher layer.
 * Loose garments (skirts, dress, coat) cover skin from further away than tight ones.
 */
export const LOOSE = new Set(['skirt', 'dress', 'shorts', 'trenchcoat']);
export function dropOccluded(parts, { tight = 0.025, outerwear = 0.045, loose = 0.12 } = {}) {
  const garments = parts.filter((p) => p.kind === 'garment');
  const report = {};
  for (const inner of parts) {
    const L = inner.kind === 'skin' ? -1 : inner.kind === 'garment' ? inner.item.layer : null;
    if (L === null) continue;
    const outer = garments.filter((g) => g !== inner && g.item.layer > L);
    if (!outer.length) continue;
    const tightGrid = triGrid(outer.map((g) => ({ pos: g.pos, index: g.index })));
    let cov = coveredVerts(inner, tightGrid, tight);
    // Jackets and coats stand off the body more (lapels over a chest): cover from further away.
    const wear = outer.filter((g) => g.item.slot === 'outerwear');
    if (wear.length) {
      const c3 = coveredVerts(inner, triGrid(wear.map((g) => ({ pos: g.pos, index: g.index }))), outerwear);
      cov = cov.map((x, i) => x | c3[i]);
    }
    if (inner.kind === 'skin') {
      const looseOuter = outer.filter((g) => LOOSE.has(g.item.id));
      if (looseOuter.length) {
        const looseGrid = triGrid(looseOuter.map((g) => ({ pos: g.pos, index: g.index })));
        const c2 = coveredVerts(inner, looseGrid, loose);
        cov = cov.map((x, i) => x | c2[i]);
      }
    }
    const keep = [];
    let dropped = 0;
    for (let t = 0; t < inner.index.length; t += 3) {
      const a = inner.index[t], b = inner.index[t + 1], c = inner.index[t + 2];
      if (cov[a] && cov[b] && cov[c]) { dropped++; continue; }
      keep.push(a, b, c);
    }
    inner.index = Uint32Array.from(keep);
    report[inner.id] = dropped;
  }
  return report;
}

/**
 * Skin inside a closed skirt-like tube (skirt, dress skirt, shorts legs): a vertex is enclosed when 8 horizontal
 * rays all hit the garment within 30 cm. From any camera above the hem such skin is hidden, and removing it means
 * a swinging thigh can never show through the cloth. Skin within `hemMargin` of the garment's hem is kept, so a
 * leg swinging out of the hem never shows a cut.
 */
export const CLOSED = new Set(['skirt', 'dress', 'shorts']);
export function dropEnclosed(parts, { reach = 0.3, hemMargin = 0.035 } = {}) {
  const skin = parts.find((p) => p.kind === 'skin');
  const tubes = parts.filter((p) => p.kind === 'garment' && CLOSED.has(p.item.id));
  if (!skin || !tubes.length) return 0;
  let hemY = Infinity;
  for (const g of tubes) for (const i of g.index) hemY = Math.min(hemY, g.pos[i * 3 + 1]);
  const grid = triGrid(tubes.map((g) => ({ pos: g.pos, index: g.index })));
  const dirs = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4)]);
  const n = skin.pos.length / 3;
  const enc = new Uint8Array(n);
  const used = new Uint8Array(n);
  for (const i of skin.index) used[i] = 1;
  for (let i = 0; i < n; i++) {
    if (!used[i] || skin.pos[i * 3 + 1] < hemY + hemMargin) continue;
    const o = [skin.pos[i * 3], skin.pos[i * 3 + 1], skin.pos[i * 3 + 2]];
    enc[i] = dirs.every((d) => rayHit(grid, o, d, reach) !== Infinity) ? 1 : 0;
  }
  const keep = [];
  let dropped = 0;
  for (let t = 0; t < skin.index.length; t += 3) {
    const a = skin.index[t], b = skin.index[t + 1], c = skin.index[t + 2];
    if (enc[a] && enc[b] && enc[c]) { dropped++; continue; }
    keep.push(a, b, c);
  }
  skin.index = Uint32Array.from(keep);
  return dropped;
}
