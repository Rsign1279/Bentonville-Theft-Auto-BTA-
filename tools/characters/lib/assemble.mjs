// Builds one variant's full-resolution merged mesh on the 23-joint skeleton.
import { loadGlb, loadSkeleton, readJson } from './source.mjs';
import { influences, morphPrim, jointHeads, localTranslations } from './morph.mjs';
import { dropOccluded, dropEnclosed, triGrid, coveredVerts, rayHit } from './occlude.mjs';

export const KEEP_JOINTS = [
  'Root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
  'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l',
  'thigh_r', 'calf_r', 'foot_r', 'ball_r',
];
export const CALF_SHARE = 0.55;
const FINGER = /^(thumb|index|middle|ring|pinky)_0[123]_([lr])$/;
export function prunedJointName(name) {
  const m = FINGER.exec(name);
  return m ? `hand_${m[2]}` : name;
}

// _REGION ids (per vertex byte). Runtime tint array index = region id.
export const REGIONS = { skin: 0, top: 1, bottom: 2, shoes: 3, hair: 4, fixed: 5, outer: 6 };
const SLOT_REGION = { top: REGIONS.top, bottom: REGIONS.bottom, shoes: REGIONS.shoes, outerwear: REGIONS.outer };

/**
 * Returns { parts: [...], heads, skeleton } where each part holds morphed arrays with joints remapped to
 * KEEP_JOINTS indices (renormalised 4 influences), plus a texture "piece" description.
 */
export async function assembleVariant(v, opts = {}) {
  const clothing = readJson('clothing.json');
  const hairCat = readJson('hair.json');
  const sidecar = readJson('base_body.joints.json');
  const skel = await loadSkeleton();
  const base = await loadGlb('base_body.glb');
  const allTargets = Object.keys(base.prims[0].targets);
  const inf = influences(v.body, allTargets);
  const heads = jointHeads(sidecar, inf);

  const items = v.outfit.map((id) => {
    const it = clothing.items.find((x) => x.id === id);
    if (!it) throw new Error(`unknown garment ${id}`);
    return it;
  });
  const zoneBits = (zones) => zones.reduce((m, z) => m | clothing.bodyZones[z], 0);
  const bodyHide = items.reduce((m, it) => m | zoneBits(it.hidesBodyZones), 0);

  const parts = [];
  const add = async (file, primFilter, meta) => {
    const g = await loadGlb(file);
    for (const p of g.prims) {
      if (!primFilter(p)) continue;
      const m = morphPrim(p, inf);
      parts.push({ ...meta, src: p, file, pos: m.pos, nrm: m.nrm, normalsMorphed: m.normalsMorphed, jointNames: g.skinJointNames });
    }
  };
  // Body skin (no teeth / tongue / cornea: mouth closed, cornea is a blend shell).
  await add('base_body.glb', (p) => p.material === 'Skin', { kind: 'skin', id: 'skin', region: REGIONS.skin, hideMask: bodyHide });
  await add('base_body.glb', (p) => p.material === 'Eye' || p.material === 'Iris', { kind: 'eye', region: REGIONS.fixed, hideMask: 0 });
  await add('base_body.glb', (p) => p.material === 'Eyebrow', { kind: 'brow', id: 'brows', region: REGIONS.hair, hideMask: 0 });
  if (opts.lashes !== false) await add('base_body.glb', (p) => p.material === 'Eyelash', { kind: 'lash', id: 'lashes', region: REGIONS.hair, hideMask: 0 });
  for (const p of parts) if (p.kind === 'eye') p.id = p.src.material === 'Iris' ? 'iris' : 'eye';
  for (const it of items) {
    const higher = items.filter((o) => o.layer > it.layer).reduce((m, o) => m | zoneBits(o.hidesBodyZones), 0);
    await add(it.file, () => true, { kind: 'garment', id: it.id, item: it, region: SLOT_REGION[it.slot], hideMask: higher });
  }
  if (v.hair) {
    const h = hairCat.styles.find((s) => s.id === v.hair);
    if (!h) throw new Error(`unknown hair ${v.hair}`);
    await add(h.file, () => true, { kind: 'hair', id: `hair_${h.id}`, style: h, region: REGIONS.hair, hideMask: 0 });
  }

  // Hidden-surface removal + joint pruning.
  for (const part of parts) {
    const p = part.src;
    const idx = p.index;
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      if (part.hideMask && p.zone) {
        const h = (i) => ((p.zone[i] | 0) & part.hideMask) !== 0;
        if (h(idx[t]) && h(idx[t + 1]) && h(idx[t + 2])) continue;
      }
      keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    part.index = Uint32Array.from(keep);
    const n = part.pos.length / 3;
    part.joints = new Uint8Array(n * 4);
    part.weights = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const acc = new Map();
      for (let k = 0; k < 4; k++) {
        const w = p.weights[i * 4 + k];
        if (w <= 0) continue;
        const name = prunedJointName(part.jointNames[p.joints[i * 4 + k]]);
        const j = KEEP_JOINTS.indexOf(name);
        if (j < 0) throw new Error(`joint ${name} not kept`);
        acc.set(j, (acc.get(j) || 0) + w);
      }
      const list = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = list.reduce((s, e) => s + e[1], 0) || 1;
      list.forEach(([j, w], k) => { part.joints[i * 4 + k] = j; part.weights[i * 4 + k] = w / sum; });
    }
  }
  // Inner surfaces that an outer garment covers from every street view are removed (see occlude.mjs).
  const occluded = opts.occlude === false ? {} : dropOccluded(parts);
  if (opts.occlude !== false) occluded.skinInTube = dropEnclosed(parts);
  // Free cloth (coat / dress / skirt hems) is simulated in the source viewer; here it is only skinned.
  // Free vertices below the hip are rebound to the legs (thigh -> calf towards the hem) so a swinging
  // leg carries the hem instead of passing through it.
  for (const part of parts) {
    const pin = part.src.pin;
    if (!pin) continue;
    const J = (n) => KEEP_JOINTS.indexOf(n);
    for (let i = 0; i < pin.length; i++) {
      if (pin[i] >= 0.999) continue;
      // Soft left/right split by the vertex's side of the body (a closed skirt stretches between the legs
      // over a band at the centre seam instead of tearing), each side thigh -> calf towards the hem.
      const x = part.pos[i * 3], y = part.pos[i * 3 + 1];
      const hipY = Math.min(heads.thigh_l[1], heads.thigh_r[1]);
      if (y >= hipY) continue;
      const band = part.item?.id === 'trenchcoat' ? 0.07 : 0.06; // narrow centre band: each leg carries its half of the hem, the centre stretches
      const a = Math.min(1, Math.max(0, 0.5 + x / band)); // share of the left leg (+X = character's left)
      const target = new Map();
      for (const [side, share] of [['l', a], ['r', 1 - a]]) {
        if (share <= 0) continue;
        const kneeY = heads[`calf_${side}`][1], footY = heads[`foot_${side}`][1];
        const below = Math.min(1, Math.max(0, (kneeY - y) / Math.max(0.05, kneeY - footY)));
        const c = CALF_SHARE * below;
        target.set(J(`thigh_${side}`), share * (1 - c));
        target.set(J(`calf_${side}`), share * c);
      }
      const kneeY = (heads.calf_l[1] + heads.calf_r[1]) / 2;
      const above = Math.min(1, Math.max(0, (hipY - y) / Math.max(0.05, hipY - kneeY)));
      const t = Math.min(1, above / 0.3);
      const blend = (1 - pin[i]) * t * t * (3 - 2 * t);
      const acc = new Map();
      for (let k = 0; k < 4; k++) {
        const w = part.weights[i * 4 + k];
        if (w > 0) acc.set(part.joints[i * 4 + k], (acc.get(part.joints[i * 4 + k]) || 0) + w * (1 - blend));
      }
      for (const [j, w] of target) acc.set(j, (acc.get(j) || 0) + w * blend);
      const list = [...acc.entries()].filter((e) => e[1] > 1e-4).sort((x, z) => z[1] - x[1]).slice(0, 4);
      const sum = list.reduce((t, e) => t + e[1], 0);
      for (let k = 0; k < 4; k++) { part.joints[i * 4 + k] = list[k]?.[0] ?? 0; part.weights[i * 4 + k] = list[k] ? list[k][1] / sum : 0; }
    }
  }
  // Long hair is skinned to the head only in the source. Below the head joint (skull base) blend it towards the
  // neck and upper spine, so a nod or head turn swings the hair over the back instead of lifting it off the
  // shoulders like a flap.
  const J = (n) => KEEP_JOINTS.indexOf(n);
  const headY = heads.head[1], shoulderY = heads.spine_03[1];
  for (const part of parts) {
    if (part.kind !== 'hair') continue;
    for (let i = 0; i < part.pos.length / 3; i++) {
      const t = Math.min(1, Math.max(0, (headY - part.pos[i * 3 + 1]) / Math.max(0.05, headY - shoulderY)));
      if (t <= 0) continue;
      const blend = t * t * (3 - 2 * t) * 0.9;
      const acc = new Map();
      for (let k = 0; k < 4; k++) {
        const w = part.weights[i * 4 + k];
        if (w > 0) acc.set(part.joints[i * 4 + k], (acc.get(part.joints[i * 4 + k]) || 0) + w * (1 - blend));
      }
      const toSpine = Math.min(1, t * 1.4);
      acc.set(J('spine_03'), (acc.get(J('spine_03')) || 0) + blend * toSpine * 0.75);
      acc.set(J('neck_01'), (acc.get(J('neck_01')) || 0) + blend * (1 - toSpine * 0.75));
      const list = [...acc.entries()].filter((e) => e[1] > 1e-4).sort((x, z) => z[1] - x[1]).slice(0, 4);
      const sum = list.reduce((u, e) => u + e[1], 0);
      for (let k = 0; k < 4; k++) { part.joints[i * 4 + k] = list[k]?.[0] ?? 0; part.weights[i * 4 + k] = list[k] ? list[k][1] / sum : 0; }
    }
  }
  // Scalp under the hair: skin vertices above the brows that hair covers within 5 cm. The bake paints those
  // triangles with an opaque hair texel (a hair cap), so a thinned LOD hair never shows a bald skin patch.
  const hair = parts.find((p) => p.kind === 'hair');
  const skin = parts.find((p) => p.kind === 'skin');
  if (hair && skin) {
    const brows = parts.find((p) => p.kind === 'brow');
    let browTop = heads.head[1];
    if (brows) for (let i = 1; i < brows.pos.length; i += 3) browTop = Math.max(browTop, brows.pos[i]);
    const grid = triGrid([{ pos: hair.pos, index: hair.index }]);
    const hy = (i) => (skin.pos[i * 3 + 1] > browTop + 0.008 ? (hair.style.id === 'afro01' ? 0.09 : 0.05) : 0);
    skin.scalp = coveredVerts(skin, grid, hy, 0.35);
  }
  insetCovered(parts, opts.inset ?? 0.006);
  return { parts: parts.filter((p) => p.index.length), heads, skel, inf, items, occluded };
}

/** 23-joint skeleton for a body: parent indices, rest rotations (unchanged), local translations. */
export function prunedSkeleton(skel, heads) {
  const { local } = localTranslations(skel, heads);
  const names = KEEP_JOINTS;
  return names.map((name) => {
    const j = skel.names.indexOf(name);
    const p = skel.parent[j];
    return { name, parent: p < 0 ? -1 : names.indexOf(skel.names[p]), rotation: skel.rot[j], translation: local[j], head: heads[name] };
  });
}

/**
 * Pushes skin (and inner garment) vertices that sit just under an outer garment a few mm inwards along their
 * normal, so skinning / LOD differences cannot make them poke through the cloth. Exposed skin far from any
 * garment is untouched; the push fades out with distance (2.5 cm).
 */
export function insetCovered(parts, inset) {
  const layerOf = (p) => (p.kind === 'skin' ? -1 : p.kind === 'garment' ? p.item.layer : null);
  const cell = 0.025;
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const garments = parts.filter((p) => p.kind === 'garment');
  for (const inner of parts) {
    const L = layerOf(inner);
    if (L === null) continue;
    const outer = garments.filter((g) => g !== inner && g.item.layer > L);
    if (!outer.length) continue;
    const grid = new Map();
    for (const g of outer) {
      // only vertices of triangles that are actually kept
      const used = new Uint8Array(g.pos.length / 3);
      for (const i of g.index) used[i] = 1;
      for (let i = 0; i < used.length; i++) {
        if (!used[i]) continue;
        const k = key(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]);
      }
    }
    const n = inner.pos.length / 3;
    inner.cover = new Float32Array(n);
    const outerGrid = triGrid(outer.map((g) => ({ pos: g.pos, index: g.index })));
    for (let i = 0; i < n; i++) {
      const px = inner.pos[i * 3], py = inner.pos[i * 3 + 1], pz = inner.pos[i * 3 + 2];
      const nx = inner.nrm[i * 3], ny = inner.nrm[i * 3 + 1], nz = inner.nrm[i * 3 + 2];
      let best = Infinity;
      const cx = Math.floor(px / cell), cy = Math.floor(py / cell), cz = Math.floor(pz / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const list = grid.get(`${cx + a},${cy + b},${cz + c}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k += 3) {
          const dx = list[k] - px, dy = list[k + 1] - py, dz = list[k + 2] - pz;
          if (dx * nx + dy * ny + dz * nz < -0.004) continue; // garment point is behind this surface
          const d = Math.hypot(dx, dy, dz);
          if (d < best) best = d;
        }
      }
      if (best === Infinity || best > cell) continue;
      const f = 1 - best / cell;
      const push = inset * f * f * (3 - 2 * f);
      // The LOD bake pushes inner layers further in by this factor, where the outer garment lies right in front.
      if (rayHit(outerGrid, [px, py, pz], [nx, ny, nz], 0.05) !== Infinity) inner.cover[i] = f * f * (3 - 2 * f);
      inner.pos[i * 3] -= nx * push; inner.pos[i * 3 + 1] -= ny * push; inner.pos[i * 3 + 2] -= nz * push;
    }
  }
}
