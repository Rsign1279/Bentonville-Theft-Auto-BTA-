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
