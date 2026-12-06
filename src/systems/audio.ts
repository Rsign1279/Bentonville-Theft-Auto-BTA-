const radios = ['91.3  HOLLOW FM', '98.6  GLASSHOUSE', '104.7  BLUE HOUR'];
const tempo = [103, 116, 75];
const country = [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 57, 60], [43, 50, 59, 62]];
const glass = [[45, 52, 55, 60], [41, 48, 52, 57], [48, 55, 59, 64], [43, 50, 53, 59]];
const blue = [[38, 53, 57, 60, 64], [43, 53, 57, 59, 64], [36, 52, 55, 59, 62], [45, 52, 55, 58, 61]];
const pickings = [[1, 2, 3, 2, 0, 2, 3, 1], [2, 3, 1, 2, 0, 3, 2, 1], [1, 3, 2, 0, 2, 3, 1, 2], [0, 2, 3, 2, 1, 2, 0, 1]];
const intervals = [7, 12, 19, 12, 10, 7, 3, 7];
const idents = [[60, 64, 67], [64, 67, 72], [57, 60, 64]];
const preferenceKey = 'ozark-after-hours.audio';
const storage = () => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const TAU = Math.PI * 2;
const clamp01 = (n: number) => n < 0 ? 0 : n > 1 ? 1 : n;
const hash = (n: number) => {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97) >>> 0;
  return (x ^ (x >>> 15)) >>> 0;
};
const mulberry = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type SirenShape = (x: number) => readonly [number, number];
const sirenShapes: SirenShape[] = [
  x => [690 + 555 * (.5 - .5 * Math.cos(TAU * x)), .9],
  x => [780 + 520 * (.5 - .5 * Math.cos(TAU * x)), .88],
  x => [x < .5 ? 720 : 1040, .86],
  x => [620 + 640 * Math.min(1, x / .82), x < .86 ? .88 : .1],
  x => [1260 - 610 * Math.min(1, x / .86), x < .9 ? .88 : .1],
  x => [980 + 150 * Math.sin(TAU * 6 * x), .42 + .5 * Math.sin(TAU * 6 * x) ** 2]
];
const sirenSpans = [4.2, .66, .92, 2.7, 2.9, 1.35];
const sirenWeights = [.5, .33, .24];

export interface SirenCue { distance?: number; intensity?: number }

interface SirenUnit {
  phase: number;
  rate: number;
  shape: number;
  tune: number;
  bag: number[];
  osc: OscillatorNode;
  gain: GainNode;
}

export class AudioSystem {
  private ctx?: AudioContext;
  private master!: GainNode;
  private radio!: GainNode;
  private mix!: DynamicsCompressorNode;
  private engine!: GainNode;
  private exhaust!: OscillatorNode;
  private firing!: OscillatorNode;
  private muffler!: BiquadFilterNode;
  private air!: GainNode;
  private siren?: GainNode;
  private sirenTone?: BiquadFilterNode;
  private phone!: GainNode;
  private units: SirenUnit[] = [];
  private noise!: AudioBuffer;
  private channel = 0;
  private silent = false;
  private stopped = false;
  private step = 0;
  private next = 0;
  private driving = false;
  private controlTick = 0;
  private previousSpeed = 0;
  private load = 0;
  private power = 0;
  private rand: () => number;

  constructor(seed?: number) {
    const clock = typeof performance === 'undefined' ? 0 : performance.now();
    this.rand = mulberry(seed ?? ((Date.now() ^ Math.floor(clock * 1000)) >>> 0));
    const saved = this.saved();
    if (saved) {
      if (typeof saved.channel === 'number' && Number.isInteger(saved.channel) && saved.channel >= 0 && saved.channel < radios.length) this.channel = saved.channel;
      if (typeof saved.muted === 'boolean') this.silent = saved.muted;
    }
  }

  private saved() {
    const store = storage();
    if (!store) return null;
    try {
      const raw = store.getItem(preferenceKey);
      return raw ? JSON.parse(raw) as { channel?: number; muted?: boolean } : null;
    } catch { return null; }
  }

  private persist() {
    const store = storage();
    if (!store) return;
    try { store.setItem(preferenceKey, JSON.stringify({ channel: this.channel, muted: this.silent })); } catch {}
  }

  get station() { return radios[this.channel]; }
  get muted() { return this.silent; }
  get sirenState() { return { modes: this.units.map(unit => unit.shape), level: this.power }; }

  unlock() {
    if (!this.ctx) {
      const Constructor = window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Constructor) return;
      let ctx: AudioContext;
      try { ctx = new Constructor({ latencyHint: 'interactive' }); } catch { return; }
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.stopped ? 0 : .41;
      this.master.connect(ctx.destination);
      this.radio = this.bus(this.master, 0);
      this.mix = ctx.createDynamicsCompressor();
      this.mix.threshold.value = -15;
      this.mix.knee.value = 14;
      this.mix.ratio.value = 3.4;
      this.mix.attack.value = .004;
      this.mix.release.value = .16;
      this.mix.connect(this.radio);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      let seed = 1609;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
      }
      this.engine = this.bus(this.master, 0);
      this.muffler = ctx.createBiquadFilter();
      this.muffler.type = 'lowpass';
      this.muffler.frequency.value = 200;
      this.muffler.Q.value = .55;
      this.muffler.connect(this.engine);
      this.exhaust = this.wave('sawtooth', 39, this.muffler);
      this.firing = this.wave('triangle', 19.5, this.bus(this.muffler, .47));
      this.air = this.bus(this.master, 0);
      const tire = ctx.createBiquadFilter();
      tire.type = 'bandpass';
      tire.frequency.value = 840;
      tire.Q.value = .52;
      tire.connect(this.air);
      const rolling = ctx.createBufferSource();
      rolling.buffer = this.noise;
      rolling.loop = true;
      rolling.connect(tire);
      rolling.start();
      this.siren = this.bus(this.master, 1);
      this.sirenTone = ctx.createBiquadFilter();
      this.sirenTone.type = 'lowpass';
      this.sirenTone.frequency.value = 3600;
      this.sirenTone.Q.value = .5;
      this.sirenTone.connect(this.siren);
      this.phone = this.bus(this.master, .55);
      for (let i = 0; i < 3; i++) {
        const gain = this.bus(this.sirenTone, 0);
        const osc = this.wave('sawtooth', 820 + i * 42, gain);
        this.units.push({
          phase: i * .37 % 1,
          rate: .95 + i * .04,
          shape: (i * 2) % sirenShapes.length,
          tune: 1 + (i - 1) * .012,
          bag: [],
          osc,
          gain
        });
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
  }

  private bus(output: AudioNode, volume: number) {
    const node = this.ctx!.createGain();
    node.gain.value = volume;
    node.connect(output);
    return node;
  }

  private wave(type: OscillatorType, frequency: number, output: AudioNode) {
    const oscillator = this.ctx!.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    oscillator.connect(output);
    oscillator.start();
    return oscillator;
  }

  private radioLevel() {
    return this.silent ? 0 : this.driving ? .73 : 0;
  }

  toggleMute(state = !this.silent) {
    this.silent = state;
    this.persist();
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.radio.gain.cancelScheduledValues(t);
      this.radio.gain.setTargetAtTime(this.radioLevel(), t, .04);
    }
    return this.silent;
  }

  cycle() {
    this.channel = (this.channel + 1) % radios.length;
    this.step = 0;
    this.persist();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.radio.gain.cancelScheduledValues(t);
    this.radio.gain.setTargetAtTime(.001, t, .018);
    if (!this.silent) {
      this.tuning(t + .005, .085);
      this.ident(this.channel, t + .16);
    }
    this.next = t + .13;
    this.radio.gain.setTargetAtTime(this.radioLevel(), this.next, .075);
  }

  pause(paused: boolean) {
    this.stopped = paused;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(paused ? 0 : .41, t, .035);
    this.next = t + .06;
  }

  phoneRing() {
    const ctx = this.ctx;
    if (!ctx || this.stopped || ctx.state !== 'running') return false;
    const t = ctx.currentTime + .03;
    this.chime(t, 74, .15);
    this.chime(t + .28, 78, .13);
    return true;
  }

  private chime(time: number, note: number, level: number) {
    const ctx = this.ctx!;
    const amp = ctx.createGain(), body = ctx.createOscillator(), bell = ctx.createOscillator(), partial = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(hz(note), time);
    bell.type = 'triangle';
    bell.frequency.setValueAtTime(hz(note + 12), time);
    partial.gain.value = .32;
    amp.gain.setValueAtTime(.0001, time);
    amp.gain.exponentialRampToValueAtTime(level, time + .012);
    amp.gain.exponentialRampToValueAtTime(.0001, time + .62);
    body.connect(amp);
    bell.connect(partial);
    partial.connect(amp);
    amp.connect(this.phone);
    body.start(time);
    bell.start(time);
    body.stop(time + .64);
    bell.stop(time + .64);
    body.onended = () => { body.disconnect(); bell.disconnect(); partial.disconnect(); amp.disconnect(); };
  }

  private note(note: number, type: OscillatorType, time: number, length: number, level: number, attack = .007) {
    const ctx = this.ctx!;
    const amp = ctx.createGain(), osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz(note);
    amp.gain.setValueAtTime(.0001, time);
    amp.gain.exponentialRampToValueAtTime(level, time + attack);
    amp.gain.exponentialRampToValueAtTime(.0001, time + length);
    osc.connect(amp);
    amp.connect(this.mix);
    osc.start(time);
    osc.stop(time + length + .015);
    osc.onended = () => { osc.disconnect(); amp.disconnect(); };
  }

  private hit(time: number, bright: boolean, length: number, level: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), amp = ctx.createGain();
    src.buffer = this.noise;
    filter.type = bright ? 'highpass' : 'bandpass';
    filter.frequency.value = bright ? 6200 : 1650;
    filter.Q.value = .67;
    amp.gain.setValueAtTime(level, time);
    amp.gain.exponentialRampToValueAtTime(.0001, time + length);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.mix);
    src.start(time, (this.step % 8) * .075);
    src.stop(time + length + .01);
    src.onended = () => { src.disconnect(); filter.disconnect(); amp.disconnect(); };
  }

  private kick(time: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.frequency.setValueAtTime(131, time);
    osc.frequency.exponentialRampToValueAtTime(43, time + .13);
    env.gain.setValueAtTime(.22, time);
    env.gain.exponentialRampToValueAtTime(.0001, time + .19);
    osc.connect(env);
    env.connect(this.mix);
    osc.start(time);
    osc.stop(time + .2);
    osc.onended = () => { osc.disconnect(); env.disconnect(); };
  }

  private tuning(time: number, level: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), amp = ctx.createGain();
    src.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = .8;
    amp.gain.setValueAtTime(level, time);
    amp.gain.exponentialRampToValueAtTime(.0001, time + .17);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.mix);
    src.start(time, .4);
    src.stop(time + .2);
    src.onended = () => { src.disconnect(); filter.disconnect(); amp.disconnect(); };
  }

  private ident(station: number, time: number) {
    const notes = idents[station];
    for (let k = 0; k < notes.length; k++) {
      this.note(notes[k], station === 1 ? 'triangle' : 'sine', time + k * .085, .17, .075, .012);
    }
  }

  private sequence(time: number, beat: number) {
    const step = this.step, i = step & 7, bar = (step >> 3) & 15, phrase = bar >> 2;
    const jitter = (hash(step * 8 + this.channel) & 7) * .0016;
    if (this.channel === 0) {
      const chord = country[bar & 3], pick = pickings[(phrase + 1) & 3], n = chord[pick[i]] + 12;
      this.note(n, 'triangle', time + jitter, beat * .78, i % 2 ? .095 : .135);
      this.note(n + 12, 'sine', time + .004, .105, .043);
      if (i === 0 || i === 4) this.note(chord[0] - 12 + (i ? 7 : 0), 'sine', time, beat * 1.18, .21);
      if (i === 2 || i === 6) this.hit(time, false, .084, .085);
      if (i % 2) this.hit(time + .014 + jitter, true, .051, .078);
      if (phrase === 1 && i === 4) this.note(chord[0] + 7, 'triangle', time, beat * 1.4, .06, .08);
      if (phrase === 2 && (i === 3 || i === 7)) this.note(chord[2] + 24, 'sine', time + beat * .3, beat * .38, .052);
      if (phrase === 3 && i === 6) this.note(chord[3] + 12, 'triangle', time, beat * .95, .07, .05);
    } else if (this.channel === 1) {
      const chord = glass[bar & 3];
      if (!(i % 2) || (phrase === 3 && i === 7)) this.kick(time);
      if (i === 2 || i === 6) this.hit(time + .012, false, .12, .22);
      if (i % 2) {
        this.hit(time + jitter, true, .095, .145);
        this.note(chord[0] - 12, 'triangle', time, beat * .36, .21);
      }
      if (i === 1 || i === 5) {
        for (let k = 1; k < 4; k++) this.note(chord[k] + 12, 'triangle', time + jitter, beat * .70, .072, .022);
      }
      if (phrase > 0 && (i === 3 || i === 7)) {
        for (let k = 0; k < 4; k++) this.note(chord[(k + phrase) % chord.length] + 24, 'sine', time + k * beat * .125, beat * .17, .042, .01);
      }
      if (i % 2 === (bar + phrase) % 2) this.note(chord[0] + 12 + intervals[(i + phrase * 2) & 7], 'sine', time, beat * .48, .095);
      if (phrase === 3 && i === 0) {
        for (let k = 1; k < chord.length; k++) this.note(chord[k] + 12, 'sine', time + k * .008, beat * 1.7, .038, .06);
      }
    } else {
      const chord = blue[bar & 3];
      if (i === 0 || (phrase === 2 && i === 5)) {
        for (let k = 1; k < chord.length; k++) {
          this.note(chord[k], 'sine', time + k * .006, beat * (i ? .96 : 2.45), .095, .019);
          this.note(chord[k] + 12, 'sine', time + k * .006, .19, .024);
        }
      }
      if (!(i % 2)) {
        this.note(chord[0] + (i === 4 ? 7 : i === 6 ? 10 : 0), 'triangle', time + .012, beat * .72, .17);
        this.hit(time, true, .17, .068);
      }
      if (i === 3 || i === 7) this.hit(time + beat * .14, true, .09, .055);
      if (i === 2 || i === 6) this.hit(time, false, .12, .090);
      if (i === 0 && phrase % 2 === 0) {
        for (let k = 0; k < chord.length; k++) this.note(chord[k], 'sine', time + k * .012, beat * 4.4, .026, .4);
      }
      if (phrase === 1 && (i === 1 || i === 5)) this.note(chord[2] + 24, 'sine', time + beat * .32, beat * 1.15, .05, .14);
      if (phrase === 3 && i === 4) this.note(chord[3] + 12, 'triangle', time, beat * 1.9, .055, .07);
    }
    this.step = (this.step + 1) % 128;
  }

  private nextShape(unit: SirenUnit) {
    if (!unit.bag.length) {
      unit.bag = sirenShapes.map((_, i) => i);
      for (let i = unit.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [unit.bag[i], unit.bag[j]] = [unit.bag[j], unit.bag[i]];
      }
      if (unit.bag[unit.bag.length - 1] === unit.shape) {
        const j = Math.floor(this.rand() * (unit.bag.length - 1));
        [unit.bag[unit.bag.length - 1], unit.bag[j]] = [unit.bag[j], unit.bag[unit.bag.length - 1]];
      }
    }
    return unit.bag.pop()!;
  }

  private sirenTick(dt: number, time: number, stars: number, cue?: SirenCue | number) {
    const distance = typeof cue === 'number' ? cue : cue?.distance;
    const explicit = typeof cue === 'number' ? undefined : cue?.intensity;
    const near = distance == null ? .7 : Number.isFinite(distance) ? clamp01(1 - (distance - 8) / 132) : 0;
    const level = explicit != null ? clamp01(explicit) : stars > 0 ? clamp01((.4 + .2 * stars) * near) : 0;
    this.power = level;
    this.sirenTone!.frequency.setTargetAtTime(640 + 3900 * near, time, .18);
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (level <= .015 || i >= stars) {
        unit.gain.gain.setTargetAtTime(0, time, .09);
        continue;
      }
      unit.phase += dt * unit.rate / sirenSpans[unit.shape];
      if (unit.phase >= 1) {
        unit.phase %= 1;
        unit.shape = this.nextShape(unit);
        unit.rate = .92 + this.rand() * .16;
        unit.tune = .982 + this.rand() * .036;
      }
      const [frequency, amp] = sirenShapes[unit.shape](unit.phase);
      unit.osc.frequency.setTargetAtTime(frequency * unit.tune, time, .022);
      unit.gain.gain.setTargetAtTime(.085 * level * sirenWeights[i] * amp, time, .03);
    }
    if (this.driving) this.radio.gain.setTargetAtTime(this.radioLevel() * (1 - .5 * level), time, .18);
  }

  update(dt: number, speed: number, inCar: boolean, stars: number, cue?: SirenCue | number) {
    const ctx = this.ctx;
    if (!ctx || this.stopped || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (inCar !== this.driving) {
      this.driving = inCar;
      this.radio.gain.cancelScheduledValues(t);
      this.radio.gain.setTargetAtTime(this.radioLevel(), t, inCar ? .19 : .07);
      this.next = t + .035;
      this.controlTick = 0;
    }
    this.controlTick -= dt;
    if (this.controlTick <= 0) {
      const seconds = Math.max(.025, .05 - this.controlTick);
      this.controlTick = .05;
      const v = Math.min(Math.abs(speed), 88);
      const acceleration = Math.max(-1, Math.min(1, (v - this.previousSpeed) / (seconds * 6)));
      this.previousSpeed = v;
      this.load += (acceleration - this.load) * .19;
      const gear = Math.min(4, Math.floor(v / 9));
      const rpm = 35 + v * 2.05 - gear * 12 + this.load * 6 + Math.sin(t * 11.4) * .58;
      this.exhaust.frequency.setTargetAtTime(rpm, t, .08);
      this.firing.frequency.setTargetAtTime(rpm * .507, t, .10);
      this.muffler.frequency.setTargetAtTime(125 + v * 9 + Math.max(0, this.load) * 110, t, .12);
      this.engine.gain.setTargetAtTime(inCar ? .085 + Math.min(v * .0021, .062) : 0, t, .095);
      this.air.gain.setTargetAtTime(inCar ? Math.min(.096, v * .0024) : 0, t, .16);
      this.sirenTick(seconds, t, stars, cue);
    }
    if (inCar) {
      const beat = 60 / tempo[this.channel];
      if (this.next < t) this.next = t + .018;
      while (this.next < t + .13) {
        this.sequence(this.next, beat);
        this.next += beat * .5;
      }
    }
  }
}
