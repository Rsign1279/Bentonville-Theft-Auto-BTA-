import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {PerspectiveCamera} from 'three';

const load = async entry => {
  const bundle = await build({entryPoints: [entry], bundle: true, write: false, format: 'esm', external: ['three']});
  // three stays external so the test and the module share one copy.
  const code = bundle.outputFiles[0].text.replace(/from "three"/g, `from ${JSON.stringify(import.meta.resolve('three'))}`);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const cues = await load('src/systems/impactCues.ts');
const {FollowCamera, IMPULSE_MAX_OFFSET, IMPULSE_MAX_ROLL, IMPULSE_MAX_FOV} = await load('src/core/followCamera.ts');
const {Peds} = await load('src/systems/peds.ts');
const {RoadGraph} = await load('src/world/roadGraph.ts');

const flat = {ground: () => 0, move: (x, y, z, toX, toZ) => ({x: toX, z: toZ})};
const person = (variant = 3) => ({x: 0, y: 0, z: 0, yaw: Math.PI / 2, variant, stun: 0, streetFall: 0, pace: 0, stride: 0, crouch: false, impact: undefined});
const courier = speed => ({kind: 'Courier', x: 0, z: -2.2, yaw: 0, vx: 0, vz: speed, speed, bodyHeight: 0, active: true, occupied: true});

/** Strikes a person at `speed` m/s; the car brakes at 8 m/s² after a 15 % loss, like a driver who reacts. */
function throwPerson(speed, world = flat, {offset = 0, brake = 8} = {}) {
  const ped = person(), car = courier(speed);
  car.x = offset;
  const strength = cues.impactStrength(speed);
  const contacts = [];
  const body = new cues.StruckBody(ped, car, world, {x: 0, y: .5, z: 0, vx: 0, vz: speed, strength}, (kind, x, y, z, s) => contacts.push({kind, s}));
  ped.impact = body; ped.stun = 3 + 1.4 * strength;
  car.vz *= .85;
  const track = [];
  for (let t = 0; ped.stun > 0 && t < 8; t += 1 / 60) {
    car.vz = Math.max(0, car.vz - brake / 60); car.z += car.vz / 60;
    ped.stun -= 1 / 60; body.advance(ped, 1 / 60);
    track.push({x: ped.x, z: ped.z, y: body.y, lift: body.lift, roll: body.roll, pitch: body.pitch, spin: body.spin, phase: body.phase});
  }
  return {ped, body, track, contacts};
}

test('impact strength and hit-stop scale with speed and skip gentle nudges', () => {
  assert.equal(cues.impactStrength(3.5), .15);
  assert.equal(cues.impactStrength(30), 1);
  assert.ok(cues.impactStrength(12) > cues.impactStrength(8));
  assert.equal(cues.hitStopSeconds(5), 0);
  assert.ok(Math.abs(cues.hitStopSeconds(5.01) - .06) < 1e-3);
  assert.ok(Math.abs(cues.hitStopSeconds(40) - .11) < 1e-9);
  assert.ok(cues.hitStopSeconds(12) > .06 && cues.hitStopSeconds(12) < .11);
});

test('the hood, windscreen and roof profile follows the body style', () => {
  const shape = cues.carShape('Courier');
  assert.ok(Math.abs(cues.carTop(shape, 0) - 1.54) < 1e-9, 'roof');
  assert.ok(Math.abs(cues.carTop(shape, 1.5) - .99) < .13, 'hood');
  assert.ok(cues.carTop(shape, .75) > cues.carTop(shape, 1.5) && cues.carTop(shape, .75) < 1.54, 'windscreen rises');
  assert.ok(cues.carTop(shape, 0, .95) < 1.1, 'cabin is narrower than the body');
  assert.ok(cues.carTop(cues.carShape('Bike'), 0) < 1);
});

test('a slow nudge knocks a person down a short way; a fast hit throws them far and high', () => {
  const slow = throwPerson(4.5), medium = throwPerson(9), fast = throwPerson(19.5);
  for (const {ped, body, track} of [slow, medium, fast]) {
    assert.ok(track.every(s => [s.x, s.z, s.y, s.lift, s.roll, s.pitch, s.spin].every(Number.isFinite)), 'finite pose');
    assert.equal(ped.impact, undefined, 'the person stands up when the stun ends');
    assert.equal(ped.crouch, false);
    assert.equal(body.phase, 'done');
    assert.ok(track.some(s => s.phase === 'rest'), 'lies still before getting up');
    assert.ok(track.some(s => s.phase === 'getup'));
  }
  assert.ok(slow.body.travel > .8 && slow.body.travel < 4, `slow travel ${slow.body.travel}`);
  assert.ok(slow.body.apex < .2, `slow apex ${slow.body.apex}`);
  assert.ok(medium.body.travel > 4 && medium.body.travel < 11, `medium travel ${medium.body.travel}`);
  assert.ok(fast.body.travel > 12 && fast.body.travel < 30, `fast travel ${fast.body.travel}`);
  assert.ok(fast.body.apex > .8 && fast.body.apex < 2.6, `fast apex ${fast.body.apex}`);
  assert.ok(fast.body.maxFlight > .6, 'airborne at speed');
  assert.ok(fast.contacts.some(c => c.kind === 'car'), 'rides onto the vehicle');
  assert.ok(fast.contacts.some(c => c.kind === 'ground'), 'lands');
  // The body rotates through the throw (a tumble, not a slide on its feet).
  const turned = Math.max(...fast.track.map(s => Math.abs(s.roll + 1.15) + Math.abs(s.pitch)));
  assert.ok(turned > 1.2);
});

test('a struck body lies flat on the road at rest and never sinks into it', () => {
  const {track} = throwPerson(12);
  const resting = track.filter(s => s.phase === 'rest');
  assert.ok(resting.length > 5);
  // Lying: the drawn root sits near the ground and the body is close to horizontal.
  for (const s of resting.slice(-3)) assert.ok(Math.abs(Math.abs(s.roll + 1.15) - Math.PI / 2) < .35 || Math.abs(Math.abs(s.pitch) - Math.PI / 2) < .35);
  assert.ok(track.every(s => s.y > .1), 'centre of mass stays above the road');
});

test('walls stop a thrown body and off-centre strikes throw it wide', () => {
  const wall = {ground: () => 0, move: (x, y, z, toX, toZ) => ({x: toX, z: Math.min(toZ, 3)})};
  const {track, contacts} = throwPerson(16, wall);
  assert.ok(track.every(s => s.z <= 3 + 1.1), 'the root never passes the wall by more than a body length');
  assert.ok(contacts.some(c => c.kind === 'wall'));
  const wide = throwPerson(9, flat, {offset: .75});
  assert.ok(wide.ped.x < -.2, `thrown toward the open side: ${wide.ped.x}`);
});

test('a driver who keeps going sheds the body: over the roof at speed, off the side or swept aside when slow', () => {
  const inside = (track, car) => track.filter(s => Math.abs(s.x - s.carX) < .9 && Math.abs(s.z - s.carZ) < 2 && s.y < .7).length;
  for (const speed of [4.5, 9, 13, 19.5]) {
    const ped = person(), car = courier(speed), track = [];
    const body = new cues.StruckBody(ped, car, flat, {x: 0, y: .5, z: 0, vx: 0, vz: speed, strength: cues.impactStrength(speed)});
    ped.impact = body; ped.stun = 3 + 1.4 * cues.impactStrength(speed); car.vz *= .85;
    let lastOnCar = 0;
    for (let t = 0; ped.stun > 0 && t < 8; t += 1 / 60) {
      car.z += car.vz / 60; ped.stun -= 1 / 60; body.advance(ped, 1 / 60);
      const u = body.z - car.z;
      if (Math.abs(u) < 2.2 && Math.abs(body.x - car.x) < 1 && body.y > 1) lastOnCar = t;
      track.push({x: body.x, z: body.z, y: body.y, carX: car.x, carZ: car.z});
    }
    assert.ok(lastOnCar < 1.4, `${speed} m/s: carried for ${lastOnCar.toFixed(2)} s`);
    assert.ok(inside(track) < 24, `${speed} m/s: ${inside(track)} frames inside the moving car`);
    assert.equal(body.phase, 'done');
  }
});

function context(overrides = {}) {
  const calls = {impulses: [], sounds: [], rumble: [], ragdoll: []};
  const budget = {tier: 0, impactParticles: 0};
  const ctx = {
    scene: {add() {}, remove() {}}, renderer: {}, budget, baseUrl: '/',
    ground: () => 0, reducedMotion: () => false, online: () => false,
    moveActor: (x, y, z, toX, toY, toZ) => ({x: toX, z: toZ}),
    camera: {impulse: (dx, dz, s) => calls.impulses.push(s)},
    audio: {impact: (s, kind, gain) => { calls.sounds.push({s, kind, gain}); return true; }},
    pad: {impact: (s, r) => calls.rumble.push(r)},
    skinned: () => ({impact: (key, hit) => { calls.ragdoll.push(hit); return false; }, stats: () => ({ragdolls: 0})}),
    ...overrides,
  };
  return {ctx, calls};
}

test('hit-stop: only above 5 m/s, never online or under reduced motion, with a cooldown', () => {
  const {ctx, calls} = context();
  const impact = new cues.ImpactCues(ctx);
  impact.frame(1 / 60, new PerspectiveCamera());
  impact.pedHit(person(), courier(4.8));
  assert.equal(impact.timeScale, 1, 'no hit-stop for a nudge');
  impact.pedHit(person(), courier(12));
  assert.equal(impact.timeScale, cues.HIT_STOP_SCALE);
  const length = cues.hitStopSeconds(12);
  let held = 0;
  while (impact.timeScale < 1 && held < 1) { impact.update(1 / 240); held += 1 / 240; }
  assert.ok(Math.abs(held - length) < 1 / 120, `held ${held}`);
  impact.pedHit(person(), courier(12));
  assert.equal(impact.timeScale, 1, 'cooldown');
  for (let i = 0; i < 40; i++) impact.update(1 / 60);
  impact.pedHit(person(), courier(12));
  assert.equal(impact.timeScale, cues.HIT_STOP_SCALE, 'after the cooldown');
  assert.equal(impact.stats().hitStops, 2);
  assert.ok(calls.impulses.length >= 3 && calls.sounds.length >= 4 && calls.ragdoll.length === 4);
  assert.deepEqual(calls.rumble.slice(0, 1), ['traffic'], 'the driver feels the hit');

  const online = new cues.ImpactCues(context({online: () => true}).ctx);
  online.pedHit(person(), courier(15));
  assert.equal(online.timeScale, 1);
  const calm = context({reducedMotion: () => true});
  const reduced = new cues.ImpactCues(calm.ctx);
  reduced.pedHit(person(), courier(15));
  reduced.crash(20, 'wall');
  reduced.playerHit(courier(15));
  assert.equal(reduced.timeScale, 1);
  assert.equal(calm.calls.impulses.length, 0, 'no camera motion under reduced motion');
  assert.ok(calm.calls.sounds.length >= 3, 'sound still plays');
});

test('crashes and the player being hit give camera, sound and rumble without a hit-stop', () => {
  const {ctx, calls} = context();
  const impact = new cues.ImpactCues(ctx);
  impact.crash(18, 'wall');
  impact.crash(18.5, 'wall');
  assert.equal(calls.sounds.filter(s => s.kind === 'wall').length, 1, 'grinding along a wall does not re-trigger');
  impact.playerHit(courier(10));
  impact.playerHit(courier(10));
  assert.equal(calls.sounds.filter(s => s.kind === 'body').length, 1, 'repeated player contacts are one hit');
  assert.equal(impact.timeScale, 1);
  assert.equal(calls.impulses.length, 2);
  assert.ok(calls.rumble.includes('traffic'));
  const stats = impact.stats();
  assert.deepEqual(Object.keys(stats).slice(0, 5), ['timeScale', 'hitStops', 'cameraImpulses', 'particles', 'ragdolls']);
  assert.equal(stats.particles, 0);
  assert.equal(stats.particleCapacity, 0, 'Low budget: no particle system');
});

test('the camera impulse is bounded, springs back, and is off under reduced motion and in fixed shots', () => {
  const camera = new PerspectiveCamera(59, 16 / 9);
  const follow = new FollowCamera(camera);
  const parked = {x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, crouch: 0, headBob: 0};
  const clear = () => 1;
  follow.update(parked, 0, .19, 'Courier', false, false, true, 1 / 60, clear);
  const rest = camera.position.clone(), restUp = camera.up.clone();
  follow.impulse(1, 0, 1);
  let peak = 0, peakFov = 0, peakRoll = 0;
  for (let i = 0; i < 90; i++) {
    follow.update(parked, 0, .19, 'Courier', false, false, false, 1 / 60, clear);
    peak = Math.max(peak, camera.position.distanceTo(rest));
    peakFov = Math.max(peakFov, camera.fov - 59);
    const up = camera.up.clone().applyQuaternion(camera.quaternion);
    peakRoll = Math.max(peakRoll, Math.abs(Math.atan2(up.x, up.y)));
  }
  assert.ok(peak > .08 && peak <= IMPULSE_MAX_OFFSET + .04, `peak offset ${peak}`);
  assert.ok(peakFov > .5 && peakFov <= IMPULSE_MAX_FOV + 1e-9, `fov kick ${peakFov}`);
  assert.ok(peakRoll > 0 && peakRoll <= IMPULSE_MAX_ROLL + .02, `roll ${peakRoll}`);
  assert.ok(camera.position.distanceTo(rest) < .01, 'springs back');
  assert.ok(Math.abs(camera.fov - 59) < .02, 'field of view returns');
  assert.equal(follow.shaking, false);
  follow.impulse(0, 1, 1);
  follow.update(parked, 0, .19, 'Courier', false, false, false, 1 / 60, clear, true);
  assert.ok(camera.position.distanceTo(rest) < 1e-6 && camera.fov === 59, 'reduced motion: no shake');
  follow.impulse(0, 1, 1);
  follow.fixed([0, 2, -3], [0, 1, 0]);
  assert.equal(camera.fov, 59);
  assert.equal(follow.shaking, false, 'fixed shots drop the impulse');
  void restUp;
});

test('street walkers move with their struck body while the stun lasts', () => {
  const peds = new Peds(new RoadGraph());
  for (const ped of peds.list) ped.active = false;
  const ped = peds.list[0];
  Object.assign(ped, {x: 1, z: 1, active: true});
  let advanced = 0;
  ped.stun = .5;
  ped.impact = {lift: 0, roll: 0, pitch: 0, spin: 0, advance(p, dt) { advanced++; p.x += dt; }};
  for (let i = 0; i < 6; i++) peds.update(1 / 60, 0, 0, 16);
  assert.equal(advanced, 6);
  assert.ok(ped.x > 1.09);
  // A plain impact pose (no advance) is left alone, as before.
  ped.impact = {lift: 0, roll: 0, pitch: 0, spin: 0};
  peds.update(1 / 60, 0, 0, 16);
});

test('impact particle sprites are round: the alphaMap fades in the green channel three reads', async () => {
  const {Scene} = await import('three');
  const {ImpactParticles} = await load('src/world/impactParticles.ts');
  const particles = new ImpactParticles(new Scene(), 8, () => 0);
  const map = particles.mesh.material.alphaMap;
  const {data, width, height} = map.image;
  const green = (x, y) => data[(y * width + x) * 4 + 1];
  assert.ok(green(width >> 1, height >> 1) > 200, 'centre is opaque');
  assert.equal(green(0, 0), 0, 'corner is clear, so the card is not a square');
  assert.ok(green(0, height >> 1) < 8, 'edge is clear');
});
