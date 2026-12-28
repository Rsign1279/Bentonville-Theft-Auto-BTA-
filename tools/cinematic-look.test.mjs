import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `export {CameraMotion, gradeFor, shutterSeconds} from './src/core/cinematicLook';
      export {PerspectiveCamera, Vector4} from 'three';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', write: false,
});
const {CameraMotion, gradeFor, shutterSeconds, PerspectiveCamera, Vector4} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

const rig = () => {
  const camera = new PerspectiveCamera(60, 16 / 9, .1, 900);
  camera.updateProjectionMatrix();
  return camera;
};

test('blur is absent on foot, grows with speed and adds for fast turns', () => {
  assert.equal(shutterSeconds(4, 0), 0);
  assert.ok(shutterSeconds(13, 0) > 0 && shutterSeconds(13, 0) < .005);
  assert.ok(shutterSeconds(45, 0) > shutterSeconds(25, 0) * 1.5);
  assert.ok(shutterSeconds(20, 2.8) > shutterSeconds(20, 0) + .01);
});

test('camera motion reprojects ahead points and ignores pauses, cuts and teleports', () => {
  const camera = rig(), motion = new CameraMotion();
  const at = (z, time, cut = false) => { camera.position.set(0, 2, z); return motion.update(camera, time, cut); };
  assert.equal(at(0, 1), false, 'the first pose has nothing to compare with');
  assert.equal(at(-.5, 1 + 1 / 60), true);
  // A point ahead and to the right sat nearer the centre of the earlier view.
  const now = new Vector4(3, 0, -10, 1).applyMatrix4(camera.projectionMatrix);
  const before = new Vector4(3, 0, -10, 1).applyMatrix4(motion.reprojection);
  assert.ok(before.x / before.w > 0 && before.x / before.w < now.x / now.w);
  assert.equal(at(-.5, 1 + 1 / 60), false, 'paused');
  assert.equal(at(-1, 1 + 2 / 60, true), false, 'cut');
  assert.equal(at(-500, 1 + 3 / 60), false, 'teleport');
});

test('each time of day and weather has its own bounded grade', () => {
  const noon = gradeFor(0, 0, 0), dusk = gradeFor(1, 0, 0), wet = gradeFor(0, 1, 0), dark = gradeFor(0, 0, 1);
  assert.ok(dusk.light[0] > noon.light[0] && dusk.light[2] < noon.light[2], 'golden hour warms highlights');
  assert.ok(wet.saturation < noon.saturation);
  assert.equal(dark.contrast, 0, 'night gets no added contrast');
  assert.ok(dark.lift > noon.lift, 'night shadows are lifted');
  for (const grade of [noon, dusk, wet, dark, gradeFor(9, -2, .5)]) {
    for (const value of [...grade.shadow, ...grade.light]) assert.ok(value > .85 && value < 1.15);
    assert.ok(grade.contrast <= .2 && grade.saturation <= 1.15);
  }
});
