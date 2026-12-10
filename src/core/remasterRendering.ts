/**
 * Surface rendering for Bentonville Getaway 6ix.
 *
 * Everything here is additive and opt-in; the game keeps its Lambert/flat
 * ladder intact. Four pieces, each independent:
 *
 *   1. Generated surface maps (`surfaceMaps`) — world-scaled albedo and
 *      packed surface detail, baked deterministically at load.
 *   2. `surfaceMaterial(kind, mode)` — drops those maps onto the material the
 *      world already uses (`'lit'` Lambert, `'wet'` Phong, `'flat'` Basic for
 *      the shadow-free software path, and `'pbr'` Standard for High/Ultra)
 *      and projects UVs from world position,
 *      so a 3 m box and a 90 m road slab tile at the same real-world size.
 *   3. `exposureHint(hour)` — measured ACES exposure so a renderer switched to
 *      filmic tone mapping keeps the authored brightness through the day.
 *   4. `WetPuddles` — one relocating planar reflection patch over wet ground.
 *      A visual-only object: it registers no obstacle, no collider, no mesh in
 *      the physics path, and can be left out entirely.
 *
 * The albedo maps are neutral multipliers around white, not painted colour, so
 * the world's existing per-object instance colours keep carrying the palette.
 */

import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { encodeGrayBc1 } from './surfaceCompression';

export type SurfaceKind = 'asphalt' | 'brick' | 'stone' | 'paving' | 'concrete' | 'plaster' | 'paint' | 'metal' | 'marking';
/**
 * `'street'` is the Medium road: the unlit `'flat'` cost class plus road wear,
 * wet darkening, a bounded sky sheen and lamp and neon streaks. It is never
 * chosen on Low or the software renderer.
 */
export type SurfaceMode = 'lit' | 'wet' | 'lite' | 'flat' | 'street' | 'pbr';
type ClassicSurface = THREE.MeshLambertMaterial | THREE.MeshPhongMaterial | THREE.MeshBasicMaterial;

export interface SurfaceOptions {
  /** Bake resolution in texels, as a power of two. */
  resolution?: number;
  anisotropy?: number;
}

interface Maps {
  albedo: THREE.CanvasTexture;
  compressedAlbedo?: THREE.CompressedTexture;
  detail: THREE.DataTexture;
  resolution: number;
  anisotropy: number;
  /** Photographic set swapped in over the bake, once it decodes. */
  photo: boolean;
  bakeMs: number;
}

interface Joints {
  columns: number;
  rows: number;
  stagger?: boolean;
  /** Fraction of a cell left to the joint, per side. */
  gap: number;
  bevel: number;
  /** Recess depth in metres, which is what the normal map sees. */
  depth: number;
  /** Albedo multiplier inside the joint: < 1 darkens, > 1 lightens (mortar). */
  tone: number;
}

interface Profile {
  /** Real-world metres covered by one texture tile. */
  size: readonly [number, number];
  /** Low-frequency tone variation, in albedo units. */
  mottle: number;
  /** Per-grain speckle, in albedo units. */
  aggregate: number;
  /** Surface height noise in metres. */
  grain: number;
  /** Base roughness, and how much the joints/speckle shift it. */
  roughness: number;
  metalness?: number;
  roughnessShift: number;
  normalStrength: number;
  aoStrength: number;
  /** How far diffuse drops when the surface is soaked, 0..1. */
  wetDarken: number;
  joints?: Joints;
}

const PROFILES: Record<SurfaceKind, Profile> = {
  asphalt: {
    size: [2.5, 2.5], mottle: .065, aggregate: .085, grain: .0018,
    roughness: .86, roughnessShift: .14, normalStrength: .8, aoStrength: .35, wetDarken: .46,
  },
  brick: {
    size: [1.25, 1.25], mottle: .075, aggregate: .05, grain: .0011,
    roughness: .84, roughnessShift: .09, normalStrength: .7, aoStrength: .55, wetDarken: .3,
    joints: { columns: 8, rows: 12, stagger: true, gap: .009, bevel: .011, depth: .006, tone: 1.16 },
  },
  stone: {
    size: [2.4, 2.4], mottle: .06, aggregate: .045, grain: .0016,
    roughness: .8, roughnessShift: .08, normalStrength: .62, aoStrength: .5, wetDarken: .26,
    joints: { columns: 4, rows: 5, stagger: true, gap: .011, bevel: .016, depth: .005, tone: .8 },
  },
  paving: {
    size: [1.15, 1.15], mottle: .04, aggregate: .05, grain: .0009,
    roughness: .78, roughnessShift: .1, normalStrength: .5, aoStrength: .45, wetDarken: .34,
    joints: { columns: 3, rows: 3, gap: .008, bevel: .013, depth: .004, tone: .84 },
  },
  concrete: {
    size: [3.2, 3.2], mottle: .07, aggregate: .06, grain: .0015,
    roughness: .87, roughnessShift: .12, normalStrength: .65, aoStrength: .36, wetDarken: .31,
    joints: { columns: 3, rows: 3, gap: .008, bevel: .014, depth: .003, tone: .77 },
  },
  plaster: {
    size: [2.4, 2.4], mottle: .07, aggregate: .055, grain: .0025,
    roughness: .89, roughnessShift: .10, normalStrength: .95, aoStrength: .32, wetDarken: .22,
  },
  paint: {
    size: [2.3, 2.3], mottle: .045, aggregate: .045, grain: .0011,
    roughness: .61, roughnessShift: .18, normalStrength: .60, aoStrength: .20, wetDarken: .22,
  },
  metal: {
    size: [1.2, 1.2], mottle: .10, aggregate: .08, grain: .0012,
    roughness: .56, metalness: .56, roughnessShift: .22, normalStrength: .58, aoStrength: .45, wetDarken: .19,
  },
  marking: {
    size: [3.7, 3.7], mottle: .07, aggregate: .065, grain: .0016,
    roughness: .73, roughnessShift: .14, normalStrength: .62, aoStrength: .15, wetDarken: .23,
  },
};

/**
 * CC0 photographic sets from `public/textures/<kind>/`, built by
 * `node tools/fetch-textures.mjs` (sources and licences are in CREDITS.md).
 * Sizes are texels; `macro` is the low-frequency albedo variation that keeps a
 * 2.5 m tile from reading as a grid on a 20 m road. `PROFILES[kind].size` is the
 * area the photo covers, so it maps to the same real-world size as any other.
 */
interface PhotoSet {
  albedo: number;
  detail: number;
  macro: number;
}
const PHOTO: Partial<Record<SurfaceKind, PhotoSet>> = {
  asphalt: { albedo: 512, detail: 512, macro: .10 },
  brick: { albedo: 1024, detail: 512, macro: .045 },
  stone: { albedo: 512, detail: 512, macro: .06 },
  paving: { albedo: 512, detail: 512, macro: .08 },
  concrete: { albedo: 512, detail: 512, macro: .07 },
  plaster: { albedo: 512, detail: 512, macro: .05 },
  metal: { albedo: 512, detail: 512, macro: .05 },
};

interface Photo { albedo: HTMLImageElement; detail: HTMLImageElement }
const photos = new Map<SurfaceKind, Photo | null>();
const photoListeners = new Map<SurfaceKind, Set<(photo: Photo | null) => void>>();

/** Image loading needs a real browser; the test harness and the bake do not. */
function photoBase(): string | null {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  return `${import.meta.env?.BASE_URL ?? '/'}textures/`;
}

/** Same-origin download, started at import so the swap lands before play. */
function requestPhoto(kind: SurfaceKind): Photo | null {
  const known = photos.get(kind);
  if (known !== undefined) return known;
  const root = photoBase();
  if (!root || !PHOTO[kind]) return null;
  photos.set(kind, null);
  const base = `${root}${kind}/`;
  const image = (name: string) => {
    const element = new Image();
    element.decoding = 'async';
    element.src = `${base}${name}.webp`;
    return element;
  };
  const albedo = image('albedo'), detail = image('detail');
  let settled = false, decoded = 0;
  const settle = (photo: Photo | null) => {
    if (settled) return;
    settled = true;
    photos.set(kind, photo);
    for (const listener of photoListeners.get(kind) ?? []) listener(photo);
    photoListeners.delete(kind);
  };
  const decodedOne = () => { if (++decoded === 2) settle({ albedo, detail }); };
  albedo.onload = detail.onload = decodedOne;
  albedo.onerror = detail.onerror = () => settle(null);
  return null;
}

const scratch = { canvas: null as HTMLCanvasElement | null };

function scratchContext(size: number) {
  if (!scratch.canvas) scratch.canvas = document.createElement('canvas');
  const canvas = scratch.canvas;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Remastered photo surfaces need a 2D canvas context');
  return context;
}

/** Copies a packed map of one size into another by nearest sample. */
function resampleDetail(from: Uint8Array, source: number, target: Uint8Array, size: number) {
  for (let y = 0; y < size; y++) {
    const row = ((y * source / size) | 0) * source;
    for (let x = 0; x < size; x++) {
      const at = (row + ((x * source / size) | 0)) * 4, to = (y * size + x) * 4;
      target[to] = from[at];
      target[to + 1] = from[at + 1];
      target[to + 2] = from[at + 2];
      target[to + 3] = from[at + 3];
    }
  }
}

/** Replaces the neutral fill with the photo, or with the procedural bake if it never decodes. */
function uploadPhoto(maps: Maps, kind: SurfaceKind, photo: Photo | null) {
  const canvas = maps.albedo.image as HTMLCanvasElement;
  const context = canvas.getContext('2d');
  const target = maps.detail.image.data as Uint8Array;
  const detailSize = maps.detail.image.width;
  if (!context) return;
  if (photo) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(photo.albedo, 0, 0, maps.resolution, maps.resolution);
    const scratch = scratchContext(detailSize);
    scratch.drawImage(photo.detail, 0, 0, detailSize, detailSize);
    const pixels = scratch.getImageData(0, 0, detailSize, detailSize).data;
    // DataTexture uploads in row order, the canvas texture flipped: match the bake.
    const row = detailSize * 4;
    for (let y = 0; y < detailSize; y++) target.set(pixels.subarray(y * row, (y + 1) * row), (detailSize - 1 - y) * row);
  } else {
    const fallback = bake(kind, Math.max(maps.resolution, detailSize), maps.anisotropy, kind.charCodeAt(0) * 7 + maps.resolution);
    context.drawImage(fallback.albedo.image as HTMLCanvasElement, 0, 0, maps.resolution, maps.resolution);
    resampleDetail(fallback.detail.image.data as Uint8Array, fallback.detail.image.width, target, detailSize);
    fallback.albedo.dispose();
    fallback.detail.dispose();
  }
  maps.albedo.needsUpdate = true;
  maps.detail.needsUpdate = true;
}

/**
 * A photo map is the same pair the shader already samples: a neutral albedo and
 * a packed normal/roughness/AO map. It swaps in when the committed WebP decodes,
 * so no caller waits on it and nothing in the draw path changes.
 */
function photoMaps(kind: SurfaceKind, resolution: number, anisotropy: number): Maps | undefined {
  const set = PHOTO[kind];
  if (!set || !photoBase() || resolution < 256) return undefined;
  const started = performance.now();
  const albedo = canvasMap(set.albedo, THREE.SRGBColorSpace, anisotropy);
  albedo.context.fillStyle = '#f4f4f4';
  albedo.context.fillRect(0, 0, set.albedo, set.albedo);
  const packed = new Uint8Array(set.detail * set.detail * 4);
  for (let i = 0; i < packed.length; i += 4) {
    packed[i] = packed[i + 1] = 127;
    packed[i + 2] = Math.round(PROFILES[kind].roughness * 255);
    packed[i + 3] = 255;
  }
  const detail = new THREE.DataTexture(packed, set.detail, set.detail);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.magFilter = THREE.LinearFilter;
  detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.generateMipmaps = true;
  detail.anisotropy = anisotropy;
  detail.needsUpdate = true;
  const maps: Maps = { albedo: albedo.texture, detail, resolution: set.albedo, anisotropy, photo: true, bakeMs: performance.now() - started };
  maps.albedo.name = `remaster:${kind}:albedo`;
  maps.detail.name = `remaster:${kind}:detail`;
  const photo = requestPhoto(kind);
  if (photo) uploadPhoto(maps, kind, photo);
  else {
    let listeners = photoListeners.get(kind);
    if (!listeners) photoListeners.set(kind, listeners = new Set());
    listeners.add((decoded) => uploadPhoto(maps, kind, decoded));
  }
  return maps;
}

if (photoBase()) for (const kind of Object.keys(PHOTO) as SurfaceKind[]) requestPhoto(kind);

const cache = new Map<string, Maps>();

function hash(x: number, y: number, seed: number) {
  let n = Math.imul(x ^ seed, 0x27d4eb2d) ^ Math.imul(y + seed, 0x165667b1);
  n = Math.imul(n ^ (n >>> 15), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 0xffffffff * 2 - 1;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Wrapping value noise on an n x n knot grid, bilinear + smoothstep. */
function noise(resolution: number, grid: number, seed: number) {
  const knots = Float32Array.from({ length: grid * grid }, (_, i) => hash(i % grid, (i / grid) | 0, seed));
  const field = new Float32Array(resolution * resolution);
  for (let y = 0, i = 0; y < resolution; y++) {
    const py = y * grid / resolution, y0 = py | 0, ty = smooth(py - y0);
    const top = y0 * grid, bottom = ((y0 + 1) % grid) * grid;
    for (let x = 0; x < resolution; x++, i++) {
      const px = x * grid / resolution, x0 = px | 0, tx = smooth(px - x0), x1 = (x0 + 1) % grid;
      field[i] = mix(mix(knots[top + x0], knots[top + x1], tx), mix(knots[bottom + x0], knots[bottom + x1], tx), ty);
    }
  }
  return field;
}

function canvasMap(resolution: number, colorSpace: THREE.ColorSpace, anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Remastered surfaces need a 2D canvas context');
  const image = context.createImageData(resolution, resolution);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = anisotropy;
  if (anisotropy === 1) texture.minFilter = THREE.LinearMipmapNearestFilter;
  texture.name = `remaster:${colorSpace}`;
  return { context, image, texture };
}

/** A wrapping mask of old resurfacing, filled cracks and wheel scuffs from original vector paths. */
function asphaltWear(resolution: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Asphalt wear needs a 2D canvas context');
  context.fillStyle = '#808080';
  context.fillRect(0, 0, resolution, resolution);
  context.scale(resolution, resolution);
  context.lineJoin = context.lineCap = 'round';

  // Marks stop before tile boundaries. The aggregate underneath wraps across them.
  const path = (points: readonly (readonly [number, number])[]) => {
    context.beginPath();
    points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  };
  path([[.55,.62],[.65,.60],[.76,.62],[.77,.67],[.81,.69],[.80,.78],[.78,.84],[.62,.87],[.59,.82],[.53,.79],[.54,.72]]);
  context.closePath();
  context.fillStyle = '#606060';
  context.fill();
  context.lineWidth = .008;
  context.strokeStyle = '#686868';
  context.stroke();
  path([[.24,.28],[.31,.27],[.37,.31],[.36,.37],[.32,.39],[.23,.37],[.22,.34]]);
  context.closePath();
  context.fillStyle = '#909090';
  context.fill();

  const cracks = [
    [[.08,.67],[.15,.65],[.20,.67],[.24,.64],[.33,.66],[.38,.63],[.46,.63],[.50,.60]],
    [[.20,.67],[.23,.73],[.29,.74],[.31,.80],[.36,.83]],
    [[.38,.63],[.36,.59],[.39,.55],[.38,.51],[.43,.47]],
    [[.63,.16],[.69,.19],[.72,.25],[.77,.25],[.83,.30],[.85,.35],[.92,.37]],
    [[.77,.25],[.80,.22],[.83,.23],[.88,.20]],
  ] as const;
  for (const points of cracks) {
    path(points);
    context.lineWidth = .0035;
    context.strokeStyle = '#575757';
    context.stroke();
  }
  for (const offset of [.0, .095]) {
    const tint = context.createLinearGradient(.39 + offset, .11, .44 + offset, .52);
    tint.addColorStop(0, 'rgba(51,51,51,0)');
    tint.addColorStop(.44, 'rgba(51,51,51,.31)');
    tint.addColorStop(1, 'rgba(51,51,51,0)');
    path([[.39+offset,.11],[.42+offset,.21],[.43+offset,.31],[.435+offset,.43],[.44+offset,.52]]);
    context.lineWidth = .015;
    context.strokeStyle = tint;
    context.stroke();
  }
  context.resetTransform();
  return context.getImageData(0, 0, resolution, resolution).data;
}

/** Albedo is a neutral multiplier. Detail packs normal.xy, roughness and cavity. */
function bake(kind: SurfaceKind, resolution: number, anisotropy: number, seed: number): Maps {
  const started = performance.now();
  const profile = PROFILES[kind];
  const mask = resolution - 1;
  const albedo = canvasMap(resolution, THREE.SRGBColorSpace, anisotropy);
  const rgb = albedo.image.data;
  // Typed pixels keep the occlusion channel independent of RGB premultiplication.
  const packed = new Uint8Array(resolution * resolution * 4);
  const height = new Float32Array(resolution * resolution);
  const broad = noise(resolution, 8, 113 + seed);
  const fine = noise(resolution, 96, 57 + seed);
  const wearMap = kind === 'asphalt' ? asphaltWear(resolution) : undefined;
  const joints = profile.joints;
  const [width, depth] = profile.size;

  for (let y = 0, i = 0; y < resolution; y++) {
    const v = (y + .5) / resolution * (joints?.rows ?? 1);
    const row = v | 0, rowFraction = v - row;
    const stagger = joints?.stagger && row % 2 ? .5 : 0;
    const vertical = Math.min(rowFraction, 1 - rowFraction) * depth / (joints?.rows ?? 1);
    for (let x = 0; x < resolution; x++, i++) {
      const speckle = hash(x & mask, y, 79 + seed), small = fine[i], large = broad[i];
      const grain = .72 * small + .28 * speckle;
      let face = 1, relief = 0, tone = 1, chip = 0;
      if (joints) {
        const u = (x + .5) / resolution * joints.columns + stagger;
        const column = u | 0, fraction = u - column;
        const horizontal = Math.min(fraction, 1 - fraction) * width / joints.columns;
        const edge = Math.min(vertical, horizontal);
        face = smooth(Math.max(0, Math.min(1, (edge - joints.gap * .5 + small * .0018) / joints.bevel)));
        relief = joints.depth * face;
        tone = joints.tone;
        chip = hash(column % joints.columns, row, seed) * profile.mottle * .9;
      }
      const k = i * 4;
      const wear = wearMap ? (wearMap[k] - 128) / 128 : 0;
      const flake = kind === 'marking' && speckle + small > 1.1 ? .19 : 0;
      const value = 1 + profile.mottle * large + profile.aggregate * grain + chip + wear * .42 - flake;
      const lit = mix(tone, value, face);
      rgb[k] = lit * 255;
      rgb[k + 1] = lit * 255;
      rgb[k + 2] = lit * 255;
      rgb[k + 3] = 255;
      // Canvas albedo uploads with its Y axis flipped. Match it in the typed data.
      const pixel = ((mask - y) * resolution + x) * 4;
      packed[pixel + 2] = Math.round(255 * Math.min(1, profile.roughness + profile.roughnessShift * (.4 * large + .6 * (1 - face) - .35 * grain) + wear * .09));
      packed[pixel + 3] = Math.round(255 * (1 - profile.aoStrength * ((1 - face) * .8 + (1 - large) * .2)));
      height[i] = relief + profile.grain * grain * mix(.45, 1, face) + wear * .007 - flake * .001;
    }
  }

  const du = resolution / (2 * width), dv = resolution / (2 * depth);
  for (let y = 0; y < resolution; y++) {
    const row = y * resolution, above = ((y - 1) & mask) * resolution, below = ((y + 1) & mask) * resolution;
    const dest = (mask - y) * resolution;
    for (let x = 0; x < resolution; x++) {
      const dx = (height[row + ((x - 1) & mask)] - height[row + ((x + 1) & mask)]) * du;
      const dy = (height[below + x] - height[above + x]) * dv;
      const scale = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
      const pixel = (dest + x) * 4;
      packed[pixel] = Math.round(127.5 + dx * scale);
      packed[pixel + 1] = Math.round(127.5 + dy * scale);
    }
  }

  albedo.context.putImageData(albedo.image, 0, 0);
  const detail = new THREE.DataTexture(packed, resolution, resolution);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.magFilter = THREE.LinearFilter;
  detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.generateMipmaps = true;
  detail.anisotropy = anisotropy;
  detail.needsUpdate = true;
  const result: Maps = {
    albedo: albedo.texture, detail,
    resolution, anisotropy, photo: false, bakeMs: performance.now() - started,
  };
  result.albedo.name = `remaster:${kind}:albedo`;
  result.detail.name = `remaster:${kind}:detail`;
  return result;
}

/** Use native BC1 sRGB where supported. The lossless normal/roughness/cavity map stays uncompressed. */
function compressedAlbedo(maps: Maps) {
  if (maps.compressedAlbedo) return maps.compressedAlbedo;
  const size = maps.resolution;
  const canvas = maps.albedo.image as HTMLCanvasElement;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, size, size).data;
  const gray = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    // CompressedTexture does not flip image rows on upload. Store rows in GL order.
    for (let x = 0; x < size; x++) gray[(size - 1 - y) * size + x] = pixels[(y * size + x) * 4 + 1];
  }
  const texture = new THREE.CompressedTexture(encodeGrayBc1(gray, size), size, size, THREE.RGB_S3TC_DXT1_Format);
  texture.name = `${maps.albedo.name}:bc1`;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maps.albedo.anisotropy;
  texture.needsUpdate = true;
  maps.compressedAlbedo = texture;
  return texture;
}

/** Map set for one surface, baked on first use and shared thereafter. */
export function surfaceMaps(kind: SurfaceKind, options: SurfaceOptions = {}): Maps {
  const resolution = options.resolution ?? 512;
  const anisotropy = options.anisotropy ?? 4;
  // A photo set is baked once per kind; its texel size comes from the file, so
  // the 256-texel PBR request and the full-detail request share one upload.
  const photographic = resolution >= 256 && !!PHOTO[kind] && !!photoBase();
  const key = `${kind}:${photographic ? 'photo' : resolution}:${anisotropy}`;
  let maps = cache.get(key);
  if (!maps) {
    maps = photographic && photoMaps(kind, resolution, anisotropy) ||
      bake(kind, resolution, anisotropy, kind.charCodeAt(0) * 7 + resolution);
    cache.set(key, maps);
  }
  return maps;
}

const lighting = {
  wet: { value: 0 },
  sky: { value: new THREE.Color(.35, .37, .38) },
};

const moistureGridSize = 7;
const moistureGridStep = 40;
const moistureOrigin = {value: new THREE.Vector2()};
const moistureTexture = {value: null as THREE.DataTexture | null};
const moistureBlend = {value: 0};
const asphaltMaterials = new Set<THREE.Material>();
let usesMoistureGrid = false;
let lastMoistureSample = -Infinity;

function setMoistureProgram(enabled: boolean) {
  if (enabled === usesMoistureGrid) return;
  usesMoistureGrid = enabled;
  for (const material of asphaltMaterials) material.needsUpdate = true;
}

/** Sample a reusable neighborhood grid on a fixed world-space lattice. */
export function updateRoadMoistureMap(
  x: number, z: number, time: number, influence: number, sample: (x: number, z: number) => number,
) {
  moistureBlend.value = influence;
  const radius = ((moistureGridSize - 1) * moistureGridStep) / 2;
  const originX = Math.floor(x / moistureGridStep) * moistureGridStep - radius;
  const originZ = Math.floor(z / moistureGridStep) * moistureGridStep - radius;
  if (originX === moistureOrigin.value.x && originZ === moistureOrigin.value.y &&
      time >= lastMoistureSample && time - lastMoistureSample < .5) return;
  moistureOrigin.value.set(originX, originZ);
  lastMoistureSample = time;
  if (!moistureTexture.value) {
    const texture = new THREE.DataTexture(new Uint8Array(moistureGridSize ** 2), moistureGridSize, moistureGridSize, THREE.RedFormat);
    texture.name = 'Regional pavement moisture';
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    moistureTexture.value = texture;
  }
  const texture = moistureTexture.value;
  const pixels = texture.image.data as Uint8Array;
  let wettest = 0;
  for (let row = 0; row < moistureGridSize; row++) for (let column = 0; column < moistureGridSize; column++) {
    const wet = sample(originX + column * moistureGridStep, originZ + row * moistureGridStep);
    const value = Math.round(255 * Math.max(0, Math.min(1, wet)));
    pixels[row * moistureGridSize + column] = value;
    wettest = Math.max(wettest, value);
  }
  // Dry tiles use the ordinary shader. A small hysteresis margin avoids
  // alternating programs at the edge of the first light drizzle.
  setMoistureProgram(wettest >= (usesMoistureGrid ? 2 : 5));
  if (usesMoistureGrid) texture.needsUpdate = true;
}

export function disableRoadMoistureMap() {
  setMoistureProgram(false);
  lastMoistureSample = -Infinity;
}

const MOISTURE_FRAGMENT = `
uniform sampler2D rmMoisture;
uniform vec2 rmMoistureOrigin;
uniform float rmMoistureBlend;
float localRoadMoisture( vec2 position ) {
  vec2 area = ( position - rmMoistureOrigin ) / ${(moistureGridSize - 1) * moistureGridStep}.0;
  vec2 distanceToEdge = min( area, 1.0 - area );
  float interior = smoothstep( 0.0, 0.2, min( distanceToEdge.x, distanceToEdge.y ) );
  if ( interior <= 0.0 ) return rmWet;
  vec2 uv = ( area * ${moistureGridSize - 1}.0 + 0.5 ) / ${moistureGridSize}.0;
  return mix( rmWet, texture2D( rmMoisture, uv ).r, interior * rmMoistureBlend );
}
`;

/** Feed the wetness and the ground light the world already computes (weather.groundLight). */
/** Up to four nearby neon signs mirrored as streaks on wet paving. */
export const NEON_REFLECTION_SITES = 4;
const neon = {
  sites: { value: Array.from({ length: NEON_REFLECTION_SITES }, () => new THREE.Vector4()) },
  colors: { value: Array.from({ length: NEON_REFLECTION_SITES }, () => new THREE.Color(0, 0, 0)) },
  strength: { value: 0 },
};
export interface NeonReflection { x: number; z: number; width: number; color: THREE.Color }

/**
 * Feed nearby lit signs to the wet-road sheen. Strength 0 (daytime, dry, or
 * software) leaves the shading byte-identical: the loop is skipped.
 */
export function setNeonReflections(signs: readonly NeonReflection[], strength: number) {
  neon.strength.value = signs.length ? Math.max(0, Math.min(1, strength)) : 0;
  for (let i = 0; i < NEON_REFLECTION_SITES; i++) {
    const sign = signs[i];
    if (sign) {
      neon.sites.value[i].set(sign.x, sign.z, sign.width, 1);
      neon.colors.value[i].copy(sign.color);
    } else {
      neon.sites.value[i].set(0, 0, 1, 0);
      neon.colors.value[i].setRGB(0, 0, 0);
    }
  }
}
export function neonReflectionStrength() { return neon.strength.value; }

/**
 * Street lamps mirrored as streaks on wet ground (Medium and up). The caller
 * hands the nearest lit bulbs, nearest first: ground position, bulb height
 * and colour. Strength 0 (dry, daytime, Low) skips the loop.
 */
export const ROAD_LAMP_SITES = 8;
const roadLamps = {
  sites: { value: Array.from({ length: ROAD_LAMP_SITES }, () => new THREE.Vector4()) },
  colors: { value: Array.from({ length: ROAD_LAMP_SITES }, () => new THREE.Color(0, 0, 0)) },
  strength: { value: 0 },
};
export interface RoadLamp { x: number; z: number; height: number; color: THREE.Color }
export function setRoadLamps(lamps: readonly RoadLamp[], strength: number) {
  roadLamps.strength.value = lamps.length ? Math.max(0, Math.min(1.5, strength)) : 0;
  for (let i = 0; i < ROAD_LAMP_SITES; i++) {
    const lamp = lamps[i];
    if (lamp) {
      roadLamps.sites.value[i].set(lamp.x, lamp.z, Math.max(.5, lamp.height), 1);
      roadLamps.colors.value[i].copy(lamp.color);
    } else {
      roadLamps.sites.value[i].set(0, 0, 1, 0);
      roadLamps.colors.value[i].setRGB(0, 0, 0);
    }
  }
}
export function roadLampStrength() { return roadLamps.strength.value; }

/**
 * Highest linear luminance that the reflected light on soaked, up-facing
 * ground keeps (a soft knee, so reflections keep their shape). Lamp and
 * neon streaks are added after it. Measured on wet-road-night: wet road stays
 * under 0.8 display luma outside the streak cores.
 */
export const WET_SPECULAR_KNEE = .028;

export function setLighting(wet: number, sky?: THREE.Color) {
  lighting.wet.value = Math.max(0, Math.min(1, wet));
  if (sky) lighting.sky.value.copy(sky);
}

const VERT_A = '#include <common>';
const VERT_B = `#include <common>
varying vec3 vRmWorld;
varying vec3 vRmNormal;`;

// Share the instance transform between the camera, baked material and shadow
// projections, while retaining Three's model-view depth for coplanar overlays.
const vertexProjection = (normal: string) => `vec4 rmPosition = vec4( transformed, 1.0 );
  vec3 rmNormal = ${normal};
  #ifdef USE_BATCHING
    rmPosition = batchingMatrix * rmPosition;
    rmNormal = mat3( batchingMatrix ) * rmNormal;
  #endif
  #ifdef USE_INSTANCING
    rmPosition = instanceMatrix * rmPosition;
    rmNormal = mat3( instanceMatrix ) * rmNormal;
  #endif
  vec4 mvPosition = modelViewMatrix * rmPosition;
  gl_Position = projectionMatrix * mvPosition;
  vec4 worldPosition = modelMatrix * rmPosition;
  vRmWorld = worldPosition.xyz;
  vRmNormal = normalize( mat3( modelMatrix ) * rmNormal );`;
/** Lambert/Phong expose objectNormal; the Basic (software) path only has the raw attribute. */
const VERT_PROJECT = vertexProjection('objectNormal');
const VERT_PROJECT_PBR = VERT_PROJECT.replace(
  'normalize( mat3( modelMatrix ) * rmNormal )', 'inverseTransformDirection( transformedNormal, viewMatrix )',
);
const VERT_PROJECT_BASIC = vertexProjection('normal');
const VERT_LOW_UV = `
  vec3 rmAxis = abs( vRmNormal );
  vRmUv = rmAxis.y >= rmAxis.x && rmAxis.y >= rmAxis.z ? vRmWorld.xz : rmAxis.x >= rmAxis.z ? vRmWorld.zy : vRmWorld.xy;`;

/** Road wear, wet bound and lamp streaks, shared by the Medium street and the PBR ground. */
const NOISE_PARS = `
float rmHash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
float rmValue( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( rmHash( i ), rmHash( i + vec2( 1.0, 0.0 ) ), f.x ),
              mix( rmHash( i + vec2( 0.0, 1.0 ) ), rmHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float rmFbm( vec2 p ) { return .55 * rmValue( p ) + .3 * rmValue( p * 2.13 + 17.1 ) + .15 * rmValue( p * 4.7 - 9.3 ); }
`;
const ROAD_PARS = `
varying vec4 vRmRoad;
uniform vec4 rmLampSite[ ${ROAD_LAMP_SITES} ];
uniform vec3 rmLampColor[ ${ROAD_LAMP_SITES} ];
uniform float rmLampStrength;
${NOISE_PARS}
// A second, rotated and rescaled sample of the same tile, blended in by a
// 11 m noise, so the 2.5 m photo never lines up into a grid from above.
float rmAntiTile( sampler2D map, vec2 uv, vec2 world ) {
  float a = texture2D( map, uv ).g;
  float b = texture2D( map, mat2( .8, .6, -.6, .8 ) * uv * .71 + vec2( .31, .17 ) ).g;
  return mix( a, b, smoothstep( .32, .68, rmValue( world * .09 + 5.3 ) ) );
}
// x: albedo multiplier, y: roughness shift, z: gutter (0..1), w: puddle (0..1).
// vRmRoad holds the slab's own metres: across, along, width, length.
vec4 rmRoadWear( vec2 p, float wet ) {
  float tone = ( .85 + .28 * rmFbm( p * .045 ) ) * ( .93 + .14 * rmValue( p * .21 + 3.7 ) );
  // Resurfaced stretches: blocks of newer, darker asphalt with fairly crisp seams.
  tone *= 1.0 - .11 * smoothstep( .54, .58, rmValue( p * .019 + 41.0 ) );
  float rough = 0.0, gutter = 0.0;
  float near = 1.0 - smoothstep( 24.0, 46.0, length( cameraPosition.xz - p ) );
  float W = vRmRoad.z, L = vRmRoad.w;
  if ( W > 2.5 && L > 2.5 ) {
    float a = abs( vRmRoad.x ), along = vRmRoad.y;
    float junction = 1.0 - step( .25, abs( W - L ) );
    if ( junction < .5 ) {
      float lanes = W >= 19.0 ? max( 1.0, floor( ( W - 6.2 ) / 7.2 ) ) : W >= 17.0 ? 2.0 : 1.0;
      float pitch = W >= 19.0 ? 3.6 : 3.5, start = W >= 19.0 ? 1.025 : 0.0;
      float k = clamp( floor( ( a - start ) / pitch ), 0.0, lanes - 1.0 );
      float d = a - ( start + pitch * ( k + .5 ) );
      float inLane = 1.0 - step( start + pitch * lanes, a );
      float side = vRmRoad.x < 0.0 ? 3.0 : 0.0;
      float drip = smoothstep( .3, .8, rmValue( vec2( along * .13, k * 7.0 + side ) + p * .017 ) );
      float oil = exp( - d * d / .13 ) * inLane * ( .3 + .7 * drip );
      float tracks = exp( - ( abs( d ) - .86 ) * ( abs( d ) - .86 ) / .06 ) * inLane;
      tone *= ( 1.0 - .32 * oil ) * ( 1.0 + .07 * tracks * ( .4 + .6 * rmValue( p * .7 ) ) );
      // Sealed joints between lanes and along the crown: thin tar lines with gaps.
      float joint = abs( a - ( start + pitch * clamp( floor( ( a - start ) / pitch + .5 ), 0.0, lanes ) ) );
      float sealed = step( .42, rmValue( vec2( along * .07, k + side * 5.0 ) ) );
      tone *= 1.0 - .32 * near * sealed * exp( - joint * joint / .0035 ) * ( .7 + .3 * rmValue( p * 9.0 ) );
      rough += .05 * oil - .12 * tracks;
      if ( W >= 11.0 && W < 17.0 && a > 3.7 && a < W * .5 - .5 ) {
        // Parking strip: a stain under most bays.
        float bay = floor( along / 6.4 ) + side * 31.0;
        float h = rmHash( vec2( bay, floor( p.x * .003 ) + floor( p.y * .003 ) * 7.0 ) );
        vec2 spot = vec2( along - ( floor( along / 6.4 ) + .5 ) * 6.4 - ( h - .5 ) * 2.2, a - W * .5 + 1.35 );
        float stain = 1.0 - smoothstep( .25, 1.0, length( spot * vec2( .62, 1.0 ) ) / ( .55 + .5 * h ) );
        tone *= 1.0 - .3 * stain * step( .3, h ) * ( .7 + .3 * rmValue( p * 3.1 ) );
      }
      gutter = 1.0 - smoothstep( .05, 1.1, W * .5 - a );
    } else {
      // Junction box: turning wheels scrub rubber over the middle.
      float r = length( vRmRoad.xy ) / ( W * .5 );
      tone *= 1.0 - .1 * ( 1.0 - smoothstep( .15, .95, r ) ) * ( .45 + .55 * rmValue( p * .4 ) );
    }
    tone *= 1.0 - .34 * gutter * ( .55 + .45 * rmValue( p * .85 ) );
    rough += .05 * gutter;
  }
  // Standing water: low spots of a 4-9 m field, more of them as the rain goes on,
  // and always along the gutter.
  float low = rmFbm( p * .16 + 9.1 ) + .28 * gutter;
  float puddle = wet > .2 ? smoothstep( .86 - .3 * wet, .96 - .3 * wet, low ) : 0.0;
  return vec4( tone, rough, gutter, puddle );
}
// Bulbs mirrored on wet ground. Worked in view angles: the streak is centred
// on the bulb's mirror image (its elevation below the horizon), as narrow as a
// fraction of a degree across and stretched down the screen by roughness.
vec3 rmLampStreaks( vec3 world, float rough ) {
  vec3 sum = vec3( 0.0 );
  if ( rmLampStrength <= 0.0 ) return sum;
  float eye = max( cameraPosition.y - world.y, .3 );
  vec2 toFrag = world.xz - cameraPosition.xz;
  float reach = max( length( toFrag ), .05 );
  float elevation = atan( eye, reach );
  vec2 view = toFrag / reach;
  float spreadDown = .025 + .34 * rough, spreadAcross = .005 + .022 * rough;
  for ( int i = 0; i < ${ROAD_LAMP_SITES}; i++ ) {
    vec4 site = rmLampSite[ i ];
    if ( site.w <= 0.0 ) continue;
    vec2 toLamp = site.xy - cameraPosition.xz;
    float span = length( toLamp );
    if ( span < .5 ) continue;
    vec2 lampView = toLamp / span;
    if ( dot( view, lampView ) <= 0.0 ) continue;
    float mirror = atan( site.z + eye, span );
    float down = ( elevation - mirror ) / spreadDown;
    float across = ( view.x * lampView.y - view.y * lampView.x ) / spreadAcross;
    sum += rmLampColor[ i ] * exp( - down * down - across * across ) / ( 1.0 + span * span * .0004 );
  }
  return sum * rmLampStrength;
}
`;

const VERT_ROAD = `
  #ifdef USE_INSTANCING
    vec2 rmSpan = vec2( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );
    vRmRoad = vec4( position.x * rmSpan.x, position.z * rmSpan.y, rmSpan );
  #else
    vRmRoad = vec4( 0.0 );
  #endif`;

const FRAG_PARS = `#include <common>
uniform sampler2D rmAlbedoMap;
uniform sampler2D rmDetailMap;
uniform vec2 rmScale;
uniform float rmNormalScale;
uniform float rmAOStrength;
uniform float rmWetDarken;
uniform float rmWetRoughness;
uniform float rmMacro;
uniform float rmWet;
uniform vec3 rmSky;
uniform vec4 rmNeonSite[ ${NEON_REFLECTION_SITES} ];
uniform vec3 rmNeonColor[ ${NEON_REFLECTION_SITES} ];
uniform float rmNeonStrength;
varying vec3 vRmWorld;
varying vec3 vRmNormal;
float rmGloss;
vec4 rmWearAt = vec4( 1.0, 0.0, 0.0, 0.0 );
// Low-frequency tone over the world, so one photographed tile does not repeat
// as a grid across a long road or wall. Wavelengths sit around 7 m and 30 m.
float rmMacroTone( vec2 p ) {
  return sin( p.x * .83 + p.y * .51 ) * sin( p.y * .77 - p.x * .37 ) * .6
       + sin( p.x * .17 - p.y * .23 + 2.1 ) * .4;
}`;

const FRAG_SURFACE = `#include <map_fragment>
  vec3 rmAxis = abs( vRmNormal );
  vec2 rmUv;
  vec3 rmT;
  vec3 rmB;
  if ( rmAxis.y >= rmAxis.x && rmAxis.y >= rmAxis.z ) {
    rmUv = vRmWorld.xz; rmT = vec3( 1.0, 0.0, 0.0 ); rmB = vec3( 0.0, 0.0, 1.0 );
  } else if ( rmAxis.x >= rmAxis.z ) {
    rmUv = vRmWorld.zy; rmT = vec3( 0.0, 0.0, 1.0 ); rmB = vec3( 0.0, 1.0, 0.0 );
  } else {
    rmUv = vRmWorld.xy; rmT = vec3( 1.0, 0.0, 0.0 ); rmB = vec3( 0.0, 1.0, 0.0 );
  }
  rmUv /= rmScale;
  float rmWetness = rmWet;
  vec4 rmPacked = texture2D( rmDetailMap, rmUv );
  float rmCavity = mix( 1.0, rmPacked.a, rmAOStrength );
  rmGloss = 1.0 - mix( rmPacked.b, rmPacked.b * rmWetRoughness, rmWetness );
  diffuseColor.rgb *= texture2D( rmAlbedoMap, rmUv ).g * rmCavity * mix( 1.0, rmWetDarken, rmWetness ) * ( 1.0 + rmMacro * rmMacroTone( vRmWorld.xz ) );`;

/** Sidewalks and plazas: stains, gum and drip spots, grime toward the slab's outer edges. */
const PAVING_WEAR = `
vec4 rmPavingWear( vec2 p, float wet ) {
  float tone = ( .94 + .12 * rmFbm( p * .11 ) ) * ( 1.0 - .13 * smoothstep( .8, .93, rmValue( p * 1.9 + 2.0 ) ) );
  tone *= 1.0 - .09 * smoothstep( .58, .8, rmFbm( p * .33 + 4.4 ) );
  float W = vRmRoad.z;
  if ( W > 2.5 && vRmRoad.w > 2.5 ) tone *= 1.0 - .12 * ( 1.0 - smoothstep( 0.0, .7, W * .5 - abs( vRmRoad.x ) ) );
  float puddle = wet > .25 ? smoothstep( .9 - .2 * wet, .97 - .2 * wet, rmFbm( p * .3 + 1.7 ) ) : 0.0;
  return vec4( tone, .04 * ( 1.0 - tone ), 0.0, puddle );
}
`;

/** Lane paint: whole street sections repainted, the rest worn through in flakes. */
const MARKING_WEAR = `
vec4 rmMarkingWear( vec2 p, float wet ) {
  float fresh = step( .58, rmValue( p * .021 + 1.3 ) );
  float flake = .55 * rmValue( p * 6.5 ) + .65 * rmFbm( p * 1.2 + 4.0 );
  float worn = smoothstep( .56, .86, flake ) * ( 1.0 - .8 * fresh );
  return vec4( mix( 1.0, .48, worn ), .12 * worn, 0.0, 0.0 );
}
`;

/**
 * Medium lane paint: the plain Lambert paint, worn through in flakes like the
 * PBR marking (whole stretches repainted fresh) and dulled by rain. Instance
 * colours (white, yellow) pass through; one extra program, no extra draw.
 */
export function streetMarkingMaterial() {
  const material = new THREE.MeshLambertMaterial();
  material.name = 'remaster:marking:street';
  material.onBeforeCompile = shader => {
    shader.uniforms.rmWet = lighting.wet;
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\nvarying vec2 vRmMark;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 rmMarkWorld = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    rmMarkWorld = instanceMatrix * rmMarkWorld;
  #endif
  vRmMark = ( modelMatrix * rmMarkWorld ).xz;`);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>',
      `#include <common>\nvarying vec2 vRmMark;\nuniform float rmWet;\n${NOISE_PARS}${MARKING_WEAR}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb *= rmMarkingWear( vRmMark, rmWet ).x * ( 1.0 - .3 * rmWet );`);
  };
  material.customProgramCacheKey = () => 'remaster:marking:street:1';
  return material;
}

/** String.replace that fails loudly when three's chunk or ours no longer matches. */
function replaceOnce(text: string, find: string, replacement: string) {
  if (!text.includes(find)) throw new Error('Remaster shader chunk changed');
  return text.replace(find, replacement);
}

const GROUND_WEAR: Partial<Record<SurfaceKind, string>> = {
  asphalt: 'rmRoadWear', paving: 'rmPavingWear', concrete: 'rmPavingWear', marking: 'rmMarkingWear',
};

/** Replaces the plain albedo and roughness of FRAG_SURFACE on ground kinds. */
const groundSurface = (wear: string) => replaceOnce(FRAG_SURFACE,
  `rmGloss = 1.0 - mix( rmPacked.b, rmPacked.b * rmWetRoughness, rmWetness );
  diffuseColor.rgb *= texture2D( rmAlbedoMap, rmUv ).g`,
  `rmWearAt = mix( vec4( 1.0, 0.0, 0.0, 0.0 ), ${wear}( vRmWorld.xz, rmWetness ), smoothstep( .8, .95, normalize( vRmNormal ).y ) );
  float rmRough = clamp( rmPacked.b + rmWearAt.y, 0.0, 1.0 );
  rmGloss = 1.0 - mix( rmRough, rmRough * rmWetRoughness * ( 1.0 - .72 * rmWearAt.w ), rmWetness );
  diffuseColor.rgb *= rmAntiTile( rmAlbedoMap, rmUv, vRmWorld.xz ) * rmWearAt.x * mix( 1.0, .8, rmWearAt.w * rmWetness )`);

/**
 * Soaked ground: the reflected light passes a soft luminance knee (puddles
 * get more headroom), then the lamp streaks go on top. Runs after the sky
 * sheen and before the neon streaks in FRAG_SHEEN.
 */
const FRAG_GROUND_WET = `
    float rmSoak = rmWetness * smoothstep( .8, .95, normalize( vRmNormal ).y );
    if ( rmSoak > 0.0 ) {
      vec3 rmSpec = reflectedLight.indirectSpecular;
      float rmLuma = dot( rmSpec, vec3( .2126, .7152, .0722 ) );
      float rmKnee = rmSpecularKnee * ( 1.0 + 1.1 * rmWearAt.w );
      float rmKept = rmKnee * ( 1.0 - exp( - rmLuma / rmKnee ) );
      reflectedLight.indirectSpecular = mix( rmSpec, rmSpec * ( rmKept / max( rmLuma, 1e-5 ) ), rmSoak );
      reflectedLight.indirectSpecular += rmLampStreaks( vRmWorld, 1.0 - rmGloss ) * rmSoak * ( .35 + .65 * rmFresnel );
    }`;

/** Medium road: one albedo tap pair, wear, wet darkening, bounded sheen, neon and lamp streaks. No lights. */
const FRAG_STREET_PARS = `#include <common>
uniform sampler2D rmAlbedoMap;
uniform vec2 rmScale;
uniform float rmWet;
uniform float rmWetDarken;
uniform float rmSpecularKnee;
uniform vec3 rmSky;
uniform vec4 rmNeonSite[ ${NEON_REFLECTION_SITES} ];
uniform vec3 rmNeonColor[ ${NEON_REFLECTION_SITES} ];
uniform float rmNeonStrength;
varying vec3 vRmWorld;
varying vec3 vRmNormal;
varying vec2 vRmUv;
${ROAD_PARS}`;

const FRAG_STREET_SURFACE = `#include <map_fragment>
  float rmWetness = rmWet;
  float rmUpFace = step( .75, vRmNormal.y );
  vec4 rmWearAt = mix( vec4( 1.0, 0.0, 0.0, 0.0 ), rmRoadWear( vRmWorld.xz, rmWetness ), rmUpFace );
  diffuseColor.rgb *= rmAntiTile( rmAlbedoMap, vRmUv / rmScale, vRmWorld.xz ) * rmWearAt.x *
    mix( 1.0, rmWetDarken * mix( 1.0, .78, rmWearAt.w ), rmWetness );
  if ( rmWetness > 0.035 && rmUpFace > 0.0 ) {
    vec3 rmEye = cameraPosition - vRmWorld;
    float rmGlance = clamp( 1.0 - abs( rmEye.y ) / max( length( rmEye ), .001 ), 0.0, 1.0 );
    float rmGlance2 = rmGlance * rmGlance;
    float rmFresnel = .04 + .96 * rmGlance2 * rmGlance2 * rmGlance;
    float rmRough = clamp( mix( .34, .07, rmWearAt.w ) + rmWearAt.y, .04, 1.0 );
    // The night sky is dark: the film mostly hides the asphalt, it does not light it.
    vec3 rmSheen = rmSky * rmFresnel * ( .1 + .45 * rmWearAt.w ) * rmWetness;
    float rmLuma = dot( rmSheen, vec3( .2126, .7152, .0722 ) );
    float rmKnee = rmSpecularKnee * .79 * ( 1.0 + 1.4 * rmWearAt.w );
    diffuseColor.rgb += rmSheen * ( rmKnee * ( 1.0 - exp( - rmLuma / rmKnee ) ) / max( rmLuma, 1e-5 ) );
    if ( rmNeonStrength > 0.0 ) {
      for ( int i = 0; i < ${NEON_REFLECTION_SITES}; i++ ) {
        vec4 site = rmNeonSite[ i ];
        if ( site.w <= 0.0 ) continue;
        vec2 toEye = cameraPosition.xz - site.xy;
        vec2 axis = toEye / max( length( toEye ), 0.001 );
        vec2 offset = vRmWorld.xz - site.xy;
        float along = dot( offset, axis );
        float across = offset.x * axis.y - offset.y * axis.x;
        float streak = exp( -across * across / ( site.z * site.z * 0.18 ) ) * exp( -max( along, 0.0 ) * 0.11 - max( -along, 0.0 ) * 1.6 );
        diffuseColor.rgb += rmNeonColor[ i ] * streak * rmNeonStrength * ( 0.25 + rmFresnel ) * rmWetness * 1.1;
      }
    }
    diffuseColor.rgb += rmLampStreaks( vRmWorld, rmRough ) * rmWetness * ( .35 + .65 * rmFresnel );
  }`;

const FRAG_NORMAL = `#include <normal_fragment_maps>
  vec2 rmSlope = rmPacked.rg * 2.0 - 1.0;
  float rmNormalZ = sqrt( max( 1.0 - dot( rmSlope, rmSlope ), 0.0064 ) );
  rmSlope *= rmNormalScale;
  vec3 rmWorldNormal = normalize( rmT * rmSlope.x + rmB * rmSlope.y + normalize( vRmNormal ) * rmNormalZ );
  normal = mat3( viewMatrix ) * rmWorldNormal;`;

const FRAG_PBR_NORMAL = `#include <normal_fragment_maps>
  vec2 rmSlope = ( rmPacked.rg * 2.0 - 1.0 ) * rmNormalScale;
  vec3 rmGeom = normalize( vRmNormal );
  vec3 rmPerturb = rmT * rmSlope.x + rmB * rmSlope.y;
  rmPerturb -= rmGeom * dot( rmGeom, rmPerturb );
  normal = normalize( mat3( viewMatrix ) * ( rmGeom + rmPerturb ) );`;

const FRAG_PBR_ROUGHNESS = `#include <roughnessmap_fragment>
  roughnessFactor = clamp( 1.0 - rmGloss, 0.08, 1.0 );`;

const FRAG_PBR_METALNESS = `#include <metalnessmap_fragment>
  metalnessFactor *= mix( 0.38, 1.0, rmPacked.a );`;

const FRAG_SHEEN = `#include <lights_fragment_end>
  {
    float rmEdge = 1.0 - saturate( dot( normal, geometryViewDir ) );
    float rmEdge2 = rmEdge * rmEdge;
    float rmFresnel = 0.045 + 0.955 * rmEdge2 * rmEdge2 * rmEdge;
    reflectedLight.indirectSpecular += rmSky * rmFresnel * rmGloss * ( 0.60 + rmWet * 0.94 );
    #ifdef RM_GROUND
    ${FRAG_GROUND_WET}
    #endif
    if ( rmNeonStrength > 0.0 ) {
      // Neon on wet paving: a streak stretched from the sign toward the viewer.
      for ( int i = 0; i < ${NEON_REFLECTION_SITES}; i++ ) {
        vec4 site = rmNeonSite[ i ];
        if ( site.w <= 0.0 ) continue;
        vec2 toEye = cameraPosition.xz - site.xy;
        vec2 axis = toEye / max( length( toEye ), 0.001 );
        vec2 offset = vRmWorld.xz - site.xy;
        float along = dot( offset, axis );
        float across = offset.x * axis.y - offset.y * axis.x;
        float streak = exp( -across * across / ( site.z * site.z * 0.18 ) ) * exp( -max( along, 0.0 ) * 0.11 - max( -along, 0.0 ) * 1.6 );
        #ifdef RM_GROUND
        streak *= .7;
        #endif
        reflectedLight.indirectSpecular += rmNeonColor[ i ] * streak * rmNeonStrength * rmGloss * ( 0.25 + rmFresnel ) * rmWetness * 1.6;
      }
    }
  }`;

const FRAG_FLAT = `#include <common>
uniform sampler2D rmAlbedoMap;
uniform vec2 rmScale;
uniform float rmWet;
varying vec3 vRmWorld;
varying vec3 vRmNormal;
varying vec2 vRmUv;`;

/** Software path: one albedo sample with no dynamic lights or tangent-space normal. */
const FRAG_FLAT_SURFACE = `#include <map_fragment>
  float rmWetness = rmWet;
  vec3 rmGrain = texture2D( rmAlbedoMap, vRmUv / rmScale ).rgb;
  diffuseColor.rgb *= rmGrain * mix( 1.0, 0.55, rmWetness * 0.8 );`;

// A shallow sky glint is enough to read as wet on Low without a reflection target
// or more texture samples. Restrict it to the upper, rain-soaked asphalt faces.
const FRAG_FLAT_ROAD = `${FRAG_FLAT_SURFACE}
  if ( rmWetness > 0.035 && vRmNormal.y >= 0.75 ) {
    vec3 rmEye = cameraPosition - vRmWorld;
    vec2 rmHorizontal = abs( rmEye.xz );
    float rmSpan = max( rmHorizontal.x, rmHorizontal.y ) + 0.414 * min( rmHorizontal.x, rmHorizontal.y );
    float rmGlance = rmSpan / max( rmSpan + abs( rmEye.y ), 0.001 );
    float rmEdge = rmGlance * rmGlance;
    diffuseColor.rgb += rmSky * rmEdge * rmEdge * rmWetness * ( 0.10 + 0.065 * rmGrain.r );
  }`;

/** Blinn-Phong lobe on top of Lambert, driven by the roughness map. */
const FRAG_DIRECT = `#include <lights_lambert_pars_fragment>
void RE_Direct_Remaster( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
  vec3 irradiance = dotNL * directLight.color;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  vec3 rmHalf = normalize( directLight.direction + geometryViewDir );
  float power = 2.0 + rmGloss * rmGloss * 720.0;
  float fresnel = 0.045 + 0.955 * pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 5.0 );
  float lobe = pow( saturate( dot( geometryNormal, rmHalf ) ), power ) * ( power + 8.0 ) / 25.1327;
  reflectedLight.directSpecular += irradiance * ( lobe * fresnel * rmGloss );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Remaster`;

/**
 * A material that renders one surface kind, at the same cost tier the world
 * already uses: `'lit'` Lambert (sun + hemisphere, shadows optional), `'wet'`
 * Phong (the rain-time road material) and `'flat'` Basic (shadow-free software
 * path, one albedo sample with rain-time asphalt glint), and `'pbr'`
 * Standard (GGX with packed world-space normals, roughness and cavity).
 */
export function surfaceMaterial(kind: SurfaceKind, mode: 'pbr', options?: SurfaceOptions): THREE.MeshStandardMaterial;
export function surfaceMaterial(kind: SurfaceKind, mode?: Exclude<SurfaceMode, 'pbr'>, options?: SurfaceOptions): ClassicSurface;
export function surfaceMaterial(
  kind: SurfaceKind,
  mode: SurfaceMode = 'lit',
  options: SurfaceOptions = {},
): ClassicSurface | THREE.MeshStandardMaterial {
  const maps = surfaceMaps(kind, options);
  const profile = PROFILES[kind];
  let material: ClassicSurface | THREE.MeshStandardMaterial;
  if (mode === 'pbr') {
    material = new THREE.MeshStandardMaterial({ roughness: profile.roughness, metalness: profile.metalness ?? 0 });
    // Ambient comes from the hemisphere, the same as the Lambert walls beside it;
    // the probe's diffuse term was filling cast shadows on roads and paving.
    const defined = material as unknown as { defines?: Record<string, string> };
    defined.defines = { ...defined.defines, SKY_DIFFUSE: '0.0' };
  }
  else if (mode === 'wet') material = new THREE.MeshPhongMaterial({ shininess: 40, specular: 0x6d7c7d });
  else if (mode === 'flat' || mode === 'street') material = new THREE.MeshBasicMaterial();
  else material = new THREE.MeshLambertMaterial();
  material.name = `remaster:${kind}:${mode}`;
  const asphalt = kind === 'asphalt';
  if (asphalt) {
    asphaltMaterials.add(material);
    material.addEventListener('dispose', () => asphaltMaterials.delete(material));
  }

  material.onBeforeCompile = (shader, renderer) => {
    const regional = asphalt && usesMoistureGrid;
    const compressed = mode === 'pbr' && !maps.photo && renderer.extensions.has('WEBGL_compressed_texture_s3tc_srgb');
    shader.uniforms.rmAlbedoMap = { value: compressed ? compressedAlbedo(maps) : maps.albedo };
    shader.uniforms.rmWet = lighting.wet;
    shader.uniforms.rmSky = lighting.sky;
    shader.uniforms.rmNeonSite = neon.sites;
    shader.uniforms.rmNeonColor = neon.colors;
    shader.uniforms.rmNeonStrength = neon.strength;
    shader.uniforms.rmScale = { value: new THREE.Vector2(...profile.size) };
    if (regional) {
      shader.uniforms.rmMoisture = moistureTexture;
      shader.uniforms.rmMoistureOrigin = moistureOrigin;
      shader.uniforms.rmMoistureBlend = moistureBlend;
    }
    const street = mode === 'street';
    const low = mode === 'flat' || mode === 'lite' || street;
    const wear = mode === 'pbr' ? GROUND_WEAR[kind] : street ? 'rmRoadWear' : undefined;
    const projection = mode === 'flat' || street ? VERT_PROJECT_BASIC : mode === 'pbr' ? VERT_PROJECT_PBR : VERT_PROJECT;
    const vertexPars = (low ? `${VERT_B}\nvarying vec2 vRmUv;` : VERT_B) + (wear ? '\nvarying vec4 vRmRoad;' : '');
    shader.vertexShader = shader.vertexShader
      .replace(VERT_A, vertexPars)
      .replace('#include <project_vertex>', (low ? projection + VERT_LOW_UV : projection) + (wear ? VERT_ROAD : ''))
      .replace('#include <worldpos_vertex>', '');
    if (wear) {
      shader.uniforms.rmLampSite = roadLamps.sites;
      shader.uniforms.rmLampColor = roadLamps.colors;
      shader.uniforms.rmLampStrength = roadLamps.strength;
      shader.uniforms.rmSpecularKnee = { value: WET_SPECULAR_KNEE };
    }
    if (street) {
      // No lights on this path to lose to the water film, so the soak shows as albedo.
      shader.uniforms.rmWetDarken = { value: 1 - Math.min(.75, profile.wetDarken * 1.55) };
      shader.fragmentShader = shader.fragmentShader
        .replace(VERT_A, regional ? FRAG_STREET_PARS + MOISTURE_FRAGMENT : FRAG_STREET_PARS)
        .replace('#include <map_fragment>', regional
          ? FRAG_STREET_SURFACE.replace('rmWetness = rmWet', 'rmWetness = localRoadMoisture( vRmWorld.xz )') : FRAG_STREET_SURFACE);
      return;
    }
    if (low) {
      const pars = asphalt ? `${FRAG_FLAT}\nuniform vec3 rmSky;` : FRAG_FLAT;
      const surface = asphalt ? FRAG_FLAT_ROAD : FRAG_FLAT_SURFACE;
      shader.fragmentShader = shader.fragmentShader
        .replace(VERT_A, regional ? pars + MOISTURE_FRAGMENT : pars)
        .replace('#include <map_fragment>', regional
          ? surface.replace('rmWetness = rmWet', 'rmWetness = localRoadMoisture( vRmWorld.xz )') : surface);
      return;
    }
    shader.uniforms.rmDetailMap = { value: maps.detail };
    shader.uniforms.rmNormalScale = { value: profile.normalStrength };
    shader.uniforms.rmAOStrength = { value: profile.aoStrength };
    shader.uniforms.rmWetDarken = { value: 1 - profile.wetDarken };
    shader.uniforms.rmWetRoughness = { value: .38 };
    shader.uniforms.rmMacro = { value: PHOTO[kind]?.macro ?? 0 };
    const pars = wear
      ? `#define RM_GROUND\n${FRAG_PARS}\nuniform float rmSpecularKnee;\n${ROAD_PARS}${PAVING_WEAR}${MARKING_WEAR}` : FRAG_PARS;
    const surface = wear ? groundSurface(wear) : FRAG_SURFACE;
    let fragment = shader.fragmentShader
      .replace(VERT_A, regional ? pars + MOISTURE_FRAGMENT : pars)
      .replace('#include <map_fragment>', regional
        ? surface.replace('rmWetness = rmWet', 'rmWetness = localRoadMoisture( vRmWorld.xz )') : surface)
      .replace('#include <normal_fragment_maps>', mode === 'pbr' ? FRAG_PBR_NORMAL : FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', regional
        ? FRAG_SHEEN.replace('rmWet * 0.94', 'rmWetness * 0.94') : FRAG_SHEEN);
    if (mode === 'lit') fragment = fragment.replace('#include <lights_lambert_pars_fragment>', FRAG_DIRECT);
    if (mode === 'pbr') fragment = fragment
      .replace('#include <roughnessmap_fragment>', FRAG_PBR_ROUGHNESS)
      .replace('#include <metalnessmap_fragment>', FRAG_PBR_METALNESS);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `remaster:${kind}:${mode}${asphalt && usesMoistureGrid ? ':regional' : ''}`;
  return material;
}

/* ---------------------------------------------------------------- exposure */

const ACES_IN = [
  0.59719, 0.35458, 0.04823,
  0.07600, 0.90834, 0.01566,
  0.02840, 0.13383, 0.83777,
];
const ACES_OUT = [
  1.60475, -0.53108, -0.07367,
  -0.10208, 1.10813, -0.00605,
  -0.00327, -0.07276, 1.07602,
];
const mul = (m: number[], v: number[]) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
const saturate = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Three's ACESFilmicToneMapping, in JavaScript, so hints can be checked here. */
export function acesFilmic(rgb: readonly number[], exposure = 1) {
  let color = mul(ACES_IN, [rgb[0] * exposure, rgb[1] * exposure, rgb[2] * exposure]);
  color = color.map((x) => {
    const a = x * (x + 0.0245786) - 0.000090537;
    const b = x * (0.983729 * x + 0.4329510) + 0.238081;
    return a / b;
  });
  return mul(ACES_OUT, color).map(saturate);
}

interface ExposureSample { hour: number; exposure: number }

/**
 * Measured, not guessed: for each hour the tool swept ACES exposure 0.70-2.20
 * in 0.05 steps over the stock square view (1600x900, D3D11) and kept the
 * value whose frame mean matched the untone-mapped frame's mean. Residual
 * error at every sample is under 0.004 of a unit, with no clipped pixels,
 * so switching to ACES keeps the authored brightness and only rolls off
 * highlights (sky, sun disc, wet specular).
 */
const EXPOSURE_CURVE: ExposureSample[] = [
  { hour: 0, exposure: 1.15 },
  { hour: 5.4, exposure: 1.15 },
  { hour: 6.5, exposure: 1.35 },
  { hour: 9, exposure: 0.9 },
  { hour: 12, exposure: 0.86 },
  { hour: 16, exposure: 1.0 },
  { hour: 17.7, exposure: 1.25 },
  { hour: 18.5, exposure: 1.45 },
  { hour: 20.5, exposure: 1.2 },
  { hour: 23.2, exposure: 1.15 },
  { hour: 24, exposure: 1.15 },
];

export interface ExposureHint {
  toneMapping: THREE.ToneMapping;
  exposure: number;
  /** Guidance for the parent renderer; expose/fog/quality stay as they are. */
  note: string;
}

/**
 * Filmic exposure for the current hour. Keeps the authored brightness (the
 * renderer runs NoToneMapping, so switching to ACES without this darkens the
 * frame by roughly a stop), and lets the highlight roll-off clean the sky.
 */
export function exposureHint(hour: number, wet = 0): ExposureHint {
  const h = ((hour % 24) + 24) % 24;
  let a = EXPOSURE_CURVE[EXPOSURE_CURVE.length - 1], b = EXPOSURE_CURVE[0];
  for (let i = 0; i < EXPOSURE_CURVE.length - 1; i++) {
    if (h >= EXPOSURE_CURVE[i].hour && h <= EXPOSURE_CURVE[i + 1].hour) {
      a = EXPOSURE_CURVE[i];
      b = EXPOSURE_CURVE[i + 1];
      break;
    }
  }
  const t = b.hour === a.hour ? 0 : (h - a.hour) / (b.hour - a.hour);
  const exposure = (a.exposure + (b.exposure - a.exposure) * t) * (1 + Math.min(1, Math.max(0, wet)) * .1);
  return { toneMapping: THREE.ACESFilmicToneMapping, exposure: Math.round(exposure * 100) / 100, note: 'ACESFilmic, matches the authored frame at this hour' };
}

let activeToneMapping: THREE.ToneMapping | null = null;

/**
 * Applies the hint to a renderer. Tone mapping is a compile-time define in
 * three, so the first switch (or any later one) recompiles whatever the scene
 * already compiled; pass the scene and that stays correct at any point in the
 * frame. Exposure-only changes after that are a uniform write.
 */
export function applyExposure(renderer: THREE.WebGLRenderer, hour: number, wet = 0, scene?: THREE.Scene) {
  const hint = exposureHint(hour, wet);
  const changed = activeToneMapping !== hint.toneMapping;
  activeToneMapping = hint.toneMapping;
  renderer.toneMapping = hint.toneMapping;
  // Medium+ night lift (round three, Package B): the night-lights module sets this
  // factor (1 = unchanged) so an unlit lawn reads dark blue-grey, not black. Low never sets it.
  const lift = (globalThis as { __btaNightExposure?: number }).__btaNightExposure;
  renderer.toneMappingExposure = typeof lift === 'number' && lift > 0 ? hint.exposure * lift : hint.exposure;
  if (changed && scene) scene.traverse((object) => {
    const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true;
  });
  return hint;
}

/* ----------------------------------------------------------------- puddles */

/** Objects on this layer are visible to the gameplay camera only. */
export const REFLECTION_EXCLUDED_LAYER = 1;

export interface PuddleSite {
  x: number;
  z: number;
  /** Across-street width in metres. */
  w: number;
  /** Along-street length in metres. */
  d: number;
  yaw?: number;
  /** Ground height at the site; defaults to 0.068, above the road surface. */
  y?: number;
}

export interface PuddleOptions {
  resolution?: number;
  /** Puddle sits at this real-world y unless a site overrides it. */
  height?: number;
  /** Only one patch is drawn at a time; this is how far to look for a site. */
  radius?: number;
}

interface BoundedPuddle extends PuddleSite {
  y: number;
  bounds: THREE.Box3;
}

// The shader tests an ellipse shifted by at most .25 in Y. Trim only the
// corners outside that whole envelope, in the plane's [-.5, .5] space.
const cornerCut = (Math.sqrt(.98 + .98 / (1.05 * 1.05)) + .25 - 1) / 2;
const puddleOutline = [
  [-.5, -cornerCut], [-cornerCut, -.5], [cornerCut, -.5], [.5, -cornerCut],
  [.5, cornerCut], [cornerCut, .5], [-cornerCut, .5], [-.5, cornerCut],
];
const clipPlanes = [[2, 1], [0, 1], [0, -1], [1, 1], [1, -1], [2, -1]];
const clipVertices = () => Array.from({ length: puddleOutline.length + clipPlanes.length }, () => new THREE.Vector4());

/**
 * One cached planar reflection at the nearest visible wet site. Reuse the
 * capture's projection between passes so reflected buildings stay in place.
 */
export class WetPuddles {
  readonly mesh: THREE.Mesh;
  readonly stats = { passes: 0, calls: 0, triangles: 0, capturePixels: 0, width: 0, height: 0 };
  private readonly sites: BoundedPuddle[];
  private readonly radius: number;
  private readonly surface: Reflector;
  private readonly viewProjection = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private readonly captureCamera = new THREE.PerspectiveCamera();
  private readonly captureWindow = new THREE.Matrix4();
  private readonly captureUV = new THREE.Matrix4();
  private readonly projectedOutline = clipVertices();
  private readonly clippedOutline = clipVertices();
  private current = -1;
  private now = 0;
  private nextCapture = -Infinity;

  constructor(scene: THREE.Scene, sites: PuddleSite[], options: PuddleOptions = {}) {
    this.radius = options.radius ?? 58;
    this.sites = sites.map(site => {
      const y = site.y ?? options.height ?? .068;
      const yaw = site.yaw ?? 0;
      const cosine = Math.abs(Math.cos(yaw)), sine = Math.abs(Math.sin(yaw));
      const xExtent = (site.w * cosine + site.d * sine) / 2;
      const zExtent = (site.w * sine + site.d * cosine) / 2;
      const bounds = new THREE.Box3(
        new THREE.Vector3(site.x - xExtent, y - .01, site.z - zExtent),
        new THREE.Vector3(site.x + xExtent, y + .01, site.z + zExtent),
      );
      return { ...site, y, bounds };
    });
    const width = options.resolution ?? 320, height = Math.max(64, width >> 1);
    this.stats.width = width;
    this.stats.height = height;
    this.surface = new Reflector(new THREE.PlaneGeometry(1, 1), {
      textureWidth: width,
      textureHeight: height,
      multisample: 0,
      clipBias: .002,
      shader: {
        name: 'WetPuddle',
        uniforms: {
          color: { value: new THREE.Color() }, textureMatrix: { value: new THREE.Matrix4() },
          tDiffuse: { value: null }, strength: { value: 0 }, tint: { value: new THREE.Color(.94, .96, .98) },
        },
        vertexShader: `uniform mat4 textureMatrix;varying vec4 vProjection;varying vec2 vShape;varying vec3 vWorld;
void main(){vShape=uv;vProjection=textureMatrix*vec4(position,1.);vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform sampler2D tDiffuse;uniform float strength;uniform vec3 tint;varying vec4 vProjection;varying vec2 vShape;varying vec3 vWorld;
void main(){
  vec2 p=vShape*2.-1.;
  float rag=.18*sin(p.x*23.)+.07*sin(p.x*61.);
  float side=(p.y+rag)*1.05;
  float edge=1.-smoothstep(.35,.98,p.x*p.x+side*side);
  if(edge<=0.||vProjection.w<=0.)discard;
  vec2 uv=vProjection.xy/vProjection.w;
  uv.x+=sin(p.x*29.)*sin(p.y*17.)*.0026;
  vec2 border=min(uv,1.-uv);
  edge*=smoothstep(0.,.035,min(border.x,border.y));
  if(edge<=0.)discard;
  vec3 rgb=texture2D(tDiffuse,uv).rgb*tint;
  vec3 toEye=normalize(cameraPosition-vWorld);
  float grazing=1.-abs(toEye.y);
  float grazing2=grazing*grazing;
  float fresnel=.05+.95*grazing2*grazing2*grazing;
  gl_FragColor=vec4(rgb,edge*strength*fresnel);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      },
    });
    const material = this.surface.material as THREE.ShaderMaterial;
    material.transparent = true;
    material.depthWrite = false;
    material.toneMapped = true;
    this.surface.renderOrder = 4;
    this.surface.visible = false;
    this.surface.receiveShadow = false;
    this.surface.name = 'wet puddles';
    const reflect = this.surface.onBeforeRender;
    this.surface.onBeforeRender = (renderer, renderedScene, camera, geometry, drawMaterial, group) => {
      if (this.now < this.nextCapture) return;
      const captureCamera = this.prepareCapture(camera);
      if (!captureCamera) return;
      const info = renderer.info, counters = info.render;
      const autoReset = info.autoReset, updateShadows = renderer.shadowMap.needsUpdate;
      const updateScene = renderedScene.matrixWorldAutoUpdate;
      const { calls, triangles, lines, points, frame } = counters;
      // This is nested inside the main render after its world-matrix update.
      info.autoReset = false;
      renderer.shadowMap.needsUpdate = false;
      renderedScene.matrixWorldAutoUpdate = false;
      try {
        reflect.call(this.surface, renderer, renderedScene, captureCamera, geometry, drawMaterial, group);
        if (counters.frame !== frame) {
          if (captureCamera !== camera) material.uniforms.textureMatrix.value.premultiply(this.captureUV);
          const viewport = this.surface.getRenderTarget().viewport;
          this.nextCapture = this.now + 1000 / 12;
          this.stats.passes++;
          this.stats.calls += counters.calls - calls;
          this.stats.triangles += counters.triangles - triangles;
          this.stats.capturePixels += viewport.z * viewport.w;
        }
      } finally {
        info.autoReset = autoReset;
        renderer.shadowMap.needsUpdate = updateShadows;
        renderedScene.matrixWorldAutoUpdate = updateScene;
        counters.calls = calls;
        counters.triangles = triangles;
        counters.lines = lines;
        counters.points = points;
      }
    };
    scene.add(this.surface);
    this.mesh = this.surface as unknown as THREE.Mesh;
  }

  private prepareCapture(camera: THREE.Camera) {
    const target = this.surface.getRenderTarget();
    const { width, height } = target;
    target.viewport.set(0, 0, width, height);
    target.scissorTest = false;
    if (!(camera instanceof THREE.PerspectiveCamera) || camera.projectionMatrix.elements[8] !== 0 || camera.viewport) {
      return camera;
    }

    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.surface.matrixWorld);
    let outline = this.projectedOutline, scratch = this.clippedOutline;
    let count = puddleOutline.length;
    for (let i = 0; i < count; i++) {
      const [x, y] = puddleOutline[i];
      outline[i].set(x, y, 0, 1).applyMatrix4(this.viewProjection);
    }
    // Keep the polygon in homogeneous space until every view-plane clipping
    // is done. Points behind the eye never enter the perspective divide.
    for (const [axis, side] of clipPlanes) {
      let clipped = 0;
      let before = outline[count - 1];
      let beforeDistance = before.w + side * before.getComponent(axis);
      for (let i = 0; i < count; i++) {
        const after = outline[i];
        const afterDistance = after.w + side * after.getComponent(axis);
        if ((beforeDistance < 0 && afterDistance > 0) || (beforeDistance > 0 && afterDistance < 0)) {
          const t = beforeDistance / (beforeDistance - afterDistance);
          scratch[clipped++].lerpVectors(before, after, t);
        }
        if (afterDistance >= 0) scratch[clipped++].copy(after);
        before = after;
        beforeDistance = afterDistance;
      }
      if (clipped === 0) return null;
      count = clipped;
      const swap = outline;
      outline = scratch;
      scratch = swap;
    }

    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    for (let i = 0; i < count; i++) {
      const clip = outline[i];
      // Reflection reverses the camera's handedness, flipping projected X.
      const u = (.5 - .5 * clip.x / clip.w) * width;
      const v = (.5 + .5 * clip.y / clip.w) * height;
      left = Math.min(left, u); right = Math.max(right, u);
      bottom = Math.min(bottom, v); top = Math.max(top, v);
    }

    // Keep texels for the ripple offset and linear filtering around the window.
    const padX = Math.ceil(width * .0026) + 2;
    left = Math.max(0, Math.floor(left) - padX);
    right = Math.min(width, Math.ceil(right) + padX);
    bottom = Math.max(0, Math.floor(bottom) - 2);
    top = Math.min(height, Math.ceil(top) + 2);
    const w = right - left, h = top - bottom;
    if (w <= 0 || h <= 0) return null;
    if (w === width && h === height) return camera;

    const scaleX = w / width, scaleY = h / height;
    const offsetX = left / width, offsetY = bottom / height;
    const cx = offsetX * 2 + scaleX - 1, cy = offsetY * 2 + scaleY - 1;
    this.captureWindow.set(1 / scaleX, 0, 0, -cx / scaleX, 0, 1 / scaleY, 0, -cy / scaleY, 0, 0, 1, 0, 0, 0, 0, 1);
    this.captureUV.set(scaleX, 0, 0, offsetX, 0, scaleY, 0, offsetY, 0, 0, 1, 0, 0, 0, 0, 1);
    const capture = this.captureCamera;
    capture.matrixWorld.copy(camera.matrixWorld);
    capture.far = camera.far;
    capture.projectionMatrix.multiplyMatrices(this.captureWindow, camera.projectionMatrix);
    target.viewport.set(left, bottom, w, h);
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
    return capture;
  }

  /**
   * @param wet       0..1 from the weather system.
   * @param camera    updated gameplay camera, used to pick the nearest visible site.
   * @param enabled   whether this preset draws planar puddles.
   * @param cameraCut refresh the cached image immediately after a camera snap.
   */
  update(wet: number, camera: THREE.PerspectiveCamera, enabled = true, cameraCut = false, now = performance.now()) {
    const strength = Math.min(1, Math.max(0, (wet - .18) / .82));
    if (!enabled || strength <= 0) {
      this.surface.visible = false;
      return false;
    }
    const position = camera.position, rangeSq = this.radius * this.radius;
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let best = -1, bestDistance = rangeSq, bestRank = Infinity;
    for (let i = 0; i < this.sites.length; i++) {
      const site = this.sites[i];
      const dx = site.x - position.x, dz = site.z - position.z, distance = dx * dx + dz * dz;
      const rank = distance * (i === this.current ? .8 : 1);
      if (rank < bestRank && distance < rangeSq && position.y > site.y && this.frustum.intersectsBox(site.bounds)) {
        bestDistance = distance;
        bestRank = rank;
        best = i;
      }
    }
    if (best < 0) {
      this.surface.visible = false;
      return false;
    }
    if (best !== this.current) {
      const site = this.sites[best];
      this.surface.position.set(site.x, site.y, site.z);
      this.surface.rotation.set(-Math.PI / 2, 0, site.yaw ?? 0);
      this.surface.scale.set(site.w, site.d, 1);
      this.nextCapture = -Infinity;
      this.current = best;
    }
    if (!this.surface.visible || cameraCut) this.nextCapture = -Infinity;
    this.now = now;
    this.surface.visible = true;
    const fade = 1 - THREE.MathUtils.smoothstep(Math.sqrt(bestDistance), this.radius * .72, this.radius);
    (this.surface.material as THREE.ShaderMaterial).uniforms.strength.value = strength * fade;
    return true;
  }

  dispose() {
    this.surface.removeFromParent();
    this.surface.geometry.dispose();
    (this.surface.material as THREE.Material).dispose();
    this.surface.getRenderTarget().dispose();
  }
}

export function disposeSurfaces() {
  for (const maps of cache.values()) {
    maps.albedo.dispose();
    maps.detail.dispose();
  }
  cache.clear();
}
