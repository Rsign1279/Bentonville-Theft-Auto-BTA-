// Skinned characters (package B). Loaded with import() only when the realism
// budget has character slots, so Low never fetches this chunk or its assets.
//
// Frame flow: begin() -> drawPed()/drawPlayer() from every actor draw -> finish().
// A person whose key owns a rig is animated and drawn on it at once; everyone
// else falls back to primitives. finish() hands rigs to the best-placed people
// for the next frame (see assign.ts). Until the assets arrive every draw
// returns false.
import * as T from 'three';
import type {ActorKey,AnchorPose,CharacterBone,ImpactEvent,PlayerRig,RealismBudget,SkinnedActorsContext,SkinnedActorsHook,SkinnedActorsStats} from '../core/realismHooks';
import type {LeadAppearance} from '../entities/leadAppearance';
import type {Ped,PedPose} from '../entities/ped';
import type {Player} from '../entities/player';
import {appearanceFor,seedFor,type AppearanceRequest} from './appearance';
import {SlotAssigner,type AssignLimits,type SlotClass} from './assign';
import {CharacterLoader,type CharacterAssets} from './assets';
import {createCharacterDepthMaterial} from './material';
import {createPlayerDriver} from './playerDriver';
import {Rig,type RigDrive} from './pool';
import {createRagdolls} from './ragdoll';
import {ReplicaWardrobe} from './wardrobe';
import type {PlayerDriver,RagdollController} from './types';

export type {PlayerDriver,RagdollController} from './types';
export {Rig} from './pool';

/** Rig limits per tier. The budget table's High/Ultra values are floors; the owner asked to push them. */
export function characterLimits(budget:RealismBudget):AssignLimits&{fullRateRange:number;shadows:boolean}{
  const c=budget.characters;
  const push=budget.tier>=3?{slots:24,lod0:8,lod0Range:16,lod1Range:58,fullRateRange:20}:
    budget.tier===2?{slots:16,lod0:4,lod0Range:12,lod1Range:40,fullRateRange:12}:
      {slots:0,lod0:0,lod0Range:0,lod1Range:0,fullRateRange:0};
  return {
    slots:Math.max(c.slots,push.slots),lod0:Math.max(c.lod0,push.lod0),lod0Range:Math.max(c.lod0Range,push.lod0Range),
    lod1Range:Math.max(c.lod1Range,push.lod1Range),fullRateRange:Math.max(c.fullRateRange,push.fullRateRange),
    shadows:c.castShadows,
  };
}

/**
 * Round seven: how often a street person's rig is posed. Within fullRateRange every frame (1), out
 * to twice that every other frame (2), beyond it every third (3). The player is posed every frame
 * by the player driver and never comes through here.
 */
export function rigRate(distance:number,fullRateRange:number):1|2|3{
  return distance<=fullRateRange?1:distance<=2*fullRateRange?2:3;
}
/**
 * Whether a rig runs its mixer and foot IK this frame (otherwise it keeps its last pose and only
 * moves). Staggered by slot so the rigs on one rate share the frames out. A claim out of view is
 * never posed, except when its rig is new or was not drawn last frame; one coming back into view
 * is posed at once.
 */
export function posesThisFrame(rate:1|2|3,frame:number,slot:number,continuing:boolean,inView:boolean,wasInView:boolean){
  return !continuing||inView&&(!wasInView||rate===1||(frame+slot)%rate===0);
}

/**
 * Whether the software (SwiftShader) path may put this person on a rig. Ambient walkers always may.
 * With the replica's lead rig budget, the companion, remote leads, cinematic leads and officers do too,
 * instead of falling back to the box-built primitive body; knocked-down or struck people keep the
 * scripted primitive tumble because software rigs carry no ragdoll.
 */
export function softwareRigAllowed(ped:Pick<Ped,'hero'|'cop'|'stun'|'streetFall'|'streetDizzy'|'impact'>,leads:boolean){
  if(ped.stun>0||ped.streetFall||ped.streetDizzy||ped.impact)return false;
  return leads||!ped.hero&&!ped.cop;
}

type Pending={ped:Ped;palette?:PedPose['palette']};
type Heroic=Ped&{heroAppearance?:LeadAppearance};

const sphere=new T.Sphere(new T.Vector3(),1.15);
const projection=new T.Matrix4();
const blobMatrix=new T.Matrix4(),blobPosition=new T.Vector3(),blobScale=new T.Vector3(),blobRotation=new T.Quaternion(),up=new T.Vector3(0,1,0);

function blobTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const g=canvas.getContext('2d')!;
  const gradient=g.createRadialGradient(32,32,1,32,32,32);
  gradient.addColorStop(0,'rgba(0,0,0,.66)');
  gradient.addColorStop(.4,'rgba(0,0,0,.44)');
  gradient.addColorStop(.75,'rgba(0,0,0,.12)');
  gradient.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gradient;g.fillRect(0,0,64,64);
  return new T.CanvasTexture(canvas);
}

export class SkinnedActors implements SkinnedActorsHook {
  private budget:RealismBudget;
  private limits:ReturnType<typeof characterLimits>;
  private readonly container=new T.Group();
  private readonly loader:CharacterLoader;
  private assets?:CharacterAssets;
  private readonly assigner:SlotAssigner;
  private rigs:(Rig|undefined)[]=[];
  private readonly frustum=new T.Frustum();
  private readonly eye=new T.Vector3();
  private dt=0;
  private time=0;
  private frame=0;
  private visible=true;
  private disposed=false;
  private playerDrawn=false;
  private readonly blobs:T.InstancedMesh;
  private readonly wardrobe?:ReplicaWardrobe;
  private readonly wardrobeAnchor:AnchorPose={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};
  private blobCount=0;
  private readonly depth=new Map<T.Texture,T.MeshDepthMaterial>();
  private ragdoll?:RagdollController;
  private playerDriver?:PlayerDriver;
  private readonly groundCache=new WeakMap<Rig,{x:number;z:number;y:number;g:number}>();
  private readonly drive:RigDrive={x:0,y:0,z:0,yaw:0,pitch:0,roll:0,dt:0,time:0,sample:true,down:0,downSide:1,
    fall:0,fallSide:1,ward:0,phone:false,lift:0,spinRoll:0,spinPitch:0,spin:0};

  constructor(private readonly context:SkinnedActorsContext){
    this.budget=context.budget;
    this.limits=characterLimits(this.budget);
    this.assigner=new SlotAssigner(this.limits);
    this.container.name='Skinned characters';
    context.scene.add(this.container);
    if(context.replica){
      this.wardrobe=new ReplicaWardrobe();
      this.container.add(this.wardrobe.mesh);
    }
    const material=new T.MeshBasicMaterial({map:blobTexture(),transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    this.blobs=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),material,32);
    this.blobs.name='Character contact shadows';
    this.blobs.frustumCulled=false;this.blobs.count=0;
    this.blobs.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Same layer as the game's contact shadows: the main view draws it, reflection passes skip it.
    this.blobs.layers.set(1);
    this.container.add(this.blobs);
    this.loader=new CharacterLoader(`${context.baseUrl}characters/`,this.budget.downloadBytes,context.replica);
    this.loader.loadBase().then(assets=>{
      if(this.disposed)return;
      this.assets=assets;
      if(this.limits.lod0>0)this.loadDetail();
    },error=>{this.loader.failed=true;console.warn('Skinned characters unavailable',error)});
  }

  private loadDetail(){
    void this.loader.loadDetail().then(()=>{
      // Rigs already near the camera move up to LOD0 now.
      if(this.disposed||!this.assets?.lod0)return;
      for(const rig of this.rigs)if(rig?.appearance&&this.assigner.lodOf(rig.slot)===0)rig.bind(rig.appearance,0);
    });
  }

  /** The key that owns a rig (a street person is their own key). */
  ownerOf(rig:Rig){return this.assigner.ownerOf(rig.slot)}

  /** Package C attaches its ragdoll here. */
  setRagdoll(controller:RagdollController|undefined){this.ragdoll=controller}
  /** Package G attaches the player driver here. */
  setPlayerDriver(driver:PlayerDriver|undefined){this.playerDriver=driver}
  /** The manifest's bodies once loaded (the player driver re-dresses the player from them). */
  get variants(){return this.assets?.manifest.variants}

  begin(camera:T.Camera,dt:number,frame:number){
    this.dt=Math.max(0,Math.min(.25,dt));
    this.time+=this.dt;
    this.frame=frame;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    this.assigner.begin();
    this.playerDrawn=false;
    this.blobCount=0;
    this.wardrobe?.begin();
  }

  /** Records a candidate for key; returns its rig when this person owns one this frame. */
  private claim(key:ActorKey,x:number,y:number,z:number,cls:SlotClass,data:Pending|undefined,visibleOnly=false){
    if(!this.assets||!this.visible)return undefined;
    const distance=Math.hypot(x-this.eye.x,y+1-this.eye.y,z-this.eye.z);
    if((cls!==0||visibleOnly)&&distance>this.limits.lod1Range*1.25)return undefined;
    sphere.center.set(x,y+.9,z);
    const inView=this.frustum.intersectsSphere(sphere);
    if(visibleOnly&&!inView)return undefined;
    const slot=this.assigner.claim(key,distance,cls,inView,data);
    if(slot<0)return undefined;
    const rig=this.rigs[slot];
    if(!rig?.appearance)return undefined;
    return {rig,distance,inView};
  }

  drawPed(ped:Ped,pose:PedPose){
    if(!ped.active||ped.rider)return false;
    const software=!!this.context.ambientOnly;
    if(software&&!softwareRigAllowed(ped,!!this.budget.characters.playerRig))return false;
    const key=pose.key??ped;
    const slot=this.assigner.slotFor(key);
    const tumbling=slot!==undefined&&!!this.rigs[slot]?.ragdoll;
    // A ragdoll's get-up crouches; it keeps the rig through it.
    if(ped.crouch&&!tumbling)return false;
    const cls:SlotClass=tumbling?0:ped.hero||ped.cop?1:2;
    // On software a lead or officer holds a rig only while on screen, like the player.
    const claimed=this.claim(key,pose.x,pose.y,pose.z,cls,{ped,palette:pose.palette},software&&cls===1);
    if(!claimed)return false;
    const {rig,distance,inView}=claimed;
    const d=this.drive;
    d.x=pose.x;d.z=pose.z;d.yaw=pose.yaw;d.pitch=pose.pitch??0;d.roll=pose.roll??0;
    d.y=this.groundAt(rig,pose.x,pose.y,pose.z);
    const continuing=rig.drawnFrame===this.frame-1;
    d.dt=continuing?this.dt:0;
    d.time=this.time;
    d.sample=posesThisFrame(rigRate(distance,this.limits.fullRateRange),this.frame,rig.slot,continuing,inView,rig.wasInView);
    // Planted feet stay locked at every rate; a person out of view drops their pins.
    d.lockFeet=inView;
    rig.wasInView=inView;
    const fall=ped.streetFall,down=ped.stun>0&&fall===0?1:0;
    const side=ped.variant%2?-1:1;
    d.down=down;d.downSide=side;
    d.fall=Math.min(1,fall);d.fallSide=side;
    d.ward=ped.streetWard;d.phone=!!pose.phone;
    const struck=ped.impact;
    d.pavement=inView&&distance<28&&cls===2&&!pose.palette&&!struck&&!fall&&!down?this.context.pavement:undefined;
    d.y=d.pavement?.(d.x,d.z,d.y)??d.y;
    d.streetLook=!!this.context.replica&&inView&&distance<28&&cls===2&&!pose.palette&&!struck&&!this.context.reducedMotion();
    d.conversation=d.streetLook?pose.conversation:undefined;
    d.lift=struck?.lift??0;d.spinRoll=struck?.roll??0;d.spinPitch=struck?.pitch??0;d.spin=struck?.spin??0;
    rig.drive(d);
    if(rig.ragdoll&&this.ragdoll&&!this.ragdoll.step(rig,this.dt))rig.ragdoll=false;
    rig.drawnFrame=this.frame;
    this.blob(rig,pose.x,d.y,pose.z,pose.yaw,down||fall>0?1.45:1);
    if(this.wardrobe&&inView&&distance<28&&!ped.cop&&!down&&!fall&&!rig.ragdoll){
      const scale=rig.appearance?.scale??1;
      const look=ped.hero?(ped as Heroic).heroAppearance:undefined;
      if(look)this.dressLead(rig,look,scale);
      else{
        const seed=seedFor(key,ped);
        if(seed%5<3&&rig.anchor('spine_03',this.wardrobeAnchor)){
          if((seed>>>9)%3===1)this.wardrobe.addSatchel(this.wardrobeAnchor,scale,seed);
          else this.wardrobe.add(this.wardrobeAnchor,scale,seed);
        }
        // About one passer-by in four wears a cap: a bold colour block above the shoulders.
        if((seed>>>3)%4===0&&rig.anchor('head',this.wardrobeAnchor))this.wardrobe.addHat(this.wardrobeAnchor,scale,seed>>>6);
      }
    }
    return true;
  }

  /** Walkable height under a rig, re-queried only after it moves. Keeps the game's height where they differ a lot (stairs, decks). */
  private groundAt(rig:Rig,x:number,y:number,z:number){
    let cache=this.groundCache.get(rig);
    if(!cache||Math.abs(cache.x-x)+Math.abs(cache.z-z)>.08||Math.abs(cache.y-y)>.05){
      const g=this.context.ground(x,z,y+.45);
      cache={x,z,y,g};this.groundCache.set(rig,cache);
    }
    return Number.isFinite(cache.g)&&Math.abs(cache.g-y)<.45?cache.g:y;
  }

  private blob(rig:Rig,x:number,y:number,z:number,yaw:number,spread:number){
    if(this.blobCount>=this.blobs.instanceMatrix.count)return;
    const s=rig.appearance?.scale??1;
    const moving=Math.min(1,rig.loco.speed/1.5);
    blobPosition.set(x,y+.016,z);
    blobRotation.setFromAxisAngle(up,yaw);
    blobScale.set(.7*s*spread,1,(.8+.25*moving)*s*spread);
    blobMatrix.compose(blobPosition,blobRotation,blobScale);
    this.blobs.setMatrixAt(this.blobCount++,blobMatrix);
  }

  drawPlayer(player:Player,gait:PlayerRig){
    const driver=this.playerDriver;
    if(!driver||!player.active||player.rider)return false;
    const software=!!this.context.ambientOnly;
    if(software&&!this.budget.characters.playerRig)return false;
    const look=gait.appearance;
    // Every avatar hair style has a baked body: short cut and cap (male lead), long and tied
    // (the ponytail lead), rounded curls (the afro body; see appearance.ts).
    const claimed=this.claim(player,gait.x,gait.y,gait.z,0,{ped:player},software);
    if(!claimed)return false;
    const {rig}=claimed;
    const drawn=driver.draw(rig,player,gait,rig.drawnFrame===this.frame-1?this.dt:0,this.time);
    if(drawn){
      rig.drawnFrame=this.frame;this.playerDrawn=true;
      if(this.wardrobe)this.dressLead(rig,look,rig.appearance?.scale??1);
    }
    return drawn;
  }

  /** A lead's own day pack and trail cap ride the animated spine and head. */
  private dressLead(rig:Rig,look:LeadAppearance,scale:number){
    const wardrobe=this.wardrobe!;
    if(look.backpack!==false&&rig.anchor('spine_03',this.wardrobeAnchor))
      wardrobe.add(this.wardrobeAnchor,scale,0,look.pack);
    if((look.hairStyle===undefined||look.hairStyle==='cap')&&rig.anchor('head',this.wardrobeAnchor))
      wardrobe.addLeadCap(this.wardrobeAnchor,scale,look.cap);
  }

  anchor(key:ActorKey,bone:CharacterBone,out:AnchorPose){
    const slot=this.assigner.slotFor(key);
    const rig=slot===undefined?undefined:this.rigs[slot];
    if(!rig||rig.drawnFrame!==this.frame)return false;
    return rig.anchor(bone,out);
  }

  impact(key:ActorKey,hit:ImpactEvent){
    const slot=this.assigner.slotFor(key);
    const rig=slot===undefined?undefined:this.rigs[slot];
    const ragdoll=this.ragdoll;
    if(!rig||!ragdoll||rig.ragdoll||ragdoll.active>=this.budget.characters.ragdolls)return false;
    if(!ragdoll.start(rig,hit))return false;
    rig.ragdoll=true;
    return true;
  }

  finish(){
    const assets=this.assets;
    if(assets){
      for(const change of this.assigner.finish()){
        const data=change.data as Pending|undefined;
        let rig=this.rigs[change.slot];
        if(!rig){rig=this.rigs[change.slot]=new Rig(assets,change.slot,!!this.context.replica);this.container.add(rig.group)}
        if(change.fresh){
          if(rig.ragdoll){this.ragdoll?.release(rig);rig.ragdoll=false}
          rig.drawnFrame=-1;
          if(data)rig.bind(appearanceFor(this.request(change.key,data),assets.manifest.variants),change.lod);
          // Each person starts at their own point of the stride, so a crowd never steps in unison.
          rig.loco.forget(rig.appearance?.idleOffset??0);
        }else if(rig.appearance)rig.bind(rig.appearance,change.lod);
        rig.mesh.castShadow=this.limits.shadows&&rig.lod===0;
        if(rig.mesh.castShadow){
          const map=rig.material.map!;
          let depth=this.depth.get(map);
          if(!depth)this.depth.set(map,depth=createCharacterDepthMaterial(map));
          rig.mesh.customDepthMaterial=depth;
        }
      }
    }
    for(const rig of this.rigs){
      if(!rig)continue;
      const owned=this.assigner.ownerOf(rig.slot)!==null;
      rig.group.visible=owned&&rig.drawnFrame===this.frame;
      if(!owned&&rig.ragdoll){this.ragdoll?.release(rig);rig.ragdoll=false}
    }
    this.blobs.count=this.blobCount;
    this.wardrobe?.finish();
    if(this.blobCount){
      this.blobs.instanceMatrix.clearUpdateRanges();
      this.blobs.instanceMatrix.addUpdateRange(0,this.blobCount*16);
      this.blobs.instanceMatrix.needsUpdate=true;
    }
  }

  private request(key:ActorKey,{ped,palette}:Pending):AppearanceRequest{
    const lead=ped.hero?(ped as Heroic).heroAppearance:undefined;
    return {seed:seedFor(key,ped),cop:ped.cop,lead,palette:lead?undefined:palette};
  }

  setBudget(budget:RealismBudget){
    this.budget=budget;
    this.limits=characterLimits(budget);
    this.loader.setCeiling(budget.downloadBytes);
    this.assigner.setLimits(this.limits);
    for(let i=this.limits.slots;i<this.rigs.length;i++){
      const rig=this.rigs[i];
      if(rig?.ragdoll)this.ragdoll?.release(rig);
      rig?.dispose();
    }
    this.rigs.length=Math.min(this.rigs.length,this.limits.slots);
    if(this.limits.lod0>0&&this.assets&&!this.assets.lod0)this.loadDetail();
  }

  setVisible(visible:boolean){this.visible=visible;this.container.visible=visible}

  stats():SkinnedActorsStats{
    let lod0=0,lod1=0;
    for(const rig of this.rigs)if(rig?.group.visible){if(rig.lod===0)lod0++;else lod1++}
    return {ready:!!this.assets,slots:this.limits.slots,claimed:lod0+lod1,lod0,lod1,player:this.visible&&this.playerDrawn,
      ragdolls:this.ragdoll?.active??0,bytesLoaded:this.loader.bytes};
  }

  dispose(){
    this.disposed=true;
    for(const rig of this.rigs){if(rig?.ragdoll)this.ragdoll?.release(rig);rig?.dispose()}
    this.rigs=[];
    this.assigner.clear();
    for(const depth of this.depth.values())depth.dispose();
    this.blobs.geometry.dispose();
    const material=this.blobs.material as T.MeshBasicMaterial;
    material.map?.dispose();material.dispose();
    this.blobs.dispose();
    this.wardrobe?.dispose();
    this.container.removeFromParent();
    this.loader.dispose();
  }
}

export function createSkinnedActors(context:SkinnedActorsContext):SkinnedActorsHook{
  const actors=new SkinnedActors(context);
  if(!context.ambientOnly)actors.setRagdoll(createRagdolls({ground:(x,z,ceiling)=>context.ground(x,z,ceiling),person:rig=>{
    const key=actors.ownerOf(rig);
    return typeof key==='object'&&key!==null&&'stun' in key?key as Ped:undefined;
  }}));
  if(context.replica||!context.ambientOnly)actors.setPlayerDriver(createPlayerDriver(()=>actors.variants));
  return actors;
}
