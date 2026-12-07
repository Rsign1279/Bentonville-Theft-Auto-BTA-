import {Vehicle,paints,types} from '../entities/vehicle';
import {sweepPassiveVehicle} from '../entities/passiveVehicleSweep';
import {Lane,RoadGraph,lanePose} from '../world/roadGraph';
import {Rng} from '../core/rng';
import {clamp,angleDelta} from '../core/time';

type MotionGuard = (vehicle:Vehicle,fromX:number,fromZ:number,toX:number,toZ:number,toYaw:number) => number;
type TrafficAgent = {lane:Lane;s:number;car:Vehicle;blockedFor:number;retreat:number;junction:Lane|null;retry:number};
const junctionClearance=13;

export class Traffic {
  cars:Vehicle[]=[];private agents:TrafficAgent[]=[];private rng=new Rng(391);
  private motionGuard?:MotionGuard;
  private readonly junctions=new Map<string,TrafficAgent>();

  constructor(public graph:RoadGraph){
    for(let i=0;i<24;i++)this.cars.push(new Vehicle(i));
    for(let i=0;i<12;i++)this.agents.push({lane:graph.lanes[0],s:0,car:this.cars[i],blockedFor:0,retreat:0,junction:null,retry:0});
    this.reset(7,33);
  }
  setMotionGuard(guard:MotionGuard){this.motionGuard=guard}

  reset(x:number,z:number){this.rng=new Rng(391);this.junctions.clear();for(const c of this.cars){c.active=c.occupied=false}for(let i=0;i<this.agents.length;i++)this.spawn(i,x,z);
    this.cars[12].place('Courier',2,33,-Math.PI/2).color=paints[1];this.cars[13].place('Bike',10,27,-Math.PI/2);
  }
  offer(kind:string,x:number,z:number,yaw:number){let c=this.cars[14];for(let i=14;i<20;i++){const a=this.cars[i];if(!a.active){c=a;break}if(!a.occupied&&(c.occupied||Math.hypot(a.x-x,a.z-z)>Math.hypot(c.x-x,c.z-z)))c=a}
    c.place(kind,x,z,yaw).color=paints[this.rng.int(paints.length)];return c;
  }
  private spawn(i:number,x:number,z:number){
    const a=this.agents[i],c=a.car;
    this.releaseJunction(a);
    for(let attempt=0;attempt<12;attempt++){
      const ang=this.rng.next()*Math.PI*2,dist=42+this.rng.next()*110;
      const p=this.graph.nearest(x+Math.sin(ang)*dist,z+Math.cos(ang)*dist,this.rng);
      const l=p.lane,s=clamp(p.s,4,Math.max(4,l.len-4)),pose=lanePose(l,s,l.width*.23);
      const kind=types[this.rng.int(4)],paint=paints[this.rng.int(paints.length)];
      const hull={...pose,kind,bodyHeight:0};
      if(this.cars.some(other=>other!==c&&other.active&&sweepPassiveVehicle(hull,pose.x,pose.z,pose.yaw,other)<1))continue;
      a.lane=l;a.s=s;a.blockedFor=a.retreat=a.retry=0;
      c.place(kind,pose.x,pose.z,pose.yaw).color=paint;
      c.traffic=true;c.speed=l.limit*.52;
      return;
    }
    c.active=false;
  }
  stage(i:number,l:Lane,s:number){
    const a=this.agents[i],c=a.car;a.lane=l;a.s=s;a.blockedFor=a.retreat=a.retry=0;
    this.releaseJunction(a);
    const p=lanePose(l,s,l.width*.23);
    c.place(types[i%types.length],p.x,p.z,p.yaw).color=paints[i%paints.length];
    c.traffic=true;c.speed=l.limit*.48;
  }
  terminalTraffic(){return this.agents.filter(a=>a.car.active&&a.car.traffic&&!a.lane.routable).length}

  private releaseJunction(a:TrafficAgent){
    if(a.junction&&this.junctions.get(a.junction.to)===a)this.junctions.delete(a.junction.to);
    a.junction=null;
  }
  private stopLine(a:TrafficAgent,red:boolean,dt:number){
    const l=a.lane,c=a.car;
    const line=Math.max(junctionClearance,l.width*.62),remaining=l.len-a.s;
    a.retry=Math.max(0,a.retry-dt);
    if(a.junction===l){
      if(a.blockedFor<2||remaining<line-1)return l.len;
      // A car stopped before it enters can give the reservation back.
      this.releaseJunction(a);
      a.retry=.75;
    }
    if(a.junction){
      const exit=a.junction;
      const x=exit.x+exit.dx*exit.len,z=exit.z+exit.dz*exit.len;
      if(Math.hypot(c.x-x,c.z-z)>Math.max(7.5,exit.width*.48,l.width*.48))this.releaseJunction(a);
    }
    if(!red&&!a.junction&&!a.retry&&!this.junctions.has(l.to)){
      if(remaining<=line+1.2){
        a.junction=l;
        this.junctions.set(l.to,a);
      }
      return l.len;
    }
    return Math.max(0,l.len-line);
  }

  private worldFraction(c:Vehicle,toX:number,toZ:number,toYaw:number){
    if(!this.motionGuard||c.x===toX&&c.z===toZ)return 1;
    const fraction=this.motionGuard(c,c.x,c.z,toX,toZ,toYaw);
    return Number.isFinite(fraction)?clamp(fraction,0,1):0;
  }
  private move(a:TrafficAgent,toX:number,toZ:number,toYaw:number,dt:number){
    const c=a.car;
    let fraction=1,blocker:Vehicle|undefined;
    for(const other of this.cars){
      if(c===other||!other.active)continue;
      const cut=sweepPassiveVehicle(c,toX,toZ,toYaw,other,fraction);
      if(cut>=fraction)continue;
      fraction=cut;
      blocker=other;
      if(!fraction)break;
    }
    const wall=this.worldFraction(c,c.x+(toX-c.x)*fraction,c.z+(toZ-c.z)*fraction,c.yaw+angleDelta(c.yaw,toYaw)*fraction);
    if(wall<1){fraction*=wall;blocker=undefined}
    if(fraction>.14)a.blockedFor=0;
    else a.blockedFor+=dt;
    const otherAgent=blocker?.traffic?this.agents[blocker.id]:undefined;
    // Keep junction priority stable until the crossing vehicle goes. Only the
    // yielding vehicle backs up, and it must have a clear swept path behind it.
    if(a.blockedFor>.8&&blocker&&otherAgent&&otherAgent.lane!==a.lane&&blocker.id<c.id)a.retreat=1.6;
    if(a.retreat>0){
      const back=Math.min(a.retreat,1.5*dt),bx=c.x-Math.sin(c.yaw)*back,bz=c.z-Math.cos(c.yaw)*back;
      let retreat=this.worldFraction(c,bx,bz,c.yaw);
      for(const other of this.cars)if(retreat&&c!==other&&other.active){
        retreat=sweepPassiveVehicle(c,bx,bz,c.yaw,other,retreat);
      }
      if(retreat){
        c.x+=(bx-c.x)*retreat;c.z+=(bz-c.z)*retreat;
        c.odometer+=back*retreat;a.s=Math.max(0,a.s-back*retreat);
        a.retreat-=back*retreat;a.blockedFor=0;
        c.vx=-Math.sin(c.yaw)*back*retreat/dt;c.vz=-Math.cos(c.yaw)*back*retreat/dt;
        return 0;
      }
      a.retreat=0;
    }
    c.x+=(toX-c.x)*fraction;c.z+=(toZ-c.z)*fraction;
    c.yaw+=angleDelta(c.yaw,toYaw)*fraction;
    c.vx*=fraction;c.vz*=fraction;
    return fraction;
  }

  update(dt:number,x:number,z:number,t:number){
    for(let i=0;i<this.agents.length;i++){const a=this.agents[i],c=a.car;if(c.occupied){this.releaseJunction(a);continue}
      if(!c.active||Math.hypot(c.x-x,c.z-z)>260){this.spawn(i,x,z);continue}
      if(!c.traffic){this.releaseJunction(a);continue}
      if(a.lane.closed){this.spawn(i,x,z);continue}
      let l=a.lane;let target=Math.min(33,l.limit)*(.66+(i%4)*.07);
      const ns=Math.abs(l.dz)>Math.abs(l.dx),red=l.end.length>=3&&!l.highway&&(Math.floor(t/8)%2===0)!==ns;
      const stop=this.stopLine(a,red,dt);
      if(stop<l.len)target=Math.min(target,Math.sqrt(Math.max(0,stop-a.s)*7));
      for(let j=0;j<this.cars.length;j++){const other=this.cars[j];if(c===other||!other.active)continue;const dx=other.x-c.x,dz=other.z-c.z,ahead=dx*l.dx+dz*l.dz;
        if(other.traffic&&this.agents[j]?.lane!==l)continue;
        if(ahead>0&&ahead<22&&Math.abs(dx*l.dz-dz*l.dx)<2.35)target=Math.min(target,Math.max(0,(ahead-5.3)*.84))}
      c.speed+=clamp(target-c.speed,-12*dt,3.8*dt);
      const progress=stop<l.len?Math.min(c.speed*dt,Math.max(0,stop-a.s)):c.speed*dt;
      a.s+=progress;
      if(a.s>=l.len){a.s-=l.len;l=a.lane=this.graph.next(l,this.rng,true)}
      const {x:nx,z:nz}=lanePose(l,a.s,l.width*.23);
      const ex=nx-c.x,ez=nz-c.z,len=Math.hypot(ex,ez),move=Math.min(len,c.speed*dt*1.3);
      if(move>.00001){
        c.vx=ex/len*c.speed;c.vz=ez/len*c.speed;
        const yaw=c.yaw+angleDelta(c.yaw,Math.atan2(ex,ez))*Math.min(1,dt*6);
        const fraction=this.move(a,c.x+ex/len*move,c.z+ez/len*move,yaw,dt);
        a.s=Math.max(0,a.s-progress*(1-fraction));
        c.speed*=fraction;c.odometer+=move*fraction;
      }else c.vx=c.vz=0;
    }
  }
  closest(x:number,z:number,range=5.2){let best:Vehicle|null=null;for(const c of this.cars){if(!c.active||c.occupied)continue;const d=Math.hypot(c.x-x,c.z-z);if(d<range){range=d;best=c}}return best}
}
