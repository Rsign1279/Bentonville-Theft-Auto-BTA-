// Car-hit and crash feedback (package C): camera impulse, hit-stop, rumble,
// sound and, on Medium and above, dust. Constructed on every preset.
import type * as T from 'three';
import type {ImpactCuesContext,ImpactCuesHook,ImpactCuesStats,RealismBudget} from '../core/realismHooks';
import type {Ped} from '../entities/ped';
import type {Vehicle} from '../entities/vehicle';

/** Placeholder until impact cues land: no hit-stop and no effects. */
export class ImpactCues implements ImpactCuesHook {
  private budget:RealismBudget;
  constructor(context:ImpactCuesContext){this.budget=context.budget}
  get timeScale(){return 1}
  update(_dt:number){}
  frame(_dt:number,_camera:T.Camera){}
  pedHit(_ped:Ped,_vehicle:Vehicle){}
  playerHit(_vehicle:Vehicle){}
  crash(_strength:number,_reason:'wall'|'traffic'){}
  setBudget(budget:RealismBudget){this.budget=budget}
  setVisible(_visible:boolean){}
  stats():ImpactCuesStats{return {timeScale:1,hitStops:0,cameraImpulses:0,particles:0,ragdolls:0}}
  dispose(){}
}
