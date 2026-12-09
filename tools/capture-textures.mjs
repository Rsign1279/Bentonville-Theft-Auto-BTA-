import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { frames, launch } from './browser.mjs';

const views = ['square', 'museum', 'chase'];
const viewport = { width: 1280, height: 720 };
const candidates = [
  ['before', process.env.TEXTURE_BASELINE_URL || 'http://127.0.0.1:4401'],
  ['after', process.env.VERIFY_URL || 'http://127.0.0.1:4400'],
];
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/textures-before-after');

await mkdir(output, { recursive: true });
const browser = await launch(process.env.VERIFY_RENDERER || 'hardware');
const records = [];
try {
  for (const [label, preview] of candidates) {
    const origin = new URL(preview).origin;
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const faults = [];
    try {
      page.setDefaultTimeout(120_000);
      page.on('pageerror', (error) => faults.push(error.message));
      page.on('console', (message) => { if (message.type() === 'error') faults.push(message.text()); });
      page.on('request', (request) => {
        const target = new URL(request.url());
        if (/^https?:/.test(target.protocol) && target.origin !== origin) faults.push(`Unexpected request to ${target.origin}`);
      });
      const textures = [];
      page.on('response', (response) => {
        if (/\/textures\/[a-z]+\/(albedo|detail)\.webp/.test(new URL(response.url()).pathname)) textures.push(response.status());
      });
      await page.goto(new URL('/?verify&quality=ultra', preview).href, { waitUntil: 'networkidle' });
      const started = Date.now();
      await page.getByRole('button', { name: 'Start new game' }).click();
      await frames(page, 2);
      const bootMs = Date.now() - started;
      for (const view of views) {
        await page.evaluate((name) => window.__game.vantage(name), view);
        await frames(page, 6);
        const state = await page.evaluate(() => {
          const { quality, graphicsPreset, draws, triangles, softwareRenderer, adapter, width, height } = window.__game.debug();
          return { quality, graphicsPreset, draws, triangles, softwareRenderer, adapter, width, height };
        });
        assert.equal(state.graphicsPreset, 'ultra');
        assert.equal(state.softwareRenderer, false);
        assert.ok(state.draws > 0);
        const filename = `${label}-${view}.png`;
        await page.locator('#world').screenshot({ path: join(output, filename),
          style: 'body > :not(#world) { visibility: hidden !important }' });
        records.push({ label, view, filename, bootMs, ...state });
        console.log(filename, `${state.draws} draws`, `${state.triangles} triangles`);
      }
      if (label === 'after') {
        // Every committed map is served from the game's own origin, and the photo
        // set must actually have been requested: silent fallbacks look the same.
        assert.equal(textures.length, 14, `expected 14 texture responses, saw ${textures.length}`);
        assert.ok(textures.every((status) => status === 200), `texture responses ${textures}`);
      }
      assert.deepEqual(faults, [], `${label} browser errors or unexpected network requests`);
    } finally {
      await page.close();
    }
  }
} finally {
  await writeFile(join(output, 'paths.json'), JSON.stringify(candidates) + '\n');
}

/**
 * Objective difference: mean luminance, a Laplacian energy that counts how much
 * fine structure the surfaces carry (whole frame and the ground), and how much
 * of the frame the new maps moved at all.
 */
const measure = async (path, compare) => {
  const page = await browser.newPage();
  const png = (await readFile(path)).toString('base64');
  const other = compare ? (await readFile(compare)).toString('base64') : null;
  await page.setContent('<canvas id="c"></canvas>');
  const stats = await page.evaluate(async ({ data, other }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.getElementById('c');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, canvas.width, canvas.height);
    const gray = new Float32Array(canvas.width * canvas.height);
    let sum = 0;
    for (let i = 0; i < gray.length; i++) {
      const k = i * 4;
      gray[i] = (.2126 * pixels[k] + .7152 * pixels[k + 1] + .0722 * pixels[k + 2]) / 255;
      sum += gray[i];
    }
    const mean = sum / gray.length;
    let variance = 0, laplacian = 0, ground = 0, groundCount = 0, changed = 0;
    const groundStart = Math.floor(canvas.height * .6);
    for (let y = 1; y < canvas.height - 1; y++) for (let x = 1; x < canvas.width - 1; x++) {
      const i = y * canvas.width + x;
      variance += (gray[i] - mean) ** 2;
      const edge = Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - canvas.width] - gray[i + canvas.width]);
      laplacian += edge;
      if (y > groundStart) { ground += edge; groundCount++; }
    }
    if (other) {
      const previous = new Image();
      previous.src = `data:image/png;base64,${other}`;
      await previous.decode();
      const context2 = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      context2.canvas.width = canvas.width;
      context2.canvas.height = canvas.height;
      context2.drawImage(previous, 0, 0);
      const before = context2.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if ((Math.abs(pixels[i] - before[i]) + Math.abs(pixels[i + 1] - before[i + 1]) + Math.abs(pixels[i + 2] - before[i + 2])) / 3 > 3) changed++;
      }
    }
    return {
      mean: +mean.toFixed(4),
      deviation: +Math.sqrt(variance / gray.length).toFixed(4),
      detail: +(laplacian / ((canvas.width - 2) * (canvas.height - 2))).toFixed(5),
      groundDetail: +(ground / groundCount).toFixed(5),
      changedPercent: other ? +(changed / (canvas.width * canvas.height) * 100).toFixed(1) : null,
    };
  }, { data: png, other });
  await page.close();
  return stats;
};

for (const view of views) {
  const before = await measure(join(output, `before-${view}.png`));
  const after = await measure(join(output, `after-${view}.png`), join(output, `before-${view}.png`));
  const record = records.find((entry) => entry.label === 'after' && entry.view === view);
  const base = records.find((entry) => entry.label === 'before' && entry.view === view);
  records.push({ view, draws: `${base.draws} -> ${record.draws}`, triangles: `${base.triangles} -> ${record.triangles}`,
    before, after, detailGain: +((after.detail / before.detail - 1) * 100).toFixed(1),
    groundGain: +((after.groundDetail / before.groundDetail - 1) * 100).toFixed(1) });
}
await browser.close();
await writeFile(join(output, 'report.json'), JSON.stringify(records, null, 2) + '\n');
for (const entry of records.filter((entry) => entry.before)) {
  console.log(`${entry.view}: draws ${entry.draws}, mean ${entry.before.mean} -> ${entry.after.mean}, ` +
    `detail ${entry.detailGain >= 0 ? '+' : ''}${entry.detailGain}%, ground detail ${entry.groundGain >= 0 ? '+' : ''}${entry.groundGain}%, ` +
    `${entry.after.changedPercent}% of pixels moved`);
}
