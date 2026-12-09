// Slider recipe -> morph influences, morphed vertices and morphed skeleton.
// Mapping follows the documented contract (docs/STATUS.md, docs/BREAST_PHYSICS.md, README "Body"):
// bipolar slider -1..1 = (negative target, positive target); height_tall capped at 0.45;
// correctives corr_A__B = infl(A) * infl(B); breast morphs gated by female weight * clamp(1 + age, 0, 1).
import { qconj, qmul, qrot } from './math.mjs';

export const BIPOLAR = {
  age: ['age_child', 'age_old'],
  weight: ['weight_min', 'weight_max'],
  muscle: ['muscle_min', 'muscle_max'],
  height: ['height_short', 'height_tall'],
  proportions: ['proportions_ideal', 'proportions_uncommon'],
  breastSize: ['breast_cup_min', 'breast_cup_max'],
  breastFirmness: ['breast_firm_min', 'breast_firm_max'],
  breastHeight: ['bdet_breast_height_decr', 'bdet_breast_height_incr'],
  breastSpacing: ['bdet_breast_dist_decr', 'bdet_breast_dist_incr'],
  breastProjection: ['bdet_breast_point_decr', 'bdet_breast_point_incr'],
};
for (const f of ['nose_width', 'nose_length', 'nose_height', 'jaw_width', 'chin', 'cheekbones', 'eye_size', 'eye_spacing', 'eye_tilt', 'lips', 'mouth_width', 'ear_size', 'forehead'])
  BIPOLAR[f] = [`face_${f}_decr`, `face_${f}_incr`];
const SCALE = { height: { pos: 0.45 } };
const BREAST = new Set(['breastSize', 'breastFirmness', 'breastHeight', 'breastSpacing', 'breastProjection']);

/** recipe: { sex: 'male'|'female', age, weight, muscle, height, proportions, ...face, breastSize, breastFirmness } */
export function influences(recipe, allTargetNames) {
  if ((recipe.age ?? 0) < 0) throw new Error('adults only: age must be >= 0');
  const inf = {};
  const female = recipe.sex === 'female';
  inf[female ? 'gender_female' : 'gender_male'] = 1;
  const vals = { ...recipe };
  if (female) {
    vals.breastSize ??= 0.35;
    vals.breastFirmness ??= 0.45;
  }
  const gate = (female ? 1 : 0) * Math.min(1, Math.max(0, 1 + (recipe.age ?? 0)));
  for (const [k, [neg, pos]] of Object.entries(BIPOLAR)) {
    let v = vals[k];
    if (v == null || v === 0) continue;
    if (v < -1 || v > 1) throw new Error(`slider ${k} out of range`);
    if (BREAST.has(k)) { v *= gate; if (!v) continue; }
    if (v > 0) inf[pos] = v * (SCALE[k]?.pos ?? 1);
    else inf[neg] = -v * (SCALE[k]?.neg ?? 1);
  }
  for (const name of allTargetNames) {
    const m = /^corr_(.+)__(.+)$/.exec(name);
    if (!m) continue;
    const w = (inf[m[1]] ?? 0) * (inf[m[2]] ?? 0);
    if (w) inf[name] = w;
  }
  return inf;
}

/** Applies influences to POSITION / NORMAL of a primitive (returns new arrays). */
export function morphPrim(prim, inf) {
  const pos = Float32Array.from(prim.pos);
  const nrm = Float32Array.from(prim.nrm);
  let hasNrm = false;
  for (const [name, w] of Object.entries(inf)) {
    const t = prim.targets[name];
    if (!t) throw new Error(`missing target ${name} on ${prim.mesh}`);
    if (t.pos) for (let i = 0; i < pos.length; i++) pos[i] += w * t.pos[i];
    if (t.nrm) { hasNrm = true; for (let i = 0; i < nrm.length; i++) nrm[i] += w * t.nrm[i]; }
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l;
  }
  return { pos, nrm, normalsMorphed: hasNrm };
}

/** World-space joint heads for a body (sidecar bones + sum(infl * offset)). */
export function jointHeads(sidecar, inf) {
  const heads = {};
  for (const [b, p] of Object.entries(sidecar.bones)) heads[b] = p.slice();
  for (const [m, w] of Object.entries(inf)) {
    const offs = sidecar.morphs[m];
    if (!offs) continue;
    for (const [b, d] of Object.entries(offs)) for (let k = 0; k < 3; k++) heads[b][k] += w * d[k];
  }
  return heads;
}

/** Local translations from heads, keeping every rest local rotation. */
export function localTranslations(skel, heads) {
  const n = skel.names.length;
  const worldRot = new Array(n);
  const order = [...Array(n).keys()].sort((a, b) => depth(skel, a) - depth(skel, b));
  const out = new Array(n);
  for (const j of order) {
    const p = skel.parent[j];
    const pr = p < 0 ? [0, 0, 0, 1] : worldRot[p];
    worldRot[j] = qmul(pr, skel.rot[j]);
    const h = heads[skel.names[j]];
    const ph = p < 0 ? [0, 0, 0] : heads[skel.names[p]];
    out[j] = qrot(qconj(pr), [h[0] - ph[0], h[1] - ph[1], h[2] - ph[2]]);
  }
  return { local: out, worldRot };
}
function depth(skel, j) { let d = 0; while (skel.parent[j] >= 0) { j = skel.parent[j]; d++; } return d; }
