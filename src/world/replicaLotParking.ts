import {BufferGeometry,Color,Float32BufferAttribute} from 'three';
import type { Navigation, XZ } from './BentonvilleStream';
import type { ParkedAppearance } from './replicaParkedArtwork';
import { mappedParking } from './replicaMappedParkingData';
import { mappedParkingAisles } from './replicaParkingAislesData';

type Point={x:number;z:number};
type Span={a:XZ;b:XZ};
type Stall=Point&{yaw:number;id:number;appearanceSeed?:number};
export type ParkingPlan={key:number;slots:readonly Stall[];bounds:readonly [number,number,number,number]};
export const lotCarFootprint={x:2.04,y:1.49,z:4.60};
const limit=24;
const paints=[0xa8acae,0xc9c7bf,0x42494e,0x647588,0x603e3a,0x537269,0x33383e,0xb3a793];
const aisles=mappedParkingAisles.flatMap(([id,line])=>line.slice(1).map((b,i)=>({id,a:line[i],b})));

function distance({x,z}:Point,{a,b}:Span){
  const dx=b[0]-a[0],dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}

function inside({x,z}:Point,ring:readonly XZ[]){
  let contained=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [ax,az]=ring[i],[bx,bz]=ring[j];
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)contained=!contained;
  }
  return contained;
}

function axis({a,b}:Span){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  const ux=dx/length,uz=dz/length;
  return {length,ux,uz,at:(u:number,v:number)=>({x:a[0]+ux*u-uz*v,z:a[1]+uz*u+ux*v})};
}

function fittedPoints({x,z,yaw}:Stall){
  const s=Math.sin(yaw),c=Math.cos(yaw);
  return [0,-2.34,2.34].flatMap(u=>[0,-1.06,1.06].map(v=>({x:x+s*u+c*v,z:z+c*u-s*v})));
}

let plans:readonly ParkingPlan[]|undefined;
function parkingPlans(){
  if(plans)return plans;
  const assembled:ParkingPlan[]=[];
  const append=(slots:Stall[])=>{
    if(!slots.length)return;
    const key=assembled.length,x=slots.map(p=>p.x),z=slots.map(p=>p.z);
    // Some mapped lots exceed 512 planned stalls. Keep appearance keys from
    // the original artwork while giving each position its own claim/save id.
    assembled.push({key,slots:slots.map((p,i)=>({...p,id:1_000_000+key*2048+i,appearanceSeed:key*512+i+1_000_000})),
      bounds:[Math.min(...x),Math.min(...z),Math.max(...x),Math.max(...z)]});
  };
  for(const segment of aisles){
    const {id}=segment,{length,ux,uz,at}=axis(segment);
    if(length<11)continue;
    const slots:Stall[]=[];
    for(const side of [-1,1])for(let u=4.1,i=0;u<length-3.6;u+=2.76,i++){
      if((i*3+id+side)%7===0||(i+id+side*2)%8===0)continue;
      slots.push({...at(u,side*5.64),id:0,yaw:Math.atan2(uz*side,-ux*side)+(i%3?0:Math.PI)});
    }
    append(slots);
  }
  for(const [id,kind,ring] of mappedParking){
    if(kind!=='surface')continue;
    // Lots with a surveyed aisle use that aisle's layout. For the others use the
    // same long-edge orientation and spacing as the in-game painted stall rows.
    if(aisles.some(aisle=>inside({x:aisle.a[0],z:aisle.a[1]},ring)||inside({x:aisle.b[0],z:aisle.b[1]},ring)))continue;
    const edges=ring.map((a,i)=>({a,b:ring[(i+1)%ring.length]}));
    const longest=edges.reduce((a,b)=>axis(a).length<axis(b).length?b:a);
    const {ux,uz,at}=axis(longest),[x,z]=longest.a;
    const u=ring.map(([px,pz])=>(px-x)*ux+(pz-z)*uz);
    const v=ring.map(([px,pz])=>-(px-x)*uz+(pz-z)*ux);
    if(Math.max(...v)-Math.min(...v)<13)continue;
    const slots:Stall[]=[];
    for(let row=Math.min(...v)+4.32,j=0;row<Math.max(...v)-3.4;row+=14,j++){
      for(let along=Math.min(...u)+3.37,i=0;along<Math.max(...u)-2;along+=2.72,i++){
        if((id+i+j*3)%8>=5)continue;
        const slot={...at(along,row),id:0,yaw:Math.atan2(uz,-ux)+((i+j)%3===0?Math.PI:0)};
        if(fittedPoints(slot).every(p=>inside(p,ring)))slots.push(slot);
      }
    }
    append(slots);
  }
  plans=assembled;
  return assembled;
}

export function parkingPlanDistance({bounds:[x0,z0,x1,z1]}:ParkingPlan,{x,z}:Point){
  return Math.hypot(Math.max(x0-x,x-x1,0),Math.max(z0-z,z-z1,0));
}

export function nearbyParkingPlans(focus:Point,reach:number){
  return parkingPlans().filter(plan=>parkingPlanDistance(plan,focus)<reach)
    .sort((a,b)=>parkingPlanDistance(a,focus)-parkingPlanDistance(b,focus)||a.key-b.key);
}

function overlaps(a:Stall,b:Stall){
  const dx=a.x-b.x,dz=a.z-b.z;
  if(Math.hypot(dx,dz)>5.26)return false;
  for(const axis of [a.yaw,a.yaw+Math.PI*.5,b.yaw,b.yaw+Math.PI*.5]){
    const projected=(car:Stall)=>Math.abs(Math.cos(car.yaw-axis))*2.34+Math.abs(Math.sin(car.yaw-axis))*1.06;
    if(Math.abs(Math.sin(axis)*dx+Math.cos(axis)*dz)>projected(a)+projected(b)+.10)return false;
  }
  return true;
}

/** Use the same nav and solid support as gameplay before a decorative car can occupy a surveyed lot. */
export function placeLotVehicles(plan:ParkingPlan,focus:Point,nav:Navigation,occupied:readonly Point[],
  groundAt:(x:number,z:number)=>number,clearAt:(x:number,z:number)=>boolean):ParkedAppearance[]{
  const [x0,z0,x1,z1]=plan.bounds;
  const crosses=({a,b}:Span)=>Math.max(a[0],b[0])>x0-22&&Math.min(a[0],b[0])<x1+22&&
    Math.max(a[1],b[1])>z0-22&&Math.min(a[1],b[1])<z1+22;
  const roads=nav.roads.filter(crosses),walks=nav.sidewalks.filter(crosses),nearAisles=aisles.filter(crosses);
  const doors=nav.doors.filter(({point:[x,,z]})=>x>x0-10&&x<x1+10&&z>z0-10&&z<z1+10);
  const parked:ParkedAppearance[]=[];
  for(const slot of plan.slots){
    if(parked.length===limit)break;
    const {x,z}=slot,tooNear=({x:px,z:pz}:Point)=>Math.hypot(px-x,pz-z)<2.65;
    if(Math.hypot(x-focus.x,z-focus.z)<6||occupied.some(tooNear)||parked.some(other=>overlaps(slot,other)))continue;
    const y=groundAt(x,z);
    if(!Number.isFinite(y))continue;
    if(!fittedPoints(slot).every(p=>
      roads.every(road=>distance(p,road)>road.width*.5+.32)&&
      walks.every(walk=>distance(p,walk)>walk.width*.5+(walk.kind==='crossing'?2.1:.45))&&
      nearAisles.every(aisle=>distance(p,aisle)>2.95)&&
      doors.every(({point,width})=>Math.hypot(p.x-point[0],p.z-point[2])>width+2.0)&&
      Math.abs(groundAt(p.x,p.z)-y)<.18&&clearAt(p.x,p.z)))continue;
    parked.push({...slot,y,color:paints[((slot.appearanceSeed??slot.id)+2*plan.key)%paints.length]});
  }
  return parked;
}

/** Small tip markings stay inside the checked stall footprints on the original paved areas. */
export function pocketParkingMarkings(cars:readonly ParkedAppearance[],groundAt:(x:number,z:number)=>number){
  const positions:number[]=[],colors:number[]=[],index:number[]=[];
  const paint=new Color(0xc4baa6);
  for(const {x,z,yaw} of cars){
    const s=Math.sin(yaw),c=Math.cos(yaw);
    const point=(u:number,v:number)=>{
      const px=x+s*u+c*v,pz=z+c*u-s*v;
      return [px,groundAt(px,pz)+.045,pz];
    };
    for(const side of [-1,1])for(const end of [-1,1]){
      const u=end*2.27,v=side*1.055;
      const vertices=[point(u,v),point(u,-side*.092+v),point(u-end*.66,-side*.092+v),point(u-end*.66,v)];
      if(vertices.some(p=>!Number.isFinite(p[1])))continue;
      const first=positions.length/3;
      for(const corner of vertices){positions.push(...corner); colors.push(paint.r,paint.g,paint.b);}
      if(side*end>0)index.push(first,first+2,first+1,first,first+3,first+2);
      else index.push(first,first+1,first+2,first,first+2,first+3);
    }
  }
  if(!index.length)return;
  const geometry=new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
