import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export { ReplicaRadiance } from './src/core/replicaRadiance'; export { DataUtils, Vector3 } from 'three';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {ReplicaRadiance, DataUtils, Vector3} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

function readSky(probe, elevation, azimuth) {
  const {width, height, data} = probe.texture.image;
  const row = Math.floor((elevation / Math.PI + .5) * height);
  const col = Math.floor((azimuth / (Math.PI * 2) + .5) * width) % width;
  const index = (row * width + col) * 4;
  return Array.from(data.subarray(index, index + 3), value => DataUtils.fromHalfFloat(value));
}

test('the linear HDR atmosphere scatters blue overhead and forward light near the sun', () => {
  const probe = new ReplicaRadiance();
  const sun = new Vector3(Math.sqrt(.75), .5, 0);
  assert.equal(probe.update(sun, .15, 320, 1), true);
  const zenith = readSky(probe, 1.5, 0);
  const toward = readSky(probe, Math.PI / 6, 0);
  const away = readSky(probe, Math.PI / 6, Math.PI);
  assert.ok(zenith[2] > zenith[1] && zenith[1] > zenith[0], zenith);
  assert.ok(toward[0] > away[0] && toward[1] > away[1], {toward, away});
  assert.ok([...probe.texture.image.data].every(value => Number.isFinite(DataUtils.fromHalfFloat(value))));
});

test('probe refresh shares the same texture, throttles weather drift and reacts to a time cut', () => {
  const probe = new ReplicaRadiance();
  const day = new Vector3(Math.sqrt(.75), .5, 0);
  probe.update(day, .15, 320, 20);
  const version = probe.texture.version;
  const dayBlue = readSky(probe, 1.5, 0)[2];
  assert.equal(probe.update(day, .16, 326, 21), false);
  assert.equal(probe.texture.version, version);
  assert.equal(probe.update(new Vector3(0, -1, 0), .15, 320, 21), true);
  assert.equal(probe.texture.version, version + 1);
  const nightBlue = readSky(probe, 1.5, 0)[2];
  assert.ok(nightBlue > 0 && nightBlue < dayBlue * .20, {nightBlue, dayBlue});
});
