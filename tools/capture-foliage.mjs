import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { frames, launch } from './browser.mjs';

const output = resolve(process.env.OUTPUT_DIR || 'artifacts/foliage-before-after');
const target = process.env.VERIFY_URL || 'http://127.0.0.1:4173';
const label = process.env.CAPTURE_LABEL || 'after';
const mode = process.env.VERIFY_RENDERER || 'hardware';
const viewport = { width: 1280, height: 720 };

const scenes = [
  { id: 'square', run: 'window.__game.landmarkView({eye: [16, 8.3, 28.5], aim: [-9.5, 2.2, -11], hour: 15.2})' },
  { id: 'museum', run: 'window.__game.landmarkView({eye: [201, 17, -652], aim: [332, 5, -752], hour: 15.2})' },
  { id: 'chase', run: "window.__game.vantage('chase')" },
  { id: 'square-tree-close', run: 'window.__game.landmarkView({eye: [25.2, 2.1, 23.0], aim: [25, 8.6, 17.6], hour: 15.2})' },
];

await mkdir(output, { recursive: true });
const browser = await launch(mode);
const captures = [];
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const faults = [];
  page.setDefaultTimeout(120_000);
  page.on('pageerror', error => faults.push(error.message));
  page.on('console', message => { if (message.type() === 'error') faults.push(message.text()); });
  page.on('request', request => {
    const url = request.url();
    if (/^https?:/.test(url) && new URL(url).origin !== new URL(target).origin) faults.push(`Unexpected request to ${url}`);
  });
  if (mode === 'swiftshader') {
    await page.addInitScript(() => {
      const original = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (key) {
        const value = original.call(this, key);
        if (key === 0x9246 && /SwiftShader/i.test(String(value))) {
          window.__btaCaptureRenderer = value;
          return 'Full-effects screenshot classification';
        }
        return value;
      };
    });
  }
  await page.goto(new URL('/?verify&padverify&quality=ultra', target).href, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Start new game' }).click();
  for (const scene of scenes) {
    await page.evaluate(({ code, pause }) => {
      window.__game.reset();
      (0, eval)(code);
      if (pause) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyP', bubbles: true }));
      }
    }, { code: scene.run, pause: scene.id !== 'chase' });
    await frames(page, 4);
    const samples = await page.evaluate(() => new Promise(done => {
      const draws = [], triangles = [];
      let count = 0;
      const step = () => {
        const frame = window.__game.debug();
        draws.push(frame.draws);
        triangles.push(frame.triangles);
        if (++count < 24) requestAnimationFrame(step);
        else done({draws, triangles});
      };
      requestAnimationFrame(step);
    }));
    const median = values => [...values].sort((a, b) => a - b)[values.length >> 1];
    const rendered = await page.evaluate(() => {
      const { graphicsPreset, softwareRenderer, adapter, drawDistance, resolution, shadows, width, height,
        draws, triangles, hour, screen, vehicle, inVehicle } = window.__game.debug();
      const camera = window.__padProof().camera;
      return { graphicsPreset, softwareRenderer, adapter: window.__btaCaptureRenderer || adapter,
        drawDistance, resolution, shadows, width, height, draws, triangles, hour, screen, vehicle, inVehicle,
        camera: [camera.x, camera.y, camera.z] };
    });
    assert.ok(rendered.draws > 0 && rendered.triangles > 0, JSON.stringify(rendered));
    assert.equal(rendered.graphicsPreset, 'ultra');
    assert.equal(rendered.drawDistance, 385);
    assert.equal(rendered.width, viewport.width);
    assert.equal(rendered.height, viewport.height);
    const filename = `${scene.id}-${label}.png`;
    await page.locator('#world').screenshot({ path: join(output, filename),
      style: 'body > :not(#world) { visibility: hidden !important }' });
    assert.deepEqual(faults, [], 'browser errors or unexpected network requests');
    captures.push({ scene: scene.id, filename, medianDraws: median(samples.draws),
      medianTriangles: median(samples.triangles), ...rendered });
    console.log(filename, median(samples.draws), median(samples.triangles));
  }
  await page.close();
} finally {
  await writeFile(join(output, `captures-${label}.json`), JSON.stringify(captures, null, 2) + '\n');
  await browser.close();
}
