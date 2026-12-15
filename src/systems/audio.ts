import { RadioProgram, radioStations } from './radio';
import { forwardGearIndex } from '../core/drivetrain';

const preferenceKey = 'ozark-after-hours.audio';
const storage = () => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const TAU = Math.PI * 2;
const clamp01 = (n: number) => n < 0 ? 0 : n > 1 ? 1 : n;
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

/**
 * What hit what. body: a vehicle strikes a person (thump, then hood metal and
 * windscreen glass as the strike grows). land: a thrown body meets the ground.
 * wall and traffic: the driven vehicle crashes (thump, crumpling metal, glass when hard).
 */
export type ImpactSound = 'body' | 'land' | 'wall' | 'traffic' | 'glass';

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
  private program?: RadioProgram;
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
  private phoneDuckUntil = 0;
  private scannerUntil = 0;
  private driving = false;
  private controlTick = 0;
  private previousSpeed = 0;
  private load = 0;
  private power = 0;
  private rand: () => number;
  private lastImpact: Record<ImpactSound, number> = { body: -1, land: -1, wall: -1, traffic: -1, glass: -1 };
  private impactCount = 0;

  constructor(seed?: number) {
    const clock = typeof performance === 'undefined' ? 0 : performance.now();
    this.rand = mulberry(seed ?? ((Date.now() ^ Math.floor(clock * 1000)) >>> 0));
    const saved = this.saved();
    if (saved) {
      if (typeof saved.channel === 'number' && Number.isInteger(saved.channel) && saved.channel >= 0 && saved.channel < radioStations.length) this.channel = saved.channel;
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

  get station() { return radioStations[this.channel].name; }
  get nowPlaying() { return this.program?.nowPlaying ?? ''; }
  get muted() { return this.silent; }
  /**
   * The AudioContext and master gain for round-three ambience, or null before
   * the first input unlocks sound. The master gain falls to 0 while the game is
   * paused; connect a bus into it rather than into the destination.
   */
  output(): { context: AudioContext; master: GainNode } | null {
    return this.ctx ? { context: this.ctx, master: this.master } : null;
  }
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
      this.program = new RadioProgram(ctx, this.mix, this.channel);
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
    this.syncRadio();
    this.program?.retry();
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

  private radioLevel(time: number) {
    if (this.silent || this.stopped || !this.driving) return 0;
    const phoneDuck = time < this.phoneDuckUntil ? .42 : 1;
    return .73 * phoneDuck * (1 - .5 * this.power);
  }

  private syncRadio(timeConstant = .06) {
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    this.program?.setActive(this.driving && !this.silent && !this.stopped);
    this.radio.gain.cancelScheduledValues(time);
    this.radio.gain.setTargetAtTime(this.radioLevel(time), time, timeConstant);
  }

  vehicle(inCar: boolean) {
    if (inCar === this.driving) return;
    this.driving = inCar;
    this.controlTick = 0;
    this.syncRadio(inCar ? .12 : .045);
  }

  toggleMute(state = !this.silent) {
    this.silent = state;
    this.persist();
    this.syncRadio(.04);
    return this.silent;
  }

  cycle(direction: -1 | 1 = 1) {
    this.channel = (this.channel + direction + radioStations.length) % radioStations.length;
    this.persist();
    this.program?.tune(this.channel);
    if (this.ctx && this.driving && !this.silent && !this.stopped) this.tuning(this.ctx.currentTime, .085);
  }

  pause(paused: boolean) {
    this.stopped = paused;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(paused ? 0 : .41, this.ctx.currentTime, .035);
    this.syncRadio();
  }

  phoneRing() {
    const ctx = this.ctx;
    if (!ctx || this.stopped || ctx.state !== 'running') return false;
    const t = ctx.currentTime + .03;
    this.chime(t, 74, .15);
    this.chime(t + .28, 78, .13);
    this.phoneDuckUntil = t + .9;
    if (this.driving) this.syncRadio(.04);
    return true;
  }

  patrolBark() {
    const ctx = this.ctx;
    if (!ctx || this.stopped || ctx.state !== 'running') return false;
    const voice = ctx.createOscillator(), noise = ctx.createBufferSource();
    const tone = ctx.createBiquadFilter(), output = this.bus(this.master, 0);
    const now = ctx.currentTime;
    tone.type = 'bandpass';
    tone.frequency.setValueAtTime(690, now);
    tone.frequency.exponentialRampToValueAtTime(350, now + .17);
    tone.Q.value = .72;
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(225, now);
    voice.frequency.exponentialRampToValueAtTime(96, now + .17);
    noise.buffer = this.noise;
    output.gain.setValueAtTime(.001, now);
    output.gain.exponentialRampToValueAtTime(.18, now + .026);
    output.gain.exponentialRampToValueAtTime(.001, now + .21);
    voice.connect(tone);
    noise.connect(tone);
    tone.connect(output);
    voice.onended = () => { voice.disconnect(); noise.disconnect(); tone.disconnect(); output.disconnect() };
    noise.start(now, .22, .23);
    voice.start(now);
    voice.stop(now + .23);
    return true;
  }

  scannerChirp(spoken: boolean) {
    const ctx = this.ctx;
    if (!ctx || this.silent || this.stopped || ctx.state !== 'running' || ctx.currentTime < this.scannerUntil) return false;
    const start = ctx.currentTime + .012;
    const duration = spoken ? .14 : .72;
    this.scannerUntil = start + duration;
    const noise = ctx.createBufferSource(), carrier = ctx.createOscillator(), filter = ctx.createBiquadFilter();
    const output = this.bus(this.master, 0);
    const level = spoken ? .052 : .084;
    filter.type = 'bandpass';
    filter.frequency.value = 1460;
    filter.Q.value = .9;
    noise.buffer = this.noise;
    noise.connect(filter);
    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(1020, start);
    carrier.frequency.exponentialRampToValueAtTime(470, start + .07);
    carrier.connect(filter);
    filter.connect(output);
    output.gain.setValueAtTime(.0001, start);
    output.gain.exponentialRampToValueAtTime(level, start + .028);
    output.gain.exponentialRampToValueAtTime(.001, start + .12);
    if (!spoken) {
      for (const [offset, bend] of [[.18, 410], [.38, 570], [.55, 360]]) {
        carrier.frequency.setValueAtTime(bend, start + offset);
        output.gain.exponentialRampToValueAtTime(level * .62, start + offset + .04);
        output.gain.exponentialRampToValueAtTime(.001, start + offset + .135);
      }
    }
    output.gain.exponentialRampToValueAtTime(.0001, start + duration);
    carrier.onended = () => { carrier.disconnect(); noise.disconnect(); filter.disconnect(); output.disconnect() };
    noise.start(start, .20, duration);
    carrier.start(start);
    carrier.stop(start + duration);
    return true;
  }

  vehicleHorn() {
    const ctx=this.ctx;
    if(!ctx||this.stopped||ctx.state!=='running')return;
    const start=ctx.currentTime, gain=this.bus(this.master,.0001);
    gain.gain.setTargetAtTime(.09,start,.015);
    gain.gain.setTargetAtTime(.0001,start+.15,.03);
    for(const frequency of [330,415]){
      const voice=ctx.createOscillator();
      voice.type='triangle';voice.frequency.value=frequency;voice.connect(gain);
      voice.onended=()=>{voice.disconnect();if(frequency===415)gain.disconnect()};
      voice.start(start);voice.stop(start+.29);
    }
  }

  /** Impact sounds started since load (for the ?verify proof). */
  get impacts() { return this.impactCount; }

  /**
   * A synthesised impact: a 90 to 45 Hz body thump with a low-passed noise burst, plus
   * metal and glass layers chosen by kind and strength (0..1). gain (0..1) is the level
   * after distance; the timbre follows strength alone. Respects mute and pause.
   */
  impact(strength: number, kind: ImpactSound = 'body', gain = 1) {
    const ctx = this.ctx;
    if (!ctx || this.silent || this.stopped || ctx.state !== 'running') return false;
    const s = clamp01(strength), level = clamp01(gain) * (kind === 'land' ? .5 : 1) * (.32 + .68 * s);
    if (level < .01) return false;
    const now = ctx.currentTime;
    if (now - this.lastImpact[kind] < .045) return false;
    this.lastImpact[kind] = now;
    this.impactCount++;
    const t = now + .004;
    const out = this.bus(this.master, 1);
    const nodes: AudioNode[] = [out];
    let end = t + .4;
    const envelope = (node: GainNode, peak: number, attack: number, decay: number, at = t) => {
      node.gain.setValueAtTime(.0001, at);
      node.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), at + attack);
      node.gain.exponentialRampToValueAtTime(.0001, at + attack + decay);
      end = Math.max(end, at + attack + decay + .02);
    };
    const sources: AudioScheduledSourceNode[] = [];
    const noise = (type: BiquadFilterType, from: number, to: number, q: number, peak: number, decay: number, at = t) => {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), amp = ctx.createGain();
      src.buffer = this.noise;
      filter.type = type; filter.Q.value = q;
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.exponentialRampToValueAtTime(to, at + decay);
      envelope(amp, peak, .003, decay, at);
      src.connect(filter); filter.connect(amp); amp.connect(out);
      src.start(at, this.rand() * .7, decay + .05);
      sources.push(src); nodes.push(src, filter, amp);
    };
    const tone = (type: OscillatorType, from: number, to: number, peak: number, decay: number, at = t, output: AudioNode = out) => {
      const osc = ctx.createOscillator(), amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, at);
      if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + decay * .8);
      envelope(amp, peak, .004, decay, at);
      osc.connect(amp); amp.connect(output);
      osc.start(at); osc.stop(at + decay + .03);
      sources.push(osc); nodes.push(osc, amp);
    };
    const crash = kind === 'wall' || kind === 'traffic';
    if(kind!=='glass'){
      // A window break has the brittle crack and pings without crash thump.
      tone('sine', 90 + 30 * s, 45, .62 * level, .2 + .14 * s);
      noise('lowpass', 1100 + 900 * s, 260, .7, .34 * level, .1 + .08 * s);
    }
    if (crash || (kind === 'body' && s > .28)) {
      // Sheet metal: inharmonic partials through a resonant band, plus a gritty crunch.
      const ring = ctx.createBiquadFilter();
      ring.type = 'bandpass'; ring.frequency.value = crash ? 1250 : 1650; ring.Q.value = 1.6;
      ring.connect(out); nodes.push(ring);
      const metal = (crash ? .32 : .2) * level * (crash ? .5 + .5 * s : (s - .2) * 1.25);
      for (const partial of [1, 2.37, 4.61]) {
        const f = (crash ? 360 : 470) * partial * (.94 + this.rand() * .12);
        tone('triangle', f, f * .93, metal / partial ** .4, .16 + .22 * s / partial, t + this.rand() * .012, ring);
      }
      noise('highpass', 2400, 1400, .8, (crash ? .3 : .16) * level * s, .07 + .12 * s);
    }
    if (kind === 'glass' || (kind === 'body' && s > .5) || (crash && s > .55)) {
      // Glass: a sharp crack, then scattered small pings.
      noise('highpass', 5200, 3600, .9, (kind==='glass'?.46:.22) * level, .05, t + .01);
      const pings = crash || kind === 'glass' ? 9 : 5;
      for (let i = 0; i < pings; i++) {
        const at = t + .03 + this.rand() * (crash ? .42 : .22);
        tone('sine', 2600 + this.rand() * 4400, 2400 + this.rand() * 3000, (.035 + .03 * this.rand()) * level, .03 + this.rand() * .05, at);
      }
    }
    const last = sources[0];
    last.onended = () => {
      // The thump ends first; release the whole graph once the longest layer is done.
      setTimeout(() => { for (const node of nodes) node.disconnect(); }, Math.max(0, (end - t) * 1000 - 150));
    };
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
    if (this.driving) this.radio.gain.setTargetAtTime(this.radioLevel(time), time, .18);
  }

  update(dt: number, speed: number, inCar: boolean, stars: number, cue?: SirenCue | number) {
    this.vehicle(inCar);
    const ctx = this.ctx;
    if (!ctx || this.stopped || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.controlTick -= dt;
    if (this.controlTick <= 0) {
      const seconds = Math.max(.025, .05 - this.controlTick);
      this.controlTick = .05;
      const v = Math.min(Math.abs(speed), 88);
      const acceleration = Math.max(-1, Math.min(1, (v - this.previousSpeed) / (seconds * 6)));
      this.previousSpeed = v;
      this.load += (acceleration - this.load) * .19;
      const gear = forwardGearIndex(v);
      const rpm = 35 + v * 2.05 - gear * 12 + this.load * 6 + Math.sin(t * 11.4) * .58;
      this.exhaust.frequency.setTargetAtTime(rpm, t, .08);
      this.firing.frequency.setTargetAtTime(rpm * .507, t, .10);
      this.muffler.frequency.setTargetAtTime(125 + v * 9 + Math.max(0, this.load) * 110, t, .12);
      this.engine.gain.setTargetAtTime(inCar ? .085 + Math.min(v * .0021, .062) : 0, t, .095);
      this.air.gain.setTargetAtTime(inCar ? Math.min(.096, v * .0024) : 0, t, .16);
      this.sirenTick(seconds, t, stars, cue);
    }
  }
}
