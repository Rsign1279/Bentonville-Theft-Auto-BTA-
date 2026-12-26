// Seams between the game loop and the optional realism systems (skinned
// characters, glb vehicle bodies, the local reflection probe, water detail and
// impact cues). This module holds types only, so importing it adds no code.
import type * as T from 'three';
import type {RealismBudget,RealismTier,WorldBudget} from './graphics';
import type {FollowCamera} from './followCamera';
import type {OzarkPad} from './gamepad';
import type {AudioSystem} from '../systems/audio';
import type {Ped,PedPose} from '../entities/ped';
import type {Player} from '../entities/player';
import type {Vehicle,VehiclePose} from '../entities/vehicle';
import type {LeadAppearance} from '../entities/leadAppearance';
import type {TreeSite} from '../world/city';

export type {RealismBudget,RealismTier,WorldBudget,TreeSite};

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
  /**
   * Loose limbs (src/entities/struckLimbs.ts), radians, per limb in the order arm -x, arm +x,
   * leg -x, leg +x, head, upper body: pitch about the body's x axis, splay about its z axis
   * (at the joint, before pitch), elbow or knee flex; weight (0..1) scales them all.
   */
  limbs?:Readonly<{pitch:ArrayLike<number>;splay:ArrayLike<number>;flex:ArrayLike<number>;weight:number}>;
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
  /** Landing give of the pelvis in units of 6.3 cm (0 settled; about 1 for a standing jump, up to 2.4 for a long fall). */
  readonly landing:number;
  /** 0 for a standing jump or a fall, 1 for a running leap (lead leg forward); eased in over takeoff. */
  readonly leap:number;
  /** Pelvis dip (m, lead body at scale 1) of a jump's push-off: deepest on the takeoff frame, gone in 0.13 s. */
  readonly launch:number;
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

/** A rider's root for one frame. speed in m/s; crank 0..1 is the pedal phase (right pedal forward at 0). */
export type RiderPose=Readonly<{
  x:number;y:number;z:number;yaw:number;pitch:number;
  /** Lean into a turn, radians, positive to the rider's right. */
  roll:number;
  speed:number;crank:number;
  /** 'pedal' seated and pedalling, 'coast' seated with still feet, 'stand' out of the saddle, 'stop' one foot down. */
  mode:'pedal'|'coast'|'stand'|'stop';
}>;
/**
 * World-space contact points on the bike this frame: the seat frame the pelvis
 * sits on, grip targets for the hands (same shape as PlayerRig.hands) and the
 * pedal frames the soles rest on (same shape as PlayerRig.feet).
 */
export type RiderAnchors=Readonly<{
  seat:AnchorPose;
  hands:Readonly<{left:HandTarget;right:HandTarget}>;
  feet:readonly [FootPlant,FootPlant];
}>;

export type SkinnedActorsStats=Readonly<{
  ready:boolean;slots:number;claimed:number;lod0:number;lod1:number;player:boolean;ragdolls:number;bytesLoaded:number;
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
  /**
   * Round three (Package D): draws a person riding a bike under key. pose is the
   * rider's root; anchors put the pelvis on the seat, hands on the grips and feet
   * on the pedals. true when a rig drew the rider; false falls back to the
   * primitive rider. Optional until Package D implements it.
   */
  drawRider?(key:ActorKey,pose:RiderPose,anchors:RiderAnchors):boolean;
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
/** Grounding for render-only walking surfaces above the collision terrain. */
export type PedestrianPavement=(x:number,z:number,ground:number)=>number|undefined;
export type SkinnedActorsContext=RealismContext&{
  ambientOnly?:boolean;
  replica?:boolean;
  pavement?:PedestrianPavement;
};
export type VehicleBodiesContext=RealismContext&{
  replica?:boolean;
  softwareLighting?:{horizon():T.Color;zenith():T.Color;ground:T.Color;sun:T.Vector3;night():number};
};
export interface LocalProbeContext extends RealismContext {
  /** Limit software rendering to one capture face per frame, including camera cuts. */
  readonly staggered?: boolean;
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

// ---------------------------------------------------------------------------
// Round three: world modules (canopy, night lights, places, street life,
// ambience). Each lives in its own lazy chunk (src/<name>/index.ts) that is
// imported only when the realism tier is 1 or more.

/** The five round-three world modules, by the name used in __game.worldModule(name). */
export type WorldModuleName='canopy'|'nightLights'|'places'|'streetLife'|'ambience';

/** The contract in progress, if any ('race' is the Greenway trail race contract). */
export type ContractKind='delivery'|'race'|'heist';

/**
 * What a world module gets once per rendered frame, after the city and the
 * regional views have updated and before the actor batches begin. The object is
 * reused between frames: read it during update(), do not keep it.
 */
export type WorldFrame=Readonly<{
  /** Real seconds since the last rendered frame. */
  dt:number;
  /** Interpolated simulation seconds (the same clock the city animates with). */
  time:number;
  /** Game hour 0..24, night 0..1 and pavement wetness 0..1 from the weather. */
  hour:number;night:number;wet:number;
  camera:T.PerspectiveCamera;
  /** false inside a walk-in interior or a full-screen menu scene: hide everything and stay silent. */
  outdoor:boolean;
  /** The interior's id while inside one, else null. */
  interior:string|null;
  player:Readonly<{
    x:number;y:number;z:number;yaw:number;
    /** Ground speed in m/s (the vehicle's when driving). */
    speed:number;
    /** The driven vehicle's kind ('Courier', 'Bike', ...) or null on foot. */
    vehicle:string|null;
  }>;
  mission:Readonly<{
    contract:ContractKind|null;
    /** An exhibition race (separate from the race contract) is running. */
    exhibitionRace:boolean;
    /** Wanted stars 0..5. */
    stars:number;
    /** An online lobby session is running. */
    online:boolean;
  }>;
}>;

/** Static collider shapes a world module may add (Medium and above only). */
export type SolidShape='box'|'cylinder';
/**
 * A solid standing on the ground. x,z is the footprint centre, w (local x) and
 * d (local z) its size, h its height and yaw its rotation in radians. A cylinder
 * takes max(w,d) as its diameter. y is the base height; it defaults to the
 * walkable ground at x,z.
 */
export type SolidSpec=Readonly<{x:number;z:number;w:number;d:number;h:number;yaw?:number;shape?:SolidShape;y?:number}>;
/** remove() takes the collider out of both collision worlds; calling it twice is harmless. */
export type SolidHandle=Readonly<{remove():void}>;

/**
 * Free-form per-module numbers for __game.worldStats() and capture metrics,
 * for example {trees: 84, impostors: 900}. A module that is still fetching or
 * building its assets reports loading: true; captures wait until it is false.
 */
export type WorldModuleStats=Readonly<Record<string,number|boolean|string>>;

export interface WorldModule {
  /** Once per rendered frame while the budget tier is 1 or more. */
  update(frame:WorldFrame):void;
  stats():WorldModuleStats;
  /**
   * A new budget. Tier 0 (the player chose Low) means: hide everything, stop
   * sound and remove your solids; the game disposes the module 30 s later
   * unless the tier rises again, which arrives as another setBudget().
   */
  setBudget(budget:RealismBudget):void;
  /** Free GPU resources, audio nodes and solids. The game also removes any solid the module left behind. */
  dispose():void;
}

/** What the game hands each world module factory. */
export interface WorldContext extends RealismContext {
  readonly camera:T.PerspectiveCamera;
  /** The game's audio. audio.output() is null until the player's first input unlocks sound. */
  readonly audio:AudioSystem;
  /**
   * Adds a static solid to the vehicle and walker collision worlds. The
   * walker/vehicle colliders exist on Medium and above only, because modules
   * only load there. The ped steering grid (City.obstacles) is not updated.
   */
  addSolid(spec:SolidSpec):SolidHandle;
  /** Every tree the city planted (read-only). */
  treeSites():readonly TreeSite[];
  /** True while an online session runs. */
  online():boolean;
}

export type WorldModuleFactory=(context:WorldContext)=>WorldModule;

/** __game.worldStats() (?verify). */
export type WorldStats=Readonly<{
  tier:RealismTier;
  /** Per loaded module, its stats(); a module not loaded is absent. */
  modules:Readonly<Partial<Record<WorldModuleName,WorldModuleStats>>>;
  loading:Readonly<Record<WorldModuleName,boolean>>;
  /** Static solids added through WorldContext.addSolid, by module. */
  solids:Readonly<Partial<Record<WorldModuleName,number>>>;
  /** renderer.info of the last rendered frame. */
  draws:number;triangles:number;
  /** Textures reachable from scene materials, uniforms, background, environment and shadow maps. */
  textures:number;
  /** Sum of w*h*4*1.33 over those textures (cube maps x6), in bytes. */
  textureBytes:number;
}>;
