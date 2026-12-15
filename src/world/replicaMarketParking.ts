import {BufferGeometry,Color,Float32BufferAttribute,Mesh,MeshStandardMaterial} from 'three';
import type {Navigation, XZ} from './BentonvilleStream';
import type {ParkedAppearance} from './replicaParkedArtwork';
import {mappedParkingAisles} from './replicaParkingAislesData';

const marketAisles=new Set([896842911,896842912]);
const paint=[0xc7c9c4,0x506778,0x797c7e,0x694e40,0x385b5b,0xa3a18d,0x583937] as const;
const limit=11;
export const marketVehicleWidth=1.84;
export const marketVehicleLength=4.32;
// Short rows alongside the apron on the existing Market service drive.
// The three landscaped islands between them keep the surveyed trees and walks open.
const frontageRows=[{x:1373.65,z:-25.65,count:3}, {x:1389.15,z:-24.97,count:3},
  {x:1402.43,z:-24.40,count:4}] as const;
const bayWidth=2.75;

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

/** Original stall layout over the local archive's existing paved Market frontage. */
export function replicaMarketFrontage(nav:Navigation,focus:{x:number;z:number},
  groundAt:(x:number,z:number)=>number,canPlace:(x:number,z:number)=>boolean){
  if(nav.id!=='1_0'||!nav.sidewalks.some(path=>path.id===11157))return;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const cars:ParkedAppearance[]=[];
  const asphalt=new Color(0x555757),painted=new Color(0xd2cbaf);
  const roads=nav.roads.filter(road=>distanceToSegment(1393,-24,road)<39);
  const paths=nav.sidewalks.filter(path=>distanceToSegment(1393,-24,path)<39);
  const doors=nav.doors.filter(({point})=>Math.hypot(point[0]-1393,point[2]+24)<39);
  const clear=(x:number,z:number,y:number,margin:number)=>
    Number.isFinite(y)&&canPlace(x,z)&&
    roads.every(road=>distanceToSegment(x,z,road)>road.width*.5+margin)&&
    paths.every(path=>distanceToSegment(x,z,path)>path.width*.5+margin)&&
    doors.every(({point,width})=>Math.hypot(x-point[0],z-point[2])>width+2.2);
  const patch=(left:number,right:number,near:number,far:number,offset:number,color:Color)=>{
    const first=positions.length/3;
    for(const [x,z] of [[left,near],[left,far],[right,far],[right,near]]){
      positions.push(x,groundAt(x,z)+offset,z);
      colors.push(color.r,color.g,color.b);
    }
    indices.push(first,first+1,first+2,first,first+2,first+3);
  };
  for(const [row,{x,z,count}] of frontageRows.entries())for(let index=0;index<count;index++){
    const cx=x+index*bayWidth,cz=z+index*.12,y=groundAt(cx,cz);
    const left=cx-bayWidth/2,right=cx+bayWidth/2,near=cz-2.47,far=cz+2.47;
    const safe=[[cx,cz],[left,near],[right,near],[left,far],[right,far]]
      .every(([a,b])=>{const height=groundAt(a,b);return Math.abs(height-y)<.18&&clear(a,b,height,.55);});
    if(!safe)continue;
    for(let section=0;section<3;section++){
      patch(left,right,near+section*(far-near)/3,near+(section+1)*(far-near)/3,.027,asphalt);
    }
    patch(left+.025,left+.143,near+.14,far-.16,.044,painted);
    patch(left+.025,right-.073,far-.275,far-.157,.044,painted);
    if(index===count-1)patch(right-.143,right-.025,near+.14,far-.16,.044,painted);
    // Leave one space per landscaped row open while keeping the visible frontage active.
    if(index===(row+2)%count||Math.hypot(cx-focus.x,cz-focus.z)<6)continue;
    cars.push({id:19600+row*10+index,x:cx,y:y+.027,z:cz,yaw:row===1?Math.PI:0,
      color:paint[(row*2+index+1)%paint.length]});
  }
  if(!indices.length)return;
  const geometry=new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return {cars,geometry};
}

export function replicaMarketFrontageMesh(geometry:BufferGeometry){
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.94,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.customProgramCacheKey=()=> 'replica-market-frontage-v1';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vMarketAsphalt;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvMarketAsphalt = position.xz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vMarketAsphalt;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 grain = floor(vMarketAsphalt*39.0);
        float aggregate=fract(52.9829189*fract(dot(grain,vec2(.06711056,.00583715))));
        float wear=sin(vMarketAsphalt.x*.81+sin(vMarketAsphalt.y*3.76)*.75)*.5;
        float textureFade=1.0-smoothstep(.037,.12,max(length(dFdx(vMarketAsphalt)),length(dFdy(vMarketAsphalt))));
        diffuseColor.rgb*=1.0+.24*(aggregate-.5)*textureFade+.12*wear;`);
  };
  const mesh=new Mesh(geometry,material);
  mesh.name='8th Street Market frontage stalls';
  mesh.receiveShadow=true;
  return mesh;
}
