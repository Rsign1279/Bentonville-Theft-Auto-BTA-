#!/usr/bin/env node
// Package G captures: the player's skinned body standing, walking, jogging,
// sprinting, crouching, jumping and gesturing, filmed by the game's own follow
// camera while the player moves across the view (side-on), plus crops.
//
//   node tools/capture-player.mjs --url http://127.0.0.1:4526 --out DIR --presets medium,high [--shots idle,walk,...]
//
// Uses the ?verify __game API (look, realism, debug, clock) and real key presses;
// sessions, fake clock and SwiftShader handling come from tools/capture-realism/session.mjs.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { Session, FRAME_MS } from './capture-realism/session.mjs';

const argv = process.argv.slice(2);
const flag = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const baseUrl = flag('url', 'http://127.0.0.1:4526');
const out = resolve(flag('out', 'artifacts/capture-player'));
const presets = flag('presets', 'medium,high').split(',');
const only = flag('shots', '');
const viewport = { width: 1280, height: 720 };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
let sharp = null;
try { sharp = (await import('sharp')).default; } catch { /* crops and montages are optional */ }

// North sidewalk of Central Avenue; the camera looks north (+z), so D moves the player west, side-on.
const start = { x: 9, z: 43.4 };

async function frames(s, n) { for (let i = 0; i < n; i++) await s.advance(FRAME_MS); }
/** Waits n frames of game time, fast-forwarding 240 ms per rendered frame except the last 12 (the sim still runs 1/60 s ticks). */
async function wait(s, n) {
  let left = n - 12;
  while (left > 0) { const k = Math.min(15, left); await s.advance(k * FRAME_MS, { jump: true }); left -= k; }
  await frames(s, Math.min(n, 12));
}
async function keys(s, list, down) { for (const k of list) await (down ? s.page.keyboard.down(k) : s.page.keyboard.up(k)); }
async function place(s, x, z, viewYaw, pitch = .22) {
  await s.page.evaluate(a => { const g = window.__game; g.look(a.x, a.z, a.yaw, a.pitch); g.setHour(15.4); }, { x, z, yaw: viewYaw, pitch });
  await frames(s, 3);
}
async function state(s) {
  return s.page.evaluate(() => { const d = window.__game.debug(); let r = null; try { r = window.__game.realism(); } catch { /* old build */ }
    return { x: d.x, z: d.z, characters: r?.characters ?? null }; });
}

/** Screenshot plus a crop around the player (centre of the lower-middle screen). */
async function shot(s, dir, name, files) {
  const path = join(dir, `${name}.png`);
  await s.shot(path);
  files.push(path);
  if (sharp) {
    const crop = join(dir, `${name}-crop.png`);
    await sharp(path).extract({ left: 400, top: 175, width: 480, height: 540 }).resize(720, 810).toFile(crop);
  }
  return path;
}

async function montage(dir, name, files) {
  if (!sharp || files.length < 2) return;
  const crops = files.map(f => f.replace(/\.png$/, '-crop.png'));
  const w = 360, h = 405, gap = 4;
  const tiles = await Promise.all(crops.map(f => sharp(f).resize(w, h).toBuffer()));
  await sharp({ create: { width: crops.length * (w + gap) - gap, height: h, channels: 3, background: '#111' } })
    .composite(tiles.map((input, i) => ({ input, left: i * (w + gap), top: 0 }))).png().toFile(join(dir, `${name}-montage.png`));
}

const scenes = {
  async idle(s, dir) {
    await place(s, start.x, start.z, 0);
    await s.page.evaluate(() => window.__game.look(window.__game.debug().x, window.__game.debug().z, 0, .22));
    // Face the camera three-quarters: a short tap of S and A turns the body.
    await keys(s, ['KeyS', 'KeyD'], true); await frames(s, 5); await keys(s, ['KeyS', 'KeyD'], false);
    await wait(s, 90);
    const files = [];
    await shot(s, dir, 'idle-0', files);
    await wait(s, 240);
    await shot(s, dir, 'idle-1', files);
    await wait(s, 300);
    await shot(s, dir, 'idle-2', files);
    await montage(dir, 'idle', files);
  },
  walk: (s, dir) => strip(s, dir, 'walk', ['KeyD', 'AltLeft'], 90),
  jog: (s, dir) => strip(s, dir, 'jog', ['KeyD'], 70),
  sprint: (s, dir) => strip(s, dir, 'sprint', ['KeyD', 'ShiftLeft'], 70, 2),
  crouch: (s, dir) => strip(s, dir, 'crouch', ['KeyD', 'ControlLeft'], 90),
  async jump(s, dir) {
    await place(s, start.x, start.z, 0);
    await keys(s, ['KeyD'], true); await frames(s, 4); await keys(s, ['KeyD'], false); // face west, side-on
    await wait(s, 60);
    const files = [];
    await s.page.keyboard.down('Space'); await s.page.keyboard.up('Space');
    for (const n of [3, 8, 13, 22, 30, 38, 50]) { await frames(s, n - (files.length ? [3, 8, 13, 22, 30, 38, 50][files.length - 1] : 0)); await shot(s, dir, `jump-${n}`, files); }
    await montage(dir, 'jump', files);
    // Running jump.
    await place(s, start.x, start.z, 0);
    await keys(s, ['KeyD'], true); await wait(s, 60);
    const run = [];
    await s.page.keyboard.down('Space'); await s.page.keyboard.up('Space');
    for (const n of [6, 12, 12, 12, 10]) { await frames(s, n); await shot(s, dir, `runjump-${run.length}`, run); }
    await keys(s, ['KeyD'], false);
    await montage(dir, 'runjump', run);
  },
  // Round four: a jump out of each pace, filmed through the air, the touchdown and the strides
  // after it (the walk after a landing was where the stride used to break).
  walkjump: (s, dir) => paceJump(s, dir, 'walkjump', ['KeyD', 'AltLeft']),
  jogjump: (s, dir) => paceJump(s, dir, 'jogjump', ['KeyD']),
  sprintjump: (s, dir) => paceJump(s, dir, 'sprintjump', ['KeyD', 'ShiftLeft']),
  // Round five: the take-off itself, frame by frame (the push-off happens in the first ~8 frames).
  async takeoff(s, dir) {
    for (const [name, held, dx] of [['takeoff', [], 0], ['jogtakeoff', ['KeyD'], 6]]) {
      await place(s, start.x + dx, start.z, 0);
      // Standing: walk a few steps west first so the body faces west, side-on to the camera.
      await keys(s, ['KeyD'], true); await frames(s, held.length ? 4 : 20);
      if (!held.length) { await keys(s, ['KeyD'], false); await wait(s, 60); } else await wait(s, 70);
      const files = [];
      await shot(s, dir, `${name}-0`, files);
      await s.page.keyboard.down('Space'); await s.page.keyboard.up('Space');
      let done = 0;
      for (const n of [1, 2, 4, 6, 9]) { await frames(s, n - done); done = n; await shot(s, dir, `${name}-${n}`, files); }
      await keys(s, held, false);
      await montage(dir, name, files);
      await frames(s, 60);
    }
  },
  async gesture(s, dir) {
    await place(s, start.x, start.z, 0);
    await keys(s, ['KeyD'], true); await frames(s, 4); await keys(s, ['KeyD'], false);
    await wait(s, 50);
    for (const [key, name] of [['KeyZ', 'punch'], ['KeyX', 'shove']]) {
      const files = [];
      await s.page.keyboard.down(key); await s.page.keyboard.up(key);
      for (const n of [5, 5, 5, 6]) { await frames(s, n); await shot(s, dir, `${name}-${files.length}`, files); }
      await montage(dir, name, files);
      await frames(s, 50);
    }
  },
};

/**
 * Jump out of a steady pace: takeoff, rise, apex, fall, touchdown and the first steps after it
 * (<name>-air montage), then a strip of the stride 1.2-2 s after landing (<name>-after montage).
 * The jump lasts about 48 frames (vy 3.96 m/s); frame numbers count from the key press.
 */
async function paceJump(s, dir, name, held) {
  const sprint = held.includes('ShiftLeft');
  await place(s, start.x + (sprint ? 14 : held.includes('AltLeft') ? -2 : 6), start.z, 0);
  await keys(s, held, true);
  await wait(s, sprint ? 80 : 70);
  await s.page.keyboard.down('Space'); await s.page.keyboard.up('Space');
  const air = [], at = [4, 14, 25, 38, 47, 51, 57, 66];
  let done = 0;
  for (const n of at) { await frames(s, n - done); done = n; await shot(s, dir, `${name}-${n}`, air); }
  await montage(dir, `${name}-air`, air);
  const after = [];
  await frames(s, 140 - done);
  for (let i = 0; i < 6; i++) { await shot(s, dir, `${name}-after-${i}`, after); await frames(s, sprint ? 2 : 3); }
  await keys(s, held, false);
  await montage(dir, `${name}-after`, after);
}

async function strip(s, dir, name, held, warm, every = 3) {
  await place(s, start.x + (name === 'sprint' ? 6 : 0), start.z, 0);
  await keys(s, held, true);
  await wait(s, warm);
  const files = [];
  for (let i = 0; i < 6; i++) { await shot(s, dir, `${name}-${i}`, files); await frames(s, every); }
  await keys(s, held, false);
  await montage(dir, name, files);
  await wait(s, 40);
}

// Same flags as tools/browser.mjs (SwiftShader) plus muted audio. The renderer crashes once
// blamed on footstep audio were headless pointer-lock mouse floods; Session.open now turns
// pointer lock off (see tools/capture-realism/session.mjs). Audio stays off for quiet runs.
const shell = '/home/claude/tools/chrome/chrome-headless-shell/linux-141.0.7390.37/chrome-headless-shell-linux64/chrome-headless-shell';
const executablePath = process.env.CHROMIUM_PATH || (existsSync(shell) ? shell : undefined);
const browser = await chromium.launch({ executablePath, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', '--disable-audio-output'] });
const report = {};
// No Web Audio in these sessions: the game then skips sound (audio.ts returns without a constructor).
const silent = { newContext: async options => { const c = await browser.newContext(options);
  await c.addInitScript(() => { window.AudioContext = undefined; window.webkitAudioContext = undefined; });
  // A killed renderer can leave a pending goto or evaluate waiting out its timeout: close the context so it fails now.
  c.on('page', page => page.on('crash', () => { log('renderer crashed'); c.close().catch(() => {}); })); return c; } };
// One session per scene, retried: on a shared machine the memory cgroup OOM-kills whole
// renderers ("Target crashed" with no page error), so a kill costs one scene, not the preset.
try {
  for (const preset of presets) {
    const dir = join(out, preset);
    await mkdir(dir, { recursive: true });
    report[preset] = { shots: [] };
    for (const [name, scene] of Object.entries(scenes)) {
      if (only && !only.split(',').includes(name)) continue;
      for (let attempt = 1; attempt <= 6; attempt++) {
        log(preset, name, 'attempt', attempt);
        let s = null;
        try {
          s = await Session.open(silent, { baseUrl, preset, renderer: 'swiftshader', viewport, log });
          await s.page.evaluate(() => { const g = window.__game; g.reset(); if (g.isolateCollisionFixture) g.isolateCollisionFixture(); });
          await place(s, start.x, start.z, 0);
          await s.settle({ maxSeconds: 240 });
          await scene(s, dir);
          report[preset].shots.push({ name, attempt, ...(await state(s)), errors: s.errors });
          log(preset, name, 'ok');
          break;
        } catch (error) {
          log(preset, name, 'failed', String(error).split('\n')[0], 'page errors:', s?.errors.slice(-5));
          if (attempt === 6) report[preset].shots.push({ name, failed: String(error), errors: s?.errors });
        } finally { await s?.close().catch(() => {}); }
      }
    }
  }
} finally { await browser.close(); }
await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2));
log('done', out);
