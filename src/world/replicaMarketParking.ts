import type {Navigation, XZ} from './BentonvilleStream';
import type {ParkedAppearance} from './replicaParkedArtwork';
import {mappedParkingAisles} from './replicaParkingAislesData';

const marketAisles=new Set([896842911,896842912]);
const paint=[0xc7c9c4,0x506778,0x797c7e,0x694e40,0x385b5b,0xa3a18d,0x583937] as const;
const limit=11;
export const marketVehicleWidth=1.84;
export const marketVehicleLength=4.32;

function distanceToSegment(x:number,z:number,{a,b}:{a:XZ;b:XZ}){
  const dx=b[0]-a[0],dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}

/** Simulated occupancy beside the documented Market aisles. The roads, source cars and save data remain independent. */
export function replicaMarketParking(nav:Navigation,focus:{x:number;z:number},
  groundAt:(x:number,z:number)=>number,canPlace:(x:number,z:number)=>boolean):ParkedAppearance[]{
  if(nav.id!=='1_0')return [];
  const aisles=mappedParkingAisles.filter(([id])=>marketAisles.has(id));
  const segments=aisles.flatMap(([,line])=>line.slice(1).map((b,i)=>({a:line[i],b})))
    .sort((a,b)=>(b.a[1]+b.b[1])-(a.a[1]+a.b[1]));
  const streets=nav.roads.filter(road=>distanceToSegment(1418,-99,road)<105);
  const walks=nav.sidewalks.filter(path=>distanceToSegment(1418,-99,path)<105);
  const doors=nav.doors.filter(({point})=>Math.hypot(point[0]-1418,point[2]+99)<105);
  const accepted:ParkedAppearance[]=[];
  for(const [i,{a,b}] of segments.entries()){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<8.6)continue;
    const tangentX=dx/length,tangentZ=dz/length;
    for(const side of [-1,1])for(let stall=0,along=3.275;along+2.75<length-1.3;stall++,along+=2.75){
      if(accepted.length>=limit)return accepted;
      // Leave regular gaps within a row, with denser occupancy near the southern lot entrance.
      if((i*3+stall*7+side)%5===0)continue;
      const x=a[0]+tangentX*along-tangentZ*5.48*side,z=a[1]+tangentZ*along+tangentX*5.48*side;
      const position={x,z};
      if(Math.hypot(x-focus.x,z-focus.z)<6||accepted.some(other=>Math.hypot(x-other.x,z-other.z)<2.6))continue;
      const y=groundAt(x,z);
      if(!Number.isFinite(y))continue;
      const probes=[position];
      for(const wide of [-.98,0,.98])for(const long of [-2.24,2.24]){
        probes.push({x:x+tangentX*wide-tangentZ*long,z:z+tangentZ*wide+tangentX*long});
      }
      if(!probes.every(p=>
        segments.every(line=>distanceToSegment(p.x,p.z,line)>3.02)&&
        streets.every(road=>distanceToSegment(p.x,p.z,road)>road.width*.5+.34)&&
        walks.every(path=>distanceToSegment(p.x,p.z,path)>path.width*.5+(path.kind==='crossing'?1.6:.33))&&
        doors.every(({point,width})=>Math.hypot(p.x-point[0],p.z-point[2])>Math.max(3.4,width+2.2))&&
        Math.abs(groundAt(p.x,p.z)-y)<.14&&canPlace(p.x,p.z)))continue;
      const yaw=Math.atan2(tangentZ*side,-tangentX*side)+((stall+i)%3===0?Math.PI:0);
      accepted.push({id:18000+i*100+stall*2+(side>0?1:0),x,y,z,yaw,color:paint[(i*3+stall*2+(side>0?1:0))%paint.length]});
    }
  }
  return accepted;
}
