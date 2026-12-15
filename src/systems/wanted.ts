import {Cop} from '../entities/cop';
import {sweepPassiveVehicle} from '../entities/passiveVehicleSweep';
import {Vehicle} from '../entities/vehicle';
import type {Ped} from '../entities/ped';
import {SpatialHash} from '../core/spatial';
import {angleDelta, clamp} from '../core/time';
import {insidePursuitExtent} from './pursuitExtent';
import {pursuitDifficulties, pursuitTuning, type PursuitDifficulty} from './pursuitConfig';
import {ARREST_LIMIT, HOLD_SPEED, arrestPhase, patrolSpeed, sirenLevel, stepArrest, type ArrestPhase} from './wantedPressure';

type MotionGuard=(vehicle:Vehicle,fromX:number,fromZ:number,toX:number,toZ:number,toYaw:number)=>number;
type SightGuard=(x:number,z:number,riding:boolean,observerX:number,observerZ:number,observerOnFoot:boolean)=>boolean;
type InterceptorKind='Patrol'|'Sprint';
type PatrolKind=InterceptorKind|'Wagon';
type SpawnSupport=(x:number,z:number,yaw:number,kind:PatrolKind)=>number|null;
type Point={x:number;z:number};
type LastKnown=Point&{yaw:number;speed:number;riding?:boolean};
type DispatchLocation=Point&{yaw?:number;speed?:number;riding?:boolean};
type PursuitRoute=(x:number,z:number,yaw:number,targetX:number,targetZ:number)=>Point|null;
type OfficerMotion=(ped:Ped,x:number,z:number,vehicle:Vehicle)=>Point&{y?:number};
type Roadblock=Point&{yaw:number;width:number};
type Support={illuminated:boolean;pinned:boolean;groundSight?:boolean;airborne?:boolean;roadblock?:Readonly<Roadblock>|null};
type UnitPlan={route:Point|null;routeIn:number;spawnIn:number;blockedFor:number;avoidFor:number};
type Screen={site:Readonly<Roadblock>;index:number;post:Point&{yaw:number}};
type PursuitState={status:'tracking'|'searching';visible:boolean;cooldown:number;secondsRemaining:number;lastKnown:LastKnown|null};
export type PursuitSave={lastKnown:LastKnown|null;clearTime:number};
const spawnOffsets=[Math.PI/2,-Math.PI/2,0,Math.PI,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4];
const spawnDistances=[1.5,3,5,8,12];
const widenedSpawnDistances=[18,26,36,48];
const pursuitSides=[0,-1,1,0,-1,1];

export class Wanted {
  stars=0;clearTime=0;arrest=0;grace=0;units:Cop[]=[];
  surrounded=0;escaping=false;freeTime=0;siren=0;
  private regional=false;
  private advanced=false;
  private difficulty:PursuitDifficulty='standard';
  private heat=0;
  private sinceOffense=0;
  private interceptorKind:InterceptorKind='Sprint';
  private sightIn=0;
  private hasSight=false;
  private lastKnown:LastKnown|null=null;
  private readonly plans:UnitPlan[]=[];
  private readonly retiredPatrols:Vehicle[]=[];
  private motionGuard?:MotionGuard;
  private spawnSupport?:SpawnSupport;
  private sightGuard?:SightGuard;
  private route?:PursuitRoute;
  private officerMotion?:OfficerMotion;
  private screen:Screen|null=null;
  private screenRetry=0;
  constructor(private readonly cars:Vehicle[],private grid:SpatialHash){for(let i=20;i<23;i++)this.addUnit(cars[i])}
  setMotionGuard(guard:MotionGuard,spawnSupport?:SpawnSupport,sightGuard?:SightGuard){
    this.motionGuard=guard;this.spawnSupport=spawnSupport;this.sightGuard=sightGuard;
  }
  setDifficulty(difficulty:PursuitDifficulty){this.difficulty=difficulty}
  setInterceptorKind(kind:InterceptorKind){this.interceptorKind=kind}
  setPursuitRoute(route?:PursuitRoute,walk?:OfficerMotion){this.route=route;this.officerMotion=walk}
  /** Reserve the remaining three cruisers before shared render pools are sized. */
  prepareResponseSlots(){this.ensureUnits(pursuitTuning.unitCount[6])}
  /** A stolen cruiser becomes the player's ride while its response slot gets a fresh car. */
  releasePatrol(vehicle:Vehicle){
    const index=this.units.findIndex(unit=>unit.car===vehicle);
    if(index<0)return false;
    const reusable=this.retiredPatrols.findIndex(car=>!car.active);
    const recycled=reusable>=0?reusable:this.retiredPatrols.length>=this.units.length?0:-1;
    const replacement=recycled>=0?this.retiredPatrols.splice(recycled,1)[0]:new Vehicle(this.cars.length);
    if(recycled<0)this.cars.push(replacement);
    replacement.active=replacement.occupied=replacement.police=false;
    const unit=this.units[index];
    unit.car=replacement;
    unit.clear();
    vehicle.police=false;
    this.retiredPatrols.push(vehicle);
    const plan=this.plans[index];
    plan.route=null;plan.routeIn=plan.spawnIn=plan.blockedFor=plan.avoidFor=0;
    if(this.screen?.index===index){this.screen=null;this.screenRetry=0}
    return true;
  }
  get captureProgress(){return Math.min(1,this.arrest/ARREST_LIMIT)}
  get nearestSiren(){return this.siren}
  get hasRegionalPressure(){return this.regional}
  get phase():ArrestPhase{return arrestPhase(this.arrest,this.surrounded,this.stars)}
  get tracksSuspect(){return this.advanced&&this.hasSight}
  get lastReported():Readonly<LastKnown>|null{return this.lastKnown}
  get roadblockCruiser(){return this.screen?this.units[this.screen.index].car:null}
  get pursuit():Readonly<PursuitState>|null{
    if(!this.advanced||!this.stars)return null;
    const cooldown=this.cooldown;
    return {status:this.hasSight?'tracking':'searching',visible:this.hasSight,cooldown,
      secondsRemaining:Math.max(0,cooldown-this.clearTime),lastKnown:this.lastKnown};
  }
  set(n:number){this.resetPursuit();this.regional=false;this.applyLevel(n)}
  setRegionalPressure(n:number){this.resetPursuit();this.regional=Number.isFinite(n)&&n>0;this.applyLevel(this.regional?Math.trunc(n):0)}
  /** A timed witness report carries the site of the reported incident. */
  restorePursuit(stars:number,observedAt?:DispatchLocation){
    if(!Number.isFinite(stars)||stars<=0)return;
    const level=Math.max(this.stars,Math.min(6,Math.trunc(stars)));
    if(!level)return;
    const starting=!this.advanced;
    this.regional=this.advanced=true;
    if(starting||level!==this.stars)this.applyLevel(level);
    if(observedAt)this.dispatchAt(observedAt);
  }
  savePursuit():PursuitSave|null{
    if(!this.advanced||!this.stars)return null;
    return {lastKnown:this.lastKnown&&{...this.lastKnown},clearTime:this.clearTime};
  }
  loadPursuit(stars:number,raw:unknown,fallback?:DispatchLocation){
    this.set(0);
    const save=raw&&typeof raw==='object'?raw as Partial<Record<keyof PursuitSave,unknown>>:null;
    const at=save?.lastKnown;
    const point=at&&typeof at==='object'?at as Partial<Record<keyof LastKnown,unknown>>:null;
    const {x,z,yaw,speed,riding}=point??{};
    const known=typeof x==='number'&&typeof z==='number'&&insidePursuitExtent(x,z)?{
        x,z,yaw:typeof yaw==='number'&&Number.isFinite(yaw)?angleDelta(0,yaw):0,
        speed:typeof speed==='number'&&Number.isFinite(speed)?clamp(speed,-70,70):0,
        riding:typeof riding==='boolean'?riding:undefined,
      }:fallback;
    this.restorePursuit(stars,known);
    if(this.stars&&typeof save?.clearTime==='number'&&Number.isFinite(save.clearTime)){
      this.clearTime=clamp(save.clearTime,0,this.cooldown);
    }
  }
  /** Directly observed conduct adds pressure independent of the legacy crime cooldown. */
  recordOffense(heat:number,instant=false,observedAt?:DispatchLocation){
    if(!Number.isFinite(heat)||heat<=0)return false;
    const incoming=heat*pursuitDifficulties[this.difficulty].heat;
    this.sinceOffense=0;
    this.heat=Math.min(6*pursuitTuning.heatPerStar,this.heat+incoming);
    if(instant)this.heat=Math.max(pursuitTuning.heatPerStar,this.heat);
    const growth=Math.floor(this.heat/pursuitTuning.heatPerStar);
    this.heat-=growth*pursuitTuning.heatPerStar;
    if(!growth&&!this.stars)return false;
    const previous=this.stars;
    this.restorePursuit(previous+growth,observedAt);
    return this.stars>previous;
  }
  /** A change of ride only helps if officers have already lost visual contact. */
  hideIdentity(){
    if(!this.advanced||!this.stars||this.hasSight)return false;
    this.clearTime=Math.max(this.clearTime,this.cooldown-pursuitTuning.forgetVehicleSeconds);
    this.heat=0;
    return true;
  }
  witnesses(x:number,z:number,riding=false){
    const level=Math.max(1,this.stars);
    for(const unit of this.units)if((unit.car.active&&unit.car.police&&!unit.car.occupied||unit.ped.active)&&this.inSight(unit,x,z,riding,level))return true;
    return false;
  }
  private get cooldown(){return pursuitTuning.cooldown[this.stars]*pursuitDifficulties[this.difficulty].cooldown}
  private addUnit(car:Vehicle){
    this.units.push(new Cop(car));
    this.plans.push({route:null,routeIn:0,spawnIn:0,blockedFor:0,avoidFor:0});
  }
  private ensureUnits(count:number){while(this.units.length<count){const car=new Vehicle(this.cars.length);this.cars.push(car);this.addUnit(car)}}
  private dispatchAt({x,z,yaw=0,speed=0,riding}:DispatchLocation){
    if(!Number.isFinite(x)||!Number.isFinite(z))return;
    this.lastKnown={x,z,yaw:Number.isFinite(yaw)?yaw:0,speed:Number.isFinite(speed)?speed:0,riding};
    this.clearTime=0;
  }
  private resetPursuit(){
    this.advanced=this.hasSight=false;this.heat=this.sightIn=this.sinceOffense=0;this.lastKnown=null;
    this.screen=null;this.screenRetry=0;
    for(const plan of this.plans){plan.route=null;plan.routeIn=plan.spawnIn=plan.blockedFor=plan.avoidFor=0}
  }
  private applyLevel(n:number){this.stars=Math.min(this.regional?6:3,Math.max(0,n));this.clearTime=0;this.arrest=0;this.freeTime=0;this.surrounded=0;this.escaping=false;this.siren=0;if(!n){this.regional=false;for(const c of this.units)c.clear()}}
  crime(){if(this.grace<=0){if(this.advanced)this.recordOffense(pursuitTuning.heatPerStar,true);else this.applyLevel(this.stars+1);this.grace=4.5}}
  private captureGuard?:(observerY:number)=>boolean;
  setCaptureGuard(guard:(observerY:number)=>boolean){this.captureGuard=guard}
  update(dt:number,x:number,z:number,yaw:number,speed:number,riding:boolean,interior:boolean,support?:Support){
    this.grace=Math.max(0,this.grace-dt);
    if(!this.stars){
      if(this.heat>0){this.sinceOffense+=dt;if(this.sinceOffense>16)this.heat=Math.max(0,this.heat-dt*.08)}
      return this.calm();
    }
    if(this.advanced)return this.updatePursuit(dt,x,z,yaw,speed,riding,interior,support);
    const activeSupport=this.regional&&this.stars>=4&&!interior?support:undefined;
    let seen=!!activeSupport?.illuminated,held=activeSupport?.pinned&&!riding?1:0,near=Infinity;
    for(let i=0;i<this.units.length;i++){
      const u=this.units[i],c=u.car,p=u.ped;
      if(c.stealReserved)continue;
      if(i>=this.stars){if(c.police)u.clear();continue}
      if(interior)continue;
      if(!c.active&&!p.active&&!this.spawnPatrol(c,i,x,z,yaw))continue;
      if(c.occupied&&!p.active){u.foot=true;p.active=true;p.x=c.x+2;p.z=c.z;c.streetOccupants=0}
      const d=Math.hypot((u.foot?p.x:c.x)-x,(u.foot?p.z:c.z)-z);
      if(d<near)near=d;
      const observerX=u.foot?p.x:c.x,observerZ=u.foot?p.z:c.z;
      if(!seen&&d<92&&!this.grid.occluded(x,z,observerX,observerZ)&&
        !this.sightGuard?.(x,z,riding,observerX,observerZ,u.foot))seen=true;
      if(!u.foot&&!riding&&d<12){u.foot=true;p.active=true;p.x=c.x+1.55;p.z=c.z;c.speed=0;c.vx=c.vz=0;c.streetOccupants=0}
      if(u.foot){
        if(d>28&&riding&&!c.occupied){p.active=false;u.foot=false;c.streetOccupants=1;continue}
        p.yaw+=angleDelta(p.yaw,Math.atan2(x-p.x,z-p.z))*dt*9;const sp=d>1?4.8:0,pq=this.grid.resolve(p.x+Math.sin(p.yaw)*dt*sp,p.z+Math.cos(p.yaw)*dt*sp,.32);p.x=pq.x;p.z=pq.z;p.animate(dt,sp);
      }else if(!c.occupied&&support?.airborne)this.steerAirCordon(c,x,z,dt);
      else if(!c.occupied){
        const shift=i===1?2.5:i===2?-2.5:0,lead=i?Math.min(8,Math.abs(speed)*.45):0;
        this.steerPatrol(c,x+Math.sin(yaw)*lead+Math.cos(yaw)*shift,z+Math.cos(yaw)*lead-Math.sin(yaw)*shift,patrolSpeed(d,speed,this.stars===1&&riding),dt);
      }
      if(d<(riding?4.1:2.2)&&Math.abs(speed)<HOLD_SPEED&&this.captureGuard?.(u.foot?p.y:c.bodyHeight)!==false)held++;
    }
    this.surrounded=held;this.siren=sirenLevel(near);
    const step=stepArrest({arrest:this.arrest,free:this.freeTime},held,speed,dt);
    this.arrest=step.arrest;this.freeTime=step.free;this.escaping=step.escaping;
    this.clearTime=seen?0:this.clearTime+dt;
    if(this.clearTime>10&&!held)this.applyLevel(this.stars-1);
    return step.captured;
  }
  private inSight(unit:Cop,x:number,z:number,riding:boolean,level:number){
    if(unit.foot&&unit.ped.stun>0)return false;
    const observer=unit.foot?unit.ped:unit.car;
    const dx=x-observer.x,dz=z-observer.z,d2=dx*dx+dz*dz;
    const vision=pursuitDifficulties[this.difficulty].vision;
    const range=pursuitTuning.sightRange[level]*vision;
    if(d2>range*range)return false;
    if(d2>2.4**2){
      const halfAngle=pursuitTuning.visionHalfAngle[level]*vision;
      const facing=dx*Math.sin(observer.yaw)+dz*Math.cos(observer.yaw);
      if(facing<Math.sqrt(d2)*Math.cos(halfAngle))return false;
    }
    return this.sightGuard?!this.sightGuard(x,z,riding,observer.x,observer.z,unit.foot):
      !this.grid.occluded(x,z,observer.x,observer.z);
  }
  private updatePursuit(dt:number,x:number,z:number,yaw:number,speed:number,riding:boolean,interior:boolean,support?:Support){
    const count=pursuitTuning.unitCount[this.stars];
    this.ensureUnits(count);
    if(!this.lastKnown&&!interior)this.dispatchAt({x,z,yaw,speed,riding});
    const activeSupport=!interior?support:undefined;
    this.sightIn-=dt;
    if(interior)this.hasSight=false;
    else if(this.sightIn<=0){
      this.sightIn=pursuitTuning.sightInterval;
      this.hasSight=this.witnesses(x,z,riding);
      if(this.hasSight)this.dispatchAt({x,z,yaw,speed,riding});
    }
    // Helicopter illumination is already tested against world geometry before dispatch.
    if(activeSupport?.groundSight||this.stars>=5&&activeSupport?.illuminated){
      this.hasSight=true;this.dispatchAt({x,z,yaw,speed,riding});
    }
    const known=this.lastKnown;
    const screen=this.assignScreen(this.stars>=3&&!activeSupport?.airborne?activeSupport?.roadblock:null,count,dt);
    let held=this.stars>=3&&activeSupport?.pinned&&!riding?1:0,near=Infinity;
    for(let i=0;i<this.units.length;i++){
      const unit=this.units[i],car=unit.car,ped=unit.ped,plan=this.plans[i];
      if(car.stealReserved)continue;
      if(i>=count){if(car.police||ped.active)unit.clear();continue}
      if(interior||!known)continue;
      plan.spawnIn=Math.max(0,plan.spawnIn-dt);
      if(!car.active&&!ped.active){
        if(plan.spawnIn>0)continue;
        plan.spawnIn=.75+i*.08;
        const kind=i===5?'Wagon':i===2?this.interceptorKind:'Patrol';
        if(!this.spawnPatrol(car,i,known.x,known.z,known.yaw,kind))continue;
        plan.routeIn=i*.043;
      }
      if(unit.foot&&ped.stun>0){
        ped.stun=Math.max(0,ped.stun-dt);
        const motion=ped.impact as {advance?(ped:Ped,dt:number):void}|undefined;
        motion?.advance?.(ped,dt);
        ped.animate(dt,0);
        continue;
      }
      const observer=unit.foot?ped:car;
      const distance=Math.hypot(observer.x-x,observer.z-z);
      near=Math.min(near,distance);
      const proximity=riding?4.1:2.2;
      if(distance<proximity&&Math.abs(speed)<HOLD_SPEED&&this.captureGuard?.(unit.foot?ped.y:car.bodyHeight)!==false&&this.inSight(unit,x,z,riding,this.stars))held++;
      const knownRiding=known.riding===true;
      if(screen?.index===i){this.drivePursuit(car,plan,screen.post,0,dt,knownRiding,screen.post.yaw);continue}
      if(activeSupport?.airborne&&!unit.foot&&!car.occupied){
        this.steerAirCordon(car,known.x,known.z,dt);
        continue;
      }
      const target=this.patrolTarget(known,i,knownRiding);
      const distanceToTarget=Math.hypot(target.x-observer.x,target.z-observer.z);
      if(!unit.foot&&(car.occupied||!knownRiding&&distanceToTarget<11))this.stepOut(unit);
      if(unit.foot){
        if(knownRiding&&distanceToTarget>28&&!car.occupied){ped.active=false;unit.foot=false;car.streetOccupants=1;continue}
        const toward=Math.atan2(target.x-ped.x,target.z-ped.z);
        ped.yaw+=angleDelta(ped.yaw,toward)*Math.min(1,9*dt);
        const pace=distanceToTarget>1.2?this.hasSight?4.8:2.8:0;
        this.walkOfficer(unit,ped.x+Math.sin(ped.yaw)*pace*dt,ped.z+Math.cos(ped.yaw)*pace*dt);
        ped.animate(dt,pace);
      }else if(!car.occupied)this.drivePursuit(car,plan,target,known.speed,dt,knownRiding);
    }
    this.surrounded=held;this.siren=sirenLevel(near);
    const step=stepArrest({arrest:this.arrest,free:this.freeTime},held,speed,dt);
    this.arrest=step.arrest;this.freeTime=step.free;this.escaping=step.escaping;
    this.clearTime=this.hasSight?0:this.clearTime+dt;
    if(this.clearTime>=this.cooldown&&!held){
      const level=this.stars-1;
      this.applyLevel(level);
      if(!level)this.resetPursuit();
    }
    return step.captured;
  }
  private assignScreen(site:Readonly<Roadblock>|null|undefined,count:number,dt:number):Screen|null{
    if(!site){
      if(this.screen)this.plans[this.screen.index].routeIn=0;
      this.screenRetry=0;return this.screen=null;
    }
    const current=this.screen;
    if(current){
      const {index}=current,{car,foot}=this.units[index];
      const previous=current.site;
      if(index<count&&car.active&&car.police&&!car.occupied&&!car.stealReserved&&!foot&&
        site.x===previous.x&&site.z===previous.z&&site.yaw===previous.yaw&&site.width===previous.width)return current;
      this.plans[index].routeIn=0;this.screen=null;this.screenRetry=0;
    }
    this.screenRetry-=dt;
    if(this.screenRetry>0)return null;
    this.screenRetry=.55;
    const sx=Math.sin(site.yaw),cz=Math.cos(site.yaw);
    const offset=site.width*.5+1.25,behind=3.6;
    let best=Infinity;
    for(const side of [-1,1]){
      const x=site.x+cz*side*offset-sx*behind,z=site.z-sx*side*offset-cz*behind;
      // A roadblock patrol stands at the shoulder and keeps the other lane open.
      let candidate=-1,distance=best;
      for(let i=1;i<count;i++){
        const {car,foot}=this.units[i];
        if(!car.active||!car.police||car.occupied||car.stealReserved||foot)continue;
        const gap=(car.x-x)**2+(car.z-z)**2;
        if(gap>=distance)continue;
        distance=gap;candidate=i;
      }
      if(candidate<0)continue;
      const kind=this.units[candidate].car.kind as PatrolKind;
      const supported=this.spawnSupport?Number.isFinite(this.spawnSupport(x,z,site.yaw,kind)):!this.grid.resolve(x,z,1.1).hit;
      if(!supported)continue;
      best=distance;
      this.screen={site:{...site},index:candidate,post:{x,z,yaw:site.yaw}};
    }
    if(this.screen){const plan=this.plans[this.screen.index];plan.route=null;plan.routeIn=0}
    return this.screen;
  }
  private patrolTarget(known:LastKnown,index:number,riding:boolean){
    const {x,z,yaw,speed}=known;
    const side=pursuitSides[index];
    if(!this.hasSight){
      if(index===0&&this.clearTime<4)return known;
      const arc=yaw+index*Math.PI/3+(side||1)*this.clearTime*.26;
      const reach=Math.min(44,6+4*index+this.clearTime*.72);
      return {x:x+Math.sin(arc)*reach,z:z+Math.cos(arc)*reach};
    }
    if(!riding)return {x:x+Math.cos(yaw)*side*1.35,z:z-Math.sin(yaw)*side*1.35};
    const shift=side*(this.stars>=3?4.4:2.8);
    const lead=index===0?0:clamp(speed*(index===3?1.35:index>3?1.1:.63),-27,27);
    return {x:x+Math.sin(yaw)*lead+Math.cos(yaw)*shift,z:z+Math.cos(yaw)*lead-Math.sin(yaw)*shift};
  }
  private stepOut(unit:Cop){
    const {car,ped}=unit;
    const sin=Math.sin(car.yaw),cos=Math.cos(car.yaw);
    for(const side of [1,-1]){
      ped.x=car.x;ped.z=car.z;ped.y=car.bodyHeight;
      const outX=car.x+cos*1.58*side,outZ=car.z-sin*1.58*side;
      this.walkOfficer(unit,outX,outZ);
      if(Math.hypot(ped.x-outX,ped.z-outZ)>.26)continue;
      unit.foot=ped.active=true;ped.yaw=car.yaw;
      car.streetOccupants=0;
      if(!car.occupied)car.speed=car.vx=car.vz=0;
      return;
    }
  }
  private walkOfficer(unit:Cop,x:number,z:number){
    const ped=unit.ped;
    const step=this.officerMotion?.(ped,x,z,unit.car)??this.grid.resolve(x,z,.32);
    ped.x=step.x;ped.z=step.z;
    if('y' in step&&typeof step.y==='number')ped.y=step.y;
  }
  private drivePursuit(car:Vehicle,plan:UnitPlan,target:Point,actorSpeed:number,dt:number,riding:boolean,screenYaw?:number){
    const distance=Math.hypot(target.x-car.x,target.z-car.z);
    const screening=screenYaw!==undefined;
    const obstruction=plan.blockedFor>.30;
    plan.routeIn-=dt;
    if(plan.routeIn<=0){
      plan.routeIn=pursuitTuning.routeInterval;
      plan.route=distance>12&&(obstruction||screening||!this.hasSight||this.grid.occluded(car.x,car.z,target.x,target.z))
        ?this.route?.(car.x,car.z,car.yaw,target.x,target.z)??null:null;
    }
    if(screening&&distance<.85){
      this.steerPatrol(car,car.x+Math.sin(screenYaw)*4,car.z+Math.cos(screenYaw)*4,0,dt);
      return;
    }
    const aim=plan.route&&Math.hypot(plan.route.x-car.x,plan.route.z-car.z)>2?plan.route:target;
    const tailing=this.stars===1&&riding&&this.hasSight;
    const pursuitSpeed=screening?Math.min(17,distance*1.25):
      this.hasSight?patrolSpeed(distance,actorSpeed,tailing):Math.min(13,Math.max(0,(distance-2)*1.5));
    const angle=Math.abs(angleDelta(car.yaw,Math.atan2(aim.x-car.x,aim.z-car.z)));
    const turnLimit=angle>.9?Math.max(3,12/(1+angle)):36;
    if(plan.avoidFor>0){
      plan.avoidFor-=dt;
      this.steerPatrol(car,car.x+Math.sin(car.yaw)*4,car.z+Math.cos(car.yaw)*4,-3.8,dt);
    }else{
      const responseSpeed=car.kind==='Sprint'?1.12:car.kind==='Wagon'?.91:1;
      const pace=Math.min(turnLimit,pursuitSpeed*pursuitDifficulties[this.difficulty].speed*responseSpeed);
      const fraction=this.steerPatrol(car,aim.x,aim.z,pace,dt);
      if(fraction<.25&&pace>2){
        plan.blockedFor+=dt;
        if(plan.blockedFor>.75){plan.avoidFor=.65;plan.blockedFor=0;plan.routeIn=0}
      }else plan.blockedFor=Math.max(0,plan.blockedFor-dt);
    }
  }
  private steerAirCordon(car:Vehicle,x:number,z:number,dt:number){
    // Keep ground units around the last sighting while leaving the airframe room to land.
    const dx=car.x-x,dz=car.z-z,distance=Math.hypot(dx,dz),radius=24;
    if(Math.abs(distance-radius)<.8){
      this.steerPatrol(car,car.x+Math.sin(car.yaw)*4,car.z+Math.cos(car.yaw)*4,0,dt);
      return;
    }
    const targetX=x+radius*(distance>.05?dx/distance:Math.sin(car.yaw));
    const targetZ=z+radius*(distance>.05?dz/distance:Math.cos(car.yaw));
    const angle=Math.abs(angleDelta(car.yaw,Math.atan2(targetX-car.x,targetZ-car.z)));
    const speed=angle>.95?0:Math.min(16,Math.abs(distance-radius)*1.55);
    this.steerPatrol(car,targetX,targetZ,speed,dt);
  }
  private spawnPatrol(car:Vehicle,index:number,actorX:number,actorZ:number,yaw:number,kind:PatrolKind='Patrol'){
    const offset=(index===1?-1:1)*index*4.4,distance=15+9*index;
    const desiredX=actorX-Math.sin(yaw)*distance+Math.cos(yaw)*offset;
    const desiredZ=actorZ-Math.cos(yaw)*distance-Math.sin(yaw)*offset;
    const {x,z}=this.grid.resolve(desiredX,desiredZ,1.5);
    if(!this.spawnSupport){
      car.place(kind,x,z,yaw);
      car.police=true;
      return true;
    }
    if(this.placePatrol(car,x,z,yaw,actorX,actorZ,kind))return true;
    if((x!==desiredX||z!==desiredZ)&&this.placePatrol(car,desiredX,desiredZ,yaw,actorX,actorZ,kind))return true;
    for(const radius of spawnDistances)for(const offset of spawnOffsets){
      const angle=yaw+offset;
      if(this.placePatrol(car,x+Math.sin(angle)*radius,z+Math.cos(angle)*radius,yaw,actorX,actorZ,kind))return true;
    }
    // Plazas, sidewalks and building frontage can leave every candidate behind the actor unparkable: widen the
    // search around the actor itself so a pursuit never stalls without units.
    for(const radius of widenedSpawnDistances)for(const offset of spawnOffsets){
      const angle=yaw+offset;
      if(this.placePatrol(car,actorX+Math.sin(angle)*radius,actorZ+Math.cos(angle)*radius,yaw,actorX,actorZ,kind))return true;
    }
    return false;
  }
  private placePatrol(car:Vehicle,x:number,z:number,yaw:number,actorX:number,actorZ:number,kind:PatrolKind){
    if(Math.hypot(x-actorX,z-actorZ)<3.5)return false;
    const bodyHeight=this.spawnSupport?.(x,z,yaw,kind);
    if(bodyHeight==null||!Number.isFinite(bodyHeight))return false;
    const hull={kind,x,z,yaw,bodyHeight};
    for(const other of this.cars){
      if(other!==car&&other.active&&sweepPassiveVehicle(hull,x,z,yaw,other)<1)return false;
    }
    car.place(kind,x,z,yaw);
    car.bodyHeight=bodyHeight;
    car.police=true;
    return true;
  }
  private steerPatrol(car:Vehicle,targetX:number,targetZ:number,speed:number,dt:number){
    if(!this.motionGuard){
      car.steerTo(targetX,targetZ,speed,dt);
      car.collide(this.grid);
      return 1;
    }
    const {x,z,yaw,odometer}=car;
    car.steerTo(targetX,targetZ,speed,dt);
    const {x:toX,z:toZ,yaw:toYaw,odometer:toOdometer}=car;
    car.x=x;
    car.z=z;
    car.yaw=yaw;
    const allowed=this.motionGuard(car,x,z,toX,toZ,toYaw);
    let fraction=Number.isFinite(allowed)?clamp(allowed,0,1):0;
    for(const other of this.cars){
      if(fraction===0)break;
      if(other!==car&&other.active)fraction=sweepPassiveVehicle(car,toX,toZ,toYaw,other,fraction);
    }
    car.x=x+(toX-x)*fraction;
    car.z=z+(toZ-z)*fraction;
    car.yaw=yaw+angleDelta(yaw,toYaw)*fraction;
    car.odometer=odometer+(toOdometer-odometer)*fraction;
    if(fraction<1){
      car.crash((1-fraction)*Math.abs(car.speed));
      car.speed*=fraction;
      car.vx=Math.sin(car.yaw)*car.speed;
      car.vz=Math.cos(car.yaw)*car.speed;
    }
    return fraction;
  }
  private calm(){this.arrest=0;this.freeTime=0;this.surrounded=0;this.escaping=false;this.siren=0;return false}
}
