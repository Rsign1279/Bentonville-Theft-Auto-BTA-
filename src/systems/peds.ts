import {RoadGraph,Lane} from '../world/roadGraph';
import {Ped} from '../entities/ped';
import {Rng} from '../core/rng';
import {clamp,angleDelta} from '../core/time';

export type StreetStrike='punch'|'shove'|'pulse';
type StreetActor={x:number;z:number;yaw:number};
type StreetTarget={ped:Ped;index:number};
type StreetMove=(fromX:number,fromZ:number,toX:number,toZ:number)=>boolean;
/** A vehicle the walkers look out for at the kerb (traffic.cars, the player's car among them). */
type StreetVehicle={x:number;z:number;vx:number;vz:number;active:boolean};
type StreetOptions={
  canMove(fromX:number,fromZ:number,toX:number,toZ:number,support?:number,supportCeiling?:number):boolean;
  pushback?:(index:number)=>void;vehicles?:readonly StreetVehicle[];
};
type ReplicaSupport=(x:number,z:number,ceiling?:number)=>number|undefined;
type StreetMood='calm'|'dazed'|'rising'|'fleeing'|'pushback';
type StreetResponse={
  age:number;daze:number;push:number;dx:number;dz:number;ward:boolean;warded:boolean;mood:StreetMood;
};
type WalkerRoute={l:Lane|undefined;s:number;cross:number;side:number;retry:number;street?:StreetResponse; walletArea?:string};
const pedestrianCount=14;
const walletArea=(x:number,z:number)=>`${Math.floor(x/150)}:${Math.floor(z/150)}`;
const validWalletBits=(mask:unknown):mask is number=>
  typeof mask==='number'&&Number.isInteger(mask)&&mask>=0&&mask<=walletBits;
const walletBits=(1<<pedestrianCount)-1;
const fallTime=.24;
const riseTime=.36;
const wardTime=.64;
const fleeTime=2.55;
const strikeMotion:Record<StreetStrike,{range:number;daze:number;push:number}>={
  punch:{range:1.7,daze:2.1,push:1.1},
  shove:{range:1.85,daze:1.65,push:1.65},
  pulse:{range:8,daze:2.55,push:1.2},
};
const smooth=(t:number)=>t*t*(3-2*t);
/**
 * Round seven: a walker about to step off the kerb waits while a vehicle within KERB_LOOK m is
 * moving toward their crossing at under KERB_SLOW m/s (a car creeping up to the corner). Before,
 * they stepped out into it and the brush started a road incident. Faster traffic is unchanged.
 */
const KERB_LOOK=6,KERB_SLOW=6,KERB_MOVING=.2;
/** Whether a vehicle is closing on the crossing from (ax,az) to (bx,bz) slowly and nearby. */
function vehicleApproaching(v:StreetVehicle,ax:number,az:number,bx:number,bz:number){
  const speed=Math.hypot(v.vx,v.vz);
  if(!v.active||speed<KERB_MOVING||speed>=KERB_SLOW)return false;
  const ex=bx-ax,ez=bz-az,t=clamp(((v.x-ax)*ex+(v.z-az)*ez)/Math.max(1e-6,ex*ex+ez*ez),0,1);
  const rx=ax+ex*t-v.x,rz=az+ez*t-v.z;
  return Math.hypot(rx,rz)<KERB_LOOK&&v.vx*rx+v.vz*rz>0;
}
/** A struck person's motion (impact cues set it as ped.impact); it moves the person while the stun lasts. */
type StunMotion={advance(ped:Ped,dt:number):void};
const stunMotion=(ped:Ped)=>{
  const motion=ped.impact as Partial<StunMotion>|undefined;
  return typeof motion?.advance==='function'?motion as StunMotion:undefined;
};

export class Peds {
  list:Ped[]=[];private rng=new Rng(86);
  private routes:WalkerRoute[]=[];
  private replicaSupport?:ReplicaSupport;
  private takenWallets=0;
  private off=false;
  /** Co-op guest: the lobby host's puppets stand in for ambient walkers. Turning it off wakes them again. */
  get ambientOff(){return this.off}
  set ambientOff(on:boolean){
    if(on===this.off)return;
    this.off=on;
    for(const p of this.list)p.active=!on&&!this.graph.replica;
  }
  private readonly replicaWallets=new Map<string,number>();
  constructor(private graph:RoadGraph){for(let i=0;i<pedestrianCount;i++){this.list.push(new Ped(i));this.routes.push({l:graph.lanes[0],s:0,cross:0,side:1,retry:0})}this.reset(7,33)}
  setReplicaSupport(support:ReplicaSupport){this.replicaSupport=support}
  reset(x:number,z:number){this.rng=new Rng(86);this.takenWallets=0;this.replicaWallets.clear();for(let i=0;i<this.list.length;i++){this.list[i].stride=this.list[i].pace=0;this.spawn(i,x,z)}}

  get walletMask(){return this.takenWallets}
  get walletAreas(){return [...this.replicaWallets]}
  restoreWallets(raw:unknown,areas?:unknown,legacyAt?:{x:number;z:number}){
    this.takenWallets=validWalletBits(raw)?raw:0;
    this.replicaWallets.clear();
    if(!this.graph.replica)return;
    if(!Array.isArray(areas)){
      if(this.takenWallets&&legacyAt&&Number.isFinite(legacyAt.x+legacyAt.z))
        this.replicaWallets.set(walletArea(legacyAt.x,legacyAt.z),this.takenWallets);
      return;
    }
    for(const record of areas.slice(0,8192)){
      if(!Array.isArray(record))continue;
      const [area,mask]=record;
      if(typeof area==='string'&&/^-?\d{1,3}:-?\d{1,3}$/.test(area)&&validWalletBits(mask)&&mask)
        this.replicaWallets.set(area,mask);
    }
  }
  streetMood(index:number):StreetMood{return this.routes[index]?.street?.mood??'calm'}

  private target(actor:StreetActor,range:number,allowed:(x:number,z:number)=>boolean,blocked:StreetMove,
    eligible:(index:number)=>boolean):StreetTarget|null{
    if(!allowed(actor.x,actor.z))return null;
    const fx=Math.sin(actor.yaw),fz=Math.cos(actor.yaw);
    let index=-1,closest=range;
    for(let i=0;i<this.list.length;i++){
      const ped=this.list[i];
      if(!ped.active||ped.cop||ped.stun>0||this.routes[i].street||!eligible(i))continue;
      const dx=ped.x-actor.x,dz=ped.z-actor.z,distance=Math.hypot(dx,dz);
      if(distance>closest||distance>.15&&fx*dx+fz*dz<distance*.5)continue;
      if(!allowed(ped.x,ped.z)||blocked(actor.x,actor.z,ped.x,ped.z))continue;
      closest=distance;index=i;
    }
    return index<0?null:{ped:this.list[index],index};
  }

  /** Wallet value is game currency. A saved walker slot pays at most once. */
  wallet(actor:StreetActor,allowed:(x:number,z:number)=>boolean,blocked:StreetMove){
    const maskAt=(index:number)=>{
      const area=this.routes[index].walletArea;
      return this.graph.replica&&area?(this.replicaWallets.get(area)??0):this.takenWallets;
    };
    const result=this.target(actor,1.4,allowed,blocked,index=>!(maskAt(index)&(1<<index)));
    if(!result)return null;
    const area=this.routes[result.index].walletArea,mask=maskAt(result.index)|(1<<result.index);
    if(this.graph.replica&&area)this.replicaWallets.set(area,mask);
    else this.takenWallets=mask;
    return {...result,value:8+(result.index%5)*4};
  }

  glowTarget(actor:StreetActor,allowed:(x:number,z:number)=>boolean,blocked:StreetMove){
    return this.target(actor,strikeMotion.pulse.range,allowed,blocked,()=>true)?.ped;
  }

  /** Only existing ambient walkers react. Scripted characters and officers use separate pools. */
  strike(actor:StreetActor,kind:StreetStrike,allowed:(x:number,z:number)=>boolean,blocked:StreetMove){
    const {range,daze,push}=strikeMotion[kind],result=this.target(actor,range,allowed,blocked,()=>true);
    if(!result)return null;
    const {ped,index}=result,dx=ped.x-actor.x,dz=ped.z-actor.z,distance=Math.hypot(dx,dz);
    this.routes[index].street={age:0,daze,push,dx:distance>.01?dx/distance:Math.sin(actor.yaw),
      dz:distance>.01?dz/distance:Math.cos(actor.yaw),ward:kind!=='pulse'&&index%3===1,warded:false,mood:'dazed'};
    // Older collision and encounter code can still recognize a walker sitting this out.
    ped.stun=.001;
    ped.streetFall=Number.EPSILON;
    return result;
  }

  private moveResponse(ped:Ped,dx:number,dz:number,options?:StreetOptions){
    const x=ped.x+dx,z=ped.z+dz;
    if(this.graph.replica){
      const ceiling=ped.y+.35;
      const y=this.replicaSupport?.(x,z,ceiling);
      if(y===undefined||Math.abs(y-ped.y)>.35)return false;
      if(options&&!options.canMove(ped.x,ped.z,x,z,y,ceiling))return false;
      ped.y=y;
    }else if(options&&!options.canMove(ped.x,ped.z,x,z))return false;
    ped.x=x;ped.z=z;return true;
  }

  private respond(index:number,ped:Ped,reaction:StreetResponse,dt:number,x:number,z:number,options?:StreetOptions){
    reaction.age+=dt;
    const {age,daze,dx,dz,push,ward}=reaction,standing=daze+riseTime;
    if(age<standing){
      reaction.mood=age<daze?'dazed':'rising';
      const falling=smooth(Math.min(1,age/fallTime)),rising=smooth(clamp((age-daze)/riseTime,0,1));
      if(age<fallTime)this.moveResponse(ped,dx*push*dt,dz*push*dt,options);
      ped.streetFall=falling*(1-rising);
      ped.streetDizzy=age>=fallTime&&age<daze;
      ped.stun=Math.max(.001,ped.stun-dt);
      ped.animate(dt,0);
      return true;
    }
    ped.streetFall=0;ped.streetDizzy=false;ped.stun=Math.max(0,ped.stun-dt);
    if(ped.stun>0){ped.streetWard=0;return false}
    if(ward&&age<standing+wardTime){
      reaction.mood='pushback';
      const progress=(age-standing)/wardTime;
      ped.streetWard=Math.sin(progress*Math.PI);
      ped.yaw+=angleDelta(ped.yaw,Math.atan2(x-ped.x,z-ped.z))*Math.min(1,dt*12);
      if(!reaction.warded&&progress>.42){
        reaction.warded=true;
        if(Math.hypot(x-ped.x,z-ped.z)<1.55)options?.pushback?.(index);
      }
      ped.animate(dt,0);
      return true;
    }
    ped.streetWard=0;
    if(age>=standing+fleeTime+(ward?wardTime:0))return false;
    reaction.mood='fleeing';
    const awayX=ped.x-x,awayZ=ped.z-z,distance=Math.hypot(awayX,awayZ);
    const runX=distance>.07?awayX/distance:dx,runZ=distance>.07?awayZ/distance:dz;
    const speed=2.7;
    ped.yaw+=angleDelta(ped.yaw,Math.atan2(runX,runZ))*Math.min(1,dt*10);
    const moved=this.moveResponse(ped,runX*dt*speed,runZ*dt*speed,options);
    ped.animate(dt,moved?speed:0);
    return true;
  }

  /** A vehicle is creeping toward the crossing of lane l at s (both kerbs' walking lines). */
  private kerbWait(l:Lane,s:number,vehicles:readonly StreetVehicle[]){
    const w=l.width*.5+1.45,cx=l.x+l.dx*s,cz=l.z+l.dz*s;
    for(const v of vehicles)if(vehicleApproaching(v,cx+l.dz*w,cz-l.dx*w,cx-l.dz*w,cz+l.dx*w))return true;
    return false;
  }

  private spawn(i:number,x:number,z:number){
    const a=this.routes[i],p=this.list[i],ang=this.rng.next()*Math.PI*2,dist=15+this.rng.next()*100;
    const n=this.graph.nearest(x+Math.sin(ang)*dist,z+Math.cos(ang)*dist,this.rng,true);
    a.retry=this.graph.replica ? .35+i*.025 : 0;
    if(!n){a.l=undefined;p.active=false;return}
    const l=n.lane,inset=l.replica?Math.min(.5,l.len*.24):2;
    a.l=l;a.s=clamp(n.s,inset,Math.max(inset,l.len-inset));a.cross=0;a.side=1;a.street=undefined;
    p.stun=p.streetFall=p.streetWard=0;p.streetDizzy=false;p.impact=undefined;p.crouch=false;
    const w=l.replica?0:l.width*.5+1.6,px=l.x+l.dx*a.s-l.dz*w,pz=l.z+l.dz*a.s+l.dx*w;
    const y=l.replica?this.replicaSupport?.(px,pz):undefined;
    p.active=!l.replica||y!==undefined;
    if(!p.active)return;
    if(y!==undefined)p.y=y;
    a.walletArea=this.graph.replica?walletArea(px,pz):undefined;
    p.x=px;p.z=pz;p.yaw=Math.atan2(l.dx,l.dz);
  }

  private walkReplica(p:Ped,a:WalkerRoute,l:Lane,dt:number,speed:number,time:number,street?:StreetOptions){
    let goal=Math.min(l.len,a.s+speed*dt);
    if(a.s>=l.len&&Math.hypot(l.x+l.dx*l.len-p.x,l.z+l.dz*l.len-p.z)<.55){
      const next=this.graph.next(l,this.rng);
      if(!next){p.animate(dt,0);return}
      if(next.replica?.crossing){
        const signal=next.control;
        const blocked=signal?.kind==='signal'&&Math.floor(time/8)%2===(signal.northSouth?1:0)||
          street?.vehicles?.some(v=>vehicleApproaching(v,next.x,next.z,next.x+next.dx*next.len,next.z+next.dz*next.len));
        if(blocked){p.animate(dt,0);return}
      }
      a.l=l=next;a.s=0;goal=Math.min(l.len,speed*dt);
    }
    const dx=l.x+l.dx*goal-p.x,dz=l.z+l.dz*goal-p.z,len=Math.hypot(dx,dz),move=Math.min(len,dt*speed*1.1);
    if(len<=.001){a.s=goal;p.animate(dt,0);return}
    const moved=this.moveResponse(p,dx/len*move,dz/len*move,street);
    if(moved){a.s=goal;p.yaw+=angleDelta(p.yaw,Math.atan2(dx,dz))*Math.min(1,dt*8)}
    p.animate(dt,moved?move/dt:0);
  }
  update(dt:number,x:number,z:number,time:number,street?:StreetOptions){if(this.off)return;for(let i=0;i<this.list.length;i++){const p=this.list[i],a=this.routes[i];
    if(!a.l||a.l.replica?.resident===false||this.graph.replica&&!p.active||Math.hypot(p.x-x,p.z-z)>170){
      if(this.graph.replica){p.active=false;a.retry=Math.max(0,a.retry-dt);if(a.retry>0)continue}
      this.spawn(i,x,z);continue;
    }
    if(a.street){if(this.respond(i,p,a.street,dt,x,z,street))continue;a.street=undefined}
    if(p.stun>0){p.stun-=dt;p.animate(dt,0);stunMotion(p)?.advance(p,dt);continue}
    const speed=1.05+(i%5)*.16;let l=a.l;
    if(l.replica){this.walkReplica(p,a,l,dt,speed,time,street);continue}
    if(a.cross!==0){
      if(Math.floor(time/8)%2===(Math.abs(l.dz)>Math.abs(l.dx)?0:1)){p.animate(dt,0);continue}
      if(Math.abs(a.side)>=1&&street?.vehicles&&this.kerbWait(l,a.s,street.vehicles)){p.animate(dt,0);continue}
      a.side+=a.cross*dt*speed*2/(l.width+3.2);if(Math.abs(a.side)>=1){a.side=Math.sign(a.side);a.cross=0;a.s+=.3}
    }else{
      a.s+=dt*speed;const stop=l.len-l.width*.6;
      if(i%3===0&&a.s>=stop&&a.s<stop+dt*speed&&l.end.length>=3){a.cross=-Math.sign(a.side)}
      if(a.s>=l.len){a.s-=l.len;let choice=this.graph.next(l,this.rng);if(choice?.highway)choice=l.reverse;if(choice)a.l=l=choice}
    }
    const w=(l.width*.5+1.45)*a.side,tx=l.x+l.dx*a.s-l.dz*w,tz=l.z+l.dz*a.s+l.dx*w,dx=tx-p.x,dz=tz-p.z,len=Math.hypot(dx,dz),mv=Math.min(len,dt*speed*1.1);
    if(len>.001){p.x+=dx/len*mv;p.z+=dz/len*mv;p.yaw+=angleDelta(p.yaw,Math.atan2(dx,dz))*Math.min(1,dt*8)}
    p.animate(dt,mv/dt);
  }}
}
