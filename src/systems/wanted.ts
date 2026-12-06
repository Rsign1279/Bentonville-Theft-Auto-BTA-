import {Cop} from '../entities/cop';
import {Vehicle} from '../entities/vehicle';
import {SpatialHash} from '../core/spatial';
import {angleDelta} from '../core/time';
import {ARREST_LIMIT, HOLD_SPEED, arrestPhase, patrolSpeed, sirenLevel, stepArrest, type ArrestPhase} from './wantedPressure';

export class Wanted {
  stars=0;clearTime=0;arrest=0;grace=0;units:Cop[]=[];
  surrounded=0;escaping=false;freeTime=0;siren=0;
  private regional=false;
  constructor(cars:Vehicle[],private grid:SpatialHash){for(let i=20;i<23;i++)this.units.push(new Cop(cars[i]))}
  get captureProgress(){return Math.min(1,this.arrest/ARREST_LIMIT)}
  get nearestSiren(){return this.siren}
  get hasRegionalPressure(){return this.regional}
  get phase():ArrestPhase{return arrestPhase(this.arrest,this.surrounded,this.stars)}
  set(n:number){this.regional=false;this.applyLevel(n)}
  setRegionalPressure(n:number){this.regional=Number.isFinite(n)&&n>0;this.applyLevel(this.regional?Math.trunc(n):0)}
  private applyLevel(n:number){this.stars=Math.min(this.regional?6:3,Math.max(0,n));this.clearTime=0;this.arrest=0;this.freeTime=0;this.surrounded=0;this.escaping=false;this.siren=0;if(!n){this.regional=false;for(const c of this.units)c.clear()}}
  crime(){if(this.grace<=0){this.applyLevel(this.stars+1);this.grace=4.5}}
  update(dt:number,x:number,z:number,yaw:number,speed:number,riding:boolean,interior:boolean,support?:{illuminated:boolean;pinned:boolean}){
    this.grace=Math.max(0,this.grace-dt);if(!this.stars)return this.calm();
    const activeSupport=this.regional&&this.stars>=4&&!interior?support:undefined;
    let seen=!!activeSupport?.illuminated,held=activeSupport?.pinned&&!riding?1:0,near=Infinity;
    for(let i=0;i<this.units.length;i++){
      const u=this.units[i],c=u.car,p=u.ped;if(i>=this.stars){if(c.police)u.clear();continue}
      if(!c.active&&!p.active&&!interior){
        const off=(i===1?-1:1)*i*4.4,dist=15+9*i;c.place('Patrol',x-Math.sin(yaw)*dist+Math.cos(yaw)*off,z-Math.cos(yaw)*dist-Math.sin(yaw)*off,yaw);c.police=true;const q=this.grid.resolve(c.x,c.z,1.5);c.x=q.x;c.z=q.z;
      }
      if(interior)continue;
      if(c.occupied&&!p.active){u.foot=true;p.active=true;p.x=c.x+2;p.z=c.z}
      const d=Math.hypot((u.foot?p.x:c.x)-x,(u.foot?p.z:c.z)-z);
      if(d<near)near=d;
      if(d<92&&!this.grid.occluded(x,z,u.foot?p.x:c.x,u.foot?p.z:c.z))seen=true;
      if(!u.foot&&!riding&&d<12){u.foot=true;p.active=true;p.x=c.x+1.55;p.z=c.z;c.speed=0;c.vx=c.vz=0}
      if(u.foot){
        if(d>28&&riding&&!c.occupied){p.active=false;u.foot=false;continue}
        p.yaw+=angleDelta(p.yaw,Math.atan2(x-p.x,z-p.z))*dt*9;const sp=d>1?4.8:0,pq=this.grid.resolve(p.x+Math.sin(p.yaw)*dt*sp,p.z+Math.cos(p.yaw)*dt*sp,.32);p.x=pq.x;p.z=pq.z;p.animate(dt,sp);
      }else if(!c.occupied){
        const shift=i===1?2.5:i===2?-2.5:0,lead=i?Math.min(8,Math.abs(speed)*.45):0;
        c.steerTo(x+Math.sin(yaw)*lead+Math.cos(yaw)*shift,z+Math.cos(yaw)*lead-Math.sin(yaw)*shift,patrolSpeed(d,speed,this.stars===1&&riding),dt);c.collide(this.grid);
      }
      if(d<(riding?4.1:2.2)&&Math.abs(speed)<HOLD_SPEED)held++;
    }
    this.surrounded=held;this.siren=sirenLevel(near);
    const step=stepArrest({arrest:this.arrest,free:this.freeTime},held,speed,dt);
    this.arrest=step.arrest;this.freeTime=step.free;this.escaping=step.escaping;
    this.clearTime=seen?0:this.clearTime+dt;
    if(this.clearTime>10&&!held)this.applyLevel(this.stars-1);
    return step.captured;
  }
  private calm(){this.arrest=0;this.freeTime=0;this.surrounded=0;this.escaping=false;this.siren=0;return false}
}
