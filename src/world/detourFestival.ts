import {Frustum,Matrix4,Sphere,type Camera} from 'three';
import {localActorFallbackRoundReserve,localActorRoundReserve,refinedPedestrianRoundParts,type Models} from '../entities/models';
import {fallbackHeroRoundParts,Ped} from '../entities/ped';
import {detourCastLook} from '../systems/detour/castLooks';
import {DETOUR_PLACES,type DetourMap} from '../systems/detour/places';
import type {FestivalBarrier,FestivalDay} from './detourBarriers';

type Shape='box'|'round'|'lamp';
type Part=[Shape,number,number,number,number,number,number,number,number?,number?,number?];
type Point={x:number;z:number};
export type FestivalPose=Point&{yaw?:number;variant?:number;name?:string};
type Cluster=Point&{yaw:number;radius:number;parts:readonly Part[];days?:readonly FestivalDay[]};
type FestivalFrame={barriers:readonly FestivalBarrier[];elapsed:number;tail?:FestivalPose|null;escort?:FestivalPose|null;objective?:FestivalPose|null};

const linen=0xf4e7c7,pine=0x6b4b37,iron=0x384848,copper=0xb66648,teal=0x367b7a;
const yellow=0xebad55,cream=0xfcdf9a,brick=0xa65e48,blue=0x527494;
const market=['sat','sun'] as const;
const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number,rx=0,ry=0,rz=0):Part=>['box',x,y,z,w,h,d,c,rx,ry,rz];
const lamp=(x:number,y:number,z:number,w:number,h:number,d:number,c=cream):Part=>['lamp',x,y,z,w,h,d,c];
const round=(x:number,y:number,z:number,w:number,h:number,d:number,c:number):Part=>['round',x,y,z,w,h,d,c];
const squareFood={x:-15,z:-13},plazaFood={x:120,z:-110};

function canopy(color:number,width=3.2,depth=2.65):Part[]{
  const parts=[
    box(-width*.25,2.64,0,width*.53,.12,depth+.4,color,0,0,.16),
    box(width*.25,2.64,0,width*.53,.12,depth+.4,color,0,0,-.16),
    box(0,2.46,depth*.52,width+.13,.28,.12,color),
  ];
  for(const x of [-width*.45,width*.45])for(const z of [-depth*.43,depth*.43])parts.push(box(x,1.22,z,.085,2.44,.085,iron));
  return parts;
}

function marketStall(color:number,produce:number):Part[]{
  const parts=[...canopy(color),
    box(0,.49,.51,2.65,.98,.67,pine),box(0,1.01,.51,2.82,.085,.82,linen),
    box(0,.70,.86,2.44,.32,.023,color),box(-.93,.32,.05,.43,.64,.4,pine),
  ];
  for(let i=0;i<4;i++){
    const x=-.9+i*.6;
    parts.push(box(x,1.078,.57,.42,.077,.29,0xb98a5e),round(x,1.16,.57,.12,.095,.11,produce));
  }
  return parts;
}

function desk(color:number,wide=false):Part[]{
  const width=wide?4.4:3.3;
  const pieces=[...canopy(color,width,3),box(0,.93,.67,width-.6,.12,.84,linen),box(0,.50,.67,width-.75,.75,.69,color),
    box(-.65,1.013,.65,.48,.04,.41,0x839c9e),box(.60,1.02,.67,.54,.06,.38,linen),box(1.08,1.34,-.94,.8,.64,.06,iron)];
  for(let j=0;j<3;j++)pieces.push(box(.86+j*.20,1.34,-.902,.124,.33,.018,[linen,blue,yellow][j]));
  return pieces;
}

function foodCart(color:number):Part[]{
  const parts=[
    box(0,.74,0,4.6,.9,2.18,color),box(-.45,1.6,0,3.57,1.35,2.18,linen),
    box(1.54,1.36,0,1.25,.99,2.13,color),box(1.42,1.84,.59,.84,.52,.04,0x546f77),
    box(-.48,1.67,1.10,2.3,.70,.035,iron),box(-.48,1.25,1.27,2.58,.10,.55,pine),
    box(-.48,2.19,1.39,2.75,.1,.89,color,-.17),box(-.48,2.12,1.79,2.72,.22,.08,color),
    box(-2.25,.56,0,.19,.20,2.22,iron),box(2.27,.56,0,.19,.20,2.22,iron),
  ];
  for(const x of [-1.39,1.40])for(const z of [-1.02,1.02]){
    parts.push(round(x,.48,z,.39,.41,.17,iron),round(x,.48,z*1.11,.19,.19,.06,0xc4c4be));
  }
  for(const x of [-1.14,-.48,.18])parts.push(box(x,1.34,1.28,.30,.075,.21,0xf1d1a1));
  return parts;
}

function garage():Part[]{
  const parts=[
    box(0,2.30,0,18,4.60,14,brick),box(0,.32,0,18.05,.64,14.05,0xb9a486),
    box(-4.6,4.96,0,9.45,.28,14.7,0x3b5257,0,0,.12),box(4.6,4.96,0,9.45,.28,14.7,0x3b5257,0,0,-.12),
    box(0,4.67,-7.19,18.45,.24,.49,iron),box(0,4.23,-7.13,15.8,.37,.13,teal),
    box(0,1.82,-7.055,6.7,3.59,.15,iron),box(0,1.74,-7.15,6.26,3.28,.11,0xb8b6a5),
    box(0,.08,-8.0,7.80,.16,2.1,0x8d8d81),box(6.18,1.11,-7.06,1.21,2.22,.09,0x3d5557),
    box(6.57,1.13,-7.127,.09,.09,.034,0xc6ae6f),lamp(-4.0,3.57,-7.22,.33,.12,.12),lamp(4.0,3.57,-7.22,.33,.12,.12),
  ];
  for(let i=1;i<10;i++)parts.push(box(0,.08+i*.335,-7.213,6.21,.036,.023,i%2?0x7d7f73:0x98988b));
  for(const x of [-7.2,-5.8,5.0,7.4]){
    parts.push(box(x,2.54,-7.07,1.0,.83,.16,linen),box(x,2.54,-7.17,.78,.64,.11,0x657d83));
  }
  for(const z of [-5,0,5])for(const s of [-1,1])parts.push(box(s*9.04,3.16,z,.10,.52,1.68,0x667f87));
  return parts;
}

function loadingDock():Part[]{
  return [box(0,1.48,0,10,2.96,6.4,0x8c7766),box(0,3.18,0,10.35,.38,6.7,iron),
    box(0,1.44,3.22,4.65,2.67,.10,0x504e4a),box(0,.26,3.46,7.30,.52,.60,0xbbaf91),
    box(0,2.72,3.4,5.2,.20,.46,yellow),lamp(-3.75,2.78,3.37,.31,.12,.17),lamp(3.75,2.78,3.37,.31,.12,.17),
    box(-4.05,.43,3.64,.49,.60,.59,pine),box(4.27,.47,3.65,.47,.68,.61,pine)];
}

function stage():Part[]{
  const parts=[
    box(0,.32,0,12,.64,7,0x5f6c72),box(0,.65,0,12.1,.11,7.06,0x424f52),
    box(0,.15,3.85,3.5,.30,.85,iron),box(0,.33,3.55,3.39,.35,.82,0x53645e),
    box(0,3.68,-.28,12.2,.21,7.10,blue),box(0,3.44,3.02,11.9,.37,.13,teal),
    box(0,1.91,-3.16,11.9,2.97,.11,0x45636b),box(0,2.50,-3.03,5.0,.71,.07,copper),
    box(-4.72,1.29,2.54,.78,1.27,.57,iron),box(4.72,1.29,2.54,.78,1.27,.57,iron),
  ];
  for(const x of [-5.79,5.79])for(const z of [-3.25,2.73])parts.push(box(x,2.07,z,.14,2.97,.14,iron));
  for(let i=0;i<7;i++)parts.push(lamp(-4.5+i*1.5,3.22,2.81,.25,.15,.22,i%2?cream:0x9fdbdf));
  return parts;
}

function stringLights():Part[]{
  const parts=[box(-7.65,2.11,0,.12,4.22,.12,iron),box(7.65,2.11,0,.12,4.22,.12,iron)];
  for(const x of [-5.7,-1.9,1.9,5.7])parts.push(box(x,3.8+.009*x*x,0,3.93,.037,.034,iron,0,0,x*.022));
  for(let i=0;i<9;i++){
    const x=-7.1+i*1.775,y=3.75+.009*x*x;
    parts.push(box(x,y-.08,0,.034,.17,.04,iron),lamp(x,y-.19,0,.093,.12,.092));
  }
  for(const x of [-4,-1.3,1.3,4])parts.push(box(x,3.56+.01*x*x,0,.29,.30,.04,x%2===0?teal:copper,0,0,x*.03));
  return parts;
}

function festivalPoint(point:Point,map?:DetourMap){
  if(!map)return point;
  const region=point.z< -70?'plaza':'square';
  const old=DETOUR_PLACES[region],fresh=map.places[region];
  return {x:point.x+fresh.x-old.x,z:point.z+fresh.z-old.z};
}

function makeClusters(map?:DetourMap):Cluster[]{
  const p=map?.places??DETOUR_PLACES;
  const cluster=(at:Point,radius:number,parts:readonly Part[],yaw=0,days?:readonly FestivalDay[]):Cluster=>({x:at.x,z:at.z,yaw,radius,parts,days});
  return [
    cluster({x:p.rosaStall.x-1.0,z:p.rosaStall.z-2.1},3,marketStall(copper,0xd26457),0,market),
    cluster({x:p.adaStall.x,z:p.adaStall.z-2.2},3,marketStall(yellow,0xffd67d),0,market),
    cluster({x:p.wesStall.x+2.2,z:p.wesStall.z},3,marketStall(teal,0xc47943),-Math.PI/2,market),
    cluster(festivalPoint(squareFood,map),3.7,foodCart(0x956071),Math.PI/2,market),
    cluster(festivalPoint(plazaFood,map),3.7,foodCart(teal),-.13),
    cluster(festivalPoint({x:12,z:25},map),8,stringLights(),0,['fri','sun']),
    cluster(festivalPoint({x:-7,z:-24},map),8,stringLights(),0,['fri','sun']),
    cluster(festivalPoint({x:103,z:-117},map),8,stringLights(),0,['fri','sun']),
    cluster({x:p.checkIn.x-2,z:p.checkIn.z-2.4},4,desk(teal,true)),
    cluster({x:p.dispatchTent.x,z:p.dispatchTent.z+2.2},4,desk(blue),Math.PI),
    cluster({x:p.stage.x,z:p.stage.z-4.8},8,stage()),
    cluster(p.garageCenter,12,garage()),
    cluster({x:p.loadingBay.x,z:p.loadingBay.z-3.4},6,loadingDock()),
    cluster({x:p.roadsideBooth.x+1.5,z:p.roadsideBooth.z+1.7},4,desk(yellow),Math.PI,market),
  ];
}

const visitors:readonly [number,number,number,number][]=[
  [-10,.5,.6,0],[-11.25,1.4,2.3,2],[10,-8,1.5,4],[14,19,-1.6,5],
  [-6,19,-.8,6],[5,11,.35,3],[96,-121,.5,2],[127,-119,-2.4,0],
];
/** Stable rig keys: one Ped instance draws every festival person. */
const visitorKeys=visitors.map((_,i)=>`festival:${i}`);
const budgets:Record<Shape,number>={box:450,round:60,lamp:40};

function barrierParts({yaw,kind,w,d}:FestivalBarrier):Part[]{
  const width=Math.abs(yaw)>1?d:w;
  if(kind==='cart'){
    const cart=[box(0,.72,0,2.7,.70,1.67,yellow),box(-.62,1.37,0,1.13,.11,1.52,iron),
      box(-1.13,1.09,-.67,.095,.66,.095,iron),box(-1.13,1.09,.67,.095,.66,.095,iron),
      box(-.09,.97,0,.10,.29,1.55,iron),box(-.69,.75,0,.26,.33,1.14,0x6a4942),
      box(-2.14,.69,0,1.51,.14,.16,yellow),box(2.14,.69,0,1.51,.14,.16,yellow)];
    for(const x of [-.81,.87])for(const z of [-.72,.72])cart.push(round(x,.30,z,.25,.27,.11,iron));
    for(const x of [-2.86,2.86])cart.push(box(x,.46,0,.105,.92,.12,iron));
    return cart;
  }
  const parts:Part[]=[];
  if(kind==='trail'){
    for(const y of [.24,1.17])parts.push(box(0,y,0,width,.105,.13,iron));
    for(let i=0;i<=6;i++)parts.push(box(-width*.49+i*width*.98/6,.64,0,.13,1.26,.15,iron));
    for(let i=0;i<18;i++)parts.push(box(-width*.47+i*width*.94/17,.69,0,.025,1,.025,0x788583,0,0,(i%2?1:-1)*.32));
    return parts;
  }
  for(const x of [-width*.45,width*.45]){
    parts.push(box(x,.50,0,.13,1.00,.20,iron),box(x,.07,0,.56,.14,.73,iron),lamp(x,.98,.09,.16,.15,.15,0xf6a44d));
  }
  parts.push(box(0,.78,0,width,.32,.23,0xf3e4c4),box(0,.39,0,width,.17,.18,0xc17e52));
  for(let i=0;i<11;i++){
    const x=(i-5)*width/12;
    for(const side of [-1,1])parts.push(box(x,.78,side*.12,width*.042,.30,.019,0xcc723d,0,0,-.35));
  }
  return parts;
}

function tailParts():Part[]{
  const grey=0x6f737f;
  const parts=[box(0,.62,0,1.89,.61,4.18,grey),box(0,.995,-.17,1.39,.46,2.05,0x41555f),
    box(0,1.24,-.19,1.28,.12,1.63,grey),box(0,.92,1.39,1.64,.12,1.26,grey),
    box(0,.47,2.11,1.41,.15,.10,iron),box(0,.54,-2.1,1.5,.15,.10,iron)];
  for(const side of [-1,1]){
    parts.push(lamp(side*.68,.69,2.09,.43,.19,.091,0xf4eac9),lamp(side*.69,.70,-2.09,.35,.16,.096,0xc35a53));
    for(const end of [-1,1])parts.push(round(side*.93,.33,end*1.23,.20,.32,.30,iron));
  }
  return parts;
}

const tailCarParts=tailParts();

/** Festival scenery and actors share the existing frame's actor batches. */
export class FestivalDressing {
  private readonly clusters:Cluster[];
  private readonly visitors:typeof visitors;
  private readonly food:readonly Point[];
  private readonly range:number;
  private readonly frustum=new Frustum();
  private readonly projection=new Matrix4();
  private readonly bounds=new Sphere();
  private readonly actor=new Ped();
  private readonly blockerModels=new WeakMap<FestivalBarrier,Part[]>();
  private readonly free={box:0,round:0,lamp:0};

  constructor(software:boolean,private readonly groundHeight:(x:number,z:number)=>number=()=>0,private readonly map?:DetourMap){
    this.range=software?90:140;
    this.clusters=makeClusters(map);
    this.food=[festivalPoint(squareFood,map),festivalPoint(plazaFood,map)];
    this.visitors=map?visitors.map(([x,z,yaw,variant])=>{
      const at=festivalPoint({x,z},map);
      return [at.x,at.z,yaw,variant];
    }):visitors;
  }

  nearFood(x:number,z:number){
    return this.food.some(at=>Math.hypot(x-at.x,z-at.z)<=5.5);
  }

  draw(models:Models,camera:Camera,day:FestivalDay|null,{barriers,elapsed,tail,escort,objective}:FestivalFrame){
    if(!day)return;
    this.free.box=Math.min(budgets.box,models.remaining('box'));
    this.free.lamp=Math.min(budgets.lamp,models.remaining('lamp'));
    // Festival ornaments and visitors draw before the companion and local player.
    const reserve=models.refinedActors?localActorRoundReserve:localActorFallbackRoundReserve;
    this.free.round=Math.min(budgets.round,Math.max(0,models.remaining('round')-reserve-fallbackHeroRoundParts));
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));

    for(const blockade of barriers){
      if(blockade.kind==='garage'||blockade.kind==='dock'||!this.visible(camera,blockade,Math.max(blockade.w,blockade.d)*.60))continue;
      this.drawBarrier(models,blockade);
    }
    if(objective&&this.visible(camera,objective,2))this.person(models,objective,elapsed,false,true,'festival:objective');
    if(escort&&this.visible(camera,escort,2))this.person(models,escort,elapsed,true,false,'festival:escort');
    if(tail&&this.visible(camera,tail,3))this.tailCar(models,tail);

    for(const cluster of this.clusters){
      if(cluster.days&&!cluster.days.includes(day)||!this.visible(camera,cluster,cluster.radius))continue;
      models.at(cluster.x,this.groundHeight(cluster.x,cluster.z),cluster.z,cluster.yaw);
      for(const part of cluster.parts)this.part(models,part);
    }
    if(day==='fri')return;
    for(const [index,[x,z,yaw,variant]] of this.visitors.entries()){
      const phase=elapsed*.45+variant*1.21,walking=variant%3===0;
      // Skinned visitors stand still or walk where they face; the primitive sway would read as sliding feet.
      const pose=!models.skinned?{x:x+Math.sin(phase)*.72,z:z+Math.cos(phase)*.5,yaw:yaw+.20*Math.sin(phase),variant}:
        walking?{x:x+Math.sin(phase)*.72,z:z+Math.cos(phase)*.5,yaw:Math.atan2(Math.cos(phase)*.72,-Math.sin(phase)*.5),variant}:
          {x,z,yaw:yaw+.20*Math.sin(phase*.5),variant};
      if(this.visible(camera,pose,2))this.person(models,pose,elapsed,walking,false,visitorKeys[index]);
    }
  }

  private visible(camera:Camera,{x,z}:Point,radius:number){
    const range=this.range+radius,dx=x-camera.position.x,dz=z-camera.position.z;
    if(dx*dx+dz*dz>range*range)return false;
    this.bounds.center.set(x,(this.map?this.groundHeight(x,z):0)+Math.min(2,radius*.60),z);
    this.bounds.radius=radius;
    return this.frustum.intersectsSphere(this.bounds);
  }

  private part(models:Models,part:Part){
    const shape=part[0];
    if(this.free[shape]<=0)return;
    this.free[shape]--;
    models.part(...part);
  }

  private person(models:Models,pose:FestivalPose,elapsed:number,walking:boolean,marker:boolean,key?:string){
    if(this.free.box<28||this.free.round<1)return;
    const {x,z,yaw=0,variant=3}=pose;
    const y=this.groundHeight(x,z),boxes=models.remaining('box'),rounds=models.remaining('round');
    this.actor.variant=variant;
    this.actor.life=elapsed;
    this.actor.draw(models,{x,y,z,yaw,stride:elapsed*4.7,pace:walking?.34:0,palette:detourCastLook(pose.name),
      detail:this.free.round>=refinedPedestrianRoundParts,key});
    this.free.box-=boxes-models.remaining('box');
    this.free.round-=rounds-models.remaining('round');
    if(marker){
      models.at(x,y+.09*Math.sin(elapsed*3.5),z,yaw);
      this.part(models,['lamp',0,2.15,0,.17,.17,.17,0xffd481,0,0,Math.PI/4]);
    }
  }

  private drawBarrier(models:Models,barrier:FestivalBarrier){
    const {x,z,yaw}=barrier;
    let parts=this.blockerModels.get(barrier);
    if(!parts){parts=barrierParts(barrier);this.blockerModels.set(barrier,parts)}
    models.at(x,this.groundHeight(x,z),z,yaw);
    for(const part of parts)this.part(models,part);
  }

  private tailCar(models:Models,pose:FestivalPose){
    const {x,z,yaw=0}=pose;
    models.at(x,this.groundHeight(x,z),z,yaw);
    for(const part of tailCarParts)this.part(models,part);
  }
}
