import {pedestrianCycle} from '../entities/pedestrianMotion';
import type {PedestrianPavement} from '../core/realismHooks';
import type {Navigation,Resident} from './BentonvilleStream';

type Point={x:number;z:number};
type Route={key:string;x:number;z:number;dx:number;dz:number;length:number;angle:number;speed:number;offset:number;variant:number;preferred:boolean};
export type SidewalkWalkerPose=Point&{key:string;yaw:number;stride:number;pace:number;speed:number;authoredWalkSpeed:number};
export type ReplicaWalkerSource={
  tiles():Iterable<Pick<Resident,'data'|'lod'>>|undefined;
  dryGround(x:number,z:number):number|undefined;
  pavement?:PedestrianPavement;
};

function hash(id:number){
  let value=Math.imul(id^0x27d4eb2d,0x85ebca6b);
  value=Math.imul(value^(value>>>13),0xc2b2ae35);
  return (value^(value>>>16))>>>0;
}

const cellWidth=32;
const index=(x:number,z:number)=>`${x}:${z}`;
// Interior portions of exported public links. Market spans leave room around
// the existing market visitors, and the Museum spans stay off the pond edge.
const visitSpans:Readonly<Record<string,Readonly<Record<number,readonly [number,number]>>>>={
  '0_-1': {12354:[.20,.79],12355:[.22,.78],12261:[.36,.80]},
  '1_0': {11156:[.19,.77],11157:[.10,.36],11555:[.14,.46],11153:[.17,.62]},
  '0_-2': {15479:[.18,.82],15475:[.21,.81],15476:[.28,.70]},
};

/** Choose interior runs of surveyed sidewalks. Crossings and vehicle aisles are never candidates. */
export function replicaWalkerRoutes(nav:Navigation){
  const cells=new Map<string,Route[]>();
  const visits=visitSpans[nav.id];
  const order=nav.sidewalks.filter(path=>path.kind==='sidewalk'||path.kind==='walk'||path.kind==='trail')
    .sort((a,b)=>Number(!!visits?.[b.id])-Number(!!visits?.[a.id])||hash(a.id)-hash(b.id)||a.id-b.id);
  for(const {id,a,b,width,kind} of order){
    if(width<.8)continue;
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    const visit=visits?.[id];
    if(length<(visit?7.5:13))continue;
    const seed=hash(id);
    if(kind==='trail'&&!visit&&seed%5!==0)continue;
    // Leave junctions clear and keep long paths locally bounded so a walker
    // cannot disappear while the camera is still on their block.
    const inset=visit?1.7:3.2;
    const span=visit?Math.min(length*(visit[1]-visit[0]),length-inset*2):Math.min(length-inset*2,32);
    const center=visit?(visit[0]+visit[1])*.5:kind==='sidewalk'?(.43+((seed>>>7)%15)*.01):.5;
    const start=Math.max(inset,Math.min(length-inset-span,length*center-span*.5))/length;
    const x=a[0]+dx*start,z=a[1]+dz*start,ratio=span/length;
    const key=index(Math.floor((x+dx*ratio*.5)/cellWidth),Math.floor((z+dz*ratio*.5)/cellWidth));
    const routes=cells.get(key)??[];
    if(routes.length>=2||routes.some(p=>Math.hypot(p.x+p.dx*.5-x-dx*ratio*.5,p.z+p.dz*.5-z-dz*ratio*.5)<12))continue;
    routes.push({key:`survey-walk:${nav.id}:${id}`,x,z,dx:dx*ratio,dz:dz*ratio,length:span,angle:Math.atan2(dx,dz),
      speed:1.18+((seed>>>12)%13)*.037,offset:((seed>>>18)%191)/191,variant:seed%7,preferred:!!visit});
    cells.set(key,routes);
  }
  return cells;
}

export function sidewalkWalkerPose(route:Route,time:number):SidewalkWalkerPose{
  const turns=time*route.speed/(Math.PI*route.length)+route.offset;
  const angle=2*Math.PI*turns,sin=Math.sin(angle),along=.5-.5*Math.cos(angle);
  const turn=Math.max(0,Math.min(1,(.15-sin)/.30));
  const gait=route.speed*Math.abs(sin);
  const distance=route.length*(2*Math.floor(turns)+(sin>=0?along:2-along));
  return {key:route.key,x:route.x+along*route.dx,z:route.z+along*route.dz,
    yaw:route.angle+Math.PI*turn*turn*(3-2*turn),stride:distance*2*Math.PI/pedestrianCycle(route.speed),pace:gait/2.4,speed:gait,
    authoredWalkSpeed:route.speed};
}

const indexes=new WeakMap<Navigation,Map<string,Route[]>>();

/** Enumerate only the parts of resident walking data around the eye. */
export function* nearbySidewalkRoutes(tiles:Iterable<Pick<Resident,'data'|'lod'>>|undefined,eye:Point,reach:number){
  if(!tiles)return;
  const area=reach+16;
  const x0=Math.floor((eye.x-area)/cellWidth),x1=Math.floor((eye.x+area)/cellWidth);
  const z0=Math.floor((eye.z-area)/cellWidth),z1=Math.floor((eye.z+area)/cellWidth);
  for(const {data,lod} of tiles){
    if(!data||lod!=='near')continue;
    let cells=indexes.get(data);
    if(!cells){cells=replicaWalkerRoutes(data);indexes.set(data,cells);}
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
      const routes=cells.get(index(x,z));
      if(routes)yield* routes;
    }
  }
}
