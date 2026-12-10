import * as T from 'three';
import { OZARK_CANOPY_ANCHORS, type CanopyAnchor } from './remasterFoliage';
import type { Quality } from '../core/graphics';

/*
 * December night dressing for Bentonville Square: warm tree wraps, lamp pools,
 * event garlands and a bounded set of real point lights. Everything is
 * procedural — no textures, photos or files are read, and no structures are
 * added. The wrapped trees are the authored square trees exposed by
 * `OZARK_CANOPY_ANCHORS`; the lamp and arch positions mirror `City.square()`.

 * Attach (two lines, both outside this file):
 *
 *   const winter = installSquareWinterLights(scene, {quality});
 *   // inside draw(), after foliage(dt, quality):
 *   winter.update(dt, weather.night, quality, camera);
 *
 * `update` costs three uniform writes per frame plus one nearest-lamp
 * retarget every 0.4 s. Quality only moves an instance draw range, so
 * switching presets at runtime never rebuilds geometry or recompiles shaders.
 */

export type WinterLightsQuality = Quality;

export type LampAnchor = { readonly x: number; readonly z: number; readonly h: number };

/** Arches over the south walk, as built by `City.square()`: apex minus a sag term. */
export type ArchSpan = {
  readonly z: number;
  readonly half: number;
  readonly apex: number;
  readonly drop: number;
};

export const SQUARE_LAMPS: readonly LampAnchor[] = [
  { x: -27.5, z: -25.5, h: 5.9 },
  { x: 27.5, z: -25.5, h: 5.9 },
  { x: -27.5, z: 25.5, h: 5.9 },
  { x: 27.5, z: 25.5, h: 5.9 },
  { x: -11.5, z: 24.6, h: 4.4 },
  { x: 11.5, z: 24.6, h: 4.4 },
];

export const SQUARE_ARCHES: readonly ArchSpan[] = [
  { z: 21.8, half: 27.5, apex: 6.22, drop: 3.8 },
  { z: 28, half: 27.5, apex: 6.22, drop: 3.8 },
];

export type WinterLightPoint = {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  size: number;
  phase: number;
  strand: number;
  strandId: number;
  gain: number;
  tier: 0 | 1 | 2;
};

export type WinterLightPool = {
  x: number;
  y: number;
  z: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  gain: number;
  tier: 0 | 1 | 2;
};

export type WinterLightCandidate = { x: number; y: number; z: number };

export type WinterLightsPlan = {
  anchors: readonly CanopyAnchor[];
  lamps: readonly LampAnchor[];
  points: WinterLightPoint[];
  halos: WinterLightPoint[];
  pools: WinterLightPool[];
  lights: WinterLightCandidate[];
  /** Cumulative instance counts per preset: index 0 = performance, 1 = balanced, 2 = cinematic. */
  counts: readonly { points: number; halos: number; pools: number }[];
  wrappedTrees: readonly { id: string; tier: 0 | 1 | 2 }[];
};

export type WinterLightsOptions = {
  seed?: number;
  anchors?: readonly CanopyAnchor[];
  lamps?: readonly LampAnchor[];
  arch?: readonly ArchSpan[];
  groundY?: number;
  /** Anchor that carries the multicoloured event-tree accents; null to keep every tree warm. */
  multicolour?: string | null;
  /** Base candela of each real point light. */
  lightIntensity?: number;
};

export const WINTER_LIGHTS_CEILING = { points: 13000, halos: 96, pools: 32, lights: 4 } as const;

/** Cumulative instance ceilings per preset: [performance, balanced, cinematic]. */
const POINT_CAPS = [2000, 7000, WINTER_LIGHTS_CEILING.points] as const;
const HALO_CAPS = [16, 72, WINTER_LIGHTS_CEILING.halos] as const;
const POOL_CAPS = [12, 24, WINTER_LIGHTS_CEILING.pools] as const;

const TAU = Math.PI * 2;
const QUALITY_TIER: Record<WinterLightsQuality, 0 | 1 | 2> = { performance: 0, balanced: 1, cinematic: 2 };
const FADE_END = [70, 100, 140] as const;
const LIGHT_COUNT = [0, 2, 4] as const;

const srgbToLinear = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const rgb = (hex: number): readonly [number, number, number] => [
  srgbToLinear((hex >> 16) & 255),
  srgbToLinear((hex >> 8) & 255),
  srgbToLinear(hex & 255),
];

const WARM = [rgb(0xffcf8f), rgb(0xffd79f), rgb(0xffdca6), rgb(0xffc67d), rgb(0xffe6bd), rgb(0xffb878)] as const;
const LAMP_WARM = rgb(0xffd9a8);
const FESTIVE = [rgb(0xff5a46), rgb(0xffb63d), rgb(0x3ee08f), rgb(0x59a8ff), rgb(0xff7ac6)] as const;

const clamp = (n: number, lo: number, hi: number) => (n < lo ? lo : n > hi ? hi : n);

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const archHeight = (span: ArchSpan, x: number) => {
  const first = x < 0 ? -span.half : 0;
  const t = clamp((x - first) / span.half, 0, 1);
  return span.apex - span.drop * t * (1 - t);
};

type Emitter = {
  rng: () => number;
  tier: 0 | 1 | 2;
};

/**
 * Density rule: every sample drawn at the fine spacing is given a layer by a
 * stable hash of its index, so a preset shows an even random subset of the wrap
 * instead of a regular, obviously thinned spiral.
 */
const layered = (index: number): 0 | 1 | 2 => {
  const h = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  const u = h - Math.floor(h);
  return u < 0.3 ? 0 : u < 0.62 ? 1 : 2;
};

type Sink = { points: WinterLightPoint[]; halos: WinterLightPoint[]; pools: WinterLightPool[] };

function addPoint(
  sink: Sink,
  e: Emitter,
  x: number,
  y: number,
  z: number,
  color: readonly [number, number, number],
  size: number,
  gain: number,
  strand = -1,
  layer: 0 | 1 | 2 = layered(0),
  strandId = -1,
) {
  const tier = Math.min(2, e.tier + layer) as 0 | 1 | 2;
  sink.points.push({ x, y, z, r: color[0], g: color[1], b: color[2], size, phase: e.rng(), strand, strandId, gain, tier });
}

function addHalo(sink: Sink, tier: 0 | 1 | 2, x: number, y: number, z: number, size: number, gain: number) {
  sink.halos.push({ x, y, z, r: 1, g: 1, b: 1, size, phase: 0, strand: -1, strandId: -1, gain, tier });
}

/**
 * Spiral cable between two points, with lamps spaced by arc length.
 * `emit` receives the position and the normalised progress along the axis.
 */
function helix(
  a: T.Vector3,
  b: T.Vector3,
  r0: number,
  r1: number,
  pitch: number,
  arcStep: number,
  phase: number,
  emit: (x: number, y: number, z: number, t: number, index: number) => void,
) {
  const axis = new T.Vector3().subVectors(b, a);
  const length = axis.length();
  if (length < 0.05) return;
  axis.multiplyScalar(1 / length);
  const helper = Math.abs(axis.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
  const e1 = new T.Vector3().crossVectors(axis, helper).normalize();
  const e2 = new T.Vector3().crossVectors(axis, e1).normalize();
  let t = 0;
  let angle = phase;
  let index = 0;
  while (t < length) {
    const radius = Math.max(0.03, r0 + (r1 - r0) * (t / length));
    const dTheta = arcStep / radius;
    angle += dTheta;
    t += (dTheta / TAU) * pitch;
    if (t >= length) break;
    const c = Math.cos(angle) * radius;
    const s = Math.sin(angle) * radius;
    emit(
      a.x + axis.x * t + e1.x * c + e2.x * s,
      a.y + axis.y * t + e1.y * c + e2.y * s,
      a.z + axis.z * t + e1.z * c + e2.z * s,
      t / length,
      index++,
    );
  }
}

const anchorTier = (a: CanopyAnchor): 0 | 1 | 2 => (a.id.startsWith('plaza-') ? 0 : a.species === 'ornamental' ? 2 : 1);

const TRUNK_STEP = 0.15;
const LIMB_STEP = 0.175;
const TWIG_STEP = 0.2;
const TRUNK_PITCH = 0.13;

function wrapTree(sink: Sink, anchor: CanopyAnchor, rng: () => number, festive: boolean, groundY: number) {
  const tier = anchorTier(anchor);
  const e: Emitter = { rng, tier };
  const baseRadius = clamp(anchor.spread * 0.024, 0.24, 0.46);
  const trunkBottom = anchor.species === 'ornamental' ? 0.95 : 0.55;
  const trunkTop = Math.max(trunkBottom + 0.4, anchor.limb);
  const a = new T.Vector3(anchor.x, trunkBottom, anchor.z);
  const b = new T.Vector3(anchor.x, trunkTop, anchor.z);

  helix(a, b, baseRadius, baseRadius * 0.76, TRUNK_PITCH, TRUNK_STEP, rng() * TAU, (x, y, z, _t, i) => {
    const color = WARM[Math.floor(rng() * WARM.length)];
    addPoint(sink, e, x, y, z, color, 0.145 + rng() * 0.03, 1.9 + rng() * 0.7, -1, layered(i));
  });
  sink.pools.push({
    x: anchor.x,
    y: groundY,
    z: anchor.z,
    radius: anchor.species === 'ornamental' ? 1.9 : 3.1,
    r: LAMP_WARM[0],
    g: LAMP_WARM[1],
    b: LAMP_WARM[2],
    gain: anchor.species === 'ornamental' ? 0.22 : 0.34,
    tier,
  });

  const limbs = anchor.species === 'ornamental' ? 4 : 5;
  const limbLength = anchor.spread * (anchor.species === 'ornamental' ? 0.2 : 0.22);
  for (let k = 0; k < limbs; k++) {
    const azimuth = (k / limbs) * TAU + (rng() - 0.5) * 0.7;
    const elevation = (42 + rng() * 24) * (Math.PI / 180);
    const length = limbLength * (0.78 + rng() * 0.44);
    const start = new T.Vector3(anchor.x + Math.cos(azimuth) * 0.18, trunkTop - 0.1, anchor.z + Math.sin(azimuth) * 0.18);
    const end = new T.Vector3(
      start.x + Math.cos(azimuth) * Math.cos(elevation) * length,
      start.y + Math.sin(elevation) * length,
      start.z + Math.sin(azimuth) * Math.cos(elevation) * length,
    );
    const limbColor = FESTIVE[k % FESTIVE.length];
    helix(start, end, 0.1, 0.05, 0.16, LIMB_STEP, rng() * TAU, (x, y, z, _t, i) => {
      const accent = festive && rng() < 0.22;
      const color = accent ? limbColor : WARM[Math.floor(rng() * WARM.length)];
      addPoint(sink, e, x, y, z, color, 0.135 + rng() * 0.03, accent ? 2.6 : 1.8 + rng() * 0.7, -1, layered(i + 1));
    });

    for (let w = 0; w < 2; w++) {
      const twigAzimuth = azimuth + (w === 0 ? 0.7 : -0.7) + (rng() - 0.5) * 0.5;
      const twigLength = length * (0.36 + rng() * 0.18);
      const twigStart = new T.Vector3(start.x + (end.x - start.x) * 0.72, start.y + (end.y - start.y) * 0.72, start.z + (end.z - start.z) * 0.72);
      const twigEnd = new T.Vector3(
        twigStart.x + Math.cos(twigAzimuth) * twigLength * 0.7,
        twigStart.y + twigLength * 0.72,
        twigStart.z + Math.sin(twigAzimuth) * twigLength * 0.7,
      );
      helix(twigStart, twigEnd, 0.055, 0.03, 0.14, TWIG_STEP, rng() * TAU, (x, y, z, _t, i) => {
        const accent = festive && rng() < 0.3;
        const color = accent ? FESTIVE[Math.floor(rng() * FESTIVE.length)] : WARM[Math.floor(rng() * WARM.length)];
        addPoint(sink, e, x, y, z, color, 0.12 + rng() * 0.025, accent ? 2.3 : 1.6 + rng() * 0.6, -1, layered(i + 1));
      });
    }
  }

  if (anchor.species !== 'ornamental') {
    const crownY = (anchor.base + anchor.top) * 0.5;
    const crownR = anchor.spread * 0.4;
    for (let i = 0; i < 56; i++) {
      const theta = rng() * TAU;
      const height = (rng() - 0.5) * (anchor.top - anchor.base) * 0.9;
      const radius = crownR * Math.pow(rng(), 0.35);
      const color = WARM[Math.floor(rng() * WARM.length)];
      addPoint(
        sink,
        { rng, tier: 2 },
        anchor.x + Math.cos(theta) * radius,
        crownY + height,
        anchor.z + Math.sin(theta) * radius,
        color,
        0.11,
        0.95,
        -1,
        0,
      );
    }
  }
}

/** Bulbs spaced along a sagging strand; `strand` drives the travelling chase in the shader. */
function strand(
  sink: Sink,
  id: number,
  from: T.Vector3,
  to: T.Vector3,
  sag: number,
  pitch: number,
  tier: 0 | 1 | 2,
  rng: () => number,
) {
  const span = from.distanceTo(to);
  const bulbs = Math.max(4, Math.round(span / pitch));
  for (let i = 0; i <= bulbs; i++) {
    const u = i / bulbs;
    const x = from.x + (to.x - from.x) * u;
    const z = from.z + (to.z - from.z) * u;
    const y = from.y + (to.y - from.y) * u - sag * 4 * u * (1 - u);
    const color = WARM[Math.floor(rng() * WARM.length)];
    const p: WinterLightPoint = {
      x,
      y,
      z,
      r: color[0],
      g: color[1],
      b: color[2],
      size: 0.15 + rng() * 0.03,
      phase: rng(),
      strand: u,
      strandId: id,
      gain: 2.1 + rng() * 0.5,
      tier,
    };
    sink.points.push(p);
    if (i === 0 || i === bulbs || i === Math.round(bulbs / 2)) addHalo(sink, tier, x, y, z, 0.46, 0.5);
  }
}

export function planWinterLights(options: WinterLightsOptions = {}): WinterLightsPlan {
  const rng = seeded(options.seed ?? 0x5eed1e);
  const anchors = options.anchors ?? OZARK_CANOPY_ANCHORS;
  const lamps = options.lamps ?? SQUARE_LAMPS;
  const arches = options.arch ?? SQUARE_ARCHES;
  const groundY = options.groundY ?? 0.3;
  const festiveId = options.multicolour === undefined ? 'plaza-ne' : options.multicolour;
  const sink: Sink = { points: [], halos: [], pools: [] };
  const wrapped: { id: string; tier: 0 | 1 | 2 }[] = [];

  for (const anchor of anchors) {
    wrapTree(sink, anchor, rng, festiveId === anchor.id, groundY);
    wrapped.push({ id: anchor.id, tier: anchorTier(anchor) });
  }

  for (const lamp of lamps) {
    const headY = lamp.h + 0.17;
    const e: Emitter = { rng, tier: 0 };
    addPoint(sink, e, lamp.x, headY, lamp.z, LAMP_WARM, 0.5, 2.2, -1, 0);
    addHalo(sink, 0, lamp.x, headY, lamp.z, 0.85, 0.55);
    sink.pools.push({
      x: lamp.x,
      y: groundY,
      z: lamp.z,
      radius: 3.4,
      r: LAMP_WARM[0],
      g: LAMP_WARM[1],
      b: LAMP_WARM[2],
      gain: 1.25,
      tier: 0,
    });
  }

  for (const span of arches) {
    for (const first of [-span.half, 0]) {
      for (let i = 0; i < 14; i++) {
        const x = first + (i / 14) * span.half;
        const y = archHeight(span, x) - 0.1;
        const e: Emitter = { rng, tier: 1 };
        addPoint(sink, e, x, y, span.z, LAMP_WARM, 0.36, 1.9, -1, 0);
        if (i % 2 === 0) addHalo(sink, 1, x, y, span.z, 0.55, 0.45);
      }
    }
  }

  if (arches.length >= 2) {
    const [a, b] = arches;
    let id = 0;
    for (const x of [-27.5, -16.5, -5.5, 5.5, 16.5, 27.5]) {
      strand(
        sink,
        id++,
        new T.Vector3(x, archHeight(a, x) + 0.05, a.z),
        new T.Vector3(x, archHeight(b, x) + 0.05, b.z),
        0.42,
        0.46,
        1,
        rng,
      );
    }
  }

  for (const lamp of lamps) {
    const nearest = anchors
      .filter((a) => a.species !== 'ornamental')
      .reduce<CanopyAnchor | null>((best, a) => {
        const d = Math.hypot(a.x - lamp.x, a.z - lamp.z);
        if (d > 9 || (best && Math.hypot(best.x - lamp.x, best.z - lamp.z) <= d)) return best;
        return a;
      }, null);
    if (!nearest) continue;
    strand(
      sink,
      100 + lamps.indexOf(lamp),
      new T.Vector3(lamp.x, lamp.h + 0.05, lamp.z),
      new T.Vector3(nearest.x, Math.max(3.6, nearest.limb - 0.4), nearest.z),
      0.3,
      0.45,
      1,
      rng,
    );
  }

  for (let i = 0; i < 36; i++) {
    const angle = (i / 36) * TAU;
    const e: Emitter = { rng, tier: 2 };
    addPoint(sink, e, Math.cos(angle) * 7.95, 0.78, 2 + Math.sin(angle) * 7.95, LAMP_WARM, 0.16, 1.7, -1, 0);
  }
  sink.pools.push({
    x: 0,
    y: groundY + 0.12,
    z: 2,
    radius: 5.4,
    r: LAMP_WARM[0],
    g: LAMP_WARM[1],
    b: LAMP_WARM[2],
    gain: 0.26,
    tier: 2,
  });

  const byTier = <V extends { tier: 0 | 1 | 2 }>(list: V[]) =>
    list.map((v, i) => ({ v, i })).sort((p, q) => p.v.tier - q.v.tier || p.i - q.i).map((p) => p.v);

  const clampTier = <V extends { tier: 0 | 1 | 2 }>(list: V[], caps: readonly [number, number, number]): V[] => {
    const kept: V[] = [];
    for (const item of byTier(list)) {
      if (kept.length >= caps[item.tier]) break;
      kept.push(item);
    }
    return kept;
  };
  const points = clampTier(sink.points, POINT_CAPS);
  const halos = clampTier(sink.halos, HALO_CAPS);
  const pools = clampTier(sink.pools, POOL_CAPS);

  const counts = [0, 1, 2].map((tier) => ({
    points: points.filter((p) => p.tier <= tier).length,
    halos: halos.filter((p) => p.tier <= tier).length,
    pools: pools.filter((p) => p.tier <= tier).length,
  }));

  return {
    anchors,
    lamps,
    points,
    halos,
    pools,
    lights: lamps.map((l) => ({ x: l.x, y: l.h - 0.1, z: l.z })),
    counts,
    wrappedTrees: wrapped,
  };
}

const POINT_VERTEX = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aColor;
attribute float aSize;
attribute float aTwinkle;
attribute float aStrand;
attribute float aGain;
uniform float uTime;
uniform float uNight;
uniform float uSizeMul;
uniform float uMinAngle;
uniform float uFadeStart;
uniform float uFadeEnd;
uniform float uTwinkle;
uniform float uChase;
varying vec3 vColor;
varying float vBright;
varying vec2 vLocal;
void main(){
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float dist = max(-mv.z, 0.05);
  if (mv.z >= 0.0 || dist >= uFadeEnd) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float s = max(aSize * uSizeMul, dist * uMinAngle);
  mv.xy += position.xy * s;
  float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, dist);
  float twinkle = mix(1.0, 0.74 + 0.26 * sin(uTime * (0.8 + aTwinkle * 1.4) + aTwinkle * 6.2831853), uTwinkle);
  float chase = 1.0;
  if (aStrand >= 0.0) {
    chase = mix(1.0, 0.62 + 0.62 * pow(max(sin(6.2831853 * (uTime * 0.085 - aStrand)), 0.0), 7.0), uChase);
  }
  vBright = aGain * twinkle * chase * fade * uNight;
  vColor = aColor;
  vLocal = position.xy * 2.0;
  gl_Position = projectionMatrix * mv;
}`;

const POINT_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vBright;
varying vec2 vLocal;
void main(){
  float d = length(vLocal);
  if (d > 1.0) discard;
  float core = smoothstep(0.62, 0.0, d);
  float glow = pow(max(1.0 - d, 0.0), 2.8);
  gl_FragColor = vec4(vColor * vBright * (core * 0.9 + glow * 0.5), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const POOL_VERTEX = /* glsl */ `
attribute vec3 aCenter;
attribute float aRadius;
attribute vec3 aColor;
attribute float aGain;
uniform float uNight;
uniform float uFadeStart;
uniform float uFadeEnd;
varying vec3 vColor;
varying float vBright;
varying vec2 vLocal;
void main(){
  vec3 world = aCenter + vec3(position.x * aRadius * 2.0, 0.0, position.y * aRadius * 2.0);
  vec4 mv = modelViewMatrix * vec4(world, 1.0);
  float dist = max(-mv.z, 0.05);
  vBright = aGain * (1.0 - smoothstep(uFadeStart, uFadeEnd, dist)) * uNight;
  vColor = aColor;
  vLocal = position.xy * 2.0;
  gl_Position = projectionMatrix * mv;
}`;

const POOL_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vBright;
varying vec2 vLocal;
void main(){
  float d = length(vLocal);
  if (d > 1.0) discard;
  float fall = pow(max(1.0 - d, 0.0), 3.0);
  float ring = (d - 0.5) * 5.5;
  float rim = 0.45 * exp(-ring * ring);
  gl_FragColor = vec4(vColor * vBright * (fall + rim), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function quad(): T.BufferGeometry {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

const POINT_MIN_ANGLE = 0.00115;

function pointBatches(source: readonly WinterLightPoint[], tier: number, base: T.BufferGeometry) {
  const envelope = new T.Box3(), center = new T.Vector3();
  for (const p of source) envelope.expandByPoint(center.set(p.x, p.y, p.z));
  envelope.getCenter(center);
  const { x, z } = center;
  const sectors: WinterLightPoint[][] = [[], [], [], []];
  for (const p of source) sectors[p.z < z ? (p.x < x ? 0 : 1) : (p.x < x ? 3 : 2)].push(p);

  // Include the whole view-facing quad at its largest nonzero size. The
  // resulting bounds are valid for the cropped reflection camera too.
  const bounds = sectors.map(sector => {
    const box = new T.Box3();
    for (const p of sector) {
      const radius = Math.SQRT1_2 * Math.max(p.size * (tier === 0 ? 1.25 : 1), FADE_END[tier] * POINT_MIN_ANGLE) + .002;
      box.expandByPoint(center.set(p.x - radius, p.y - radius, p.z - radius));
      box.expandByPoint(center.set(p.x + radius, p.y + radius, p.z + radius));
    }
    return box;
  });

  const stride = 10;
  const starts = [0];
  const floats = new Float32Array((source.length + sectors[0].length + sectors[1].length) * stride);
  for (const sector of [...sectors, sectors[0], sectors[1]]) {
    let offset = starts[starts.length - 1];
    for (const p of sector) {
      floats.set([p.x, p.y, p.z, p.r, p.g, p.b, p.size, p.phase, p.strand, p.gain], offset * stride);
      offset++;
    }
    starts.push(offset);
  }
  const instances = new T.InstancedInterleavedBuffer(floats, stride);
  const geometries = new Map<number, T.InstancedBufferGeometry>();
  const geometry = (mask: number) => {
    const cached = geometries.get(mask);
    if (cached) return cached;
    let start = 0, count = source.length;
    // The two repeated sectors let a span cross the wrap without another draw.
    for (let i = 0; i < 4; i++) {
      if (!(mask & (1 << i))) continue;
      let end = i + 1;
      for (let j = i + 1; j < i + 4; j++) if (mask & (1 << (j % 4))) end = j + 1;
      if (end > 6) continue;
      const length = starts[end] - starts[i];
      if (length < count) { start = starts[i]; count = length; }
    }
    const result = new T.InstancedBufferGeometry();
    result.index = base.index;
    result.setAttribute('position', base.getAttribute('position'));
    const offset = start * stride;
    result.setAttribute('aPos', new T.InterleavedBufferAttribute(instances, 3, offset));
    result.setAttribute('aColor', new T.InterleavedBufferAttribute(instances, 3, offset + 3));
    result.setAttribute('aSize', new T.InterleavedBufferAttribute(instances, 1, offset + 6));
    result.setAttribute('aTwinkle', new T.InterleavedBufferAttribute(instances, 1, offset + 7));
    result.setAttribute('aStrand', new T.InterleavedBufferAttribute(instances, 1, offset + 8));
    result.setAttribute('aGain', new T.InterleavedBufferAttribute(instances, 1, offset + 9));
    result.instanceCount = count;
    result.boundingSphere = new T.Sphere(new T.Vector3(0, 5, 6), 78);
    geometries.set(mask, result);
    return result;
  };
  return { bounds, geometry, dispose: () => { for (const view of geometries.values()) view.dispose(); } };
}

function poolGeometry(source: readonly WinterLightPool[]): T.InstancedBufferGeometry {
  const n = Math.max(1, source.length);
  const center = new Float32Array(n * 3);
  const radius = new Float32Array(n);
  const color = new Float32Array(n * 3);
  const gain = new Float32Array(n);
  for (let i = 0; i < source.length; i++) {
    const p = source[i];
    center[i * 3] = p.x;
    center[i * 3 + 1] = p.y;
    center[i * 3 + 2] = p.z;
    radius[i] = p.radius;
    color[i * 3] = p.r;
    color[i * 3 + 1] = p.g;
    color[i * 3 + 2] = p.b;
    gain[i] = p.gain;
  }
  const base = quad();
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('aCenter', new T.InstancedBufferAttribute(center, 3));
  geometry.setAttribute('aRadius', new T.InstancedBufferAttribute(radius, 1));
  geometry.setAttribute('aColor', new T.InstancedBufferAttribute(color, 3));
  geometry.setAttribute('aGain', new T.InstancedBufferAttribute(gain, 1));
  geometry.instanceCount = source.length;
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 6), 70);
  return geometry;
}

export type WinterLightsStats = {
  quality: WinterLightsQuality;
  points: number;
  halos: number;
  pools: number;
  lights: number;
  triangles: number;
  drawCalls: number;
  wrappedTrees: number;
};

export type SquareWinterLights = {
  readonly group: T.Group;
  readonly plan: WinterLightsPlan;
  stats: WinterLightsStats;
  update(dt: number, night: number, quality: WinterLightsQuality, camera?: T.Camera): void;
  setQuality(quality: WinterLightsQuality): void;
  dispose(): void;
};

export type InstallOptions = WinterLightsOptions & { quality?: WinterLightsQuality };

export function installSquareWinterLights(scene: T.Scene, options: InstallOptions = {}): SquareWinterLights {
  const plan = planWinterLights(options);
  const group = new T.Group();
  group.name = 'Square winter lights';
  group.matrixAutoUpdate = false;
  scene.add(group);

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSizeMul: { value: 1 },
    uMinAngle: { value: POINT_MIN_ANGLE },
    uFadeStart: { value: 40 },
    uFadeEnd: { value: 140 },
    uTwinkle: { value: 1 },
    uChase: { value: 1 },
  };
  const poolUniforms = {
    uNight: uniforms.uNight,
    uFadeStart: uniforms.uFadeStart,
    uFadeEnd: uniforms.uFadeEnd,
  };

  const pointMaterial = new T.ShaderMaterial({
    uniforms,
    vertexShader: POINT_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const poolMaterial = new T.ShaderMaterial({
    uniforms: poolUniforms,
    vertexShader: POOL_VERTEX,
    fragmentShader: POOL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const sources = [...plan.points, ...plan.halos].sort((a, b) => a.tier - b.tier);
  const pointQuad = quad();
  const pointTiers: (ReturnType<typeof pointBatches> | undefined)[] = [];
  const pointLOD = new T.LOD();
  pointLOD.matrixAutoUpdate = false;
  const viewMatrix = new T.Matrix4(), projection = new T.Matrix4(), view = new T.Frustum();
  const poolsGeometry = poolGeometry(plan.pools);
  const pointsMesh = new T.Mesh<T.BufferGeometry, T.ShaderMaterial>(pointQuad, pointMaterial);
  pointsMesh.name = group.name;
  const poolMesh = new T.Mesh(poolsGeometry, poolMaterial);
  for (const mesh of [pointsMesh, poolMesh]) {
    mesh.frustumCulled = true;
    mesh.renderOrder = 3;
    mesh.matrixAutoUpdate = false;
  }
  pointLOD.add(pointsMesh);
  group.add(pointLOD, poolMesh);

  let quality: WinterLightsQuality = options.quality ?? 'balanced';
  let lights: T.PointLight[] = [];
  let sticky: number[] = [];
  let time = 0;
  let retarget = 0;
  const stats: WinterLightsStats = {
    quality,
    points: 0,
    halos: 0,
    pools: 0,
    lights: 0,
    triangles: 0,
    drawCalls: 0,
    wrappedTrees: 0,
  };

  const buildLights = (count: number) => {
    for (const light of lights) group.remove(light);
    lights = [];
    sticky = [];
    for (let i = 0; i < count; i++) {
      const light = new T.PointLight(0xffcf9a, 0, 17, 2);
      light.castShadow = false;
      light.matrixAutoUpdate = true;
      group.add(light);
      lights.push(light);
      sticky.push(-1);
    }
  };

  let lit = false;
  pointLOD.update = camera => {
    const tier = QUALITY_TIER[quality];
    const batches = pointTiers[tier] ??= pointBatches(sources.filter(p => p.tier <= tier), tier, pointQuad);
    viewMatrix.multiplyMatrices(camera.matrixWorldInverse, pointsMesh.matrixWorld);
    projection.multiplyMatrices(camera.projectionMatrix, viewMatrix);
    view.setFromProjectionMatrix(projection, T.WebGLCoordinateSystem, camera.reversedDepth);
    const m = viewMatrix.elements;
    let mask = 0;
    for (let i = 0; i < batches.bounds.length; i++) {
      const box = batches.bounds[i];
      if (box.isEmpty() || !view.intersectsBox(box)) continue;
      // Farther sectors would exit the bulb shader before shading any pixels.
      const nearZ = m[2] * (m[2] >= 0 ? box.max.x : box.min.x) +
        m[6] * (m[6] >= 0 ? box.max.y : box.min.y) +
        m[10] * (m[10] >= 0 ? box.max.z : box.min.z) + m[14];
      if (nearZ > -FADE_END[tier]) mask |= 1 << i;
    }
    pointsMesh.visible = mask !== 0;
    if (mask) pointsMesh.geometry = batches.geometry(mask);
  };
  const applyVisibility = () => {
    group.visible = lit;
    poolMesh.visible = lit && poolsGeometry.instanceCount > 0;
  };

  const applyQuality = (next: WinterLightsQuality) => {
    quality = next;
    const tier = QUALITY_TIER[next];
    const c = plan.counts[tier];
    poolsGeometry.instanceCount = c.pools;
    applyVisibility();
    uniforms.uFadeEnd.value = FADE_END[tier];
    uniforms.uFadeStart.value = FADE_END[tier] * 0.62;
    uniforms.uSizeMul.value = tier === 0 ? 1.25 : 1;
    uniforms.uTwinkle.value = tier === 0 ? 0 : 1;
    uniforms.uChase.value = tier === 0 ? 0 : 1;
    if (lights.length !== LIGHT_COUNT[tier]) buildLights(LIGHT_COUNT[tier]);
    stats.quality = next;
    stats.points = c.points;
    stats.halos = c.halos;
    stats.pools = c.pools;
    stats.lights = lights.length;
    stats.drawCalls = (c.points + c.halos > 0 ? 1 : 0) + (c.pools > 0 ? 1 : 0);
    stats.triangles = c.points * 2 + c.halos * 2 + c.pools * 2;
    stats.wrappedTrees =
      tier === 0 ? plan.wrappedTrees.filter((t) => t.tier === 0).length : tier === 1 ? plan.wrappedTrees.filter((t) => t.tier <= 1).length : plan.wrappedTrees.length;
  };

  const candidates = plan.lights;
  const aim = (camera: T.Camera, night: number) => {
    if (!lights.length || !candidates.length) return;
    const cx = camera.position.x;
    const cz = camera.position.z;
    const order = candidates.map((c, i) => ({ i, d: Math.hypot(c.x - cx, c.z - cz) })).sort((a, b) => a.d - b.d);
    for (let k = 0; k < lights.length; k++) {
      let pick = sticky[k];
      if (pick < 0 || !order.some((o) => o.i === pick)) pick = order[k % order.length].i;
      else {
        const current = order.find((o) => o.i === pick)!;
        const best = order[0];
        if (best.d < current.d * 0.8) pick = best.i;
      }
      sticky[k] = pick;
      const position = candidates[pick];
      const light = lights[k];
      light.position.set(position.x, position.y, position.z);
      const distance = Math.hypot(position.x - cx, position.z - cz);
      const fade = clamp((FADE_END[QUALITY_TIER[quality]] - distance) / 15, 0, 1);
      // Round three: 26 cd washed the pale limestone walks to a flat white sheet; 10 keeps warm pools with texture.
      const target = (options.lightIntensity ?? 10) * fade * night;
      light.intensity += (target - light.intensity) * 0.5;
    }
  };

  applyQuality(quality);

  return {
    group,
    plan,
    stats,
    update(dt, night, nextQuality, camera) {
      if (nextQuality !== quality) applyQuality(nextQuality);
      const on = night > 0.02;
      if (on !== lit) {
        lit = on;
        applyVisibility();
        retarget = 0;
      }
      if (!on) return;
      time += dt;
      uniforms.uTime.value = time;
      uniforms.uNight.value = night * night;
      if (!lights.length) return;
      if (camera) {
        retarget -= dt;
        if (retarget <= 0) {
          retarget = 0.4;
          aim(camera, night);
        }
      }
    },
    setQuality: applyQuality,
    dispose() {
      scene.remove(group);
      for (const batches of pointTiers) batches?.dispose();
      pointQuad.dispose();
      poolsGeometry.dispose();
      pointMaterial.dispose();
      poolMaterial.dispose();
      for (const light of lights) light.dispose();
      lights = [];
    },
  };
}
