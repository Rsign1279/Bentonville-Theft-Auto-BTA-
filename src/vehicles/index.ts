// Glb vehicle bodies (package D). Loaded with import() only when the realism
// budget has vehicle bodies, so Low never fetches this chunk.
import type * as T from 'three';
import type {RealismBudget,VehicleBodiesContext,VehicleBodiesHook,VehicleBodiesStats} from '../core/realismHooks';
import type {Vehicle,VehiclePose} from '../entities/vehicle';

/** Placeholder until the vehicle bodies land: draws nothing, so every vehicle stays on primitives. */
export class VehicleBodies implements VehicleBodiesHook {
  private budget:RealismBudget;
  constructor(context:VehicleBodiesContext){this.budget=context.budget}
  begin(_camera:T.Camera){}
  draw(_vehicle:Vehicle,_pose:VehiclePose,_paint:number,_t:number){return false}
  finish(){}
  setBudget(budget:RealismBudget){this.budget=budget}
  setVisible(_visible:boolean){}
  stats():VehicleBodiesStats{return {ready:false,lod0:0,lod1:0,bytesLoaded:0}}
  dispose(){}
}

export function createVehicleBodies(context:VehicleBodiesContext):VehicleBodiesHook{
  return new VehicleBodies(context);
}
