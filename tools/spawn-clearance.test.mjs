import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const bundle = await build({entryPoints: ['src/world/spawnClearance.ts'], bundle: true, write: false, format: 'esm'});
const {boxCast, measureView, clearView, findClearPose, eyeFor} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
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
