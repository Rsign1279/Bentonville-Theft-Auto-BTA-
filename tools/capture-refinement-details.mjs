import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { frames, launch } from './browser.mjs';

const versions = [
  ['main', process.env.REFINEMENT_BASELINE || 'http://127.0.0.1:4398'],
  ['candidate', process.env.VERIFY_URL || 'http://127.0.0.1:4401'],
];
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/refinement-details');
const mode = process.env.VERIFY_RENDERER || 'swiftshader';
const viewport = { width: 1280, height: 720 };
const scenes = [
  {
    id: 'square-pedestrian',
    eye: [20.4, 1.25, 28.8],
    aim: [18, 1.01, 27.7],
    hour: 16.15,
    behindCamera: [24, 31, Math.PI / 2],
    walker: { x: 18, z: 27.7, yaw: Math.atan2(2.4, 1.1) + .33, index: 1 },
  },
  { id: 'crystal-bridges-dusk', eye: [352, 94, -615], aim: [332, 3, -751], hour: 18.58 },
];

assert.notEqual(new URL(versions[0][1]).origin, new URL(versions[1][1]).origin);
assert.ok(['swiftshader', 'hardware', 'headed'].includes(mode));
await mkdir(output, { recursive: true });
const browser = await launch(mode);
const captures = [];
try {
  for (const [version, preview] of versions) {
    const origin = new URL(preview).origin;
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const faults = [];
    try {
      page.setDefaultTimeout(120_000);
      page.on('pageerror', (error) => faults.push(error.message));
      page.on('console', (message) => { if (message.type() === 'error') faults.push(message.text()); });
      page.on('request', (request) => {
        const target = new URL(request.url());
        if ((target.protocol === 'http:' || target.protocol === 'https:') && target.origin !== origin) {
          faults.push(`Unexpected request to ${target.origin}`);
        }
      });
      if (mode === 'swiftshader') {
        // Enable the same effects on both versions without hiding the real adapter in the record.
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
      await page.goto(new URL('/?verify&padverify&quality=ultra', preview).href, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Start new game' }).click();
      for (const scene of scenes) {
        await page.evaluate(({ eye, aim, hour, behindCamera, walker }) => {
          const game = window.__game;
          game.reset();
          // Pause inside this task, before the first simulation tick can move the staged subject.
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyP', bubbles: true }));
          game.landmarkView({ eye, aim, hour });
          if (behindCamera) game.travel(...behindCamera);
          if (walker) game.stageStreetWalker(walker.x, walker.z, walker.yaw, walker.index);
        }, scene);
        await frames(page, 3);
        const rendered = await page.evaluate((walker) => {
          const { graphicsPreset, softwareRenderer, adapter, drawDistance, resolution, shadows, width, height,
            draws, triangles, hour, screen, simulationSeconds } = window.__game.debug();
          return { graphicsPreset, softwareRenderer, adapter, actualAdapter: window.__btaCaptureRenderer || adapter,
            drawDistance, resolution, shadows, width, height, draws, triangles, hour, screen, simulationSeconds,
            eye: window.__padProof().camera, walker: walker ? window.__game.peds()[walker.index] : undefined };
        }, scene.walker);
        assert.equal(rendered.screen, 'pause');
        assert.equal(rendered.simulationSeconds, 0);
        assert.equal(rendered.graphicsPreset, 'ultra');
        assert.equal(rendered.softwareRenderer, false);
        if (mode === 'swiftshader') assert.match(rendered.actualAdapter, /SwiftShader/i);
        assert.equal(rendered.drawDistance, 385);
        assert.equal(rendered.resolution, 1);
        assert.equal(rendered.shadows, true);
        assert.equal(rendered.width, viewport.width);
        assert.equal(rendered.height, viewport.height);
        assert.ok(Math.abs(rendered.hour - scene.hour) < 1e-8);
        assert.ok(rendered.draws > 0 && rendered.triangles > 0);
        const { x, y, z } = rendered.eye;
        assert.ok(Math.hypot(x - scene.eye[0], y - scene.eye[1], z - scene.eye[2]) < .001);
        if (scene.walker) {
          assert.equal(rendered.walker.active && !rendered.walker.cop, true);
          assert.equal(rendered.walker.x, scene.walker.x);
          assert.equal(rendered.walker.z, scene.walker.z);
        }
        const filename = `ultra-${scene.id}-${version}.png`;
        await page.locator('#world').screenshot({ path: join(output, filename),
          style: 'body > :not(#world) { visibility: hidden !important }' });
        assert.deepEqual(faults, [], `${version} browser errors or unexpected network requests`);
        captures.push({ version, scene: scene.id, filename, ...rendered });
        console.log(filename);
      }
    } finally {
      await page.close();
    }
  }
} finally {
  await writeFile(join(output, 'details.json'), JSON.stringify(captures, null, 2) + '\n');
  await browser.close();
}
