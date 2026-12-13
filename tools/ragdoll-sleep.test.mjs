// Round seven, plan step 3b: a ragdoll that has come to rest costs nothing until something
// moves it. The tumble is the round-six solver's, step for step; once still the solver is
// not stepped and the bones are not rewritten while the rig holds still; a car rolling
// into the lying person wakes the doll, which tumbles again and then settles back to sleep.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import * as THREE from 'three';

const load = async entry => {
  const bundle = await build({entryPoints: [entry], bundle: true, write: false, format: 'esm', external: ['three']});
  const code = bundle.outputFiles[0].text.replace(/from "three"/g, `from ${JSON.stringify(import.meta.resolve('three'))}`);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const R = await load('src/characters/ragdoll.ts');
const cues = await load('src/systems/impactCues.ts');

// The 23-bone stand-in from ragdoll.test.mjs.
const layout = [
  ['Root', null, [0, 0, 0]], ['pelvis', 'Root', [0, .98, 0]], ['spine_01', 'pelvis', [0, .093, 0]], ['spine_02', 'spine_01', [0, .07, 0]],
  ['spine_03', 'spine_02', [0, .062, 0]], ['neck_01', 'spine_03', [0, .3, .02]], ['head', 'neck_01', [0, .1, 0]],
  ['clavicle_l', 'spine_03', [.03, .2, 0]], ['upperarm_l', 'clavicle_l', [.15, 0, -.01]], ['lowerarm_l', 'upperarm_l', [0, -.27, 0]], ['hand_l', 'lowerarm_l', [0, -.26, .01]],
  ['clavicle_r', 'spine_03', [-.03, .2, 0]], ['upperarm_r', 'clavicle_r', [-.15, 0, -.01]], ['lowerarm_r', 'upperarm_r', [0, -.27, 0]], ['hand_r', 'lowerarm_r', [0, -.26, .01]],
  ['thigh_l', 'pelvis', [.11, -.02, 0]], ['calf_l', 'thigh_l', [0, -.44, .01]], ['foot_l', 'calf_l', [0, -.44, -.02]], ['ball_l', 'foot_l', [0, -.07, .13]],
  ['thigh_r', 'pelvis', [-.11, -.02, 0]], ['calf_r', 'thigh_r', [0, -.44, .01]], ['foot_r', 'calf_r', [0, -.44, -.02]], ['ball_r', 'foot_r', [0, -.07, .13]],
];
function fakeRig() {
  const group = new THREE.Group(), byName = {};
  const bones = layout.map(([name, parent, p]) => { const b = new THREE.Bone(); b.name = name; b.position.fromArray(p); byName[name] = b; if (parent) byName[parent].add(b); return b; });
  group.add(bones[0]);
  byName.thigh_l.rotation.x = -.3; byName.thigh_r.rotation.x = .25; byName.calf_r.rotation.x = .3;
  byName.lowerarm_l.rotation.x = -.25; byName.lowerarm_r.rotation.x = -.2;
  group.updateMatrixWorld(true);
  const pose = bones.map(b => [b.position.clone(), b.quaternion.clone()]);
  const mixer = {update() { bones.forEach((b, i) => { b.position.copy(pose[i][0]); b.quaternion.copy(pose[i][1]); }); }};
  return {group, bones, slot: 0, ragdoll: false, appearance: {variant: 3, idle: 0, scale: 1}, action: () => undefined, mixer};
}
const flat = {ground: () => 0, move: (x, y, z, toX, toZ) => ({x: toX, z: toZ})};
const person = () => ({x: 0, y: 0, z: 0, yaw: 0, variant: 3, stun: 0, streetFall: 0, pace: 0, stride: 0, crouch: false, impact: undefined, active: true});
const courier = speed => ({kind: 'Courier', x: 0, z: -2.175 + .25, yaw: 0, vx: 0, vz: speed, speed, bodyHeight: 0, active: true, occupied: true});
const hash = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };

/**
 * One strike on flat ground at 60 Hz. drive(f, t, car, run) moves the car each frame; extra
 * seconds of stun keep the person down for the wake test. Counts solver steps per doll phase.
 */
function run(speed, drive, {extraStun = 0, frames = 420} = {}) {
  const ped = person(), car = courier(speed), rig = fakeRig();
  const dolls = new R.Ragdolls({ground: () => 0, person: () => ped});
  const strength = cues.impactStrength(speed), hit = {x: 0, y: .5, z: 0, vx: 0, vz: speed, strength};
  ped.stun = 3;
  const body = new cues.StruckBody(ped, car, flat, hit);
  ped.impact = body; ped.stun = 3 + 1.4 * strength + extraStun;
  dolls.start(rig, hit); rig.ragdoll = true;
  const doll = dolls.dolls.get(rig), s = doll.solver;
  const step = s.step.bind(s); let steps = 0; s.step = (...a) => { steps++; return step(...a); };
  const out = {dolls, doll, body, rig, car, ped, frames: [], tumble: '', tumbleFrames: 0, stillAt: -1, limbSteps: 0};
  const limbStep = body.limbs.step.bind(body.limbs);
  body.limbs.step = (...a) => { out.limbSteps++; return limbStep(...a); };
  let t = 0;
  for (let f = 0; f < frames; f++) {
    t += 1 / 60;
    drive(f, t, car, out);
    car.z += car.vz / 60;
    if (ped.stun > 0) { ped.stun -= 1 / 60; body.advance(ped, 1 / 60); }
    rig.group.position.set(ped.x, ped.y, ped.z); rig.group.updateMatrixWorld(true);
    const before = steps, writes = rig.bones.map(b => b.quaternion.toArray().join()).join('|');
    const ok = dolls.step(rig, 1 / 60);
    if (doll.phase === 'tumble' && out.stillAt < 0) { out.tumble += [...s.pos].map(v => v.toFixed(9)).join(',') + ';'; out.tumbleFrames++; }
    else if (out.stillAt < 0) out.stillAt = f;
    out.frames.push({f, phase: doll.phase, body: body.phase, steps: steps - before,
      posed: rig.bones.map(b => b.quaternion.toArray().join()).join('|') !== writes});
    if (!ok) break;
  }
  out.tumble = hash(out.tumble);
  return out;
}
const brake = (f, t, car) => { if (t > .45) car.vz = Math.max(0, car.vz - 8 / 60); };
const firstCut = speed => (f, t, car) => { if (f === 0) car.vz *= .85; brake(f, t, car); };

test('the tumble is the round-six solver\'s, step for step, and ends at the same frame', () => {
  // Recorded on 0ff5a4a (before the rest sleep): hash of every solver point while tumbling.
  const before = {9: ['c2644d3c', 133], 12: ['9059a111', 144], 16: ['0695074a', 139]};
  for (const speed of [9, 12, 16]) {
    const r = run(speed, firstCut(speed));
    assert.equal(r.tumble, before[speed][0], `${speed} m/s tumble`);
    assert.equal(r.stillAt, before[speed][1], `${speed} m/s comes to rest`);
  }
  // The car keeps rolling into the body for a second: the push is unchanged too.
  const keep = run(12, (f, t, car) => { car.vz = Math.max(0, 12 - 7 * Math.max(0, t - 1)); });
  assert.equal(keep.tumble, 'e885dee3');
  assert.equal(keep.stillAt, 162);
});

test('a doll at rest is not stepped, and its bones are not rewritten while the body lies still', () => {
  for (const speed of [9, 12, 16]) {
    const r = run(speed, firstCut(speed));
    const still = r.frames.filter(x => x.phase === 'still');
    assert.ok(still.length > 10, `${speed} m/s: ${still.length} frames at rest`);
    // The frame that finds it calm still steps once (as before); none after it.
    assert.equal(still.slice(1).reduce((n, x) => n + x.steps, 0), 0, `${speed} m/s: solver steps at rest`);
    // The first still frame poses the bones; after that only a real change of the rig does.
    const rewrites = still.slice(1).filter(x => x.posed && x.body === 'rest').length;
    assert.ok(rewrites <= still.length * .25, `${speed} m/s: bones rewritten on ${rewrites} of ${still.length} still frames`);
    assert.equal(r.dolls.wakes, 0);
  }
});

test('a car rolling into the lying person wakes the doll; it is pushed, then sleeps again', () => {
  let rolled = -1;
  const r = run(12, (f, t, car, out) => {
    if (out.stillAt > 0 && f > out.stillAt + 20) { if (rolled < 0) rolled = f; car.vz = 3; }
    else if (f === 0) car.vz *= .85;
    else brake(f, t, car);
  }, {extraStun: 2, frames: 480});
  assert.ok(rolled > 0);
  assert.ok(r.dolls.wakes >= 1, 'woken');
  const after = r.frames.filter(x => x.f >= rolled);
  const woke = after.findIndex(x => x.phase === 'tumble');
  assert.ok(woke >= 0 && after[woke].steps > 0, 'the solver steps again once woken');
  const resettled = after.slice(woke).findIndex(x => x.phase === 'still');
  assert.ok(resettled > 0, 'and settles back to rest');
  const later = after.slice(woke + resettled).filter(x => x.phase === 'still');
  assert.equal(later.slice(1).reduce((n, x) => n + x.steps, 0), 0, 'no solver steps once back at rest');
});

test('the get-up still blends the rig back and finishes', () => {
  const r = run(12, firstCut(12));
  const order = [...new Set(r.frames.map(x => x.phase))];
  assert.deepEqual(order, ['tumble', 'still', 'blend']);
  assert.equal(r.dolls.active, 0, 'handed back to the clips');
  assert.equal(r.dolls.counters.finished, 1);
  assert.ok(R.SLEEP_DRIFT > 0 && R.SLEEP_DRIFT <= 1e-3);
});

test('Low\'s loose limbs are not stepped while a ragdoll draws the person, and take over if it lets go', () => {
  const r = run(12, firstCut(12), {frames: 40});
  const limbs = r.body.limbs;
  assert.equal(limbs.skip, true);
  // The strike frame's impact cue runs before the ragdoll takes the person; none after.
  assert.equal(r.limbSteps, 1, 'limb steps while the ragdoll draws the person');
  r.dolls.release(r.rig);
  assert.equal(limbs.skip, false);
  r.body.advance(r.ped, 1 / 60);
  assert.equal(r.limbSteps, 2, 'stepped again once released');
});
