import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { frames, launch, url as candidate } from './browser.mjs';

const baseline = process.env.REFINEMENT_BASELINE;
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/visual-refinement');
const rendererMode = process.env.VERIFY_RENDERER || 'swiftshader';
const profileNames = (process.env.REFINEMENT_PROFILES || 'default,ultra').split(',');
const rounds = Number(process.env.REFINEMENT_ROUNDS || 3);
const samples = Number(process.env.REFINEMENT_FRAMES ?? 32);
const capture = process.env.REFINEMENT_CAPTURES !== '0';
const viewportMatch = /^(\d{3,4})x(\d{3,4})$/.exec(process.env.REFINEMENT_VIEWPORT || '1280x720');
assert.ok(viewportMatch, 'REFINEMENT_VIEWPORT must look like 1280x720');
const viewport = { width: Number(viewportMatch[1]), height: Number(viewportMatch[2]) };
assert.ok(viewport.width >= 320 && viewport.width <= 1920 && viewport.height >= 180 && viewport.height <= 1080);
const scenes = [
  { id: 'bentonville-square', x: 10, z: 33, yaw: -Math.PI / 2, hour: 16.15 },
  { id: 'east-residential', x: 587, z: 257, yaw: 0, hour: 16.15 },
  { id: 'interstate-after-dark', x: -1541.83, z: 599.57, yaw: Math.atan2(-12, -140), hour: 21.7 },
];
const software = rendererMode === 'swiftshader';

assert.ok(baseline, 'Set REFINEMENT_BASELINE to the production preview of main and VERIFY_URL to the candidate');
assert.notEqual(new URL(baseline).origin, new URL(candidate).origin, 'Use separate baseline and candidate previews');
assert.ok(['swiftshader', 'hardware', 'headed'].includes(rendererMode));
assert.ok(profileNames.length === new Set(profileNames).size && profileNames.every(name => ['default', 'high', 'ultra'].includes(name)));
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 9);
assert.ok(samples === 0 ? capture : Number.isInteger(samples) && samples >= 24 && samples <= 180);
await mkdir(output, { recursive: true });

async function prepare(page, buildUrl, profile, forceEffects) {
  const errors = [];
  const origin = new URL(buildUrl).origin;
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', line => { if (line.type() === 'error') errors.push(line.text()); });
  page.on('request', request => {
    const target = new URL(request.url());
    if ((target.protocol === 'http:' || target.protocol === 'https:') && target.origin !== origin) {
      errors.push(`External request to ${target.origin}`);
    }
  });
  page.setDefaultTimeout(120000);
  if (forceEffects) {
    // Test-only classification override. SwiftShader still performs every WebGL operation.
    await page.addInitScript(() => {
      const original = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (parameter) {
        const value = original.call(this, parameter);
        if (parameter === 0x9246 && /SwiftShader/i.test(String(value))) {
          window.__btaBenchmarkRenderer = value;
          return 'Full-effects test classification';
        }
        return value;
      };
    });
  }
  const query = new URLSearchParams({ verify: '', padverify: '' });
  if (profile !== 'default') query.set('quality', profile);
  await page.goto(new URL(`/?${query}`, buildUrl).href, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Start new game' }).click();
  return errors;
}

async function stage(page, scene) {
  const { x, z, yaw, hour } = scene;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const eye = [x - sin * 6.25, 2.85, z - cos * 6.25];
  const aim = [x + sin * 6, 1.52, z + cos * 6];
  await page.evaluate(({ x, z, yaw, hour, eye, aim }) => {
    const game = window.__game;
    game.reset();
    game.landmarkView({ eye, aim, hour });
    game.drive(x, z, yaw, 0);
    game.setHour(hour);
  }, { x, z, yaw, hour, eye, aim });
  await frames(page, samples ? 16 : 8);
  const rendered = await page.evaluate(() => {
    const { graphicsPreset, softwareRenderer, adapter, drawDistance, shadows, width, height, resolution,
      autoResolution, screen, vehicle, x, z, hour, speed, viewYaw, draws, triangles } = window.__game.debug();
    const camera = window.__padProof().camera;
    return { graphicsPreset, softwareRenderer, adapter, actualAdapter: window.__btaBenchmarkRenderer || adapter,
      drawDistance, shadows, width, height, resolution, autoResolution, screen, vehicle, x, z, hour, speed,
      viewYaw, draws, triangles, camera: [camera.x, camera.y, camera.z] };
  });
  assert.equal(rendered.screen, 'playing');
  assert.equal(rendered.vehicle, 'Courier');
  assert.ok(rendered.draws > 0 && rendered.triangles > 0, JSON.stringify(rendered));
  assert.ok(Math.abs(rendered.hour - hour) < .2 && Math.abs(rendered.speed) < .2, JSON.stringify(rendered));
  assert.ok(Math.hypot(rendered.x - x, rendered.z - z) < .65, JSON.stringify(rendered));
  assert.ok(Math.hypot(...rendered.camera.map((coordinate, i) => coordinate - eye[i])) < .002, JSON.stringify(rendered));
  assert.equal(rendered.autoResolution, false);
  assert.equal(rendered.width, Math.floor(viewport.width * rendered.resolution));
  assert.equal(rendered.height, Math.floor(viewport.height * rendered.resolution));
  return rendered;
}

function assertProfile(scene, profile, forceEffects) {
  assert.equal(scene.softwareRenderer, software && !forceEffects);
  if (software) assert.match(scene.actualAdapter, /SwiftShader/i);
  if (forceEffects) assert.equal(scene.adapter, 'Full-effects test classification');
  if (profile !== 'default') assert.equal(scene.graphicsPreset, profile);
  if (profile === 'default' && software) {
    assert.equal(scene.graphicsPreset, 'low');
    assert.equal(scene.drawDistance, 180);
    assert.equal(scene.resolution, .4);
    assert.equal(scene.shadows, false);
  }
  if (profile === 'ultra') {
    assert.equal(scene.drawDistance, 385);
    assert.equal(scene.resolution, 1);
    assert.equal(scene.shadows, true);
  }
}

function measure(page) {
  return page.evaluate(count => new Promise((done, fail) => {
    const intervals = [], draws = [], triangles = [];
    const read = window.__game.debug;
    let frame = read().frames, last, raf;
    const timeout = setTimeout(() => {
      cancelAnimationFrame(raf);
      fail(new Error('Timed out collecting gameplay frames'));
    }, 150000);
    function observeFrame(time) {
      const current = read();
      if (current.frames !== frame) {
        if (last !== undefined) {
          intervals.push(time - last);
          draws.push(current.draws);
          triangles.push(current.triangles);
        }
        last = time;
        frame = current.frames;
      }
      if (intervals.length < count) raf = requestAnimationFrame(observeFrame);
      else {
        clearTimeout(timeout);
        done({ intervals, draws, triangles });
      }
    }
    raf = requestAnimationFrame(observeFrame);
  }), samples);
}

function statistics(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return { mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    median: sorted[Math.ceil(values.length * .5) - 1], p95: sorted[Math.ceil(values.length * .95) - 1] };
}

function matchSettings(before, after) {
  for (const key of ['graphicsPreset', 'softwareRenderer', 'actualAdapter', 'drawDistance', 'shadows', 'width', 'height', 'resolution']) {
    assert.equal(before[key], after[key], `Mismatched ${key} in paired scenes`);
  }
}

const result = { baseline, candidate, viewport, rendererMode, rounds, samples, profiles: {} };
const save = () => writeFile(join(output, 'results.json'), JSON.stringify(result, null, 2) + '\n');
const browser = await launch(rendererMode);
try {
  for (const profile of profileNames) {
    const forceEffects = software && profile !== 'default';
    const profileResult = { forcedEffectsOnSwiftShader: forceEffects, scenes: {} };
    result.profiles[profile] = profileResult;
    for (const { id } of scenes) profileResult.scenes[id] = { main: [], candidate: [] };
    for (let round = 0; round < rounds; round++) {
      const order = round % 2 ? [['candidate', candidate], ['main', baseline]] : [['main', baseline], ['candidate', candidate]];
      for (const [label, buildUrl] of order) {
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        try {
          const errors = await prepare(page, buildUrl, profile, forceEffects);
          for (const scene of scenes) {
            const rendered = await stage(page, scene);
            assertProfile(rendered, profile, forceEffects);
            const pair = profileResult.scenes[scene.id];
            const counterpart = pair[label === 'main' ? 'candidate' : 'main'][round];
            if (counterpart) matchSettings(counterpart.rendered, rendered);
            const raw = samples ? await measure(page) : undefined;
            if (round === 0 && capture) {
              // Restage after timed sampling so the gallery gets the same time, traffic and start pose.
              if (samples) await stage(page, scene);
              await page.locator('#world').screenshot({ path: join(output, `${profile}-${scene.id}-${label}.png`),
                style: 'body > :not(#world) { visibility: hidden !important }' });
            }
            assert.deepEqual(errors, [], `${profile} ${label} browser errors or external requests`);
            const summary = raw ? { frameMs: statistics(raw.intervals), drawnCalls: statistics(raw.draws),
              triangles: statistics(raw.triangles), raw } : {};
            pair[label].push({ rendered, ...summary });
            console.log(profile, round + 1, label, scene.id,
              raw ? `${summary.frameMs.mean.toFixed(1)} mean, ${summary.frameMs.p95.toFixed(1)} p95 ms` : 'captured',
              `${rendered.draws} calls, ${rendered.triangles} triangles`);
          }
        } finally {
          await page.close();
        }
      }
      await save();
    }
  }
} finally {
  await browser.close();
}
