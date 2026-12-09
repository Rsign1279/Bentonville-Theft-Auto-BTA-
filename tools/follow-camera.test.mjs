import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {PerspectiveCamera} from 'three';

const bundle = await build({entryPoints: ['src/core/followCamera.ts'], bundle: true, write: false, format: 'esm'});
const {FollowCamera} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const parked = {x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, crouch: 0, headBob: 0};
const clear = () => 1;

test('the chase camera frames the car from a low eye and eases to its wider driving field of view', () => {
  const camera = new PerspectiveCamera(59, 16 / 9);
  const follow = new FollowCamera(camera);
  follow.update(parked, 0, .19, 'Courier', false, false, true, 1 / 60, clear);
  assert.ok(camera.position.y > 2.2 && camera.position.y < 2.8);
  assert.ok(camera.position.z < -5.9 && camera.position.z > -6.3);
  assert.equal(camera.fov, 59);
  const projection = camera.projectionMatrix.elements[5];
  const driving = {...parked, speed: 37};
  follow.update(driving, .5, .19, 'Courier', false, false, false, 1 / 60, clear);
  assert.ok(camera.position.x < 0 && camera.position.x > -1);
  assert.ok(camera.fov > 59 && camera.fov < 61);
  assert.ok(camera.projectionMatrix.elements[5] < projection);
  for (let frame = 0; frame < 120; frame++) {
    follow.update(driving, .5, .19, 'Courier', false, false, false, 1 / 60, clear);
  }
  assert.equal(camera.fov, 66);
  follow.fixed([0, 2, -3], [0, 1, 0]);
  assert.equal(camera.fov, 59);
});

test('the chase camera retracts immediately and reduced motion leaves field of view fixed', () => {
  const camera = new PerspectiveCamera(59, 16 / 9);
  const follow = new FollowCamera(camera);
  const driving = {...parked, speed: 34};
  follow.update(driving, 0, .19, 'Courier', false, false, true, 1 / 60, clear);
  const free = camera.position.z;
  follow.update(driving, 0, .19, 'Courier', false, false, false, 1 / 60, () => .25, true);
  assert.ok(Math.abs(camera.position.z - free * .25) < .001);
  assert.equal(camera.fov, 59);
  follow.update(driving, 0, .19, 'Courier', false, false, false, 1 / 60, clear);
  assert.ok(camera.position.z < free * .25 && camera.position.z > free * .4);
  follow.update(driving, 0, .19, 'Courier', true, false, true, 1 / 60, clear);
  assert.equal(camera.fov, 59);
});

test('chase framing follows grades and leaves a lower rear view for sports cars', () => {
  const eye = new PerspectiveCamera(59, 16 / 9);
  const follow = new FollowCamera(eye);
  const climbing = {...parked, pitch: -.12, speed: 24};
  follow.update(climbing, 0, .19, 'Courier', false, false, true, 1 / 60, clear);
  const regularHeight = eye.position.y, incline = eye.getWorldDirection(eye.up.clone()).y;
  follow.update(climbing, 0, .19, 'Courier', false, false, true, 1 / 60, clear, true);
  assert.ok(incline > eye.getWorldDirection(eye.up.clone()).y);
  follow.update(climbing, 0, .19, 'GT', false, false, true, 1 / 60, clear);
  assert.ok(regularHeight - eye.position.y > .09);
  follow.update(climbing, Math.PI, .19, 'GT', false, false, true, 1 / 60, clear);
  assert.ok(eye.position.z > 6);
});
