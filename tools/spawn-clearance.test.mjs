import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const bundle = await build({entryPoints: ['src/world/spawnClearance.ts'], bundle: true, write: false, format: 'esm'});
const {boxCast, measureView, clearView, findClearPose, eyeFor, savedCameraFloor, clearChaseYaw} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const stand = () => 0;

// A street running along z with continuous 12 m tall buildings 1 m east of the walker and 20 m west of them.
const street = [[1, -200, 30, 200, 12], [-50, -200, -20, 200, 12]];

test('a walker standing 1 m off a wall is not a clear view; the middle of the street is', () => {
  const cast = boxCast(street);
  const wall = measureView(cast, 0, 0, 0, 0);
  assert.ok(wall.lateral < 2 && !clearView(wall), JSON.stringify(wall));
  const mid = measureView(cast, -9, 0, 0, 0);
  assert.ok(clearView(mid), JSON.stringify(mid));
});

test('a camera boom that would be inside a wall is rejected', () => {
  const cast = boxCast([[-20, -20, 20, -1.5, 12]]); // wall behind a walker facing +z
  const m = measureView(cast, 0, 0, 0, 0);
  assert.ok(m.boom < 1 && !clearView(m));
  const eye = eyeFor(0, 0, 0, 0);
  assert.ok(eye.z < -3 && eye.y > 2.5);
});

test('findClearPose keeps a clear pose untouched', () => {
  const result = findClearPose({x: -9, z: 0, yaw: 0}, {cast: boxCast(street), stand});
  assert.equal(result.adjusted, false);
  assert.equal(result.moved, 0);
  assert.equal(result.clear, true);
});

test('resuming keeps a usable saved pose beside a wall', () => {
  const cast = boxCast([[2.3, -200, 30, 200, 12]]);
  const pose = {x: 0, z: 0, yaw: 0};
  assert.equal(clearView(measureView(cast, 0, 0, 0, 0)), false);
  const result = findClearPose(pose, {cast, stand, keepUsable: true, maxMove: 6});
  assert.equal(result?.clear, true);
  assert.equal(result?.adjusted, false);
  assert.deepEqual({x:result.x,z:result.z,yaw:result.yaw},pose);
});

test('resuming does not search beyond its local placement allowance', () => {
  const pose = {x: 0, z: 0, yaw: 0};
  const options = {cast:boxCast([]), stand:(x,z) => Math.hypot(x,z)>2 ? 0 : undefined, keepUsable:true};
  assert.equal(findClearPose(pose, {...options,maxMove:2}),null);
  assert.equal(findClearPose(pose, {...options,maxMove:3})?.moved,3);
});

test('an obstruction nudge keeps the saved support below an overlapping deck', () => {
  const saved = {x:0,z:0,floor:7};
  const support = floor => [12,7].find(height => height <= (floor===undefined?Infinity:floor+.32));
  assert.equal(support(savedCameraFloor(saved,2,1)),7);
  assert.equal(support(savedCameraFloor(saved,20,10)),12);
});

test('a restored chase view keeps a clear heading or makes the smallest clear orbit change', () => {
  assert.equal(clearChaseYaw(1,() => true),1);
  assert.equal(clearChaseYaw(1,() => false),1);
  const step=Math.PI/12;
  const yaw=clearChaseYaw(1,candidate=>candidate<1-step*1.5||candidate>1+step*2.5);
  assert.ok(Math.abs(yaw-(1-2*step))<1e-9);
});

test('findClearPose moves a wall-hugging spawn to the nearest clear sidewalk and faces down the street', () => {
  const result = findClearPose({x: 0, z: 0, yaw: 0}, {cast: boxCast(street), stand});
  assert.equal(result.adjusted, true);
  assert.equal(result.clear, true);
  assert.ok(result.moved > 0 && result.moved <= 8, `moved ${result.moved}`);
  // Looking along the street (+z or -z), not into a wall.
  assert.ok(Math.abs(Math.sin(result.yaw)) < .35, `yaw ${result.yaw}`);
  assert.ok(result.metrics.median >= 14);
});

test('findClearPose turns a spawn that faces a wall toward open space without needing to move far', () => {
  const cast = boxCast([[-100, 4, 100, 30, 12]]); // wall 4 m ahead of a walker facing +z, open behind
  const result = findClearPose({x: 0, z: 0, yaw: 0}, {cast, stand});
  assert.equal(result.clear, true);
  assert.ok(Math.cos(result.yaw) < .5 || result.moved > 0);
});

test('unstandable ground is never chosen and a boxed-in start reports clear=false', () => {
  const cast = boxCast([[-3, -3, 3, 3, 12]].flatMap(b => [[-30, -30, 30, -3, 12], [-30, 3, 30, 30, 12], [-30, -30, -3, 30, 12], [3, -30, 30, 30, 12]]));
  const result = findClearPose({x: 0, z: 0, yaw: 0}, {cast, stand: (x, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? 0 : undefined)});
  assert.ok(result === null || result.clear === false);
  const blocked = findClearPose({x: 0, z: 0, yaw: 0}, {cast: boxCast(street), stand: () => undefined});
  assert.equal(blocked, null);
});

test('the allowed veto is honoured', () => {
  const result = findClearPose({x: 0, z: 0, yaw: 0}, {cast: boxCast(street), stand, allowed: x => x >= -3});
  assert.ok(result === null || result.x >= -3 - 1e-9);
});
