import {WORLD_WEST, WORLD_EDGE} from '../world/campuses'
import RAPIER from '@dimforge/rapier3d-compat';
import {Euler, Quaternion, Vector3} from 'three';
import {STEP,clamp} from '../core/time';
import type {Box} from '../core/spatial';
import type {RuntimeSolid,SolidWorld} from '../world/solidWorld';
import {bodyStyles, type Vehicle} from './vehicle';
import {aircraftParts} from './aircraftModel';
import {breakaway, glance} from '../world/breakaway';

export const remasterKinds=['Courier','Wagon','Sprint','GT','Patrol'] as const;
export type RemasterKind=typeof remasterKinds[number] | 'Pickup' | 'Bus';
export interface RemasterControls{throttle:number;brake:number;steer:number;handbrake:boolean;engineAllowed?:boolean;responsive?:boolean}
export interface RemasterImpact{kind:'wall'|'traffic';velocityChange:number;other:Vehicle|null}
export interface RemasterStepState{impact:RemasterImpact|null;wall:number;traffic:number}
export interface RaisedSurface {
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  yaw?: number;
  bevel?: number;
}

export interface RemasterPhysicsOptions {
  obstacles: readonly Box[];
  groundY?: number;
  traffic?: readonly Vehicle[];
  surfaceGrip?: (x: number, z: number) => number;
  raisedSurfaces?: readonly RaisedSurface[];
  solidWorld?: SolidWorld;
  includeFlatGround?: boolean;
  streamedScene?: {
    supportsGround: (collider: RAPIER.Collider) => boolean;
    groundAt: (x: number, z: number, ceiling?: number) => number | undefined;
    collisionReady: (x: number, z: number) => boolean;
    bounds: () => { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  };
}
export type ExtraObstacle = Box & {height?: number; baseY?: number};

interface ContactSweep {
  from: RAPIER.Vector;
  velocity: RAPIER.Vector;
  targetVelocity: RAPIER.Vector;
  seconds: number;
  nx: number;
  nz: number;
  closing: number;
  other: Vehicle | null;
  ceiling: boolean;
}

interface TrafficProxy {
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  kind: string;
  sweepOrigin: RAPIER.Vector;
  velocity: RAPIER.Vector;
}

interface Profile {
  mass: number;
  length: number;
  width: number;
  wheelbase: number;
  radius: number;
  rest: number;
  spring: number;
  damping: number;
  frontWeight: number;
  acceleration: number;
  braking: number;
  steering: number;
  grip: number;
  top: number;
  drive: 'FWD' | 'RWD' | 'AWD';
}
const profiles: Record<RemasterKind, Profile> = {
  Bus: {mass: 7100, length: 8.44, width: 2.70, wheelbase: 5.1, radius: .46, rest: .25, spring: 30, damping: 3.2, frontWeight: .45, acceleration: 3.3, braking: 7.4, steering: .54, grip: .92, top: 21, drive: 'RWD'},
  Courier: {mass: 1500, length: 4.35, width: 2.02, wheelbase: 2.66, radius: .34, rest: .26, spring: 28, damping: 2.7, frontWeight: .60, acceleration: 7.1, braking: 9.4, steering: .58, grip: 1.08, top: 31, drive: 'FWD'},
  Wagon: {mass: 1850, length: 4.55, width: 2.06, wheelbase: 2.74, radius: .35, rest: .29, spring: 25, damping: 2.8, frontWeight: .56, acceleration: 6.0, braking: 8.9, steering: .53, grip: 1.03, top: 36, drive: 'AWD'},
  Pickup: {mass: 1850, length: 4.55, width: 2.06, wheelbase: 2.74, radius: .35, rest: .29, spring: 25, damping: 2.8, frontWeight: .56, acceleration: 6.0, braking: 8.9, steering: .53, grip: 1.03, top: 36, drive: 'AWD'},
  Sprint: {mass: 1360, length: 4.25, width: 1.98, wheelbase: 2.58, radius: .33, rest: .24, spring: 34, damping: 3.0, frontWeight: .51, acceleration: 9.6, braking: 10.1, steering: .64, grip: 1.19, top: 45, drive: 'RWD'},
  GT: {mass: 1480, length: 4.40, width: 2.05, wheelbase: 2.64, radius: .34, rest: .24, spring: 36, damping: 3.1, frontWeight: .48, acceleration: 10.8, braking: 10.6, steering: .62, grip: 1.25, top: 56, drive: 'RWD'},
  Patrol: {mass: 1760, length: 4.42, width: 2.04, wheelbase: 2.66, radius: .35, rest: .27, spring: 29, damping: 2.8, frontWeight: .56, acceleration: 9.4, braking: 9.7, steering: .60, grip: 1.12, top: 45, drive: 'AWD'}
};

export function nominalDriveProfile(kind: string): Readonly<Pick<Profile, 'top' | 'acceleration' | 'grip' | 'braking'>> {
  return Object.hasOwn(profiles, kind) ? profiles[kind as RemasterKind] : profiles.Courier;
}

const gravity = 9.81;
const wallHeight = 16;
const chassisRound = .065;
const fastSweepSpeed = 24;
const cabinSweepSpeed = .08;
const drivingAreaRadius = 48;
const drivingAreaMargin = 16;
// A 50-degree grade is a face to impact, even when the terrain also supports wheels.
const steepFaceUp = .65;
const reverseTop = 7;
const reverseAcceleration = 4.5;
const blend = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const trackWidth = (spec: Profile) => spec.width * .934;
const restHeight = (spec: Profile) => spec.radius + spec.rest - .035 - gravity / (4 * spec.spring);
const ramp=(v:number,lo:number,hi:number)=>clamp(v,lo,hi);
const qRotation=(yaw:number)=>({x:0,y:Math.sin(yaw*.5),z:0,w:Math.cos(yaw*.5)});
const forwardOf=(q:{x:number;y:number;z:number;w:number})=>({x:2*(q.x*q.z+q.w*q.y),y:2*(q.y*q.z-q.w*q.x),z:1-2*(q.x*q.x+q.y*q.y)});
const zeroVelocity = {x: 0, y: 0, z: 0};
let init:Promise<void>|null=null;

function rebuildBroadPhase(world: RAPIER.World) {
  world.broadPhase.free();
  world.broadPhase = new RAPIER.BroadPhase();
  world.forEachCollider(collider => collider.setTranslation(collider.translation()));
}

function cabinHull(kind: RemasterKind, spec: Profile) {
  const {width, roof, belt, front, rear, screen, deck} = bodyStyles[kind];
  const wagon = kind === 'Wagon';
  if (kind === 'Bus') {
    const ride = restHeight(spec), lower = .60, upper = 2.82;
    return RAPIER.ColliderDesc.roundCuboid(width * .48, (upper - lower) * .5 - .035, spec.length * .472, .035)
      .setTranslation(0, (upper + lower) * .5 - ride, 0);
  }
  const ride = restHeight(spec), roofWidth = width * (wagon ? .83 : .78) * .5;
  const vertices: number[] = [];
  const section = (halfWidth: number, height: number, back: number, ahead: number) => {
    for (const sign of [-1, 1]) {
      vertices.push(sign * halfWidth, height - ride, back, sign * halfWidth, height - ride, ahead);
    }
  };
  // The lower section overlaps the bumper. The upper sections follow the
  // windshield, tail glass and roof panel instead of filling the hood space.
  section(width * .455, Math.min(ride + .34, belt - .025), deck, screen);
  section(width * .455, belt, deck, screen);
  section(roofWidth, roof, rear - .065, front + .065);
  section(roofWidth * .89, roof + .06, rear, front);
  if (wagon) section(.716, roof + .141, rear + .03, front - .03);
  if (kind === 'Patrol') section(.55, roof + .2145, -.225, -.015);
  return RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices));
}

export class RemasterVehiclePhysics{
  private readonly world:RAPIER.World;
  private readonly sceneWorld = new RAPIER.World({x:0,y:0,z:0});
  private readonly sceneRoads = new Set<number>();
  private readonly sceneFixtures = new Set<RAPIER.Collider>();
  private readonly localSolids = new Map<number, RAPIER.Collider>();
  private drivingArea: {x:number; z:number; radius:number} | null = null;
  private sceneDirty = false;
  private sceneTopologyDirty = false;
  private readonly trafficBodies=new Map<Vehicle,TrafficProxy>();
  private readonly trafficByCollider=new Map<number,Vehicle>();
  private readonly trafficEuler = new Euler(0, 0, 0, 'YXZ');
  private readonly trafficRotation = new Quaternion();
  private readonly trafficNormal = new Vector3();
  private readonly obstacleHandles=new Set<number>();
  private readonly extraObstacles:RAPIER.Collider[]=[];
  private readonly runtimeSolids=new Map<RuntimeSolid,RAPIER.Collider>();
  private readonly detachRuntime:(()=>void)|undefined;
  private readonly detachBreakaway:()=>void;
  private readonly breakableSolids=new Map<string,RAPIER.Collider[]>();
  private body:RAPIER.RigidBody|null=null;
  private chassis:RAPIER.Collider|null=null;
  private cabin:RAPIER.Collider|null=null;
  private readonly contactImpulses=new Map<RAPIER.Collider,number>();
  private controller:RAPIER.DynamicRayCastVehicleController|null=null;
  private vehicle:Vehicle|null=null;
  private profile:Profile|null=null;
  private accumulator=0;
  private tracked:readonly Vehicle[]=[];
  private readonly groundY:number;
  private readonly solidWorld: SolidWorld | undefined;
  private readonly includeFlatGround: boolean;
  private readonly streamedScene: RemasterPhysicsOptions['streamedScene'];
  private readonly roadSurfaces = new Set<number>();
  private readonly terrainSurfaces = new Set<number>();
  private readonly raisedSurfaces: {x: number; z: number; halfW: number; halfL: number; height: number; inset: number; sin: number; cos: number}[] = [];
  private readonly surfaceGrip: (x: number, z: number) => number;
  private throttle = 0;
  private brake = 0;
  private handbrake = 0;
  private readonly isObstacle = (collider: RAPIER.Collider) => this.obstacleHandles.has(collider.handle);
  private readonly isRoadSurface = (collider: RAPIER.Collider) => this.roadSurfaces.has(collider.handle);
  private readonly isStaticSweepSurface = (collider: RAPIER.Collider) =>
    this.obstacleHandles.has(collider.handle) || this.terrainSurfaces.has(collider.handle);
  private readonly isCabinSweepSurface = (collider: RAPIER.Collider) =>
    this.obstacleHandles.has(collider.handle) || this.roadSurfaces.has(collider.handle);

  private constructor(options:RemasterPhysicsOptions){
    this.groundY=options.groundY??0;this.tracked=options.traffic??[];
    this.solidWorld = options.solidWorld;
    this.streamedScene = options.streamedScene;
    this.includeFlatGround = options.includeFlatGround ?? true;
    this.surfaceGrip = options.surfaceGrip ?? (() => 1);
    this.world=new RAPIER.World({x:0,y:-gravity,z:0});this.world.timestep=STEP;
    this.world.maxCcdSubsteps = 2;
    if (this.includeFlatGround) {
      const ground = this.sceneWorld.createCollider(RAPIER.ColliderDesc.cuboid(2400,.25,2400)
        .setTranslation(0,this.groundY-.25,0).setFriction(.9));
      this.sceneRoads.add(ground.handle);
    }
    for (const patch of options.raisedSurfaces ?? []) this.addRaisedSurface(patch);
    for(const b of options.obstacles)this.addObstacle(b,wallHeight);
    this.solidWorld?.install(this.sceneWorld, (collider, driveable) => {
      if (driveable) this.sceneRoads.add(collider.handle);
    });
    this.detachRuntime = this.solidWorld?.attachRuntime({
      add: solid => this.addStaticSolid(solid),
      remove: solid => this.removeStaticSolid(solid),
    });
    // The broad phase is populated by a step, even for a world of only static colliders.
    this.sceneWorld.step();
    this.detachBreakaway = breakaway.attachPhysics({setBreakableSolids: (parts, enabled) => this.setBreakableSolids(parts, enabled)});
  }

  /**
   * Break-away furniture (breakaway.ts): switch the fixed colliders centred on
   * these points off when a piece falls and back on when it is stood up. The
   * car's own copy goes with it, so the step that follows drives through.
   */
  private setBreakableSolids(parts: readonly Readonly<{x: number; y: number; z: number}>[], enabled: boolean) {
    for (const {x, y, z} of parts) {
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let found = this.breakableSolids.get(key);
      if (!found) {
        found = [];
        this.sceneWorld.collidersWithAabbIntersectingAabb({x, y, z}, {x: .02, y: .02, z: .02}, collider => {
          const t = collider.translation();
          if (!this.supportsSceneQuery(collider) && Math.abs(t.x - x) + Math.abs(t.y - y) + Math.abs(t.z - z) < .01) found!.push(collider);
          return true;
        });
        this.breakableSolids.set(key, found);
      }
      for (const collider of found) {
        collider.setEnabled(enabled);
        this.localSolids.get(collider.handle)?.setEnabled(enabled);
      }
    }
    this.refreshStreetFixtures();
  }

  /**
   * A static obstacle added after start-up (round-three world modules, through
   * SolidWorld.addRuntime). It joins the town-wide query world, so walkers and
   * sight see it, and the vehicle solver picks it up at the next area sync.
   */
  private addStaticSolid(solid: RuntimeSolid) {
    if (this.runtimeSolids.has(solid)) return;
    const shape = solid.shape === 'cylinder' ? RAPIER.ColliderDesc.cylinder(solid.h / 2, Math.max(solid.w, solid.d) / 2)
      : RAPIER.ColliderDesc.cuboid(solid.w / 2, solid.h / 2, solid.d / 2);
    const collider = this.sceneWorld.createCollider(shape.setTranslation(solid.x, solid.y, solid.z)
      .setRotation(qRotation(solid.yaw)).setFriction(.32).setRestitution(.10));
    this.runtimeSolids.set(solid, collider);
    this.sceneTopologyDirty = true;
    this.refreshStreetFixtures();
  }

  private removeStaticSolid(solid: RuntimeSolid) {
    const collider = this.runtimeSolids.get(solid);
    if (!collider) return;
    this.runtimeSolids.delete(solid);
    const local = this.localSolids.get(collider.handle);
    if (local) {
      this.localSolids.delete(collider.handle);
      this.obstacleHandles.delete(local.handle);
      this.world.removeCollider(local, false);
    }
    this.sceneWorld.removeCollider(collider, false);
    this.sceneTopologyDirty = true;
    this.refreshStreetFixtures();
  }

  get queryWorld() { return this.sceneWorld; }
  readonly supportsSceneQuery = (collider: RAPIER.Collider) => this.sceneRoads.has(collider.handle) ||
    this.streamedScene?.supportsGround(collider) === true;

  /** Publishing a tile refreshes walker queries and invalidates copied driving-area colliders. */
  refreshStreamedScene() {
    if (!this.streamedScene) return;
    this.sceneDirty = true;
    this.sceneTopologyDirty = true;
    this.refreshScene();
  }

  private addObstacle(box:ExtraObstacle,height:number){
    if(!(box.w>0&&box.d>0&&height>0))return null;
    const half=height*.5;
    return this.sceneWorld.createCollider(RAPIER.ColliderDesc.cuboid(box.w*.5,half,box.d*.5)
      .setTranslation(box.x,(box.baseY??this.groundY)+half,box.z).setFriction(.32).setRestitution(.10));
  }

  /** Replace only the removable festival blockers, keeping the permanent town colliders. */
  setExtraObstacles(boxes:readonly ExtraObstacle[]){
    this.sceneTopologyDirty ||= Boolean(this.extraObstacles.length || boxes.length);
    for (const collider of this.extraObstacles) this.sceneWorld.removeCollider(collider,false);
    this.extraObstacles.length=0;
    for(const box of boxes){
      const collider=this.addObstacle(box,box.height??wallHeight);
      if(collider)this.extraObstacles.push(collider);
    }
    this.refreshStreetFixtures();
  }

  /** A fixed-world furnishing can change pose after an explicit interaction. */
  addStreetFixture(size: RAPIER.Vector, position: RAPIER.Vector, rotation: RAPIER.Rotation, round = false) {
    const shape = round ? RAPIER.ColliderDesc.cylinder(size.y / 2, size.x / 2)
      : RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2);
    const collider = this.sceneWorld.createCollider(shape.setTranslation(position.x, position.y, position.z)
      .setRotation(rotation).setFriction(.32).setRestitution(.10));
    this.sceneFixtures.add(collider);
    return collider;
  }

  removeStreetFixture(collider: RAPIER.Collider) {
    if (!this.sceneFixtures.delete(collider)) return;
    this.sceneWorld.removeCollider(collider, false);
    this.sceneTopologyDirty = true;
    this.sceneDirty = true;
  }

  refreshStreetFixtures() {
    this.sceneDirty = true;
    if (!this.body) this.refreshScene();
  }

  private refreshScene() {
    if (!this.sceneDirty) return;
    this.sceneDirty = false;
    if (this.streamedScene && this.sceneTopologyDirty) {
      // Rapier 0.19.3 may keep an invalid BVH index when removing tiles
      // strands one fixed collider. Rebuild only the query broad phase after
      // topology changes. The collision meshes and vehicle world stay intact.
      rebuildBroadPhase(this.sceneWorld);
    }
    this.sceneTopologyDirty = false;
    this.sceneWorld.step();
    this.drivingArea = null;
    for (const source of this.sceneFixtures) {
      const local = this.localSolids.get(source.handle);
      if (!local) continue;
      local.setTranslation(source.translation());
      local.setRotation(source.rotation());
    }
  }

  /** Keep the town-wide query tree for sight and walking. The vehicle solver
   * only steps fixed colliders within reach, with space to prefetch the next area. */
  private syncDrivingArea(x: number, z: number, vx: number, vz: number) {
    this.refreshScene();
    const travel = Math.max(Math.abs(vx), Math.abs(vz)) * STEP;
    const area = this.drivingArea;
    if (area && Math.max(Math.abs(area.x - x), Math.abs(area.z - z)) + travel <= area.radius - drivingAreaMargin) return false;
    const radius = drivingAreaRadius + travel;
    this.drivingArea = {x,z,radius};
    // Cover all elevations. Bridge decks, ravines, and stacked surfaces can share a tile.
    const retained = new Set<number>();
    const sources: RAPIER.Collider[] = [];
    this.sceneWorld.collidersWithAabbIntersectingAabb({x,y:0,z}, {x:radius,y:10000,z:radius}, source => {
      retained.add(source.handle);
      if (!this.localSolids.has(source.handle)) sources.push(source);
      return true;
    });
    for (const source of sources) {
      const {x,y,z} = source.translation();
      const desc = new RAPIER.ColliderDesc(source.shape).setTranslation(x,y,z).setRotation(source.rotation())
        .setFriction(source.friction()).setRestitution(source.restitution());
      const local = this.world.createCollider(desc);
      if (!source.isEnabled()) local.setEnabled(false);
      this.localSolids.set(source.handle, local);
      if (this.supportsSceneQuery(source)) {
        this.roadSurfaces.add(local.handle);
        if (local.shapeType() === RAPIER.ShapeType.TriMesh) this.terrainSurfaces.add(local.handle);
      } else this.obstacleHandles.add(local.handle);
    }
    for (const [handle, local] of this.localSolids) {
      if (retained.has(handle)) continue;
      this.localSolids.delete(handle);
      this.obstacleHandles.delete(local.handle);
      this.roadSurfaces.delete(local.handle);
      this.terrainSurfaces.delete(local.handle);
      this.world.removeCollider(local,false);
    }
    return true;
  }

  private addRaisedSurface({x, z, width, length, height, yaw = 0, bevel = .35}: RaisedSurface) {
    if (width <= 0 || length <= 0 || height <= 0) return;
    const halfW = width / 2, halfL = length / 2;
    const inset = ramp(bevel, 0, Math.min(halfW, halfL) * .8);
    const vertices: number[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      vertices.push(sx * halfW, -.12, sz * halfL);
      vertices.push(sx * halfW, 0, sz * halfL);
      vertices.push(sx * (halfW - inset), height, sz * (halfL - inset));
    }
    const surface = RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices));
    if (!surface) return;
    const collider = this.sceneWorld.createCollider(surface
      .setTranslation(x, this.groundY, z).setRotation(qRotation(yaw)).setFriction(.82));
    this.sceneRoads.add(collider.handle);
    this.raisedSurfaces.push({x, z, halfW, halfL, height, inset, sin: Math.sin(yaw), cos: Math.cos(yaw)});
  }

  private surfaceHeight(x: number, z: number, ceiling?: number) {
    const streamed = this.streamedScene?.groundAt(x, z, ceiling) ??
      (ceiling === undefined ? undefined : this.streamedScene?.groundAt(x, z));
    if (streamed !== undefined) return streamed;
    let height = this.includeFlatGround ? this.groundY : -Infinity;
    for (const patch of this.raisedSurfaces) {
      const dx = x - patch.x, dz = z - patch.z;
      const localX = dx * patch.cos - dz * patch.sin;
      const localZ = dx * patch.sin + dz * patch.cos;
      const edge = Math.min(patch.halfW - Math.abs(localX), patch.halfL - Math.abs(localZ));
      if (edge >= 0) {
        const elevation = patch.height * (patch.inset > 0 ? ramp(edge / patch.inset, 0, 1) : 1);
        height = Math.max(height, this.groundY + elevation);
      }
    }
    height = this.solidWorld?.height(x, z, height) ?? height;
    return Number.isFinite(height) ? height : this.groundY;
  }

  static async boot(options:RemasterPhysicsOptions){
    init??=RAPIER.init();
    await init;
    return new RemasterVehiclePhysics(options);
  }

  static supports(kind:string):kind is RemasterKind{
    return Object.hasOwn(profiles,kind);
  }

  get kind():RemasterKind|''{return this.vehicle&&RemasterVehiclePhysics.supports(this.vehicle.kind)?this.vehicle.kind:''}
  get mounted(){return this.vehicle!==null}
  get attached(){return this.vehicle}
  get grounded(){let n=0;if(this.controller)for(let i=0;i<this.controller.numWheels();i++)n+=this.controller.wheelIsInContact(i)?1:0;return n}

  mount(vehicle:Vehicle){
    if(!RemasterVehiclePhysics.supports(vehicle.kind))return false;
    if(this.vehicle===vehicle&&this.body)return true;
    if(this.streamedScene&&!this.streamedScene.collisionReady(vehicle.x,vehicle.z))return false;
    this.detach();
    const drivingAreaChanged = this.syncDrivingArea(vehicle.x,vehicle.z,vehicle.vx,vehicle.vz);
    // A streamed remount may follow a flight over an otherwise lone apron
    // collider. Initialize the solver broad phase before reattaching the body.
    if (this.streamedScene) rebuildBroadPhase(this.world);
    if (drivingAreaChanged || this.streamedScene) this.world.step();
    const spec = this.profile = profiles[vehicle.kind];
    const center = {x: 0, y: .05, z: spec.wheelbase * (spec.frontWeight - .5)};
    // A body-shell inertia keeps the centre of mass tunable independently of
    // the collision shape. The dense parts of a car sit inside its bumpers.
    const inertia = {x: spec.mass * 1.15, y: spec.mass * 1.38, z: spec.mass * .39};
    const body = this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(vehicle.x, this.surfaceHeight(vehicle.x, vehicle.z, vehicle.bodyHeight + .74) + restHeight(spec), vehicle.z)
      .setRotation(qRotation(vehicle.yaw)).setCcdEnabled(true).setCanSleep(false)
      .setAngularDamping(1.22).setLinearDamping(.018)
      .setAdditionalMassProperties(spec.mass, center, inertia, qRotation(0)));
    if (vehicle.vx || vehicle.vz) body.setLinvel({x: vehicle.vx, y: 0, z: vehicle.vz}, true);
    this.chassis = this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(spec.width / 2 - chassisRound, .25, spec.length / 2 - chassisRound, chassisRound)
      .setTranslation(0, .11, 0).setMass(0).setFriction(.20).setRestitution(.08), body);
    const cabin = cabinHull(vehicle.kind, spec);
    if (cabin) this.cabin = this.world.createCollider(cabin.setMass(0).setFriction(.20).setRestitution(.08), body);
    body.recomputeMassPropertiesFromColliders();
    const controller = this.controller = this.world.createVehicleController(body);
    controller.indexUpAxis = 1;
    controller.setIndexForwardAxis = 2;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const axle = i < 2 ? 1 : -1;
      const preload = gravity * (i < 2 ? spec.frontWeight : 1 - spec.frontWeight) / (2 * spec.spring);
      const rest = restHeight(spec) + .035 - spec.radius + preload;
      controller.addWheel({x: side * trackWidth(spec) * .5, y: .035, z: axle * spec.wheelbase * .5},
        {x: 0, y: -1, z: 0}, {x: -1, y: 0, z: 0}, rest, spec.radius);
      controller.setWheelSuspensionStiffness(i, spec.spring);
      controller.setWheelSuspensionCompression(i, spec.damping);
      controller.setWheelSuspensionRelaxation(i, spec.damping * 1.32);
      controller.setWheelMaxSuspensionTravel(i, .18);
      controller.setWheelMaxSuspensionForce(i, spec.mass * gravity * .68);
      controller.setWheelFrictionSlip(i, spec.grip);
      controller.setWheelSideFrictionStiffness(i, .8);
    }
    this.vehicle = vehicle;
    this.accumulator = this.throttle = this.brake = this.handbrake = 0;
    vehicle.resetRideMotion?.();
    vehicle.active = true;
    this.sync();
    return true;
  }

  detach(){
    if(!this.vehicle||!this.body)return;
    if(this.chassis)this.sync();
    if(this.controller)this.world.removeVehicleController(this.controller);
    this.world.removeRigidBody(this.body);
    this.vehicle.resetRideMotion?.();
    this.controller=null;this.chassis=null;this.cabin=null;this.body=null;this.vehicle=null;this.profile=null;this.accumulator=0;
  }

  place(x:number,z:number,yaw:number){
    if (!this.body || !this.profile) return;
    if (this.streamedScene && !this.streamedScene.collisionReady(x,z)) return;
    // A teleport (mission reset, restored save) stands knocked furniture back up.
    if (this.vehicle && Math.hypot(x - this.vehicle.x, z - this.vehicle.z) > 30) breakaway.restoreAll();
    if (this.syncDrivingArea(x,z,0,0)) {
      // Populate the new area's query tree without integrating the chassis at its old pose.
      this.body.setEnabled(false);
      this.world.step();
      this.body.setEnabled(true);
    }
    this.body.setTranslation({x, y: this.surfaceHeight(x, z) + restHeight(this.profile), z}, true);
    this.body.setRotation(qRotation(yaw), true);
    this.body.setLinvel({x: 0, y: 0, z: 0}, true);
    this.body.setAngvel({x: 0, y: 0, z: 0}, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    this.throttle = this.brake = this.handbrake = 0;
    if (this.vehicle) {
      this.vehicle.resetRideMotion?.();
      this.sync();
    }
  }

  track(vehicles:readonly Vehicle[]){this.tracked=vehicles}

  slow(factor:number){
    if(!this.body)return;
    const v=this.body.linvel();this.body.setLinvel({x:v.x*factor,y:v.y,z:v.z*factor},true);this.sync();
  }

  patrolDeflect(direction:number){
    if(!this.body)return;
    const spin=this.body.angvel();
    this.body.setAngvel({x:spin.x,y:ramp(spin.y+Math.sign(direction)*.9,-1.5,1.5),z:spin.z},true);
    this.slow(.85);
  }

  step(dt:number,controls:RemasterControls,wet=0):RemasterStepState{
    const result: RemasterStepState = {impact: null, wall: 0, traffic: 0};
    if (!this.vehicle || !this.body) return result;
    this.accumulator += ramp(dt, 0, .2);
    let damageImpact = 0;
    let stepped = false;
    while (this.accumulator + 1e-9 >= STEP) {
      const v = this.vehicle;
      if (this.streamedScene) {
        const x = v.x + v.vx * STEP, z = v.z + v.vz * STEP;
        if (!this.streamedScene.collisionReady(v.x, v.z) || !this.streamedScene.collisionReady(x, z) ||
            ((x !== v.x || z !== v.z) && this.streamedScene.groundAt(x, z, v.bodyHeight + 4) === undefined)) {
          this.slow(0);
          this.accumulator=0;
          break;
        }
      }
      const hit = this.advance(STEP, controls, ramp(wet, 0, 1));
      if (hit.impact && hit.impact.velocityChange > (result.impact?.velocityChange ?? 0)) result.impact = hit.impact;
      result.wall = Math.max(result.wall, hit.wall);
      result.traffic = Math.max(result.traffic, hit.traffic);
      damageImpact = Math.max(damageImpact, this.vehicle.impact);
      this.accumulator = Math.max(0, this.accumulator - STEP);
      stepped = true;
    }
    if (stepped) this.vehicle.impact = damageImpact;
    return result;
  }

  dispose(){
    this.detachRuntime?.();
    this.detachBreakaway();
    this.runtimeSolids.clear();
    this.detach();
    for(const entry of this.trafficBodies.values())this.world.removeRigidBody(entry.body);
    this.trafficBodies.clear();this.trafficByCollider.clear();
    this.world.free();
    this.sceneWorld.free();
  }

  private sync() {
    const v = this.vehicle!, body = this.body!, spec = this.profile!;
    const q = body.rotation(), vel = body.linvel(), f = forwardOf(q), pos = body.translation();
    v.x = pos.x;
    v.z = pos.z;
    v.yaw = Math.atan2(f.x, f.z);
    v.vx = vel.x;
    v.vz = vel.z;
    v.speed = vel.x * Math.sin(v.yaw) + vel.z * Math.cos(v.yaw);
    v.bodyHeight = pos.y - this.groundY - restHeight(spec);
    v.pitch = Math.asin(ramp(-f.y, -1, 1));
    v.roll = Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z));
  }

  private advance(dt: number, controls: RemasterControls, wet: number): RemasterStepState {
    const v = this.vehicle!, spec = this.profile!, body = this.body!, controller = this.controller!, chassis = this.chassis!;
    this.syncDrivingArea(v.x,v.z,v.vx,v.vz);
    this.syncTraffic(v);
    // Thin furniture ahead falls before the step instead of holding the car; the hit costs some speed.
    const keep = breakaway.strike({x: v.x, z: v.z, yaw: v.yaw, vx: v.vx, vz: v.vz, halfWidth: spec.width / 2, halfLength: spec.length / 2}, dt);
    if (keep < 1) { const lv = body.linvel(); body.setLinvel({x: lv.x * keep, y: lv.y, z: lv.z * keep}, true); this.sync(); }
    v.impact = 0;
    v.cooldown = Math.max(0, v.cooldown - dt);
    const vel = body.linvel(), yaw = v.yaw, sx = Math.sin(yaw), cz = Math.cos(yaw);
    const signed = vel.x * sx + vel.z * cz;
    const speed = Math.abs(signed);
    const gasInput = ramp(controls.throttle, 0, 1);
    const brakeInput = ramp(controls.brake, 0, 1);
    const responsive=controls.responsive??!!this.streamedScene;
    const throttleResponse=gasInput>this.throttle?(responsive?18:9):(responsive?31:20);
    this.throttle += (Math.max(0, gasInput - brakeInput) - this.throttle) * blend(throttleResponse, dt);
    this.brake += (brakeInput - this.brake) * blend(responsive?32:19, dt);
    this.handbrake += (+controls.handbrake - this.handbrake) * blend(controls.handbrake ? 18 : 9, dt);

    const engineAllowed = controls.engineAllowed !== false;
    const reverse = engineAllowed && gasInput < .05 && brakeInput > .05 && signed < .38 && !controls.handbrake;
    v.reverseDrive = reverse;
    const service = reverse ? 0 : Math.max(this.brake, signed < -.35 ? this.throttle : 0);
    v.braking = service > .06 || this.handbrake > .13;
    const condition = ramp(1 - v.damage / 110, 0, 1);
    const limit = spec.top * (.36 + .64 * condition);
    v.steer += (ramp(controls.steer, -1, 1) - v.steer) * blend(speed < 8 ? (responsive?25:14) : (responsive?16:10), dt);
    const steering = -v.steer * spec.steering / (1 + .82 * (speed / 13) ** 1.3);
    const steeringTangent = Math.tan(steering);
    const speedRatio = speed / limit;
    const power = (1 - .49 * ramp(speedRatio, 0, 1)) * ramp((1 - speedRatio) / .14, 0, 1);
    const driven = spec.drive === 'AWD' ? 4 : 2;
    const thrust = v.damage >= 100 || !engineAllowed ? 0 : reverse
      ? -spec.mass * reverseAcceleration * this.brake * ramp((reverseTop - speed) / .45, 0, 1) / driven
      : spec.mass * spec.acceleration * (.34 + .66 * condition) * power * this.throttle * (brakeInput > .05 || (signed < -.35) ? 0 : 1) / driven;

    const groundLoad = spec.mass * gravity;
    const frontLoad = (controller.wheelSuspensionForce(0) ?? 0) + (controller.wheelSuspensionForce(1) ?? 0);
    const brakeBias = ramp(.43 + .32 * (frontLoad / groundLoad), .60, .72);
    const lateralSpeed = vel.x * cz - vel.z * sx;
    const slip = Math.atan2(Math.abs(lateralSpeed), speed + 1);
    const wetGrip = 1 - wet * .26;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      const side = i % 2 === 0 ? -1 : 1;
      const powered = spec.drive === 'AWD' || (spec.drive === 'FWD') === front;
      const normal = controller.wheelSuspensionForce(i) || groundLoad * (front ? spec.frontWeight : 1 - spec.frontWeight) * .5;
      const loadFactor = ramp(normal / (groundLoad * .25), .4, 2);
      const wx = side * trackWidth(spec) * .5, wz = (front ? 1 : -1) * spec.wheelbase * .5;
      const surface = this.surfaceGrip(v.x + wx * cz + wz * sx, v.z - wx * sx + wz * cz);
      const rearLock = front ? 0 : this.handbrake;
      const tireGrip = spec.grip * wetGrip * surface * (1.12 - .12 * loadFactor);
      const steer = front ? Math.atan(steeringTangent / (1 - wx * steeringTangent / spec.wheelbase)) : 0;
      const brakeDemand = service * spec.mass * spec.braking * (front ? brakeBias : 1 - brakeBias) * .5;
      const handbrakeDemand = rearLock * normal * tireGrip * .99;
      const engine = powered && rearLock < .38 ? ramp(thrust, -normal * tireGrip * 1.35, normal * tireGrip * 1.35) * (1 - rearLock) : 0;
      const brakes = Math.min(brakeDemand, normal * tireGrip) + handbrakeDemand;
      controller.setWheelSteering(i, steer);
      controller.setWheelEngineForce(i, engine);
      controller.setWheelBrake(i, brakes * dt);
      controller.setWheelFrictionSlip(i, tireGrip * (1 - rearLock * .65) * (1 - .11 * ramp((slip - .10) / .42, 0, 1)));
      controller.setWheelSideFrictionStiffness(i, (.89 - rearLock * .54) * (1 - wet * .20) * surface);
    }
    controller.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.isRoadSurface);
    // Rapier applies side friction close to the centre of mass to keep raycast
    // vehicles upright. A reduced roll moment from the measured contact impulse
    // restores suspension load transfer without applying a second side force.
    let rollImpulse = 0;
    for (let i = 0; i < 4; i++) {
      const angle = controller.wheelSteering(i) ?? 0;
      rollImpulse += (controller.wheelForwardImpulse(i) ?? 0) * Math.sin(angle)
        - (controller.wheelSideImpulse(i) ?? 0) * Math.cos(angle);
    }
    body.applyTorqueImpulse({x: sx * rollImpulse * .20, y: 0, z: cz * rollImpulse * .20}, true);
    const live = body.linvel(), liveSpeed = Math.hypot(live.x, live.z);
    if (liveSpeed > .012) {
      const resistance = Math.min(liveSpeed, dt * (.18 + .0011 * liveSpeed * liveSpeed));
      body.applyImpulse({x: -live.x / liveSpeed * spec.mass * resistance, y: 0, z: -live.z / liveSpeed * spec.mass * resistance}, true);
    }

    const velocity = liveSpeed > .012 ? body.linvel() : live;
    const chassisSweep = liveSpeed >= fastSweepSpeed ? this.sweepWall(body, chassis, velocity, dt) : null;
    const cabinSweep = this.cabin && liveSpeed >= cabinSweepSpeed
      ? this.sweepWall(body, this.cabin, velocity, chassisSweep?.seconds ?? dt, true) : null;
    const wallSweep = cabinSweep ?? chassisSweep;
    const sweep = this.sweepMovingTraffic(body, chassis, velocity, wallSweep?.seconds ?? dt) ?? wallSweep;
    const approach = velocity.x * sx + velocity.z * cz;
    this.world.step();
    this.measure(v, chassis, sweep, dt);
    this.sync();
    this.glancePoles(v, spec, body, chassis, approach, dt);
    const bounds = this.streamedScene?.bounds();
    const x = ramp(v.x, bounds?.minX ?? WORLD_WEST, bounds?.maxX ?? WORLD_EDGE);
    const z = ramp(v.z, bounds?.minZ ?? -1980, bounds?.maxZ ?? 1980);
    if (x !== v.x || z !== v.z) {
      body.setTranslation({x, y: body.translation().y, z}, true);
      body.setLinvel({x: x === v.x ? v.vx : 0, y: body.linvel().y, z: z === v.z ? v.vz : 0}, true);
      this.sync();
    }
    v.odometer += Math.hypot(v.vx, v.vz) * dt;
    if (v.wheelMotion) {
      for (let i = 0; i < 4; i++) {
        const wheel = v.wheelMotion[i];
        wheel.lastTravel = wheel.travel;
        wheel.lastAngle = wheel.angle;
        wheel.lastSpin = wheel.spin;
        const restingLength = restHeight(spec) + .035 - spec.radius;
        const compression = restingLength - (controller.wheelSuspensionLength(i) ?? restingLength);
        wheel.travel += (compression - wheel.travel) * blend(24, dt);
        wheel.angle = controller.wheelSteering(i) ?? 0;
        wheel.spin = (controller.wheelRotation(i) ?? 0) % (2 * Math.PI);
      }
    }
    return {impact: this.lastImpact, wall: this.lastWall, traffic: this.lastTraffic};
  }

  /** Heavy round poles (signal masts, lamp and utility poles, trunks) met off centre turn the car aside: breakaway.ts glance(). */
  private glancePoles(v: Vehicle, spec: Profile, body: RAPIER.RigidBody, chassis: RAPIER.Collider, approach: number, dt: number) {
    let turned = false;
    this.world.contactPairsWith(chassis, other => {
      if (turned || !this.obstacleHandles.has(other.handle) || other.shapeType() !== RAPIER.ShapeType.Cylinder) return;
      const p = other.translation(), lv = body.linvel(), spin = body.angvel();
      const turn = glance({x: v.x, z: v.z, yaw: v.yaw, vx: lv.x, vz: lv.z, halfWidth: spec.width / 2, halfLength: spec.length / 2},
        p.x, p.z, (other.shape as RAPIER.Cylinder).radius, spin.y, approach, dt);
      if (!turn) return;
      body.setLinvel({x: turn.vx, y: lv.y, z: turn.vz}, true);
      body.setAngvel({x: spin.x, y: turn.spin, z: spin.z}, true);
      turned = true;
    });
    if (turned) this.sync();
  }

  private lastImpact:RemasterImpact|null=null;
  private lastWall=0;
  private lastTraffic=0;

  private sweepWall(body: RAPIER.RigidBody, chassis: RAPIER.Collider, velocity: RAPIER.Vector, dt: number, cabin = false): ContactSweep | null {
    const position = chassis.translation(), rotation = chassis.rotation(), shape = chassis.shape;
    const hit = this.world.castShape(position, rotation, velocity, shape,
      .006, dt, false, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, chassis, body,
      cabin ? this.isCabinSweepSurface : this.isStaticSweepSurface);
    if (!hit) return null;
    const terrain = this.terrainSurfaces.has(hit.collider.handle);
    const contact = this.contactSweep(body, velocity, zeroVelocity, hit, hit.normal1, null, terrain ? steepFaceUp : undefined, cabin);
    if (contact || !terrain) return contact;
    // Contact with a rolling surface must not hide a fence or a thin wall just beyond it.
    const wall = this.world.castShape(position, rotation, velocity, shape,
      .006, dt, false, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, chassis, body, this.isObstacle);
    return wall && this.contactSweep(body, velocity, zeroVelocity, wall, wall.normal1, null, undefined, cabin);
  }

  private contactSweep(body: RAPIER.RigidBody, velocity: RAPIER.Vector, targetVelocity: RAPIER.Vector,
    hit: RAPIER.ShapeCastHit, normal: RAPIER.Vector, other: Vehicle | null, maxNormalUp = .55, cabin = false): ContactSweep | null {
    const ceiling = cabin && normal.y < -maxNormalUp;
    if (!ceiling && (hit.time_of_impact <= 0 || Math.abs(normal.y) > maxNormalUp)) return null;
    const horizontal = Math.hypot(normal.x, normal.z);
    if (!(horizontal > .1)) return null;
    const nx = normal.x / horizontal, nz = normal.z / horizontal;
    const closing = -((velocity.x - targetVelocity.x) * nx + (velocity.z - targetVelocity.z) * nz);
    if (closing < (ceiling ? cabinSweepSpeed : 4)) return null;
    return {from: body.translation(), velocity, targetVelocity, seconds: hit.time_of_impact, nx, nz, closing, other, ceiling};
  }

  /** Test fast pairs in relative motion because traffic bodies follow a kinematic road path. */
  private sweepMovingTraffic(body: RAPIER.RigidBody, chassis: RAPIER.Collider, velocity: RAPIER.Vector, seconds: number) {
    if (!this.trafficBodies.size) return null;
    let start: RAPIER.Vector | null = null;
    let earliest: ContactSweep | null = null;
    for (const [other, proxy] of this.trafficBodies) {
      const dx = velocity.x - proxy.velocity.x, dz = velocity.z - proxy.velocity.z;
      if (dx * dx + dz * dz < fastSweepSpeed * fastSweepSpeed) continue;
      start ??= body.translation();
      const position = proxy.sweepOrigin;
      // The enclosing reach covers both full hulls plus the relative travel this tick.
      const reach = other.kind === 'Plane' ? 8.1 : other.kind === 'Bus' ? 7.2 : 5.3;
      if (Math.abs(position.x - start.x) > reach + Math.abs(dx) * seconds ||
          Math.abs(position.z - start.z) > reach + Math.abs(dz) * seconds) continue;
      for (const collider of proxy.colliders) {
        const rotation = collider.rotation();
        const origin = other.kind === 'Plane' ? collider.translation() : position;
        const hit = chassis.castShape(velocity, collider.shape, origin, rotation, proxy.velocity, .006, seconds, false);
        if (!hit) continue;
        // Pair queries return the second normal in collider-local space.
        const {x, y, z} = hit.normal2;
        let normal: RAPIER.Vector;
        if (rotation.x === 0 && rotation.z === 0) {
          const cos = 1 - 2 * rotation.y * rotation.y, sin = 2 * rotation.y * rotation.w;
          normal = {x: x * cos + z * sin, y, z: z * cos - x * sin};
        } else {
          this.trafficRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);
          normal = this.trafficNormal.set(x, y, z).applyQuaternion(this.trafficRotation);
        }
        const sweep = this.contactSweep(body, velocity, proxy.velocity, hit, normal, other);
        if (sweep) {
          earliest = sweep;
          seconds = sweep.seconds;
        }
      }
    }
    return earliest;
  }

  /** Keep a swept contact effective even if a CCD clamp did not leave a full contact impulse. */
  private resolveSweep(body: RAPIER.RigidBody, sweep: ContactSweep, dt: number) {
    const {from, velocity, targetVelocity, seconds, nx, nz, closing} = sweep;
    const position = body.translation();
    const remaining = dt - seconds;
    const gap = (position.x - from.x - velocity.x * seconds - targetVelocity.x * remaining) * nx +
      (position.z - from.z - velocity.z * seconds - targetVelocity.z * remaining) * nz;
    if (gap > .065) return 0;
    // A grounded car cannot borrow clearance by being squeezed into the road.
    // Keep the normal suspension height when an underside edge pushes it down.
    const underCeiling = sweep.ceiling && this.grounded >= 2;
    const height = underCeiling ? Math.max(position.y, from.y + Math.min(0, velocity.y) * dt) : position.y;
    const correction = gap < (underCeiling ? 0 : -.018) ? .012 - gap : 0;
    if (correction || height !== position.y) {
      body.setTranslation({x: position.x + nx * correction, y: height, z: position.z + nz * correction}, true);
      this.world.propagateModifiedBodyPositionsToColliders();
    }
    const live = body.linvel();
    const y = underCeiling ? Math.max(live.y, velocity.y) : live.y;
    if (y !== live.y) {
      const spin = body.angvel();
      body.setAngvel({x: spin.x * .25, y: spin.y, z: spin.z * .25}, true);
    }
    const inward = -((live.x - targetVelocity.x) * nx + (live.z - targetVelocity.z) * nz);
    if (inward <= (underCeiling ? .025 : .8)) {
      if (y !== live.y) body.setLinvel({x: live.x, y, z: live.z}, true);
      return correction ? closing : 0;
    }
    const change = inward + Math.min(4, closing * .075);
    body.setLinvel({x: live.x + nx * change, y, z: live.z + nz * change}, true);
    return Math.max(closing, change);
  }

  private syncTraffic(mounted: Vehicle) {
    let shifted = false;
    for (const v of this.tracked) {
      const nearby = v !== mounted && v.active && Math.abs(v.x - mounted.x) < 80 && Math.abs(v.z - mounted.z) < 80;
      let entry = this.trafficBodies.get(v);
      if (entry && (!nearby || entry.kind !== v.kind)) {
        this.trafficBodies.delete(v);
        for (const collider of entry.colliders) this.trafficByCollider.delete(collider.handle);
        this.world.removeRigidBody(entry.body);
        entry = undefined;
      }
      if (!nearby) continue;
      const bike = v.kind === 'Bike';
      const bus = v.kind === 'Bus';
      const plane = v.kind === 'Plane';
      const spec = profiles[RemasterVehiclePhysics.supports(v.kind) ? v.kind : 'Courier'];
      const height = plane || v.airborne ? v.bodyHeight : this.surfaceHeight(v.x, v.z, v.bodyHeight + .74);
      const pos = {x: v.x, y: height + (plane ? 0 : bike ? .55 : bus ? 1.5 : .82), z: v.z};
      const rotation = v.airborne ? this.trafficRotation.setFromEuler(this.trafficEuler.set(v.pitch, v.yaw, v.roll)) : qRotation(v.yaw);
      if (!entry) {
        const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(pos.x, pos.y, pos.z).setRotation(rotation));
        const colliders = plane ? aircraftParts.map(part => this.world.createCollider(
          new RAPIER.ColliderDesc(part.shape).setTranslation(part.x, part.y, part.z).setFriction(.30), body)) :
          [this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(
            bike ? .33 : spec.width / 2 - .06, bike ? .48 : bus ? 1.32 : .58, bike ? .93 : spec.length / 2 - .06, .06).setFriction(.30), body)];
        entry = {body, colliders, kind: v.kind, sweepOrigin: body.translation(), velocity: {...zeroVelocity}};
        this.trafficBodies.set(v, entry);
        for (const collider of colliders) this.trafficByCollider.set(collider.handle, v);
      } else {
        // Sweep from this tick's pose before the next kinematic translation takes effect.
        const old = entry.body.translation();
        entry.sweepOrigin = old;
        const dx = pos.x - old.x, dy = pos.y - old.y, dz = pos.z - old.z;
        const velocity = entry.velocity;
        // A pooled car can respawn abruptly. Avoid sweeping its collider across town.
        if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || Math.abs(dy) > 2.5) {
          entry.body.setTranslation(pos, false);
          entry.body.setRotation(rotation, false);
          entry.sweepOrigin = entry.body.translation();
          velocity.x = velocity.y = velocity.z = 0;
          shifted = true;
        } else {
          velocity.x = dx / STEP;
          velocity.y = dy / STEP;
          velocity.z = dz / STEP;
        }
      }
      entry.body.setNextKinematicTranslation(pos);
      entry.body.setNextKinematicRotation(rotation);
    }
    if (shifted) this.world.propagateModifiedBodyPositionsToColliders();
  }

  private slowTraffic(v: Vehicle) {
    v.speed *= .62;
    v.vx *= .62;
    v.vz *= .62;
  }

  private measure(v:Vehicle,chassis:RAPIER.Collider, sweep: ContactSweep | null, dt: number){
    let best:RemasterImpact|null=null,bestChange=0,wall=0,traffic=0,sweptTrafficMeasured=false;
    const impulses = this.contactImpulses;
    const collect = (hull: RAPIER.Collider) => this.world.contactPairsWith(hull, other => {
      const terrain=this.terrainSurfaces.has(other.handle);
      if(!terrain&&!this.obstacleHandles.has(other.handle)&&!this.trafficByCollider.has(other.handle))return;
      let impulse=0;
      this.world.contactPair(hull,other,m=>{
        if(terrain&&Math.abs(m.normal().y)>steepFaceUp)return;
        for(let i=0;i<m.numContacts();i++)impulse+=Math.max(0,m.contactImpulse(i))
      });
      if (impulse > 0) impulses.set(other, (impulses.get(other) ?? 0) + impulse);
    });
    collect(chassis);
    if (this.cabin) collect(this.cabin);
    for (const [other, impulse] of impulses) {
      const otherVehicle=this.trafficByCollider.get(other.handle);
      const change=impulse/this.profile!.mass;
      if(change<1.2)continue;
      if(!otherVehicle){wall=Math.max(wall,change);if(change>bestChange){best={kind:'wall',velocityChange:change,other:null};bestChange=change}}
      else {
        traffic=Math.max(traffic,change);
        if(change>bestChange){best={kind:'traffic',velocityChange:change,other:otherVehicle};bestChange=change}
        if (sweep?.other === otherVehicle) sweptTrafficMeasured = true;
        this.slowTraffic(otherVehicle);
      }
    }
    impulses.clear();
    if (sweep) {
      const correction = this.resolveSweep(this.body!, sweep, dt);
      const other = sweep.other;
      if (other) {
        traffic = Math.max(traffic, correction);
        if (correction > 1.2 && !sweptTrafficMeasured) this.slowTraffic(other);
      } else wall = Math.max(wall, correction);
      if (correction > bestChange) best = {kind:other?'traffic':'wall',velocityChange:correction,other};
    }
    const impact=best as RemasterImpact|null;
    this.lastImpact=impact;this.lastWall=wall;this.lastTraffic=traffic;
    if(impact)v.crash(impact.velocityChange);
  }
}
