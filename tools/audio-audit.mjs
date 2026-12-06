import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

class Param {
  constructor(value) { this.value = value; this.log = []; }
  setValueAtTime(value) { this.value = value; return this; }
  setTargetAtTime(value, time, constant) { this.value = value; this.log.push({ value, time, constant }); return this; }
  exponentialRampToValueAtTime(value) { this.value = value; return this; }
  linearRampToValueAtTime(value) { this.value = value; return this; }
  cancelScheduledValues() { return this; }
}

class FakeNode {
  constructor(kind) { this.kind = kind; this.outputs = []; }
  connect(node) { this.outputs.push(node); return node; }
  disconnect() {}
}

class FakeGain extends FakeNode {
  constructor() { super('gain'); this.gain = new Param(1); }
}

class FakeBiquad extends FakeNode {
  constructor() { super('biquad'); this.frequency = new Param(350); this.Q = new Param(1); this.gain = new Param(0); this.type = 'lowpass'; }
}

class FakeOscillator extends FakeNode {
  constructor() { super('oscillator'); this.frequency = new Param(440); this.type = 'sine'; this.onended = null; }
  start() {}
  stop() {}
}

class FakeSource extends FakeNode {
  constructor() { super('source'); this.buffer = null; this.loop = false; this.onended = null; }
  start() {}
  stop() {}
}

class FakeCompressor extends FakeNode {
  constructor() {
    super('compressor');
    this.threshold = new Param(-24);
    this.knee = new Param(30);
    this.ratio = new Param(12);
    this.attack = new Param(.003);
    this.release = new Param(.25);
  }
}

class FakeBuffer {
  constructor(length) { this.length = length; this.channel = new Float32Array(length); }
  getChannelData() { return this.channel; }
}

const contexts = [];

class FakeContext {
  constructor() {
    contexts.push(this);
    this.currentTime = 0;
    this.sampleRate = 24000;
    this.state = 'running';
    this.destination = new FakeNode('destination');
    this.oscillators = [];
    this.sources = [];
    this.gains = [];
  }
  createGain() { const node = new FakeGain(); this.gains.push(node); return node; }
  createOscillator() { const node = new FakeOscillator(); this.oscillators.push(node); return node; }
  createBiquadFilter() { return new FakeBiquad(); }
  createBufferSource() { const node = new FakeSource(); this.sources.push(node); return node; }
  createDynamicsCompressor() { return new FakeCompressor(); }
  createBuffer(_channels, length) { return new FakeBuffer(length); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}

globalThis.window = { AudioContext: FakeContext };

const preferences = new Map();
globalThis.localStorage = {
  getItem: key => preferences.has(key) ? preferences.get(key) : null,
  setItem: (key, value) => { preferences.set(key, String(value)); },
  removeItem: key => { preferences.delete(key); },
  clear: () => { preferences.clear(); }
};

const { AudioSystem } = await import('../src/systems/audio.ts');

const failures = [];
const passes = [];
const check = (name, condition, detail = '') => {
  if (condition) passes.push(name);
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};

const FRAME = 1 / 60;

function harness(seed = 4242) {
  preferences.clear();
  const audio = new AudioSystem(seed);
  audio.unlock();
  const ctx = contexts[contexts.length - 1];
  return { ctx, audio, master: ctx.gains[0].gain, radio: ctx.gains[1].gain };
}

function drive(ctx, audio, frames, options = {}) {
  const { speed = 24, inCar = true, stars = 0, cue, onTick } = options;
  for (let i = 0; i < frames; i++) {
    ctx.currentTime += FRAME;
    audio.update(FRAME, speed, inCar, stars, cue);
    if (onTick) onTick(i);
  }
}

const sirenVoices = ctx => ctx.oscillators.filter(node => node.type === 'sawtooth' && node.frequency.value > 400);

// ---- unlock, automatic radio, station and mute handling --------------------
{
  const { ctx, audio, master, radio } = harness();
  check('unlock builds an audio graph', ctx.gains.length > 5 && ctx.oscillators.length >= 5);

  audio.update(FRAME, 0, false, 0);
  check('siren silent with no wanted level', audio.sirenState.level === 0);

  drive(ctx, audio, 90, { speed: 18, inCar: true });
  check('radio starts automatically when driving', radio.value > .6, `gain ${radio.value}`);
  check('default station is preserved', audio.station === '91.3  HOLLOW FM');

  drive(ctx, audio, 30, { speed: 0, inCar: false });
  check('radio mutes on foot', radio.value === 0, `gain ${radio.value}`);

  drive(ctx, audio, 90, { speed: 18, inCar: true });
  const before = audio.station;
  const muted = audio.toggleMute();
  check('toggleMute reports muted', muted === true && audio.muted === true);
  check('mute silences the radio', radio.value === 0, `gain ${radio.value}`);
  drive(ctx, audio, 60, { speed: 18, inCar: true });
  check('radio stays muted while driving', radio.value === 0, `gain ${radio.value}`);
  audio.cycle();
  check('station changes while muted', audio.station !== before, audio.station);
  check('mute survives a station change', audio.muted === true && radio.value === 0);
  audio.toggleMute();
  drive(ctx, audio, 60, { speed: 18, inCar: true });
  check('unmute restores the chosen station', audio.muted === false && radio.value > .6, `gain ${radio.value}`);
  check('station index preserved through mute', audio.station === '98.6  GLASSHOUSE', audio.station);

  audio.pause(true);
  check('pause silences the master bus', master.value === 0, `master ${master.value}`);
  drive(ctx, audio, 30, { speed: 18, stars: 2, inCar: true });
  check('paused system schedules nothing new', audio.sirenState.level === 0 && master.value === 0);
  audio.pause(false);
  check('unpause restores master gain', master.value === .41, `master ${master.value}`);
  drive(ctx, audio, 60, { speed: 18, stars: 2, inCar: true });
  check('game resumes after unpause', radio.value > 0 && audio.sirenState.level > 0);
}

// ---- siren variety, rising and falling sweeps, anti-repetition ------------
{
  const { ctx, audio } = harness(9001);
  const shapes = new Set();
  const transitions = new Map();
  const repeatViolations = [];
  let previous = [];
  drive(ctx, audio, 120 * 60, {
    speed: 26, stars: 3, cue: { distance: 18 },
    onTick: () => {
      const state = audio.sirenState;
      state.modes.forEach((mode, index) => {
        shapes.add(mode);
        const last = previous[index];
        if (last !== undefined && last !== mode) {
          if (!transitions.has(index)) transitions.set(index, []);
          const list = transitions.get(index);
          if (list.length && list[list.length - 1] === mode) repeatViolations.push(`${index}:${mode}`);
          list.push(mode);
        }
        previous[index] = mode;
      });
    }
  });

  const voices = sirenVoices(ctx);
  check('three siren voices synthesised', voices.length === 3, `${voices.length} found`);
  const trace = voices.map(node => node.frequency.log.map(entry => entry.value));

  check('at least four distinct siren pattern families', shapes.size >= 4, `${shapes.size} seen`);
  check('every pattern family is reachable', shapes.size === 6, `${shapes.size}/6 seen`);
  check('no siren voice repeats a pattern back to back', repeatViolations.length === 0, repeatViolations.join(','));
  check('every voice cycles a full bag of patterns', [...transitions.values()].every(list => list.length >= 20),
    [...transitions.values()].map(list => list.length).join(','));

  const runScore = (values, direction) => {
    let best = 0, run = 1, start = values[0];
    const close = end => {
      if (run >= 2 && Math.abs(end - start) > 180) best = Math.max(best, run);
    };
    for (let i = 1; i < values.length; i++) {
      const step = values[i] - values[i - 1];
      if (direction > 0 ? step > 1 : step < -1) run++;
      else { close(values[i - 1]); run = 1; start = values[i]; }
    }
    close(values[values.length - 1]);
    return best;
  };
  const rising = Math.max(...trace.map(values => runScore(values, 1)));
  const falling = Math.max(...trace.map(values => runScore(values, -1)));
  check('siren sweeps rise for multiple ticks', rising >= 6, `longest rise ${rising} ticks`);
  check('siren sweeps fall for multiple ticks', falling >= 6, `longest fall ${falling} ticks`);

  let alternations = 0;
  for (const values of trace) {
    let lastJump = -1, lastSign = 0;
    for (let i = 1; i < values.length; i++) {
      const delta = values[i] - values[i - 1];
      if (Math.abs(delta) < 250) continue;
      const sign = Math.sign(delta);
      if (lastJump >= 0 && i - lastJump < 90 && sign !== lastSign) alternations++;
      lastJump = i; lastSign = sign;
    }
  }
  check('two-tone pattern alternates quickly', alternations > 0, `${alternations} reversals`);

  const low = Math.min(...trace.map(values => Math.min(...values)));
  const high = Math.max(...trace.map(values => Math.max(...values)));
  check('siren range spans both extremes', low < 720 && high > 1180, `${Math.round(low)}–${Math.round(high)} Hz`);
}

// ---- proximity / intensity control ---------------------------------------
{
  const sirenGain = (cue, stars = 3) => {
    const { ctx, audio } = harness(777);
    drive(ctx, audio, 20 * 60, { speed: 20, stars, cue });
    const voices = sirenVoices(ctx);
    const levels = ctx.gains
      .filter(node => voices.some(osc => osc.outputs.includes(node)))
      .map(node => node.gain.value);
    return Math.max(...levels, 0);
  };
  const near = sirenGain({ distance: 12 });
  const mid = sirenGain({ distance: 70 });
  const far = sirenGain({ distance: 140 });
  check('near sirens are audible', near > .02, `${near.toFixed(4)}`);
  check('siren loudness falls with distance', near > mid && mid > far, `${near.toFixed(4)} / ${mid.toFixed(4)} / ${far.toFixed(4)}`);
  check('distant sirens are much quieter', far < near * .35, `${far.toFixed(4)} vs ${near.toFixed(4)}`);
  const explicit = sirenGain({ distance: 12, intensity: .25 });
  check('explicit intensity overrides distance', explicit > 0 && explicit < near * .6, `${explicit.toFixed(4)}`);
  check('zero intensity silences the siren', sirenGain({ distance: 12, intensity: 0 }) === 0);
  check('siren inert with no wanted level', sirenGain({ distance: 12 }, 0) === 0);
  check('legacy four-argument call still sounds a siren', sirenGain(undefined) > 0);

  const { ctx, audio, radio } = harness(777);
  drive(ctx, audio, 120, { speed: 24, stars: 3, cue: { distance: 12 } });
  check('radio ducks under a close siren', radio.value > 0 && radio.value < .6, `radio ${radio.value.toFixed(3)}`);
}

// ---- procedural radio content variety ------------------------------------
{
  const signature = station => {
    const { ctx, audio } = harness(31);
    for (let i = 0; i < station; i++) audio.cycle();
    const notesBefore = ctx.oscillators.length;
    drive(ctx, audio, 70 * 60, { speed: 20, inCar: true });
    const notes = ctx.oscillators.slice(notesBefore).map(node => Math.round(node.frequency.value));
    return { count: notes.length, pitches: new Set(notes).size, station: audio.station };
  };
  const hollow = signature(0), house = signature(1), blue = signature(2);
  check('every station keeps playing while driving', hollow.count > 300 && house.count > 300 && blue.count > 300,
    `${hollow.count}/${house.count}/${blue.count}`);
  check('stations are distinct programs', new Set([hollow.pitches, house.pitches, blue.pitches]).size === 3);
  check('music uses a wide pitch vocabulary', hollow.pitches > 20 && house.pitches > 20 && blue.pitches > 20,
    `${hollow.pitches}/${house.pitches}/${blue.pitches}`);

  const { ctx, audio } = harness(52);
  drive(ctx, audio, 40 * 60, { speed: 18, inCar: true });
  check('music keeps generating new events (no stall)', ctx.oscillators.length > 200, `${ctx.oscillators.length} nodes`);
}

// ---- incoming phone alert -------------------------------------------------
{
  const locked = new AudioSystem(5);
  check('phoneRing ignores a locked context', locked.phoneRing() === false);

  const { ctx, audio, radio } = harness(606);
  const master = ctx.gains[0];
  const reaches = (node, target, seen = new Set()) => {
    if (node === target) return true;
    if (seen.has(node)) return false;
    seen.add(node);
    return node.outputs.some(next => reaches(next, target, seen));
  };
  const before = ctx.oscillators.length;
  const station = audio.station;
  const level = radio.value;
  const played = audio.phoneRing();
  const chimes = ctx.oscillators.slice(before);
  check('phoneRing schedules a two-chime alert', played === true && chimes.length === 4, `${chimes.length} oscillators`);
  check('phoneRing is synthesised from oscillators', chimes.every(node => node.type === 'sine' || node.type === 'triangle'));
  check('phoneRing carries two distinct chime pitches', new Set(chimes.map(node => Math.round(node.frequency.value))).size === 4);
  check('phoneRing is routed through the master bus', chimes.every(node => reaches(node, master)));
  check('phoneRing leaves the radio and station alone', radio.value === level && audio.station === station);
  check('phoneRing does not resume the context', ctx.state === 'running');

  audio.pause(true);
  const pausedCount = ctx.oscillators.length;
  check('phoneRing obeys pause', audio.phoneRing() === false && ctx.oscillators.length === pausedCount);
  audio.pause(false);
  ctx.state = 'suspended';
  const suspendedCount = ctx.oscillators.length;
  check('phoneRing never resumes a suspended context', audio.phoneRing() === false && ctx.oscillators.length === suspendedCount && ctx.state === 'suspended');
  ctx.state = 'running';
  check('station survives the alert', audio.station === station);
}

// ---- persisted radio choice ---------------------------------------------
{
  preferences.clear();
  const first = new AudioSystem(11);
  first.cycle();
  first.toggleMute();
  const raw = preferences.get('ozark-after-hours.audio');
  const saved = raw ? JSON.parse(raw) : {};
  check('radio choice persists under its own key', saved.channel === 1 && saved.muted === true, raw);
  const second = new AudioSystem(12);
  check('station restored on reload', second.station === first.station, second.station);
  check('radio mute restored on reload', second.muted === true);

  const { ctx, audio, radio } = harness(13);
  audio.toggleMute();
  const beforeOscillators = ctx.oscillators.length;
  const beforeSources = ctx.sources.length;
  audio.cycle();
  check('cycling while muted schedules no station cue', ctx.oscillators.length === beforeOscillators && ctx.sources.length === beforeSources,
    `${ctx.oscillators.length - beforeOscillators} oscillators, ${ctx.sources.length - beforeSources} sources`);
  check('cycling while muted keeps the radio silent', radio.value === 0);
  audio.toggleMute();
  check('unmute returns at the newly chosen station', audio.station === '98.6  GLASSHOUSE', audio.station);

  const siren = harness(14);
  siren.audio.toggleMute();
  drive(siren.ctx, siren.audio, 120, { stars: 2, cue: { distance: 15 } });
  const voices = sirenVoices(siren.ctx);
  const levels = siren.ctx.gains.filter(node => voices.some(osc => osc.outputs.includes(node))).map(node => node.gain.value);
  check('radio mute leaves sirens audible', Math.max(...levels, 0) > .002, `${Math.max(...levels, 0).toFixed(4)}`);
}

// ---- no external audio dependencies --------------------------------------
{
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'systems', 'audio.ts'), 'utf8');
  const banned = [/fetch\s*\(/, /new\s+Audio\s*\(/, /\.(mp3|ogg|wav|m4a)/i, /decodeAudioData/, /XMLHttpRequest/];
  const hits = banned.filter(pattern => pattern.test(source)).map(String);
  check('audio module is fully synthesised (no external assets)', hits.length === 0, hits.join(', '));
}

for (const line of passes) console.log(`PASS ${line}`);
for (const line of failures) console.log(`FAIL ${line}`);
console.log(`\n${passes.length} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
