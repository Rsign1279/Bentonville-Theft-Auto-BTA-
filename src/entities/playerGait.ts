import {angleDelta,clamp} from '../core/time';
import type {Models} from './models';
import {skins} from './ped';
import {BROW,EYE,MOUTH,blink} from './faces';
import {drawDetailedFace} from './detailedFace';
import {drawLeadHair,type LeadAppearance} from './leadAppearance';
import {drawRefinedLeadFace} from './refinedLeadFace';
import type {FootPlant,HandTarget,PlayerRig} from '../core/realismHooks';
import type {Player} from './player';

type Root = {x:number;y:number;z:number;yaw:number};
type Writable<T> = {-readonly [K in keyof T]:T[K]};
type RigState = Omit<Writable<PlayerRig>,'feet'|'hands'>&{
  feet:[Writable<FootPlant>,Writable<FootPlant>];
  hands:{left:Writable<HandTarget>|null;right:Writable<HandTarget>|null};
};
type Motion = {
  crouch:number;headBob:number;sway:number;roll:number;pitch:number;swing:number;counterYaw:number;
  hips:number;hipRoll:number;elbow:number;gaze:number;leap:number;launch:number;
  /** Push-off arm swing (rad, positive back), primitive body only. */
  arms:number;
};
type Foot = {
  x:number;y:number;z:number;yaw:number;pitch:number;
  lastX:number;lastY:number;lastZ:number;lastYaw:number;lastPitch:number;
  ground:number;lastGround:number;fromGround:number;toGround:number;
  fromX:number;fromY:number;fromZ:number;fromYaw:number;fromPitch:number;
  toX:number;toZ:number;toYaw:number;
  phase:number;swingStart:number;swingProgress:number;settle:number;catchUp:number;stepping:boolean;replanted:boolean;targetReady:boolean;
  /** Body-relative foot position while airborne (forward, lateral), so the legs move with the body and never snap. */
  airF:number;airS:number;
};

const TAU = Math.PI*2;
const HALF_STANCE = .113;
/** Rate (1/s) of the landing give: its deepest point comes 1/LANDING_GIVE s after touchdown. */
const LANDING_GIVE = 13;
const ANKLE = .105;
const THIGH = .443;
const SHIN = .435;
/**
 * The primitive body's hip sockets sit this far above the gait's hip point, inside the pelvis
 * block. Hung from the hip point itself, the legs (0.878 m) could not reach straight down to the
 * ankles of a body standing at 0.928 m, so the knees stayed bent about 40 degrees: from the side
 * the walk looked like sitting back on the heels.
 */
const SOCKET = .045;
/** Running keeps the legs hung from the hip point (round four's running stride was tuned that way). */
const socket = (speed:number) => SOCKET*(1-blend(2.15,4.15,speed));
/** How much of an unhurried upright walk the gait is in: 0 standing, jogging or crouched, 1 at a walk. */
const walking = (speed:number,crouch:number) => blend(.2,1.1,speed)*(1-blend(1.93,3.85,speed))*(1-crouch);
/**
 * Round seven: the walk still sat on bent knees at mid-stance (about 44 degrees on the stance leg,
 * 29 on average). The legs reach straight at mid-stance, but the pelvis was held down there by the
 * other foot, just lifted off far behind, and then climbed back too slowly. While walking, that
 * foot now folds up (rises) instead of pulling the pelvis down (up to WALK_FOLD m), the pelvis
 * rises faster (WALK_RISE more per second), and the stance is a little shorter (WALK_STANCE of the
 * cycle), so the trailing foot is not as far back when it lifts. A higher hip socket was tried and
 * changes nothing: the pelvis is reach-limited there, so it only sinks by the same amount.
 */
const WALK_FOLD = .1, WALK_RISE = 16, WALK_STANCE = .03;
/** Forward carriage (rad) of the primitive body's chest and head once walking. */
const WALK_CARRIAGE = .055;
/**
 * Where a stride's touchdown lands, as a share of the stance sweep ahead of the hips. Walking
 * puts the foot down a little closer (more of the stance is spent behind the body).
 */
const STRIDE_LEAD = .47, WALK_LEAD_BACK = .08;
/**
 * Jump push-off. The jump leaves the ground on the key press (no wind-up delay), so the body shows
 * the end of the push instead: on the takeoff frame the pelvis is down (LAUNCH_DIP standing, less
 * out of a stride) and springs up over LAUNCH_TIME seconds while the pushing feet stay on the
 * ground until the legs are straight, toes last. Hidden in the rise; physics and timing unchanged.
 */
const LAUNCH_DIP = .17, LAUNCH_TIME = .18, PUSH_TIME = .1;
/**
 * The arms of the push-off (rad, positive swings them back): back behind the hips on the takeoff
 * frame, then up and forward through the rise (round seven; it read as a stiff accent before).
 * Scaled like the dip, so a running jump keeps most of its stride arms.
 */
const LAUNCH_ARMS_BACK = .55, LAUNCH_ARMS_UP = -1.25;
function launchArms(age:number){
  if(!(age<.7))return 0;
  const up=smooth(clamp((age-.03)/.17,0,1)),settle=smooth(clamp((age-.28)/.4,0,1));
  return LAUNCH_ARMS_BACK*(1-up)+LAUNCH_ARMS_UP*up*(1-settle);
}
/** Forward lean (rad per metre of dip) of the push-off: chest over the toes. */
const LAUNCH_LEAN = 1.9;
/** Straight-leg reach from the hip socket to the ankle, a little short of full length. */
const LEG_REACH = THIGH+SHIN-.012;
const LERP = (a:number,b:number,t:number) => a+(b-a)*t;
const smooth = (t:number) => t*t*(3-2*t);
const ease = (t:number) => t*t*t*(t*(t*6-15)+10);
const blend = (lo:number,hi:number,n:number) => smooth(clamp((n-lo)/(hi-lo),0,1));

const streetGestures={
  punch:{duration:.43, left:-.64,right:-1.47,elbow:.28,lean:.17,twist:.22},
  shove:{duration:.49, left:-1.25,right:-1.25,elbow:.30,lean:.20,twist:0},
  pulse:{duration:.42, left:-.85,right:-1.40,elbow:.25,lean:.03,twist:.06},
  pull:{duration:.60, left:-1.20,right:-1.37,elbow:.56,lean:.10,twist:.16},
  latch:{duration:.50, left:-.28,right:-1.02,elbow:.63,lean:.14,twist:.20},
  breakWindow:{duration:.42,left:-.48,right:-1.34,elbow:.72,lean:.12,twist:-.17},
  climbIn:{duration:.33,left:-.98,right:-1.23,elbow:.51,lean:.28,twist:-.24},
  recoil:{duration:.44, left:-.96,right:-.96,elbow:.56,lean:-.18,twist:0},
} as const;
export type StreetGesture=keyof typeof streetGestures;

const propAnchor={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};

function foot():Foot {
  return {x:0,y:0,z:0,yaw:0,pitch:0,lastX:0,lastY:0,lastZ:0,lastYaw:0,lastPitch:0,
    fromX:0,fromY:0,fromZ:0,fromYaw:0,fromPitch:0,toX:0,toZ:0,toYaw:0,ground:0,lastGround:0,fromGround:0,toGround:0,
    phase:0,swingStart:0,swingProgress:0,settle:0,catchUp:0,stepping:false,replanted:false,targetReady:false,airF:0,airS:0};
}
function capture(f:Foot) {
  f.lastX=f.x;f.lastY=f.y;f.lastZ=f.z;f.lastYaw=f.yaw;f.lastPitch=f.pitch;f.lastGround=f.ground;
}
/**
 * A foot rolled onto its ball (or heel) is drawn about that contact point while on the ground and
 * about its ankle in the air. At lift-off, move the foot to where the rolled ankle already is, so the
 * ankle does not drop and slide back as the contact pivot fades (5-9 cm with a walking heel-off).
 */
function rollOff(f:Foot) {
  const weight=1-blend(0,.043,f.y);
  if(weight<=0||f.pitch===0)return;
  const pivot=f.pitch>=0?.195:-.081,c=Math.cos(f.pitch),s=Math.sin(f.pitch);
  const up=(ANKLE*(c-1)+pivot*s)*weight,ahead=(pivot*(1-c)+ANKLE*s)*weight;
  f.y+=up;f.x+=Math.sin(f.yaw)*ahead;f.z+=Math.cos(f.yaw)*ahead;
}
function captureSwing(f:Foot) {
  rollOff(f);
  f.fromX=f.x;f.fromY=f.y;f.fromZ=f.z;f.fromYaw=f.yaw;f.fromPitch=f.pitch;f.fromGround=f.ground;
  f.targetReady=false;
}
/**
 * Moves a swinging foot from its lift-off to its target; returns the swing's height curve (0..1).
 * kick (0 walking .. 1 running) shapes a running swing: the heel rises early and high behind the
 * body (heel recovery), the toes point down, and the foot comes through late (see tuckSwing),
 * instead of a walking foot's low, symmetric arc.
 */
function moveSwing(f:Foot,t:number,lift:number,liftOff=0,landingPitch=-.11,kick=0) {
  const phase=t+liftOff*t*(1-t);
  const travel=LERP(smooth(phase),ease(phase),.32);
  // Walking peaks mid-swing; a running heel peaks about a third of the way through.
  const rise=t>=1?1:Math.pow(t,1-.4*kick);
  const arc=t>=1?0:Math.sin(Math.PI*rise),height=arc*arc;
  f.x=LERP(f.fromX,f.toX,travel);
  f.z=LERP(f.fromZ,f.toZ,travel);
  // A foot that lifts off already raised (heel-off roll, a step started in the air) settles from that
  // height into the arc instead of stacking the arc on top of it.
  const settle=LERP(f.fromY,0,travel),arch=lift*height;
  f.y=Math.max(settle,arch)+.25*Math.min(settle,arch);
  f.ground=LERP(f.fromGround,f.toGround,travel);
  f.yaw=f.fromYaw+angleDelta(f.fromYaw,f.toYaw)*travel;
  f.pitch=LERP(f.fromPitch,landingPitch,smooth(t))+.25*arc*Math.cos(Math.PI*t)+kick*.85*height*(1-smooth(t));
  return height;
}
/**
 * Running: while the heel is up the knee is folded, so the foot rides close under the seat
 * instead of trailing a straight leg behind or reaching out ahead early. Body frame, forward only;
 * no effect at lift-off or touchdown (height 0).
 */
function tuckSwing(f:Foot,root:Root,cs:number,sn:number,amount:number) {
  if(amount<=0)return;
  const dx=f.x-root.x,dz=f.z-root.z,forward=dx*sn+dz*cs;
  const pull=forward*amount*(forward<0?1:.55);
  f.x-=sn*pull;f.z-=cs*pull;
}
function limitSwingReach(f:Foot,x:number,z:number,limit:number) {
  const dx=f.x-x,dz=f.z-z,reach=Math.hypot(dx,dz);
  if(reach<=limit)return;
  const scale=limit/reach;
  f.x=x+dx*scale;
  f.z=z+dz*scale;
  f.y=Math.max(f.y,.035);
}
function motion():Motion {
  return {crouch:0,headBob:0,sway:0,roll:0,pitch:0,swing:0,counterYaw:0,hips:.928,hipRoll:0,elbow:.27,gaze:0,leap:0,launch:0,arms:0};
}

export class PlayerGait {
  private feet = [foot(),foot()];
  private ground=(x:number,z:number)=>0;
  private phase = .07;
  private idleTime = 0;
  /** Landing dip of the pelvis (m): a critically damped give, deepest (landingPeak) 1/LANDING_GIVE s after touchdown. */
  private landing = 0;
  private landingPeak = 0;
  private landingAge = 0;
  /** Height above the floor last step, and the descent speed (m/s) it gives in the air. */
  private lastHeight = 0;
  private descent = 0;
  /** The foot that reaches forward for the landing of a running jump (-1 for a standing jump). */
  private airLead = -1;
  /** Seconds since a jump left the ground (Infinity when none is in its push-off), and its dip (m). */
  private launchAge = Infinity;
  private launchPeak = 0;
  private pushTime = PUSH_TIME;
  private replantDelay = 0;
  private reverseStep = 0;
  private headingX = 0;
  private headingZ = 0;
  private wasAirborne = false;
  private wasMoving = false;
  private current = motion();
  private previous = motion();
  private street?:{kind:StreetGesture;age:number;previousAge:number};
  private previousPhase = .07;
  /**
   * The phase the body shows (clips, bob, arm swing). It follows the stepping phase, but eases
   * across a re-sync instead of jumping, so a corrective step never pops the arms.
   */
  private shown = .07;
  private previousShown = .07;
  private speed = 0;
  private previousSpeed = 0;
  /** Per foot, the pelvis height its leg reaches straight while it folds (Infinity otherwise; scratch). */
  private readonly fold = [0,0];
  private readonly hand = [{x:0,y:0,z:0},{x:0,y:0,z:0}];
  private readonly rigState:RigState = {
    x:0,y:0,z:0,yaw:0,ground:0,hip:.928,crouch:0,roll:0,pitch:0,sway:0,counterYaw:0,gaze:0,hipRoll:0,headBob:0,
    swing:0,elbow:.27,airborne:false,landing:0,leap:0,launch:0,phase:0,speed:0,
    feet:[{x:0,y:0,z:0,yaw:0,pitch:0,planted:true},{x:0,y:0,z:0,yaw:0,pitch:0,planted:true}],
    hands:{left:null,right:null},gesture:null,gestureAmount:0,appearance:undefined as unknown as LeadAppearance,
  };

  setGroundSampler(ground:(x:number,z:number)=>number){this.ground=ground}

  reset(root:Root) {
    this.phase=this.previousPhase=this.shown=this.previousShown=.07;this.speed=this.previousSpeed=0;this.idleTime=0;this.landing=this.landingPeak=this.landingAge=this.lastHeight=this.descent=0;this.launchAge=Infinity;this.launchPeak=0;this.replantDelay=this.reverseStep=0;
    this.headingX=this.headingZ=0;this.wasAirborne=this.wasMoving=false;
    this.current=motion();this.previous=motion();
    this.street=undefined;
    const cs=Math.cos(root.yaw),sn=Math.sin(root.yaw);
    for(let i=0;i<2;i++){
      const f=this.feet[i],side=i*2-1;
      f.x=root.x+cs*side*HALF_STANCE;
      f.z=root.z-sn*side*HALF_STANCE;
      f.yaw=root.yaw+side*.105;
      f.ground=this.soleGround(f.x,f.z,f.yaw);
      f.y=f.pitch=f.settle=f.catchUp=f.phase=0;
      f.stepping=f.replanted=false;
      capture(f);
    }
  }

  beginStreetGesture(kind:StreetGesture) {this.street={kind,age:0,previousAge:0}}

  step(root:Root,dt:number,vx:number,vz:number,crouch:boolean,yawRate:number,forwardAccel:number,floor:number) {
    const motion=this.current;
    Object.assign(this.previous,motion);
    this.previousPhase=this.phase;this.previousShown=this.shown;this.previousSpeed=this.speed;
    for(const f of this.feet) capture(f);
    if(this.street){
      const street=this.street,duration=streetGestures[street.kind].duration;
      street.previousAge=street.age;
      if(street.age>=duration)this.street=undefined;
      else street.age=Math.min(duration,street.age+dt);
    }

    const speed=Math.hypot(vx,vz),moving=speed>(this.wasMoving?.09:.19),airborne=root.y>.012;
    this.speed=speed;
    const cs=Math.cos(root.yaw),sn=Math.sin(root.yaw);
    const run=blend(2.15,4.15,speed),sprint=blend(4.15,7.2,speed),pace=blend(0,1.25,speed);
    const filter=1-Math.exp(-dt*12);
    motion.crouch=LERP(motion.crouch,+crouch,filter);
    const brisk=blend(1.93,3.85,speed);
    const stride=LERP(.74+.435*speed,.69+.43*speed-.34*sprint,brisk)*(1-.18*motion.crouch);
    const stance=.612-run*.218-sprint*.115+motion.crouch*.065-WALK_STANCE*walking(speed,motion.crouch);
    const frequency=moving?speed/stride:0;
    this.idleTime+=dt;
    this.replantDelay=Math.max(0,this.replantDelay-dt);
    this.reverseStep=Math.max(0,this.reverseStep-dt);
    if(speed>.56){
      const hx=vx/speed,hz=vz/speed;
      if(hx*this.headingX+hz*this.headingZ<-.35){
        this.reverseStep=.22;
        this.replantDelay=0;
      }
      this.headingX=hx;this.headingZ=hz;
    }
    if(airborne){
      if(!this.wasAirborne){
        // Take off from where the feet are: the swinging (or rear) foot reaches forward for the landing.
        this.airLead=-1;
        if(this.wasMoving&&speed>.5){
          const ahead=this.feet.map(f=>(f.x-root.x)*sn+(f.z-root.z)*cs);
          const swinging=this.feet.findIndex(f=>f.stepping||f.catchUp>0);
          this.airLead=swinging>=0?swinging:ahead[0]<ahead[1]?0:1;
        }
        for(const f of this.feet){
          const dx=f.x-root.x,dz=f.z-root.z;
          f.airF=dx*sn+dz*cs;f.airS=dx*cs-dz*sn;
        }
        this.launchAge=0;this.launchPeak=LAUNCH_DIP*(1-.55*pace)*(1-motion.crouch);
        // Out of a stride the stance foot is already near the end of its push.
        this.pushTime=PUSH_TIME*(1-.45*pace);
      }else this.launchAge+=dt;
      const launch=this.launchDip();
      const tuck=1-Math.exp(-dt*10);
      for(let i=0;i<2;i++){
        const f=this.feet[i],side=i*2-1;
        const lead=this.airLead<0?0:i===this.airLead?1:-1;
        const reach=Math.min(.42,stride*stance*.47);
        const forward=LERP(side*.105-.092,lead>0?reach:lead<0?-.3-.14*run:side*.105-.092,pace);
        const lift=LERP(.166+side*.064,lead>0?.11:lead<0?.25:.166+side*.064,pace);
        f.airF=LERP(f.airF,forward,tuck);f.airS=LERP(f.airS,side*HALF_STANCE,tuck);
        f.x=root.x+cs*f.airS+sn*f.airF;
        f.z=root.z-sn*f.airS+cs*f.airF;
        // A trailing foot just off its push kicks its heel up quickly behind.
        f.y=LERP(f.y,lift,lead<0&&this.launchAge<this.pushTime+.2?1-Math.exp(-dt*24):filter);
        f.ground=LERP(f.ground,this.ground(root.x,root.z),filter);
        f.yaw=root.yaw+angleDelta(root.yaw,f.yaw)*(1-tuck)+side*.105*tuck;
        f.pitch=LERP(f.pitch,LERP(.36,lead>0?-.06:lead<0?.5:.36,pace),tuck);
        if(this.launchAge<this.pushTime&&lead<=0)this.pushOff(f,root,cs,sn,motion.hips-launch,speed);
        f.stepping=f.replanted=false;
        f.settle=f.catchUp=0;
      }
    } else if(moving) {
      if(this.wasAirborne&&this.airLead>=0){
        // A running landing: the reaching foot touches down at the start of its stance and the
        // other swings through, so the stride carries on instead of restarting from a standstill
        // (a standing-start phase here left one leg stuck in recovery steps until the player stopped).
        this.phase=this.airLead===0?0:.5;
        const lead=this.feet[this.airLead];
        lead.toX=lead.x;lead.toZ=lead.z;lead.toYaw=lead.yaw;lead.toGround=this.soleGround(lead.x,lead.z,lead.yaw);
        for(const f of this.feet){f.phase=0;f.replanted=false;f.stepping=false;f.catchUp=0}
      } else if(!this.wasMoving||this.wasAirborne){
        // Use the rear foot for the first step, leaving the foot already in front to support the body.
        const along=(this.feet[1].x-this.feet[0].x)*vx+(this.feet[1].z-this.feet[0].z)*vz;
        this.phase=(stance+.10+(along<0?.5:0))%1;
      }
      const startFromRest=!this.wasMoving;
      this.phase=(this.phase+dt*frequency)%1;
      if(startFromRest)this.shown=this.phase;
      else{
        let gap=this.phase-((this.shown+dt*frequency)%1);
        gap-=Math.round(gap);
        this.shown=(((this.shown+dt*frequency+gap*(1-Math.exp(-dt*7)))%1)+1)%1;
      }
      const width=HALF_STANCE+.02*motion.crouch;
      const turnDemand=blend(.8,3.6,Math.abs(yawRate));
      const envelope=.535+run*.062+sprint*.071-motion.crouch*.061-turnDemand*.071;
      const replant=this.replantSupport(root,cs,sn,width,envelope,yawRate);
      const lift=.084+run*.19+sprint*.15;
      for(let i=0;i<2;i++){
        const f=this.feet[i],side=i*2-1,phase=(this.phase+i*.5)%1;
        f.settle=0;
        const wrapped=phase<f.phase;
        if(wrapped) f.replanted=false;
        f.phase=phase;
        const hipX=root.x+cs*side*width,hipZ=root.z-sn*side*width;
        const reach=Math.hypot(f.x-hipX,f.z-hipZ);
        // Past mid-stride a far-back foot simply lifts into its normal swing; a recovery step is for a
        // supporting foot that the body has left behind.
        const hazard=reach>envelope+.047&&!(phase>=stance&&!f.replanted);
        const late=phase>=stance&&(1-phase)/frequency<.11;
        if(!f.stepping&&(hazard||i===replant||late&&!f.replanted)){
          if(hazard||i===replant||reach>.25){
            captureSwing(f);f.catchUp=dt;
            f.swingProgress=0;f.stepping=true;
          } else f.replanted=true;
        }
        if(f.catchUp>0){
          // Use a short recovery step when a sudden change would stretch a supporting leg too far.
          const duration=.3-.03*run-.04*sprint;
          const progress=clamp(f.catchUp/duration,0,1);
          // It lands where a normal stride would, since its stance starts there (see below).
          const lead=Math.min(.48,stride*stance*.47);
          f.swingProgress=progress;
          this.targetFoot(f,root,dt,vx,vz,side*width,(1-progress)*duration,lead,.082,yawRate,progress);
          moveSwing(f,progress,.082+run*.106,.18,-.08);
          limitSwingReach(f,hipX,hipZ,envelope+.088);
          this.clearSole(f);
          f.catchUp+=dt;
          if(progress>=1){
            f.catchUp=0;f.stepping=false;f.replanted=false;
            // The foot has just touched down: start its stance here, so the next step is a normal
            // stride. (Left at the old phase, the foot sat out its swing, fell behind the body and
            // needed another recovery step every cycle: a lasting shuffle after a reverse, a sharp
            // turn, a sudden stop or a change of pace.)
            this.phase=(1-i*.5)%1;
            for(let j=0;j<2;j++)this.feet[j].phase=(this.phase+j*.5)%1;
            f.phase=0;
            // A foot still in the air carries on from where its swing is in the new cycle (it used to
            // be put down at its target in one frame, a jump of up to 0.66 m).
            const other=this.feet[1-i];
            if(other.stepping&&other.swingProgress<1)
              other.swingStart=(other.phase-other.swingProgress)/(1-other.swingProgress);
          }
          continue;
        }
        if(f.stepping&&(wrapped||phase<f.swingStart)){
          moveSwing(f,1,0);
          f.stepping=false;
        }
        if(!f.stepping&&!f.replanted&&phase>=stance){
          captureSwing(f);f.swingStart=phase;f.swingProgress=0;f.stepping=true;
        }
        if(f.stepping){
          const progress=clamp((phase-f.swingStart)/Math.max(.001,1-f.swingStart),0,1);
          f.swingProgress=progress;
          const remaining=Math.min(.42,(1-phase)/frequency);
          const lead=Math.min(.48,stride*stance*(STRIDE_LEAD-WALK_LEAD_BACK*(1-run)));
          this.targetFoot(f,root,dt,vx,vz,side*width,remaining,lead,.105-.06*sprint,yawRate,progress);
          const height=moveSwing(f,progress,lift*pace,-.16*run-.2*sprint,-.11+.06*run,run);
          tuckSwing(f,root,cs,sn,height*(.42*run+.12*sprint));
          limitSwingReach(f,hipX,hipZ,envelope+.088);
          this.clearSole(f);
        } else {
          f.y=LERP(f.y,0,filter);
          const contact=phase<stance?phase/stance:0;
          const heel=(1-blend(0,.24,contact))*.12*(1-.75*run);
          // Heel-off: a walking heel peels up through the last part of stance, so the trailing leg
          // is short enough at double support that the pelvis need not sink (it used to rise only
          // 0.23 rad, right at the end, and the hips dropped about 12 cm between steps).
          const toe=blend(LERP(.5,.72,run),1,contact)*LERP(.75,.38,run);
          f.pitch=LERP(f.pitch,(toe-heel)*pace,filter);
        }
      }
    } else {
      // A small closing step returns an extended foot to its standing position.
      let settling=this.feet.findIndex(f=>f.settle>0);
      for(let i=0;i<2;i++){
        const f=this.feet[i],side=i*2-1;
        const targetX=root.x+cs*side*HALF_STANCE,targetZ=root.z-sn*side*HALF_STANCE;
        const extended=Math.hypot(targetX-f.x,targetZ-f.z)>.14;
        if(settling<0&&(extended||f.stepping||f.y>.01)){
          captureSwing(f);f.settle=dt;settling=i;
        }
        if(i===settling){
          f.toX=targetX;f.toZ=targetZ;f.toYaw=root.yaw+side*.105;
          f.toGround=this.soleGround(f.toX,f.toZ,f.toYaw);
          f.settle=Math.min(1,f.settle+dt*6);
          moveSwing(f,f.settle,.056,0,0);
          this.clearSole(f);
          if(f.settle>=1) f.settle=0;
        } else {
          f.pitch=LERP(f.pitch,0,filter);
          if(f.y>0){
            f.y=f.y>.001?LERP(f.y,0,filter):0;
            const targetGround=this.soleGround(f.x,f.z,f.yaw);
            f.ground=f.y===0?targetGround:LERP(f.ground,targetGround,filter);
          }
        }
        f.stepping=f.replanted=false;
        f.catchUp=0;
      }
    }

    // Touchdown gives at the knees in proportion to the fall: about 7 cm for a standing jump's
    // 4 m/s, more from a ledge, and much less when the landing runs on into a stride.
    if(airborne)this.descent=Math.max(0,(this.lastHeight-root.y)/Math.max(dt,1e-4));
    this.lastHeight=root.y;
    if(this.wasAirborne&&!airborne){
      this.landingPeak=clamp(.026*this.descent,.012,.17)*(1-.62*run-.12*sprint)*(1-.4*motion.crouch);
      this.landingAge=0;
    }
    if(this.landingPeak>0){
      this.landingAge+=dt;
      const k=LANDING_GIVE*this.landingAge;
      this.landing=this.landingPeak*k*Math.exp(1-k);
      if(k>12)this.landing=this.landingPeak=0;
    }
    this.wasAirborne=airborne;this.wasMoving=moving;
    if(airborne&&this.airLead>=0){
      // A running leap: the body's cycle (clips, arms) eases to just before the lead foot's
      // contact, where that leg reaches forward and the other trails, and lands in step.
      const goal=(this.airLead===0?0:.5)-.06;
      let gap=goal-this.shown;gap-=Math.round(gap);
      this.shown=((this.shown+gap*(1-Math.exp(-dt*7)))%1+1)%1;
      this.phase=this.shown;
    }else if(!moving)this.shown=this.phase;
    const cycle=this.shown*TAU;
    const breathing=(Math.sin(this.idleTime*2.55)+.16*Math.sin(this.idleTime*1.41))*(1-pace);
    const rise=(.017+run*.014+sprint*.011)*(1-motion.crouch*.48)*pace;
    const bob=airborne?0:-Math.cos(cycle*2)*rise;
    const [left,right]=this.feet;
    const support=(blend(0,.11,left.y)-blend(0,.11,right.y))*(airborne?0:pace);
    const shift=Math.sin(this.idleTime*.73+.32*Math.sin(this.idleTime*.23))*(1-pace);
    motion.headBob=LERP(motion.headBob,bob-this.landing+breathing*.004,filter);
    motion.sway=LERP(motion.sway,support*(.031-run*.010)+shift*.019,filter);
    motion.hipRoll=LERP(motion.hipRoll,-support*(.106-run*.034)+shift*.037,filter);
    motion.roll=LERP(motion.roll,clamp(-yawRate*(.017+speed*.0028),-.25,.25)*pace+motion.sway*.72,filter);
    motion.pitch=LERP(motion.pitch,.06*run+.16*sprint+.27*motion.crouch+clamp(forwardAccel*.007,-.12,.13)+breathing*.011,filter);
    const strideSplit=(right.x-left.x)*sn+(right.z-left.z)*cs;
    const armDrive=clamp(-strideSplit/(.57+run*.38+sprint*.27),-1,1);
    // In the air the arms keep opposing the legs: a leap's lead leg carries the other arm forward.
    motion.swing=LERP(motion.swing,(airborne?(this.airLead<0?.18:armDrive*(.34+.3*run)):armDrive*(.27+.29*run+.19*sprint))*pace,filter);
    motion.elbow=LERP(motion.elbow,.27+.60*run+.22*sprint,filter);
    motion.leap=LERP(motion.leap,airborne&&this.airLead>=0?pace:0,1-Math.exp(-dt*(airborne?12:9)));
    motion.counterYaw=LERP(motion.counterYaw,motion.swing*(.42-.095*sprint),filter);
    motion.gaze=LERP(motion.gaze,clamp(yawRate*.036,-.26,.26)+shift*.041,filter);

    if(!airborne)this.launchAge=Infinity;
    motion.launch=this.launchDip();
    // A short hop that lands mid-swing lets the arms settle instead of snapping back.
    motion.arms=airborne?launchArms(this.launchAge)*this.launchPeak/LAUNCH_DIP:LERP(motion.arms,0,filter);
    const pelvis=.928-motion.crouch*.217-run*.029-sprint*.048+bob-this.landing+breathing*.003;
    let reachLimit=Infinity;
    const width=.109,walk=walking(speed,motion.crouch);
    for(let i=0;i<2;i++){
      const f=this.feet[i],side=i*2-1,dx=f.x-root.x,dz=f.z-root.z;
      const lateral=dx*cs-dz*sn-side*width-motion.sway;
      const pivot=f.pitch>=0?.195:-.081;
      const planted=1-blend(0,.043,f.y);
      // The ankle rolls forward with the heel as it peels up (as drawn), shortening the reach back.
      const forward=dx*sn+dz*cs+side*Math.sin(motion.counterYaw)*width
        +(pivot*(1-Math.cos(f.pitch))+ANKLE*Math.sin(f.pitch))*planted;
      const ankle=ANKLE+f.y+f.ground-floor
        +(ANKLE*(Math.cos(f.pitch)-1)+pivot*Math.sin(f.pitch))*planted;
      const reach=(THIGH+SHIN-.008)**2-lateral*lateral-forward*forward;
      const limit=ankle+Math.sqrt(Math.max(.32,reach))-side*Math.sin(motion.hipRoll)*width-socket(speed)+motion.launch;
      // A walking foot that has just lifted off behind the body folds up at the knee (below) rather
      // than holding the pelvis down on the stance leg's bent knee.
      const folding=!airborne&&f.stepping&&f.catchUp===0&&forward<0?walk:0;
      this.fold[i]=folding>0?limit:Infinity;
      reachLimit=Math.min(reachLimit,limit+folding*WALK_FOLD);
    }
    const height=Math.min(pelvis,reachLimit);
    const verticalResponse=height<motion.hips?18:12+WALK_RISE*walk;
    motion.hips=Math.min(reachLimit+.042,LERP(motion.hips,height,-Math.expm1(-dt*verticalResponse)));
    if(walk>0)for(let i=0;i<2;i++){
      const f=this.feet[i],short=motion.hips-this.fold[i];
      if(short>0)f.y+=Math.min(short,WALK_FOLD*walk);
    }
  }

  /**
   * The push-off's pelvis dip (m): deepest on the takeoff frame, gone by LAUNCH_TIME. It eases out
   * (held low over the first frames, then springing up) rather than falling away at once, so the
   * crouch shows for a few frames even though the body is already rising.
   */
  private launchDip(){
    if(!(this.launchAge<LAUNCH_TIME))return 0;
    return this.launchPeak*(1-smooth(this.launchAge/LAUNCH_TIME));
  }

  /**
   * A pushing foot stays where it stood (on its ball) until the leg, hung from the dipped pelvis,
   * is straight; then it rides up with the body. hips is the drawn hip height above the root.
   */
  private pushOff(f:Foot,root:Root,cs:number,sn:number,hips:number,speed:number) {
    const toes=.62*blend(0,this.pushTime,this.launchAge+.03);
    f.pitch=Math.max(f.pitch,toes);
    // The foot rolls onto its ball: the ankle rises and comes forward over the toes.
    const rollUp=ANKLE*(Math.cos(f.pitch)-1)+.195*Math.sin(f.pitch);
    const floor=-root.y;
    const straight=hips+socket(speed)-ANKLE-LEG_REACH-rollUp;
    f.y=Math.min(f.y,Math.max(floor,straight));
    if(f.y<=floor+1e-4){
      // Still on the ground: it keeps its place on the pavement while the body moves on.
      f.x=f.lastX;f.z=f.lastZ;
    }
    const dx=f.x-root.x,dz=f.z-root.z;
    f.airF=dx*sn+dz*cs;f.airS=dx*cs-dz*sn;
  }

  private targetFoot(f:Foot,root:Root,dt:number,vx:number,vz:number,stanceOffset:number,remaining:number,
    lead:number,toeOut:number,yawRate:number,progress:number) {
    // Predict the body at touchdown. Bound the reach from that future point, so
    // a constant-speed stride has a stationary world target throughout swing.
    const speed=Math.max(.01,Math.hypot(vx,vz));
    const yaw=root.yaw+clamp(yawRate*remaining*.26,-.23,.23);
    const ahead=remaining+lead/speed;
    const x=root.x+vx*ahead+Math.cos(yaw)*stanceOffset;
    const z=root.z+vz*ahead-Math.sin(yaw)*stanceOffset;
    const targetYaw=yaw+Math.sign(stanceOffset)*toeOut;
    const response=-Math.expm1(-dt*(14+27*progress));
    const distance=Math.hypot(x-f.toX,z-f.toZ);
    const positionWeight=f.targetReady?Math.min(response,dt*(3.3+speed*1.4)/Math.max(.001,distance)):1;
    f.toX=LERP(f.toX,x,positionWeight);f.toZ=LERP(f.toZ,z,positionWeight);
    f.toYaw+=angleDelta(f.toYaw,targetYaw)*(f.targetReady?response:1);
    f.toGround=this.soleGround(f.toX,f.toZ,f.toYaw);
    f.targetReady=true;
  }

  private soleGround(x:number,z:number,yaw:number) {
    const sin=Math.sin(yaw),cos=Math.cos(yaw),sideX=cos*.087,sideZ=-sin*.087;
    const heelX=x-sin*.087,heelZ=z-cos*.087,toeX=x+sin*.203,toeZ=z+cos*.203;
    return Math.max(this.ground(x,z),
      this.ground(heelX-sideX,heelZ-sideZ),this.ground(heelX+sideX,heelZ+sideZ),
      this.ground(toeX-sideX,toeZ-sideZ),this.ground(toeX+sideX,toeZ+sideZ));
  }

  private clearSole(f:Foot) {
    // The foot center can be off a curb before the trailing heel reaches its edge.
    f.y=Math.max(f.y,this.soleGround(f.x,f.z,f.yaw)-f.ground);
  }

  private replantSupport(root:Root,cs:number,sn:number,width:number,envelope:number,yawRate:number) {
    const turning=Math.abs(yawRate)>2.4;
    if(this.replantDelay>0||(!turning&&this.reverseStep<=0))return -1;
    let selected=-1,best=0;
    for(let i=0;i<2;i++){
      const f=this.feet[i],support=this.feet[1-i],side=i*2-1;
      if(f.stepping||support.stepping&&support.swingProgress<.89)continue;
      const dx=f.x-root.x,dz=f.z-root.z;
      const lateral=dx*cs-dz*sn,forward=dx*sn+dz*cs;
      const reach=Math.hypot(lateral-side*width,forward);
      const crossed=turning?Math.max(0,-side*lateral-.045):0;
      const trailing=this.reverseStep>0?Math.max(0,-dx*this.headingX-dz*this.headingZ):0;
      const score=reach-envelope+crossed*1.6+trailing*2.3;
      if(score>best){selected=i;best=score}
    }
    // Replant only the extended foot. The shared cadence and upper body keep
    // their phase, even when a reversal needs a corrective step.
    if(selected>=0){this.replantDelay=.19;this.reverseStep=0}
    return selected;
  }

  pose(alpha:number,out:{crouch:number;headBob:number}) {
    out.crouch=LERP(this.previous.crouch,this.current.crouch,alpha);
    out.headBob=LERP(this.previous.headBob,this.current.headBob,alpha);
  }

  /**
   * The gait for one rendered frame, for a skinned body (read-only; the same
   * object every call). Feet are listed [left, right]: the gait's second foot
   * walks on the body's left (+x in the body frame).
   */
  rig(root:Root&{ground:number},alpha:number,appearance:LeadAppearance):PlayerRig {
    const a=this.previous,b=this.current,r=this.rigState;
    r.x=root.x;r.y=root.y;r.z=root.z;r.yaw=root.yaw;r.ground=root.ground;
    r.launch=LERP(a.launch,b.launch,alpha);
    r.hip=LERP(a.hips,b.hips,alpha)-r.launch;
    r.crouch=LERP(a.crouch,b.crouch,alpha);
    r.sway=LERP(a.sway,b.sway,alpha);
    r.roll=LERP(a.roll,b.roll,alpha);
    r.hipRoll=LERP(a.hipRoll,b.hipRoll,alpha);
    r.gaze=LERP(a.gaze,b.gaze,alpha);
    r.headBob=LERP(a.headBob,b.headBob,alpha);
    r.swing=LERP(a.swing,b.swing,alpha);
    r.elbow=LERP(a.elbow,b.elbow,alpha);
    const street=this.street,gesture=street&&streetGestures[street.kind];
    const progress=street&&gesture?LERP(street.previousAge,street.age,alpha)/gesture.duration:0;
    const gestureAmount=gesture?blend(0,.31,progress)*(1-blend(.49,1,progress)):0;
    r.pitch=LERP(a.pitch,b.pitch,alpha)+LAUNCH_LEAN*LERP(a.launch,b.launch,alpha)+(gesture?.lean??0)*gestureAmount;
    r.counterYaw=LERP(a.counterYaw,b.counterYaw,alpha)+(gesture?.twist??0)*gestureAmount;
    r.airborne=root.y-root.ground>.012;
    r.landing=clamp(this.landing/.063,0,2.4);
    r.leap=this.airLead<0?0:LERP(this.previous.leap,this.current.leap,alpha);
    let step=this.shown-this.previousShown;
    step-=Math.round(step);
    const phase=this.previousShown+step*alpha+.5;
    r.phase=phase-Math.floor(phase);
    r.speed=LERP(this.previousSpeed,this.speed,alpha);
    for(let i=0;i<2;i++){
      const f=this.feet[i],out=r.feet[1-i];
      const lift=LERP(f.lastY,f.y,alpha);
      out.x=LERP(f.lastX,f.x,alpha);out.z=LERP(f.lastZ,f.z,alpha);
      // The gait keeps airborne feet relative to the body; lift them with it (0 on the ground).
      out.y=LERP(f.lastGround,f.ground,alpha)+lift+root.y-root.ground;
      out.yaw=f.lastYaw+angleDelta(f.lastYaw,f.yaw)*alpha;
      out.pitch=LERP(f.lastPitch,f.pitch,alpha);
      out.planted=!r.airborne&&lift<.004&&!f.stepping&&f.settle===0&&f.catchUp===0&&
        Math.abs(f.x-f.lastX)+Math.abs(f.z-f.lastZ)<.002;
    }
    r.gesture=street?.kind??null;
    r.gestureAmount=gestureAmount;
    r.appearance=appearance;
    if(gesture&&gestureAmount>0){
      // Hand targets from the same arm the primitive body draws, in world space.
      const height=appearance.height??1,width=appearance.bodyWidth??1;
      const lean=r.pitch,twist=r.counterYaw,roll=r.roll,sway=r.sway,swing=r.swing,crouch=r.crouch;
      const chestX=sway-Math.sin(roll)*.193,chestY=r.hip+.34,chestZ=.017+Math.sin(lean)*.23;
      const cs=Math.cos(root.yaw),sn=Math.sin(root.yaw);
      for(let i=0;i<2;i++){
        const side=i*2-1;
        const shoulderX=chestX+side*.234,shoulderY=chestY+.135+side*roll*.13,shoulderZ=chestZ+side*twist*.23;
        const naturalArm=-side*swing-crouch*.23-lean*.20;
        const arm=LERP(naturalArm,i===0?gesture.left:gesture.right,gestureAmount);
        const normalBend=r.elbow+Math.abs(swing)*.21+crouch*.17;
        const bend=arm-LERP(normalBend,gesture.elbow,gestureAmount);
        const elbowX=shoulderX+side*.036,elbowY=shoulderY-.263*Math.cos(arm),elbowZ=shoulderZ-.263*Math.sin(arm);
        const x=(elbowX-side*.014)*width,y=(elbowY-.247*Math.cos(bend))*height,z=(elbowZ-.247*Math.sin(bend))*width;
        const h=this.hand[i];
        h.x=root.x+x*cs+z*sn;h.y=root.y+y;h.z=root.z-x*sn+z*cs;
      }
      r.hands.left=this.hand[1];r.hands.right=this.hand[0];
    }else r.hands.left=r.hands.right=null;
    return r;
  }

  draw(m:Models,root:Root&{ground:number},alpha:number,appearance:LeadAppearance,player?:Player) {
    if(player&&m.skinned?.drawPlayer(player,this.rig(root,alpha,appearance))){
      this.drawSkinnedProps(m,player);
      return;
    }
    const a=this.previous,b=this.current;
    const crouch=LERP(a.crouch,b.crouch,alpha);
    const hipRoll=LERP(a.hipRoll,b.hipRoll,alpha);
    const gaze=LERP(a.gaze,b.gaze,alpha);
    const bob=LERP(a.headBob,b.headBob,alpha);
    const sway=LERP(a.sway,b.sway,alpha);
    const roll=LERP(a.roll,b.roll,alpha);
    const street=this.street,gesture=street&&streetGestures[street.kind];
    const progress=street&&gesture?LERP(street.previousAge,street.age,alpha)/gesture.duration:0;
    const gestureAmount=gesture?blend(0,.31,progress)*(1-blend(.49,1,progress)):0;
    // A walker carries the chest and head slightly ahead of the hips (the skinned clips have their own).
    const pace=LERP(this.previousSpeed,this.speed,alpha),carriage=WALK_CARRIAGE*blend(.15,1.1,pace)*(1-crouch);
    const lean=LERP(a.pitch,b.pitch,alpha)+carriage+LAUNCH_LEAN*LERP(a.launch,b.launch,alpha)+(gesture?.lean??0)*gestureAmount;
    const swing=LERP(a.swing,b.swing,alpha);
    const twist=LERP(a.counterYaw,b.counterYaw,alpha)+(gesture?.twist??0)*gestureAmount;
    const elbowFlex=LERP(a.elbow,b.elbow,alpha);
    const launchSwing=LERP(a.arms,b.arms,alpha);
    const cs=Math.cos(root.yaw),sn=Math.sin(root.yaw);
    const {trousers:pants,jacket:shirt,pack:bag,cap,trim:jacketShade}=appearance;
    const skin=appearance.skin??skins[appearance.variant%skins.length],lining=0xdeb88c,shoe=0x393b37;
    const height=appearance.height??1,width=appearance.bodyWidth??1,sleeves=appearance.sleeves??shirt;
    const faceWidth=appearance.faceWidth??1,faceLength=appearance.faceLength??1;
    const wearingCap=appearance.hairStyle===undefined||appearance.hairStyle==='cap';
    const headHeight=root.y+1.67*height;
    const refined=m.refinedActors&&m.hasActorDetail(root.x,headHeight,root.z,24)&&
      m.remaining('pedTorso')>0&&m.remaining('pedHead')>0&&m.remaining('sleeve')>=8&&m.remaining('round')>=32;
    const detail=!refined&&m.claimFaceDetail?.(root.x,headHeight,root.z,true);

    const hip=LERP(a.hips,b.hips,alpha)-LERP(a.launch,b.launch,alpha);

    m.at(root.x,root.y,root.z,root.yaw,0,0,height,width);
    m.part('cloth',sway,hip+.055,-.01,.348,.217,.254,pants,lean*.36,twist,hipRoll);
    const chestX=sway-Math.sin(roll)*.193,chestY=hip+.34,chestZ=.017+Math.sin(lean)*.23;
    if(refined){
      m.part('pedTorso',chestX,chestY-.006,chestZ,.457,.456,.292,shirt,lean,-twist,roll);
      m.part('round',sway,hip+.139,.015,.181,.032,.126,jacketShade,lean,-twist*.6,roll*.5);
      m.part('box',chestX,chestY+.015,chestZ+.134,.013,.247,.014,lining,lean,-twist,roll);
      m.part('round',chestX,chestY+.206,chestZ+.025,.077,.027,.073,jacketShade,lean,-twist,roll);
    }else{
      m.part('cloth',chestX,chestY+.033,chestZ,.442,.383,.286,shirt,lean,-twist,roll);
      m.part('cloth',sway,hip+.174,.015,.372,.142,.264,jacketShade,lean,-twist*.6,roll*.5);
      m.part('box',chestX,chestY+.007,chestZ+.143,.017,.358,.013,lining,lean,-twist,roll);
      m.part('cloth',chestX,chestY+.223,chestZ+.028,.171,.055,.160,jacketShade,lean,-twist,roll);
    }
    if(refined&&m.remaining('round')>=44){
      // Hood roll behind the neck and a jacket yoke give the shoulders a tapered, layered line.
      m.part('round',chestX,chestY+.19,chestZ-.055,.2,.075,.13,jacketShade,lean,-twist,roll);
      m.part('round',chestX,chestY+.157,chestZ-.01,.4,.05,.2,sleeves,lean,-twist,roll);
    }
    if(appearance.backpack!==false){
      m.part('cloth',chestX,chestY+.04,chestZ-.163,.326,.34,.138,bag,lean,-twist,roll);
      m.part('cloth',chestX,chestY+.004,chestZ-.247,.254,.146,.062,0x3c5a59,lean,-twist,roll);
      m.part('box',chestX,chestY+.089,chestZ-.234,.126,.036,.012,0xe6bd76,lean,-twist,roll);
    }
    const headX=chestX*.86-Math.sin(roll)*.05,headY=hip+.728-bob*.26,headZ=chestZ+Math.sin(lean)*.115;
    const headSin=Math.sin(gaze),headCos=Math.cos(gaze),headRoll=roll*.24,open=blink(this.idleTime,0);
    if(refined)m.part('round',headX,headY-.155,headZ,.058,.073,.063,skin,.07,gaze,headRoll);
    else m.part('box',headX,headY-.156,headZ,.132,.123,.139,skin,.07,gaze,headRoll);
    if(wearingCap){
      // Seat the same hair shell behind the more rounded close-up skull so the nape stays covered.
      const detailedScalp=refined||detail;
      const setback=detailedScalp ? .052 : .019;
      m.part('round',headX-headSin*setback,headY+(detailedScalp ? .006 : .017),headZ-headCos*setback,
        .153,.167,.121,appearance.hair??0x493529,.07,gaze,headRoll);
    }
    else drawLeadHair(m,appearance,headX,headY,headZ,gaze,headRoll,swing*.21+sway*.8);
    if(refined)drawRefinedLeadFace(m,{x:headX,y:headY,z:headZ,yaw:gaze,roll:headRoll,width:faceWidth,length:faceLength,
      skin,hair:wearingCap?undefined:appearance.hair,seed:appearance.variant,time:this.idleTime,pace:Math.min(1,Math.abs(swing)*2)});
    else if(detail)drawDetailedFace(m,{x:headX,y:headY,z:headZ,yaw:gaze,roll:headRoll,width:faceWidth,length:faceLength,
      skin,hair:wearingCap?undefined:appearance.hair,seed:appearance.variant,time:this.idleTime,pace:Math.min(1,Math.abs(swing)*2)});
    else{
      m.part('round',headX+headSin*.034,headY-.012,headZ+headCos*.034,.139*faceWidth,.151*faceLength,.123,skin,.07,gaze,headRoll);
      m.part('round',headX+headSin*.153,headY-.036,headZ+headCos*.153,.033,.046,.044,skin,.11,gaze);
    }
    if(wearingCap){
      m.part('cloth',headX-headSin*.007,headY+.133,headZ-headCos*.007,.278,.125,.242,cap,.07,gaze,headRoll);
      m.part('cloth',headX+headSin*.116,headY+.102,headZ+headCos*.116,.254,.028,.151,cap,.09,gaze,headRoll);
      m.part('box',headX+headSin*.111,headY+.142,headZ+headCos*.111,.079,.029,.014,0xe2ba76,.07,gaze,headRoll);
    }

    for(let i=0;i<2;i++){
      const f=this.feet[i],side=i*2-1;
      const dx=LERP(f.lastX,f.x,alpha)-root.x,dz=LERP(f.lastZ,f.z,alpha)-root.z;
      const x=(dx*cs-dz*sn)/width,z=(dx*sn+dz*cs)/width;
      const lift=LERP(f.lastY,f.y,alpha);
      const ground=LERP(f.lastGround,f.ground,alpha);
      const y=height===1?ANKLE+lift+ground-root.ground:ANKLE+lift+(ground-root.ground)/height;
      const legX=sway+side*.109*Math.cos(twist);
      const legY=hip+socket(pace)+side*.109*Math.sin(hipRoll);
      const legZ=-side*.109*Math.sin(twist);
      const footYaw=angleDelta(root.yaw,f.lastYaw+angleDelta(f.lastYaw,f.yaw)*alpha);
      const pitch=LERP(f.lastPitch,f.pitch,alpha);
      const footSin=Math.sin(footYaw),footCos=Math.cos(footYaw);
      const pitchSin=Math.sin(pitch),pitchCos=Math.cos(pitch);
      // Rotate around the contact edge while rolling through the sole. Blend
      // the pivot out when the shoe is clear of the ground.
      const pivot=pitch>=0?.195:-.081, weight=1-blend(0,.043,lift);
      const ankleLift=(ANKLE*(pitchCos-1)+pivot*pitchSin)*weight;
      const ankleAdvance=(pivot*(1-pitchCos)+ANKLE*pitchSin)*weight;
      const footX=x+footSin*ankleAdvance,footY=y+ankleLift,footZ=z+footCos*ankleAdvance;
      this.drawLeg(m,legX,legY,legZ,footX,footY,footZ,pants,refined);
      // Trouser cuff breaking over the shoe, slightly darker than the leg.
      if(refined&&m.remaining('round')>=36)m.part('round',footX+footSin*.03,footY+.062,footZ+footCos*.03,.13,.07,.13,((pants>>1)&0x7f7f7f)+((pants>>2)&0x3f3f3f),pitch*.5,footYaw);
      const body=.057*pitchCos+.044*pitchSin,sole=.057*pitchCos+.091*pitchSin;
      const lace=.073*pitchCos-.008*pitchSin;
      const shoeX=footX+footSin*body,shoeY=footY-.044*pitchCos-.057*pitchSin,shoeZ=footZ+footCos*body;
      if(refined)m.part('round',shoeX,shoeY,shoeZ,.082,.0595,.136,shoe,pitch,footYaw);
      else m.part('cloth',shoeX,shoeY,shoeZ,.164,.119,.272,shoe,pitch,footYaw);
      m.part('cloth',footX+footSin*sole,footY-.091*pitchCos-.057*pitchSin,footZ+footCos*sole,.166,.028,.276,0x695f50,pitch,footYaw);
      m.part('box',footX+footSin*lace,footY+.008*pitchCos-.073*pitchSin,footZ+footCos*lace,.075,.010,.049,0xbdb4a4,pitch,footYaw);

      if(!refined&&!detail){
        m.part('round',headX+side*.138*faceWidth*headCos+headSin*.015,headY-.034,headZ-side*.138*faceWidth*headSin+headCos*.015,.033,.048,.022,skin,.07,gaze);
        m.part('box',headX+side*.052*faceWidth*headCos+headSin*.148,headY+.011,headZ-side*.052*faceWidth*headSin+headCos*.148,.036,.022*open,.013,EYE,.07,gaze+side*.18);
        m.part('box',headX+side*.054*faceWidth*headCos+headSin*.147,headY+.049*faceLength,headZ-side*.054*faceWidth*headSin+headCos*.147,.046,.010,.012,BROW,.07,gaze+side*.18,-side*.12);
        m.part('box',headX+side*.019*headCos+headSin*.141,headY-.068*faceLength,headZ-side*.019*headSin+headCos*.141,.026,.010,.012,MOUTH,.07,gaze,side*.32);
      }
      if(appearance.backpack!==false)m.part('cloth',chestX+side*.135,chestY+.041,chestZ+.145,.04,.298,.017,bag,lean,-twist,roll);
      const shoulderX=chestX+side*.234,shoulderY=chestY+.135+side*roll*.13;
      const shoulderZ=chestZ+side*twist*.23;
      const naturalArm=-side*swing-crouch*.23-lean*.20+launchSwing;
      const arm=gesture?LERP(naturalArm,i===0?gesture.left:gesture.right,gestureAmount):naturalArm;
      const normalBend=elbowFlex+Math.abs(swing)*.21+crouch*.17;
      const bend=arm-(gesture?LERP(normalBend,gesture.elbow,gestureAmount):normalBend);
      const elbowX=shoulderX+side*.036,elbowY=shoulderY-.263*Math.cos(arm),elbowZ=shoulderZ-.263*Math.sin(arm);
      const handX=elbowX-side*.014,handY=elbowY-.247*Math.cos(bend),handZ=elbowZ-.247*Math.sin(bend);
      const limb=refined?'sleeve':'cloth';
      if(refined&&m.remaining('round')>=40)m.part('round',shoulderX-side*.012,shoulderY+.005,shoulderZ,.15,.125,.15,sleeves,arm);
      m.segment(limb,shoulderX,shoulderY,shoulderZ,elbowX,elbowY,elbowZ,.151,.154,sleeves);
      m.part('round',elbowX,elbowY,elbowZ,.066,.072,.070,sleeves);
      m.segment(limb,elbowX,elbowY,elbowZ,handX,handY,handZ,.120,.125,sleeves);
      if(refined)m.part('round',handX,handY+.033,handZ-.011,.063,.0305,.0645,appearance.sleeves??jacketShade,bend);
      else m.part('cloth',handX,handY+.033,handZ-.011,.126,.061,.129,appearance.sleeves??jacketShade,bend);
      m.part('round',handX,handY-.019,handZ,.063,.084,.057,skin,bend);
      if(i===1&&street?.kind==='pulse'&&gestureAmount>.35){
        m.part('round',handX,handY+.024,handZ+.075,.106,.090,.14,0x41c0bc,0,0,.08);
        m.part('lamp',handX,handY+.025,handZ+.147,.075,.075,.027,0xfbd275);
      }
    }
  }

  /** The gesture prop the primitive body holds, at the skinned hand. */
  private drawSkinnedProps(m:Models,player:Player) {
    if(this.street?.kind!=='pulse'||this.rigState.gestureAmount<=.35||!m.skinned?.anchor(player,'hand_r',propAnchor))return;
    const p=propAnchor;
    m.at(p.x,p.y,p.z,p.yaw,p.roll,p.pitch);
    m.part('round',0,-.02,.07,.106,.090,.14,0x41c0bc,0,0,.08);
    m.part('lamp',0,-.019,.142,.075,.075,.027,0xfbd275);
  }

  private drawLeg(m:Models,hx:number,hy:number,hz:number,ax:number,ay:number,az:number,pants:number,refined:boolean) {
    const dx=ax-hx,dy=ay-hy,dz=az-hz;
    const target=Math.max(.001,Math.hypot(dx,dy,dz));
    const length=clamp(target,.025,THIGH+SHIN-.002);
    const ux=dx/target,uy=dy/target,uz=dz/target;
    const projection=(THIGH*THIGH-SHIN*SHIN+length*length)/(2*length);
    const bend=Math.sqrt(Math.max(.0001,THIGH*THIGH-projection*projection));
    // Bend forward in the sagittal plane, projected perpendicular to the leg axis.
    const forward=Math.sqrt(Math.max(.01,1-uz*uz)),offset=bend/forward;
    const kx=hx+ux*(projection-uz*offset),ky=hy+uy*(projection-uz*offset),kz=hz+uz*projection+forward*bend;
    const limb=refined?'sleeve':'cloth';
    m.segment(limb,hx,hy,hz,kx,ky,kz,.178,.190,pants);
    m.part('round',kx,ky,kz,.075,.086,.083,pants);
    m.segment(limb,kx,ky,kz,ax,ay,az,.144,.155,pants);
  }
}
