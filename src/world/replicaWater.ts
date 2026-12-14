import type { WaterAccess, WaterBody } from '../systems/waterBodies';
import type { BentonvilleStream } from './BentonvilleStream';
import type { ReplicaInteriors } from './replicaInteriors';

const directions=Array.from({length:12},(_,index)=>{
  const yaw=index*Math.PI/6;
  return {x:Math.sin(yaw),z:Math.cos(yaw),yaw};
});

/** Join the exported water triangles at their shared edges, including across tile boundaries. */
export function replicaWaterBody(stream:BentonvilleStream,rooms:ReplicaInteriors|null,x:number,z:number,
  safe:(x:number,z:number)=>boolean):WaterBody|undefined {
  if(rooms?.active){
    const point=rooms.poolAt(x,z),body=rooms.poolBody;
    if(!point||!body)return;
    const hit=stream.waterAt(point.x,point.z,point.buildingId);
    if(!hit)return;
    return {...body,surface:hit.surface+point.offsetY,minDepth:hit.volume.depth,maxDepth:hit.volume.depth};
  }
  const hit=stream.waterAt(x,z);
  if(!hit)return;
  const surface=hit.surface;
  const connected=(cx:number,cz:number)=>{
    const next=stream.waterAt(cx,cz);
    return next&&Math.abs(next.surface-hit.surface)<.85?next:undefined;
  };
  let exit:WaterAccess|undefined;
  for(const radius of [.6,1.25,2.4,4,7,12,20,32]){
    for(const direction of directions){
      const ex=x+direction.x*radius,ez=z+direction.z*radius;
      if(!connected(ex,ez)&&safe(ex,ez)){
        exit={x:ex,z:ez,yaw:direction.yaw};
        break;
      }
    }
    if(exit)break;
  }
  const bed=hit.bed;
  return {
    id:'replicaWater',name:hit.volume.kind==='lake'?'Lake':hit.volume.kind==='creek'?'Creek':'Water',
    surface,minDepth:hit.volume.depth,maxDepth:hit.volume.depth,
    exits:exit?[exit]:undefined,
    shape:{
      kind:'sampled',
      margin(cx,cz){
        if(!connected(cx,cz))return -.05;
        for(const radius of [.2,.55,1.05,1.75]){
          if(directions.some(direction=>!connected(cx+direction.x*radius,cz+direction.z*radius)))return radius*.5;
        }
        return 2;
      },
      bottom(cx,cz){return connected(cx,cz)?.bed??bed;},
    },
  };
}
