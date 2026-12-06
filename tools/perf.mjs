import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { adapter, frames, launch, observe, start, url } from './browser.mjs';

const dir = resolve(process.env.OUTPUT_DIR || 'artifacts');
await mkdir(dir, { recursive: true });
const mode = process.env.VERIFY_RENDERER || 'hardware';
const software = mode === 'swiftshader';
const viewport = {
  width: Number(process.env.VIEW_WIDTH || 1920),
  height: Number(process.env.VIEW_HEIGHT || 1080),
};
const report = { target: url, mode, viewport: [viewport.width, viewport.height], presets: {} };
const presets = {
  performance: { resolution: .7, shadows: false, distance: 180, minimumFps: 60 },
  balanced: { resolution: 1, shadows: true, distance: 265, minimumFps: 60 },
  cinematic: { resolution: 1, shadows: true, distance: 385, minimumFps: 45 },
};
const selected = (process.env.PERF_PRESETS || (software ? 'performance' : 'performance,balanced,cinematic')).split(',');

const frameBudget = 480;
const softwareSeconds = 8;
const pursuitWindow = 2;
const pursuitWarmup = .25;

function capture(page, { pursuit, maxFrames, maxSeconds }) {
  return page.evaluate(({ pursuit, maxFrames, maxSeconds, warmup }) => new Promise((done, fail) => {
    const game = window.__game;
    if (pursuit) game.stress();
    const intervals = [];
    const started = game.clock();
    let before, samplingStart, previous;
    let frame;
    const timeout = setTimeout(() => {
      cancelAnimationFrame(frame);
      fail(new Error('Timed out collecting frame intervals'));
    }, 180000);

    function record(now) {
      const simulation = game.clock();
      if (before === undefined && simulation - started + 1e-8 >= warmup) {
        before = game.debug();
        samplingStart = simulation;
        previous = now;
      } else if (before !== undefined) {
        intervals.push(now - previous);
        previous = now;
        const seconds = simulation - samplingStart;
        if (intervals.length >= maxFrames || seconds + 1e-8 >= maxSeconds) {
          clearTimeout(timeout);
          done({ intervals, seconds, before, after: game.debug() });
          return;
        }
      }
      frame = requestAnimationFrame(record);
    }

    frame = requestAnimationFrame(record);
  }), { pursuit, maxFrames, maxSeconds, warmup: pursuit ? pursuitWarmup : 0 });
}

function validatePursuit(before, after) {
  assert.ok(
    before.screen === 'playing' && before.inVehicle && before.wet > .95 && before.night > .95 &&
      before.stars === 2 && before.police >= 2 && before.nearbyTraffic >= 9,
    `Invalid pursuit start: ${JSON.stringify(before)}`,
  );
  assert.ok(
    after.screen === 'playing' && after.inVehicle && after.wet > .95 && after.night > .95 &&
      after.stars >= 2 && after.police >= 2 && after.nearbyTraffic >= 8 && after.odometer > before.odometer,
    `Pursuit left its workload: ${JSON.stringify(after)}`,
  );
}

let browser;
try {
  assert.ok(Number.isInteger(viewport.width) && viewport.width > 0 && Number.isInteger(viewport.height) && viewport.height > 0, 'Viewport dimensions must be positive integers');
  browser = await launch(mode);
  for (const quality of selected) {
    const preset = presets[quality];
    assert.ok(preset, `Unknown preset ${quality}`);
    const expected = software ? { resolution: .4, shadows: false, distance: 180 } : preset;
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    if (software) page.setDefaultTimeout(180000);
    const observer = observe(page);
    const entry = report.presets[quality] = { scenes: {} };
    try {
      await start(page, `?verify&quality=${quality}`);
      report.adapter = await adapter(page);
      if (!software) {
        if (process.platform === 'win32') assert.match(report.adapter, /Direct3D11/i, 'Windows hardware probe requires a D3D11 adapter');
        assert.doesNotMatch(report.adapter, /SwiftShader|Microsoft Basic|WARP|llvmpipe|softpipe|software|swrast/i, 'Hardware probe requires a hardware adapter');
      }
      const pin = s => {
        assert.equal(s.quality, quality);
        assert.equal(s.width, Math.floor(viewport.width * expected.resolution));
        assert.equal(s.height, Math.floor(viewport.height * expected.resolution));
        assert.equal(s.resolution, expected.resolution);
        assert.equal(s.shadows, expected.shadows);
        assert.equal(s.drawDistance, expected.distance);
        assert.equal(s.autoResolution, false);
        assert.ok(s.draws > 0 && s.triangles > 0, 'Sample rendered the game scene');
      };

      async function record(name) {
        const pursuit = name === 'heavy';
        const intervals = [];
        const windows = [];
        let simulatedSeconds = 0;
        // A fixed frame count must not turn a dense chase into a cross-town drive on slow renderers.
        while (intervals.length < frameBudget && (!software || simulatedSeconds + 1e-8 < softwareSeconds)) {
          const remaining = software ? softwareSeconds - simulatedSeconds : Infinity;
          const maxSeconds = pursuit ? Math.min(pursuitWindow, remaining) : remaining;
          const window = await capture(page, { pursuit, maxFrames: frameBudget - intervals.length, maxSeconds });
          pin(window.before);
          pin(window.after);
          if (pursuit) validatePursuit(window.before, window.after);
          intervals.push(...window.intervals);
          simulatedSeconds += window.seconds;
          windows.push({ frames: window.intervals.length, simulatedSeconds: window.seconds, before: window.before, after: window.after });
          if (!pursuit) break;
        }
        const sorted = intervals.slice().sort((a, b) => a - b);
        const averageMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        const p95Ms = sorted[Math.ceil(sorted.length * .95) - 1];
        const maxMs = sorted.at(-1);
        const fps = 1000 / averageMs;
        const timing = { frames: intervals.length, simulatedSeconds, averageMs, p95Ms, maxMs };
        entry.scenes[name] = { ...timing, fps, before: windows[0].before, after: windows.at(-1).after, windows };
        console.log(quality, name, JSON.stringify(timing), `${fps.toFixed(1)} fps, ${windows[0].before.draws} calls`);
        if (!software) assert.ok(fps >= preset.minimumFps, `${quality} ${name}: ${fps.toFixed(1)} FPS below ${preset.minimumFps}`);
      }

      await frames(page, software ? 12 : 80);
      await record('quiet');
      await page.keyboard.down('w');
      try {
        await record('heavy');
      } finally {
        await page.keyboard.up('w');
      }
      await page.screenshot({ path: resolve(dir, `stress-${quality}.png`) });
      observer.assertClean();
    } finally {
      entry.errors = observer.errors;
      entry.externalRequests = observer.externalRequests;
      await page.close();
    }
  }
  console.log('Adapter:', report.adapter);
} catch (error) {
  process.exitCode = 1;
  report.failure = String(error);
  console.error(error);
} finally {
  await writeFile(resolve(dir, 'hardware-performance.json'), JSON.stringify(report, null, 2));
  await browser?.close();
}
