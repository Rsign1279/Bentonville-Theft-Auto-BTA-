/** The regional clock advances one game hour per 90 seconds at its default rate. */
export const regionalDaySeconds = 36 * 60;
export const ordinaryDaySeconds = 33 * 24;
export const regionalWeatherSeed = 83971;

const FRONT_SPACING = 396;
const MAP_LIMIT = 2400;
const TAU = Math.PI * 2;
const MAX_SAVED_SECONDS = 365 * 86400;

export type RegionalConditions = 'Clear' | 'Clouding over' | 'Showers' | 'Storm' | 'Clearing';
export type Pavement = 'ordinary' | 'sunny' | 'shaded';

export interface RegionalWeatherState {
  version: 1;
  seed: number;
  elapsed: number;
}

export interface RegionalWeatherReading {
  condition: RegionalConditions;
  cloud: number;
  rain: number;
  pavement: number;
  windX: number;
  windZ: number;
}

interface Front {
  arrival: number;
  axisX: number;
  axisZ: number;
  drift: number;
  track: number;
  extent: number;
  strength: number;
  phase: number;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

function blend(begin: number, end: number, value: number) {
  const progress = clamp01((value - begin) / (end - begin));
  return progress * progress * (3 - 2 * progress);
}

function coord(value: number) {
  return Number.isFinite(value) ? Math.max(-MAP_LIMIT, Math.min(MAP_LIMIT, value)) : 0;
}

function seedBits(seed: number, index: number, channel: number) {
  let hash = seed ^ Math.imul(index ^ 0x7f4a7c15, 0x9e3779b1) ^ Math.imul(channel, 0x6c8e9cf5);
  hash = Math.imul(hash ^ (hash >>> 16), 0x21f0aaad);
  hash = Math.imul(hash ^ (hash >>> 15), 0x735a2d97);
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296;
}

function makeFront(seed: number, index: number): Front {
  const angle = -.55 + seedBits(seed, index, 1) * 1.1;
  // Every second front crosses town. The others track through different
  // parts of the region so downtown can stay dry through a distant storm.
  const crossTown = index % 2 === 0;
  const offset = seedBits(seed, index, 2) * 2 - 1;
  return {
    arrival: index * FRONT_SPACING + 140 + seedBits(seed, index, 3) * 70,
    axisX: Math.cos(angle),
    axisZ: Math.sin(angle),
    drift: 13 + seedBits(seed, index, 4) * 6,
    track: crossTown ? offset * 310 : offset * 1570,
    extent: 580 + seedBits(seed, index, 5) * 720,
    strength: (crossTown ? .77 : .49) + seedBits(seed, index, 6) * (crossTown ? .23 : .48),
    phase: seedBits(seed, index, 7) * TAU,
  };
}

function validSeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

function validElapsed(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_SAVED_SECONDS;
}

export function readRegionalWeather(value: unknown): RegionalWeatherState | null {
  if (!value || typeof value !== 'object') return null;
  const {version, seed, elapsed} = value as Record<string, unknown>;
  return version === 1 && validSeed(seed) && validElapsed(elapsed) ? {version, seed, elapsed} : null;
}

/**
 * Defines the regional conditions at any location from the game clock alone.
 * No tile needs a simulation or a saved history to keep drying offscreen.
 */
export class RegionalWeather {
  private elapsed = 0;
  private seed: number;
  private cachedBlock = Infinity;
  private fronts: Front[] = [];

  constructor(seed = regionalWeatherSeed) {
    this.seed = validSeed(seed) ? seed : regionalWeatherSeed;
  }

  get seconds() { return this.elapsed; }

  advance(seconds: number) {
    if (Number.isFinite(seconds) && seconds > 0) this.elapsed = Math.min(MAX_SAVED_SECONDS, this.elapsed + seconds);
  }

  reset(seed = this.seed) {
    this.seed = validSeed(seed) ? seed : regionalWeatherSeed;
    this.elapsed = 0;
    this.cachedBlock = Infinity;
  }

  snapshot(): RegionalWeatherState {
    return {version: 1, elapsed: this.elapsed, seed: this.seed};
  }

  restore(value: unknown) {
    const state = readRegionalWeather(value);
    if (!state) return false;
    this.reset(state.seed);
    this.elapsed = state.elapsed;
    return true;
  }

  /** Offsets time for forecasts without altering the simulation clock. */
  sample(x: number, z: number, pavement: Pavement = 'ordinary', secondsAhead = 0): RegionalWeatherReading {
    const time = this.elapsed + (Number.isFinite(secondsAhead) ? Math.max(-600, Math.min(600, secondsAhead)) : 0);
    x = coord(x);
    z = coord(z);
    const block = Math.floor(time / FRONT_SPACING);
    if (this.cachedBlock !== block) {
      this.fronts = [block - 1, block, block + 1].map(index => makeFront(this.seed, index));
      this.cachedBlock = block;
    }

    const microclimate = .5 + .5 * Math.sin(x * .008 + z * .0041) * Math.cos(z * .0097 - x * .0023);
    const retention = pavement === 'sunny' ? .64 : pavement === 'shaded' ? 1.42 : 1;
    const dryingTime = (58 + microclimate * 51) * retention;
    let cloud = .12 + .07 * Math.sin(time * .011 + x * .0016 - z * .0009);
    let rain = 0;
    let surface = 0;
    let windX = 2.4 + .85 * Math.sin(time * .018 + z * .002);
    let windZ = -.55 + 1.15 * Math.cos(time * .015 + x * .0013);

    for (const front of this.fronts) {
      const distanceAlong = x * front.axisX + z * front.axisZ;
      const age = time - front.arrival - distanceAlong / front.drift;
      if (age < -92 || age > Math.max(89, 47 + dryingTime)) continue;
      const distanceAcross = z * front.axisX - x * front.axisZ - front.track;
      const contour = 69 * Math.sin(distanceAlong * .003 + front.phase);
      const across = Math.abs(distanceAcross + contour) / front.extent;
      const coverage = 1 - blend(.4, 1.24, across);
      const sky = (1 - blend(.6, 1.46, across)) * blend(-92, -26, age) * (1 - blend(25, 89, age));
      const downpour = front.strength * coverage * blend(-28, 2, age) * (1 - blend(15, 47, age));
      const moisture = front.strength * coverage * blend(-19, 18, age) * (1 - blend(47, 47 + dryingTime, age));
      cloud += (1 - cloud) * sky;
      rain += (1 - rain) * downpour;
      surface += (1 - surface) * moisture;
      const gust = sky * (.48 + .52 * front.strength) * (3.2 + 5.4 * (.5 + .5 * Math.sin(time * .24 + front.phase + distanceAcross * .004)));
      windX += front.axisX * gust;
      windZ += front.axisZ * gust - sky * (distanceAcross / (front.extent * 1.7));
    }

    const condition = rain >= .64 ? 'Storm' : rain >= .08 ? 'Showers' :
      surface > .11 ? 'Clearing' : cloud > .32 ? 'Clouding over' : 'Clear';
    return {condition, cloud, rain, pavement: surface, windX, windZ};
  }
}
