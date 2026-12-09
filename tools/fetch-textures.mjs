#!/usr/bin/env node
/**
 * Builds the committed photographic surface set under `public/textures/<kind>/`.
 *
 * Sources are CC0 1.0, fetched through the ambientCG v2 API
 * (https://ambientcg.com/api/v2/full_json?type=Material&id=<AssetId>&include=downloadData,
 * 1K-JPG zip) and the Poly Haven files API
 * (https://api.polyhaven.com/files/<slug>, 1K JPG):
 *
 *   kind      source      asset                  photographed area   look
 *   asphalt   ambientCG   Asphalt033             2.50 m  (published) granular worn asphalt
 *   brick     Poly Haven  brick_wall_001         1.25 m  (measured)  red running bond with mortar
 *   stone     Poly Haven  stone_wall_04          2.10 m  (measured)  weathered stone masonry
 *   paving    ambientCG   PavingStones070        1.15 m  (published) sidewalk pavers
 *   concrete  Poly Haven  concrete_wall_008      3.20 m  (assumed)   cast concrete, chipped and stained
 *   plaster   Poly Haven  painted_plaster_wall   2.40 m  (assumed)   painted stucco, worn
 *   metal     Poly Haven  metal_plate            1.20 m  (assumed)   painted/brushed steel plate
 *
 * "Measured" is the brick course or block pitch read off the photo (see the
 * `--measure` report); "assumed" is a featureless surface with no repeat
 * reference, sized to the architecture it covers. The same tile size is set in
 * `PROFILES` in `src/core/remasterRendering.ts`.
 *
 * Each kind writes two files, matching the runtime contract there:
 *
 *   albedo.webp   luminance of the photo rescaled to a mean of one, so the map
 *                 varies around white and each object's instance colour keeps
 *                 carrying the palette.
 *   detail.webp   R,G = tangent-space normal XY (OpenGL +Y), B = roughness,
 *                 A = ambient occlusion.
 *
 * Decoding, resampling, neutralising and packing run in headless Chromium
 * (Playwright), the same canvas path the game uses, which also encodes WebP.
 * Downloads are cached in `~/.capy/work/texture-cache` (override with
 * TEXTURE_CACHE) and are not committed.
 *
 *   node tools/fetch-textures.mjs             # rebuild public/textures
 *   node tools/fetch-textures.mjs --measure   # print the detected tile periods
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

const API_CG = 'https://ambientcg.com/api/v2/full_json';
const API_PH = 'https://api.polyhaven.com/files/';
const OUTPUT = resolve('public/textures');
const CACHE = resolve(process.env.TEXTURE_CACHE || join(homedir(), '.capy/work/texture-cache'));
const BUDGET = 3 * 1024 * 1024;
const FILE_BUDGET = 250 * 1024;
const MAPS = ['Diffuse', 'nor_gl', 'Rough', 'AO'];
const DETAIL_SIZE = 512;
const ALBEDO_QUALITY = Number(process.env.TEXTURE_ALBEDO_QUALITY || .82);
const DETAIL_QUALITY = Number(process.env.TEXTURE_DETAIL_QUALITY || .76);

/**
 * `anchor` is the real-world size of one periodic unit (mortar course, block)
 * used to read the photographed area out of the photo.
 */
const LIBRARY = [
  { kind: 'asphalt', source: 'ambientcg', slug: 'Asphalt033', size: 512, tile: 2.5, roughness: 0.86 },
  { kind: 'brick', source: 'polyhaven', slug: 'brick_wall_001', size: 1024, tile: 1.25, anchor: .085, roughness: 0.84 },
  { kind: 'stone', source: 'polyhaven', slug: 'stone_wall_04', size: 512, tile: 2.4, roughness: 0.8 },
  { kind: 'paving', source: 'ambientcg', slug: 'PavingStones070', size: 512, tile: 1.15, roughness: 0.78 },
  { kind: 'concrete', source: 'polyhaven', slug: 'concrete_wall_008', size: 512, tile: 3.2, roughness: 0.87 },
  { kind: 'plaster', source: 'polyhaven', slug: 'painted_plaster_wall', size: 512, tile: 2.4, roughness: 0.89 },
  { kind: 'metal', source: 'polyhaven', slug: 'metal_plate', size: 512, tile: 1.2, roughness: 0.56 },
];

const measureOnly = process.argv.includes('--measure');
const unzip = promisify(execFile);

async function download(url, path) {
  try {
    const body = await readFile(path);
    if (body.length) return body;
  } catch {}
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, body);
  return body;
}

/** ambientCG ships every map in one 1K-JPG zip; Poly Haven links each map. */
async function fetchMaps(entry) {
  const directory = join(CACHE, entry.slug);
  await mkdir(directory, { recursive: true });
  if (entry.source === 'ambientcg') {
    const query = new URLSearchParams({ type: 'Material', id: entry.slug, include: 'downloadData' });
    const response = await fetch(`${API_CG}?${query}`);
    if (!response.ok) throw new Error(`ambientCG ${entry.slug} answered ${response.status}`);
    const { foundAssets } = await response.json();
    const asset = foundAssets?.[0];
    assert.ok(asset, `ambientCG has no ${entry.slug}`);
    const links = Object.values(asset.downloadFolders ?? {}).flatMap(folder =>
      Object.values(folder.downloadFiletypeCategories ?? {}).flatMap(category => category.downloads ?? []));
    const zip = links.find(link => link.attribute === '1K-JPG');
    assert.ok(zip, `ambientCG ${entry.slug} has no 1K-JPG download`);
    const archive = join(directory, '1K-JPG.zip');
    await download(zip.downloadLink, archive);
    const listing = (await unzip('unzip', ['-Z1', archive])).stdout.split('\n');
    const wanted = { Diffuse: '_Color.jpg', nor_gl: '_NormalGL.jpg', Rough: '_Roughness.jpg', AO: '_AmbientOcclusion.jpg' };
    for (const [map, suffix] of Object.entries(wanted)) {
      const name = listing.find(entry => entry.endsWith(suffix));
      assert.ok(name, `${entry.slug} zip has no ${suffix}`);
      await unzip('unzip', ['-o', '-j', archive, name, '-d', directory]);
      await rename(join(directory, name.split('/').pop()), join(directory, `${map}.jpg`));
    }
  } else {
    const response = await fetch(API_PH + entry.slug);
    if (!response.ok) throw new Error(`Poly Haven ${entry.slug} answered ${response.status}`);
    const files = await response.json();
    for (const map of MAPS) {
      const url = files[map]?.['1k']?.jpg?.url;
      assert.ok(url, `${entry.slug} has no 1K JPG ${map}`);
      await download(url, join(directory, `${map}.jpg`));
    }
  }
  return directory;
}

const types = { '.html': 'text/html', '.jpg': 'image/jpeg' };

/** Serves the cache to the page: same-origin JPEGs, no data-URL round trips. */
function serve() {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path === '/') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<!doctype html><meta charset="utf-8"><title>texture pack</title>');
      return;
    }
    try {
      const body = await readFile(join(CACHE, path));
      response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/**
 * Page-side work: resample, neutralise the albedo, pack the detail map, encode
 * both as WebP, and read the tile period off the photo.
 */
async function pack(entry) {
  const load = async (map) => {
    const image = new Image();
    image.src = `/${entry.slug}/${map}.jpg`;
    await image.decode();
    return image;
  };
  const canvas = (size) => {
    const element = document.createElement('canvas');
    element.width = element.height = size;
    return element;
  };
  const pixels = (image, size) => {
    const element = canvas(size), context = element.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, size, size);
    return context.getImageData(0, 0, size, size).data;
  };
  const [diffuse, normal, rough, ao] = await Promise.all(entry.maps.map(load));
  const size = entry.size;

  // Luminance around its own mean, with the contrast pulled to a fixed spread so
  // every kind stays a neutral multiplier of the instance colour.
  const diffusePixels = pixels(diffuse, size);
  const luma = new Float32Array(size * size);
  let mean = 0;
  for (let i = 0; i < luma.length; i++) {
    const k = i * 4;
    luma[i] = (.2126 * diffusePixels[k] + .7152 * diffusePixels[k + 1] + .0722 * diffusePixels[k + 2]) / 255;
    mean += luma[i];
  }
  mean /= luma.length;
  let variance = 0;
  for (const value of luma) variance += (value - mean) ** 2;
  const deviation = Math.sqrt(variance / luma.length) || 1e-4;

  const value = new Float32Array(luma.length);
  const scale = (contrast) => {
    let total = 0;
    for (let i = 0; i < luma.length; i++) {
      value[i] = Math.max(.08, Math.min(1, 1 + ((luma[i] - mean) / deviation) * contrast));
      total += value[i];
    }
    return total / luma.length;
  };
  // 8-bit values cap at one, so the bright tail costs a little mean; keep the
  // widest contrast that holds the encoded mean within 6% of neutral.
  let low = 0, high = .2;
  for (let i = 0; i < 12; i++) {
    const middle = (low + high) / 2;
    if (scale(middle) > .94) low = middle; else high = middle;
  }
  const contrast = (low + high) / 2;
  const albedoMean = scale(contrast);
  const albedo = canvas(size), albedoContext = albedo.getContext('2d');
  const albedoImage = albedoContext.createImageData(size, size);
  let clipped = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] > 1) clipped++;
    const byte = Math.round(value[i] * 255), k = i * 4;
    albedoImage.data[k] = albedoImage.data[k + 1] = albedoImage.data[k + 2] = byte;
    albedoImage.data[k + 3] = 255;
  }
  albedoContext.putImageData(albedoImage, 0, 0);

  const detailSize = entry.detailSize;
  const [normalPixels, roughPixels, aoPixels] = await Promise.all([
    pixels(normal, detailSize), pixels(rough, detailSize), pixels(ao, detailSize),
  ]);
  // Keep the kind's authored roughness level (PROFILES.roughness) and take only
  // the variation from the photo, so the lighting balance of the world holds.
  let roughSource = 0;
  for (let i = 0; i < roughPixels.length; i += 4) roughSource += roughPixels[i] / 255;
  const roughShift = entry.roughness - roughSource / (detailSize * detailSize);
  const detail = canvas(detailSize), detailContext = detail.getContext('2d');
  const detailImage = detailContext.createImageData(detailSize, detailSize);
  let roughMean = 0, aoMean = 0;
  for (let i = 0; i < detailSize * detailSize; i++) {
    const k = i * 4;
    // nor_gl already points +Y in texture space; only its byte range is remapped.
    const nx = normalPixels[k] / 127.5 - 1, ny = normalPixels[k + 1] / 127.5 - 1;
    const length = Math.hypot(nx, ny), shrink = length > 1 ? 1 / length : 1;
    detailImage.data[k] = Math.round((nx * shrink * .5 + .5) * 255);
    detailImage.data[k + 1] = Math.round((ny * shrink * .5 + .5) * 255);
    detailImage.data[k + 2] = Math.max(13, Math.min(255, Math.round(roughPixels[k] + roughShift * 255)));
    detailImage.data[k + 3] = aoPixels[k];
    roughMean += detailImage.data[k + 2] / 255;
    aoMean += aoPixels[k] / 255;
  }
  detailContext.putImageData(detailImage, 0, 0);

  // Tile period: the strongest autocorrelation of the detrended mean luminance
  // per row and per column, which is the mortar or paver grid on masonry.
  const band = (axis) => {
    const sums = new Float32Array(size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) sums[axis === 'row' ? y : x] += luma[y * size + x] / size;
    const bands = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      let around = 0;
      const window = Math.max(4, Math.round(size / 48));
      for (let j = -window; j <= window; j++) around += sums[(i + j + size) % size] / (window * 2 + 1);
      bands[i] = sums[i] - around;
    }
    let energy = 0;
    for (const sample of bands) energy += sample * sample;
    let best = { lag: 0, score: 0 };
    for (let lag = Math.ceil(size / 48); lag <= Math.ceil(size / 3); lag++) {
      let score = 0;
      for (let i = 0; i + lag < size; i++) score += bands[i] * bands[i + lag];
      score /= energy * (1 - lag / size);
      if (score > best.score) best = { lag, score };
    }
    return best;
  };

  const encode = (element, quality) => new Promise((done) => element.toBlob(async blob => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    done({ data: btoa(binary), bytes: bytes.length });
  }, 'image/webp', quality));

  const [albedoWebp, detailWebp] = await Promise.all([
    encode(albedo, entry.albedoQuality), encode(detail, entry.detailQuality),
  ]);
  return {
    albedo: albedoWebp, detail: detailWebp,
    stats: {
      contrast: +contrast.toFixed(3), albedoMean: +albedoMean.toFixed(3), clipped: clipped / value.length,
      roughMean: roughMean / (detailSize * detailSize), aoMean: aoMean / (detailSize * detailSize),
      rows: band('row'), columns: band('column'),
    },
  };
}

const server = await serve();
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}`);
const report = [];
let payload = 0;
try {
  for (const entry of LIBRARY) {
    await fetchMaps(entry);
    const output = await page.evaluate(pack, {
      ...entry, maps: MAPS, detailSize: DETAIL_SIZE,
      albedoQuality: entry.albedoQuality || ALBEDO_QUALITY, detailQuality: entry.detailQuality || DETAIL_QUALITY,
    });
    const { stats } = output;
    const measured = entry.anchor
      ? [stats.rows.lag, stats.columns.lag].map(lag => entry.size / lag * entry.anchor) : [];
    const tile = entry.tile || measured.reduce((a, b) => (a + b) / 2, 0);
    const line = {
      kind: entry.kind, source: entry.source, slug: entry.slug, albedo: entry.size, detail: DETAIL_SIZE,
      tile: +tile.toFixed(2),
      albedoKB: Math.round(output.albedo.bytes / 1024), detailKB: Math.round(output.detail.bytes / 1024),
      albedoMean: stats.albedoMean, contrast: stats.contrast, clippedPercent: +(stats.clipped * 100).toFixed(2),
      roughMean: +stats.roughMean.toFixed(2), aoMean: +stats.aoMean.toFixed(2),
      rowPeriodPx: stats.rows.lag, rowScore: +stats.rows.score.toFixed(2),
      columnPeriodPx: stats.columns.lag, columnScore: +stats.columns.score.toFixed(2),
      measured: measured.map(value => +value.toFixed(2)),
    };
    if (entry.anchor) {
      assert.ok(stats.rows.score > .1 || stats.columns.score > .1, `${entry.kind}: no repeating grid found`);
      for (const value of measured) {
        if (Math.abs(value / measured[0] - 1) > .25) console.warn(`  ${entry.kind}: row ${measured[0]} m vs column ${value} m`);
        if (Math.abs(value / tile - 1) > .25) console.warn(`  ${entry.kind}: measured ${value.toFixed(2)} m vs PROFILES ${tile} m`);
      }
    }
    report.push(line);
    payload += output.albedo.bytes + output.detail.bytes;
    if (!measureOnly) {
      assert.ok(output.albedo.bytes < FILE_BUDGET && output.detail.bytes < FILE_BUDGET,
        `${entry.kind} exceeds the ${FILE_BUDGET / 1024} KB per-file budget`);
      await mkdir(join(OUTPUT, entry.kind), { recursive: true });
      await writeFile(join(OUTPUT, entry.kind, 'albedo.webp'), Buffer.from(output.albedo.data, 'base64'));
      await writeFile(join(OUTPUT, entry.kind, 'detail.webp'), Buffer.from(output.detail.data, 'base64'));
    }
    console.log(`${entry.kind}: ${line.albedoKB} + ${line.detailKB} KB, tile ${line.tile} m${line.measured.length ? ` (measured ${line.measured.join(' / ')} m, ${line.rowPeriodPx}px rows)` : ''}, albedo mean ${line.albedoMean}`);
  }
} finally {
  await browser.close();
  server.close();
}
assert.ok(payload < BUDGET, `payload ${(payload / 1048576).toFixed(2)} MB over the 3 MB budget`);
console.log(`\npayload ${(payload / 1024).toFixed(0)} KB across ${LIBRARY.length} kinds`);
console.log(JSON.stringify(report, null, 2));
