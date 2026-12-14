// Ragdolls for struck skinned people (package C2). A custom verlet body, not
// Rapier: the physics world is vehicle-only and test-pinned, and a person needs
// only 18 points. Points sit on the joints and are held by bone-length sticks,
// soft range sticks (spine, neck, twist) and anti-fold limits (knees and elbows
// bend one way, no folding through the torso). They collide with the walkable
// ground and, briefly, with the striking car's body.
//
// The rig's bones are driven from the points every frame: torso frames from
// rigid point triangles, limbs by swinging each bone onto its point-to-point
// direction. Only rotations are written, so limbs never stretch.
//
// Flow per struck person: start() takes the current animated pose and launches
// it from the car's velocity; the body tumbles, lands, settles and lies still;
// when the impact cue's body begins to get up (the last GET_UP seconds of the
// stun) the pose blends through a crouch to the standing idle. Gameplay
// position stays with the impact cue's StruckBody (it also moves the person);
// the ragdoll is softly pulled toward it so the two never drift far apart.
import * as T from 'three';
import type {ImpactEvent} from '../core/realismHooks';
import type {Ped} from '../entities/ped';
import type {Vehicle} from '../entities/vehicle';
import {carShape,carTop,GET_UP_SECONDS,type CarShape} from '../systems/impactCues';
import type {Rig} from './pool';
import {bendBody} from './pose';
import type {RagdollController} from './types';

const G=9.81;
/** Solver substep, seconds. */
export const RAGDOLL_STEP=1/120;
const ITERATIONS=10;
/**
 * Longest stretch simulated per rendered frame, and the substeps that keep it at RAGDOLL_STEP: at
 * low frame rates (High/Ultra may run 4-10 fps) the car's sweep and the solver cover the same time.
 */
const MAX_FRAME=.25,MAX_STEPS=30;
/** The striking car pushes the body out of its whole box this long; afterwards only its top (hood, screen, roof) holds it. */
export const CAR_PUSH_SECONDS=.4;
/** The car stops being a surface after this long, or once the body has left it. */
const CAR_SURFACE_SECONDS=3;
/** Tumbling longer than this is damped harder until the body comes to rest. */
export const RAGDOLL_MAX_TUMBLE=1.6;
/** The impact cue's body follows the ragdoll (against walls) up to this far (m), over ground within FOLLOW_STEP (m), at up to FOLLOW_SPEED m/s. */
export const FOLLOW_GAP=12,FOLLOW_STEP=.3,FOLLOW_SPEED=40;
/** Fastest the tether moves the ragdoll back toward the impact cue's body where it cannot follow, m/s. */
export const TETHER_DRIFT=2.5;
/** Rebound off the car's shell for strikes faster than CAR_BOUNCE_SPEED m/s. */
export const CAR_BOUNCE=.3,CAR_BOUNCE_SPEED=1.5;
/** Upward launch: LIFT_PER m/s for every m/s of strike speed above LIFT_FROM (the hood edge as a fulcrum). */
export const LIFT_FROM=3,LIFT_PER=.3;
/** A limp knee: hip-to-ankle is softly held under this share of the straight leg (about 25 degrees of bend), with stiffness KNEE_SOFT per pass. */
export const KNEE_REST=.975,KNEE_SOFT=.1;
/** Leg spread: thighs at most LEG_SPREAD radians apart (stiffness SPREAD_SOFT per pass), ankles at most SPLIT_ANKLES leg lengths apart (SPLIT_SOFT). */
export const LEG_SPREAD=65*Math.PI/180,SPREAD_SOFT=.35,SPLIT_ANKLES=.9,SPLIT_SOFT=.5;
/** Asleep, the bones are rewritten only once the rig group's matrix has moved by more than this since they were (1 mm, or about 0.06 degrees). */
export const SLEEP_DRIFT=1e-3;
/** Seconds of the blend from the lying pose to the standing idle (inside the impact cue's get-up). */
export const RAGDOLL_BLEND=Math.min(.9,GET_UP_SECONDS);

/** The 18 points: name, bone they sit on, mass (kg), collision radius (m). */
export const POINTS=[
  ['pelvis','pelvis',11,.14],['spine','spine_02',8,.13],['chest','spine_03',13,.14],['head','head',6,.105],
  ['shoulderL','upperarm_l',2.6,.065],['elbowL','lowerarm_l',1.6,.05],['handL','hand_l',.8,.045],
  ['shoulderR','upperarm_r',2.6,.065],['elbowR','lowerarm_r',1.6,.05],['handR','hand_r',.8,.045],
  ['hipL','thigh_l',6,.085],['kneeL','calf_l',3.6,.06],['ankleL','foot_l',1.3,.065],['toeL','ball_l',.4,.04],
  ['hipR','thigh_r',6,.085],['kneeR','calf_r',3.6,.06],['ankleR','foot_r',1.3,.065],['toeR','ball_r',.4,.04],
] as const;
export type PointName=typeof POINTS[number][0];
export const P=Object.fromEntries(POINTS.map(([name],i)=>[name,i])) as Record<PointName,number>;
export const POINT_COUNT=POINTS.length;

/** loose: a limp-muscle limit, skipped while both ends rest on the ground (so it never fights the floor's friction). */
type Stick={a:number;b:number;min:number;max:number;k:number;loose?:boolean};
/** A hinge: point j must stay on one side (sign) of the line a-b, measured along a body frame's forward. */
type Hinge={a:number;j:number;b:number;sign:number;slack:number;k:number;frame:'pelvis'|'chest'};
type Apart={a:number;b:number;min:number};

/** The striking car as the solver sees it: its pose now and one solver frame ago. */
export type RagdollCar={
  x:number;z:number;yaw:number;base:number;
  fromX:number;fromZ:number;fromYaw:number;fromBase:number;
  shape:CarShape;
  /** Seconds since the strike. */
  age:number;
};

export type RagdollGround=(x:number,z:number,ceiling?:number)=>number;

const GROUND_MU=.85,CAR_MU=.32,WALL_SLACK=.002;
/** Below this sliding speed (m/s) a point on the ground sticks. */
const STATIC_SLIP=.05;
/** m/s a point may leave the car's surface faster than the surface moves. */
const POP=2.5;

/**
 * The point body. Pure numbers (no three.js), so it is unit tested on its own.
 * World metres, +y up.
 */
export class RagdollSolver {
  readonly pos=new Float64Array(POINT_COUNT*3);
  readonly prev=new Float64Array(POINT_COUNT*3);
  readonly invMass=new Float64Array(POINT_COUNT);
  readonly radius=new Float64Array(POINT_COUNT);
  /** Ground height under each point, refreshed once per step(). */
  readonly groundY=new Float64Array(POINT_COUNT);
  /** Points touching the ground (1) or the car (2) in the last substep. */
  readonly touching=new Uint8Array(POINT_COUNT);
  private sticks:Stick[]=[];
  private hinges:Hinge[]=[];
  private aparts:Apart[]=[];
  /** Seconds simulated. */
  age=0;
  /** Seconds the body has been nearly motionless in a row. */
  calm=0;
  /** Extra damping, 0 while tumbling freely, rising after RAGDOLL_MAX_TUMBLE. */
  private drag=0;
  private h=RAGDOLL_STEP;
  /** Once the body settles, the limp-muscle limits (loose sticks, leg spread) let go for good: a lying body must not creep. */
  private settled=false;
  /** Car contact bookkeeping. */
  carTouch=-1;
  /** Points on the ground after the last step. */
  grounded=0;
  /** Largest point speed after the last step, m/s. */
  maxSpeed=0;
  private readonly fwd=[0,0,1];

  constructor(){
    POINTS.forEach(([,,mass,radius],i)=>{this.invMass[i]=1/mass;this.radius[i]=radius});
  }

  /** Places the points (world metres) with velocities (m/s) and builds the constraints from this pose. */
  init(points:ArrayLike<number>,velocities:ArrayLike<number>){
    for(let i=0;i<POINT_COUNT*3;i++){this.pos[i]=points[i];this.prev[i]=points[i]-velocities[i]*this.h}
    this.age=0;this.calm=0;this.drag=0;this.grounded=0;this.carTouch=-1;this.maxSpeed=0;this.settled=false;
    this.build();
  }

  private dist(a:number,b:number){
    const p=this.pos;
    return Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2]);
  }

  private build(){
    const s:Stick[]=this.sticks=[],d=(a:number,b:number)=>this.dist(a,b);
    const rigid=(a:number,b:number)=>{const l=d(a,b);s.push({a,b,min:l,max:l,k:1})};
    const range=(a:number,b:number,lo:number,hi:number,k=.6)=>{const l=d(a,b);s.push({a,b,min:l*lo,max:l*hi,k})};
    // Bones.
    rigid(P.pelvis,P.spine);rigid(P.spine,P.chest);rigid(P.chest,P.head);
    rigid(P.chest,P.shoulderL);rigid(P.chest,P.shoulderR);rigid(P.shoulderL,P.shoulderR);
    rigid(P.spine,P.shoulderL);rigid(P.spine,P.shoulderR);
    rigid(P.pelvis,P.hipL);rigid(P.pelvis,P.hipR);rigid(P.hipL,P.hipR);
    rigid(P.spine,P.hipL);rigid(P.spine,P.hipR);
    for(const side of ['L','R'] as const){
      const sh=P[`shoulder${side}`],el=P[`elbow${side}`],ha=P[`hand${side}`];
      const hi=P[`hip${side}`],kn=P[`knee${side}`],an=P[`ankle${side}`],to=P[`toe${side}`];
      rigid(sh,el);rigid(el,ha);rigid(hi,kn);rigid(kn,an);rigid(an,to);
      // The foot keeps its angle to the shin (about +-25 degrees).
      const shin=d(kn,an),foot=d(an,to),now=d(kn,to);
      const at=(deg:number)=>Math.sqrt(shin*shin+foot*foot-2*shin*foot*Math.cos(deg*Math.PI/180));
      const rest=Math.acos(Math.max(-1,Math.min(1,(shin*shin+foot*foot-now*now)/(2*shin*foot))))*180/Math.PI;
      s.push({a:kn,b:to,min:Math.min(now,at(Math.max(70,rest-25))),max:Math.max(now,at(Math.min(150,rest+25))),k:.8});
      // Elbows and knees do not fold flat: hand-to-shoulder and ankle-to-hip at least a third of the limb.
      s.push({a:sh,b:ha,min:(d(sh,el)+d(el,ha))*.3,max:Infinity,k:.9});
      s.push({a:hi,b:an,min:(d(hi,kn)+d(kn,an))*.36,max:Infinity,k:.9});
      // A limp knee does not lock straight: a soft pull toward a slight bend (KNEE_REST of full reach).
      s.push({a:hi,b:an,min:0,max:(d(hi,kn)+d(kn,an))*KNEE_REST,k:KNEE_SOFT,loose:true});
      // Thighs do not swing into the chest.
      s.push({a:kn,b:P.chest,min:.5,max:Infinity,k:.8});
      s.push({a:an,b:P.pelvis,min:.34,max:Infinity,k:.6});
      s.push({a:el,b:P.pelvis,min:.16,max:Infinity,k:.5});
    }
    // The legs do not do the splits: ankles stay within a limp spread of each other (the thighs' angle: solveSpread).
    {
      const leg=d(P.hipL,P.kneeL)+d(P.kneeL,P.ankleL);
      s.push({a:P.ankleL,b:P.ankleR,min:0,max:leg*SPLIT_ANKLES,k:SPLIT_SOFT,loose:true});
    }
    // Spine and neck bend within limits; the torso twists a little.
    range(P.pelvis,P.chest,.86,1.005,.8);
    range(P.hipL,P.chest,.87,1.08);range(P.hipR,P.chest,.87,1.08);
    range(P.shoulderL,P.hipR,.9,1.07,.5);range(P.shoulderR,P.hipL,.9,1.07,.5);
    range(P.shoulderL,P.pelvis,.88,1.06,.5);range(P.shoulderR,P.pelvis,.88,1.06,.5);
    range(P.head,P.shoulderL,.84,1.12,.7);range(P.head,P.shoulderR,.84,1.12,.7);
    range(P.head,P.spine,.9,1.03,.7);
    this.hinges=[
      // Knees bend forward of the hip-ankle line, elbows behind the shoulder-hand line.
      {a:P.hipL,j:P.kneeL,b:P.ankleL,sign:1,slack:.01,k:.7,frame:'pelvis'},
      {a:P.hipR,j:P.kneeR,b:P.ankleR,sign:1,slack:.01,k:.7,frame:'pelvis'},
      {a:P.shoulderL,j:P.elbowL,b:P.handL,sign:-1,slack:.03,k:.35,frame:'chest'},
      {a:P.shoulderR,j:P.elbowR,b:P.handR,sign:-1,slack:.03,k:.35,frame:'chest'},
      // The lower back arches only a little.
      {a:P.pelvis,j:P.spine,b:P.chest,sign:-1,slack:.035,k:.6,frame:'pelvis'},
    ];
    this.aparts=[
      {a:P.kneeL,b:P.kneeR,min:.13},{a:P.ankleL,b:P.ankleR,min:.12},{a:P.toeL,b:P.toeR,min:.1},
      {a:P.handL,b:P.head,min:.13},{a:P.handR,b:P.head,min:.13},
      {a:P.kneeL,b:P.head,min:.4},{a:P.kneeR,b:P.head,min:.4},{a:P.ankleL,b:P.head,min:.4},{a:P.ankleR,b:P.head,min:.4},
    ];
  }

  /** Forward of the pelvis or chest frame (+x left, +y up, +z forward of the body). */
  private forward(frame:'pelvis'|'chest',out:number[]){
    const p=this.pos;
    const [l,r,lo,hi]=frame==='pelvis'?[P.hipL,P.hipR,P.pelvis,P.spine]:[P.shoulderL,P.shoulderR,P.spine,P.chest];
    const sx=p[l*3]-p[r*3],sy=p[l*3+1]-p[r*3+1],sz=p[l*3+2]-p[r*3+2];
    const ux=p[hi*3]-p[lo*3],uy=p[hi*3+1]-p[lo*3+1],uz=p[hi*3+2]-p[lo*3+2];
    let fx=sy*uz-sz*uy,fy=sz*ux-sx*uz,fz=sx*uy-sy*ux;
    const n=Math.hypot(fx,fy,fz)||1;fx/=n;fy/=n;fz/=n;
    out[0]=fx;out[1]=fy;out[2]=fz;
    return out;
  }

  /**
   * Advances dt seconds in fixed substeps. ground gives the walkable height;
   * car is the striking vehicle while it still counts (null afterwards).
   */
  step(dt:number,ground:RagdollGround,car:RagdollCar|null){
    if(!(dt>0))return;
    const n=POINT_COUNT,p=this.pos,q=this.prev;
    for(let i=0;i<n;i++)this.groundY[i]=ground(p[i*3],p[i*3+2],p[i*3+1]+.7);
    const steps=Math.min(MAX_STEPS,Math.max(1,Math.round(dt/RAGDOLL_STEP))),h=dt/steps;
    if(car&&car.age>CAR_SURFACE_SECONDS)car=null;
    for(let s=0;s<steps;s++){
      const scale=h/this.h;this.h=h;
      this.age+=h;
      this.drag=this.age>RAGDOLL_MAX_TUMBLE&&this.grounded>=4?Math.min(9,this.drag+h*14):Math.max(0,this.drag-h*20);
      // Settling drag damps sliding and rising, never falling (a body still in the air drops freely).
      const air=Math.exp(-.12*h),keep=Math.exp(-(.12+this.drag)*h);
      for(let i=0;i<n*3;i++){
        let v=(p[i]-q[i])*scale;
        v*=i%3===1&&v<0?air:keep;
        q[i]=p[i];
        p[i]+=v;
      }
      for(let i=0;i<n;i++){p[i*3+1]-=G*h*h;if(this.touching[i]===2)this.touching[i]=0}
      const f=car?(s+1)/steps:0;
      for(let it=0;it<ITERATIONS;it++){
        this.solveSticks();
        this.solveHinges();
        this.solveApart();
        this.solveSpread();
        this.solveTorso();
        if(car)this.collideCar(car,f,1/steps,h,it===ITERATIONS-1);
        this.collideGround(it===ITERATIONS-1);
      }
    }

    let fastest=0;
    for(let i=0;i<n;i++)fastest=Math.max(fastest,Math.hypot(p[i*3]-q[i*3],p[i*3+1]-q[i*3+1],p[i*3+2]-q[i*3+2])/h);
    this.maxSpeed=fastest;
    let grounded=0;for(let i=0;i<n;i++)if(this.touching[i]===1)grounded++;
    this.grounded=grounded;
    this.calm=fastest<.4&&grounded>=4?this.calm+dt:0;
    if(this.calm>.1||this.drag>3)this.settled=true;
  }

  private solveSticks(){
    const p=this.pos,w=this.invMass;
    for(const s of this.sticks){
      if(s.loose&&(this.settled||this.touching[s.a]===1&&this.touching[s.b]===1))continue;
      const a=s.a*3,b=s.b*3;
      const dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2];
      const l=Math.hypot(dx,dy,dz);
      if(l<1e-9)continue;
      const target=l<s.min?s.min:l>s.max?s.max:l;
      if(target===l)continue;
      const c=(l-target)/(l*(w[s.a]+w[s.b]))*s.k;
      p[a]+=dx*c*w[s.a];p[a+1]+=dy*c*w[s.a];p[a+2]+=dz*c*w[s.a];
      p[b]-=dx*c*w[s.b];p[b+1]-=dy*c*w[s.b];p[b+2]-=dz*c*w[s.b];
    }
  }

  private solveHinges(){
    const p=this.pos,f=this.fwd;
    for(const h of this.hinges){
      this.forward(h.frame,f);
      const a=h.a*3,j=h.j*3,b=h.b*3;
      const mx=(p[a]+p[b])/2,my=(p[a+1]+p[b+1])/2,mz=(p[a+2]+p[b+2])/2;
      const along=((p[j]-mx)*f[0]+(p[j+1]-my)*f[1]+(p[j+2]-mz)*f[2])*h.sign;
      const err=-h.slack-along;
      if(err<=0)continue;
      const c=err*h.k*h.sign;
      // The joint moves two thirds of the way, its neighbours the rest.
      p[j]+=f[0]*c*.67;p[j+1]+=f[1]*c*.67;p[j+2]+=f[2]*c*.67;
      for(const o of [a,b]){p[o]-=f[0]*c*.165;p[o+1]-=f[1]*c*.165;p[o+2]-=f[2]*c*.165}
    }
  }

  private solveApart(){
    const p=this.pos,w=this.invMass;
    for(const s of this.aparts){
      const a=s.a*3,b=s.b*3;
      const dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2],l=Math.hypot(dx,dy,dz);
      if(l>=s.min||l<1e-9)continue;
      const c=(l-s.min)/(l*(w[s.a]+w[s.b]))*.8;
      p[a]+=dx*c*w[s.a];p[a+1]+=dy*c*w[s.a];p[a+2]+=dz*c*w[s.a];
      p[b]-=dx*c*w[s.b];p[b+1]-=dy*c*w[s.b];p[b+2]-=dz*c*w[s.b];
    }
  }

  /** The thighs open at most LEG_SPREAD apart: past it both knees swing back toward each other about their hips. */
  private solveSpread(){
    // Legs lying on the ground keep where friction holds them (no fight with the floor).
    if(this.settled||this.touching[P.kneeL]===1&&this.touching[P.kneeR]===1)return;
    const p=this.pos;
    const hl=P.hipL*3,kl=P.kneeL*3,hr=P.hipR*3,kr=P.kneeR*3;
    const ax=p[kl]-p[hl],ay=p[kl+1]-p[hl+1],az=p[kl+2]-p[hl+2],al=Math.hypot(ax,ay,az);
    const bx=p[kr]-p[hr],by=p[kr+1]-p[hr+1],bz=p[kr+2]-p[hr+2],bl=Math.hypot(bx,by,bz);
    if(al<1e-6||bl<1e-6)return;
    const cos=(ax*bx+ay*by+az*bz)/(al*bl),angle=Math.acos(Math.max(-1,Math.min(1,cos)));
    if(angle<=LEG_SPREAD||angle>Math.PI-1e-3)return;
    // Each thigh turns by half the excess toward the other, in the plane the two span.
    const turn=(angle-LEG_SPREAD)*.5*SPREAD_SOFT,sin=Math.sin(angle);
    for(const [k,h,ux,uy,uz,l,vx,vy,vz] of [[kl,hl,ax/al,ay/al,az/al,al,bx/bl,by/bl,bz/bl],[kr,hr,bx/bl,by/bl,bz/bl,bl,ax/al,ay/al,az/al]] as const){
      // Unit vector in the plane, perpendicular to u, toward v.
      const px=(vx-ux*cos)/sin,py=(vy-uy*cos)/sin,pz=(vz-uz*cos)/sin;
      const c=Math.cos(turn),s=Math.sin(turn);
      p[k]=p[h]+(ux*c+px*s)*l;p[k+1]=p[h+1]+(uy*c+py*s)*l;p[k+2]=p[h+2]+(uz*c+pz*s)*l;
    }
  }

  /** Hands, elbows and knees stay out of the torso (a capsule from the pelvis to the chest). */
  private solveTorso(){
    const p=this.pos,w=this.invMass;
    const ax=p[P.pelvis*3],ay=p[P.pelvis*3+1],az=p[P.pelvis*3+2];
    const bx=p[P.chest*3]-ax,by=p[P.chest*3+1]-ay,bz=p[P.chest*3+2]-az,bl=bx*bx+by*by+bz*bz;
    if(bl<1e-9)return;
    for(const i of [P.elbowL,P.handL,P.elbowR,P.handR,P.kneeL,P.kneeR]){
      const o=i*3,t=Math.max(0,Math.min(1,((p[o]-ax)*bx+(p[o+1]-ay)*by+(p[o+2]-az)*bz)/bl));
      const cx=ax+bx*t,cy=ay+by*t,cz=az+bz*t;
      const dx=p[o]-cx,dy=p[o+1]-cy,dz=p[o+2]-cz,l=Math.hypot(dx,dy,dz),min=.12+this.radius[i];
      if(l>=min||l<1e-6)continue;
      const share=w[i]/(w[i]+w[P.chest]*.5),c=(min-l)/l;
      p[o]+=dx*c*share;p[o+1]+=dy*c*share;p[o+2]+=dz*c*share;
      const back=(1-share)*.5;
      for(const k of [P.pelvis,P.chest]){p[k*3]-=dx*c*back;p[k*3+1]-=dy*c*back;p[k*3+2]-=dz*c*back}
    }
  }

  private collideGround(last:boolean){
    const p=this.pos,q=this.prev;
    for(let i=0;i<POINT_COUNT;i++){
      const o=i*3,floor=this.groundY[i]+this.radius[i],depth=floor-p[o+1];
      if(depth<=0){if(last&&this.touching[i]===1&&depth<-.01)this.touching[i]=0;continue}
      const vy=p[o+1]-q[o+1];
      p[o+1]=floor;
      // Hardly any bounce: a body lands with a thud.
      if(vy<0)q[o+1]=floor+vy*.04;
      // Coulomb friction against the push-out.
      const dx=p[o]-q[o],dz=p[o+2]-q[o+2],slip=Math.hypot(dx,dz);
      if(slip>1e-9){
        // Static friction (positional): a point barely sliding on the ground stays put, so the
        // constraint passes cannot walk a lying body across the floor.
        if(slip<STATIC_SLIP*this.h){p[o]=q[o];p[o+2]=q[o+2]}
        else{
          const cut=Math.min(1,GROUND_MU*(depth+Math.max(0,-vy)*.35)/slip);
          q[o]+=dx*cut;q[o+2]+=dz*cut;
        }
      }
      if(last)this.touching[i]=1;
    }
  }

  /** Pushes points out of the striking car: its whole box early on, its top surface after CAR_PUSH_SECONDS. */
  private collideCar(car:RagdollCar,f:number,share:number,hStep:number,last:boolean){
    const p=this.pos,q=this.prev,shape=car.shape;
    const x=car.fromX+(car.x-car.fromX)*f,z=car.fromZ+(car.z-car.fromZ)*f;
    const yaw=car.fromYaw+angleDelta(car.fromYaw,car.yaw)*f,base=car.fromBase+(car.base-car.fromBase)*f;
    // The car's displacement over one substep, for friction against the moving hood.
    const cdx=(car.x-car.fromX)*share,cdz=(car.z-car.fromZ)*share;
    const fx=Math.sin(yaw),fz=Math.cos(yaw),sx=fz,sz=-fx;
    const end=shape.length/2,half=shape.width/2,push=car.age<CAR_PUSH_SECONDS;
    for(let i=0;i<POINT_COUNT;i++){
      const o=i*3,r=this.radius[i];
      const dx=p[o]-x,dz=p[o+2]-z,u=dx*fx+dz*fz,w=dx*sx+dz*sz,yl=p[o+1]-base;
      if(Math.abs(u)>end+r||Math.abs(w)>half+r||yl<.28-r)continue;
      const top=carTop(shape,u,w);
      if(yl>top+r)continue;
      const dTop=top+r-yl,dFront=end+r-u,dSide=half+r-Math.abs(w);
      let nx=0,ny=0,nz=0,depth:number;
      if(push){
        // Below the hood line the bumper and flanks sweep the legs; above it the hood holds the body.
        const low=yl<top-.16;
        if(!low&&dTop<=Math.min(dFront,dSide)+.05){depth=dTop;ny=1}
        else if(dFront<=dSide){depth=dFront;nx=fx;nz=fz}
        else{depth=dSide;const sg=Math.sign(w)||1;nx=sx*sg;nz=sz*sg}
      }else{
        // Later only the top surface counts, and only for points that are on it (not under or through the car).
        if(yl<top-.14)continue;
        depth=dTop;ny=1;
      }
      if(ny===1){
        const slope=(carTop(shape,u+.03,w)-carTop(shape,u-.03,w))/.06,nn=1/Math.hypot(1,slope);
        nx=-slope*fx*nn;ny=nn;nz=-slope*fz*nn;depth*=nn;
      }
      if(depth<=WALL_SLACK)continue;
      // Resolved a few centimetres per pass, so the bones keep up with a deep push.
      depth=Math.min(.035,depth-WALL_SLACK);
      const had=(p[o]-q[o])*nx+(p[o+1]-q[o+1])*ny+(p[o+2]-q[o+2])*nz;
      p[o]+=nx*depth;p[o+1]+=ny*depth;p[o+2]+=nz*depth;
      // A deep overlap is resolved without throwing the point: the push adds at most a little
      // to its speed off the surface (beyond the surface's own and what it already had).
      const out=(p[o]-q[o])*nx+(p[o+1]-q[o+1])*ny+(p[o+2]-q[o+2])*nz,limit=Math.max(had,cdx*nx+cdz*nz)+POP*hStep;
      if(out>limit){const e=out-limit;q[o]+=nx*e;q[o+1]+=ny*e;q[o+2]+=nz*e}
      // Friction against the moving surface: the relative slide along it loses speed.
      const rx=p[o]-q[o]-cdx,ry=p[o+1]-q[o+1],rz=p[o+2]-q[o+2]-cdz;
      const rn=rx*nx+ry*ny+rz*nz;
      // A hard strike on the hood or screen rebounds a little (CAR_BOUNCE); a slow touch does not.
      if(rn<0){const k=rn<-CAR_BOUNCE_SPEED*hStep?1+CAR_BOUNCE:.9;q[o]+=nx*rn*k;q[o+1]+=ny*rn*k;q[o+2]+=nz*rn*k}
      const tx=rx-rn*nx,ty=ry-rn*ny,tz=rz-rn*nz,slip=Math.hypot(tx,ty,tz);
      if(slip>1e-9){
        const cut=Math.min(1,CAR_MU*depth/slip);
        q[o]+=tx*cut;q[o+1]+=ty*cut;q[o+2]+=tz*cut;
      }
      if(last){this.touching[i]=2;this.carTouch=this.age}
    }
  }

  /** True while any point rests on the striking car. */
  /** Touching the car now or within the last `within` seconds. */
  onCar(within=0){
    if(this.carTouch>=0&&this.age-this.carTouch<=within)return true;
    for(let i=0;i<POINT_COUNT;i++)if(this.touching[i]===2)return true;
    return false;
  }

  /** Centre of mass, world metres. */
  centre(out:number[]){
    let x=0,y=0,z=0,m=0;
    for(let i=0;i<POINT_COUNT;i++){const k=1/this.invMass[i];x+=this.pos[i*3]*k;y+=this.pos[i*3+1]*k;z+=this.pos[i*3+2]*k;m+=k}
    out[0]=x/m;out[1]=y/m;out[2]=z/m;
    return out;
  }

  /**
   * Pulls the centre of mass toward a target body: position by share kp (all axes when
   * vertical, else only x,z), velocity by share kv. Limbs keep their motion about the centre.
   */
  tether(target:Readonly<{x:number;y:number;z:number;vx:number;vy:number;vz:number}>,kp:number,kv:number,vertical:boolean,maxDrift=Infinity){
    const c=this.centre(tetherCentre),p=this.pos,q=this.prev,h=this.h;
    let vx=0,vy=0,vz=0,m=0;
    for(let i=0;i<POINT_COUNT;i++){
      const k=1/this.invMass[i];
      vx+=(p[i*3]-q[i*3])*k;vy+=(p[i*3+1]-q[i*3+1])*k;vz+=(p[i*3+2]-q[i*3+2])*k;m+=k;
    }
    vx/=m*h;vy/=m*h;vz/=m*h;
    let dx=(target.x-c[0])*kp,dy=vertical?(target.y-c[1])*kp:0,dz=(target.z-c[2])*kp;
    // A bounded drift: the tether steers, it never drags the body through things.
    const len=Math.hypot(dx,dy,dz);
    if(len>maxDrift){const k=maxDrift/len;dx*=k;dy*=k;dz*=k}
    const ex=(target.vx-vx)*kv*h,ey=vertical?(target.vy-vy)*kv*h:0,ez=(target.vz-vz)*kv*h;
    for(let i=0;i<POINT_COUNT;i++){
      p[i*3]+=dx;p[i*3+1]+=dy;p[i*3+2]+=dz;
      q[i*3]+=dx-ex;q[i*3+1]+=dy-ey;q[i*3+2]+=dz-ez;
    }
  }

  /** Moves every point by dx,dz, its previous position kept: what moved toward the push stops. */
  push(dx:number,dz:number){
    for(let i=0;i<POINT_COUNT;i++){this.pos[i*3]+=dx;this.pos[i*3+2]+=dz}
  }

  /** Moves every point (and its previous position) by dx,dz: a drift that changes no velocity. */
  shift(dx:number,dz:number){
    for(let i=0;i<POINT_COUNT;i++){
      this.pos[i*3]+=dx;this.pos[i*3+2]+=dz;this.prev[i*3]+=dx;this.prev[i*3+2]+=dz;
    }
  }

  /** Largest length error of a bone stick, metres (0 = every bone at its length). */
  stretch(){
    let worst=0;
    for(const s of this.sticks){
      if(s.min!==s.max)continue;
      worst=Math.max(worst,Math.abs(this.dist(s.a,s.b)-s.min));
    }
    return worst;
  }

  /** Deepest point below its ground surface, metres (0 = none below). */
  sink(){
    let worst=0;
    for(let i=0;i<POINT_COUNT;i++)worst=Math.max(worst,this.groundY[i]+this.radius[i]-this.pos[i*3+1]);
    return worst;
  }
}

const tetherCentre=[0,0,0],followCentre=[0,0,0],wallFrom=[0,0,0],wallTo=[0,0,0];

function angleDelta(from:number,to:number){
  let d=(to-from)%(Math.PI*2);
  if(d>Math.PI)d-=Math.PI*2;else if(d<-Math.PI)d+=Math.PI*2;
  return d;
}

/** Initial point velocities for a strike: the car's velocity, full at the shins, 0.75 at the head, plus an upward kick at the hips. */
export function launchVelocities(points:ArrayLike<number>,groundY:number,hit:Pick<ImpactEvent,'vx'|'vz'>,
  bumper:number,seed:number,out:Float64Array){
  const speed=Math.hypot(hit.vx,hit.vz);
  const dx=speed>1e-6?hit.vx/speed:0,dz=speed>1e-6?hit.vz/speed:0;
  // Pseudo-random per person: small differences in how arms and the head are thrown.
  let r=(seed*9301+49297)%233280;
  const rand=()=>{r=(r*9301+49297)%233280;return r/233280*2-1};
  const lift=Math.max(0,speed-LIFT_FROM)*LIFT_PER,sway=rand()*.12;
  for(let i=0;i<POINT_COUNT;i++){
    const h=points[i*3+1]-groundY;
    // Struck at the bumper: what is below it moves with the car, the head lags.
    const share=h<=bumper?1:Math.max(.75,1-(h-bumper)*.24);
    // The hood edge throws the body up, the hips most.
    const kick=lift*(.55+.45*Math.max(0,1-Math.abs(h-bumper-.35)*1.4));
    const limb=i===P.handL||i===P.handR||i===P.elbowL||i===P.elbowR?.35:i===P.head?.15:0;
    out[i*3]=hit.vx*share-dz*speed*sway*(h-.5)*.4+rand()*limb*speed*.2;
    out[i*3+1]=kick+rand()*limb*speed*.1;
    out[i*3+2]=hit.vz*share+dx*speed*sway*(h-.5)*.4+rand()*limb*speed*.2;
  }
  return out;
}

// ---- three.js side: driving a rig from the points ----------------------------

/** Bones written from the points, each with the bone (index) whose rotation change it inherits and the point segment it aims along. */
type BoneDrive={bone:number;kind:'pelvis'|'chest'|'spine'|'swing'|'follow';parent:number;from:number;to:number;mix:number};

const tmpV=new T.Vector3(),tmpV2=new T.Vector3(),tmpV3=new T.Vector3(),tmpQ=new T.Quaternion(),tmpQ2=new T.Quaternion();
const tmpM=new T.Matrix4(),tmpM2=new T.Matrix4(),tmpS=new T.Vector3();
const idleClips=['idle','idle_look','idle_fidget'] as const;
const baseClips=['idle','idle_look','idle_fidget','walk','run','walk_back'] as const;

/** What a struck person carries while the impact cue's body moves them (StruckBody, read only). */
type Struck={x:number;readonly y:number;z:number;readonly vx:number;readonly vy:number;readonly vz:number;readonly age:number;readonly phase:string;
  readonly standYaw:number;readonly vehicle?:Vehicle|null;
  /** The impact cue's world: capsule moves against walls and buildings. */
  readonly world?:{move(x:number,y:number,z:number,toX:number,toZ:number):Readonly<{x:number;z:number}>};
  /** Low's loose limbs (struckLimbs.ts): not stepped while a ragdoll draws the person. */
  readonly limbs?:{skip:boolean}};

export type RagdollContext={
  /** Walkable height below an optional ceiling. */
  ground:RagdollGround;
  /** The person drawn on a rig (street people are their own keys). */
  person(rig:Rig):Ped|undefined;
};

type Phase='tumble'|'still'|'blend';

/** One running ragdoll. */
class Doll {
  readonly solver=new RagdollSolver();
  phase:Phase='tumble';
  /** Start-pose world rotation of each bone and of the two torso frames. */
  readonly rest:T.Quaternion[];
  readonly pelvis0=new T.Quaternion();readonly chest0=new T.Quaternion();
  /** Start-pose directions of the swung segments, world. */
  readonly dirs:T.Vector3[];
  readonly delta:T.Quaternion[];
  readonly world:T.Quaternion[];
  readonly local:T.Quaternion[];
  /** Pose at the start of the blend: root world position/rotation, other bones local. */
  readonly fromLocal:T.Quaternion[];
  readonly fromRoot=new T.Vector3();readonly fromRootQ=new T.Quaternion();
  readonly rootWorld=new T.Vector3();
  /** The rig's local bone pose before the ragdoll took it (root position too): put back on release. */
  readonly startLocal:T.Quaternion[];
  readonly startRoot=new T.Vector3();
  headOffset=.08;handOffset=.05;
  struck?:Struck;
  car?:Vehicle;
  carShape?:CarShape;
  carFrom={x:0,z:0,yaw:0,base:0,set:false};
  /** Simulation seconds consumed from the impact cue's body clock, and the clock of the render side. */
  simTime=0;
  idleTime=0;
  /** Car speed at the strike, m/s. */
  launchSpeed=0;
  blend=0;
  lastAge=0;
  /** The impact cue's body clock when the ragdoll launched: the first frame simulates from there. */
  startAge=0;
  /** Solver age when the striking car last started counting as a solid (0, or a wake from rest). */
  carStart=0;
  /** The impact cue body's phase last frame: a lying body thrown again by the car ('rest' to 'tumble') wakes the doll. */
  bodyPhase='';
  /**
   * Asleep (phase 'still'): the rig group's world matrix the bones were last written under.
   * While it and the points are unchanged the bones already hold the pose, so nothing is solved or written.
   */
  readonly posedUnder=new Float64Array(16);
  posed=false;
  constructor(bones:number){
    this.rest=Array.from({length:bones},()=>new T.Quaternion());
    this.delta=Array.from({length:bones},()=>new T.Quaternion());
    this.world=Array.from({length:bones},()=>new T.Quaternion());
    this.local=Array.from({length:bones},()=>new T.Quaternion());
    this.fromLocal=Array.from({length:bones},()=>new T.Quaternion());
    this.startLocal=Array.from({length:bones},()=>new T.Quaternion());
    this.dirs=Array.from({length:bones},()=>new T.Vector3());
  }
}

/** Builds an orthonormal frame (left, up, forward) from a left vector and an up hint; writes its rotation. */
function frameFrom(left:T.Vector3,upHint:T.Vector3,out:T.Quaternion){
  const x=tmpV.copy(left).normalize();
  const y=tmpV2.copy(upHint).addScaledVector(x,-upHint.dot(x)).normalize();
  const z=tmpV3.crossVectors(x,y);
  tmpM.makeBasis(x,y,z);
  return out.setFromRotationMatrix(tmpM);
}

const point=(s:RagdollSolver,i:number,out:T.Vector3)=>out.set(s.pos[i*3],s.pos[i*3+1],s.pos[i*3+2]);

/** Ragdolls for the skinned characters. One per game; a few run at once (the realism budget caps them). */
export class Ragdolls implements RagdollController {
  private readonly dolls=new Map<Rig,Doll>();
  private readonly pool:Doll[]=[];
  private drives?:BoneDrive[];
  private parents?:number[];
  private boneIndex?:Map<string,number>;
  /** Totals for the verify API and tests. */
  readonly counters={started:0,finished:0,released:0};
  /** Lying dolls woken from their rest sleep by the striking car (for tests). */
  wakes=0;

  constructor(private readonly context:RagdollContext){}

  get active(){return this.dolls.size}

  private setup(rig:Rig){
    if(this.drives)return;
    const index=this.boneIndex=new Map(rig.bones.map((b,i)=>[b.name,i]));
    this.parents=rig.bones.map(b=>b.parent instanceof T.Bone?index.get(b.parent.name)??-1:-1);
    const b=(name:string)=>index.get(name)!;
    const drives:BoneDrive[]=[
      {bone:b('Root'),kind:'pelvis',parent:-1,from:0,to:0,mix:0},
      {bone:b('pelvis'),kind:'pelvis',parent:-1,from:0,to:0,mix:0},
      {bone:b('spine_01'),kind:'spine',parent:-1,from:0,to:0,mix:.3},
      {bone:b('spine_02'),kind:'spine',parent:-1,from:0,to:0,mix:.65},
      {bone:b('spine_03'),kind:'chest',parent:-1,from:0,to:0,mix:0},
      {bone:b('neck_01'),kind:'swing',parent:b('spine_03'),from:P.chest,to:P.head,mix:0},
      {bone:b('head'),kind:'follow',parent:b('neck_01'),from:0,to:0,mix:0},
    ];
    for(const [s,side] of [['l','L'],['r','R']] as const){
      drives.push(
        {bone:b(`clavicle_${s}`),kind:'follow',parent:b('spine_03'),from:0,to:0,mix:0},
        {bone:b(`upperarm_${s}`),kind:'swing',parent:b('spine_03'),from:P[`shoulder${side}`],to:P[`elbow${side}`],mix:0},
        {bone:b(`lowerarm_${s}`),kind:'swing',parent:b(`upperarm_${s}`),from:P[`elbow${side}`],to:P[`hand${side}`],mix:0},
        {bone:b(`hand_${s}`),kind:'follow',parent:b(`lowerarm_${s}`),from:0,to:0,mix:0},
        {bone:b(`thigh_${s}`),kind:'swing',parent:b('pelvis'),from:P[`hip${side}`],to:P[`knee${side}`],mix:0},
        {bone:b(`calf_${s}`),kind:'swing',parent:b(`thigh_${s}`),from:P[`knee${side}`],to:P[`ankle${side}`],mix:0},
        {bone:b(`foot_${s}`),kind:'swing',parent:b(`calf_${s}`),from:P[`ankle${side}`],to:P[`toe${side}`],mix:0},
        {bone:b(`ball_${s}`),kind:'follow',parent:b(`foot_${s}`),from:0,to:0,mix:0},
      );
    }
    this.drives=drives;
  }

  start(rig:Rig,hit:ImpactEvent){
    if(!rig.appearance)return false;
    this.setup(rig);
    const doll=this.pool.pop()??new Doll(rig.bones.length);
    doll.phase='tumble';doll.simTime=0;doll.startAge=0;doll.blend=0;doll.lastAge=0;doll.struck=undefined;doll.car=undefined;doll.carFrom.set=false;
    doll.carStart=0;doll.bodyPhase='';doll.posed=false;
    const g=rig.group;
    g.updateMatrixWorld(true);
    const bones=rig.bones,index=this.boneIndex!;
    for(let i=0;i<bones.length;i++){bones[i].getWorldQuaternion(doll.rest[i]);doll.startLocal[i].copy(bones[i].quaternion)}
    doll.startRoot.copy(bones[0].position);
    // Points on the joints of the pose the person was in a moment ago.
    const pts=new Float64Array(POINT_COUNT*3),pos=tmpV;
    POINTS.forEach(([,bone],i)=>{bones[index.get(bone)!].getWorldPosition(pos);pts[i*3]=pos.x;pts[i*3+1]=pos.y;pts[i*3+2]=pos.z});
    const scale=g.scale.y;
    // The head point sits in the skull, the hand points in the palms: along the neck and the forearms.
    const along=(i:number,from:number,amount:number)=>{
      const dx=pts[i*3]-pts[from*3],dy=pts[i*3+1]-pts[from*3+1],dz=pts[i*3+2]-pts[from*3+2],l=Math.hypot(dx,dy,dz)||1;
      pts[i*3]+=dx/l*amount;pts[i*3+1]+=dy/l*amount;pts[i*3+2]+=dz/l*amount;
    };
    along(P.head,P.chest,doll.headOffset*scale);
    along(P.handL,P.elbowL,doll.handOffset*scale);along(P.handR,P.elbowR,doll.handOffset*scale);
    // Torso frames and limb directions of the start pose.
    this.frames(pts,doll.pelvis0,doll.chest0);
    for(const d of this.drives!)if(d.kind==='swing'){
      doll.dirs[d.bone].set(pts[d.to*3]-pts[d.from*3],pts[d.to*3+1]-pts[d.from*3+1],pts[d.to*3+2]-pts[d.from*3+2]).normalize();
    }
    // Late contact: if the car's front already overlaps the legs, the whole body starts at the bumper.
    const person=this.context.person(rig);
    const vehicle=(person?.impact as Partial<Struck>|undefined)?.vehicle??undefined;
    const age=(person?.impact as Partial<Struck>|undefined)?.age;
    doll.startAge=typeof age==='number'&&Number.isFinite(age)?age:0;
    const groundY=this.context.ground(hit.x,hit.z,hit.y+1.2);
    const speed=Math.hypot(hit.vx,hit.vz);
    const shape=carShape(vehicle?.kind??'Courier');
    if(vehicle&&speed>.5)this.clearBumper(pts,vehicle,shape);
    const bumper=shape.bike?.55:.47+(shape.belt-.9)*.4;
    const vel=launchVelocities(pts,Number.isFinite(groundY)?groundY:hit.y-.5,hit,bumper,(rig.appearance.variant+1)*7919+rig.slot,
      new Float64Array(POINT_COUNT*3));
    doll.solver.init(pts,vel);
    // Spin from an off-centre strike: about the vertical, so a hit on one side turns the body.
    if(vehicle){
      const sx=Math.cos(vehicle.yaw),sz=-Math.sin(vehicle.yaw);
      const side=Math.max(-1,Math.min(1,(hit.x-vehicle.x)*sx+(hit.z-vehicle.z)*sz));
      const c=doll.solver.centre([0,0,0]),w=side*speed*.3;
      for(let i=0;i<POINT_COUNT;i++){
        const rx=doll.solver.pos[i*3]-c[0],rz=doll.solver.pos[i*3+2]-c[2];
        doll.solver.prev[i*3]-=w*rz*RAGDOLL_STEP;doll.solver.prev[i*3+2]+=w*rx*RAGDOLL_STEP;
      }
    }
    doll.car=vehicle;doll.carShape=shape;doll.launchSpeed=speed;
    const idle=rig.action(idleClips[rig.appearance.idle]);
    doll.idleTime=idle?.time??0;
    this.dolls.set(rig,doll);
    this.counters.started++;
    return true;
  }

  /** Moves every point forward along the car until the bumper no longer overlaps the legs (up to 1.2 m). */
  private clearBumper(pts:Float64Array,v:Vehicle,shape:CarShape){
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),sx=fz,sz=-fx,end=shape.length/2,half=shape.width/2;
    let need=0;
    for(let i=0;i<POINT_COUNT;i++){
      const dx=pts[i*3]-v.x,dz=pts[i*3+2]-v.z,u=dx*fx+dz*fz,w=dx*sx+dz*sz,yl=pts[i*3+1]-v.bodyHeight,r=POINTS[i][3];
      if(Math.abs(w)>half+r||u<-end||yl<.28-r||yl>carTop(shape,u,w)-.1)continue;
      need=Math.max(need,end+r-u);
    }
    need=Math.min(1.2,need);
    if(need<=0)return;
    for(let i=0;i<POINT_COUNT;i++){pts[i*3]+=fx*need;pts[i*3+2]+=fz*need}
  }

  /** Pelvis and chest frames from the points (left-right across the hips/shoulders, up along the spine). */
  private frames(pts:ArrayLike<number>,pelvis:T.Quaternion,chest:T.Quaternion){
    const c=(i:number,k:number)=>pts[i*3+k];
    frameLeft.set(c(P.hipL,0)-c(P.hipR,0),c(P.hipL,1)-c(P.hipR,1),c(P.hipL,2)-c(P.hipR,2));
    frameUp.set(c(P.spine,0)-c(P.pelvis,0),c(P.spine,1)-c(P.pelvis,1),c(P.spine,2)-c(P.pelvis,2));
    frameFrom(frameLeft,frameUp,pelvis);
    // Chest: across the shoulders; up from the mid back toward the chest and the shoulders' midpoint.
    frameLeft.set(c(P.shoulderL,0)-c(P.shoulderR,0),c(P.shoulderL,1)-c(P.shoulderR,1),c(P.shoulderL,2)-c(P.shoulderR,2));
    for(let k=0;k<3;k++)frameUp.setComponent(k,c(P.chest,k)+(c(P.shoulderL,k)+c(P.shoulderR,k))/2-2*c(P.spine,k));
    frameFrom(frameLeft,frameUp,chest);
  }

  step(rig:Rig,dt:number){
    const doll=this.dolls.get(rig);
    if(!doll)return false;
    const ped=this.context.person(rig);
    const struck=ped?.impact as Struck|undefined;
    const live=!!ped&&!!struck&&typeof struck.age==='number'&&ped.stun>0;
    // First frame with the car known: the launch follows the car's speed after the strike (a car that
    // stopped dead only shoves the person).
    if(live&&!doll.struck&&doll.car&&doll.launchSpeed>.5){
      const now=Math.hypot(doll.car.vx,doll.car.vz),k=Math.max(.25,Math.min(1,now/doll.launchSpeed));
      const s=doll.solver;
      for(let i=0;i<POINT_COUNT*3;i++)s.prev[i]=s.pos[i]-(s.pos[i]-s.prev[i])*k;
    }
    // Simulation time follows the impact cue's body clock (so a hit-stop slows the ragdoll too),
    // smoothed by the render clock and allowed one fixed step ahead.
    let simDt=dt;
    if(live){
      if(doll.struck!==struck){
        if(doll.struck&&struck.age<.2)this.rekick(doll,rig,struck);
        // The first frame runs the whole time since the launch (the car's sweep below covers that same time),
        // not one tick: otherwise a long first frame squeezes the car's motion into 1/60 s and over-throws.
        const first=!doll.struck&&doll.startAge<=struck.age;
        if(struck.limbs)struck.limbs.skip=true;
        doll.struck=struck;doll.lastAge=struck.age;doll.simTime=first?doll.startAge:struck.age;
      }
      const target=struck.age,want=Math.max(target-1/60,Math.min(target+1/60,doll.simTime+dt));
      simDt=Math.max(0,Math.min(MAX_FRAME,want-doll.simTime));doll.simTime+=simDt;
    }
    doll.idleTime+=dt;
    const solver=doll.solver;
    // Rest sleep: a doll lying still runs no solver substeps (phase 'still'). It wakes when the
    // striking car moves into the body and throws it again (the impact cue's body goes from
    // 'rest' back to 'tumble'), on a new strike (rekick) and for the get-up (the blend below).
    if(live){
      if(doll.phase==='still'&&doll.bodyPhase==='rest'&&struck!.phase==='tumble')this.wake(doll,struck!);
      doll.bodyPhase=struck!.phase;
    }
    if(doll.phase==='tumble'&&simDt>0){
      const from=solver.centre(wallFrom);
      solver.step(simDt,this.context.ground,this.carFor(doll,simDt));
      if(struck&&live){
        // Walls and buildings, as the impact cue moves its body: the centre of mass may not pass.
        this.walls(struck,solver,from);
        // The ragdoll is the body while it runs: the impact cue's body (the person's gameplay spot,
        // where they stand up) follows it. Where the two disagree about the ground (a ledge between
        // them), the ragdoll is steered back across instead.
        if(!this.follow(struck,solver,simDt)&&!solver.onCar(.25))
          solver.tether(struck,1-Math.exp(-simDt/.35),struck.phase==='tumble'?1-Math.exp(-simDt/.8):0,false,TETHER_DRIFT*simDt);
      }
      const resting=!live||struck!.phase!=='tumble';
      if(solver.calm>(resting?.1:.2)&&solver.age>.6||solver.age>RAGDOLL_MAX_TUMBLE+1.2&&solver.grounded>=4)doll.phase='still';
    }
    // Lying still, the impact cue's body keeps closing on it until the get-up starts there.
    if(doll.phase==='still'&&live&&struck!.phase!=='getup'&&simDt>0)this.follow(struck!,solver,simDt);
    const getUp=!live||struck!.phase==='getup'||struck!.phase==='done'||ped!.stun<=RAGDOLL_BLEND;
    if(getUp&&doll.phase!=='blend'){
      this.pose(rig,doll);
      this.beginBlend(rig,doll);
    }
    if(doll.phase==='still'){
      // Asleep: the bones still hold the last pose unless the rig itself has moved by more than SLEEP_DRIFT since
      // (the impact cue's body closing in); its slow easing into the lying pose is rewritten a few times, not every frame.
      const e=rig.group.matrixWorld.elements,under=doll.posedUnder;
      let same=doll.posed;
      for(let i=0;i<16&&same;i++)same=Math.abs(under[i]-e[i])<=SLEEP_DRIFT;
      if(!same){this.pose(rig,doll);for(let i=0;i<16;i++)under[i]=e[i];doll.posed=true}
      return true;
    }
    doll.posed=false;
    if(doll.phase==='blend'){
      const t=live?Math.min(1,1-ped!.stun/RAGDOLL_BLEND):1;
      doll.blend=Math.max(doll.blend,t);
      this.blendPose(rig,doll,ped);
      if(!live&&doll.blend>=1){this.finish(rig,doll);return false}
      return true;
    }
    this.pose(rig,doll);
    return true;
  }

  /** Keeps the centre of mass out of walls: moved back to where the world's actor capsule stops, its speed into the wall removed. */
  private walls(struck:Struck,solver:RagdollSolver,from:number[]){
    if(!struck.world)return;
    const c=solver.centre(wallTo);
    if(Math.hypot(c[0]-from[0],c[2]-from[2])<1e-4)return;
    const ground=this.context.ground(from[0],from[2],from[1]+.7);
    const out=struck.world.move(from[0],ground,from[2],c[0],c[2]);
    const dx=out.x-c[0],dz=out.z-c[2];
    if(Math.hypot(dx,dz)>.005)solver.push(dx,dz);
  }

  /**
   * Moves the impact cue's body across the ground toward the ragdoll's centre, when the ground
   * there is the same walkable level (within FOLLOW_STEP). Returns false where it is not.
   */
  private follow(struck:Struck,solver:RagdollSolver,dt:number){
    const c=solver.centre(followCentre);
    const dx=c[0]-struck.x,dz=c[2]-struck.z,gap=Math.hypot(dx,dz);
    if(gap<.02)return true;
    if(gap>FOLLOW_GAP)return false;
    const here=this.context.ground(struck.x,struck.z,struck.y+.7),there=this.context.ground(c[0],c[2],c[1]+.7);
    if(Math.abs(here-there)>FOLLOW_STEP)return false;
    const k=Math.min(1,FOLLOW_SPEED*dt/gap);
    let x=struck.x+dx*k,z=struck.z+dz*k;
    // Against the world as the impact cue moves it: a wall or building between the two stops it.
    if(struck.world){
      const out=struck.world.move(struck.x,here,struck.z,x,z);
      if(Math.hypot(out.x-x,out.z-z)>.01){struck.x=out.x;struck.z=out.z;return false}
    }
    struck.x=x;struck.z=z;
    return true;
  }

  /** A lying doll the striking car runs into again: solved once more, with the car a solid for another CAR_SURFACE_SECONDS. */
  private wake(doll:Doll,struck:Struck){
    doll.phase='tumble';doll.solver.calm=0;doll.posed=false;
    const v=struck.vehicle;
    if(v&&v.active){doll.car=v;doll.carShape=carShape(v.kind);doll.carFrom.set=false;doll.carStart=doll.solver.age}
    this.wakes++;
  }

  /** A second strike while the body is down: throw it again from the new car. */
  private rekick(doll:Doll,rig:Rig,struck:Struck){
    const v=struck.vehicle;
    if(!v)return;
    const vel=new Float64Array(POINT_COUNT*3);
    const pts=Float64Array.from(doll.solver.pos);
    const shape=carShape(v.kind);
    launchVelocities(pts,this.context.ground(struck.x,struck.z,struck.y+1),{vx:v.vx,vz:v.vz},shape.bike?.55:.5,rig.slot+11,vel);
    doll.solver.init(pts,vel);
    doll.car=v;doll.carShape=shape;doll.carFrom.set=false;doll.phase='tumble';doll.carStart=0;doll.posed=false;
  }

  private carFor(doll:Doll,dt:number):RagdollCar|null{
    const v=doll.car;
    if(!v||!v.active||!doll.carShape)return null;
    const from=doll.carFrom;
    if(!from.set){
      // The car's motion over the first frame from its velocity.
      from.x=v.x-v.vx*dt;from.z=v.z-v.vz*dt;from.yaw=v.yaw;from.base=v.bodyHeight;from.set=true;
    }
    const car:RagdollCar={x:v.x,z:v.z,yaw:v.yaw,base:v.bodyHeight,fromX:from.x,fromZ:from.z,fromYaw:from.yaw,fromBase:from.base,
      shape:doll.carShape,age:doll.solver.age+dt-doll.carStart};
    from.x=v.x;from.z=v.z;from.yaw=v.yaw;from.base=v.bodyHeight;
    if(Math.hypot(v.x-doll.solver.pos[0],v.z-doll.solver.pos[2])>8)doll.car=undefined;
    return car;
  }

  /** Writes the bones from the points (ragdoll pose) into doll.world, then into the rig. */
  private pose(rig:Rig,doll:Doll){
    const s=doll.solver,drives=this.drives!;
    const pelvisQ=tmpQ,chestQ=tmpQ2;
    this.frames(s.pos,pelvisQ,chestQ);
    pelvisQ.multiply(tmpInv.copy(doll.pelvis0).invert());
    chestQ.multiply(tmpInv.copy(doll.chest0).invert());
    const dir=poseDir,want=poseWant,a=poseA,b=poseB;
    for(const d of drives){
      const delta=doll.delta[d.bone];
      switch(d.kind){
        case 'pelvis':delta.copy(pelvisQ);break;
        case 'chest':delta.copy(chestQ);break;
        case 'spine':delta.slerpQuaternions(pelvisQ,chestQ,d.mix);break;
        case 'follow':delta.copy(doll.delta[d.parent]);break;
        case 'swing':{
          const parent=doll.delta[d.parent];
          dir.copy(doll.dirs[d.bone]).applyQuaternion(parent);
          want.subVectors(point(s,d.to,a),point(s,d.from,b)).normalize();
          delta.setFromUnitVectors(dir,want).multiply(parent);
          break;
        }
      }
      doll.world[d.bone].multiplyQuaternions(delta,doll.rest[d.bone]);
    }
    // The root goes where the pelvis point is.
    const pelvisBone=this.boneIndex!.get('pelvis')!,rootBone=0;
    const scale=rig.group.scale.y;
    point(s,P.pelvis,doll.rootWorld).sub(tmpV.copy(rig.bones[pelvisBone].position).multiplyScalar(scale).applyQuaternion(doll.world[rootBone]));
    this.write(rig,doll,doll.rootWorld,doll.world[rootBone],doll.world);
  }

  /** Sets bone locals from world rotations (and the root's world position) under the rig group as it stands this frame. */
  private write(rig:Rig,doll:Doll,rootPos:T.Vector3,rootQ:T.Quaternion,world:T.Quaternion[]|null,locals?:T.Quaternion[]){
    const g=rig.group,bones=rig.bones,parents=this.parents!;
    g.updateMatrixWorld(true);
    // Root: world -> group local.
    tmpM2.copy(g.matrixWorld).invert();
    const root=bones[0];
    root.position.copy(rootPos).applyMatrix4(tmpM2);
    g.matrixWorld.decompose(tmpV,tmpQ,tmpS);
    root.quaternion.copy(tmpQ).invert().multiply(rootQ);
    doll.local[0].copy(root.quaternion);
    // Everyone else: either world rotations (parent world inverse times own) or given locals.
    const worldOf=doll.world;
    if(world!==worldOf)worldOf[0].copy(rootQ);
    for(let i=1;i<bones.length;i++){
      const p=parents[i];
      if(locals){bones[i].quaternion.copy(locals[i]);worldOf[i].multiplyQuaternions(worldOf[p],locals[i])}
      else{bones[i].quaternion.copy(tmpInv.copy(worldOf[p]).invert()).multiply(world![i])}
      doll.local[i].copy(bones[i].quaternion);
    }
    g.updateMatrixWorld(true);
  }

  private beginBlend(rig:Rig,doll:Doll){
    doll.phase='blend';doll.blend=0;
    doll.fromRoot.copy(doll.rootWorld);doll.fromRootQ.copy(doll.world[0]);
    for(let i=0;i<doll.local.length;i++)doll.fromLocal[i].copy(doll.local[i]);
    void rig;
  }

  /**
   * Lying pose to standing idle. The target is the idle clip on a standing group at
   * the person's spot, folded into a crouch early on (hips and knees bent, the root
   * low), so the body gathers its legs, pushes up and straightens.
   */
  private blendPose(rig:Rig,doll:Doll,ped:Ped|undefined){
    const t=doll.blend,g=rig.group,bones=rig.bones,scale=g.scale.y||1;
    const yaw=doll.struck?.standYaw??ped?.yaw??0;
    const x=ped?.x??g.position.x,z=ped?.z??g.position.z;
    const y=this.context.ground(x,z,(ped?.y??g.position.y)+.6);
    const savedP=tmpSaveP.copy(g.position),savedQ=tmpSaveQ.copy(g.quaternion);
    g.position.set(x,Number.isFinite(y)?y:savedP.y,z);
    g.quaternion.setFromAxisAngle(yAxis,yaw);
    // The clips do not key the root's rotation: stand on the root rotation the rig had before the
    // ragdoll, or the target would keep the lying root and the person would 'get up' lying down.
    const savedRoot=tmpSaveRoot.copy(bones[0].quaternion);
    bones[0].quaternion.copy(doll.startLocal[0]);
    const idleName=idleClips[rig.appearance?.idle??0];
    for(const name of baseClips){
      const action=rig.action(name);
      if(!action)continue;
      action.setEffectiveWeight(name===idleName?1:0);
      if(name===idleName){const d=action.getClip().duration;action.time=((doll.idleTime%d)+d)%d}
    }
    rig.mixer.update(0);
    g.updateMatrixWorld(true);
    // Crouch: strongest a third of the way in, gone by the end.
    const curl=t<.3?smooth01(t/.3):1-smooth01((t-.3)/.7);
    if(curl>0){
      const by=this.boneIndex!,bend=(name:string,ax:number,ay:number,az:number,angle:number)=>{
        const i=by.get(name);
        if(i!==undefined)bendBody(g,bones[i],ax,ay,az,angle*curl);
      };
      bend('spine_01',1,0,0,.38);bend('spine_02',1,0,0,.22);bend('neck_01',1,0,0,-.2);
      for(const s of ['l','r']){
        bend(`thigh_${s}`,1,0,0,-1.35);bend(`calf_${s}`,1,0,0,2.15);bend(`foot_${s}`,1,0,0,-.75);
        bend(`upperarm_${s}`,1,0,0,-.55);bend(`lowerarm_${s}`,1,0,0,-.6);
      }
      g.updateMatrixWorld(true);
    }
    const targetRoot=tmpTargetP.setFromMatrixPosition(bones[0].matrixWorld);
    targetRoot.y-=curl*.42*scale;
    bones[0].getWorldQuaternion(tmpTargetQ);
    for(let i=1;i<bones.length;i++)(tmpTargetLocal[i]??=new T.Quaternion()).copy(bones[i].quaternion);
    g.position.copy(savedP);g.quaternion.copy(savedQ);bones[0].quaternion.copy(savedRoot);
    g.updateMatrixWorld(true);
    // Limbs gather first; the root follows, rising last.
    const limbs=smooth01(t/.55),turn=smooth01(t/.7),rise=smooth01((t-.15)/.85);
    const blended=tmpBlendLocal;
    for(let i=1;i<bones.length;i++)(blended[i]??=new T.Quaternion()).slerpQuaternions(doll.fromLocal[i],tmpTargetLocal[i],t>=1?1:limbs);
    // Blend where the pelvis is (not the root under the feet, which would swing the body up in an arc).
    const rootQ=tmpRootQ.slerpQuaternions(doll.fromRootQ,tmpTargetQ,t>=1?1:turn);
    const offset=tmpV.copy(bones[this.boneIndex!.get('pelvis')!].position).multiplyScalar(scale);
    const fromPelvis=tmpPelvisA.copy(offset).applyQuaternion(doll.fromRootQ).add(doll.fromRoot);
    const toPelvis=tmpPelvisB.copy(offset).applyQuaternion(tmpTargetQ).add(targetRoot);
    const pelvis=tmpPelvisA.lerpVectors(fromPelvis,toPelvis,turn);
    pelvis.y=fromPelvis.y+(toPelvis.y-fromPelvis.y)*(t>=1?1:rise);
    const rootPos=tmpRootP.copy(pelvis).sub(offset.applyQuaternion(rootQ));
    this.write(rig,doll,rootPos,rootQ,null,blended);
  }

  private finish(rig:Rig,doll:Doll){
    this.dolls.delete(rig);this.pool.push(doll);this.counters.finished++;
  }

  release(rig:Rig){
    const doll=this.dolls.get(rig);
    if(!doll)return;
    // The clips key the root's position but not its rotation, so a lying or tumbling root would outlive the ragdoll: whoever
    // the rig is dressed as next (often another person) would be drawn lying or sunk in the road.
    const bones=rig.bones;
    for(let i=0;i<bones.length;i++)bones[i].quaternion.copy(doll.startLocal[i]);
    bones[0].position.copy(doll.startRoot);
    // Drawn as a primitive person again: its loose limbs take over.
    if(doll.struck?.limbs)doll.struck.limbs.skip=false;
    this.dolls.delete(rig);this.pool.push(doll);this.counters.released++;
  }

  /** Per-ragdoll state for the verify API. */
  report(){
    return [...this.dolls.values()].map(d=>({phase:d.phase,age:d.solver.age,speed:d.solver.maxSpeed,stretch:d.solver.stretch(),
      sink:d.solver.sink(),blend:d.blend}));
  }
}

const tmpSaveRoot=new T.Quaternion();
const tmpInv=new T.Quaternion(),frameLeft=new T.Vector3(),frameUp=new T.Vector3();
const tmpSaveP=new T.Vector3(),tmpSaveQ=new T.Quaternion(),tmpTargetP=new T.Vector3(),tmpTargetQ=new T.Quaternion();
const tmpRootP=new T.Vector3(),tmpRootQ=new T.Quaternion(),tmpPelvisA=new T.Vector3(),tmpPelvisB=new T.Vector3();
const tmpTargetLocal:T.Quaternion[]=[],tmpBlendLocal:T.Quaternion[]=[];
const yAxis=new T.Vector3(0,1,0);
const poseDir=new T.Vector3(),poseWant=new T.Vector3(),poseA=new T.Vector3(),poseB=new T.Vector3();
const smooth01=(t:number)=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u)};

export function createRagdolls(context:RagdollContext){return new Ragdolls(context)}
