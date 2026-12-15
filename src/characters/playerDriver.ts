// Package G: poses the player's skinned rig from the walking gait.
//
// The gait (src/entities/playerGait.ts) stays the authority on where the feet
// are: it plans every footfall and keeps a planted foot still in the world.
// This driver dresses that plan in the baked body:
//  - idle / walk / run clips sampled at the gait's own cycle phase, weighted
//    by its speed (walk -> run -> sprint share one phase, so the arms swing in
//    time with the feet);
//  - both legs solved by two-bone IK onto the gait's foot plants, with the
//    pelvis lowered only as far as the longer leg needs (steps, kerbs, slopes,
//    crouching); each foot rolls about its heel or the ball of the foot, and
//    the toes stay flat while the heel lifts;
//  - jump / fall / land clips while airborne, IK faded out in the air and back
//    in at touchdown;
//  - crouch lowers the pelvis and leans the spine; turns lean the body and
//    turn the head; street gestures reach the hands with arm IK.
// Riders and swimmers never reach here (the runtime keeps them primitive).
import * as T from 'three';
import type {FootPlant,PlayerRig} from '../core/realismHooks';
import type {LeadAppearance} from '../entities/leadAppearance';
import type {Player} from '../entities/player';
import {appearanceFor,seedFor,type VariantInfo} from './appearance';
import {solveTwoBone} from './ik';
import {bendBody,runArms} from './pose';
import type {Rig} from './pool';
import type {PlayerDriver} from './types';

/** Foot geometry of the lead body at scale 1 (metres), from the baked rest pose. */
export const leadFoot={
  /** Hip height the numbers below belong to. */
  hip:.9881,
  /** Ankle joint above the sole. */
  ankle:.0827,
  /** Ball of the foot ahead of the ankle, and its contact point's height. */
  ball:.131,ballHeight:.0174,
  /** Heel contact behind the ankle. */
  heel:.058,
} as const;

/** Gait speeds (m/s) where the clips hand over, matching PlayerGait's blends. */
export const gaitBlend={idle:[.08,.75],run:[2.15,4.15]} as const;
/** Gait speeds (m/s) over which jogging and running arms (bent elbows, curled hands) fade in. */
export const runArmsBlend=[1.9,3.1] as const;
/** Seconds of the jump clip mapped onto the game's jump, from its events. */
export const jumpClip={takeoff:.799,apex:1.0202,touchdown:1.2563} as const;
export const landClip={touchdown:.2368,settled:.9464} as const;
/** Rise time of the game's jump (vy 3.96 m/s at 9.81 m/s^2). */
export const jumpRise=3.96/9.81;
const idleCycle=['idle','idle_look','idle_fidget'] as const;
const locomotion=['walk','run','walk_back','jump','fall','land'] as const;

const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const approach=(value:number,target:number,rate:number,dt:number)=>value+(target-value)*(1-Math.exp(-rate*dt));

/** Clip weights for one frame (pure; unit tested). They sum to 1. */
export type DriverWeights={idle:number;walk:number;run:number;air:number;land:number};
/** Share of a running leap's air time posed from the stride clips (the rest is the jump clip). */
export const leapStride=.85;
/**
 * leap (0..1): a running jump keeps the stride clips in the air, frozen by the gait at the lead
 * foot's reach, so it reads as a leap rather than a standing jump's tuck. A landing on the move
 * plays only a trace of the stand-still landing clip: it rolls on into the stride.
 */
export function locomotionWeights(speed:number,air:number,land:number,out:DriverWeights,leap=0){
  const moving=smooth(gaitBlend.idle[0],gaitBlend.idle[1],speed);
  const run=smooth(gaitBlend.run[0],gaitBlend.run[1],speed);
  const grounded=1-air,stride=air*leapStride*Math.max(0,Math.min(1,leap));
  const landing=Math.min(1,land)*(1-.9*moving)*grounded;
  const rest=grounded-landing+stride;
  out.air=air-stride;out.land=landing;
  out.idle=rest*(1-moving);out.walk=rest*moving*(1-run);out.run=rest*moving*run;
  return out;
}

/** Jump clip time for seconds since takeoff (pure; unit tested). */
export function jumpTime(airTime:number){
  if(airTime<jumpRise)return jumpClip.takeoff+(jumpClip.apex-jumpClip.takeoff)*airTime/jumpRise;
  const t=jumpClip.apex+(jumpClip.touchdown-.04-jumpClip.apex)*(airTime-jumpRise)/jumpRise;
  return Math.min(jumpClip.touchdown-.04,t);
}

/**
 * The standing-jump clip throws its arms forward from its takeoff frame on, which read as the arms
 * leading the body off the ground. Its arm channels run this long (s) behind the rest of the clip,
 * so at takeoff they still show the clip's wind-up (arms back) and swing up through the rise.
 */
export const jumpArmDelay=.08;
/**
 * Jump clip time for the arm channels (pure; unit tested). In the first jumpArmDelay seconds they
 * play the end of the clip's wind-up at its own speed (arms swinging forward from behind the hips).
 */
export function jumpArmTime(airTime:number){
  const t=airTime-jumpArmDelay;
  return t>=0?jumpTime(t):Math.max(0,jumpClip.takeoff+t);
}
/** Bones whose jump clip channels are delayed. */
export const jumpArmBones=['clavicle_l','upperarm_l','lowerarm_l','hand_l','clavicle_r','upperarm_r','lowerarm_r','hand_r'] as const;

/**
 * Where the ankle joint goes for a foot plant (world), rolling the foot about
 * the ball (heel up, pitch > 0) or the heel (toe up, pitch < 0) while it is on
 * the ground, and about the ankle in the air. k scales the lead foot to the body.
 */
export function ankleTarget(foot:FootPlant,lift:number,k:number,out:T.Vector3){
  const pitch=foot.pitch;
  // Same blend as the primitive body: the pivot fades out as the sole clears 4.3 cm.
  const weight=1-smooth(0,.043,lift);
  const ankle=leadFoot.ankle*k;
  // Pivot (forward, up) from the ankle's ground point, and the ankle relative to it.
  const pz=pitch>=0?leadFoot.ball*k:-leadFoot.heel*k;
  const vy=ankle,vz=-pz;
  const c=Math.cos(pitch),s=Math.sin(pitch);
  const ry=vy*c-vz*s,rz=vy*s+vz*c;
  const up=ankle+(pz===0?0:(ry-ankle))*weight;
  const ahead=(pz+rz)*weight;
  out.set(foot.x+Math.sin(foot.yaw)*ahead,foot.y+up,foot.z+Math.cos(foot.yaw)*ahead);
  return out;
}

type Side={thigh:T.Bone;calf:T.Bone;foot:T.Bone;ball:T.Bone;restFoot:T.Quaternion;restBall:T.Quaternion;
  /** Sole height where the foot last stood, and a smoothed planted weight. */
  sole:number;planted:number;lastY:number};

const v1=new T.Vector3(),v2=new T.Vector3(),v3=new T.Vector3(),target=new T.Vector3(),pole=new T.Vector3();
const hipPoint=new T.Vector3();
const q1=new T.Quaternion(),q2=new T.Quaternion(),q3=new T.Quaternion();
const euler=new T.Euler(0,0,0,'YXZ');
const anchorOut={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};

/** Rest-pose world rotation of a bone (character at the origin, facing +Z), read back through Rig.anchor. */
function restWorld(rig:Rig,name:'foot_l'|'foot_r'|'ball_l'|'ball_r',out:T.Quaternion){
  rig.group.updateMatrixWorld(true);
  rig.anchor(name,anchorOut);
  q1.setFromEuler(euler.set(anchorOut.pitch,anchorOut.yaw,anchorOut.roll,'YXZ'));
  rig.byName[name].getWorldQuaternion(out);
  return out.premultiply(q1.invert());
}

/** Sets a bone's world rotation, keeping its parent. */
function setWorldRotation(bone:T.Bone,world:T.Quaternion,weight=1){
  bone.parent!.getWorldQuaternion(q3).invert().multiply(world);
  if(weight>=1)bone.quaternion.copy(q3);else bone.quaternion.slerp(q3,weight);
  bone.updateMatrixWorld(true);
}


export class SkinnedPlayerDriver implements PlayerDriver {
  private rig?:Rig;
  private sides?:[Side,Side];
  private signature='';
  private air=0;
  private airTime=0;
  private airborne=false;
  private rising=false;
  private lastY=0;
  private landTime=Infinity;
  private ik=1;
  private still=0;
  private idleIndex=0;
  private idleStart=0;
  private idleFade=1;
  private previousIdle=-1;
  private drop=0;
  private readonly weights:DriverWeights={idle:1,walk:0,run:0,air:0,land:0};
  private readonly rootTracks=new Map<T.AnimationClip,T.Interpolant|null>();
  private readonly armTracks=new Map<T.AnimationClip,(T.Interpolant|null)[]>();
  /** Per-frame debug read-out for tests and the verify harness. */
  readonly debug={drop:0,ikError:0,runArms:0,weights:this.weights,clip:'' as string};

  constructor(private readonly variants:()=>readonly VariantInfo[]|undefined=()=>undefined){}

  private sidesOf(rig:Rig):[Side,Side]{
    const b=rig.byName;
    const make=(s:'l'|'r'):Side=>({thigh:b[`thigh_${s}`],calf:b[`calf_${s}`],foot:b[`foot_${s}`],ball:b[`ball_${s}`],
      restFoot:new T.Quaternion(),restBall:new T.Quaternion(),sole:0,planted:1,lastY:0});
    const sides:[Side,Side]=[make('l'),make('r')];
    // Rest rotations are shared by every body; read them with the group at the origin.
    const {position,quaternion,scale}=rig.group;
    const saved=[position.clone(),quaternion.clone(),scale.clone()] as const;
    position.set(0,0,0);quaternion.identity();scale.setScalar(1);
    for(const [i,s] of (['l','r'] as const).entries()){
      restWorld(rig,`foot_${s}`,sides[i].restFoot);
      restWorld(rig,`ball_${s}`,sides[i].restBall);
    }
    position.copy(saved[0]);quaternion.copy(saved[1]);scale.copy(saved[2]);
    return sides;
  }

  private rootLift(clip:T.AnimationClip,time:number){
    let entry=this.rootTracks.get(clip);
    if(entry===undefined){
      const track=clip.tracks.find(t=>t.name==='Root.position');
      entry=track?new T.LinearInterpolant(track.times,track.values,3,new Float32Array(3)):null;
      this.rootTracks.set(clip,entry);
    }
    if(!entry)return 0;
    return Math.max(0,entry.evaluate(time)[1]);
  }

  /**
   * Moves the arm bones from the jump clip at time now to the same clip at time late, by the jump
   * clip's weight (the other clips' share of each arm is kept).
   */
  private delayJumpArms(rig:Rig,clip:T.AnimationClip,now:number,late:number,weight:number){
    let tracks=this.armTracks.get(clip);
    if(!tracks){
      tracks=jumpArmBones.map(name=>{
        const track=clip.tracks.find(t=>t.name===`${name}.quaternion`);
        return track?new T.QuaternionLinearInterpolant(track.times,track.values,4,new Float32Array(4)):null;
      });
      this.armTracks.set(clip,tracks);
    }
    for(let i=0;i<jumpArmBones.length;i++){
      const track=tracks[i],bone=rig.byName[jumpArmBones[i]];
      if(!track||!bone)continue;
      q1.fromArray(track.evaluate(now)).invert();
      q2.fromArray(track.evaluate(late));
      q3.identity().slerp(q1.multiply(q2),weight);
      bone.quaternion.multiply(q3);
    }
  }

  /** Re-dresses the rig when the player's look changes (a new lead, wet clothes). */
  private dress(rig:Rig,player:Player,look:LeadAppearance){
    const signature=`${look.jacket},${look.trousers},${look.skin},${look.hair},${look.hairStyle},${look.height},${look.sleeves}`;
    if(signature===this.signature)return;
    const variants=this.variants();
    if(variants&&this.signature){
      const next=appearanceFor({seed:seedFor(player,player),lead:look},variants);
      const previous=rig.variant;
      rig.bind(next,rig.lod);
      if(next.variant!==previous)this.sides=undefined;
    }
    this.signature=signature;
  }

  private reset(rig:Rig,gait:PlayerRig){
    this.rig=rig;this.sides=this.sidesOf(rig);
    this.air=gait.airborne?1:0;this.airborne=gait.airborne;this.airTime=gait.airborne?jumpRise:0;this.rising=false;
    this.lastY=gait.y;this.landTime=Infinity;this.ik=gait.airborne?0:1;
    for(let i=0;i<2;i++){this.sides[i].sole=gait.feet[i].y;this.sides[i].planted=gait.feet[i].planted?1:0;this.sides[i].lastY=gait.feet[i].y}
    this.still=0;this.idleIndex=0;this.idleStart=0;this.idleFade=1;this.previousIdle=-1;this.drop=0;
  }

  draw(rig:Rig,player:Player,gait:PlayerRig,dt:number,time:number){
    const appearance=rig.appearance;
    if(!appearance)return false;
    if(rig!==this.rig||!this.sides)this.signature='';
    this.dress(rig,player,gait.appearance);
    if(rig!==this.rig||dt<=0||!this.sides)this.reset(rig,gait);
    const sides=this.sides!;
    const look=rig.appearance!;
    const scale=look.scale,k=rig.hip/leadFoot.hip;
    const g=rig.group;

    // Airborne bookkeeping: a rising start is a jump, anything else a fall.
    if(gait.airborne&&!this.airborne){this.airTime=0;this.rising=gait.y>this.lastY+1e-4||dt===0}
    if(gait.airborne){this.airTime+=dt}
    else if(this.airborne)this.landTime=0;
    else this.landTime+=dt;
    if(this.airborne&&gait.airborne&&this.airTime<.05&&gait.y>this.lastY)this.rising=true;
    this.airborne=gait.airborne;this.lastY=gait.y;
    this.air=gait.airborne?approach(this.air,1,30,dt||1):approach(this.air,0,40,dt||1);
    // A standing jump shows the jump clip's legs; a running leap keeps most of the leg IK on the
    // gait's air plants (lead foot reaching, trailing heel up), so the legs carry the stride through.
    // During a jump's push-off the pushing feet are still on the pavement: keep the legs on them.
    this.ik=gait.airborne?(gait.launch>0?1:approach(this.ik,.8*gait.leap,25,dt||1)):approach(this.ik,1,30,dt||1);
    const landing=this.landTime<landClip.settled-landClip.touchdown?1-smooth(.3,landClip.settled-landClip.touchdown,this.landTime):0;
    const w=locomotionWeights(gait.speed,this.air,landing,this.weights,gait.leap);

    // Idles take turns while standing, crossfading.
    if(w.idle>.5&&gait.speed<.05)this.still+=dt;else{this.still=0;this.idleIndex=0;this.idleStart=time;this.previousIdle=-1;this.idleFade=1}
    const idleName=idleCycle[this.idleIndex];
    const idleAction=rig.action(idleName);
    if(idleAction&&this.still>0&&time-this.idleStart>idleAction.getClip().duration){
      this.previousIdle=this.idleIndex;this.idleIndex=(this.idleIndex+1)%idleCycle.length;this.idleStart=time;this.idleFade=0;
    }
    this.idleFade=Math.min(1,this.idleFade+dt/.8);

    g.position.set(gait.x,gait.y,gait.z);
    g.rotation.set(0,gait.yaw,gait.roll*.8,'YXZ');
    g.scale.setScalar(scale);

    const set=(name:string,weight:number,clipTime:number)=>{
      const action=rig.action(name);
      if(!action)return;
      action.setEffectiveWeight(weight);
      if(weight>0)action.time=clipTime;
    };
    for(let i=0;i<idleCycle.length;i++){
      const current=i===this.idleIndex,previous=i===this.previousIdle&&this.idleFade<1;
      const share=current?this.idleFade:previous?1-this.idleFade:0;
      const start=current?this.idleStart:this.idleStart-(rig.action(idleCycle[i])?.getClip().duration??0);
      const d=rig.action(idleCycle[i])?.getClip().duration??1;
      const t=time-start;
      set(idleCycle[i],w.idle*share,t-Math.floor(t/d)*d);
    }
    const walk=rig.action('walk')?.getClip().duration??1,run=rig.action('run')?.getClip().duration??1;
    set('walk',w.walk,gait.phase*walk);
    set('run',w.run,gait.phase*run);
    set('walk_back',0,0);
    const longAir=this.rising?smooth(2*jumpRise,2*jumpRise+.25,this.airTime):1;
    const jumpT=jumpTime(this.airTime);
    const fallD=rig.action('fall')?.getClip().duration??1.2;
    const fallT=this.airTime-Math.floor(this.airTime/fallD)*fallD;
    set('jump',w.air*(1-longAir),jumpT);
    set('fall',w.air*longAir,fallT);
    set('land',w.land,Math.min(landClip.settled,landClip.touchdown+(Number.isFinite(this.landTime)?this.landTime:0)));
    this.debug.clip=gait.airborne&&gait.leap>.5?'leap':w.air>.5?(longAir>.5?'fall':'jump'):w.land>.3?'land':w.run>w.walk&&w.run>w.idle?'run':w.walk>w.idle?'walk':idleName;
    rig.mixer.update(0);
    const jumpWeight=w.air*(1-longAir);
    if(jumpWeight>0){
      const jump=rig.action('jump');
      if(jump)this.delayJumpArms(rig,jump.getClip(),jumpT,jumpArmTime(this.airTime),jumpWeight);
    }

    // Pelvis height: the clips' own bob, less any jump lift, crouched by the gait.
    const root=rig.byName.Root;
    if(w.air>0){
      const jump=rig.action('jump')!,fall=rig.action('fall')!;
      root.position.y-=w.air*((1-longAir)*this.rootLift(jump.getClip(),jumpT)+longAir*this.rootLift(fall.getClip(),fallT));
    }
    const hipWorld=rig.hip;
    const crouchDrop=gait.crouch*.217*hipWorld/.928*(1-w.air);
    // A landing on the move gives at the knees (the gait's give, scaled by the fall); a stand-still
    // landing gets its give from the landing clip instead.
    const onTheMove=smooth(gaitBlend.idle[0],gaitBlend.idle[1],gait.speed);
    const landingDrop=.063*gait.landing*onTheMove*hipWorld/.928*(1-w.air);
    // A jump's push-off: the pelvis springs up from a dip over the first frames of the rise.
    const launchDrop=gait.launch*hipWorld/.928;
    root.position.y-=(crouchDrop+landingDrop+launchDrop)/scale;
    g.updateMatrixWorld(true);

    // Lean: crouch, sprint and acceleration (the run clip carries its own lean).
    const lean=gait.pitch-.06*smooth(gaitBlend.run[0],gaitBlend.run[1],gait.speed);
    bendBody(g,rig.byName.spine_01,1,0,0,lean*.45);
    bendBody(g,rig.byName.spine_02,1,0,0,lean*.35);
    bendBody(g,rig.byName.neck_01,1,0,0,-lean*.35);
    bendBody(g,rig.byName.neck_01,0,1,0,gait.gaze*.4);
    bendBody(g,rig.byName.head,0,1,0,gait.gaze*.6);
    g.updateMatrixWorld(true);

    // Legs: lower the pelvis until both ankles are in reach, then solve.
    const ik=this.ik;
    let need=0;
    for(let i=0;i<2;i++){
      const side=sides[i],plant=gait.feet[i];
      if(plant.planted)side.sole=plant.y;
      side.planted=approach(side.planted,plant.planted?1:0,30,dt);
      const lift=gait.airborne?1:Math.max(0,plant.y-side.sole);
      ankleTarget(plant,lift,k,target);
      side.thigh.getWorldPosition(hipPoint);
      side.calf.getWorldPosition(v1);side.foot.getWorldPosition(v2);
      const reach=(hipPoint.distanceTo(v1)+v1.distanceTo(v2))*.995;
      const dx=target.x-hipPoint.x,dz=target.z-hipPoint.z,horizontal=dx*dx+dz*dz;
      const fit=hipPoint.y-target.y-Math.sqrt(Math.max(0,reach*reach-horizontal));
      // A foot in the swing may fall short for a moment; only a weight-bearing one pulls the pelvis down.
      // A lifting foot carries no weight; a landing one takes it over in its last 3 cm.
      const landing=plant.y<side.lastY-1e-5;
      side.lastY=plant.y;
      const bearing=plant.planted?1:landing?1-smooth(0,.03,lift):0;
      need=Math.max(need,fit*(.15+.85*bearing));
    }
    need=Math.min(need,.45*hipWorld)*ik;
    this.drop=need>this.drop?need:approach(this.drop,need,14,dt);
    this.debug.drop=this.drop;
    if(this.drop>0){root.position.y-=this.drop/scale;g.updateMatrixWorld(true)}

    let error=0;
    for(let i=0;i<2;i++){
      const side=sides[i],plant=gait.feet[i];
      if(ik>0){
        ankleTarget(plant,gait.airborne?1:Math.max(0,plant.y-side.sole),k,target);
        side.thigh.getWorldPosition(hipPoint);
        if(!plant.planted){
          // A swinging foot out of reach folds up under the body (heel toward the seat) rather than stretch.
          side.calf.getWorldPosition(v1);side.foot.getWorldPosition(v2);
          const reach=(hipPoint.distanceTo(v1)+v1.distanceTo(v2))*.995;
          const dx=target.x-hipPoint.x,dz=target.z-hipPoint.z,horizontal=dx*dx+dz*dz;
          if(horizontal<reach*reach)target.y=Math.max(target.y,hipPoint.y-Math.sqrt(reach*reach-horizontal));
        }
        // Knees bend over the toes.
        pole.copy(hipPoint).add(target).multiplyScalar(.5);
        pole.x+=Math.sin(plant.yaw)*.6;pole.z+=Math.cos(plant.yaw)*.6;
        solveTwoBone(side.thigh,side.calf,side.foot,target,pole,ik);
        side.foot.getWorldPosition(v3);
        error=Math.max(error,v3.distanceTo(target)*ik);
        // Foot flat on the plant: its yaw, rolled by the gait's heel-toe pitch.
        q1.setFromEuler(euler.set(plant.pitch,plant.yaw,0,'YXZ'));
        q2.copy(q1).multiply(side.restFoot);
        setWorldRotation(side.foot,q2,ik);
        // Toes stay on the ground while the heel lifts; in the swing they follow the foot.
        const toe=plant.pitch>0?plant.pitch*(1-side.planted):plant.pitch;
        q1.setFromEuler(euler.set(toe,plant.yaw,0,'YXZ'));
        q2.copy(q1).multiply(side.restBall);
        setWorldRotation(side.ball,q2,ik);
      }
    }
    this.debug.ikError=error;

    // Jogging and running: elbows bent, hands curled (the run clip's forward hand is open and reaching).
    const arms=smooth(runArmsBlend[0],runArmsBlend[1],gait.speed)*(1-w.air)*(1-gait.gestureAmount);
    this.debug.runArms=arms;
    if(arms>0)g.updateMatrixWorld(true);
    runArms(g,rig.byName,arms);

    // Street gestures reach for the gait's hand targets.
    if(gait.gestureAmount>0){
      const forward=v1.set(Math.sin(gait.yaw),0,Math.cos(gait.yaw));
      for(const [hand,s] of [[gait.hands.left,1],[gait.hands.right,-1]] as const){
        if(!hand)continue;
        const b=rig.byName,l=s>0?'l':'r';
        b[`upperarm_${l}`].getWorldPosition(v2);
        target.set(hand.x,hand.y,hand.z);
        // Elbow down, out and back.
        pole.copy(v2).addScaledVector(forward,-.35);
        pole.y-=.5;
        pole.x+=Math.cos(gait.yaw)*.35*s;pole.z-=Math.sin(gait.yaw)*.35*s;
        solveTwoBone(b[`upperarm_${l}`],b[`lowerarm_${l}`],b[`hand_${l}`],target,pole,gait.gestureAmount);
      }
    }
    return true;
  }
}

export function createPlayerDriver(variants?:()=>readonly VariantInfo[]|undefined):PlayerDriver{
  return new SkinnedPlayerDriver(variants);
}

export {locomotion as driverClips};
