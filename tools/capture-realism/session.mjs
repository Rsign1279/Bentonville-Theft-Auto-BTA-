// Browser session helpers for tools/capture-realism.mjs.
// One BrowserContext per preset; Playwright's fake clock drives the game's
// requestAnimationFrame so every scene advances by exact 16 ms frames.
import { existsSync } from 'node:fs';
import { launch } from '../browser.mjs';

const HEADLESS_SHELL = '/home/claude/tools/chrome/chrome-headless-shell/linux-141.0.7390.37/chrome-headless-shell-linux64/chrome-headless-shell';
export const FRAME_MS = 16; // Playwright's fake requestAnimationFrame fires on 16 ms boundaries.
export const sleep = ms => new Promise(done => setTimeout(done, ms));

export async function openBrowser(renderer) {
  if (!process.env.CHROMIUM_PATH && renderer === 'swiftshader' && existsSync(HEADLESS_SHELL)) process.env.CHROMIUM_PATH = HEADLESS_SHELL;
  return launch(renderer);
}

/** Query string and adapter override for a preset name: default | low | medium | high | ultra. */
export function presetPlan(preset, renderer) {
  const query = new URLSearchParams({ verify: '', padverify: '' });
  if (preset !== 'default') query.set('quality', preset);
  // SwiftShader is classified as software, which pins Low. Medium and up are
  // forced by renaming the adapter string only; SwiftShader still draws everything.
  const forceEffects = renderer === 'swiftshader' && !['default', 'low'].includes(preset);
  return { query: `?${query}`, forceEffects };
}

export class Session {
  constructor(context, page, baseUrl, log) {
    this.context = context; this.page = page; this.baseUrl = baseUrl; this.log = log;
    this.errors = []; this.inflight = new Set(); this.requests = [];
    page.on('pageerror', e => this.errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') this.errors.push(m.text()); });
    page.on('request', r => { this.inflight.add(r); this.requests.push(r.url()); });
    page.on('requestfinished', r => this.inflight.delete(r));
    page.on('requestfailed', r => this.inflight.delete(r));
  }

  static async open(browser, { baseUrl, preset, renderer, viewport, log }) {
    const { query, forceEffects } = presetPlan(preset, renderer);
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(900000); // SwiftShader High/Ultra frames can take minutes on a busy machine
    await page.addInitScript(({ force, pointerLock }) => {
      // Headless Chrome answers a held pointer lock with a self-sustaining flood of
      // synthetic mouse moves (about 50k a second, zero movement, coalesced before the
      // game sees them). While the page's main thread is blocked (a multi-second
      // SwiftShader frame or shader compile on Medium and up) every one is queued in the
      // renderer and tracked in the browser, 70-85 MB/s in each, until the memory cgroup
      // kills the renderer ("Target crashed"). Captures steer through ?verify hooks and
      // keys, never the mouse, so pointer lock is off; CAPTURE_POINTER_LOCK=1 keeps it.
      if (!pointerLock) Element.prototype.requestPointerLock = function () { return Promise.resolve(); };
      // three.js announces its renderer and scenes to this devtools hook.
      const hook = new EventTarget();
      hook.addEventListener('observe', e => { if (e.detail?.isWebGLRenderer) window.__captureRenderer = e.detail; });
      window.__THREE_DEVTOOLS__ = hook;
      if (!force) return;
      const original = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (parameter) {
        const value = original.call(this, parameter);
        if (parameter === 0x9246 && /SwiftShader/i.test(String(value))) { window.__captureActualAdapter = value; return 'Full-effects test classification'; }
        return value;
      };
    }, { force: forceEffects, pointerLock: process.env.CAPTURE_POINTER_LOCK === '1' });
    await page.clock.install();
    const session = new Session(context, page, baseUrl, log);
    session.forceEffects = forceEffects; session.preset = preset;
    try {
      await page.goto(new URL(`/${query}`, baseUrl).href, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Start new game' }).click();
      await page.waitForFunction(() => window.__game?.debug().screen === 'playing' && window.__game.debug().frames > 20, null, { polling: 250 });
      await session.pause();
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
    return session;
  }

  async pause(ahead = 3000) {
    // While the clock runs in real time a slow round trip can overtake `ahead`; retry further out.
    for (let attempt = 0; ; attempt++) {
      const now = await this.page.evaluate(() => Date.now());
      try { await this.page.clock.pauseAt(now + ahead * (attempt + 1)); return; }
      catch (error) { if (attempt >= 3 || !/past/.test(String(error))) throw error; }
    }
  }

  hooks() {
    return this.page.evaluate(() => {
      const g = window.__game || {};
      return Object.fromEntries(['realism', 'setWet', 'hit', 'rain', 'landmarkView', 'travel', 'stageStreetWalker', 'drive', 'peds', 'clock', 'setHour', 'reset']
        .map(k => [k, typeof g[k] === 'function']));
    });
  }

  /** Advance n frames of fake time; an optional in-page function runs before each frame. */
  async step(n = 1, before) {
    for (let i = 0; i < n; i++) {
      if (before) await this.page.evaluate(before.fn, before.arg);
      await this.advance(FRAME_MS);
    }
  }

  frames() { return this.page.evaluate(() => window.__game.debug().frames); }

  /**
   * Block until the GPU process has drained queued frames (gl.finish). runFor returns once
   * the page's JavaScript ran; SwiftShader rasterises later, so without this a long settle
   * piles up minutes of High/Ultra frames that the next screenshot has to wait for.
   */
  finish() { return this.page.evaluate(() => { try { window.__captureRenderer?.getContext().finish(); } catch { /* lost context */ } }); }

  /**
   * Advance the fake clock by `ms` (runFor, or fastForward when `jump`) and check that the
   * game's requestAnimationFrame loop actually ran. Under load the paused fake clock has
   * been seen to stop delivering the loop's frame callback; a short real-time resume and
   * re-pause restarts it. Recoveries are counted in this.stalls.
   */
  async advance(ms, { jump = false } = {}) {
    const before = await this.frames();
    if (jump) await this.page.clock.fastForward(ms); else await this.page.clock.runFor(ms);
    // Drain the GPU after every frame: SwiftShader lags the page, and a backlog of queued
    // High/Ultra or fast-forwarded frames grows the renderer past its heap limit (crash).
    await this.finish();
    if (await this.frames() > before) return;
    for (let attempt = 1; attempt <= 4; attempt++) {
      this.stalls = (this.stalls ?? 0) + 1;
      this.log?.(this.preset, `frame loop stalled; real-time nudge ${attempt}`);
      await this.page.clock.resume();
      await sleep(250 * attempt);
      await this.pause(1000);
      await this.page.clock.runFor(FRAME_MS);
      if (await this.frames() > before) return;
    }
    throw new Error('game frame loop does not advance under the fake clock');
  }

  /** realism().impact (hit-stops, camera impulses, particles, ragdolls) or null on builds without it. */
  impactStats() {
    return this.page.evaluate(() => { try { return window.__game.realism?.().impact ?? null; } catch (e) { return { error: String(e) }; } });
  }

  clockSeconds() { return this.page.evaluate(() => window.__game.clock()); }

  /**
   * Step until the simulation clock has advanced `seconds` past `from`.
   * coarse: jump the fake clock up to 240 ms per rendered frame (the game loop runs
   * up to 15 fixed 1/60 s ticks per frame, so the simulation is unchanged) and
   * finish with ordinary 16 ms frames for the last 0.2 s so temporal effects settle.
   */
  async stepSeconds(seconds, from, before, { coarse = false } = {}) {
    for (let guard = 0; guard < 4000; guard++) {
      const now = await this.clockSeconds();
      const remaining = from + seconds - now;
      if (remaining <= 1e-6) return now - from;
      if (coarse && remaining > .2) {
        const ms = Math.min(240, Math.floor((remaining - .15) * 1000 / FRAME_MS) * FRAME_MS);
        if (before) await this.page.evaluate(before.fn, before.arg);
        await this.advance(ms, { jump: true });
      } else await this.step(1, before);
    }
    throw new Error('Simulation clock did not advance');
  }

  /** Step frames until requests are idle, programs stop changing and realism() reports loaded assets. */
  async settle({ minFrames = 14, maxSeconds = 90, before } = {}) {
    await this.step(minFrames, before);
    const deadline = Date.now() + maxSeconds * 1000;
    let stable = 0, last = '', reason = 'timeout';
    while (Date.now() < deadline) {
      const probe = await this.page.evaluate(() => {
        const r = window.__captureRenderer, g = window.__game;
        let realism = null;
        try { realism = typeof g.realism === 'function' ? g.realism() : null; } catch (e) { realism = { error: String(e) }; }
        // realism().loading is { characters, vehicles, probe } booleans on r2-p0; older shapes are tolerated.
        const loading = realism?.loading;
        const pending = realism && typeof realism === 'object'
          ? (loading === true || (loading && typeof loading === 'object' && Object.values(loading).some(Boolean))
            || realism.pending > 0 || realism.assetsLoaded === false || realism.loaded === false || realism.ready === false)
          : false;
        return { programs: r?.info.programs?.length ?? 0, textures: r?.info.memory.textures ?? 0, geometries: r?.info.memory.geometries ?? 0, pending };
      });
      const key = `${probe.programs}/${probe.textures}`;
      if (this.inflight.size === 0 && !probe.pending && key === last) stable++; else stable = 0;
      last = key;
      if (stable >= 3) { reason = 'settled'; break; }
      await this.step(1, before);
      if (this.inflight.size) await sleep(120);
    }
    return reason;
  }

  async metrics(frameSamples = 10, before) {
    const times = [];
    for (let i = 0; i < frameSamples; i++) {
      if (before) await this.page.evaluate(before.fn, before.arg);
      const t0 = process.hrtime.bigint();
      await this.advance(FRAME_MS); // includes gl.finish
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const page = await this.page.evaluate(() => {
      const d = window.__game.debug(), r = window.__captureRenderer;
      let realism;
      try { realism = typeof window.__game.realism === 'function' ? window.__game.realism() : undefined; } catch (e) { realism = { error: String(e) }; }
      return {
        preset: d.graphicsPreset, software: d.softwareRenderer, adapter: d.adapter, actualAdapter: window.__captureActualAdapter || d.adapter,
        width: d.width, height: d.height, resolution: d.resolution, shadows: d.shadows, drawDistance: d.drawDistance,
        draws: d.draws, triangles: d.triangles,
        textures: r?.info.memory.textures ?? null, geometries: r?.info.memory.geometries ?? null, programs: r?.info.programs?.length ?? null,
        hour: d.hour, wet: d.wet, night: d.night, vehicle: d.vehicle, x: d.x, z: d.z, simulationSeconds: d.simulationSeconds,
        realism: realism === undefined ? undefined : JSON.parse(JSON.stringify(realism)),
      };
    });
    return { ...page, frameWallMs: { median: sorted[Math.floor(sorted.length / 2)], p90: sorted[Math.floor(sorted.length * .9)], samples: times.length,
      note: 'wall time of one fake-clock frame incl. gl.finish and CDP round trips; SwiftShader CPU rendering unless --renderer hardware; machine load distorts it' } };
  }

  async shot(path) {
    // Page screenshot (the canvas fills the viewport); caret 'initial' avoids a
    // stability wait that stalls while the fake clock is paused.
    await this.page.screenshot({ path, animations: 'allow', caret: 'initial', style: 'body > :not(#world) { visibility: hidden !important }' });
  }

  async close() { await this.context.close(); }
}
