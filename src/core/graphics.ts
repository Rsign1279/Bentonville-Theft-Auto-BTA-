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

/** Spend extra HiDPI pixels only on small enough hardware viewports.
 * Keep the old density as a floor on larger screens and apply the user's
 * fixed or adaptive scale separately. */
export function displayDensity(dpr:number,width:number,height:number,preset:GraphicsPreset,conservative:boolean){
  const base=Math.min(dpr,1.5);
  if(conservative||base===dpr||(preset!=='high'&&preset!=='ultra'))return base;
  const pixels=preset==='ultra'?3840*2160:2560*1440;
  return Math.max(base,Math.min(dpr,2,Math.sqrt(pixels/Math.max(1,width*height))));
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
 * renderer and the legacy `?quality=` query get `noRealism`. The replica can
 * opt into a separate, bounded crowd budget on software Ultra.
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
    /** Allows the player to share the replica's software crowd pool. */
    playerRig?:boolean;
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
  /** Round-three world additions (canopy, night lights, places, street life, ambience). All zero on Low. */
  world:WorldBudget;
}>;

/**
 * Round-three world detail for one preset (plan section 5). Every count is a
 * ceiling for what is drawn at once; ranges are metres from the camera.
 */
export type WorldBudget=Readonly<{
  /** Card trees with branches near the camera (count / range). */
  cardTrees:number;cardRange:number;
  /** Crossed-quad impostor trees from cardRange out to this range. */
  impostorRange:number;
  /** New forest-stand tree instances. */
  standTrees:number;
  /** Arterial light poles drawn, and how many of them throw a ground pool. */
  lightPoles:number;lightPools:number;
  /** Traffic cars that get a headlight spill (the player's car always has one). */
  headlightSpills:number;
  /** 0 none, 1 shells, signs and big props, 2 full, 3 full plus every bulb and small prop. */
  places:RealismTier;
  /** Side of the run-time canvas atlas for place text and murals, in pixels; 0 none. */
  placesAtlas:number;
  /** Parked cars drawn and their draw range. */
  parkedCars:number;parkedRange:number;
  /** Cyclists, mountain bikers and joggers together. */
  riders:number;
  /** Crowd visitors across the regional crowd spots; 0 leaves the existing crowd as it is. */
  crowd:number;
  /** Road decals out to this range; 0 none. */
  roadDecalRange:number;
  /** Synthesised ambient sound bed. */
  ambience:boolean;
}>;

export const noWorld:WorldBudget=Object.freeze({
  cardTrees:0,cardRange:0,impostorRange:0,standTrees:0,lightPoles:0,lightPools:0,headlightSpills:0,
  places:0,placesAtlas:0,parkedCars:0,parkedRange:0,riders:0,crowd:0,roadDecalRange:0,ambience:false,
});
const worldBudgets={
  medium:Object.freeze({
    cardTrees:24,cardRange:60,impostorRange:250,standTrees:600,lightPoles:24,lightPools:12,headlightSpills:0,
    places:1,placesAtlas:1024,parkedCars:6,parkedRange:60,riders:3,crowd:7,roadDecalRange:45,ambience:true,
  }),
  high:Object.freeze({
    cardTrees:90,cardRange:110,impostorRange:265,standTrees:1500,lightPoles:48,lightPools:24,headlightSpills:4,
    places:2,placesAtlas:2048,parkedCars:12,parkedRange:90,riders:6,crowd:10,roadDecalRange:90,ambience:true,
  }),
  ultra:Object.freeze({
    cardTrees:160,cardRange:150,impostorRange:385,standTrees:2500,lightPoles:80,lightPools:40,headlightSpills:8,
    places:3,placesAtlas:2048,parkedCars:20,parkedRange:120,riders:9,crowd:14,roadDecalRange:120,ambience:true,
  }),
} satisfies Record<Exclude<GraphicsPreset,'low'>,WorldBudget>;

export const noRealism:RealismBudget=Object.freeze({
  tier:0,
  characters:Object.freeze({slots:0,lod0:0,lod0Range:0,lod1Range:0,bones:0,fullRateRange:0,ragdolls:0,castShadows:false}),
  vehicles:Object.freeze({lod0:0,lod0Range:0,lod1:0,lod1Range:0,castShadows:false}),
  probe:Object.freeze({size:0,facesPerFrame:0,far:0}),
  water:0,impactParticles:0,ambientOcclusion:false,downloadBytes:0,world:noWorld,
});

const replicaSoftwareCrowdHigh:RealismBudget=Object.freeze({
  ...noRealism,
  characters:Object.freeze({slots:5,lod0:2,lod0Range:22,lod1Range:46,bones:23,fullRateRange:12,
    ragdolls:0,castShadows:false}),
  downloadBytes:2.8e6,
});
const replicaSoftwareCrowdUltra:RealismBudget=Object.freeze({
  ...replicaSoftwareCrowdHigh,
  characters:Object.freeze({...replicaSoftwareCrowdHigh.characters,slots:8,lod0:4,lod0Range:32,lod1Range:62,playerRig:true}),
});

export function characterBudget(base:RealismBudget,preset:GraphicsPreset,software:boolean,legacy:boolean,replica:boolean){
  if(!replica||!software||legacy)return base;
  if(preset==='ultra')return replicaSoftwareCrowdUltra;
  return preset==='high'?replicaSoftwareCrowdHigh:base;
}

const replicaSoftwareVehiclesHigh:RealismBudget=Object.freeze({
  ...noRealism,
  vehicles:Object.freeze({lod0:2,lod0Range:24,lod1:8,lod1Range:64,castShadows:false}),
  downloadBytes:1.2e6,
});
const replicaSoftwareVehiclesUltra:RealismBudget=Object.freeze({
  ...replicaSoftwareVehiclesHigh,
  vehicles:Object.freeze({...replicaSoftwareVehiclesHigh.vehicles,lod0:4,lod0Range:37,lod1:10,lod1Range:93}),
});

export function vehicleBudget(base:RealismBudget,preset:GraphicsPreset,software:boolean,legacy:boolean,replica:boolean){
  if(!replica||!software||legacy)return base;
  if(preset==='ultra')return replicaSoftwareVehiclesUltra;
  return preset==='high'?replicaSoftwareVehiclesHigh:base;
}

const realismBudgets:Record<Exclude<GraphicsPreset,'low'>,RealismBudget>={
  medium:Object.freeze({
    tier:1,
    characters:Object.freeze({slots:6,lod0:0,lod0Range:0,lod1Range:20,bones:23,fullRateRange:0,ragdolls:1,castShadows:false}),
    vehicles:Object.freeze({lod0:0,lod0Range:0,lod1:8,lod1Range:45,castShadows:false}),
    probe:Object.freeze({size:0,facesPerFrame:0,far:0}),
    water:1,impactParticles:48,ambientOcclusion:false,downloadBytes:1.3e6,world:worldBudgets.medium,
  }),
  high:Object.freeze({
    tier:2,
    characters:Object.freeze({slots:12,lod0:3,lod0Range:9,lod1Range:32,bones:23,fullRateRange:10,ragdolls:2,castShadows:false}),
    vehicles:Object.freeze({lod0:3,lod0Range:18,lod1:14,lod1Range:70,castShadows:false}),
    probe:Object.freeze({size:96,facesPerFrame:.5,far:90}),
    water:2,impactParticles:48,ambientOcclusion:false,downloadBytes:4.5e6,world:worldBudgets.high,
  }),
  ultra:Object.freeze({
    tier:3,
    characters:Object.freeze({slots:18,lod0:5,lod0Range:12,lod1Range:45,bones:23,fullRateRange:16,ragdolls:3,castShadows:true}),
    vehicles:Object.freeze({lod0:5,lod0Range:26,lod1:20,lod1Range:92,castShadows:true}),
    probe:Object.freeze({size:128,facesPerFrame:1,far:140}),
    water:3,impactParticles:48,ambientOcclusion:true,downloadBytes:4.5e6,world:worldBudgets.ultra,
  }),
};

export function realismBudget(preset:GraphicsPreset,software:boolean,legacyQuery:boolean):RealismBudget{
  return software||legacyQuery||preset==='low'?noRealism:realismBudgets[preset];
}
