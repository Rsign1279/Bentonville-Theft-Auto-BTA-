export type Quality='performance'|'balanced'|'cinematic';
export const presets={
  performance:{shadows:0,resolution:.70,distance:180},
  balanced:{shadows:1,resolution:1,distance:265},
  cinematic:{shadows:1,resolution:1,distance:385},
} satisfies Record<Quality,{shadows:number;resolution:number;distance:number}>;

export function graphicsDefaults(gl:WebGLRenderingContext|WebGL2RenderingContext){
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const adapter=String(gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
  const software=/swiftshader|llvmpipe|softpipe|software|swrast|\bwarp\b|microsoft basic render/i.test(adapter);
  const request=new URLSearchParams(window.location.search).get('quality');
  const quality:Quality=request&&Object.hasOwn(presets,request)?request as Quality:software?'performance':'balanced';
  return {adapter,software,quality,...presets[quality],...(software?{shadows:0,resolution:.4,distance:180}:{})};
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
