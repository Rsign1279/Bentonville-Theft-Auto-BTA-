// Shared clips: read the baked CC0 clips (bone-local rotations for the 22 body joints + Root translation),
// resample to the target rate, phase-align loops so the left foot touches down at t = 0.
import { loadGlb, readJson } from './source.mjs';
import { qslerp, qnorm } from './math.mjs';

export const LOCOMOTION = new Set(['walk', 'run', 'walk_back', 'strafe_left', 'strafe_right']);

export const CLIP_SET = [
  { name: 'idle', fps: 15 },
  { name: 'idle_look', fps: 15 },
  { name: 'idle_fidget', fps: 15 },
  { name: 'walk', fps: 30 },
  { name: 'run', fps: 30 },
  { name: 'walk_back', fps: 30 },
  { name: 'strafe_left', fps: 30 },
  { name: 'strafe_right', fps: 30 },
  { name: 'jump', fps: 30 },
  { name: 'fall', fps: 30 },
  { name: 'land', fps: 30 },
];

function sampleVec(times, values, comps, t) {
  const n = times.length;
  if (t <= times[0]) return values.slice(0, comps);
  if (t >= times[n - 1]) return values.slice((n - 1) * comps, n * comps);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
  const f = (t - times[lo]) / (times[hi] - times[lo]);
  const a = values.slice(lo * comps, lo * comps + comps), b = values.slice(hi * comps, hi * comps + comps);
  if (comps === 4) return qslerp(Array.from(a), Array.from(b), f);
  return Array.from(a, (x, k) => x + (b[k] - x) * f);
}

/** Returns [{ name, loop, duration, times, rot:{joint:Float32Array}, rootT, contacts, json }] */
export async function loadClips() {
  const g = await loadGlb('base_body_anim.glb');
  const anims = g.doc.getRoot().listAnimations();
  const out = [];
  for (const spec of CLIP_SET) {
    const a = anims.find((x) => x.getName() === spec.name);
    if (!a) throw new Error(`clip ${spec.name} missing`);
    const json = readJson(`animations/${spec.name}.json`);
    const chans = a.listChannels();
    const src = {};
    let T = 0;
    for (const ch of chans) {
      const s = ch.getSampler();
      const times = s.getInput().getArray();
      T = Math.max(T, times[times.length - 1]);
      src[`${ch.getTargetNode().getName()}.${ch.getTargetPath()}`] = { times, values: s.getOutput().getArray() };
    }
    // Phase alignment: loop clips with foot contacts start at the left foot's touch-down.
    const frames = json.frames;
    let shift = 0;
    if (json.loop && json.contacts?.left && LOCOMOTION.has(spec.name)) {
      const L = json.contacts.left;
      for (let i = 0; i < frames; i++) {
        const prev = L[(i - 1 + frames) % frames];
        if (L[i] && !prev) { shift = i / json.fps; break; }
      }
    }
    const n = Math.max(2, Math.round(T * spec.fps));
    const times = Float32Array.from({ length: n + 1 }, (_, i) => (i * T) / n);
    const rot = {};
    let rootT = null;
    for (const [key, { times: st, values }] of Object.entries(src)) {
      const [node, path] = key.split('.');
      const comps = path === 'rotation' ? 4 : 3;
      const arr = new Float32Array((n + 1) * comps);
      let prev = null;
      for (let i = 0; i <= n; i++) {
        let t = times[i] + shift;
        if (json.loop) t = ((t % T) + T) % T;
        let v = sampleVec(st, values, comps, t);
        if (comps === 4) {
          v = qnorm(v);
          if (prev && v[0] * prev[0] + v[1] * prev[1] + v[2] * prev[2] + v[3] * prev[3] < 0) v = v.map((x) => -x);
          prev = v;
        }
        arr.set(v, i * comps);
      }
      if (path === 'rotation') rot[node] = arr;
      else if (node === 'Root' && path === 'translation') rootT = arr;
      else throw new Error(`unexpected channel ${key}`);
    }
    // Contact flags resampled to the new keys (for the manifest).
    const contactAt = (side, t) => {
      const c = json.contacts?.[side];
      if (!c) return null;
      const f = Math.round(((json.loop ? (((t + shift) % T) + T) % T : t) / T) * frames);
      return c[Math.min(frames, f)];
    };
    out.push({
      name: spec.name, loop: json.loop, fps: spec.fps, duration: T, times, rot, rootT, json, shift,
      contacts: json.contacts ? { left: Array.from(times, (t) => contactAt('left', t)), right: Array.from(times, (t) => contactAt('right', t)) } : null,
    });
  }
  return out;
}
