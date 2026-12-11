#!/usr/bin/env node
// Realism before/after captures: people, walking, cars, reflections, car-hit impact,
// water and wet roads, plus the six round-one scenes, for each graphics preset.
//
// Usage:
//   node tools/capture-realism.mjs [--url http://127.0.0.1:4505] [--out DIR]
//     [--presets default,medium,high,ultra] [--scenes square,ped-closeup,...]
//     [--renderer swiftshader|hardware|headed] [--viewport 1280x720] [--label before]
//   Env equivalents: CAPTURE_URL, CAPTURE_OUT, CAPTURE_PRESETS, CAPTURE_SCENES,
//   VERIFY_RENDERER, CAPTURE_VIEWPORT, CAPTURE_LABEL; CHROMIUM_PATH picks the browser.
//   --list prints scene names. Presets: default (no ?quality, SwiftShader => Low), low,
//   medium, high, ultra. On SwiftShader, medium and up rename the adapter so the game
//   does not classify it as software; every pixel is still rendered by SwiftShader.
//
// Output: DIR/<preset>/<shot>.png and DIR/<preset>/metrics.json (merged per run, so
// presets and scene subsets can be captured by separate commands). Sequences also get
// <name>-montage.png (needs sharp). Round-two verify hooks (__game.realism, setWet, hit)
// are used when the build has them; scenes that need a missing hook fall back or are
// recorded under "skipped" with the reason, and a failing scene is retried once in a
// fresh page. The browser is relaunched if a GPU or renderer crash takes it down.
// Layout and usage notes: /mnt/project-files/bta-redesign/round2/README.md.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openBrowser, Session } from './capture-realism/session.mjs';
import { scenes, sceneOrder, SkipScene } from './capture-realism/scenes.mjs';

const argv = process.argv.slice(2);
const flag = (name, env, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] !== undefined) return argv[i + 1];
  const eq = argv.find(a => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  return process.env[env] ?? fallback;
};
if (argv.includes('--list')) { for (const id of sceneOrder) console.log(`${id}\t${scenes[id].group}`); process.exit(0); }
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('node tools/capture-realism.mjs --url URL --out DIR --presets default,medium,high,ultra --scenes all|a,b [--renderer swiftshader|hardware] [--viewport 1280x720] [--label before] [--list]');
  process.exit(0);
}
const baseUrl = flag('url', 'CAPTURE_URL', 'http://127.0.0.1:4505');
const out = resolve(flag('out', 'CAPTURE_OUT', 'artifacts/capture-realism'));
const presets = flag('presets', 'CAPTURE_PRESETS', 'default,medium,high,ultra').split(',').filter(Boolean);
const sceneArg = flag('scenes', 'CAPTURE_SCENES', 'all');
const renderer = flag('renderer', 'VERIFY_RENDERER', 'swiftshader');
const label = flag('label', 'CAPTURE_LABEL', '');
const viewportText = flag('viewport', 'CAPTURE_VIEWPORT', '1280x720');
const vm = /^(\d{3,4})x(\d{3,4})$/.exec(viewportText);
if (!vm) throw Error('--viewport must look like 1280x720');
const viewport = { width: Number(vm[1]), height: Number(vm[2]) };
for (const p of presets) if (!['default', 'low', 'medium', 'high', 'ultra'].includes(p)) throw Error(`Unknown preset ${p}`);
const wanted = sceneArg === 'all' ? sceneOrder : sceneArg.split(',').filter(Boolean);
for (const id of wanted) if (!scenes[id]) throw Error(`Unknown scene ${id}; --list shows them`);
// Canonical order: weather-dirtying scenes (rain fixture) run last in a page.
const selected = sceneOrder.filter(id => wanted.includes(id));

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
let sharp = null;
try { sharp = (await import('sharp')).default; } catch { /* montages are optional */ }

async function montage(dir, name, files, columns) {
  if (!sharp || files.length < 2) return null;
  const meta = await sharp(files[0]).metadata();
  const w = Math.round(meta.width / 2), h = Math.round(meta.height / 2), gap = 6;
  const rows = Math.ceil(files.length / columns);
  const tiles = await Promise.all(files.map(f => sharp(f).resize(w, h).toBuffer()));
  const path = join(dir, `${name}-montage.png`);
  await sharp({ create: { width: columns * w + (columns - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#111' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % columns) * (w + gap), top: Math.floor(i / columns) * (h + gap) })))
    .png().toFile(path);
  return path;
}

// The browser is relaunched when a GPU or renderer crash takes it down.
let browser = null;
async function liveBrowser() {
  if (browser?.isConnected()) return browser;
  if (browser) { log('browser disconnected; relaunching'); await browser.close().catch(() => {}); }
  browser = await openBrowser(renderer);
  return browser;
}

async function capturePreset(preset) {
  const dir = join(out, preset);
  await mkdir(dir, { recursive: true });
  const metricsPath = join(dir, 'metrics.json');
  let record = { scenes: {}, skipped: {} };
  try { record = JSON.parse(await readFile(metricsPath, 'utf8')); record.scenes ??= {}; record.skipped ??= {}; } catch { /* first run */ }
  let session = null, dirty = false;
  const requests = [];
  const fresh = async () => {
    if (session) { requests.push(...session.requests); await session.close().catch(() => {}); session = null; }
    const t = Date.now();
    // Page start can fail on a loaded machine (navigation or first-frame timeouts): retry once.
    for (let attempt = 1; ; attempt++) {
      try { session = await Session.open(await liveBrowser(), { baseUrl, preset, renderer, viewport, log }); break; }
      catch (error) { if (attempt >= 2) throw error; log(preset, 'page start failed, retrying:', String(error).split('\n')[0]); }
    }
    dirty = false;
    log(preset, `page ready in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  };
  try {
    await fresh();
    const hooks = await session.hooks();
    Object.assign(record, { label, baseUrl, renderer, viewport, preset, hooks, capturedAt: new Date().toISOString() });
    for (let index = 0, retried = false; index < selected.length; index++) {
      const id = selected[index], scene = scenes[id];
      if (dirty) await fresh();
      const errorsBefore = session.errors.length, stallsBefore = session.stalls ?? 0;
      const started = Date.now();
      try {
        session.file = name => join(dir, `${name}.png`);
        const result = await scene.run(session);
        const files = (result.taken ?? []).map(name => join(dir, `${name}.png`));
        const probes = {};
        for (const shot of result.shots) {
          if (shot.at !== undefined) {
            const now = await session.clockSeconds();
            const target = result.reference + shot.at;
            if (target > now + 1e-6) await session.stepSeconds(target - now, now, result.before, { coarse: !!result.coarse });
          }
          const file = join(dir, `${shot.name}.png`);
          await session.shot(file);
          files.push(file);
          if (result.probeImpact) probes[shot.name] = await session.impactStats();
        }
        const metrics = await session.metrics(10, result.before ?? undefined);
        const montagePath = result.montage ? await montage(dir, result.montage, files, 3) : null;
        record.scenes[id] = { group: scene.group, files: files.map(f => f.slice(dir.length + 1)), montage: montagePath?.slice(dir.length + 1),
          shotTimes: [...(result.taken ?? []).map(() => null), ...result.shots.map(s => s.at ?? 0)], camera: result.camera, metrics,
          ...(result.probeImpact ? { impactPerShot: probes } : {}),
          browserErrors: session.errors.slice(errorsBefore), clockStalls: (session.stalls ?? 0) - stallsBefore, wallSeconds: (Date.now() - started) / 1000 };
        delete record.skipped[id];
        retried = false;
        log(preset, id, `${metrics.draws} draws ${metrics.triangles} tris ${metrics.textures} tex ${metrics.programs} prog`, `${record.scenes[id].wallSeconds.toFixed(1)} s`);
      } catch (error) {
        const reason = error instanceof SkipScene ? error.message : `error: ${error.stack || error}`;
        if (!(error instanceof SkipScene) && !retried) {
          // A crashed renderer or a stuck page gets one retry in a fresh page.
          log(preset, id, 'failed, retrying in a fresh page:', reason.split('\n')[0]);
          retried = true; dirty = true; index--;
          continue;
        }
        retried = false;
        record.skipped[id] = reason;
        delete record.scenes[id];
        log(preset, id, 'SKIPPED', reason.split('\n')[0]);
        if (!(error instanceof SkipScene)) dirty = true; // reload before the next scene
      }
      if (scene.dirtiesWeather) dirty = true;
      await writeFile(metricsPath, JSON.stringify(record, null, 2) + '\n');
    }
    const all = [...requests, ...(session?.requests ?? [])];
    record.requests = { total: all.length,
      characters: all.filter(u => /\/characters\//.test(u)).length,
      vehicles: all.filter(u => /\/vehicles\//.test(u)).length };
  } finally {
    if (session) await session.close().catch(() => {});
    await writeFile(metricsPath, JSON.stringify(record, null, 2) + '\n');
  }
  return record;
}

try {
  log(`capturing ${selected.length} scenes x ${presets.join(',')} from ${baseUrl} into ${out}`);
  for (const preset of presets) await capturePreset(preset);
} finally {
  await browser?.close().catch(() => {});
}
