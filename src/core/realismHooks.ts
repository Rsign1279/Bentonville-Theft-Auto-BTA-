// Seams between the game loop and the optional realism systems (skinned
// characters, glb vehicle bodies, the local reflection probe, water detail and
// impact cues). This module holds types only, so importing it adds no code.
import type * as T from 'three';
import type {RealismBudget,RealismTier} from './graphics';
import type {FollowCamera} from './followCamera';
import type {OzarkPad} from './gamepad';
import type {AudioSystem} from '../systems/audio';
import type {Ped,PedPose} from '../entities/ped';
import type {Player} from '../entities/player';
import type {Vehicle,VehiclePose} from '../entities/vehicle';
import type {LeadAppearance} from '../entities/leadAppearance';

export type {RealismBudget,RealismTier};

/**
 * Identifies one person across frames: `pose.key ?? ped`. Crowds that reuse a
 * Ped instance for many visitors pass a numeric or string key per visitor.
 */
export type ActorKey=number|string|object;

/** The 23 joints of a baked character, after the finger joints are folded into the hands. */
export type CharacterBone=
  'Root'|'pelvis'|'spine_01'|'spine_02'|'spine_03'|'neck_01'|'head'|
  'clavicle_l'|'upperarm_l'|'lowerarm_l'|'hand_l'|'clavicle_r'|'upperarm_r'|'lowerarm_r'|'hand_r'|
  'thigh_l'|'calf_l'|'foot_l'|'ball_l'|'thigh_r'|'calf_r'|'foot_r'|'ball_r';

/** A world-space attachment frame, written by SkinnedActorsHook.anchor(). Angles in radians, YXZ order like Models.at(). */
export type AnchorPose={x:number;y:number;z:number;yaw:number;pitch:number;roll:number};

/** A strike at a world point. vx/vz is the striking velocity (m/s); strength is 0..1. */
export type ImpactEvent=Readonly<{x:number;y:number;z:number;vx:number;vz:number;strength:number}>;

/**
 * Extra root motion for a struck person, set by impact cues while the person
 * is airborne or tumbling and cleared afterwards. Ped.draw applies it on the
 * primitive path; a skinned rig without a ragdoll reads it too.
 */
export type PedImpactPose={
  /** Metres added to the root height. */
  lift:number;
  /** Radians added to the lean (roll), the pitch and the yaw. */
  roll:number;pitch:number;spin:number;
};

export type FootPlant=Readonly<{x:number;y:number;z:number;yaw:number;pitch:number;planted:boolean}>;
export type HandTarget=Readonly<{x:number;y:number;z:number}>;

/**
 * The player's gait state for one rendered frame, all interpolated, read-only.
 * Distances in metres at appearance height 1, angles in radians.
 */
export interface PlayerRig {
  readonly x:number;readonly y:number;readonly z:number;readonly yaw:number;readonly ground:number;
  /** Hip (pelvis) height above the root. */
  readonly hip:number;
  readonly crouch:number;readonly roll:number;readonly pitch:number;readonly sway:number;
  readonly counterYaw:number;readonly gaze:number;readonly hipRoll:number;readonly headBob:number;
  readonly swing:number;readonly elbow:number;
  readonly airborne:boolean;
  /** 0..1 landing recovery, 0 when settled. */
  readonly landing:number;
  /** Gait cycle phase 0..1 with left-foot contact at 0. */
  readonly phase:number;
  /** Ground speed in m/s. */
  readonly speed:number;
  /** World-space soles, [left, right]. */
  readonly feet:readonly [FootPlant,FootPlant];
  /** World-space hand targets during a gesture, otherwise null. */
  readonly hands:Readonly<{left:HandTarget|null;right:HandTarget|null}>;
  readonly gesture:string|null;
  /** 0..1 weight of the current gesture. */
  readonly gestureAmount:number;
  readonly appearance:LeadAppearance;
}

export type SkinnedActorsStats=Readonly<{
  ready:boolean;slots:number;claimed:number;lod0:number;lod1:number;ragdolls:number;bytesLoaded:number;
}>;
export type VehicleBodiesStats=Readonly<{ready:boolean;lod0:number;lod1:number;bytesLoaded:number}>;
export type LocalProbeStats=Readonly<{size:number;facesPerFrame:number;far:number;facesRendered:number}>;
export type ImpactCuesStats=Readonly<{timeScale:number;hitStops:number;cameraImpulses:number;particles:number;ragdolls:number}>;

/**
 * Skinned characters. Models.skinned holds it while the budget allows. Each
 * frame: begin() after Models.begin(), drawPed()/drawPlayer() from the actor
 * draws, finish() before Models.finish(). A draw that returns false falls back
 * to the primitive person, so a hook that is still loading returns false.
 */
export interface SkinnedActorsHook {
  begin(camera:T.Camera,dt:number,frame:number):void;
  /** true when a rig drew this person; the caller then draws only overlays. */
  drawPed(ped:Ped,pose:PedPose):boolean;
  /** true when a rig drew the player; the caller then skips the primitive player. */
  drawPlayer(player:Player,rig:PlayerRig):boolean;
  /** Writes the world frame of a bone of the person drawn this frame under key. */
  anchor(key:ActorKey,bone:CharacterBone,out:AnchorPose):boolean;
  /** A vehicle struck the person under key. true when a ragdoll took it. */
  impact(key:ActorKey,hit:ImpactEvent):boolean;
  finish():void;
  setBudget(budget:RealismBudget):void;
  /** Hides every rig, for the reflection probe's passes. */
  setVisible(visible:boolean):void;
  stats():SkinnedActorsStats;
  dispose():void;
}

/** Glb vehicle bodies. Models.vehicleBodies holds it while the budget allows; same frame order as SkinnedActorsHook. */
export interface VehicleBodiesHook {
  begin(camera:T.Camera):void;
  /** true when a glb body drew this vehicle; the caller then skips the primitive body. */
  draw(vehicle:Vehicle,pose:VehiclePose,paint:number,t:number):boolean;
  finish():void;
  setBudget(budget:RealismBudget):void;
  setVisible(visible:boolean):void;
  stats():VehicleBodiesStats;
  dispose():void;
}

/** The local reflection cube (High/Ultra). update() runs once per frame before the main render. */
export interface LocalProbeHook {
  /** The cube render target's texture, or null before the first face is ready. */
  readonly texture:T.Texture|null;
  update(renderer:T.WebGLRenderer,scene:T.Scene,focus:Readonly<{x:number;y:number;z:number}>):void;
  setBudget(budget:RealismBudget):void;
  stats():LocalProbeStats;
  dispose():void;
}

/** Water views take their detail tier from the budget. Optional until the water package adds it. */
export interface WaterDetailTarget {
  setDetail?(tier:RealismTier,probe:LocalProbeHook|null):void;
}

/** Car-hit and crash feedback. Present on every preset; on Low it adds no meshes. */
export interface ImpactCuesHook {
  /** Simulation speed: 1 normally, below 1 during a hit-stop. */
  readonly timeScale:number;
  /** Real seconds, once per fixed step, whether or not the step simulates. */
  update(dt:number):void;
  /** Once per rendered frame, after the actor batches begin. */
  frame(dt:number,camera:T.Camera):void;
  /** A vehicle struck a street person; called right after the stun is set. */
  pedHit(ped:Ped,vehicle:Vehicle):void;
  /** Traffic struck the walking player. */
  playerHit(vehicle:Vehicle):void;
  /** The driven vehicle hit a wall or traffic (strength in m/s of velocity change). */
  crash(strength:number,reason:'wall'|'traffic'):void;
  setBudget(budget:RealismBudget):void;
  setVisible(visible:boolean):void;
  stats():ImpactCuesStats;
  dispose():void;
}

/** What the game hands every lazily created realism system. */
export interface RealismContext {
  readonly scene:T.Scene;
  readonly renderer:T.WebGLRenderer;
  /** The budget when the system was created; later changes arrive through setBudget(). */
  readonly budget:RealismBudget;
  /** The app's base path for public assets, ending in '/'. */
  readonly baseUrl:string;
  /** Walkable height at x,z below an optional ceiling. */
  ground(x:number,z:number,ceiling?:number):number;
  reducedMotion():boolean;
}
export type SkinnedActorsContext=RealismContext;
export type VehicleBodiesContext=RealismContext;
export interface LocalProbeContext extends RealismContext {
  /** Hides or restores every actor batch, rig, glb body and particle, for probe faces. */
  hideActors(hidden:boolean):void;
}
export interface ImpactCuesContext extends RealismContext {
  readonly camera:FollowCamera;
  readonly audio:AudioSystem;
  readonly pad:OzarkPad;
  /** True while an online session runs; hit-stop stays off then. */
  online():boolean;
  /** The skinned characters when loaded and attached. */
  skinned():SkinnedActorsHook|undefined;
  /** Moves an actor-sized capsule from one point to another against the world; returns where it stops. */
  moveActor(x:number,y:number,z:number,toX:number,toY:number,toZ:number):Readonly<{x:number;z:number}>;
}
