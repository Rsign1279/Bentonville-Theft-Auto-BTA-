// Package C2: verlet ragdolls for struck skinned people (src/characters/ragdoll.ts).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import * as THREE from 'three';

const load = async entry => {
  const bundle = await build({entryPoints: [entry], bundle: true, write: false, format: 'esm', external: ['three']});
  // three stays external so the test and the module share one copy.
  const code = bundle.outputFiles[0].text.replace(/from "three"/g, `from ${JSON.stringify(import.meta.resolve('three'))}`);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const R = await load('src/characters/ragdoll.ts');
const cues = await load('src/systems/impactCues.ts');

// A 23-bone stand-in for a baked character, mid-stride, with the same joint names and parents.
const layout = [
  ['Root', null, [0, 0, 0]], ['pelvis', 'Root', [0, .98, 0]], ['spine_01', 'pelvis', [0, .093, 0]], ['spine_02', 'spine_01', [0, .07, 0]],
  ['spine_03', 'spine_02', [0, .062, 0]], ['neck_01', 'spine_03', [0, .3, .02]], ['head', 'neck_01', [0, .1, 0]],
  ['clavicle_l', 'spine_03', [.03, .2, 0]], ['upperarm_l', 'clavicle_l', [.15, 0, -.01]], ['lowerarm_l', 'upperarm_l', [0, -.27, 0]], ['hand_l', 'lowerarm_l', [0, -.26, .01]],
  ['clavicle_r', 'spine_03', [-.03, .2, 0]], ['upperarm_r', 'clavicle_r', [-.15, 0, -.01]], ['lowerarm_r', 'upperarm_r', [0, -.27, 0]], ['hand_r', 'lowerarm_r', [0, -.26, .01]],
  ['thigh_l', 'pelvis', [.11, -.02, 0]], ['calf_l', 'thigh_l', [0, -.44, .01]], ['foot_l', 'calf_l', [0, -.44, -.02]], ['ball_l', 'foot_l', [0, -.07, .13]],
  ['thigh_r', 'pelvis', [-.11, -.02, 0]], ['calf_r', 'thigh_r', [0, -.44, .01]], ['foot_r', 'calf_r', [0, -.44, -.02]], ['ball_r', 'foot_r', [0, -.07, .13]],
];
function fakeRig(x = 0, z = 0, yaw = 0, slot = 0) {
  const group = new THREE.Group(), byName = {};
  const bones = layout.map(([name, parent, p]) => { const b = new THREE.Bone(); b.name = name; b.position.fromArray(p); byName[name] = b; if (parent) byName[parent].add(b); return b; });
  group.add(bones[0]); group.position.set(x, 0, z); group.rotation.set(0, yaw, 0);
  byName.thigh_l.rotation.x = -.3; byName.thigh_r.rotation.x = .25; byName.calf_r.rotation.x = .3;
  byName.lowerarm_l.rotation.x = -.25; byName.lowerarm_r.rotation.x = -.2;
  group.updateMatrixWorld(true);
  // Stand-in for the clips: sampling puts every bone back to the standing pose.
  const pose = bones.map(b => [b.position.clone(), b.quaternion.clone()]);
  const mixer = {update() { bones.forEach((b, i) => { b.position.copy(pose[i][0]); b.quaternion.copy(pose[i][1]); }); }};
  return {group, bones, slot, ragdoll: false, appearance: {variant: 3, idle: 0, scale: 1}, action: () => undefined, mixer};
}
const flat = {ground: () => 0, move: (x, y, z, toX, toZ) => ({x: toX, z: toZ})};
const person = () => ({x: 0, y: 0, z: 0, yaw: 0, variant: 3, stun: 0, streetFall: 0, pace: 0, stride: 0, crouch: false, impact: undefined, active: true});
const courier = speed => ({kind: 'Courier', x: 0, z: -2.175 + .25, yaw: 0, vx: 0, vz: speed, speed, bodyHeight: 0, active: true, occupied: true});
const finite = arr => [...arr].every(Number.isFinite);

/** A struck person through the C1 body and the ragdoll, frame by frame as the game runs them (60 Hz). */
function strike(speed, {react = .45, frames = 60 * 7, freezeFrames = 0, every = 1, keep = false, rootUnkeyed = false} = {}) {
  const ped = person(), car = courier(speed), rig = fakeRig();
  if (rootUnkeyed) {
    // Like the baked clips: the root's position is keyed, its rotation is not.
    const update = rig.mixer.update, root = rig.bones[0];
    rig.mixer.update = () => { const kept = root.quaternion.clone(); update(); root.quaternion.copy(kept); };
  }
  const dolls = new R.Ragdolls({ground: () => 0, person: () => ped});
  const strength = cues.impactStrength(speed), hit = {x: 0, y: .5, z: 0, vx: 0, vz: speed, strength};
  ped.stun = 3;
  const body = new cues.StruckBody(ped, car, flat, hit);
  ped.impact = body; ped.stun = 3 + 1.4 * strength;
  assert.ok(dolls.start(rig, hit)); rig.ragdoll = true;
  if (!keep) car.vz *= .85;
  const doll = dolls.dolls.get(rig), s = doll.solver;
  const track = [];
  let t = 0, done = false;
  for (let f = 0; f < frames && !done; f++) {
    t += 1 / 60;
    const frozen = f < freezeFrames;
    if (!frozen) {
      if (keep) car.vz = Math.max(0, speed - 7 * Math.max(0, t - 1));
      else if (t > react) car.vz = Math.max(0, car.vz - 8 / 60);
      car.z += car.vz / 60;
      if (ped.stun > 0) { ped.stun -= 1 / 60; body.advance(ped, 1 / 60); }
    }
    // Rendered frames every `every` ticks (a slow renderer): the ragdoll steps by the whole frame.
    if ((f + 1) % every) continue;
    rig.group.position.set(ped.x, ped.y, ped.z); rig.group.updateMatrixWorld(true);
    if (!dolls.step(rig, every / 60)) { rig.ragdoll = false; done = true; }
    const c = s.centre([0, 0, 0]);
    track.push({t, phase: doll.phase, stretch: s.stretch(), sink: s.sink(), y: [...s.pos].filter((_, i) => i % 3 === 1),
      pts: Float64Array.from(s.pos), centre: c, body: {x: body.x, y: body.y, z: body.z, phase: body.phase}, car: {z: car.z},
      bonesFinite: rig.bones.every(b => finite(b.quaternion.toArray()) && finite(b.position.toArray()))});
  }
  return {ped, rig, dolls, track, done, solver: s};
}

test('a standing body dropped on flat ground settles without stretching, sinking or creeping', () => {
  const s = new R.RagdollSolver(), rig = fakeRig();
  const pts = new Float64Array(R.POINT_COUNT * 3), V = new THREE.Vector3();
  R.POINTS.forEach(([, bone], i) => { rig.bones.find(b => b.name === bone).getWorldPosition(V); V.toArray(pts, i * 3); });
  pts[R.P.head * 3 + 1] += .08;
  s.init(pts, new Float64Array(R.POINT_COUNT * 3));
  let worst = 0, sink = 0, rested = null;
  for (let f = 0; f < 600; f++) {
    s.step(1 / 60, () => 0, null);
    worst = Math.max(worst, s.stretch()); sink = Math.max(sink, s.sink());
    assert.ok(finite(s.pos), 'finite');
    if (rested === null && s.calm > .25) rested = f / 60;
  }
  assert.ok(worst < .02, `bones keep their length (worst ${worst.toFixed(3)} m)`);
  assert.ok(sink < .02, `no point sinks into the ground (${sink.toFixed(3)} m)`);
  assert.ok(rested !== null && rested < 3, `comes to rest (${rested})`);
  assert.ok(s.maxSpeed < .05, `lies still after 10 s (${s.maxSpeed})`);
  const pelvis = s.pos[R.P.pelvis * 3 + 1];
  assert.ok(pelvis < .35, `ends lying down (pelvis ${pelvis.toFixed(2)} m)`);
  const before = Float64Array.from(s.pos);
  for (let f = 0; f < 120; f++) s.step(1 / 60, () => 0, null);
  assert.ok(Math.max(...before.map((v, i) => Math.abs(v - s.pos[i]))) < .005, 'no jitter or creep while lying');
});

test('the launch follows the car: shins at its speed, the head at three quarters, the hips kicked up', () => {
  const pts = new Float64Array(R.POINT_COUNT * 3);
  pts[R.P.ankleL * 3 + 1] = .1; pts[R.P.pelvis * 3 + 1] = .98; pts[R.P.head * 3 + 1] = 1.7;
  const out = R.launchVelocities(pts, 0, {vx: 0, vz: 12}, .5, 7, new Float64Array(R.POINT_COUNT * 3));
  assert.ok(Math.abs(out[R.P.ankleL * 3 + 2] - 12) < 1e-9);
  assert.ok(out[R.P.head * 3 + 2] >= .75 * 12 - 1 && out[R.P.head * 3 + 2] <= 12, `head ${out[R.P.head * 3 + 2]}`);
  assert.ok(out[R.P.pelvis * 3 + 1] > out[R.P.head * 3 + 1], 'the hood edge lifts the hips most');
  assert.ok(out[R.P.pelvis * 3 + 1] > .5, 'upward kick');
});

for (const speed of [5, 9, 12, 16, 20]) {
  test(`a ${speed} m/s strike: stable, bounded, lands, lies down, gets up where it lies`, () => {
    const {track, done, dolls, rig} = strike(speed);
    assert.ok(done, 'ends when the stun ends');
    assert.equal(dolls.active, 0);
    assert.equal(dolls.counters.finished, 1);
    let landed = null;
    for (const f of track) {
      assert.ok(finite(f.pts) && f.bonesFinite, `finite at ${f.t.toFixed(2)}`);
      assert.ok(f.stretch < .03, `bones keep length at ${f.t.toFixed(2)}: ${f.stretch.toFixed(3)}`);
      assert.ok(f.sink < .03, `no sinking at ${f.t.toFixed(2)}: ${f.sink.toFixed(3)}`);
      assert.ok(Math.max(...f.y) < 4.5, `bounded height at ${f.t.toFixed(2)}`);
      const gap = Math.hypot(f.centre[0] - f.body.x, f.centre[2] - f.body.z);
      assert.ok(gap < 9, `ragdoll stays near the impact body at ${f.t.toFixed(2)}: ${gap.toFixed(2)} m`);
      if (landed === null && f.t > .5 && f.centre[1] < .3) landed = f.t;
    }
    assert.ok(landed !== null && landed < 2.6, `on the ground by ${landed}`);
    const blend = track.find(f => f.phase === 'blend');
    assert.ok(blend.t - landed > .5, `lies down ${(blend.t - landed).toFixed(2)} s before getting up`);
    assert.ok(blend.centre[1] < .45, `lying when the get-up starts (centre ${blend.centre[1].toFixed(2)} m)`);
    // The person stands up where the ragdoll lies (the impact body followed it).
    const gap = Math.hypot(blend.centre[0] - blend.body.x, blend.centre[2] - blend.body.z);
    assert.ok(gap < 1, `get-up spot within ${gap.toFixed(2)} m of the ragdoll`);
    // Lying still: once still, the points do not move.
    const still = track.filter(f => f.phase === 'still');
    if (still.length > 1) {
      const a = still[0].pts, b = still[still.length - 1].pts;
      assert.ok(Math.max(...a.map((v, i) => Math.abs(v - b[i]))) < 1e-9, 'no jitter while lying still');
    }
    // Back on its feet in the standing pose at the end.
    const pelvis = rig.bones[1].getWorldPosition(new THREE.Vector3());
    assert.ok(pelvis.y > .9, `stands up (pelvis ${pelvis.y.toFixed(2)})`);
  });
}

test('faster strikes throw the body higher, and from 12 m/s it goes up over the hood', () => {
  const peak = speed => Math.max(...strike(speed).track.map(f => f.centre[1]));
  const slow = peak(5), mid = peak(12), fast = peak(20);
  assert.ok(slow < mid && mid < fast, `${slow.toFixed(2)} < ${mid.toFixed(2)} < ${fast.toFixed(2)}`);
  const hood = cues.carTop(cues.carShape('Courier'), 1.8);
  assert.ok(mid > hood, `12 m/s: centre of mass above the hood (${mid.toFixed(2)} > ${hood.toFixed(2)})`);
});

test('the throw does not depend on the frame rate: 4 fps throws like 60 fps', () => {
  // ?verify's hit hook: the car keeps 12 m/s for a second through the person, then brakes.
  for (const speed of [9, 12]) {
    const peak = every => Math.max(...strike(speed, {every, keep: true}).track.map(f => f.centre[1]));
    const smooth = peak(1);
    for (const every of [4, 6, 15]) {
      const slow = peak(every);
      assert.ok(Math.abs(slow - smooth) < .3, `${speed} m/s, a frame every ${every} ticks: peak ${slow.toFixed(2)} m vs ${smooth.toFixed(2)} m at 60 fps`);
    }
  }
});

test('at 9-16 m/s the legs fold limp: no straight leg held up over the hood, no splits', () => {
  const V = i => f => new THREE.Vector3(f.pts[i * 3], f.pts[i * 3 + 1], f.pts[i * 3 + 2]);
  const legs = ['L', 'R'].map(s => ({hip: V(R.P[`hip${s}`]), knee: V(R.P[`knee${s}`]), ankle: V(R.P[`ankle${s}`])}));
  for (const speed of [9, 12, 16]) {
    const {track} = strike(speed);
    let stiff = 0, spread = 0;
    for (const f of track.filter(f => f.t < 1.6)) {
      const thighs = legs.map(l => l.knee(f).sub(l.hip(f)));
      spread = Math.max(spread, thighs[0].angleTo(thighs[1]) * 180 / Math.PI);
      // A leg counts as stiff when the knee is within 25 degrees of straight and the thigh points 35 degrees or more up.
      const up = legs.some((l, i) => {
        const shin = l.ankle(f).sub(l.knee(f)), knee = 180 - thighs[i].angleTo(shin) * 180 / Math.PI;
        return knee > 155 && Math.asin(thighs[i].y / thighs[i].length()) * 180 / Math.PI > 35;
      });
      if (up) stiff += 1 / 60;
    }
    assert.ok(stiff < .3, `${speed} m/s: a straight leg stays raised ${stiff.toFixed(2)} s`);
    assert.ok(spread < 75, `${speed} m/s: thighs at most ${spread.toFixed(0)} degrees apart`);
  }
});

test('the car box pushes the body out early on: no point stays deep inside the shell', () => {
  const shape = cues.carShape('Courier');
  const {track} = strike(12);
  for (const f of track.filter(f => f.t > .05 && f.t < .4)) {
    for (let i = 0; i < R.POINT_COUNT; i++) {
      const u = f.pts[i * 3 + 2] - f.car.z, y = f.pts[i * 3 + 1], w = f.pts[i * 3];
      if (Math.abs(u) > shape.length / 2 - .1 || Math.abs(w) > shape.width / 2 - .1 || y < .4) continue;
      assert.ok(y > cues.carTop(shape, u, w) - .12, `point ${R.POINTS[i][0]} inside the car at ${f.t.toFixed(2)}`);
    }
  }
});

test('a hit-stop freezes the ragdoll with the world', () => {
  const {track} = strike(12, {frames: 8, freezeFrames: 8});
  const moved = Math.max(...track[track.length - 1].pts.map((v, i) => Math.abs(v - track[0].pts[i])));
  assert.ok(moved < .4, `at most a step ahead while the simulation is stopped (${moved.toFixed(2)} m)`);
});

test('release hands the rig back at once and the pooled state is reused', () => {
  const ped = person(), rig = fakeRig();
  const dolls = new R.Ragdolls({ground: () => 0, person: () => ped});
  ped.stun = 3; ped.impact = {x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, age: 0, phase: 'tumble', standYaw: 0, vehicle: null};
  assert.ok(dolls.start(rig, {x: 0, y: .5, z: 0, vx: 0, vz: 10, strength: .4}));
  assert.equal(dolls.active, 1);
  assert.ok(dolls.step(rig, 1 / 60));
  dolls.release(rig);
  assert.equal(dolls.active, 0);
  assert.equal(dolls.step(rig, 1 / 60), false, 'a released rig is not stepped');
  assert.ok(dolls.start(rig, {x: 0, y: .5, z: 0, vx: 0, vz: 10, strength: .4}));
  assert.equal(dolls.active, 1);
  assert.deepEqual(dolls.counters, {started: 2, finished: 0, released: 1});
  // Without a struck body (not a street person) the ragdoll hands back to the clips straight away.
  const other = fakeRig(), lone = new R.Ragdolls({ground: () => 0, person: () => undefined});
  assert.ok(lone.start(other, {x: 0, y: .5, z: 0, vx: 0, vz: 10, strength: .4}));
  assert.equal(lone.step(other, 1 / 60), false);
  assert.equal(lone.active, 0);
});

test('release puts the rig back in its start pose (the clips never key the root rotation)', () => {
  const ped = person(), rig = fakeRig();
  const before = rig.bones.map(b => [b.position.clone(), b.quaternion.clone()]);
  const dolls = new R.Ragdolls({ground: () => 0, person: () => ped});
  ped.stun = 3; ped.impact = {x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, age: 0, phase: 'tumble', standYaw: 0, vehicle: null};
  assert.ok(dolls.start(rig, {x: 0, y: .5, z: 0, vx: 0, vz: 10, strength: .4}));
  for (let f = 0; f < 40; f++) { ped.impact.age += 1 / 60; dolls.step(rig, 1 / 60); }
  assert.ok(rig.bones[0].quaternion.angleTo(before[0][1]) > .3, 'the ragdoll turned the root');
  dolls.release(rig);
  rig.bones.forEach((b, i) => {
    assert.ok(b.quaternion.angleTo(before[i][1]) < 1e-6, `${b.name} rotation restored`);
  });
  assert.ok(rig.bones[0].position.distanceTo(before[0][0]) < 1e-9, 'root position restored');
});

test('the get-up stands the person up although the clips never key the root rotation', () => {
  const {rig, done} = strike(12, {rootUnkeyed: true});
  assert.ok(done, 'the ragdoll hands back');
  const at = name => rig.bones.find(b => b.name === name).getWorldPosition(new THREE.Vector3());
  rig.group.updateMatrixWorld(true);
  const rise = at('head').y - at('pelvis').y;
  assert.ok(rise > .45, `head ${rise.toFixed(2)} m above the pelvis after the get-up (standing, not lying)`);
});

test('wiring: characters attach the ragdoll, the budget caps it, get-up crouches keep the rig', () => {
  const index = readFileSync('src/characters/index.ts', 'utf8');
  assert.match(index, /actors\.setRagdoll\(createRagdolls\(/);
  assert.match(index, /ragdoll\.active>=this\.budget\.characters\.ragdolls/);
  assert.match(index, /if\(ped\.crouch&&!tumbling\)return false;/);
  const impact = readFileSync('src/systems/impactCues.ts', 'utf8');
  assert.match(impact, /ped\.impact=body;\s*\/\/[^\n]*\n\s*this\.context\.skinned\(\)\?\.impact\(ped,event\);/, 'the ragdoll starts once the body exists');
  // Low never loads the characters chunk, so it never loads the ragdoll.
  assert.doesNotMatch(readFileSync('src/game.ts', 'utf8'), /characters\/ragdoll/);
});
