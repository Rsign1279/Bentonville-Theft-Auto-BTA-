// Car-hit and crash feedback (package C1). A struck person's body is thrown by a
// small rigid-body simulation: launch from the vehicle's velocity and mass, onto
// and over the hood, flight, ground impacts with bounce, slide with friction, a
// lying pose, then getting up. On top: a hit-stop, a camera impulse, rumble,
// synthesised sound and, on Medium and above, one instanced draw of dust and
// debris. Constructed on every preset; on Low it adds no meshes and loads nothing.
import type * as T from 'three';
import type {ImpactCuesContext,ImpactCuesHook,ImpactCuesStats,ImpactEvent,PedImpactPose,RealismBudget} from '../core/realismHooks';
import type {Ped} from '../entities/ped';
import type {Vehicle} from '../entities/vehicle';
import type {ImpactSound} from './audio';
import type {ImpactParticles,ParticleBurst} from '../world/impactParticles';
import {bodyStyles} from '../entities/vehicleShells';
import {angleDelta,clamp} from '../core/time';
import {breakaway,type BreakawayEvent} from '../world/breakaway';
import {StruckLimbs} from '../entities/struckLimbs';

const G=9.81;
/** 0..1 from the closing speed in m/s: a 3.5 m/s nudge is 0.15, 21.5 m/s (77 km/h) and up is 1. */
export const impactStrength=(speed:number)=>clamp((Math.abs(speed)-3.5)/18,.15,1);
/** Hit-stop length in seconds for a strike at `speed` m/s: none at 5 m/s and below, 60 to 110 ms above. */
export const hitStopSeconds=(speed:number)=>Math.abs(speed)>5?.06+.05*clamp((Math.abs(speed)-5)/15,0,1):0;
export const HIT_STOP_SCALE=.05;
export const HIT_STOP_COOLDOWN=.5;

/** Vehicle masses in kg (driver included); unknown kinds weigh like a Courier. */
const vehicleMass:Record<string,number>={Courier:1380,Wagon:1720,Sprint:1260,GT:1460,Patrol:1690,Bike:240};
export type CarShape={length:number;width:number;roof:number;belt:number;front:number;rear:number;screen:number;deck:number;
  nose:number;tail:number;bike:boolean};
const hoodDrop:Record<string,{nose:number;tail:number}>={
  Courier:{nose:.123,tail:.062},Wagon:{nose:.103,tail:.025},Sprint:{nose:.130,tail:.055},GT:{nose:.148,tail:.067},Patrol:{nose:.124,tail:.060},
};
const bikeShape:CarShape={length:1.95,width:.72,roof:.92,belt:.92,front:.3,rear:-.3,screen:.6,deck:-.6,nose:.12,tail:.05,bike:true};
/** The striking body's outline, from the gameplay body styles (the same data the shells and glb cars use). */
export function carShape(kind:string):CarShape{
  if(kind==='Bike')return bikeShape;
  const style=bodyStyles[kind as keyof typeof bodyStyles]??bodyStyles.Courier,drop=hoodDrop[kind]??hoodDrop.Courier;
  return {...style,...drop,bike:false};
}
const smooth=(t:number)=>{const u=clamp(t,0,1);return u*u*(3-2*u)};
/** Height of the body shell's top above its base at `u` metres forward of the centre, `w` metres to the side. */
export function carTop(shape:CarShape,u:number,w=0){
  const end=shape.length/2,{belt,roof,front,rear,screen,deck}=shape;
  let h:number;
  if(u>=screen)h=belt+.02-shape.nose*smooth((u-screen)/(end-screen));
  else if(u>=front)h=roof+(belt-roof)*(u-front)/(screen-front);
  else if(u>=rear)h=roof;
  else if(u>=deck)h=belt+(roof-belt)*(u-deck)/(rear-deck);
  else h=belt-shape.tail*smooth((deck-u)/(end+deck));
  // The cabin is narrower than the body: off its sides the shoulder is at belt height.
  if(u<screen&&u>deck&&Math.abs(w)>shape.width*.4)h=Math.min(h,belt+.04);
  return h;
}

/** The world a thrown body moves in. */
export interface StruckWorld {
  /** Walkable surface height under x,z below an optional ceiling. */
  ground(x:number,z:number,ceiling?:number):number;
  /** Moves an actor capsule standing at height y from x,z toward toX,toZ; returns where it stops. */
  move(x:number,y:number,z:number,toX:number,toZ:number):Readonly<{x:number;z:number}>;
}
/** Collision report: what was hit, the world point and the closing speed (m/s). */
export type StruckContact=(kind:'ground'|'car'|'wall',x:number,y:number,z:number,speed:number)=>void;

// The body: a 72 kg person as three spheres along the spine (shins, hips, chest and head).
const MASS=72;
const COM=.98;                       // centre of mass above the soles at height scale 1
const SPHERE_Y=[-.78,-.05,.68] as const;
const SPHERE_R=[.13,.17,.15] as const;
const INV_IXX=1/12.5,INV_IYY=1/1.3;  // about a horizontal axis / about the spine
const GROUND_E=.16,GROUND_MU=.82,CAR_E=.12,CAR_MU=.15,WALL_E=.25;
/** After this many seconds the striking vehicle stops being a surface once the body has left it. */
const CAR_CONTACT_TIME=.5;
/** A body still riding the vehicle after CAR_CONTACT_TIME slides off its nearer side; never later than this. */
const CAR_CONTACT_LIMIT=3;
/** Seconds of the stand-up blend at the end of the stun. */
export const GET_UP_SECONDS=.95;

export type StruckPhase='tumble'|'rest'|'getup'|'done';

/**
 * A struck person, simulated as one rigid body with three contact spheres against
 * the ground, the striking vehicle (front, sides, hood, windscreen, roof) and walls.
 * It is also the person's PedImpactPose: lift, roll, pitch and spin are rewritten
 * every step so the primitive person (and a skinned rig without a ragdoll) shows
 * the body's root frame. World metres; the body frame has +y from the soles to the
 * head and +z out of the chest, like the drawn person.
 *
 * Seam for a ragdoll (C2): read x,y,z (centre of mass), vx,vy,vz, the quaternion
 * qx..qw and phase; the ragdoll's pelvis can be sprung to this body, which also
 * keeps moving the person's gameplay position.
 */
export class StruckBody implements PedImpactPose {
  lift=0;roll=0;pitch=0;spin=0;
  // Rigid-body state: centre of mass, velocity, orientation (body to world), angular velocity.
  x=0;y=0;z=0;vx=0;vy=0;vz=0;
  qx=0;qy=0;qz=0;qw=1;
  wx=0;wy=0;wz=0;
  phase:StruckPhase='tumble';
  /** Loose arms, legs, head and upper body hanging off this body (drawn by Ped.draw; they never move the body). */
  readonly limbs:StruckLimbs;
  /** Seconds since the strike, simulation time. */
  age=0;
  /** Seconds in the air in a row, and the longest flight so far. */
  airborne=0;maxFlight=0;
  /** Peak rise of the centre of mass above standing height, metres. */
  apex=0;
  /** Horizontal distance from the strike point to where the person stood up again. */
  travel=0;
  /** Ground contacts hard enough to report. */
  landings=0;
  readonly startX:number;readonly startZ:number;readonly startY:number;
  /** The yaw the person stands up with. */
  standYaw=0;
  private still=0;private flail=0;private readonly sprawl:number;
  private readonly groundAt=[0,0,0];
  private sweepX=0;private sweepZ=0;private sweepSeen=false;
  private carX=0;private carZ=0;private carVX=0;private carVZ=0;private carValid=false;private carTouch=0;
  private readonly shape:CarShape;
  private readonly cooldown={ground:0,car:0,wall:0};
  private rise?:{x:number;z:number;fromX:number;fromZ:number;fromY:number;qx:number;qy:number;qz:number;qw:number;yaw:number;
    ground:number};
  private readonly y0:number;private readonly yaw0:number;
  private readonly tmp=[0,0,0];private readonly tmp2=[0,0,0];private readonly tmp3=[0,0,0];

  constructor(readonly ped:Ped,readonly vehicle:Vehicle|null,readonly world:StruckWorld,
    readonly event:ImpactEvent,private readonly onContact?:StruckContact){
    this.y0=ped.y;this.yaw0=ped.yaw;
    this.shape=carShape(vehicle?.kind??'Courier');
    this.sprawl=1.7+((ped.variant*.618)%1)*1.4;
    const ground=world.ground(ped.x,ped.z,ped.y+1);
    this.startX=ped.x;this.startZ=ped.z;this.startY=ground;
    this.x=ped.x;this.z=ped.z;this.y=ground+COM;
    const half=this.yaw0/2;this.qy=Math.sin(half);this.qw=Math.cos(half);
    this.standYaw=this.yaw0;
    if(vehicle){this.carX=vehicle.x;this.carZ=vehicle.z;this.carValid=true}
    // Made before the strike, so the limbs feel it as the body's first change of motion.
    this.limbs=new StruckLimbs(ped.variant);
    this.strike(event);
  }

  /** The bumper strike: one impulse at shin height along the striking velocity. */
  private strike(hit:ImpactEvent){
    const speed=Math.hypot(hit.vx,hit.vz);
    if(speed<1e-3)return;
    const dx=hit.vx/speed,dz=hit.vz/speed;
    this.carVX=hit.vx;this.carVZ=hit.vz;
    const mass=vehicleMass[this.vehicle?.kind??'Courier']??1380;
    // A car's bumper meets the shins; a bike's wheel and frame the knees.
    const bumper=this.shape.bike?.55:.47+(this.shape.belt-.9)*.4;
    // Struck below the centre of mass: the legs are swept and the upper body wraps toward the hood.
    const rx=-dx*.1,ry=bumper-COM,rz=-dz*.1;
    const k=this.effectiveMass(rx,ry,rz,dx,0,dz);
    // Mostly plastic, a little rebound; the vehicle's mass bounds the transfer.
    const j=1.08*speed/(k+1/mass);
    this.applyImpulse(rx,ry,rz,dx*j,0,dz*j);
    // The hood edge meets the hips at speed and lifts the body.
    this.vy+=Math.max(0,speed-6)*.09*(this.shape.bike?.4:1);
    // A strike off the centre line twists the body about its spine and throws it wide.
    if(this.vehicle){
      const sx=Math.cos(this.vehicle.yaw),sz=-Math.sin(this.vehicle.yaw);
      const side=(this.x-this.vehicle.x)*sx+(this.z-this.vehicle.z)*sz;
      this.wy+=clamp(side,-1.2,1.2)*speed*.35;
      this.vx+=sx*clamp(side,-1,1)*speed*.08;this.vz+=sz*clamp(side,-1,1)*speed*.08;
    }
  }

  // ---- rigid-body helpers -------------------------------------------------
  /** Rotates (x,y,z) by the body quaternion, or by its inverse. */
  private rotate(x:number,y:number,z:number,inverse:boolean,out:number[]){
    const qx=inverse?-this.qx:this.qx,qy=inverse?-this.qy:this.qy,qz=inverse?-this.qz:this.qz,qw=this.qw;
    const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
    out[0]=x+qw*tx+qy*tz-qz*ty;out[1]=y+qw*ty+qz*tx-qx*tz;out[2]=z+qw*tz+qx*ty-qy*tx;
    return out;
  }
  /** World inverse inertia times (x,y,z). */
  private inverseInertia(x:number,y:number,z:number,out:number[]){
    const local=this.rotate(x,y,z,true,this.tmp2);
    return this.rotate(local[0]*INV_IXX,local[1]*INV_IYY,local[2]*INV_IXX,false,out);
  }
  private effectiveMass(rx:number,ry:number,rz:number,nx:number,ny:number,nz:number){
    const cx=ry*nz-rz*ny,cy=rz*nx-rx*nz,cz=rx*ny-ry*nx;
    const t=this.inverseInertia(cx,cy,cz,this.tmp3);
    const ux=t[1]*rz-t[2]*ry,uy=t[2]*rx-t[0]*rz,uz=t[0]*ry-t[1]*rx;
    return 1/MASS+nx*ux+ny*uy+nz*uz;
  }
  private applyImpulse(rx:number,ry:number,rz:number,jx:number,jy:number,jz:number){
    this.vx+=jx/MASS;this.vy+=jy/MASS;this.vz+=jz/MASS;
    const t=this.inverseInertia(ry*jz-rz*jy,rz*jx-rx*jz,rx*jy-ry*jx,this.tmp3);
    this.wx+=t[0];this.wy+=t[1];this.wz+=t[2];
  }
  /** Resolves a contact at point p with normal n against a surface moving at sv. Returns the normal impulse. */
  private contact(px:number,py:number,pz:number,nx:number,ny:number,nz:number,depth:number,
    svx:number,svz:number,e:number,mu:number,h:number){
    const rx=px-this.x,ry=py-this.y,rz=pz-this.z;
    const rvx=this.vx+this.wy*rz-this.wz*ry-svx,rvy=this.vy+this.wz*rx-this.wx*rz,rvz=this.vz+this.wx*ry-this.wy*rx-svz;
    const vn=rvx*nx+rvy*ny+rvz*nz;
    let jn=0;
    if(vn<0){
      const bounce=vn<-1.2?e:0;
      jn=-(1+bounce)*vn/this.effectiveMass(rx,ry,rz,nx,ny,nz);
      this.applyImpulse(rx,ry,rz,nx*jn,ny*jn,nz*jn);
      // A body is not rigid: a hard landing crumples it and bleeds off sliding speed too.
      if(ny>.7&&vn<-2){
        const keep=Math.max(.6,1+.045*(vn+2));
        this.vx=svx+(this.vx-svx)*keep;this.vz=svz+(this.vz-svz)*keep;
        this.wx*=keep;this.wy*=keep;this.wz*=keep;
      }
    }
    // Coulomb friction; a resting contact gets a budget from the weight it carries.
    const budget=mu*Math.max(jn,MASS*G*h*.5*Math.max(0,ny));
    const ax=this.vx+this.wy*rz-this.wz*ry-svx,ay=this.vy+this.wz*rx-this.wx*rz,az=this.vz+this.wx*ry-this.wy*rx-svz;
    const an=ax*nx+ay*ny+az*nz;
    const tx=ax-an*nx,ty=ay-an*ny,tz=az-an*nz,slip=Math.hypot(tx,ty,tz);
    if(slip>1e-5&&budget>0){
      const ux=tx/slip,uy=ty/slip,uz=tz/slip;
      const jt=Math.min(budget,slip/this.effectiveMass(rx,ry,rz,ux,uy,uz));
      this.applyImpulse(rx,ry,rz,-ux*jt,-uy*jt,-uz*jt);
    }
    // Push out along the normal: most of the depth now, the rest next substep.
    const push=Math.max(0,depth-.002)*.85;
    this.x+=nx*push;this.y+=ny*push;this.z+=nz*push;
    return Math.max(jn,0);
  }

  // ---- simulation ---------------------------------------------------------
  /** Advances the body by dt simulation seconds and writes the person's pose. Peds calls it while the stun lasts. */
  advance(ped:Ped,dt:number){
    if(this.phase==='done')return;
    if(ped.impact!==this){this.phase='done';return}
    if(!(dt>0))return;
    this.age+=dt;
    if(ped.stun<=0){this.finish(ped);return}
    if(this.phase!=='getup'&&ped.stun<=GET_UP_SECONDS)this.beginRise();
    if(this.phase==='getup'){this.stepRise(ped);return}
    this.trackCar(dt);
    // Ground under each sphere, once per step, below a ceiling just above it.
    const p=this.tmp;
    for(let i=0;i<3;i++){
      this.rotate(0,SPHERE_Y[i],0,false,p);
      this.groundAt[i]=this.world.ground(this.x+p[0],this.z+p[2],this.y+p[1]+.6);
    }
    const fromX=this.x,fromZ=this.z;
    this.sweep(dt);
    if(this.phase==='tumble'){
      const fast=Math.hypot(this.vx,this.vy,this.vz)+Math.hypot(this.wx,this.wy,this.wz)*.8;
      const steps=clamp(Math.ceil(fast*dt/.05),3,10),h=dt/steps;
      let grounded=false;
      for(let s=0;s<steps;s++)grounded=this.substep(h)||grounded;
      this.walls(fromX,fromZ);
      this.settle(dt,grounded);
    }else this.rest(dt);
    if(!this.limbs.skip)this.limbs.step(dt,this,this.y-Math.min(this.groundAt[0],this.groundAt[1],this.groundAt[2]),this.phase==='rest',COM);
    this.writePose(ped,dt);
  }

  /** A person down in a moving vehicle's path is swept toward its nearer side and rolled, not driven through. */
  private sweep(dt:number){
    const v=this.vehicle;
    if(!v)return;
    const moved=this.sweepSeen;this.sweepSeen=true;
    const cvx=(v.x-this.sweepX)/dt,cvz=(v.z-this.sweepZ)/dt;this.sweepX=v.x;this.sweepZ=v.z;
    if(!moved||!v.active||this.age<.3||this.y-this.startY>.75)return;
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),sx=fz,sz=-fx,shape=this.shape;
    const dx=this.x-v.x,dz=this.z-v.z,u=dx*fx+dz*fz,w=dx*sx+dz*sz;
    if(u<-shape.length/2||u>shape.length/2+.55||Math.abs(w)>shape.width/2+.25)return;
    const closing=(cvx-this.vx)*fx+(cvz-this.vz)*fz;
    if(closing<.6)return;
    const side=Math.sign(w)||(this.ped.variant%2?1:-1),lateral=(this.vx*sx+this.vz*sz)*side;
    const want=Math.min(3.4,1+closing*.55),gain=1-Math.exp(-14*dt);
    if(lateral<want){const add=(want-lateral)*gain;this.vx+=sx*side*add;this.vz+=sz*side*add}
    // Carried a little along, and rolled over toward the open side.
    const along=this.vx*fx+this.vz*fz,carAlong=cvx*fx+cvz*fz;
    if(along<carAlong*.35){const add=(carAlong*.35-along)*gain;this.vx+=fx*add;this.vz+=fz*add}
    const roll=lateral/.2;
    this.wx+=(sz*side*roll-this.wx)*gain*.5;this.wz+=(-sx*side*roll-this.wz)*gain*.5;
    if(this.phase==='rest'){this.phase='tumble';this.still=0}
  }

  private trackCar(dt:number){
    const v=this.vehicle;
    if(!v||!this.carValid)return;
    if(!v.active||this.age>CAR_CONTACT_LIMIT||Math.hypot(v.x-this.x,v.z-this.z)>7||
      this.age>CAR_CONTACT_TIME&&this.age-this.carTouch>.2){this.carValid=false;return}
    // Velocity from the vehicle's motion, so physics-driven, traffic and scripted cars all work.
    if(this.age>dt*1.5){this.carVX=(v.x-this.carX)/dt;this.carVZ=(v.z-this.carZ)/dt}
    this.carX=v.x;this.carZ=v.z;
  }

  private substep(h:number){
    this.vy-=G*h;
    // Limbs and joints soak up energy in the air.
    const air=Math.exp(-.8*h);this.wx*=air;this.wy*=air;this.wz*=air;
    this.x+=this.vx*h;this.y+=this.vy*h;this.z+=this.vz*h;
    const {wx,wy,wz,qx,qy,qz,qw}=this;
    this.qx+=.5*h*(wx*qw+wy*qz-wz*qy);this.qy+=.5*h*(wy*qw+wz*qx-wx*qz);
    this.qz+=.5*h*(wz*qw+wx*qy-wy*qx);this.qw+=.5*h*(-wx*qx-wy*qy-wz*qz);
    const n=1/Math.hypot(this.qx,this.qy,this.qz,this.qw);this.qx*=n;this.qy*=n;this.qz*=n;this.qw*=n;
    if(this.carValid&&this.vehicle&&this.age>CAR_CONTACT_TIME*.8&&this.age-this.carTouch<.1){
      // Riding the hood: the car's sway works the body off the nearer side.
      const v=this.vehicle,sx=Math.cos(v.yaw),sz=-Math.sin(v.yaw);
      const side=Math.sign((this.x-v.x)*sx+(this.z-v.z)*sz)||(this.ped.variant%2?1:-1);
      const push=12*h*clamp((this.age-CAR_CONTACT_TIME*.8)/.25,0,1);
      this.vx+=sx*side*push;this.vz+=sz*side*push;
    }
    let grounded=false,groundHit=0,carHit=0,hitX=0,hitY=0,hitZ=0,carX=0,carY=0,carZ=0;
    const p=this.tmp;
    for(let i=0;i<3;i++){
      const r=SPHERE_R[i];
      if(this.carValid&&this.vehicle){
        this.rotate(0,SPHERE_Y[i],0,false,p);
        const cx=this.x+p[0],cy=this.y+p[1],cz=this.z+p[2];
        const j=this.carContact(cx,cy,cz,r,h);
        if(j>carHit){carHit=j;carX=cx;carY=cy;carZ=cz}
        if(j>0)this.carTouch=this.age;
      }
      this.rotate(0,SPHERE_Y[i],0,false,p);
      const sx=this.x+p[0],sy=this.y+p[1],sz=this.z+p[2];
      const depth=this.groundAt[i]+r-sy;
      if(depth>0){
        grounded=true;
        const j=this.contact(sx,sy-r,sz,0,1,0,depth,0,0,GROUND_E,GROUND_MU,h);
        if(j>groundHit){groundHit=j;hitX=sx;hitY=sy-r;hitZ=sz}
      }
    }
    if(grounded){
      // Rolling resistance: a person does not roll like a log for long.
      const roll=Math.exp(-3.4*h);this.wx*=roll;this.wy*=roll;this.wz*=roll;
      const axis=this.rotate(0,1,0,false,p),along=this.wx*axis[0]+this.wy*axis[1]+this.wz*axis[2];
      const extra=along*(1-Math.exp(-6*h));
      this.wx-=axis[0]*extra;this.wy-=axis[1]*extra;this.wz-=axis[2]*extra;
    }
    const cool=this.cooldown;
    cool.ground-=h;cool.car-=h;cool.wall-=h;
    if(groundHit>MASS*1.6&&cool.ground<=0){cool.ground=.14;this.landings++;this.onContact?.('ground',hitX,hitY,hitZ,groundHit/MASS)}
    if(carHit>MASS*1.6&&cool.car<=0){cool.car=.18;this.onContact?.('car',carX,carY,carZ,carHit/MASS)}
    return grounded;
  }

  /** The striking vehicle as a moving solid: front, back and sides are walls, the top follows the hood, windscreen and roof. */
  private carContact(cx:number,cy:number,cz:number,r:number,h:number){
    const v=this.vehicle!,shape=this.shape;
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),sx=fz,sz=-fx;
    const dx=cx-v.x,dz=cz-v.z,u=dx*fx+dz*fz,w=dx*sx+dz*sz,yl=cy-v.bodyHeight;
    const end=shape.length/2,half=shape.width/2;
    if(Math.abs(u)>end+r||Math.abs(w)>half+r||yl<.3-r)return 0;
    // Once the strike is over, a body low on the road passes under the car (it is run over,
    // not bulldozed), and the front face no longer shoves a fallen person along.
    if(this.age>.25&&yl<.45)return 0;
    const top=carTop(shape,u,w);
    if(yl>top+r)return 0;
    const pens=[top+r-yl,end+r-u,u+end+r,half+r-Math.abs(w)];
    let best=0;
    for(let i=1;i<4;i++)if(pens[i]<pens[best])best=i;
    const depth=pens[best];
    if(depth<=0||(best===1&&this.age>.4))return 0;
    let nx=0,ny=0,nz=0;
    if(best===0){
      const slope=(carTop(shape,u+.03,w)-carTop(shape,u-.03,w))/.06;
      const n=1/Math.hypot(1,slope);nx=-slope*fx*n;ny=n;nz=-slope*fz*n;
    }else if(best===1){nx=fx;nz=fz}else if(best===2){nx=-fx;nz=-fz}else{const s=Math.sign(w)||1;nx=sx*s;nz=sz*s}
    return this.contact(cx-nx*r,cy-ny*r,cz-nz*r,nx,ny,nz,depth,this.carVX,this.carVZ,CAR_E,best===0?CAR_MU:.5,h);
  }

  /** Keeps the centre of mass out of walls; a wall strike reflects and damps the horizontal velocity. */
  private walls(fromX:number,fromZ:number){
    const ground=this.world.ground(fromX,fromZ,this.y+.6);
    const out=this.world.move(fromX,ground,fromZ,this.x,this.z);
    const ex=this.x-out.x,ez=this.z-out.z,blocked=Math.hypot(ex,ez);
    if(blocked<.005)return;
    this.x=out.x;this.z=out.z;
    const nx=-ex/blocked,nz=-ez/blocked,vn=this.vx*nx+this.vz*nz;
    if(vn<0){
      this.vx-=(1+WALL_E)*vn*nx;this.vz-=(1+WALL_E)*vn*nz;
      this.vx*=.7;this.vz*=.7;this.vy*=.8;
      this.wx+=nz*vn*.8;this.wz-=nx*vn*.8;
      if(this.cooldown.wall<=0&&-vn>1.5){this.cooldown.wall=.2;this.onContact?.('wall',this.x,this.y,this.z,-vn)}
    }
  }

  private settle(dt:number,grounded:boolean){
    const speed=Math.hypot(this.vx,this.vy,this.vz),spin=Math.hypot(this.wx,this.wy,this.wz);
    this.apex=Math.max(this.apex,this.y-COM-this.startY);
    if(grounded){this.maxFlight=Math.max(this.maxFlight,this.airborne);this.airborne=0}
    else this.airborne+=dt;
    this.still=grounded&&speed<.35&&spin<.9?this.still+dt:0;
    if(this.still>.22&&this.age>.5){this.phase='rest';this.vx=this.vy=this.vz=this.wx=this.wy=this.wz=0}
  }

  /** At rest: roll about the spine toward lying face up or face down, spine level, on the ground. */
  private rest(dt:number){
    const a=this.rotate(0,1,0,false,[0,0,0]),f=this.rotate(0,0,1,false,[0,0,0]);
    const up=f[1]>=0?1:-1;
    // The chest's target: straight up or down, perpendicular to the spine.
    let tx=-a[1]*a[0]*up,ty=up*(1-a[1]*a[1]),tz=-a[1]*a[2]*up;
    const tl=Math.hypot(tx,ty,tz);
    if(tl>1e-4){
      tx/=tl;ty/=tl;tz/=tl;
      const cx=f[1]*tz-f[2]*ty,cy=f[2]*tx-f[0]*tz,cz=f[0]*ty-f[1]*tx;
      const angle=Math.atan2(cx*a[0]+cy*a[1]+cz*a[2],f[0]*tx+f[1]*ty+f[2]*tz)*(1-Math.exp(-5*dt));
      this.rotateWorld(a[0],a[1],a[2],angle);
    }
    const lean=Math.asin(clamp(a[1],-1,1));
    if(Math.abs(lean)>1e-3){
      const hx=a[2],hz=-a[0],hl=Math.hypot(hx,hz);
      if(hl>1e-4)this.rotateWorld(hx/hl,0,hz/hl,lean*(1-Math.exp(-6*dt)));
    }
    const ground=Math.min(this.groundAt[0],this.groundAt[1],this.groundAt[2]);
    this.y+=(ground+.16-this.y)*(1-Math.exp(-10*dt));
  }

  private rotateWorld(ax:number,ay:number,az:number,angle:number){
    const s=Math.sin(angle/2),rx=ax*s,ry=ay*s,rz=az*s,rw=Math.cos(angle/2);
    const {qx,qy,qz,qw}=this;
    this.qx=rw*qx+rx*qw+ry*qz-rz*qy;this.qy=rw*qy-rx*qz+ry*qw+rz*qx;
    this.qz=rw*qz+rx*qy-ry*qx+rz*qw;this.qw=rw*qw-rx*qx-ry*qy-rz*qz;
    const n=1/Math.hypot(this.qx,this.qy,this.qz,this.qw);this.qx*=n;this.qy*=n;this.qz*=n;this.qw*=n;
  }

  /** Root (soles) world position for the current orientation. */
  private root(out:number[]){
    this.rotate(0,COM,0,false,out);
    out[0]=this.x-out[0];out[1]=this.y-out[1];out[2]=this.z-out[2];
    return out;
  }

  private beginRise(){
    const a=this.rotate(0,1,0,false,[0,0,0]),f=this.rotate(0,0,1,false,[0,0,0]);
    // Face down: push up and stand facing where the head lay. Face up: sit up toward the feet.
    const faceDown=f[1]<0;
    const yaw=Math.atan2(faceDown?a[0]:-a[0],faceDown?a[2]:-a[2]);
    const r=this.root([0,0,0]);
    this.standYaw=Math.hypot(a[0],a[2])>.2?yaw:this.yaw0;
    const ground=this.world.ground(this.x,this.z,this.y+.6);
    this.rise={x:this.x,z:this.z,fromX:r[0],fromZ:r[2],fromY:r[1],qx:this.qx,qy:this.qy,qz:this.qz,qw:this.qw,yaw:this.standYaw,ground};
    this.phase='getup';this.vx=this.vy=this.vz=this.wx=this.wy=this.wz=0;
  }

  /** Lying to a crouch over the hips' spot, then standing; timed by the remaining stun. */
  private stepRise(ped:Ped){
    const rise=this.rise!;
    const s=clamp(1-ped.stun/GET_UP_SECONDS,0,1);
    const turn=smooth(s/.6),stand=smooth((s-.55)/.45);
    const half=rise.yaw/2,uy=Math.sin(half),uw=Math.cos(half);
    let dot=rise.qy*uy+rise.qw*uw,sign=1;
    if(dot<0){dot=-dot;sign=-1}
    let a=1-turn,b=turn;
    if(dot<.9995){const th=Math.acos(clamp(dot,-1,1)),sn=Math.sin(th);a=Math.sin((1-turn)*th)/sn;b=Math.sin(turn*th)/sn}
    this.qx=a*rise.qx;this.qy=a*rise.qy+b*uy*sign;this.qz=a*rise.qz;this.qw=a*rise.qw+b*uw*sign;
    const n=1/Math.hypot(this.qx,this.qy,this.qz,this.qw);this.qx*=n;this.qy*=n;this.qz*=n;this.qw*=n;
    ped.crouch=s<.88;
    this.limbs.release(s);
    const rootX=rise.fromX+(rise.x-rise.fromX)*turn,rootZ=rise.fromZ+(rise.z-rise.fromZ)*turn;
    const rootY=rise.fromY+(rise.ground-.22*(1-stand)-rise.fromY)*turn;
    const r=this.rotate(0,COM,0,false,this.tmp);
    this.x=rootX+r[0];this.y=rootY+r[1];this.z=rootZ+r[2];
    this.writePose(ped,0);
    ped.pace=0;
  }

  /** Drops the body without moving the person (someone else placed them). */
  abandon(ped:Ped){
    if(ped.impact===this){ped.impact=undefined;ped.crouch=false}
    this.phase='done';
  }

  private finish(ped:Ped){
    if(this.phase!=='getup')this.beginRise();
    const rise=this.rise!;
    ped.x=rise.x;ped.z=rise.z;ped.y=this.y0;ped.yaw=rise.yaw;
    ped.crouch=false;ped.pace=0;
    this.travel=Math.hypot(rise.x-this.startX,rise.z-this.startZ);
    if(ped.impact===this)ped.impact=undefined;
    this.phase='done';
  }

  /** Writes the root frame into the person: position, then lift/roll/pitch/spin over Ped.draw's stunned pose. */
  private writePose(ped:Ped,dt:number){
    const r=this.root(this.tmp2);
    const groundY=this.world.ground(r[0],r[2],r[1]+1.2);
    ped.x=r[0];ped.z=r[2];ped.y=groundY;
    // Euler YXZ of the body quaternion, as Models.at() builds it (pitch x, yaw y, lean z).
    const {qx:x,qy:y,qz:z,qw:w}=this;
    const m13=2*(x*z+y*w),m23=2*(y*z-x*w),m33=1-2*(x*x+y*y),m21=2*(x*y+z*w),m22=1-2*(x*x+z*z),m31=2*(x*z-y*w),m11=1-2*(y*y+z*z);
    const pitch=Math.asin(-clamp(m23,-1,1));
    let yaw:number,lean:number;
    if(Math.abs(m23)<.9999){yaw=Math.atan2(m13,m33);lean=Math.atan2(m21,m22)}
    else{yaw=Math.atan2(-m31,m11);lean=0}
    // Ped.draw adds these to its stunned pose: a drop of 0.65 m and a lean of 1.15 rad.
    const stunned=ped.stun>0&&ped.streetFall===0;
    this.lift=r[1]-groundY+(stunned?.65:0);
    this.roll=lean-(stunned?1.15:0);
    this.pitch=pitch;
    this.spin=angleDelta(ped.yaw,yaw);
    // Limbs: windmill in the air, flop while sliding, sprawl when still.
    if(dt>0){
      const spin=Math.hypot(this.wx,this.wy,this.wz),speed=Math.hypot(this.vx,this.vz);
      const target=this.phase==='rest'?.42:this.airborne>.05?1:clamp(.35+speed*.12+spin*.05,.35,.9);
      this.flail+=(target-this.flail)*(1-Math.exp(-8*dt));
      ped.pace=this.flail;
      if(this.phase==='rest')ped.stride+=angleDelta(ped.stride,this.sprawl)*(1-Math.exp(-4*dt));
      else ped.stride+=dt*(4+spin*.9+speed*.6);
    }
  }
}

type Counters={hitStops:number;cameraImpulses:number;sounds:number;strikes:number};
/** What `__game.realism().impact` reports. */
export type ImpactCuesProof=ImpactCuesStats&Readonly<{
  /** Bodies thrown, lying or getting up. */
  tumbling:number;
  particleCapacity:number;sounds:number;strikes:number;
  /** Length of the latest hit-stop, seconds. */
  hitStopSeconds:number;
  /** The latest strike and its body so far: speed (m/s), strength, hit-stop, phase, apex (m), longest flight (s), travel (m). */
  last:Readonly<{speed:number;strength:number;stop:number;age:number;phase:StruckPhase;apex:number;flight:number;
    travel:number;landings:number}>|null;
}>;

/** Car-hit and crash feedback. One instance per game, on every preset. */
export class ImpactCues implements ImpactCuesHook {
  private budget:RealismBudget;
  private stop=0;private stopCooldown=0;private stopLength=0;
  private readonly bodies:StruckBody[]=[];
  private particles?:ImpactParticles;private particlesLoading=false;private visible=true;
  private readonly counters:Counters={hitStops:0,cameraImpulses:0,sounds:0,strikes:0};
  private eyeX=0;private eyeY=0;private eyeZ=0;private viewX=0;private viewZ=1;
  private playerCooldown=0;private crashCooldown=0;private lastCrash=0;
  private last:{body:StruckBody;speed:number;strength:number;stop:number}|null=null;
  private readonly world:StruckWorld;
  private readonly unsubscribe:()=>void;

  constructor(private readonly context:ImpactCuesContext){
    this.budget=context.budget;
    this.world={ground:(x,z,ceiling)=>context.ground(x,z,ceiling),
      move:(x,y,z,toX,toZ)=>context.moveActor(x,y,z,toX,y,toZ)};
    this.loadParticles();
    this.unsubscribe=breakaway.onBreak(event=>this.knocked(event));
  }

  /** Street furniture knocked flat by a car: a clank, a puff of grit at its base, a small jolt. */
  private knocked(event:BreakawayEvent){
    const strength=clamp((event.speed-3)/16,.15,.75)*event.clank,gain=this.distanceGain(event.x,event.y,event.z);
    this.sound(strength,'wall',gain);
    this.burst('dust',event.x,.2,event.z,event.dirX*event.speed*.35,event.dirZ*event.speed*.35,clamp(event.speed/22,.2,.7));
    this.shake(event.dirX,event.dirZ,.1+.15*strength*gain);
  }

  get timeScale(){return this.stop>0?HIT_STOP_SCALE:1}

  update(dt:number){
    if(this.stop>0){this.stop-=dt;if(this.stop<=0){this.stop=0;this.stopCooldown=HIT_STOP_COOLDOWN}}
    else if(this.stopCooldown>0)this.stopCooldown=Math.max(0,this.stopCooldown-dt);
    this.playerCooldown=Math.max(0,this.playerCooldown-dt);
    this.crashCooldown=Math.max(0,this.crashCooldown-dt);
  }

  frame(dt:number,camera:T.Camera){
    const e=camera.matrixWorld.elements;
    this.eyeX=e[12];this.eyeY=e[13];this.eyeZ=e[14];
    const fl=Math.hypot(e[8],e[10]);
    if(fl>1e-4){this.viewX=-e[8]/fl;this.viewZ=-e[10]/fl}
    for(let i=this.bodies.length-1;i>=0;i--){
      const body=this.bodies[i];
      if(body.phase!=='done'&&body.ped.impact===body&&body.ped.stun<=0)body.abandon(body.ped);
      if(body.phase==='done'||body.ped.impact!==body)this.bodies.splice(i,1);
    }
    this.particles?.update(dt,camera);
  }

  private distanceGain(x:number,y:number,z:number){
    return clamp(1.15/(1+Math.hypot(x-this.eyeX,y-this.eyeY,z-this.eyeZ)*.09),0,1);
  }

  private sound(strength:number,kind:ImpactSound,gain:number){
    if(this.context.audio.impact(strength,kind,gain))this.counters.sounds++;
  }

  private burst(kind:ParticleBurst,x:number,y:number,z:number,vx:number,vz:number,strength:number){
    this.particles?.spawn(kind,x,y,z,vx,vz,strength);
  }

  private hitStop(speed:number){
    if(this.stopCooldown>0||this.stop>0||this.context.online()||this.context.reducedMotion())return 0;
    const length=hitStopSeconds(speed);
    if(length<=0)return 0;
    this.stop=this.stopLength=length;this.counters.hitStops++;
    return length;
  }

  private shake(dx:number,dz:number,strength:number){
    if(strength<=.01||this.context.reducedMotion())return;
    this.context.camera.impulse(dx,dz,strength);this.counters.cameraImpulses++;
  }

  glowHit(ped:Ped,yaw:number){
    this.daze(ped,Math.sin(yaw)*5.6,Math.cos(yaw)*5.6,.36,2.95);
  }

  driverPulled(ped:Ped,awayX:number,awayZ:number){
    this.daze(ped,awayX*3.2,awayZ*3.2,.23,2.55);
  }

  private daze(ped:Ped,vx:number,vz:number,strength:number,stun:number){
    const event:ImpactEvent={x:ped.x,y:ped.y+.8,z:ped.z,vx,vz,strength};
    const body=new StruckBody(ped,null,this.world,event);
    ped.stun=stun;
    ped.streetFall=0;
    ped.impact=body;
    this.bodies.push(body);
    this.context.skinned()?.impact(ped,event);
    this.counters.strikes++;
  }

  pedHit(ped:Ped,vehicle:Vehicle){
    let vx=vehicle.vx,vz=vehicle.vz;
    if(Math.hypot(vx,vz)<1e-3){vx=Math.sin(vehicle.yaw)*vehicle.speed;vz=Math.cos(vehicle.yaw)*vehicle.speed}
    const speed=Math.hypot(vx,vz),strength=impactStrength(speed);
    const event:ImpactEvent={x:ped.x,y:ped.y+.5,z:ped.z,vx,vz,strength};
    const body:StruckBody=new StruckBody(ped,vehicle,this.world,event,
      (kind,x,y,z,closing)=>this.bodyContact(kind,x,y,z,closing,body));
    ped.impact=body;
    // A ragdoll (package C2) may take the visuals; the body still carries the person's position.
    this.context.skinned()?.impact(ped,event);
    // Harder strikes keep the person down a little longer; 3 s stays the floor.
    ped.stun=Math.max(ped.stun,3+1.4*strength);
    this.bodies.push(body);
    this.counters.strikes++;
    const stop=this.hitStop(speed);
    this.last={body,speed,strength,stop};
    const gain=this.distanceGain(ped.x,ped.y+1,ped.z);
    this.sound(strength,'body',gain);
    const driven=vehicle.occupied;
    // The driver feels a person as a thud; a nearby onlooker's view jolts less.
    this.shake(vx,vz,(driven?.4:.28)*(.35+.65*strength)*Math.min(1,gain*1.4));
    if(driven)this.context.pad.impact(speed*.7,'traffic');
    const n=1/Math.max(1e-3,speed);
    this.burst('debris',ped.x-vx*n*.3,ped.y+.5,ped.z-vz*n*.3,vx,vz,strength);
  }

  private bodyContact(kind:'ground'|'car'|'wall',x:number,y:number,z:number,closing:number,body:StruckBody){
    const strength=clamp((closing-1.5)/7,.1,1),gain=this.distanceGain(x,y,z);
    if(kind==='car'){this.sound(strength*.8,'body',gain*.8);return}
    this.sound(strength,'land',gain);
    this.burst('dust',x,y,z,body.vx,body.vz,strength);
    if(strength>.45)this.shake(x-this.eyeX,z-this.eyeZ,.14*strength*gain);
  }

  playerHit(vehicle:Vehicle){
    if(this.playerCooldown>0)return;
    this.playerCooldown=.4;
    const speed=Math.abs(vehicle.speed),strength=impactStrength(speed);
    this.shake(vehicle.vx||Math.sin(vehicle.yaw),vehicle.vz||Math.cos(vehicle.yaw),.55+.45*strength);
    this.sound(strength,'body',1);
    this.context.pad.impact(speed,'traffic');
  }

  crash(strength:number,reason:'wall'|'traffic'){
    // Repeated reports while grinding along a wall only re-trigger when the hit grows.
    if(this.crashCooldown>0&&strength<this.lastCrash*1.4)return;
    this.crashCooldown=.3;this.lastCrash=strength;
    const s=clamp((strength-3)/20,.08,1);
    this.sound(s,reason,1);
    this.shake(this.viewX,this.viewZ,.25+.75*s);
  }

  private loadParticles(){
    if(this.budget.impactParticles<=0||this.particles||this.particlesLoading)return;
    this.particlesLoading=true;
    import('../world/impactParticles').then(m=>{
      this.particlesLoading=false;
      if(this.budget.impactParticles<=0||this.particles)return;
      this.particles=new m.ImpactParticles(this.context.scene,this.budget.impactParticles,
        (x,z,ceiling)=>this.context.ground(x,z,ceiling));
      this.particles.setVisible(this.visible);
    },()=>{this.particlesLoading=false});
  }

  setBudget(budget:RealismBudget){
    this.budget=budget;
    if(budget.impactParticles<=0){this.particles?.dispose();this.particles=undefined}
    else if(this.particles)this.particles.setCapacity(budget.impactParticles);
    else this.loadParticles();
  }
  setVisible(visible:boolean){this.visible=visible;this.particles?.setVisible(visible)}

  stats():ImpactCuesProof{
    const last=this.last,body=last?.body;
    return {timeScale:this.timeScale,hitStops:this.counters.hitStops,cameraImpulses:this.counters.cameraImpulses,
      particles:this.particles?.count??0,ragdolls:this.context.skinned()?.stats().ragdolls??0,
      tumbling:this.bodies.length,particleCapacity:this.particles?.capacity??0,sounds:this.counters.sounds,
      strikes:this.counters.strikes,hitStopSeconds:this.stopLength,
      last:last&&body?{speed:last.speed,strength:last.strength,stop:last.stop,age:body.age,phase:body.phase,
        apex:body.apex,flight:Math.max(body.maxFlight,body.airborne),landings:body.landings,
        travel:body.phase==='done'?body.travel:Math.hypot(body.x-body.startX,body.z-body.startZ)}:null};
  }
  dispose(){this.unsubscribe();this.particles?.dispose();this.particles=undefined;this.bodies.length=0}
}
