// Round three, Package D. Ambience: the synthesised ambient sound bed (see bed.ts).
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Nothing is created until the player's
// first input unlocks the game's AudioContext, and nothing at all on Low.
import * as T from 'three';
import type {RealismBudget,WorldContext,WorldFrame,WorldModule} from '../core/realismHooks';
import {streetBeacon} from '../streetlife/beacon';
import {PointGrid} from '../streetlife/pick';
import {AmbientBed,type BedInputs} from './bed';

export function createAmbience(context:WorldContext):WorldModule{
  let enabled=false;
  let bed:AmbientBed|undefined;
  let trees:PointGrid<{x:number;z:number}>|undefined;
  const eye=new T.Vector3();
  const inputs:BedInputs={hour:12,x:0,z:0,inCar:false,outdoor:true,muted:false,wet:0,trees:0,freewheel:Infinity};
  let treeCount=0,treeAt={x:Infinity,z:Infinity};

  const stop=()=>{bed?.dispose();bed=undefined};
  const apply=(budget:RealismBudget)=>{
    enabled=budget.tier>0&&budget.world.ambience;
    if(!enabled)stop();
  };
  apply(context.budget);

  return {
    update(frame:WorldFrame){
      if(!enabled)return;
      if(!bed){
        const out=context.audio.output();
        if(!out)return;
        bed=new AmbientBed(out.context,out.master,0x5eed);
      }
      frame.camera.getWorldPosition(eye);
      // Trees within 40 m, re-counted after the listener moves 6 m.
      if(Math.hypot(eye.x-treeAt.x,eye.z-treeAt.z)>6){
        trees??=new PointGrid(context.treeSites(),64);
        let n=0;trees.near(eye.x,eye.z,40,()=>{n++});
        treeCount=n;treeAt={x:eye.x,z:eye.z};
      }
      inputs.hour=frame.hour;inputs.x=eye.x;inputs.z=eye.z;
      inputs.inCar=!!frame.player.vehicle;inputs.outdoor=frame.outdoor&&!frame.interior;
      inputs.muted=context.audio.muted;inputs.wet=frame.wet;inputs.trees=treeCount;
      inputs.freewheel=streetBeacon.freewheel;
      bed.update(inputs,frame.dt);
    },
    stats(){
      return {on:!!bed,nodes:bed?.alive??0,trees:treeCount,
        ...(bed?Object.fromEntries(Object.entries(bed.levels).map(([k,v])=>[k,Math.round(v*100)/100])):{})};
    },
    setBudget:apply,
    dispose:stop,
  };
}
