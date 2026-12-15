import type {Input} from '../core/input';
import {circleBox} from '../core/spatial';
import {angleDelta,clamp} from '../core/time';
import type {Models} from './models';
import {Ped} from './ped';
import {PlayerGait,type StreetGesture} from './playerGait';
import type {LeadAppearance} from './leadAppearance';
import type {Vehicle} from './vehicle';
import {wetSwimAppearance} from '../world/swimmerPose';

type RenderRoot = {x:number;y:number;z:number;yaw:number};
const RADIUS = .31;
const GRAVITY = 9.81;

export class Player extends Ped {
  vy=0;health=100;speed=0;
  previousX=0;previousZ=0;
  private protection=0;
  private previousY=0;private previousYaw=0;
  private floor=0;private previousFloor=0;
  private ground=(x:number,z:number)=>0;
  private vx=0;private vz=0;
  private oldVx=0;private oldVz=0;
  private yawVelocity=0;
  private intendedX=0;private intendedZ=0;
  private gait=new PlayerGait();
  private contact={x:0,z:0,hit:false,nx:0,nz:0};
  private rendered={x:0,y:0,z:0,yaw:0,crouch:0,headBob:0,ground:0};

  constructor(){super(1);this.hero=true;this.reset()}

  setLeadAppearance(appearance:LeadAppearance){
    this.heroAppearance=appearance;
    this.variant=appearance.variant;
  }

  get appearance(){return this.heroAppearance}
  get previousJumpHeight(){return this.previousY}
  get armor(){return this.protection}

  streetGesture(kind:StreetGesture){this.gait.beginStreetGesture(kind)}

  setArmor(value=0){
    this.protection=Number.isFinite(value)?clamp(value,0,100):0;
  }

  applyDamage(amount:number){
    if(!Number.isFinite(amount)||amount<=0)return;
    const absorbed=Math.min(this.protection,amount);
    this.protection-=absorbed;
    this.health=Math.max(0,this.health-(amount-absorbed));
  }

  stopVerticalMotion(y:number){
    this.y=Math.max(0,y);
    this.vy=0;
  }

  reset(){
    this.x=7;this.z=33;this.y=0;this.yaw=-Math.PI/2;
    this.health=100;this.protection=0;this.rider=false;this.active=true;
    this.clearLocomotion();
  }

  setGroundSampler(ground:(x:number,z:number)=>number){
    this.ground=ground;
    this.gait.setGroundSampler(ground);
    this.clearLocomotion();
  }

  clearLocomotion(){
    this.speed=this.vx=this.vz=this.vy=this.oldVx=this.oldVz=this.yawVelocity=0;
    this.stride=this.pace=0;
    this.crouch=false;
    this.floor=this.ground(this.x,this.z);
    this.captureRoot();
    this.intendedX=this.x;this.intendedZ=this.z;
    this.gait.reset(this);
  }

  private captureRoot(){
    this.previousX=this.x;this.previousZ=this.z;this.previousY=this.y;this.previousYaw=this.yaw;
    this.previousFloor=this.floor;
  }

  jump(){
    if(this.y<=0&&this.vy<=0&&!this.crouch) this.vy=3.96;
  }

  walk(dt:number,input:Input,heading:number){
    this.captureRoot();
    this.oldVx=this.vx;this.oldVz=this.vz;
    let forward=+input.down('KeyW')-+input.down('KeyS'),left=+input.down('KeyA')-+input.down('KeyD');
    if(input.pad.scheme==='controller'){forward=input.pad.walk;left=-input.pad.steer}
    const magnitude=Math.hypot(forward,left);
    const norm=Math.max(1,magnitude);
    const cs=Math.cos(heading),sn=Math.sin(heading);
    this.crouch=input.down('ControlLeft')||input.down('ControlRight');
    const sprint=input.down('ShiftLeft')||input.down('ShiftRight');
    const walk=input.down('AltLeft')||input.down('AltRight');
    const limit=this.crouch?1.55:sprint?7.2:walk?1.78:4.15;
    const desiredX=(sn*forward+cs*left)*limit/norm;
    const desiredZ=(cs*forward-sn*left)*limit/norm;

    const controlled=this.y===0;
    const current=Math.hypot(this.vx,this.vz);
    const braking=magnitude===0||current>limit||
      (this.vx*desiredX+this.vz*desiredZ)<.5*current*Math.hypot(desiredX,desiredZ);
    const response=1-Math.exp(-dt*(controlled?(braking?18:11):2.2));
    let changeX=(desiredX-this.vx)*response,changeZ=(desiredZ-this.vz)*response;
    const change=Math.hypot(changeX,changeZ);
    const max=(controlled?(braking?24:sprint?13.5:20):4)*dt;
    if(change>max){changeX*=max/change;changeZ*=max/change}
    this.vx+=changeX;this.vz+=changeZ;
    if(!magnitude&&this.vx*this.vx+this.vz*this.vz<.0016) this.vx=this.vz=0;

    if(magnitude&&controlled){
      // Carry the visible body around the turn while velocity settles onto the new heading.
      const intent=Math.atan2(desiredX,desiredZ);
      const motion=Math.atan2(this.vx,this.vz);
      const speed=Math.hypot(this.vx,this.vz);
      const carry=clamp((speed-1.1)*.135,0,.44);
      const facing=intent+angleDelta(intent,motion)*carry;
      const angle=angleDelta(this.yaw,facing);
      const maxTurn=12-Math.min(4.5,current*.54);
      const goal=clamp(angle*15,-maxTurn,maxTurn);
      this.yawVelocity+=(goal-this.yawVelocity)*-Math.expm1(-dt*18);
      const yawChange=this.yawVelocity*dt;
      this.yaw+=Math.sign(yawChange)===Math.sign(angle)?Math.sign(angle)*Math.min(Math.abs(yawChange),Math.abs(angle)):yawChange;
    }else this.yawVelocity*=Math.exp(-dt*17);

    this.x+=this.vx*dt;this.z+=this.vz*dt;
    this.intendedX=this.x;this.intendedZ=this.z;
    if(this.vy!==0||this.y>0){
      this.y+=this.vy*dt-.5*GRAVITY*dt*dt;
      this.vy-=GRAVITY*dt;
      if(this.y<=0){this.y=0;this.vy=0}
    }
  }

  /** Controlled steps still use the game world's normal swept capsule and grounded gait. */
  walkToVehicle(dt:number,x:number,z:number,look:number){
    this.captureRoot();
    this.oldVx=this.vx;this.oldVz=this.vz;
    const dx=x-this.x,dz=z-this.z,distance=Math.hypot(dx,dz);
    const travel=Math.min(distance,3.6*dt);
    const factor=distance>0?travel/distance:0;
    this.vx=dx*factor/dt;this.vz=dz*factor/dt;
    this.x+=dx*factor;this.z+=dz*factor;
    this.intendedX=this.x;this.intendedZ=this.z;
    this.yaw+=angleDelta(this.yaw,look)*Math.min(1,dt*14);
    this.crouch=false;
    this.y=this.vy=0;
  }

  contactVehicle(v:Vehicle,canPush?:(v:Vehicle)=>boolean) {
    const dx=this.x-v.x,dz=this.z-v.z;
    if(Math.abs(dx)>2.85||Math.abs(dz)>2.85||canPush&&!canPush(v)) return false;
    const cs=Math.cos(v.yaw),sn=Math.sin(v.yaw);
    const localX=dx*cs-dz*sn,localZ=dx*sn+dz*cs;
    if(!circleBox(localX,localZ,RADIUS,v.radius,v.kind==='Bike'?1.02:2.168,this.contact)) return false;
    this.x=v.x+this.contact.x*cs+this.contact.z*sn;
    this.z=v.z-this.contact.x*sn+this.contact.z*cs;
    return true;
  }

  finishWalk(dt:number) {
    // Contact correction removes the inward component while preserving motion along the surface.
    const cx=this.x-this.intendedX,cz=this.z-this.intendedZ;
    const distance=Math.hypot(cx,cz);
    if(distance>1e-7){
      const nx=cx/distance,nz=cz/distance;
      const inward=Math.min(0,this.vx*nx+this.vz*nz);
      this.vx-=inward*nx;this.vz-=inward*nz;
    }
    const vx=(this.x-this.previousX)/dt,vz=(this.z-this.previousZ)/dt;
    const localSpeed=Math.hypot(this.vx,this.vz);
    this.speed=Math.min(Math.hypot(vx,vz),localSpeed);
    // A vehicle displacing the player does not drive the walking cycle.
    const divisor=Math.max(.001,localSpeed);
    const poseSpeed=clamp((vx*this.vx+vz*this.vz)/divisor,0,this.speed);
    const poseScale=poseSpeed/divisor;
    this.floor=this.ground(this.x,this.z);
    const forwardAccel=((this.vx-this.oldVx)*Math.sin(this.yaw)+(this.vz-this.oldVz)*Math.cos(this.yaw))/dt;
    this.gait.step(this,dt,this.vx*poseScale,this.vz*poseScale,this.crouch,angleDelta(this.previousYaw,this.yaw)/dt,forwardAccel,this.floor);
  }

  renderPose(alpha:number) {
    const r=this.rendered;
    r.x=this.previousX+(this.x-this.previousX)*alpha;
    r.z=this.previousZ+(this.z-this.previousZ)*alpha;
    r.ground=Math.max(this.ground(r.x,r.z),this.previousFloor+(this.floor-this.previousFloor)*alpha);
    r.y=this.previousY+(this.y-this.previousY)*alpha+r.ground;
    r.yaw=this.previousYaw+angleDelta(this.previousYaw,this.yaw)*alpha;
    this.gait.pose(alpha,r);
    return r;
  }

  draw(m:Models,alphaOrPose:number|RenderRoot=1,riderPose?:RenderRoot,wetness=0){
    const alpha=typeof alphaOrPose==='number'?alphaOrPose:1;
    if(this.rider){
      super.draw(m,typeof alphaOrPose==='number'?riderPose:alphaOrPose);
      return;
    }
    if(this.active) this.gait.draw(m,this.renderPose(alpha),alpha,wetSwimAppearance(this.heroAppearance,wetness),this);
  }
}
