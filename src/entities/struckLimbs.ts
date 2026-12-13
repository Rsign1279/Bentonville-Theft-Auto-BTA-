// Loose limbs for a struck primitive person (round 7, plan step 6). Low draws a struck
// person as one rigid StruckBody (impactCues.ts); without this its arms, legs and head
// stay locked to the trunk and it tumbles like a plank. Here six damped pendulums hang
// off that body: two arms, two legs, the head and the upper body over the hips. They are
// driven by the body's own motion (its velocity and spin changes, gravity, the fling of
// its spin), held by joint limits and by the ground, settle into a sprawl at rest and
// fade out over the get-up. They only read the body, so its path, stun and stand-up spot
// are unchanged. Pure numbers, no three.js: about 40 scalars per struck person.
//
// Angles are in the body frame of the drawn person (+x to its side, +y from the soles to
// the head, +z out of the chest). A limb's direction is Rz(splay)·Rx(pitch)·(0,±1,0):
// pitch swings it about the body's x axis (an arm or leg forward is negative, as Ped.draw's
// hip and arm angles), splay swings it sideways (+x positive).

/** Number of limbs, in the order ARM (-x side, +x side), LEG (-x, +x), HEAD, WAIST. */
export const LIMB_COUNT=6;
export const ARM=0,LEG=2,HEAD=4,WAIST=5;
/** The arm or leg on one side (side < 0 is the -x side). */
export const limbIndex=(kind:'arm'|'leg',side:number)=>(kind==='arm'?ARM:LEG)+(side<0?0:1);

type Range=readonly [number,number];
export type LimbSpec=Readonly<{
  /** Joint position in the body frame (metres at height scale 1). */
  px:number;py:number;pz:number;
  /** -1 hangs down from the joint (arms, legs), +1 stands up from it (head, upper body). */
  up:1|-1;
  /** Joint to the limb's centre of mass, and to its far end (for the ground), metres. */
  length:number;reach:number;
  /** Clearance the far end keeps above the ground, metres. */
  radius:number;
  pitch:Range;splay:Range;
  /** Pull toward the pose (1/s²) while tumbling and once down; damping (1/s). */
  limp:number;held:number;damp:number;
  /** Share of a sudden change of the body's motion the limb does not follow at once (0 rigid, 1 fully loose). */
  give:number;
  /** Most elbow or knee bend the limb's whip adds, radians. */
  flex:number;
  /**
   * How the bend turns the far end (for the ground): +1 a knee (the shin swings to larger
   * pitch), -1 an elbow (the forearm to smaller), 0 none; elbow: the bend Ped.draw always has.
   */
  bend:1|-1|0;elbow:number;
  /** How far the limb reaches in front of and behind its axis at the far end (a face, a chest), metres. */
  depth:number;
}>;

const arm=(side:-1|1):LimbSpec=>({px:side*.271,py:1.447,pz:0,up:-1,length:.3,reach:.6,radius:.055,
  pitch:[-2.6,1.05],splay:side<0?[-1.45,.12]:[-.12,1.45],limp:7,held:20,damp:2.2,give:.55,flex:1.15,bend:-1,elbow:.33,depth:0});
const leg=(side:-1|1):LimbSpec=>({px:side*.108,py:.92,pz:0,up:-1,length:.42,reach:.86,radius:.07,
  pitch:[-1.65,.5],splay:side<0?[-.8,.12]:[-.12,.8],limp:9,held:22,damp:3.2,give:.35,flex:1.3,bend:1,elbow:0,depth:0});
/** Joint limits and feel of each limb (see LimbSpec). */
export const LIMBS:readonly LimbSpec[]=[
  arm(-1),arm(1),leg(-1),leg(1),
  {px:0,py:1.56,pz:.02,up:1,length:.14,reach:.27,radius:.1,pitch:[-.65,.75],splay:[-.55,.55],limp:55,held:30,damp:9,give:.7,flex:0,bend:0,elbow:0,depth:.16},
  {px:0,py:1.1,pz:0,up:1,length:.32,reach:.6,radius:.13,pitch:[-.3,.85],splay:[-.3,.3],limp:85,held:40,damp:12,give:.45,flex:0,bend:0,elbow:0,depth:.14},
];

/** The rigid body the limbs hang off: orientation (body to world), velocity and spin (world). StruckBody fits. */
export type LimbBody=Readonly<{qx:number;qy:number;qz:number;qw:number;vx:number;vy:number;vz:number;wx:number;wy:number;wz:number}>;

const G=9.81;
/** Body acceleration (m/s²) the limbs follow in full; beyond it only their give share reaches them. */
const SMOOTH=25;
/** Fastest a limb swings, rad/s. */
export const LIMB_RATE=22;
/** Rest: below this swing rate (rad/s) for SLEEP_AFTER seconds the limbs stop and their rates are 0. */
const SLEEP_RATE=.12,SLEEP_AFTER=.2;
/** Share of the swing speed a limb keeps, reversed, when it hits the end of its range. */
const BOUNCE=.3;
/** Below this swing rate (rad/s) a limb on the ground, with the body down, sticks. */
const STICK=.8;
/** Fastest a limb pinned at a joint stop in the ground climbs back out (rad/s). */
const PUSH=20;
/** Largest change of angles (rad, pitch plus splay) the ground takes in one step to stop a limb on it; beyond that it climbs. */
const SNAP=.35;
/** Fraction of the get-up (0..1) by which the limbs have eased back into the standing pose. */
export const LIMB_RECOVERY=.55;
const smooth=(t:number)=>{const u=t<0?0:t>1?1:t;return u*u*(3-2*u)};
const clamp=(v:number,lo:number,hi:number)=>v<lo?lo:v>hi?hi:v;
/** g, or 0 where it would push v past the end of its range r. */
const inward=(v:number,g:number,r:Range)=>v<=r[0]+1e-6&&g<0||v>=r[1]-1e-6&&g>0?0:g;
/** The angle equal to a (mod 2π) that is nearest to b. */
const near=(a:number,b:number)=>a-2*Math.PI*Math.round((a-b)/(2*Math.PI));

/** Rotates v (body) to world with q, or world to body with the inverse. */
function turn(q:LimbBody,x:number,y:number,z:number,inverse:boolean,out:number[]){
  const qx=inverse?-q.qx:q.qx,qy=inverse?-q.qy:q.qy,qz=inverse?-q.qz:q.qz,qw=q.qw;
  const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
  out[0]=x+qw*tx+qy*tz-qz*ty;out[1]=y+qw*ty+qz*tx-qx*tz;out[2]=z+qw*tz+qx*ty-qy*tx;
  return out;
}

/**
 * The six limbs of one struck person. pitch, splay and flex are what Ped.draw adds to the
 * limbs it already draws (times weight); the rates are the pendulums' swing speeds.
 */
export class StruckLimbs {
  readonly pitch=new Float64Array(LIMB_COUNT);
  readonly splay=new Float64Array(LIMB_COUNT);
  readonly flex=new Float64Array(LIMB_COUNT);
  readonly pitchRate=new Float64Array(LIMB_COUNT);
  readonly splayRate=new Float64Array(LIMB_COUNT);
  /** 1 while the body is down, easing to 0 over the get-up. */
  weight=1;
  /** At rest with every rate 0: steps cost nothing until the body moves again. */
  asleep=false;
  /** Set while a skinned ragdoll draws this person (ragdoll.ts): the limbs are not used, so not stepped. */
  skip=false;
  /** The pose the limbs fall toward once down: per limb pitch, splay and flex. */
  private readonly sprawl=new Float64Array(LIMB_COUNT*3);
  private vx=0;private vy=0;private vz=0;private wx=0;private wy=0;private wz=0;
  private calm=0;
  /** Ground normal (body frame) and height when the limbs went to sleep. */
  private readonly sleepN=[0,1,0];private sleepH=0;
  private readonly n=[0,0,0];private readonly t=[0,0,0];private readonly d=[0,0,0];

  /** seed: a per-person number (the variant) that picks the sprawl. velocity: the body's motion before the strike. */
  constructor(seed:number,before?:Partial<LimbBody>){
    let r=((seed|0)*7919+104729)%233280;if(r<0)r+=233280;
    const rand=()=>{r=(r*9301+49297)%233280;return r/233280};
    const s=this.sprawl,set=(i:number,pitch:number,splay:number,flex:number)=>{s[i*3]=pitch;s[i*3+1]=splay;s[i*3+2]=flex};
    for(const side of [-1,1]){
      // Arms flung out along the ground, one wider than the other; legs a little apart, one knee bent.
      set(limbIndex('arm',side),-.15-rand()*.5,side*(.35+rand()*.8),.25+rand()*.6);
      set(limbIndex('leg',side),-.05-rand()*.25,side*(.06+rand()*.22),rand()<.5?.5+rand()*.5:.08);
    }
    set(HEAD,.1,(rand()*2-1)*.4,0);
    set(WAIST,0,(rand()*2-1)*.12,0);
    this.vx=before?.vx??0;this.vy=before?.vy??0;this.vz=before?.vz??0;
    this.wx=before?.wx??0;this.wy=before?.wy??0;this.wz=before?.wz??0;
  }

  /**
   * Advances dt seconds. body: the rigid body now. height: its centre of mass above the
   * ground under it, metres. resting: the body lies still (StruckBody phase 'rest').
   * com: the centre of mass above the soles in the body frame.
   */
  step(dt:number,body:LimbBody,height:number,resting:boolean,com=.98){
    if(!(dt>0))return;
    // The body's change of motion since the last step, in its own frame now.
    const dv=turn(body,body.vx-this.vx,body.vy-this.vy,body.vz-this.vz,true,this.t);
    const dvx=dv[0],dvy=dv[1],dvz=dv[2];
    const w=turn(body,body.wx,body.wy,body.wz,true,this.d),wx=w[0],wy=w[1],wz=w[2];
    const w0=turn(body,this.wx,this.wy,this.wz,true,this.d),dwx=wx-w0[0],dwy=wy-w0[1],dwz=wz-w0[2];
    this.vx=body.vx;this.vy=body.vy;this.vz=body.vz;this.wx=body.wx;this.wy=body.wy;this.wz=body.wz;
    const n=turn(body,0,1,0,true,this.n);
    if(this.asleep){
      const jolt=Math.hypot(dvx,dvy,dvz)+Math.hypot(dwx,dwy,dwz);
      const tilt=n[0]*this.sleepN[0]+n[1]*this.sleepN[1]+n[2]*this.sleepN[2];
      if(resting&&jolt<.05&&tilt>.99998&&Math.abs(height-this.sleepH)<.005)return;
      this.asleep=false;this.calm=0;
    }
    const gx=-n[0]*G,gy=-n[1]*G,gz=-n[2]*G;
    const steps=Math.min(4,Math.max(1,Math.ceil(dt*120))),h=dt/steps;
    const spin=Math.hypot(wx,wy,wz);
    let fastest=0;
    for(let i=0;i<LIMB_COUNT;i++){
      const spec=LIMBS[i],up=spec.up,L=spec.length;
      let th=this.pitch[i],ph=this.splay[i],vt=this.pitchRate[i],vp=this.splayRate[i];
      // A sudden change of the body's motion: the limb keeps its own for a moment (the body
      // moves out from under it), so it swings the other way relative to the trunk.
      {
        const st=Math.sin(th),ct=Math.cos(th),sp=Math.sin(ph),cp=Math.cos(ph);
        const dx=-up*ct*sp,dy=up*ct*cp,dz=up*st;
        const rx=spec.px+L*dx,ry=spec.py+L*dy-com,rz=spec.pz+L*dz;
        // Velocity change of the limb's centre as part of the rigid body (dv + dw × r), less
        // what gravity gave it: in flight that is nothing (limbs float with the body), lying
        // down it is the ground holding the body up (limbs fall onto the ground).
        let ux=dvx-gx*dt+dwy*rz-dwz*ry,uy=dvy-gy*dt+dwz*rx-dwx*rz,uz=dvz-gz*dt+dwx*ry-dwy*rx;
        // Up to SMOOTH m/s² is followed like a pendulum would; a sharper jolt (the strike, a
        // landing) mostly passes into the trunk, and the loose share (give) whips the limb.
        const jolt=Math.hypot(ux,uy,uz),cap=SMOOTH*dt;
        if(jolt>cap){const k=(cap+(jolt-cap)*spec.give)/jolt;ux*=k;uy*=k;uz*=k}
        const etx=up*st*sp,ety=-up*st*cp,etz=up*ct,epx=-up*ct*cp,epy=-up*ct*sp;
        const c2=Math.max(.25,ct*ct);
        vt-=(ux*etx+uy*ety+uz*etz)/L;
        vp-=(ux*epx+uy*epy)/(L*c2);
      }
      // Down, the pull toward the sprawl is critically damped: the limbs settle without wobbling.
      const k=resting?spec.held:spec.limp,damp=resting?Math.max(spec.damp,2*Math.sqrt(spec.held)):spec.damp;
      // Once down (or sliding slowly on the ground) the limbs fall toward the sprawl; in the air they hang limp.
      const down=resting||height<.45&&Math.hypot(body.vx,body.vz)<1.5;
      const tp=down?this.sprawl[i*3]:0,ts=down?this.sprawl[i*3+1]:0;
      let touching=false;
      for(let s=0;s<steps;s++){
        const st=Math.sin(th),ct=Math.cos(th),sp=Math.sin(ph),cp=Math.cos(ph);
        const dx=-up*ct*sp,dy=up*ct*cp,dz=up*st;
        const etx=up*st*sp,ety=-up*st*cp,etz=up*ct,epx=-up*ct*cp,epy=-up*ct*sp;
        // The fling of the body's spin (ω²r - (ω·r)ω) at the limb's centre.
        const rx=spec.px+L*dx,ry=spec.py+L*dy-com,rz=spec.pz+L*dz,wr=wx*rx+wy*ry+wz*rz,w2=spin*spin;
        const ax=w2*rx-wr*wx,ay=w2*ry-wr*wy,az=w2*rz-wr*wz;
        const c2=Math.max(.25,ct*ct);
        vt+=((ax*etx+ay*ety+az*etz)/L-k*(th-tp)-damp*vt)*h;
        vp+=((ax*epx+ay*epy)/(L*c2)-k*(ph-ts)-damp*vp)*h;
        vt=clamp(vt,-LIMB_RATE,LIMB_RATE);vp=clamp(vp,-LIMB_RATE,LIMB_RATE);
        const t0=th,p0=ph;
        th+=vt*h;ph+=vp*h;
        // A joint stop: the limb bounces back off it a little.
        let bt=0,bp=0;
        if(th<spec.pitch[0]||th>spec.pitch[1])bt=-vt*BOUNCE;
        if(ph<spec.splay[0]||ph>spec.splay[1])bp=-vp*BOUNCE;
        [th,ph]=this.limit(spec,th,ph);
        // The far end stays above the ground.
        if(this.ground(spec,th,ph,height,com,this.flex[i],h)){th=this.d[0];ph=this.d[1];touching=true}
        // Rates from what the constraints let through: nothing keeps pushing into a stop or the ground.
        vt=clamp(bt||(th-t0)/h,-LIMB_RATE,LIMB_RATE);vp=clamp(bp||(ph-p0)/h,-LIMB_RATE,LIMB_RATE);
        if(touching){
          const f=Math.exp(-14*h);vt*=f;vp*=f;
          // A limb lying on the ground stays where it fell unless something throws it (static friction).
          if(down&&Math.hypot(vt,vp)<STICK&&this.clear(spec,t0,p0,height,com,this.flex[i])>=0){th=t0;ph=p0;vt=vp=0}
        }
      }
      this.pitch[i]=th;this.splay[i]=ph;this.pitchRate[i]=vt;this.splayRate[i]=vp;
      fastest=Math.max(fastest,Math.abs(vt),Math.abs(vp));
      // Elbows and knees: thrown open by a fast swing, folding to the sprawl's bend once down.
      if(spec.flex>0){
        const want=down?this.sprawl[i*3+2]:Math.min(spec.flex,.2+Math.hypot(vt,vp)*.07);
        this.flex[i]+=(want-this.flex[i])*(1-Math.exp(-(down?5:10)*dt));
      }
    }
    this.calm=resting&&fastest<SLEEP_RATE?this.calm+dt:0;
    if(this.calm>=SLEEP_AFTER){
      this.pitchRate.fill(0);this.splayRate.fill(0);
      this.asleep=true;this.sleepN[0]=n[0];this.sleepN[1]=n[1];this.sleepN[2]=n[2];this.sleepH=height;
    }
  }

  /** Clamps to the joint's range (returns the clamped pitch and splay). */
  private limit(spec:LimbSpec,th:number,ph:number):[number,number]{
    return [clamp(th,spec.pitch[0],spec.pitch[1]),clamp(ph,spec.splay[0],spec.splay[1])];
  }

  /**
   * How far (as a fraction of the limb's reach) its far end clears the ground plane under the
   * body (normal this.n) at these angles; negative when it would be in the ground.
   */
  private clear(spec:LimbSpec,th:number,ph:number,height:number,com:number,flex:number){
    const n=this.n,up=spec.up,e=spec.elbow+flex,te=th+spec.bend*e/2,ct=Math.cos(te),st=Math.sin(te),sp=Math.sin(ph),cp=Math.cos(ph);
    const base=height+n[0]*spec.px+n[1]*(spec.py-com)+n[2]*spec.pz;
    // The far end's front or back, whichever is lower (the limb's forward axis is Rz·Rx·(0,0,1)).
    const front=spec.depth&&Math.abs(st*sp*n[0]-st*cp*n[1]+ct*n[2])*spec.depth;
    return up*(-ct*sp*n[0]+ct*cp*n[1]+st*n[2])-(spec.radius+front-base)/(spec.reach*Math.cos(e/2));
  }

  /**
   * True when the limb's far end would be below the ground; then this.d holds the pitch and
   * splay to take instead. Normally that is the nearest pair inside the joint's range that
   * puts the far end back on the ground (it stops there). A limb pinned at a joint stop as
   * the body rolls onto it has no such pair near by: it climbs out along the way that
   * gains the most height, at most PUSH rad/s, never sweeping on through the ground.
   * A bent limb's far end is the hand or foot: it points along the joint angle plus half
   * the bend, and reaches less far.
   */
  private ground(spec:LimbSpec,th:number,ph:number,height:number,com:number,flex:number,h:number){
    const now=this.clear(spec,th,ph,height,com,flex);
    if(now>=0)return false;
    const e=spec.elbow+flex,off=spec.bend*e/2;
    const n=this.n,up=spec.up,R=spec.reach*Math.cos(e/2),te=th+off;
    const st0=Math.sin(te),front=spec.depth&&Math.abs(st0*Math.sin(ph)*n[0]-st0*Math.cos(ph)*n[1]+Math.cos(te)*n[2])*spec.depth;
    const need=(spec.radius+front-(height+n[0]*spec.px+n[1]*(spec.py-com)+n[2]*spec.pz))/R;
    let dx=-up*Math.cos(te)*Math.sin(ph),dy=up*Math.cos(te)*Math.cos(ph),dz=up*Math.sin(te);
    for(let it=0;it<2;it++){
      const a=dx*n[0]+dy*n[1]+dz*n[2],push=Math.max(0,Math.min(1,need)-a)+1e-4;
      dx+=n[0]*push;dy+=n[1]*push;dz+=n[2]*push;
      const l=Math.hypot(dx,dy,dz)||1;dx/=l;dy/=l;dz/=l;
    }
    // Two (pitch, splay) pairs point the same way: (t, p) and (±π - t, p + π). Take the
    // nearer (so a limb pitched past straight down does not flip), as joint angles in range.
    const t1=Math.asin(clamp(up*dz,-1,1)),p1=Math.atan2(-up*dx,up*dy);
    const t2=t1>=0?Math.PI-t1:-Math.PI-t1;
    let bestT=th,bestP=ph,bestFar=Infinity;
    for(let k=0;k<2;k++){
      const tj=clamp(near((k?t2:t1)-off,th),spec.pitch[0],spec.pitch[1]),pj=clamp(near(k?p1+Math.PI:p1,ph),spec.splay[0],spec.splay[1]);
      const far=Math.abs(tj-th)+Math.abs(pj-ph);
      if(far<bestFar&&far<SNAP&&this.clear(spec,tj,pj,height,com,flex)>=-1e-3){bestT=tj;bestP=pj;bestFar=far}
    }
    if(bestFar===Infinity){
      // Climb: the gradient of the clearance, kept inside the joint's range.
      const q=.01,gt=(this.clear(spec,th+q,ph,height,com,flex)-now)/q,gp=(this.clear(spec,th,ph+q,height,com,flex)-now)/q;
      const ft=inward(th,gt,spec.pitch),fp=inward(ph,gp,spec.splay),l=Math.hypot(ft,fp);
      if(l>0){bestT=clamp(th+ft/l*PUSH*h,spec.pitch[0],spec.pitch[1]);bestP=clamp(ph+fp/l*PUSH*h,spec.splay[0],spec.splay[1])}
    }
    this.d[0]=bestT;this.d[1]=bestP;
    return true;
  }

  /** The get-up: s from 0 to 1 over it. The limbs stop and ease back into the standing pose. */
  release(s:number){
    this.weight=1-smooth(s/LIMB_RECOVERY);
    if(!this.asleep){this.pitchRate.fill(0);this.splayRate.fill(0);this.asleep=true;this.sleepH=-1}
  }
}
