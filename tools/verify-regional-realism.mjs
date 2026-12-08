import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {adapter, frames, launch, settings, url as candidate} from './browser.mjs';

const baseline = process.env.REGIONAL_BASELINE;
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/regional-realism');
const mode = process.env.VERIFY_RENDERER || 'swiftshader';
const software = mode === 'swiftshader';
const rounds = Number(process.env.REGIONAL_ROUNDS || 3);
const samples = Number(process.env.REGIONAL_FRAMES || 48);
const capturePreset = process.env.REGIONAL_CAPTURES || '';
const viewport = {width: 1280, height: 720};
const profiles = {
  low: {legacy: 'performance', scale: software ? .4 : .7, distance: 180, shadows: 0},
  medium: {legacy: 'balanced', scale: software ? .4 : .8, distance: software ? 180 : 250, shadows: 0},
  high: {legacy: 'balanced', scale: software ? .55 : 1, distance: software ? 180 : 265, shadows: Number(!software)},
  ultra: {legacy: 'cinematic', scale: software ? .7 : 1, distance: software ? 180 : 385, shadows: Number(!software)},
};
const selected = (process.env.REGIONAL_PRESETS || Object.keys(profiles).join(',')).split(',');
const streets = [
  {id: 'central-avenue', x: 10, z: 33, yaw: -Math.PI / 2, hour: 16.15},
  {id: 'east-residential', x: 587, z: 257, yaw: 0, hour: 16.15},
  {id: 'interstate-interchange', x: -1541.83, z: 599.57, yaw: Math.atan2(-12, -140), hour: 17.8},
];
assert.ok(baseline, 'Set REGIONAL_BASELINE to a production preview of origin/main');
assert.ok(Number.isInteger(rounds) && rounds > 0 && rounds <= 9);
assert.ok(Number.isInteger(samples) && samples >= 24 && samples <= 180);
assert.ok(selected.every(preset => Object.hasOwn(profiles, preset)));
await mkdir(output, {recursive: true});

function statistics(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    median: sorted[Math.ceil(values.length * .5) - 1],
    p95: sorted[Math.ceil(values.length * .95) - 1],
  };
}

function measure(page, count) {
  return page.evaluate(count => new Promise((done, fail) => {
    const intervals = [], draws = [], triangles = [];
    const read = window.__game.debug;
    let frame = read().frames, prior = 0, raf = 0;
    const timeout = setTimeout(() => {
      cancelAnimationFrame(raf);
      fail(new Error('Timed out collecting rendered frames'));
    }, 90000);
    function observe(timestamp) {
      const state = read();
      if (state.frames !== frame) {
        if (prior) {
          intervals.push(timestamp - prior);
          draws.push(state.draws);
          triangles.push(state.triangles);
        }
        prior = timestamp;
        frame = state.frames;
      }
      if (intervals.length < count) raf = requestAnimationFrame(observe);
      else {
        clearTimeout(timeout);
        done({intervals, draws, triangles});
      }
    }
    raf = requestAnimationFrame(observe);
  }), count);
}

async function stage(page, street) {
  await page.evaluate(({x, z, yaw, hour}) => {
    const game = window.__game;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    game.reset();
    // The same collision-checked ride and fixed review camera run on both revisions.
    game.landmarkView({eye: [x - sin * 6.25, 2.85, z - cos * 6.25],
      aim: [x + sin * 6, 1.52, z + cos * 6], hour});
    game.drive(x, z, yaw, 0);
    game.setHour(hour);
  }, street);
  await frames(page, 16);
  const scene = await page.evaluate(() => {
    const {draws, triangles, screen, vehicle, x, z, viewYaw, width, height, drawDistance, shadows, hour, speed} = window.__game.debug();
    return {draws, triangles, screen, vehicle, x, z, viewYaw, width, height, drawDistance, shadows, hour, speed,
      camera: window.__padProof().camera};
  });
  assert.equal(scene.screen, 'playing');
  assert.equal(scene.vehicle, 'Courier');
  assert.ok(Math.abs(scene.hour - street.hour) < .2 && Math.abs(scene.speed) < .2, JSON.stringify(scene));
  assert.ok(Math.hypot(scene.x - street.x, scene.z - street.z) < .65, JSON.stringify(scene));
  assert.ok(scene.draws > 0 && scene.triangles > 0, JSON.stringify(scene));
  assert.ok(Math.hypot(scene.camera.x - street.x + Math.sin(street.yaw) * 6.25,
    scene.camera.y - 2.85, scene.camera.z - street.z + Math.cos(street.yaw) * 6.25) < .002,
  `The view must match the specified camera: ${JSON.stringify(scene.camera)}`);
  return scene;
}

const browser = await launch(mode);
const results = {baseline, candidate, viewport, frames: samples, rounds, mode, adapter: '', presets: {}};
try {
  for (const preset of selected) {
    const profile = profiles[preset];
    const paired = results.presets[preset] = Object.fromEntries(streets.map(street => [street.id, {before: [], after: []}]));
    for (let round = 0; round < rounds; round++) {
      const order = round % 2 ? ['after', 'before'] : ['before', 'after'];
      for (const version of order) {
        const page = await browser.newPage({viewport, deviceScaleFactor: 1});
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        page.on('console', line => {if (line.type() === 'error') errors.push(line.text());});
        try {
          const target = version === 'before' ? baseline : candidate;
          const query = version === 'before' ? `&quality=${profile.legacy}` : software && preset === 'low' ? '' : `&quality=${preset}`;
          await page.goto(`${target}/?verify&padverify${query}`, {waitUntil: 'networkidle'});
          await page.getByRole('button', {name: 'Start new game'}).click();
          if (version === 'before') {
            const state = await page.evaluate(() => window.__game.debug());
            const changes = {};
            if (state.resolution !== profile.scale) changes.resolution = profile.scale;
            if (state.drawDistance !== profile.distance) changes.distance = profile.distance;
            if (Number(state.shadows) !== profile.shadows) changes.shadows = profile.shadows;
            if (Object.keys(changes).length) await settings(page, changes);
          }
          const selectedGraphics = await page.evaluate(() => {
            const {graphicsPreset, softwareRenderer} = window.__game.debug();
            return {graphicsPreset, softwareRenderer};
          });
          assert.equal(selectedGraphics.softwareRenderer, software);
          if (version === 'after') assert.equal(selectedGraphics.graphicsPreset, preset);
          const currentAdapter = await adapter(page);
          results.adapter ||= currentAdapter;
          assert.equal(currentAdapter, results.adapter);
          for (const street of streets) {
            const scene = await stage(page, street);
            assert.equal(scene.width, Math.floor(viewport.width * profile.scale));
            assert.equal(scene.height, Math.floor(viewport.height * profile.scale));
            assert.equal(scene.drawDistance, profile.distance);
            assert.equal(Number(scene.shadows), profile.shadows);
            const data = await measure(page, samples);
            if (!round && capturePreset === preset) {
              await page.locator('#world').screenshot({path: join(output, `${street.id}-${version}.png`),
                style: 'body > :not(#world) { visibility: hidden !important }'});
            }
            const record = {scene, frameMs: statistics(data.intervals), draws: statistics(data.draws), triangles: statistics(data.triangles)};
            paired[street.id][version].push(record);
            console.log(preset, round + 1, version, street.id, record.frameMs.median.toFixed(1), record.frameMs.p95.toFixed(1), record.draws.median);
          }
          assert.deepEqual(errors, [], `${preset} ${version} browser errors`);
        } finally {
          await page.close();
        }
      }
    }
    await writeFile(join(output, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
