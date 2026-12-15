import {Vehicle,bodyStyles,paints,types} from '../entities/vehicle';
import {Ped} from '../entities/ped';
import type {Models} from '../entities/models';
import {sweepPassiveVehicle} from '../entities/passiveVehicleSweep';
import {Lane,RoadGraph,lanePose} from '../world/roadGraph';
import {northSouthSignalGreen,trafficSignalApproach} from '../world/pursuitRoadRules';
import {Rng} from '../core/rng';
import {clamp,angleDelta} from '../core/time';
import {streetTakeRoute,type StreetTakePoint,type StreetTakeStand,type StreetTakeLeg,type StreetTakePlan,type TheftReaction} from './streetTake';
export type {StreetTakePoint,StreetTakeStand,StreetTakeLeg,StreetTakePlan,TheftReaction} from './streetTake';

type MotionGuard = (vehicle:Vehicle,fromX:number,fromZ:number,toX:number,toZ:number,toYaw:number,
  support?:number,supportCeiling?:number) => number;
type DriverStep = (driver:Ped,toX:number,toZ:number,vehicle:Vehicle) => {x:number;z:number;y?:number};
type DriverImpact = (driver:Ped,awayX:number,awayZ:number,vehicle:Vehicle) => void;
type DriverDefense = (driver:Ped,vehicle:Vehicle) => void;
type ReplicaSupport = (x:number,z:number,ceiling?:number) => number|undefined;
type ReplicaParking = (kind:string,x:number,y:number,z:number,yaw:number) => boolean;
type TrafficAgent = {lane:Lane|undefined;s:number;car:Vehicle;blockedFor:number;retreat:number;junction:Lane|null;retry:number;
  spawnDelay:number;stopTime:number};
type DriverExit = {driver:Ped;vehicle:Vehicle|null;time:number;awayX:number;awayZ:number;
  reaction?:TheftReaction;strikePending?:boolean;defenseCooldown?:number};
type TheftReservation={plan:StreetTakePlan;generation:number;speed:number;vx:number;vz:number;braking:boolean;opened:boolean};
type SignalStop = {position:number;northSouth:boolean};
type StreetFilter = boolean | ((vehicle:Vehicle) => boolean);
export type TrafficSeat = {vehicle:Vehicle;taking:boolean;label:string};
export type DriverWitness = {id:string;kind:'owner';name:string;x:number;z:number};
export type TrafficSeatResult = TrafficSeat & {stolenValue:number;witness?:DriverWitness;ejected?:number};
const junctionClearance=13;
export const streetScooterLocation = {x:-227,z:45,yaw:Math.PI/2} as const;
export const streetBikeLocation = {x:-183,z:26,yaw:-Math.PI/2} as const;
const scooterSlot=23,streetBikeSlot=24;
const streetBikeReceipt=1,scooterReceipt=2;
const streetValues = {Courier:65,Wagon:78,Sprint:92,GT:115,Bike:16,Scooter:29,Patrol:95,Plane:160,Bus:122} as const;
export function stolenValueFor(vehicle:Vehicle){
  const kind=vehicle.scooter?'Scooter':vehicle.kind;
  return streetValues[kind as keyof typeof streetValues]??streetValues.Courier;
}
/** Both clients reconstruct the same civilian occupants from the traffic slot. */
export function trafficOccupants(kind:string,id:number){
  return kind!=='Bike'&&kind!=='Scooter'&&kind!=='Plane'&&id%4===2?2:1;
}
const canTakeMovingAt = 3.4;
const driverExitDuration = 5;
const stopLineBuffer = 2.65;
const supportRange=.65;

function signalStop(lane:Lane):SignalStop|undefined {
  const signal=trafficSignalApproach(lane.from,lane.to);
  if(!signal||lane.highway)return;
  // Compute once along the driven curve, keeping the longest bumper behind the paint.
  let before=0,after=lane.len;
  for(let step=0;step<14;step++){
    const midpoint=(before+after)*.5,pose=lanePose(lane,midpoint,lane.width*.23);
    const distance=(pose.x-signal.x)*signal.forwardX+(pose.z-signal.z)*signal.forwardZ;
    if(distance<-stopLineBuffer)before=midpoint;
    else after=midpoint;
  }
  return {position:before,northSouth:signal.forwardZ!==0};
}

export class Traffic {
  cars:Vehicle[]=[];private agents:TrafficAgent[]=[];private rng=new Rng(391);
  private motionGuard?:MotionGuard;
  private driverStep?:DriverStep;
  private driverImpact?:DriverImpact;
  private driverDefense?:DriverDefense;
  private replicaSupport?:ReplicaSupport;
  private replicaParking?:ReplicaParking;
  private replicaStarterAttempt=-1;
  private readonly replicaParked=new Set<Vehicle>();
  private readonly theftReservations=new Map<Vehicle,TheftReservation>();
  private streetJob:Vehicle|null=null;
  private readonly drivers:DriverExit[]=Array.from({length:9},(_,index)=>({
    driver:new Ped(index+3),vehicle:null,time:0,awayX:0,awayZ:0,
  }));
  private driverCount=0;
  get activeDriverExits(){return this.driverCount}
  driverReactions(){return this.drivers.flatMap(({driver,reaction,vehicle})=>vehicle?[{driver,reaction,vehicle}]:[])}
  /** Co-op guest: the lobby host's puppets stand in for ambient traffic, so none spawns or drives here. */
  ambientOff=false;
  private readonly junctions=new Map<string,TrafficAgent>();
  private readonly signalStops=new Map<Lane,SignalStop>();

  constructor(public graph:RoadGraph){
    for(const lane of graph.lanes){
      const stop=signalStop(lane);
      if(stop)this.signalStops.set(lane,stop);
    }
    for(let i=0;i<=streetBikeSlot;i++)this.cars.push(new Vehicle(i));
    for(let i=0;i<12;i++)this.agents.push({lane:graph.lanes[0],s:0,car:this.cars[i],blockedFor:0,retreat:0,junction:null,retry:0,spawnDelay:0,stopTime:0});
    this.reset(7,33);
  }
  setMotionGuard(guard:MotionGuard){this.motionGuard=guard}
  setDriverStep(step:DriverStep){this.driverStep=step}
  setDriverImpact(step:DriverImpact){this.driverImpact=step}
  setDriverDefense(step:DriverDefense){this.driverDefense=step}
  stolenValueFor(vehicle:Vehicle){return stolenValueFor(vehicle)}
  setReplicaSupport(ground:ReplicaSupport,parking?:ReplicaParking){this.replicaSupport=ground;this.replicaParking=parking}
  registerReplicaParked(vehicle:Vehicle){this.replicaParked.add(vehicle)}
  /** The caller also registers this preallocated slot in cars for all existing world queries. */
  setStreetJobVehicle(vehicle:Vehicle){this.streetJob=vehicle}

  get parkedStreetReceipts(){
    return (this.cars[streetBikeSlot].takenFromStreet?streetBikeReceipt:0)|
      (this.cars[scooterSlot].takenFromStreet?scooterReceipt:0);
  }

  /** Call after resetting traffic and before offering the player's saved ride. */
  restoreParkedStreetReceipts(raw:unknown){
    if(typeof raw!=='number'||!Number.isInteger(raw)||raw<0||raw>(streetBikeReceipt|scooterReceipt))return;
    if(raw&streetBikeReceipt){
      this.cars[streetBikeSlot].takenFromStreet=true;
      this.cars[streetBikeSlot].active=false;
    }
    if(raw&scooterReceipt){
      this.cars[scooterSlot].takenFromStreet=true;
      this.cars[scooterSlot].active=false;
    }
  }

  reset(x:number,z:number){this.rng=new Rng(391);this.junctions.clear();this.theftReservations.clear();for(const c of this.cars){c.active=c.occupied=c.stealReserved=false}for(let i=0;i<this.agents.length;i++)this.spawn(i,x,z);
    this.driverCount=0;
    for(const exit of this.drivers){exit.vehicle=null;exit.driver.impact=undefined;exit.driver.stun=0}
    if(this.graph.replica){
      this.replicaStarterAttempt=-1;
      this.replicaStarters(x,z);
      return;
    }
    this.cars[12].place('Courier',2,33,-Math.PI/2).color=paints[1];this.cars[13].place('Bike',10,27,-Math.PI/2);
    const scooter=streetScooterLocation,bike=streetBikeLocation;
    this.cars[scooterSlot].place('Scooter',scooter.x,scooter.z,scooter.yaw).color=0x67afa3;
    this.cars[streetBikeSlot].place('Bike',bike.x,bike.z,bike.yaw);
  }
  offer(kind:string,x:number,z:number,yaw:number){let c=this.cars[14];for(let i=14;i<20;i++){const a=this.cars[i];if(a.stealReserved)continue;if(!a.active){c=a;break}if(!a.occupied&&(c.occupied||c.stealReserved||Math.hypot(a.x-x,a.z-z)>Math.hypot(c.x-x,c.z-z)))c=a}
    c.place(kind,x,z,yaw).color=paints[this.rng.int(paints.length)];
    if(this.graph.replica)c.bodyHeight=this.replicaSupport?.(x,z)??0;
    return c;
  }

  private replicaStarters(x:number,z:number){
    const revision=this.graph.replicaRevision;
    if(revision===this.replicaStarterAttempt||!this.replicaSupport)return;
    this.replicaStarterAttempt=revision;
    const car=this.cars[12],bike=this.cars[13];
    if(car.active&&bike.active)return;
    const candidates=[...this.graph.replicaRoadsWithin(x,z,30)].filter(l=>l.routable&&!l.closed);
    candidates.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    for(const [vehicle,kind,offset] of [[car,'Courier',0],[bike,'Bike',1.4]] as const){
      if(vehicle.active)continue;
      for(const lane of candidates.slice(0,12)){
        const along=(x-lane.x)*lane.dx+(z-lane.z)*lane.dz+(offset?5:0);
        const s=clamp(along,Math.min(lane.len*.3,3),lane.len*.8);
        const pose=lanePose(lane,s,0);
        pose.x-=lane.dz*offset;pose.z+=lane.dx*offset;
        const y=this.replicaSupport(pose.x,pose.z),hull={...pose,kind,bodyHeight:y??0};
        if(y===undefined||this.replicaParking&&!this.replicaParking(kind,pose.x,y,pose.z,pose.yaw)||
          this.cars.some(other=>other.active&&sweepPassiveVehicle(hull,pose.x,pose.z,pose.yaw,other)<1))continue;
        vehicle.place(kind,pose.x,pose.z,pose.yaw).color=paints[1];vehicle.bodyHeight=y;
        break;
      }
    }
  }
  private spawn(i:number,x:number,z:number){
    const a=this.agents[i],c=a.car;
    this.releaseJunction(a);
    a.spawnDelay=this.graph.replica ? .45+i*.04 : 0;
    for(let attempt=0;attempt<12;attempt++){
      const ang=this.rng.next()*Math.PI*2,dist=42+this.rng.next()*110;
      const p=this.graph.nearest(x+Math.sin(ang)*dist,z+Math.cos(ang)*dist,this.rng);
      if(!p)continue;
      const l=p.lane,inset=l.replica?Math.min(4,l.len*.24):4,s=clamp(p.s,inset,Math.max(inset,l.len-inset)),pose=lanePose(l,s,l.width*.23);
      const kind=types[this.rng.int(4)],paint=paints[this.rng.int(paints.length)];
      const ground=l.replica?this.replicaSupport?.(pose.x,pose.z):0;
      if(ground===undefined||l.replica&&this.replicaParking&&!this.replicaParking(kind,pose.x,ground,pose.z,pose.yaw))continue;
      const hull={...pose,kind,bodyHeight:ground};
      if(this.cars.some(other=>other!==c&&other.active&&sweepPassiveVehicle(hull,pose.x,pose.z,pose.yaw,other)<1))continue;
      a.lane=l;a.s=s;a.blockedFor=a.retreat=a.retry=a.stopTime=0;
      c.place(kind,pose.x,pose.z,pose.yaw).color=paint;
      c.bodyHeight=ground;
      c.traffic=true;c.speed=l.limit*.52;
      return;
    }
    c.active=false;a.lane=undefined;
  }
  stage(i:number,l:Lane,s:number){
    const a=this.agents[i],c=a.car;a.lane=l;a.s=s;a.blockedFor=a.retreat=a.retry=a.stopTime=0;
    this.releaseJunction(a);
    const p=lanePose(l,s,l.width*.23);
    c.place(types[i%types.length],p.x,p.z,p.yaw).color=paints[i%paints.length];
    c.traffic=true;c.speed=l.limit*.48;
  }
  terminalTraffic(){return this.agents.filter(a=>a.car.active&&a.car.traffic&&!a.lane?.routable).length}

  private releaseJunction(a:TrafficAgent){
    if(a.junction&&this.junctions.get(a.junction.to)===a)this.junctions.delete(a.junction.to);
    a.junction=null;
  }
  private stopLine(a:TrafficAgent,nsGreen:boolean,dt:number){
    const l=a.lane!,c=a.car;
    const signal=l.replica?l.control:this.signalStops.get(l);
    const position=signal?.position??Math.max(0,l.len-Math.min(l.replica?l.len*.25:Infinity,Math.max(junctionClearance,l.width*.62)));
    const remaining=position-a.s;
    const stopSign=l.control?.kind==='stop';
    if(stopSign&&remaining<.4&&c.speed<.25)a.stopTime+=dt;
    const red=!!signal&&remaining>=-.15&&(stopSign?a.stopTime<.38:signal.northSouth!==nsGreen);
    if(l.replica&&!this.graph.hasNext(l))return Math.max(position,l.len-Math.min(1,l.len*.15));
    a.retry=Math.max(0,a.retry-dt);
    if(a.junction===l){
      if(!red&&(a.blockedFor<2||remaining<1))return l.len;
      // A car stopped before it enters can give the reservation back.
      this.releaseJunction(a);
      if(!red)a.retry=.75;
    }
    if(a.junction){
      const exit=a.junction;
      const x=exit.x+exit.dx*exit.len,z=exit.z+exit.dz*exit.len;
      if(Math.hypot(c.x-x,c.z-z)>Math.max(7.5,exit.width*.48,l.width*.48))this.releaseJunction(a);
    }
    if(!red&&!a.junction&&!a.retry){
      const owner=this.junctions.get(l.to);
      // A car already in front on this approach must be able to clear the lane.
      if(!owner||owner.lane===l&&a.s>owner.s&&remaining<=1.2){
        if(remaining<=1.2){
          if(owner)owner.junction=null;
          a.junction=l;
          this.junctions.set(l.to,a);
        }
        return l.len;
      }
    }
    return position;
  }

  private worldFraction(c:Vehicle,toX:number,toZ:number,toYaw:number,ground:number|undefined){
    if(this.graph.replica&&this.replicaSupport&&ground===undefined)return 0;
    if(!this.motionGuard||c.x===toX&&c.z===toZ)return 1;
    const fraction=this.motionGuard(c,c.x,c.z,toX,toZ,toYaw,ground,c.bodyHeight+supportRange);
    return Number.isFinite(fraction)?clamp(fraction,0,1):0;
  }

  private supportNear(c:Vehicle,x:number,z:number){
    const y=this.replicaSupport?.(x,z,c.bodyHeight+supportRange);
    return y!==undefined&&Math.abs(y-c.bodyHeight)<=supportRange?y:undefined;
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
    const supported=this.graph.replica&&this.replicaSupport;
    const endX=c.x+(toX-c.x)*fraction,endZ=c.z+(toZ-c.z)*fraction;
    const ground=supported?this.supportNear(c,endX,endZ):undefined;
    const wall=this.worldFraction(c,endX,endZ,c.yaw+angleDelta(c.yaw,toYaw)*fraction,ground);
    if(wall<1){fraction*=wall;blocker=undefined}
    if(fraction>.14)a.blockedFor=0;
    else a.blockedFor+=dt;
    const otherAgent=blocker?.traffic?this.agents[blocker.id]:undefined;
    // Keep junction priority stable until the crossing vehicle goes. Only the
    // yielding vehicle backs up, and it must have a clear swept path behind it.
    if(a.blockedFor>.8&&blocker&&otherAgent&&otherAgent.lane!==a.lane&&blocker.id<c.id)a.retreat=1.6;
    if(a.retreat>0){
      const back=Math.min(a.retreat,1.5*dt),bx=c.x-Math.sin(c.yaw)*back,bz=c.z-Math.cos(c.yaw)*back;
      const retreatGround=supported?this.supportNear(c,bx,bz):undefined;
      let retreat=this.worldFraction(c,bx,bz,c.yaw,retreatGround);
      for(const other of this.cars)if(retreat&&c!==other&&other.active){
        retreat=sweepPassiveVehicle(c,bx,bz,c.yaw,other,retreat);
      }
      if(retreat){
        c.x+=(bx-c.x)*retreat;c.z+=(bz-c.z)*retreat;
        if(a.lane?.replica)c.bodyHeight=(retreat===1?retreatGround:this.supportNear(c,c.x,c.z))??c.bodyHeight;
        c.odometer+=back*retreat;a.s=Math.max(0,a.s-back*retreat);
        a.retreat-=back*retreat;a.blockedFor=0;
        c.vx=-Math.sin(c.yaw)*back*retreat/dt;c.vz=-Math.cos(c.yaw)*back*retreat/dt;
        return 0;
      }
      a.retreat=0;
    }
    c.x+=(toX-c.x)*fraction;c.z+=(toZ-c.z)*fraction;
    // Reuse the guard's support when the swept endpoint is accepted. A wall
    // hit can change that endpoint, so its clipped position gets a fresh ray.
    if(a.lane?.replica)c.bodyHeight=(wall===1?ground:this.supportNear(c,c.x,c.z))??c.bodyHeight;
    c.yaw+=angleDelta(c.yaw,toYaw)*fraction;
    c.vx*=fraction;c.vz*=fraction;
    return fraction;
  }

  update(dt:number,x:number,z:number,t:number){
    if(this.driverCount)this.updateDrivers(dt,x,z);
    if(this.graph.replica)this.replicaStarters(x,z);
    const nsGreen=northSouthSignalGreen(t);
    for(let i=0;i<this.agents.length;i++){const a=this.agents[i],c=a.car;if(c.occupied||c.stealReserved){this.releaseJunction(a);continue}
      if(this.ambientOff&&(c.traffic||!c.active)){this.releaseJunction(a);if(c.traffic){c.active=false;c.speed=c.vx=c.vz=0}continue}
      if(this.graph.replica&&c.active&&!c.traffic){this.releaseJunction(a);continue}
      if(!c.active||!a.lane||a.lane.replica?.resident===false||Math.hypot(c.x-x,c.z-z)>260){
        if(this.graph.replica){c.active=false;a.spawnDelay=Math.max(0,a.spawnDelay-dt);if(a.spawnDelay>0)continue}
        this.spawn(i,x,z);continue;
      }
      if(!c.traffic){this.releaseJunction(a);continue}
      if(a.lane.closed){this.spawn(i,x,z);continue}
      let l=a.lane;let target=Math.min(33,l.limit)*(.66+(i%4)*.07);
      const stop=this.stopLine(a,nsGreen,dt);
      if(stop<l.len)target=Math.min(target,Math.sqrt(Math.max(0,stop-a.s)*7));
      for(let j=0;j<this.cars.length;j++){const other=this.cars[j];if(c===other||!other.active)continue;const dx=other.x-c.x,dz=other.z-c.z,ahead=dx*l.dx+dz*l.dz;
        if(other.traffic&&this.agents[j]?.lane!==l)continue;
        if(ahead>0&&ahead<22&&Math.abs(dx*l.dz-dz*l.dx)<2.35)target=Math.min(target,Math.max(0,(ahead-5.3)*.84))}
      c.braking=target<c.speed-.35||stop<l.len&&stop-a.s<.5;
      c.speed+=clamp(target-c.speed,-12*dt,3.8*dt);
      const progress=stop<l.len?Math.min(c.speed*dt,Math.max(0,stop-a.s)):c.speed*dt;
      a.s+=progress;
      if(a.s>=l.len){
        const next=this.graph.next(l,this.rng,true);
        if(next){a.s=Math.min(a.s-l.len,next.len);l=a.lane=next;a.stopTime=0}
        else{a.s=l.len;c.braking=true;c.speed=c.vx=c.vz=0;continue}
      }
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

  /** Lent starter rides and vehicles issued by the fleet or story keep their normal enter action. */
  isStreetVehicle(vehicle:Vehicle){
    if(this.graph.replica&&(vehicle.kind==='Plane'||vehicle.police||vehicle.traffic||this.replicaParked.has(vehicle)))return true;
    return !vehicle.police&&(vehicle===this.streetJob||vehicle===this.cars[scooterSlot]||vehicle===this.cars[streetBikeSlot]||
      this.agents[vehicle.id]?.car===vehicle&&vehicle.traffic);
  }

  approach(x:number,z:number,allowStreet:StreetFilter=true):TrafficSeat|null{
    let best:TrafficSeat|null=null,nearest=(this.graph.replica?6.8:5.2)**2;
    for(const vehicle of this.cars){
      if(!vehicle.active||vehicle.occupied||vehicle.stealReserved||vehicle.police&&!this.graph.replica)continue;
      const range=(vehicle.x-x)**2+(vehicle.z-z)**2;
      if(range>=nearest)continue;
      const taking=this.isStreetVehicle(vehicle)&&!vehicle.takenFromStreet;
      if(!taking&&range>=5.2**2)continue;
      if(taking&&(!allowStreet||!(this.graph.replica?this.canApproachStreet(vehicle,range):this.atStreetSeat(vehicle,x,z))||
        typeof allowStreet==='function'&&!allowStreet(vehicle)))continue;
      nearest=range;
      best={vehicle,taking,label:this.seatLabel(vehicle,taking)};
    }
    return best;
  }

  takeSeat(vehicle:Vehicle,x:number,z:number,t:number):TrafficSeatResult|null{
    if(!vehicle.active||vehicle.occupied||vehicle.stealReserved||vehicle.police&&!this.graph.replica||
      (vehicle.x-x)**2+(vehicle.z-z)**2>=5.2**2||!this.cars.includes(vehicle))return null;
    const taking=this.isStreetVehicle(vehicle)&&!vehicle.takenFromStreet;
    const label=this.seatLabel(vehicle,taking);
    if(!taking)return {vehicle,taking,label,stolenValue:0};
    if(!this.atStreetSeat(vehicle,x,z))return null;
    const type=vehicle.scooter?'Scooter':vehicle.kind;
    const value=stolenValueFor(vehicle);
    const driver=vehicle.traffic&&type!=='Bike'&&type!=='Scooter';
    vehicle.takenFromStreet=true;
    if(vehicle.traffic){
      const agent=this.agents[vehicle.id];
      if(agent?.car===vehicle)this.releaseJunction(agent);
      vehicle.traffic=false;
    }
    vehicle.speed=vehicle.vx=vehicle.vz=0;
    let witness:DriverWitness|undefined;
    if(driver){
      vehicle.beginDriverExit(t);
      witness=this.startDriverExit(vehicle);
    }
    return {vehicle,taking,label,stolenValue:value,witness};
  }

  private canApproachStreet(vehicle:Vehicle,distanceSquared:number){
    return distanceSquared<(vehicle.kind==='Plane'||vehicle.kind==='Bus'?6.8:4.4)**2 &&
      !vehicle.airborne && Math.abs(vehicle.speed)<=canTakeMovingAt && vehicle.vx**2+vehicle.vz**2<=canTakeMovingAt**2;
  }

  private streetMotion(vehicle:Vehicle){return Math.max(Math.abs(vehicle.speed),Math.hypot(vehicle.vx,vehicle.vz))}

  private occupancy(vehicle:Vehicle){
    if(vehicle.streetOccupants!==undefined)return Math.min(5,Math.max(0,Math.trunc(vehicle.streetOccupants)||0));
    if(!vehicle.police&&!vehicle.traffic)return 0;
    return vehicle.police?1:trafficOccupants(vehicle.kind,vehicle.id);
  }

  /** Compute the exterior walking route only on a real attempt. The HUD uses the cheap distance check. */
  planStreetTake(vehicle:Vehicle,x:number,z:number,stand?:StreetTakeStand,leg?:StreetTakeLeg):StreetTakePlan|null{
    const distance=(vehicle.x-x)**2+(vehicle.z-z)**2;
    if(!this.graph.replica||!vehicle.active||vehicle.occupied||vehicle.stealReserved||vehicle.takenFromStreet||
      !this.canApproachStreet(vehicle,distance))return null;
    return streetTakeRoute(vehicle,x,z,this.occupancy(vehicle),this.streetMotion(vehicle),stand,leg);
  }

  findStreetTake(x:number,z:number,allow:StreetFilter=true,stand?:StreetTakeStand,leg?:StreetTakeLeg){
    let best:StreetTakePlan|null=null,nearest=Infinity;
    if(!allow)return best;
    for(const vehicle of this.cars){
      const range=(vehicle.x-x)**2+(vehicle.z-z)**2;
      if(range>=nearest||!vehicle.active||!this.isStreetVehicle(vehicle)||!this.canApproachStreet(vehicle,range)||
        typeof allow==='function'&&!allow(vehicle))continue;
      const plan=this.planStreetTake(vehicle,x,z,stand,leg);
      if(plan){best=plan;nearest=range}
    }
    return best;
  }

  private matchesTheftFrame(plan:StreetTakePlan){
    const {vehicle,frame}=plan;
    return vehicle.active&&!vehicle.occupied&&!vehicle.airborne&&!vehicle.takenFromStreet&&
      vehicle.placementGeneration===frame.generation&&Math.hypot(vehicle.x-frame.x,vehicle.z-frame.z)<.24&&
      Math.abs(angleDelta(vehicle.yaw,frame.yaw))<.12;
  }

  reserveStreetTake(plan:StreetTakePlan){
    const {vehicle}=plan;
    if(!this.matchesTheftFrame(plan)||vehicle.stealReserved||!this.isStreetVehicle(vehicle)||!this.cars.includes(vehicle)||
      !this.canApproachStreet(vehicle,0))return false;
    this.theftReservations.set(vehicle,{plan,generation:vehicle.placementGeneration,speed:vehicle.speed,vx:vehicle.vx,vz:vehicle.vz,
      braking:vehicle.braking,opened:false});
    vehicle.stealReserved=vehicle.braking=true;
    vehicle.speed=vehicle.vx=vehicle.vz=0;
    return true;
  }

  private theftReservation(plan:StreetTakePlan){
    const slot=this.theftReservations.get(plan.vehicle);
    if(slot?.plan===plan&&slot.generation===plan.vehicle.placementGeneration&&plan.vehicle.stealReserved)return slot;
  }

  cancelStreetTake(plan:StreetTakePlan){
    const {vehicle}=plan,slot=this.theftReservations.get(vehicle);
    if(slot?.plan!==plan)return;
    this.theftReservations.delete(vehicle);
    if(slot.generation!==vehicle.placementGeneration||!vehicle.stealReserved)return;
    vehicle.stealReserved=false;
    if(this.matchesTheftFrame(plan)){
      vehicle.speed=slot.speed;vehicle.vx=slot.vx;vehicle.vz=slot.vz;vehicle.braking=slot.braking;
    }
    vehicle.clearDriverExit();
  }

  openStreetTake(plan:StreetTakePlan,time:number){
    const slot=this.theftReservation(plan);
    if(!slot||!this.matchesTheftFrame(plan))return false;
    if(!slot.opened){slot.opened=true;plan.vehicle.beginDriverExit(time,plan.side)}
    return true;
  }

  commitStreetTake(plan:StreetTakePlan,x:number,z:number,time:number):TrafficSeatResult|null{
    const {vehicle}=plan,slot=this.theftReservation(plan);
    if(!slot||!this.matchesTheftFrame(plan)||Math.hypot(x-plan.door.x,z-plan.door.z)>.74){this.cancelStreetTake(plan);return null}
    if(!slot.opened)this.openStreetTake(plan,time);
    this.theftReservations.delete(vehicle);
    vehicle.stealReserved=vehicle.braking=false;
    return this.completeStreetTake(plan);
  }

  /** A lobby-authorized ghost is only materialized locally after competing claims have been rejected. */
  commitAdoptedStreetTake(plan:StreetTakePlan,vehicle:Vehicle,time:number):TrafficSeatResult|null{
    if(vehicle===plan.vehicle||vehicle.kind!==plan.vehicle.kind||vehicle.scooter!==plan.vehicle.scooter||
      vehicle.stealReserved||!this.cars.includes(vehicle))return null;
    const adopted={...plan,vehicle,frame:{...plan.frame,generation:vehicle.placementGeneration}};
    if(!this.matchesTheftFrame(adopted))return null;
    vehicle.beginDriverExit(time,plan.side);
    return this.completeStreetTake(adopted);
  }

  private completeStreetTake(plan:StreetTakePlan):TrafficSeatResult{
    const {vehicle}=plan;
    const label=this.seatLabel(vehicle,true),stolenValue=stolenValueFor(vehicle);
    const agent=this.agents[vehicle.id];
    if(agent?.car===vehicle)this.releaseJunction(agent);
    vehicle.traffic=false;
    vehicle.speed=vehicle.vx=vehicle.vz=0;
    vehicle.takenFromStreet=true;
    vehicle.streetOccupants=0;
    let witness:DriverWitness|undefined,ejected=0;
    if(plan.occupied){
      witness=this.startDriverExit(vehicle,plan.exit,plan.side,true,0,plan.police);
      ejected++;
      for(const passenger of plan.passengers){this.startDriverExit(vehicle,passenger,passenger.side,true,ejected);ejected++}
    }
    return {vehicle,taking:true,label,stolenValue,witness,ejected};
  }

  private atStreetSeat(vehicle:Vehicle,x:number,z:number){
    if(Math.abs(vehicle.speed)>canTakeMovingAt||vehicle.vx**2+vehicle.vz**2>canTakeMovingAt**2)return false;
    const dx=x-vehicle.x,dz=z-vehicle.z;
    if(vehicle.kind==='Bike')return dx**2+dz**2<=2.35**2;
    if(!vehicle.traffic)return dx**2+dz**2<=3.55**2;
    const sin=Math.sin(vehicle.yaw),cos=Math.cos(vehicle.yaw);
    const across=dx*cos-dz*sin,along=dx*sin+dz*cos;
    const width=(bodyStyles[vehicle.kind as keyof typeof bodyStyles]??bodyStyles.Courier).width;
    return across<=-width*.31&&across>=-width*.5-1.28&&Math.abs(along-.12)<1.34;
  }

  private seatLabel(vehicle:Vehicle,taking:boolean){
    if(vehicle.kind==='Plane')return taking?'Take plane':'Board plane';
    if(vehicle.scooter)return taking?'Take electric scooter':'Mount electric scooter';
    if(vehicle.kind==='Bike')return taking?'Take trail bike':'Mount trail bike';
    return taking?(vehicle.traffic?'Open driver door':`Take ${vehicle.kind}`):`Enter ${vehicle.kind}`;
  }

  private startDriverExit(vehicle:Vehicle,point?:StreetTakePoint,side:-1|1=-1,staged=false,index=0,police=false){
    const exit=this.drivers.find(exit=>!exit.vehicle)??this.drivers.reduce((a,b)=>a.time>b.time?a:b);
    if(!exit.vehicle)this.driverCount++;
    exit.vehicle=vehicle;
    exit.time=0;
    const sin=Math.sin(vehicle.yaw),cos=Math.cos(vehicle.yaw);
    exit.awayX=side*cos;exit.awayZ=-side*sin;
    const actor=exit.driver;
    if(staged)actor.variant=(vehicle.id+index)%7;
    actor.x=point?.x??vehicle.x+exit.awayX*1.34+sin*.13;
    actor.z=point?.z??vehicle.z+exit.awayZ*1.34+cos*.13;
    actor.y=point?.y??vehicle.bodyHeight;
    actor.yaw=Math.atan2(exit.awayX,exit.awayZ);
    actor.life=actor.pace=actor.stride=actor.stun=actor.streetFall=actor.streetWard=0;
    actor.streetDizzy=actor.crouch=false;
    actor.cop=police;
    actor.impact=undefined;
    exit.reaction=staged?(police?'defend':(['flee','cower','defend'] as const)[(actor.variant+index)%3]):undefined;
    exit.strikePending=staged && index===0;
    exit.defenseCooldown=0;
    if(staged)return index===0?{id:`driver-${vehicle.id}-${vehicle.placementGeneration}`,kind:'owner' as const,
      name:police?'Officer':vehicle.kind==='Plane'?'Pilot':vehicle.kind==='Bike'?'Rider':'Driver',x:actor.x,z:actor.z}:undefined;
    if(vehicle.id%3!==0)return {id:`driver-${vehicle.id}`,kind:'owner' as const,name:'Driver',x:actor.x,z:actor.z};
  }

  private updateDrivers(dt:number,playerX:number,playerZ:number){
    if(dt<=0||!this.driverCount)return;
    for(const exit of this.drivers){
      if(!exit.vehicle)continue;
      exit.time+=dt;
      if(exit.time>=driverExitDuration+(exit.reaction?4:0)){
        exit.vehicle=null;
        exit.driver.impact=undefined;exit.driver.stun=0;
        this.driverCount--;
        continue;
      }
      const actor=exit.driver;
      if(exit.strikePending&&exit.time>=.13){
        exit.strikePending=false;
        this.driverImpact?.(actor,exit.awayX,exit.awayZ,exit.vehicle);
        if(!actor.impact)actor.stun=Math.max(actor.stun,1.1);
      }
      if(actor.impact||actor.stun>0){
        actor.stun=Math.max(0,actor.stun-dt);
        const motion=actor.impact as {advance?(ped:Ped,dt:number):void}|undefined;
        motion?.advance?.(actor,dt);
        actor.life+=dt;
        continue;
      }
      const reacting=exit.time>3.4;
      const close=reacting&&exit.reaction==='defend'&&!exit.vehicle.occupied;
      const distance=close?Math.hypot(playerX-actor.x,playerZ-actor.z):Infinity;
      const defending=close&&distance<3.4;
      const pace=defending?(distance>1.1?1.6:0):exit.time<.43?1.55:reacting&&exit.reaction!=='flee'&&exit.reaction!==undefined?0:3.75;
      actor.crouch=reacting&&exit.reaction==='cower';
      actor.streetWard=reacting&&exit.reaction==='defend'?1:0;
      if(actor.streetWard)actor.yaw=Math.atan2(-exit.awayX,-exit.awayZ);
      if(defending){
        actor.yaw=Math.atan2(playerX-actor.x,playerZ-actor.z);
        exit.defenseCooldown=Math.max(0,(exit.defenseCooldown??0)-dt);
        if(distance<=1.25&&!exit.defenseCooldown){exit.defenseCooldown=1.3;this.driverDefense?.(actor,exit.vehicle)}
      }
      const dx=defending?Math.sin(actor.yaw):exit.awayX,dz=defending?Math.cos(actor.yaw):exit.awayZ;
      const x=actor.x+dx*dt*pace,z=actor.z+dz*dt*pace;
      const step=this.driverStep?.(actor,x,z,exit.vehicle)??{x,z};
      actor.animate(dt,Math.hypot(step.x-actor.x,step.z-actor.z)/dt);
      actor.x=step.x;actor.z=step.z;actor.y=step.y??actor.y;
    }
  }

  drawDrivers(models:Models,visible:(x:number,z:number)=>boolean){
    if(!this.driverCount)return;
    for(const exit of this.drivers){
      if(!exit.vehicle||!visible(exit.driver.x,exit.driver.z)||
        models.remaining('box')<84||models.remaining('round')<48)continue;
      const actor=exit.driver,stumble=Math.max(0,1-exit.time/.55);
      actor.draw(models,{x:actor.x,y:actor.y,z:actor.z,yaw:actor.yaw,
        roll:Math.sin(exit.time*18)*stumble*.27,pitch:-stumble*.15});
    }
  }
}
