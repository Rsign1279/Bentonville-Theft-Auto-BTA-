import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { Loop } from './src/core/loop';
      export { STEP } from './src/core/time';
      export { FollowCamera } from './src/core/followCamera';
      export { RenderMotion } from './src/core/renderMotion';
      export { SpatialHash } from './src/core/spatial';
      export { Player } from './src/entities/player';
      export { readSave } from './src/systems/save';
      export { PerspectiveCamera } from 'three';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { Loop, STEP, FollowCamera, RenderMotion, SpatialHash, Player, readSave, PerspectiveCamera } =
  await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));

function simulate(hz) {
  const player = new Player();
  const grid = new SpatialHash([{x: -5, z: 33, w: 1, d: 4}]);
  const camera = new PerspectiveCamera();
  const follow = new FollowCamera(camera);
  const clip = (x, z, endX, endZ) => grid.castCircle(x, z, endX, endZ, .19);
  let next, ticks = 0, first = true;
  const oldRAF = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = callback => { next = callback; };
  try {
    new Loop(dt => {
      ticks++;
      const keys = ticks < 79 ? ['KeyW'] : ticks < 181 ? ['KeyW', 'KeyD'] : [];
      player.walk(dt, {
        down: key => keys.includes(key),
        pad: { scheme: 'keyboard' },
      }, -Math.PI / 2);
      const hit = grid.moveCircle(player.previousX, player.previousZ, player.x, player.z, .31);
      player.x = hit.x;
      player.z = hit.z;
      player.finishWalk(dt);
    }, (dt, alpha) => {
      assert.ok(alpha >= 0 && alpha < 1);
      const root = player.renderPose(alpha);
      follow.update({ ...root, pitch: 0, roll: 0, speed: 0 }, -Math.PI / 2, .19, '', false, false, first, dt, clip);
      assert.ok(camera.position.toArray().every(Number.isFinite));
      first = false;
    }).start();
    for (let frame = 0; frame <= hz * 4; frame++) next(frame / hz * 1000);
    return { ticks, x: player.x, z: player.z, speed: player.speed };
  } finally {
    globalThis.requestAnimationFrame = oldRAF;
  }
}

test('30, 60 and 144 Hz rendering produce the same on-foot outcome', () => {
  const reference = simulate(60);
  assert.equal(reference.ticks, 241);
  assert.deepEqual(simulate(30), reference);
  assert.deepEqual(simulate(144), reference);
  assert.equal(reference.speed, 0);
});

test('the camera contracts at a wall, then extends with time-based damping', () => {
  const grid = new SpatialHash([{ x: 0, z: -2, w: 2, d: .25 }]);
  const camera = new PerspectiveCamera();
  const follow = new FollowCamera(camera);
  const subject = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, crouch: 0, headBob: 0 };
  const wall = (x, z, endX, endZ) => grid.castCircle(x, z, endX, endZ, .19);
  follow.update(subject, 0, .19, '', false, false, true, STEP, wall);
  const constrained = camera.position.z;
  assert.ok(constrained > -1.7 && constrained < -1.5);
  // A wall disappearing from the cast is equivalent to turning clear of its edge.
  const clear = () => 1;
  follow.update(subject, 0, .19, '', false, false, false, STEP, clear);
  const extended = camera.position.z;
  assert.ok(extended < constrained && extended > -2);
  for (let i = 0; i < 100; i++) follow.update(subject, 0, .19, '', false, false, false, STEP, clear);
  assert.ok(camera.position.z < -3.4);
});

test('draw poses interpolate across the yaw wrap and snap discontinuous respawns', () => {
  const actor = { x: 0, z: 0, yaw: Math.PI - .04, active: true };
  const renders = new RenderMotion();
  renders.capture(actor);
  actor.x = 2;
  actor.yaw = -Math.PI + .04;
  const between = renders.sample(actor, .5);
  assert.equal(between.x, 1);
  assert.ok(Math.abs(Math.abs(between.yaw) - Math.PI) < 1e-8);
  actor.x = -100;
  assert.equal(renders.sample(actor, .5).x, -100);
});

test('a sprint cannot tunnel through thin scenery and a glancing hit preserves tangent motion', () => {
  const grid = new SpatialHash([{ x: 0, z: 0, w: .02, d: 6 }]);
  const straight = grid.moveCircle(-1, 0, 1, 0, .31);
  assert.ok(straight.hit);
  assert.ok(straight.x < -.32 && straight.x > -.322);
  const glancing = grid.moveCircle(-1, -1, 1, 1, .31);
  assert.ok(glancing.hit);
  assert.ok(glancing.x < -.32);
  assert.ok(glancing.z > .997);
});

test('Continue rejects impossible coordinates and still accepts v1 interior poses', () => {
  const fixture = { version: 1, x: 6391.4, z: 6212.5, yaw: 0, cash: 225, health: 100, hour: 14, stars: 0, activities: { interior: 'museum' } };
  let value = JSON.stringify(fixture);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => key === 'ozark-after-hours.slot.1' ? value : null },
  });
  try {
    assert.deepEqual(readSave(), { ...fixture, vehicle: null });
    value = JSON.stringify({ ...fixture, x: 1e308 });
    assert.equal(readSave(), null);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});

test('abrupt turns and sprint stops keep stance feet fixed and leg reach bounded', () => {
  const modes = ['', 'AltLeft', 'ShiftLeft'];
  const turns = ['KeyD', 'KeyS', ''];
  const swingLimits = { '': .23, AltLeft: .145, ShiftLeft: .35 };
  let samples = 0;
  for (const mode of modes) for (const turn of turns) {
    // Walk into the maneuver at different points in the stance and swing cycles.
    for (let offset = 0; offset < 55; offset += 4) {
      const player = new Player();
      let direction = 'KeyW', modifier = mode;
      const input = { down: key => key === direction || key === modifier, pad: { scheme: 'keyboard' } };
      for (let i = 0; i < 350; i++) {
        if (i === 140 + offset) direction = turn;
        if (i === 230 + offset) direction = modifier = '';
        const wasPlanted = player.gait.feet.map(foot => !foot.stepping && !foot.settle && foot.y === 0);
        const oldPelvis = player.gait.current.hips;
        player.walk(STEP, input, 0);
        player.finishWalk(STEP);
        const pelvisChange = Math.abs(player.gait.current.hips - oldPelvis);
        assert.ok(pelvisChange < .1, `single frame pelvis change ${pelvisChange.toFixed(3)} m`);
        const rightX = Math.cos(player.yaw), rightZ = -Math.sin(player.yaw);
        for (const [side, foot] of player.gait.feet.entries()) {
          const lateral = (side * 2 - 1) * .113;
          const reach = Math.hypot(foot.x - player.x - lateral * rightX, foot.z - player.z - lateral * rightZ);
          assert.ok(reach < .76, `hip-to-foot reach ${reach.toFixed(3)} m`);
          const movement = Math.hypot(foot.x - foot.lastX, foot.z - foot.lastZ);
          assert.ok(movement < swingLimits[mode], `single step update ${movement.toFixed(3)} m`);
          if (wasPlanted[side] && !foot.stepping && !foot.settle && foot.y === 0) {
            assert.equal(movement, 0);
            ++samples;
          }
        }
      }
      assert.equal(player.speed, 0);
      for (const foot of player.gait.feet) {
        assert.ok(Math.hypot(foot.x - player.x, foot.z - player.z) < .19);
        assert.equal(foot.y, 0);
      }
    }
  }
  assert.ok(samples > 30_000);
});

test('steady gaits keep human cadence and walking has a double-support phase', () => {
  const modes = [
    ['AltLeft', 132, 156, false],
    ['', 189, 216, true],
    ['ShiftLeft', 231, 270, true],
  ];
  for (const [modifier, minimum, maximum, flight] of modes) {
    const player = new Player();
    const input = { down: key => key === 'KeyW' || key === modifier, pad: { scheme: 'keyboard' } };
    let contacts = 0;
    let doubleSupport = 0;
    let flightSteps = 0;
    for (let i = 0; i < 1300; i++) {
      const swinging = player.gait.feet.map(foot => foot.stepping);
      player.walk(STEP, input, 0);
      player.finishWalk(STEP);
      if (i < 100) continue;
      const feet = player.gait.feet;
      contacts += feet.filter((foot, side) => swinging[side] && !foot.stepping).length;
      if (feet.every(foot => !foot.stepping)) doubleSupport++;
      if (feet.every(foot => foot.stepping)) flightSteps++;
    }
    const cadence = contacts * 3;
    assert.ok(cadence >= minimum && cadence <= maximum, `cadence ${cadence} steps/min`);
    if (flight) assert.ok(flightSteps > 150);
    else {
      assert.ok(doubleSupport > 180);
      assert.equal(flightSteps, 0);
    }
  }
});

test('rolled heels and toes remain in contact with the authored walking surface', () => {
  const player = new Player();
  const floor = (_x, z) => z > 35.5 && z < 38.4 ? .12 : 0;
  player.setGroundSampler(floor);
  const keys = new Set(['KeyW', 'AltLeft']);
  const input = { down: key => keys.has(key), pad: { scheme: 'keyboard' } };
  const soles = [];
  const models = {
    at() {},
    segment() {},
    part(_shape, _x, y, _z, _w, height, length, color, pitch) {
      if (color === 0x695f50) soles.push({ y, height, length, pitch });
    },
  };
  let heels = 0;
  let toes = 0;
  let curbContacts = 0;
  for (let i = 0; i < 410; i++) {
    if (i === 280) keys.clear();
    player.walk(STEP, input, 0);
    player.finishWalk(STEP);
    soles.length = 0;
    player.draw(models);
    const root = player.renderPose(1);
    for (const [side, sole] of soles.entries()) {
      const foot = player.gait.feet[side];
      if (foot.stepping || foot.y !== 0) continue;
      const edge = Math.sign(sole.pitch) * sole.length / 2;
      const contactY = root.y + sole.y - Math.cos(sole.pitch) * sole.height / 2 - Math.sin(sole.pitch) * edge;
      assert.ok(Math.abs(contactY - foot.ground) < .002, 'sole rolls about the current contact edge');
      assert.ok(contactY + .002 >= floor(foot.x, foot.z), 'curb edge does not intersect a planted shoe');
      if (sole.pitch < -.025) heels++;
      if (sole.pitch > .025) toes++;
      if (foot.ground > .1) curbContacts++;
    }
  }
  assert.ok(heels > 10 && toes > 10 && curbContacts > 80);
});
