// Baked character assets (public/characters, from tools/characters/bake.mjs): rig, LOD caps, clips, sizes,
// outfit coverage and licences. Reads the GLB JSON / binary chunks directly; no three.js needed.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';

const DIR = new URL('../public/characters/', import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(DIR, f));
const manifest = JSON.parse(read('manifest.json'));

// Same 23 names and order as CharacterBone in src/core/realismHooks.ts.
const JOINTS = [
  'Root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r',
];
const CLIPS = ['idle', 'idle_fidget', 'walk', 'run', 'walk_back', 'strafe_left', 'strafe_right', 'jump', 'fall', 'land'];
const KB = 1024;
const CAPS = { 'bodies-lod1.glb': 450 * KB, 'bodies-lod0.glb': 1200 * KB, 'anim.glb': 200 * KB, 'atlas-1k.webp': 250 * KB, 'atlas-2k.webp': 900 * KB, 'normal-1k.webp': 200 * KB };
const TOPS = new Set(['tshirt', 'shirt', 'hoodie', 'dress']);
const BOTTOMS = new Set(['jeans', 'shorts', 'skirt', 'dress']);
const FEET = new Set(['shoes', 'boots']);
const UNDERWEAR = new Set(['briefs', 'panties', 'bra']);

function glb(file) {
  const b = read(file);
  assert.equal(b.toString('ascii', 0, 4), 'glTF', `${file} magic`);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jl).trim());
  const binStart = 20 + jl + 8;
  const bin = b.subarray(binStart, binStart + b.readUInt32LE(20 + jl));
  return { json, bin };
}
await MeshoptDecoder.ready;
/** Decoded bytes of a buffer view (meshopt-compressed or plain). */
function viewBytes(g, vi) {
  const v = g.json.bufferViews[vi];
  const ext = v.extensions?.EXT_meshopt_compression;
  if (!ext) return g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const src = g.bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
  const out = new Uint8Array(ext.count * ext.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, src, ext.mode, ext.filter);
  return out;
}
function floatAccessor(g, ai) {
  const a = g.json.accessors[ai];
  assert.equal(a.componentType, 5126, 'float accessor');
  const bytes = viewBytes(g, a.bufferView);
  const n = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset + (a.byteOffset ?? 0), bytes.byteOffset + (a.byteOffset ?? 0) + a.count * n * 4));
}

const lod = { lod0: glb('bodies-lod0.glb'), lod1: glb('bodies-lod1.glb') };
const anim = glb('anim.glb');

test('manifest: 23-joint rig matching the runtime bone list, metres, +Y up, +Z forward', () => {
  assert.equal(manifest.format, 'bta.characters');
  assert.deepEqual(manifest.rig.joints, JOINTS);
  assert.equal(manifest.rig.parents.length, 23);
  assert.equal(manifest.rig.parents[0], -1);
  manifest.rig.parents.slice(1).forEach((p, i) => assert.ok(p >= 0 && p <= i, `parent of ${JOINTS[i + 1]} precedes it`));
  assert.equal(manifest.up, '+Y');
  assert.equal(manifest.forward, '+Z');
  assert.equal(manifest.units, 'metres');
});

test('variants: 12 adults with an officer and two leads, plausible heights, grounded at y = 0', () => {
  const v = manifest.variants;
  assert.equal(v.length, 12);
  assert.equal(new Set(v.map((x) => x.id)).size, 12);
  assert.ok(v.filter((x) => x.roles.includes('police')).length >= 1);
  assert.ok(v.filter((x) => x.roles.includes('lead')).length >= 2);
  assert.ok(v.some((x) => x.sex === 'female') && v.some((x) => x.sex === 'male'));
  for (const x of v) {
    assert.ok(['adult', 'old'].includes(x.age), `${x.id} adult`);
    assert.ok(x.height > 1.4 && x.height < 2.0, `${x.id} height ${x.height}`);
    assert.ok(x.hipHeight > 0.6 && x.hipHeight < 1.1, `${x.id} hip ${x.hipHeight}`);
    assert.equal(x.groundOffset, 0);
    assert.equal(x.joints.length, 23);
    for (const k of ['skin', 'top', 'bottom', 'shoes', 'hair', 'outer']) assert.match(x.tints[k], /^#[0-9a-f]{6}$/i);
  }
});

test('every outfit covers torso, hips and feet, with no underwear meshes', () => {
  for (const x of manifest.variants) {
    assert.ok(x.outfit.some((o) => TOPS.has(o)), `${x.id} top`);
    assert.ok(x.outfit.some((o) => BOTTOMS.has(o)), `${x.id} bottom`);
    assert.ok(x.outfit.some((o) => FEET.has(o)), `${x.id} shoes`);
    assert.ok(!x.outfit.some((o) => UNDERWEAR.has(o)), `${x.id} underwear`);
  }
});

for (const [name, cap] of [['lod0', 7500], ['lod1', 2400]]) {
  test(`${name}: one skinned primitive per variant, <= ${cap} tris, 23 named joints, no morph targets`, () => {
    const g = lod[name].json;
    assert.ok(g.extensionsRequired.includes('EXT_meshopt_compression'));
    assert.ok(g.extensionsRequired.includes('KHR_mesh_quantization'));
    assert.equal(g.meshes.length, manifest.variants.length);
    const nodesWithMesh = g.nodes.filter((n) => n.mesh !== undefined);
    manifest.variants.forEach((v, i) => {
      const node = nodesWithMesh.find((n) => n.extras?.variant === v.id);
      assert.ok(node, `node for ${v.id}`);
      const mesh = g.meshes[node.mesh];
      assert.equal(mesh.primitives.length, 1);
      const p = mesh.primitives[0];
      assert.equal(p.targets, undefined, 'no morph targets');
      for (const a of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0', '_REGION']) assert.ok(a in p.attributes, `${v.id} ${a}`);
      const tris = g.accessors[p.indices].count / 3;
      assert.ok(tris <= cap && tris > cap * 0.8, `${v.id} ${name} tris ${tris}`);
      assert.equal(v.tris[name], tris);
      const skin = g.skins[node.skin];
      assert.deepEqual(skin.joints.map((j) => g.nodes[j].name), JOINTS);
      void i;
    });
    assert.equal(g.materials.length, 1);
    assert.equal(g.materials[0].alphaMode, 'MASK');
  });

  test(`${name}: every joint binds the mesh with the same dequantisation transform (rest skin = baked mesh)`, () => {
    const g = lod[name];
    const nodesWithMesh = g.json.nodes.filter((n) => n.mesh !== undefined);
    const rot = Object.fromEntries(g.json.nodes.filter((n) => JOINTS.includes(n.name)).map((n) => [n.name, n.rotation ?? [0, 0, 0, 1]]));
    for (const v of manifest.variants) {
      const node = nodesWithMesh.find((n) => n.extras?.variant === v.id);
      const ibm = floatAccessor(g, g.json.skins[node.skin].inverseBindMatrices);
      const W = worldMatrices(JOINTS.map((j, i) => ({ q: rot[j], t: v.joints[i], parent: manifest.rig.parents[i] })));
      const D0 = mul(W[0], ibm.subarray(0, 16));
      for (let j = 1; j < 23; j++) {
        const D = mul(W[j], ibm.subarray(j * 16, j * 16 + 16));
        for (let k = 0; k < 16; k++) assert.ok(Math.abs(D[k] - D0[k]) < 2e-4, `${v.id} ${JOINTS[j]} bind [${k}] ${D[k]} vs ${D0[k]}`);
      }
      // D0 maps quantised positions to metres: diagonal scale, no rotation.
      assert.ok(Math.abs(D0[1]) + Math.abs(D0[2]) + Math.abs(D0[4]) + Math.abs(D0[6]) + Math.abs(D0[8]) + Math.abs(D0[9]) < 1e-4);
    }
  });
}

test('anim.glb: the shared clips drive only the 23 rig joints', () => {
  const g = anim.json;
  const names = g.animations.map((a) => a.name);
  for (const c of CLIPS) assert.ok(names.includes(c), `clip ${c}`);
  for (const a of g.animations) {
    for (const ch of a.channels) {
      const n = g.nodes[ch.target.node].name;
      assert.ok(JOINTS.includes(n), `${a.name} targets ${n}`);
      if (ch.target.path === 'translation') assert.equal(n, 'Root', `${a.name}: only Root translates`);
      assert.notEqual(ch.target.path, 'weights');
    }
  }
  assert.ok(g.extensionsRequired.includes('EXT_meshopt_compression'));
});

test('clips: locomotion speed and stride, left foot down at t = 0', () => {
  const by = Object.fromEntries(manifest.clips.map((c) => [c.name, c]));
  for (const c of CLIPS) assert.ok(by[c], c);
  const walk = by.walk, run = by.run;
  assert.ok(walk.speed > 1.1 && walk.speed < 1.6, `walk ${walk.speed}`);
  assert.ok(run.speed > 2.4 && run.speed < 3.6, `run ${run.speed}`);
  for (const c of ['walk', 'run', 'walk_back', 'strafe_left', 'strafe_right']) {
    assert.ok(by[c].locomotion && by[c].loop, c);
    assert.ok(by[c].stride > 0.3, `${c} stride`);
    assert.equal(by[c].leftContactAt, 0);
    assert.equal(by[c].contacts.left[0], '1', `${c} left foot planted at t = 0`);
  }
  assert.ok(by.walk.fps === 30 && by.idle.fps === 15);
  for (const v of manifest.variants) assert.ok(v.gait.walk.stride > 1 && v.gait.run.stride > 1.5, `${v.id} gait`);
});

test('sizes: per-file caps and the light / full download totals', () => {
  for (const [f, cap] of Object.entries(CAPS)) {
    const n = read(f).length;
    assert.ok(n <= cap, `${f} ${n} > ${cap}`);
  }
  for (const k of Object.keys(manifest.files)) assert.equal(manifest.files[k].bytes, read(manifest.files[k].file).length, `${k} bytes`);
  const size = (f) => read(f).length;
  const light = size('bodies-lod1.glb') + size('anim.glb') + size('atlas-1k.webp') + size('manifest.json');
  const full = light + size('bodies-lod0.glb') + size('atlas-2k.webp') + size('normal-1k.webp');
  assert.ok(light <= 2.5 * 1024 * KB, `light ${light}`);
  assert.ok(full <= 5 * 1024 * KB, `full ${full}`);
  for (const f of ['atlas-1k.webp', 'atlas-2k.webp', 'normal-1k.webp']) {
    const b = read(f);
    assert.equal(b.toString('ascii', 0, 4) + b.toString('ascii', 8, 12), 'RIFFWEBP', f);
  }
});

test('licences: LICENSES.md is CC0 and lists every source asset and MakeHuman asset id', () => {
  const md = read('LICENSES.md').toString();
  assert.match(md, /CC0-1\.0/);
  assert.equal(manifest.licence, 'CC0-1.0');
  const ids = new Set(manifest.sources.map((s) => s.id));
  for (const s of manifest.sources) {
    assert.equal(s.licence, 'CC0-1.0');
    assert.ok(md.includes(`\`${s.id}\``), `LICENSES.md lists ${s.id}`);
    for (const a of s.makehumanAssets) assert.ok(md.includes(`\`${a}\``), `LICENSES.md lists ${a}`);
  }
  for (const v of manifest.variants) {
    for (const s of v.sources) assert.ok(ids.has(s), `${v.id} source ${s} has a licence row`);
    for (const o of v.outfit) assert.ok(v.sources.includes(`clothing_${o}`));
    assert.ok(v.sources.includes(`hair_${v.hair}`));
  }
  assert.ok(!/GPL/.test(md.replace(/CharacterCreator's program code is GPL-3\.0-or-later/, '')), 'only the code note mentions GPL');
});

// ---- small column-major matrix helpers
function rt(q, t) {
  const [x, y, z, w] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, t[0], t[1], t[2], 1];
}
function mul(a, b) {
  const m = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) m[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return m;
}
function worldMatrices(js) {
  const W = [];
  js.forEach((j, i) => { W[i] = j.parent < 0 ? rt(j.q, j.t) : mul(W[j.parent], rt(j.q, j.t)); });
  return W;
}
