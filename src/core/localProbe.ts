// Local reflection cube (package E). Loaded with import() only when the
// realism budget has a probe (High and Ultra).
import type * as T from 'three';
import type {LocalProbeContext,LocalProbeHook,LocalProbeStats,RealismBudget} from './realismHooks';

/** Placeholder until the probe lands: renders nothing and offers no texture, so materials keep the sky probe. */
export class LocalProbe implements LocalProbeHook {
  readonly texture:T.Texture|null=null;
  private budget:RealismBudget;
  constructor(context:LocalProbeContext){this.budget=context.budget}
  update(_renderer:T.WebGLRenderer,_scene:T.Scene,_focus:Readonly<{x:number;y:number;z:number}>){}
  setBudget(budget:RealismBudget){this.budget=budget}
  stats():LocalProbeStats{
    const {size,facesPerFrame,far}=this.budget.probe;
    return {size,facesPerFrame,far,facesRendered:0};
  }
  dispose(){}
}

export function createLocalProbe(context:LocalProbeContext):LocalProbeHook{
  return new LocalProbe(context);
}
