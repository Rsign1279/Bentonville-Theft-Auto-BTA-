// Skinned characters (package B). Loaded with import() only when the realism
// budget has character slots, so Low never fetches this chunk.
import type * as T from 'three';
import type {ActorKey,AnchorPose,CharacterBone,ImpactEvent,PlayerRig,RealismBudget,SkinnedActorsContext,SkinnedActorsHook,SkinnedActorsStats} from '../core/realismHooks';
import type {Ped,PedPose} from '../entities/ped';
import type {Player} from '../entities/player';

/** Placeholder until the character runtime lands: draws nothing, so every person stays on primitives. */
export class SkinnedActors implements SkinnedActorsHook {
  private budget:RealismBudget;
  constructor(context:SkinnedActorsContext){this.budget=context.budget}
  begin(_camera:T.Camera,_dt:number,_frame:number){}
  drawPed(_ped:Ped,_pose:PedPose){return false}
  drawPlayer(_player:Player,_rig:PlayerRig){return false}
  anchor(_key:ActorKey,_bone:CharacterBone,_out:AnchorPose){return false}
  impact(_key:ActorKey,_hit:ImpactEvent){return false}
  finish(){}
  setBudget(budget:RealismBudget){this.budget=budget}
  setVisible(_visible:boolean){}
  stats():SkinnedActorsStats{
    return {ready:false,slots:this.budget.characters.slots,claimed:0,lod0:0,lod1:0,ragdolls:0,bytesLoaded:0};
  }
  dispose(){}
}

export function createSkinnedActors(context:SkinnedActorsContext):SkinnedActorsHook{
  return new SkinnedActors(context);
}
