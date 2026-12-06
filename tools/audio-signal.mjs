import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const bundle = process.env.AUDIO_MODULE ? readFileSync(process.env.AUDIO_MODULE, 'utf8') : (await build({
  entryPoints: [fileURLToPath(new URL('../src/systems/audio.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
})).outputFiles[0].text;
const source = bundle.replace(/^export \{[^}]*\};?$/gm, '').replace(/^export (?=(?:class|const) )/gm, '') + '\nwindow.AudioSystem = AudioSystem;\n';

const failures = [];
const passes = [];
const check = (name, condition, detail = '') => {
  if (condition) passes.push(name);
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};
const fmt = n => Number.isFinite(n) ? n.toFixed(4) : String(n);

const browser = await chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding']
});
const page = await browser.newPage();
page.on('pageerror', error => failures.push(`page error — ${error}`));
const origin = 'http://bta-audio.test';
const external = [];
page.on('request', request => {
  if ((/^https?:/).test(request.url()) && new URL(request.url()).origin !== origin) external.push(request.url());
});
await page.route(`${origin}/**`, async route => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
  if (/^\/radio\/[a-z0-9-]+\.mp3$/.test(pathname)) {
    const path = fileURLToPath(new URL(`../public${pathname}`, import.meta.url));
    return route.fulfill({ path, contentType: 'audio/mpeg' });
  }
  return route.fulfill({ status: 204 });
});
await page.goto(origin);
await page.addScriptTag({ content: source });

await page.evaluate(() => {
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(options) { super(options); window.__ctx = this; }
    createGain() {
      const node = super.createGain();
      if (!window.__master) window.__master = node;
      return node;
    }
    createMediaElementSource(media) {
      window.__radioMedia = media;
      return super.createMediaElementSource(media);
    }
  };
  window.__audio = new window.AudioSystem(4242);
  window.__audio.unlock();
  const analyser = window.__ctx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = .3;
  window.__master.connect(analyser);
  window.__analyser = analyser;
  window.__data = new Float32Array(analyser.frequencyBinCount);
  window.__time = new Float32Array(analyser.fftSize);

  window.__drive = options => new Promise(resolve => {
    const frames = [];
    const started = performance.now();
    let last = started;
    const analyser = window.__analyser, data = window.__data, time = window.__time;
    const rate = window.__ctx.sampleRate;
    const lo = Math.floor(400 * analyser.fftSize / rate);
    const hi = Math.ceil(1800 * analyser.fftSize / rate);
    const step = () => {
      const now = performance.now();
      const dt = Math.max(1 / 240, Math.min(.05, (now - last) / 1000));
      last = now;
      window.__audio.update(dt, options.speed ?? 0, !!options.inCar, options.stars ?? 0, options.cue);
      if (now - started >= (options.warmup ?? 0) * 1000) {
        analyser.getFloatFrequencyData(data);
        analyser.getFloatTimeDomainData(time);
        let peak = -Infinity, bin = 0;
        for (let i = lo; i < hi; i++) if (data[i] > peak) { peak = data[i]; bin = i; }
        let energy = 0;
        for (let i = 0; i < time.length; i++) energy += time[i] * time[i];
        let band = 0;
        for (let i = Math.floor(300 * analyser.fftSize / rate); i < Math.ceil(3000 * analyser.fftSize / rate); i++) band += 10 ** (data[i] / 10);
        frames.push({ at: (now - started) / 1000, hz: bin * rate / analyser.fftSize, db: peak, rms: Math.sqrt(energy / time.length), band });
      }
      if (now - started < options.seconds * 1000) requestAnimationFrame(step);
      else resolve(frames);
    };
    requestAnimationFrame(step);
  });
});
await page.evaluate(() => window.__ctx.resume());

const run = options => page.evaluate(o => window.__drive(o), options);
const state = () => page.evaluate(() => ({
  state: window.__ctx.state,
  station: window.__audio.station,
  muted: window.__audio.muted,
  siren: window.__audio.sirenState
}));

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};
const peak = values => values.length ? Math.max(...values) : 0;

const risingRun = frames => {
  let best = 0;
  for (let i = 0; i < frames.length; i++) {
    let run = 1, low = frames[i].hz;
    for (let j = i + 1; j < frames.length; j++) {
      if (frames[j].hz >= frames[j - 1].hz - 4) { run++; low = Math.min(low, frames[j].hz); }
      else break;
    }
    if (run >= 6 && frames[Math.min(frames.length - 1, i + run - 1)].hz - low > 200) best = Math.max(best, run);
  }
  return best;
};
const fallingRun = frames => {
  let best = 0;
  for (let i = 0; i < frames.length; i++) {
    let run = 1, high = frames[i].hz;
    for (let j = i + 1; j < frames.length; j++) {
      if (frames[j].hz <= frames[j - 1].hz + 4) { run++; high = Math.max(high, frames[j].hz); }
      else break;
    }
    if (run >= 6 && high - frames[Math.min(frames.length - 1, i + run - 1)].hz > 200) best = Math.max(best, run);
  }
  return best;
};
const twoToneFlips = frames => {
  let flips = 0, lastBand = null, lastChange = 0;
  const usable = frames.filter(frame => frame.rms > .0015 && frame.hz > 600 && frame.hz < 1300);
  for (let i = 0; i < usable.length; i++) {
    const band = usable[i].hz < 900 ? 0 : 1;
    if (band === lastBand) continue;
    if (lastBand !== null && i - lastChange <= 38) flips++;
    lastBand = band;
    lastChange = i;
  }
  return flips;
};

// A: single siren voice on foot — clean frequency trace from real rendered audio.
const single = await run({ seconds: 36, warmup: 1.5, inCar: false, stars: 1, cue: { distance: 8 } });
const audible = single.filter(frame => frame.rms > 0.0005);
const swings = audible.map(frame => frame.hz);
const swing = Math.max(...swings) - Math.min(...swings);
const riseFrames = risingRun(audible);
const fallFrames = fallingRun(audible);
const flips = twoToneFlips(audible);
check('siren renders real audio (single voice)', peak(single.map(f => f.rms)) > 0.0015, `peak rms ${fmt(peak(single.map(f => f.rms)))}`);
check('rendered siren sweeps across its range', swing > 300, `${Math.round(swing)} Hz swing`);
check('rendered siren has rising sweeps', riseFrames >= 6, `${riseFrames} frames`);
check('rendered siren has falling sweeps', fallFrames >= 6, `${fallFrames} frames`);
check('rendered siren shows a two-tone mode', flips >= 2, `${flips} quick switches`);
const dominant = new Set(audible.map(frame => Math.round(frame.hz / 40)));
check('rendered siren visits several distinct pitches', dominant.size >= 6, `${dominant.size} pitch bands`);

// B: nothing scheduled with no wanted level.
const silence = await run({ seconds: 3, warmup: .6, inCar: false, stars: 0 });
check('no wanted level renders silence', peak(silence.map(f => f.rms)) < 0.001, `peak rms ${fmt(peak(silence.map(f => f.rms)))}`);

// C: automatic radio while driving.
const radioOn = await run({ seconds: 8, warmup: 1.2, inCar: true, speed: 0, stars: 0 });
const radioBand = median(radioOn.map(f => f.band));
check('radio renders audio automatically while driving', radioBand > 5e-7, `median band ${radioBand.toExponential(2)}`);
await page.waitForFunction(() => window.__radioMedia.currentSrc.endsWith('/americana.mp3') && window.__radioMedia.currentTime > .5, null, { timeout: 15000 }).catch(() => {});
const clip = await page.evaluate(() => ({
  src: window.__radioMedia.currentSrc,
  seconds: window.__radioMedia.currentTime,
  name: window.__audio.nowPlaying,
}));
check('driver hears a decoded artist track after the station intro', clip.src === `${origin}/radio/americana.mp3` && clip.seconds > .5 && clip.name === 'Americana · Kevin MacLeod', JSON.stringify(clip));

// D: user mute must gate the radio without changing the chosen station.
const stationBefore = (await state()).station;
await page.evaluate(() => window.__audio.toggleMute());
const mutedRun = await run({ seconds: 5, warmup: 1.2, inCar: true, speed: 0, stars: 0 });
const mutedBand = median(mutedRun.map(f => f.band));
const afterMute = await state();
check('mute silences the radio in the live graph', mutedBand < radioBand * .5, `${mutedBand.toExponential(2)} vs ${radioBand.toExponential(2)}`);
check('mute keeps the user station', afterMute.station === stationBefore && afterMute.muted, afterMute.station);
await page.evaluate(() => window.__audio.toggleMute());
const unmutedRun = await run({ seconds: 4, warmup: 1, inCar: true, speed: 0, stars: 0 });
const unmutedBand = median(unmutedRun.map(f => f.band));
check('unmute restores radio audio', unmutedBand > radioBand * .6, unmutedBand.toExponential(2));

// E: siren proximity changes rendered loudness.
const near = await run({ seconds: 8, warmup: 1, inCar: false, stars: 3, cue: { distance: 12 } });
const far = await run({ seconds: 8, warmup: 1, inCar: false, stars: 3, cue: { distance: 130 } });
const nearRms = median(near.map(f => f.rms));
const farRms = median(far.map(f => f.rms));
check('near and far sirens both render', nearRms > .002 && farRms > 0, `${fmt(nearRms)} / ${fmt(farRms)}`);
check('rendered siren loudness tracks proximity', nearRms > farRms * 1.5, `${fmt(nearRms)} vs ${fmt(farRms)}`);

// E2: incoming phone alert is audible and separate from the radio.
const quiet = await run({ seconds: 1.8, warmup: .5, inCar: false, stars: 0 });
const quietBand = median(quiet.map(f => f.band));
const alert = await page.evaluate(async () => {
  const played = window.__audio.phoneRing();
  const frames = await window.__drive({ seconds: 1.6, warmup: 0, inCar: false, stars: 0 });
  return { played, frames };
});
const alertBand = peak(alert.frames.map(f => f.band));
const floor = Math.max(quietBand * 4, 1e-8);
check('phoneRing renders an audible alert', alert.played && alertBand > floor, `${alertBand.toExponential(2)} vs floor ${floor.toExponential(2)}`);
let onsets = 0, active = false;
const bar = quietBand + (alertBand - quietBand) * .45;
for (const frame of alert.frames) {
  const on = frame.band > bar;
  if (on && !active) onsets++;
  active = on;
}
check('phone alert is two chimes', onsets >= 2 && onsets <= 3, `${onsets} onsets`);
await page.evaluate(() => { window.__audio.pause(true); window.__pausedRing = window.__audio.phoneRing(); });
check('phoneRing schedules nothing while paused', await page.evaluate(() => window.__pausedRing === false));
await page.evaluate(() => window.__audio.pause(false));

// F: pause logic still silences and restores real output.
await page.evaluate(() => window.__audio.pause(true));
const paused = await run({ seconds: 2.5, warmup: .6, inCar: false, stars: 3, cue: { distance: 8 } });
check('pause silences rendered output', peak(paused.map(f => f.rms)) < .001, `peak rms ${fmt(peak(paused.map(f => f.rms)))}`);
await page.evaluate(() => window.__audio.pause(false));
const resumed = await run({ seconds: 4, warmup: 1, inCar: false, stars: 3, cue: { distance: 8 } });
check('unpause resumes rendered output', peak(resumed.map(f => f.rms)) > .0015, `peak rms ${fmt(peak(resumed.map(f => f.rms)))}`);

const context = await state();
check('audio context is running (unlock path)', context.state === 'running');
check('radio sends no requests outside the game origin', external.length === 0, external.join(', '));

await browser.close();
for (const line of passes) console.log(`PASS ${line}`);
for (const line of failures) console.log(`FAIL ${line}`);
console.log(`\nmetrics ${JSON.stringify({ swing: Math.round(swing), riseFrames, fallFrames, flips, pitchBands: dominant.size, radioBand: +radioBand.toExponential(3), mutedBand: +mutedBand.toExponential(3), nearRms: +fmt(nearRms), farRms: +fmt(farRms) })}`);
console.log(`${passes.length} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
