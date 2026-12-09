import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Scene } from 'three';

const { outputFiles: [bundle] } = await build({
  entryPoints: ['src/world/vehicleBeams.ts'], bundle: true, write: false, format: 'esm',
});
const { VehicleBeams } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);

test('headlights use one ground mesh, fade with daylight and stop short of solid scenery', () => {
  const scene = new Scene(), pose = { x: 3, y: 1, z: 4, yaw: 0, kind: 'Courier' };
  let samples = 0, cast = 0;
  const beams = new VehicleBeams(scene, 3, (_x, z) => {
    samples++;
    return z * .1;
  }, () => {
    cast++;
    return .5;
  });
  const [mesh] = scene.children;
  assert.equal(scene.children.length, 1);
  assert.equal(mesh.layers.mask, 1 << 3);
  beams.update(pose, .2, 0);
  assert.equal(mesh.visible, false);
  assert.equal(samples, 0);
  beams.update(pose, 1, .8);
  assert.equal(mesh.visible, true);
  assert.equal(mesh.castShadow, false);
  assert.equal(mesh.material.uniforms.wetRoad.value, .8);
  assert.equal(samples, 45);
  assert.equal(cast, 3);
  assert.equal(mesh.geometry.index.count, 192);
  const points = mesh.geometry.attributes.position, last = points.count - 1;
  assert.ok(Math.abs(points.getZ(last) - 18.05) < .0001);
  assert.ok(Math.abs(points.getY(last) - ((pose.z + points.getZ(last)) * .1 - pose.y + .065)) < .0001);
  beams.update({...pose, x: 3.2}, 1, 0);
  assert.equal(samples, 45);
  assert.equal(mesh.position.x, 3.2);
  beams.update({...pose, x: 5}, 1, 0);
  assert.equal(samples, 90);
  beams.update(undefined, 1, 0);
  assert.equal(mesh.visible, false);
});
