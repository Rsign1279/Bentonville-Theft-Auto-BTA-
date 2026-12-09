export type Quality='performance'|'balanced'|'cinematic';
export const presets={
  performance:{shadows:0,resolution:.70,distance:180},
  balanced:{shadows:1,resolution:1,distance:265},
  cinematic:{shadows:1,resolution:1,distance:385},
} satisfies Record<Quality,{shadows:number;resolution:number;distance:number}>;

export const graphicsLabels = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' } as const;
export type GraphicsPreset = keyof typeof graphicsLabels;

const aliases: Record<Quality, GraphicsPreset> = {
  performance: 'low', balanced: 'high', cinematic: 'ultra',
};
const profiles = {
  low: { quality: 'performance', shadows: 0, resolution: .7, distance: 180 },
  medium: { quality: 'balanced', shadows: 0, resolution: .8, distance: 250 },
  high: { quality: 'balanced', shadows: 1, resolution: 1, distance: 265 },
  ultra: { quality: 'cinematic', shadows: 1, resolution: 1, distance: 385 },
} satisfies Record<GraphicsPreset, { quality: Quality; shadows: number; resolution: number; distance: number }>;
const softwareProfiles = {
  low: { resolution: .4, distance: 180 },
  medium: { resolution: .4, distance: 180 },
  high: { resolution: .55, distance: 180 },
  ultra: { resolution: .7, distance: 180 },
} satisfies Record<GraphicsPreset, { resolution: number; distance: number }>;
const preferenceKey = 'bta6ix.graphics-preset';

export function isGraphicsPreset(value: unknown): value is GraphicsPreset {
  return typeof value === 'string' && Object.hasOwn(graphicsLabels, value);
}

export function getGraphicsProfile(preset: GraphicsPreset, software: boolean) {
  const profile = profiles[preset];
  return software ? { ...profile, ...softwareProfiles[preset], shadows: 0 } : { ...profile };
}

export function saveGraphicsPreset(preset: GraphicsPreset) {
  try { globalThis.localStorage.setItem(preferenceKey, preset); } catch { /* Settings still work this session. */ }
}

function selectedPreset() {
  try { return globalThis.localStorage.getItem(preferenceKey); } catch { return null; }
}

function hardwarePreset(gl: WebGLRenderingContext | WebGL2RenderingContext, adapter: string): GraphicsPreset {
  const memory = (globalThis.navigator as (Navigator & {deviceMemory?: number}) | undefined)?.deviceMemory;
  const textureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const legacy = /\bintel(?:\(r\))?\s+(?:gma\b|hd graphics\s+[2-5]\d{3}\b)|\bmali-[4-7]\d{2}\b|\badreno(?:\s*\(tm\))?\s*[2-4]\d{2}\b/i.test(adapter);
  const limitedMemory = typeof memory === 'number' && memory > 0 && memory <= 4;
  const limitedTextures = typeof textureSize === 'number' && textureSize > 0 && textureSize < 4096;
  return limitedMemory || limitedTextures || legacy ? 'medium' : 'high';
}

export function graphicsDefaults(gl:WebGLRenderingContext|WebGL2RenderingContext){
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const adapter=String(gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
  const software=/swiftshader|llvmpipe|softpipe|software|swrast|\bwarp\b|microsoft basic render|mesa offscreen/i.test(adapter);
  const request=new URLSearchParams(window.location.search).get('quality');
  if (request && Object.hasOwn(aliases, request)) {
    const quality = request as Quality;
    const profile = { quality, ...presets[quality], ...(software ? softwareProfiles.low : {}),
      shadows: software ? 0 : presets[quality].shadows };
    return { adapter, software, preset: aliases[quality], legacyQuery: true, profile, ...profile };
  }
  const saved = selectedPreset();
  const preset = isGraphicsPreset(request) ? request : isGraphicsPreset(saved) ? saved : software ? 'low' : hardwarePreset(gl, adapter);
  const profile = getGraphicsProfile(preset, software);
  return { adapter, software, preset, legacyQuery: false, profile, ...profile };
}

export class AdaptiveResolution {
  private seconds = 0;
  private frames = 0;
  private quickWindows = 0;

  constructor(private readonly minimum: number, private readonly maximum: number) {}

  reset(scale: number) {
    this.seconds = 0;
    this.frames = 0;
    this.quickWindows = 0;
    return Math.max(this.minimum, Math.min(this.maximum, scale));
  }

  update(elapsed: number, scale: number) {
    if (elapsed <= 0) return scale;
    this.seconds += elapsed;
    this.frames++;
    if (this.seconds < .6 || this.frames < 4) return scale;
    const average = this.seconds / this.frames;
    this.seconds = 0;
    this.frames = 0;
    this.quickWindows = average < .0175 ? this.quickWindows + 1 : 0;

    const slow = average > .021;
    if (!slow && this.quickWindows < 4) return scale;
    this.quickWindows = 0;
    const step = slow ? (average > .035 ? -.10 : -.05) : .05;
    const next = Math.round((scale + step) * 100) / 100;
    return Math.max(this.minimum, Math.min(this.maximum, next));
  }
}

/**
 * Realism additions over the base renderer for one preset. Low, the software
 * renderer and the legacy `?quality=` query get `noRealism`: no new module is
 * imported and no new asset is fetched. High and Ultra values are floors that
 * later passes may raise.
 */
export type RealismTier=0|1|2|3;
export type RealismBudget=Readonly<{
  /** 0 Low/software/legacy, 1 Medium, 2 High, 3 Ultra. */
  tier:RealismTier;
  characters:Readonly<{
    /** Skinned rigs on screen at once; 0 keeps every person on primitives. */
    slots:number;
    /** Rigs that may use the LOD0 mesh (<=7.5k tris), within lod0Range metres. */
    lod0:number;lod0Range:number;
    /** Beyond this range a person stays on the primitive path. */
    lod1Range:number;
    bones:number;
    /** Poses update at 60 Hz within this range (player always), else at 30 Hz. */
    fullRateRange:number;
    /** Simultaneous ragdolls; struck people beyond the cap get the scripted tumble. */
    ragdolls:number;
    /** Ultra only: the player and near characters may cast cascade shadows. */
    castShadows:boolean;
  }>;
  vehicles:Readonly<{
    /** Glb bodies at LOD0 (<=16k tris) within lod0Range, LOD1 (<=4.5k tris) within lod1Range. */
    lod0:number;lod0Range:number;
    lod1:number;lod1Range:number;
    castShadows:boolean;
  }>;
  /** Local reflection cube. size 0 disables it. facesPerFrame .5 renders one face every second frame. */
  probe:Readonly<{size:number;facesPerFrame:number;far:number}>;
  /** 0 current water, 1 waves/foam/depth/analytic sky, 2 + probe reflection, 3 + planar reflection. */
  water:RealismTier;
  /** Pooled dust quads for impacts; 0 on Low. */
  impactParticles:number;
  /** Ultra: GTAO ambient occlusion in the post chain when it fits. */
  ambientOcclusion:boolean;
  /** Lazy download ceiling for characters, vehicles and their textures, in bytes. */
  downloadBytes:number;
}>;

export const noRealism:RealismBudget=Object.freeze({
  tier:0,
  characters:Object.freeze({slots:0,lod0:0,lod0Range:0,lod1Range:0,bones:0,fullRateRange:0,ragdolls:0,castShadows:false}),
  vehicles:Object.freeze({lod0:0,lod0Range:0,lod1:0,lod1Range:0,castShadows:false}),
  probe:Object.freeze({size:0,facesPerFrame:0,far:0}),
  water:0,impactParticles:0,ambientOcclusion:false,downloadBytes:0,
});

const realismBudgets:Record<Exclude<GraphicsPreset,'low'>,RealismBudget>={
  medium:Object.freeze({
    tier:1,
    characters:Object.freeze({slots:6,lod0:0,lod0Range:0,lod1Range:20,bones:23,fullRateRange:0,ragdolls:1,castShadows:false}),
    vehicles:Object.freeze({lod0:0,lod0Range:0,lod1:8,lod1Range:45,castShadows:false}),
    probe:Object.freeze({size:0,facesPerFrame:0,far:0}),
    water:1,impactParticles:48,ambientOcclusion:false,downloadBytes:1.3e6,
  }),
  high:Object.freeze({
    tier:2,
    characters:Object.freeze({slots:12,lod0:3,lod0Range:9,lod1Range:32,bones:23,fullRateRange:10,ragdolls:2,castShadows:false}),
    vehicles:Object.freeze({lod0:3,lod0Range:18,lod1:14,lod1Range:70,castShadows:false}),
    probe:Object.freeze({size:96,facesPerFrame:.5,far:90}),
    water:2,impactParticles:48,ambientOcclusion:false,downloadBytes:4.5e6,
  }),
  ultra:Object.freeze({
    tier:3,
    characters:Object.freeze({slots:18,lod0:5,lod0Range:12,lod1Range:45,bones:23,fullRateRange:16,ragdolls:3,castShadows:true}),
    vehicles:Object.freeze({lod0:5,lod0Range:26,lod1:20,lod1Range:92,castShadows:true}),
    probe:Object.freeze({size:128,facesPerFrame:1,far:140}),
    water:3,impactParticles:48,ambientOcclusion:true,downloadBytes:4.5e6,
  }),
};

export function realismBudget(preset:GraphicsPreset,software:boolean,legacyQuery:boolean):RealismBudget{
  return software||legacyQuery||preset==='low'?noRealism:realismBudgets[preset];
}
