import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/systems/regionalWeather'; export { Weather } from './src/systems/weather'; export * from './src/world/ozarkAtmosphere'; export { disableRoadMoistureMap, updateRoadMoistureMap } from './src/core/remasterRendering'; export { PerspectiveCamera, Scene, Vector3 } from 'three';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {RegionalWeather, ordinaryDaySeconds, regionalDaySeconds, readRegionalWeather, Weather, Scene, PerspectiveCamera,
  Vector3, ozarkSun, ozarkCrest, disableRoadMoistureMap, updateRoadMoistureMap} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

const valueAt = (weather, x, z, time, pavement) => weather.sample(x, z, pavement, time);

function peakTime(weather, x, z) {
  let peakRain = 0, peak = 0;
  for (let time = 0; time <= 385; time++) {
    const {rain} = valueAt(weather, x, z, time);
    if (rain > peakRain) {
      peakRain = rain;
      peak = time;
    }
  }
  return {peak, peakRain};
}

test('a front builds, crosses town from west to east, and clears into dry skies', () => {
  const weather = new RegionalWeather();
  const west = peakTime(weather, -430, 0);
  const east = peakTime(weather, 430, 0);
  assert.ok(west.peakRain >= .64 && east.peakRain >= .64);
  assert.ok(east.peak - west.peak > 35);

  const phases = new Set();
  for (let time = 0; time < 380; time++) phases.add(valueAt(weather, 0, 0, time).condition);
  for (const phase of ['Clear', 'Clouding over', 'Showers', 'Storm', 'Clearing']) assert.ok(phases.has(phase), phase);
  assert.ok(valueAt(weather, 0, 0, peakTime(weather, 0, 0).peak).windX > valueAt(weather, 0, 0, 0).windX);
});

test('pavement dries unevenly even when it has never been visited', () => {
  const weather = new RegionalWeather();
  const clearing = peakTime(weather, 0, 0).peak + 100;
  const sunny = valueAt(weather, 0, 0, clearing, 'sunny');
  const paved = valueAt(weather, 0, 0, clearing, 'ordinary');
  const shade = valueAt(weather, 0, 0, clearing, 'shaded');
  assert.equal(sunny.rain, 0);
  assert.ok(sunny.pavement < paved.pavement && paved.pavement < shade.pavement);
  assert.ok(shade.pavement > .22);
  assert.notEqual(valueAt(weather, 0, 0, clearing).pavement, valueAt(weather, 215, 45, clearing).pavement);
  weather.advance(clearing);
  assert.deepEqual(weather.sample(0, 0, 'shaded'), shade);
});

test('forcing forecasts across front cache boundaries never changes current conditions or leaves a seam', () => {
  const weather = new RegionalWeather();
  const snapshot = weather.snapshot();
  for (const x of [-2200, 0, 2180]) for (const z of [-1890, 2, 2390]) {
    for (const pavement of ['sunny', 'ordinary', 'shaded']) {
      for (const time of [0, 396]) {
        const before = valueAt(weather, x, z, time - .001, pavement);
        const after = valueAt(weather, x, z, time + .001, pavement);
        for (const key of ['pavement', 'rain', 'cloud', 'windX', 'windZ']) {
          assert.ok(Math.abs(after[key] - before[key]) < .002, key);
        }
      }
    }
  }
  assert.deepEqual(weather.snapshot(), snapshot);
});

test('the regional clock restores the same local outlook and ignores invalid saves', () => {
  const weather = new RegionalWeather(456744);
  weather.advance(1452.25);
  const state = weather.snapshot();
  const loaded = new RegionalWeather();
  assert.equal(loaded.restore(JSON.parse(JSON.stringify(state))), true);
  assert.deepEqual(loaded.sample(-415, -1490), weather.sample(-415, -1490));
  assert.deepEqual(loaded.sample(110, -315, 'shaded', 52), weather.sample(110, -315, 'shaded', 52));
  assert.notDeepEqual(loaded.sample(0, 0), new RegionalWeather().sample(0, 0));
  for (const bad of [null, {}, {...state, version: 3}, {...state, elapsed: -3}, {...state, seed: -4}, {...state, elapsed: Infinity}]) {
    assert.equal(readRegionalWeather(bad), null);
    assert.equal(loaded.restore(bad), false);
    assert.deepEqual(loaded.snapshot(), state);
  }
});

test('road moisture samples a fixed neighborhood and refreshes only when it moves or ages', () => {
  const sampled = [];
  const sample = (x, z) => {
    sampled.push([x, z]);
    return x < 0 ? .25 : .75;
  };
  try {
    updateRoadMoistureMap(0, 0, 0, 1, sample);
    assert.equal(sampled.length, 49);
    assert.deepEqual(sampled[0], [-120, -120]);
    assert.deepEqual(sampled.at(-1), [120, 120]);
    updateRoadMoistureMap(39, 9, .24, 1, sample);
    assert.equal(sampled.length, 49);
    updateRoadMoistureMap(41, 9, .3, 1, sample);
    assert.equal(sampled.length, 98);
    assert.deepEqual(sampled[49], [-80, -120]);
    updateRoadMoistureMap(44, 11, .85, 1, sample);
    assert.equal(sampled.length, 147);
  } finally {
    disableRoadMoistureMap();
  }
});

test('baseline rain fixture and clock retain the original readings with Regional weather available', () => {
  const nothing = () => {};
  const context = new Proxy({}, {
    get: (_, property) => {
      if (property === 'createRadialGradient') return () => ({addColorStop: nothing});
      if (property === 'getImageData') return (_, __, w, h) => ({data: new Uint8ClampedArray(w * h * 4)});
      return nothing;
    },
  });
  const originalDocument = globalThis.document;
  globalThis.document = {createElement: () => ({getContext: () => context})};
  try {
    const weather = new Weather(new Scene(), 1), camera = new PerspectiveCamera();
    assert.equal(weather.regionalWeatherEnabled, false);
    weather.update(33, 0, 0);
    assert.ok(Math.abs(weather.hour - 17.15) < 1e-10);
    assert.equal(weather.regionalReading, null);
    assert.deepEqual(weather.windAt(-411,-1490), {x: 0, z: 0});

    assert.ok(regionalDaySeconds > ordinaryDaySeconds * 2);
    weather.setRegionalWeather(true);
    weather.update(20, 0, 0);
    const hour = weather.hour;
    weather.update(90, 0, 0);
    assert.ok(Math.abs(weather.hour - hour - 1) < 1e-10);
    assert.notEqual(weather.regionalReading, null);
    const wind = weather.forecastAt(-411,-1490);
    assert.deepEqual(weather.windAt(-411,-1490), {x: wind.windX, z: wind.windZ});

    weather.captureRain(0, 0);
    camera.updateMatrixWorld();
    weather.prepareFrame(camera, 'cinematic', false, true, 0);
    assert.equal(weather.wet, 1);
    assert.equal(weather.rainSegments, 288);
    assert.equal(weather.regionalReading, null);
    assert.equal(weather.regionalWeatherEnabled, true);
    assert.deepEqual(weather.windAt(-411,-1490), {x: 0, z: 0});

    weather.resetRegionalWeather();
    weather.update(20, 0, 0);
    weather.prepareFrame(camera, 'cinematic', false, true, 0);
    assert.equal(weather.rainSegments, 0);
    assert.equal(weather.regionalReading.condition, 'Clear');
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('Ozark sun follows a unit-length east-to-west arc south of the zenith', () => {
  const morning = new Vector3(), midday = new Vector3(), evening = new Vector3(), midnight = new Vector3();
  ozarkSun(8, morning);
  ozarkSun(12, midday);
  ozarkSun(16, evening);
  ozarkSun(0, midnight);
  for (const direction of [morning, midday, evening, midnight]) assert.ok(Math.abs(direction.length() - 1) < 1e-12);
  assert.ok(morning.x > .8 && evening.x < -.8);
  assert.ok(midday.y > .85 && midday.z > .4 && Math.abs(midday.x) < 1e-12);
  assert.ok(midnight.y < -.7);
});

test('Lapped distance bands wrap around the camera and stay inside the sampled horizon', () => {
  for (let layer = 0; layer < 3; layer++) {
    assert.ok(Math.abs(ozarkCrest(0, layer) - ozarkCrest(1, layer)) < 1e-9);
    const crest = Array.from({length: 1024}, (_, index) => ozarkCrest(index / 1024, layer));
    assert.ok(Math.min(...crest) > 111 && Math.max(...crest) < 140);
    assert.ok(Math.max(...crest) - Math.min(...crest) > 6);
  }
});
