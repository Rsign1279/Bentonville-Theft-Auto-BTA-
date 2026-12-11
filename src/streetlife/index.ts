// Round three, Package D. Street life: parked cars, riders, joggers and the
// extra crowd visitors. Lazy chunk: game.ts imports it only when the realism
// tier is 1 or more (Medium, High, Ultra on hardware).
import * as T from 'three';
import type {RealismBudget,WorldContext,WorldFrame,WorldModule} from '../core/realismHooks';
import {crowdExtraCount,setCrowdBudget} from '../world/regionalCrowds';
import {ParkedCars} from './parkedCars';
import {Riders} from './riders';

export type StreetLifeModule=WorldModule&{
  /** Puts riders and joggers in front of the camera on the nearest trail (captures). */
  stageRiders():void;
};

export function createStreetLife(context:WorldContext):WorldModule{
  return makeStreetLife(context);
}

function makeStreetLife(context:WorldContext):StreetLifeModule{
  let budget:RealismBudget=context.budget;
  let parked:ParkedCars|undefined;
  let riders:Riders|undefined;
  const view={x:0,z:1},eye=new T.Vector3(),forward=new T.Vector3();
  let shown=false;

  const apply=(next:RealismBudget)=>{
    budget=next;
    const w=next.world,on=next.tier>0;
    if(on&&w.parkedCars>0&&!parked)parked=new ParkedCars(context);
    if(on&&w.riders>0&&!riders)riders=new Riders(context);
    parked?.setBudget(on?w.parkedCars:0,w.parkedRange,on&&next.vehicles.castShadows);
    riders?.setBudget(on?w.riders:0,on&&next.characters.castShadows);
    setCrowdBudget(on?w.crowd:0);
  };
  apply(budget);

  return {
    update(frame:WorldFrame){
      if(budget.tier===0)return;
      const camera=frame.camera;
      camera.getWorldPosition(eye);
      camera.getWorldDirection(forward);
      const flat=Math.hypot(forward.x,forward.z);
      const outdoor=frame.outdoor&&!frame.interior;
      if(!outdoor){
        if(shown){parked?.hide();riders?.hide();shown=false}
        return;
      }
      shown=true;
      if(flat>.05){view.x=forward.x/flat;view.z=forward.z/flat}
      parked?.update(eye,flat>.05?view:null,frame.player,true,camera);
      riders?.update(frame,frame.player,eye);
      if(parked&&riders)riders.rackBikes(parked.bikes,camera);
    },
    stats(){
      return {
        loading:!!parked?.loading,
        parked:parked?.count??0,
        parkedKept:parked?.kept??0,
        parkedSolids:parked?.solidCount??0,
        parkedTriangles:Math.round(parked?.triangles??0),
        parkedBytes:parked?.bytes??0,
        parkedFailed:!!parked?.failed,
        riders:riders?.counts.riders??0,
        joggers:riders?.counts.joggers??0,
        travellersDrawn:riders?.counts.drawn??0,
        ridersDown:riders?.counts.down??0,
        riderTriangles:Math.round(riders?.triangles??0),
        crowdExtra:crowdExtraCount(),
      };
    },
    setBudget(next:RealismBudget){apply(next)},
    stageRiders(){riders?.stage()},
    dispose(){
      parked?.dispose();riders?.dispose();
      parked=riders=undefined;
      setCrowdBudget(0);
    },
  };
}
