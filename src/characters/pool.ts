// One rebindable skinned rig: a Group with the 23 bones, one SkinnedMesh and
// one AnimationMixer. A rig is handed from person to person: rebinding swaps
// the variant's geometry and inverse binds, moves the bones to that body's
// joint positions and retints the material. No allocation per frame.
import * as T from 'three';
import type {AnchorPose,CharacterBone,PedestrianPavement} from '../core/realismHooks';
import type {Appearance} from './appearance';
import type {CharacterAssets} from './assets';
import {FootLock,contactAt} from './footLock';
import {Locomotion,type GaitClips} from './locomotion';
import {createCharacterMaterial,regionRoughness,type CharacterMaterial} from './material';
import {bendBody,pedestrianCounterSwing,pedestrianLook,phoneCall,runArms,sidewalkConversation,slump,ward,type BoneMap} from './pose';
import {streetCut} from './streetTailoring';

/** What the game asks of a person this frame (all world units). */
export type RigDrive={
  x:number;y:number;z:number;yaw:number;pitch:number;roll:number;
  /** Real seconds since the last rendered frame. */
  dt:number;
  /** Seconds of wall time, for idles. */
  time:number;
  /**
   * Pose this frame (false: keep last frame's bones and move the root; planted feet are still held
   * on their pins when lockFeet is on).
   */
  sample:boolean;
  /** 0..1 lying after a hit (non-ragdoll stun), signed side. */
  down:number;downSide:number;
  /** 0..1 street stumble (Ped.streetFall). */
  fall:number;fallSide:number;
  /** 0..1 arms up (Ped.streetWard). */
  ward:number;
  phone:boolean;
  /** A visible ambient pedestrian may glance around on top of the locomotion clip. */
  streetLook?:boolean;
  conversation?:number;
  /** Extra root motion from impact cues. */
  lift:number;spinRoll:number;spinPitch:number;spin:number;
  /** Pin planted feet (footLock.ts); default true. Off for people out of view (their pins are dropped). */
  lockFeet?:boolean;
  pavement?:PedestrianPavement;
};

const idleClips=['idle','idle_look','idle_fidget'] as const;
const euler=new T.Euler(0,0,0,'YXZ');
const position=new T.Vector3(),quaternion=new T.Quaternion(),scaleV=new T.Vector3();
const packedToRest=new T.Matrix4();

export class Rig {
  readonly group=new T.Group();
  readonly bones:T.Bone[];
  readonly byName:BoneMap;
  readonly mesh:T.SkinnedMesh;
  readonly material:CharacterMaterial;
  readonly mixer:T.AnimationMixer;
  private readonly actions=new Map<string,T.AnimationAction>();
  private readonly restInverse:T.Quaternion[];
  /** Baked foot contacts of the walk, run and walk-back clips (footLock.ts). */
  private readonly contacts:{walk?:{left:string;right:string};run?:{left:string;right:string};back?:{left:string;right:string}};
  readonly loco=new Locomotion();
  /** Pins planted feet while walking or running (see footLock.ts). */
  readonly footLock=new FootLock();
  variant=-1;lod:0|1=1;
  appearance?:Appearance;
  gait:GaitClips={walkSpeed:1.3,walkStride:1.3,runSpeed:2.9,runStride:2.08,backSpeed:.87,backStride:.91};
  /** Frame this rig was last drawn, and whether a ragdoll owns its bones. */
  drawnFrame=-1;
  ragdoll=false;
  /** Whether the person's claim was in the camera's view when last drawn (characters/index.ts). */
  wasInView=false;
  private hipHeight=1;
  private soleHeight=0;
  /** Seconds since the bones were last posed (the foot lock reads contacts over that span). */
  private sincePose=0;
  private framesSincePose=0;

  constructor(private readonly assets:CharacterAssets,readonly slot:number,private readonly replicaFinish=false){
    const {manifest,rest}=assets;
    this.bones=manifest.rig.joints.map((name,i)=>{
      const bone=new T.Bone();bone.name=name;bone.quaternion.copy(rest[i]);
      bone.position.fromArray(manifest.variants[0].joints[i]);
      return bone;
    });
    manifest.rig.parents.forEach((p,i)=>{if(p>=0)this.bones[p].add(this.bones[i])});
    this.byName=Object.fromEntries(this.bones.map(b=>[b.name,b]));
    this.group.add(this.bones[0]);
    this.group.updateMatrixWorld(true);
    // Rest frames, so anchors read in the character's own axes at rest.
    this.restInverse=this.bones.map(b=>b.getWorldQuaternion(new T.Quaternion()).invert());
    this.material=createCharacterMaterial(regionRoughness(manifest.material.roughness),replicaFinish);
    const body=assets.lod1[0];
    this.mesh=new T.SkinnedMesh(body.geometry,this.material);
    this.mesh.name='Skinned character';
    this.mesh.frustumCulled=false;
    this.mesh.receiveShadow=true;
    this.group.add(this.mesh);
    this.mesh.bind(new T.Skeleton(this.bones,body.inverses.map(m=>m.clone())),new T.Matrix4());
    this.group.name=`Character rig ${slot}`;
    this.group.visible=false;
    this.mixer=new T.AnimationMixer(this.group);
    const contactsOf=(name:string)=>manifest.clips.find(c=>c.name===name)?.contacts??undefined;
    this.contacts={walk:contactsOf('walk'),run:contactsOf('run'),back:contactsOf('walk_back')};
    for(const name of [...idleClips,'walk','run','walk_back']){
      const clip=assets.clips.get(name);
      if(!clip)continue;
      const action=this.mixer.clipAction(clip);
      action.setEffectiveWeight(0);action.play();
      this.actions.set(name,action);
    }
  }

  /** A clip action of this rig (created on first use, weight 0), for drivers and ragdoll recovery. */
  action(name:string){
    let action=this.actions.get(name)??this.extra.get(name);
    if(!action){
      const clip=this.assets.clips.get(name);
      if(!clip)return undefined;
      action=this.mixer.clipAction(clip);action.setEffectiveWeight(0);action.play();
      this.extra.set(name,action);
    }
    return action;
  }
  private readonly extra=new Map<string,T.AnimationAction>();

  /** Dresses the rig as a person in a LOD. */
  bind(appearance:Appearance,lod:0|1){
    const assets=this.assets,useLod:0|1=lod===0&&assets.lod0?0:1;
    const v=assets.manifest.variants[appearance.variant];
    const body=(useLod===0?assets.lod0!:assets.lod1)[appearance.variant];
    if(this.variant!==appearance.variant||this.lod!==useLod){
      this.mesh.geometry=body.geometry;
      const inverses=this.mesh.skeleton.boneInverses;
      for(let i=0;i<inverses.length;i++)inverses[i].copy(body.inverses[i]);
      for(let i=0;i<this.bones.length;i++)this.bones[i].position.fromArray(v.joints[i]);
      if(this.replicaFinish){
        // Root rest * its inverse bind recovers the authored metre-space coordinates from the packed GLB.
        position.fromArray(v.joints[0]);
        packedToRest.makeRotationFromQuaternion(assets.rest[0]).setPosition(position).multiply(body.inverses[0]);
        this.material.setRestSpace(packedToRest);
      }
    }
    const map=useLod===0?assets.atlas2k!:assets.atlas1k;
    const normal=useLod===0?assets.normal??null:null;
    if(this.material.map!==map)this.material.map=map;
    if((this.material.normalMap===null)!==(normal===null))this.material.needsUpdate=true;
    this.material.normalMap=normal;
    this.material.setTints(appearance.tints);
    if(this.replicaFinish)this.material.setStreetCut(appearance.civilian?streetCut(v.id):0,v.height);
    for(const action of this.extra.values())action.setEffectiveWeight(0);
    this.variant=appearance.variant;this.lod=useLod;this.appearance=appearance;
    this.footLock.reset();
    const g=v.gait;
    this.gait={walkSpeed:g.walk?.speed??1.3,walkStride:g.walk?.stride??1.3,runSpeed:g.run?.speed??2.9,
      runStride:g.run?.stride??2.08,backSpeed:g.walk_back?.speed??.87,backStride:g.walk_back?.stride??.91};
    this.hipHeight=v.hipHeight;
    this.soleHeight=(v.footClearanceRest??.018)*appearance.scale;
  }

  /** Places, animates and poses the rig for this frame. */
  drive(d:RigDrive){
    const a=this.appearance!;
    const scale=a.scale;
    this.loco.update(d.x,d.z,d.yaw,d.dt,this.gait,scale);
    this.sincePose=d.dt>0?this.sincePose+d.dt:0;
    this.framesSincePose=d.dt>0?this.framesSincePose+1:0;
    const lying=Math.max(d.down,d.fall);
    const g=this.group;
    const lean=this.loco.lean*(1-lying);
    const roll=d.roll+lean+d.fall*d.fallSide*1.44+d.down*d.downSide*1.48+d.spinRoll;
    const pitch=d.pitch+d.spinPitch;
    const lift=d.lift+d.down*.13*scale-d.fall*.03;
    g.position.set(d.x,d.y+lift,d.z);
    g.rotation.set(pitch,d.yaw+d.spin,roll,'YXZ');
    g.scale.setScalar(scale);
    if(this.ragdoll){runArms(g,this.byName,0);g.updateMatrixWorld(true);return}
    if(!d.sample&&this.drawnFrame>=0){
      g.updateMatrixWorld(true);
      if(d.lockFeet===false||d.dt<=0)this.footLock.reset();
      else if(this.footLock.pinned)this.footLock.hold(g,this.byName,d.pavement,this.soleHeight);
      return;
    }
    const since=this.sincePose,frames=this.framesSincePose;
    this.sincePose=this.framesSincePose=0;
    const w=this.loco.weights;
    const idleName=idleClips[a.idle];
    const calm=1-lying;
    for(const [name,action] of this.actions){
      let weight=0,time=0;
      const duration=action.getClip().duration;
      if(name===idleName){weight=w.idle*calm+lying;const t=d.time/duration+a.idleOffset;time=(t-Math.floor(t))*duration}
      else if(name==='walk'){weight=w.walk*calm;time=this.loco.phase*duration}
      else if(name==='run'){weight=w.run*calm;time=this.loco.phase*duration}
      else if(name==='walk_back'){weight=w.back*calm;time=this.loco.phase*duration}
      action.setEffectiveWeight(weight);
      action.time=time;
    }
    this.mixer.update(0);
    g.updateMatrixWorld(true);
    if(d.streetLook&&d.conversation===undefined&&lying===0&&d.ward===0&&!d.phone){
      const chest=this.byName.spine_03;
      const swing=pedestrianCounterSwing(this.loco.phase,w.walk,a.idleOffset);
      // The supporting hip rises while the shoulders settle in the opposite
      // direction. Apply before foot locking, so the sole stays on the walk.
      const hip=Math.sin(this.loco.phase*2*Math.PI-.66)*w.walk*.022;
      if(hip!==0){
        bendBody(g,this.byName.pelvis,0,0,1,hip);
        this.byName.pelvis.updateMatrixWorld(true);
      }
      bendBody(g,chest,0,0,1,-.74*hip);
      bendBody(g,chest,0,.91,.41,swing);
      const look=pedestrianLook(d.time,a.idleOffset,this.loco.yawRate,w.walk);
      bendBody(g,this.byName.neck_01,0,1,0,look.yaw*.58-swing*.44);
      bendBody(g,this.byName.head,0,1,0,look.yaw*.42);
      bendBody(g,this.byName.head,look.pitch,0,look.roll,Math.hypot(look.pitch,look.roll));
      if(swing!==0)chest.updateMatrixWorld(true);
      else this.byName.head.updateMatrixWorld(true);
    }
    const lock=calm*Math.max(0,1-Math.abs(d.spinRoll)-Math.abs(d.spinPitch)-d.ward-d.lift*10);
    if(since>0&&lock>0&&w.idle<1&&d.lockFeet!==false){
      const c=this.contacts,p=this.loco.phase;
      // Contact as a share of the stepping clips (a slow walk is partly the idle pose, still planted).
      const stepping=Math.max(1e-3,w.walk+w.run+w.back);
      const foot=(side:'left'|'right')=>(w.walk*contactAt(c.walk?.[side],p)+w.run*contactAt(c.run?.[side],p)+w.back*contactAt(c.back?.[side],p))/stepping*lock;
      this.footLock.apply(g,this.byName,since,this.loco.speed,foot('left'),foot('right'),frames,d.pavement,this.soleHeight);
    }else this.footLock.reset();
    if(d.pavement&&w.idle>.84&&lock>0&&d.lockFeet!==false)
      this.footLock.stand(g,this.byName,d.pavement,this.soleHeight,Math.min(1,(w.idle-.84)/.16)*lock);
    // Jogging and running people bend their elbows and curl their hands (shared with the player's driver).
    const arms=Math.min(1,w.run*1.6)*calm;
    runArms(g,this.byName,arms);
    if(d.conversation!==undefined&&w.idle>.9&&lying===0&&d.ward===0&&!d.phone)
      sidewalkConversation(g,this.byName,d.conversation,d.time,a.idleOffset);
    if(lying>0)slump(g,this.byName,Math.min(1,lying*1.2),d.down>0?d.downSide:d.fallSide);
    if(d.ward>0)ward(g,this.byName,d.ward);
    if(d.phone)phoneCall(g,this.byName,1);
  }

  /** World frame of a bone, in the character's rest axes. */
  anchor(bone:CharacterBone,out:AnchorPose){
    const i=this.bones.findIndex(b=>b.name===bone);
    if(i<0)return false;
    this.bones[i].matrixWorld.decompose(position,quaternion,scaleV);
    quaternion.multiply(this.restInverse[i]);
    euler.setFromQuaternion(quaternion,'YXZ');
    out.x=position.x;out.y=position.y;out.z=position.z;
    out.yaw=euler.y;out.pitch=euler.x;out.roll=euler.z;
    return true;
  }

  get hip(){return this.hipHeight*(this.appearance?.scale??1)}

  dispose(){
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.group);
    this.material.dispose();
    this.mesh.skeleton.dispose();
    this.group.removeFromParent();
  }
}
