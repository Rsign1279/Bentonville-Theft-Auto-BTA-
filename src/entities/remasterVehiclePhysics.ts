import {WORLD_WEST, WORLD_EDGE} from '../world/campuses'
import RAPIER from '@dimforge/rapier3d-compat';
import {STEP,clamp} from '../core/time';
import type {Box} from '../core/spatial';
import type {Vehicle} from './vehicle';

export const remasterKinds=['Courier','Wagon','Sprint','GT','Patrol'] as const;
export type RemasterKind=typeof remasterKinds[number];
export interface RemasterControls{throttle:number;brake:number;steer:number;handbrake:boolean;engineAllowed?:boolean}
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
}
export type ExtraObstacle = Box & {height?: number};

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
  Courier: {mass: 1500, length: 4.35, width: 2.02, wheelbase: 2.66, radius: .34, rest: .26, spring: 28, damping: 2.7, frontWeight: .60, acceleration: 7.1, braking: 9.4, steering: .58, grip: 1.08, top: 31, drive: 'FWD'},
  Wagon: {mass: 1850, length: 4.55, width: 2.06, wheelbase: 2.74, radius: .35, rest: .29, spring: 25, damping: 2.8, frontWeight: .56, acceleration: 6.0, braking: 8.9, steering: .53, grip: 1.03, top: 36, drive: 'AWD'},
  Sprint: {mass: 1360, length: 4.25, width: 1.98, wheelbase: 2.58, radius: .33, rest: .24, spring: 34, damping: 3.0, frontWeight: .51, acceleration: 9.6, braking: 10.1, steering: .64, grip: 1.19, top: 45, drive: 'RWD'},
  GT: {mass: 1480, length: 4.40, width: 2.05, wheelbase: 2.64, radius: .34, rest: .24, spring: 36, damping: 3.1, frontWeight: .48, acceleration: 10.8, braking: 10.6, steering: .62, grip: 1.25, top: 56, drive: 'RWD'},
  Patrol: {mass: 1760, length: 4.42, width: 2.04, wheelbase: 2.66, radius: .35, rest: .27, spring: 29, damping: 2.8, frontWeight: .56, acceleration: 9.4, braking: 9.7, steering: .60, grip: 1.12, top: 45, drive: 'AWD'}
};

const gravity = 9.81;
const wallHeight = 16;
const reverseTop = 7;
const reverseAcceleration = 4.5;
const blend = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const trackWidth = (spec: Profile) => spec.width * .934;
const restHeight = (spec: Profile) => spec.radius + spec.rest - .035 - gravity / (4 * spec.spring);
const ramp=(v:number,lo:number,hi:number)=>clamp(v,lo,hi);
const qRotation=(yaw:number)=>({x:0,y:Math.sin(yaw*.5),z:0,w:Math.cos(yaw*.5)});
const forwardOf=(q:{x:number;y:number;z:number;w:number})=>({x:2*(q.x*q.z+q.w*q.y),y:2*(q.y*q.z-q.w*q.x),z:1-2*(q.x*q.x+q.y*q.y)});
let init:Promise<void>|null=null;

export class RemasterVehiclePhysics{
  private readonly world:RAPIER.World;
  private readonly trafficBodies=new Map<Vehicle,{body:RAPIER.RigidBody,handle:number,kind:string}>();
  private readonly trafficByCollider=new Map<number,Vehicle>();
  private readonly obstacleHandles=new Set<number>();
  private readonly extraObstacles:RAPIER.Collider[]=[];
  private body:RAPIER.RigidBody|null=null;
  private chassis:RAPIER.Collider|null=null;
  private controller:RAPIER.DynamicRayCastVehicleController|null=null;
  private vehicle:Vehicle|null=null;
  private profile:Profile|null=null;
  private accumulator=0;
  private tracked:readonly Vehicle[]=[];
  private readonly groundY:number;
  private readonly roadSurfaces = new Set<number>();
  private readonly raisedSurfaces: {x: number; z: number; halfW: number; halfL: number; height: number; inset: number; sin: number; cos: number}[] = [];
  private readonly surfaceGrip: (x: number, z: number) => number;
  private throttle = 0;
  private brake = 0;
  private handbrake = 0;
  private readonly isRoadSurface = (collider: RAPIER.Collider) => this.roadSurfaces.has(collider.handle);

  private constructor(options:RemasterPhysicsOptions){
    this.groundY=options.groundY??0;this.tracked=options.traffic??[];
    this.surfaceGrip = options.surfaceGrip ?? (() => 1);
    this.world=new RAPIER.World({x:0,y:-gravity,z:0});this.world.timestep=STEP;
    const ground = this.world.createCollider(RAPIER.ColliderDesc.cuboid(2400,.25,2400)
      .setTranslation(0,this.groundY-.25,0).setFriction(.9));
    this.roadSurfaces.add(ground.handle);
    for (const patch of options.raisedSurfaces ?? []) this.addRaisedSurface(patch);
    for(const b of options.obstacles)this.addObstacle(b,wallHeight);
  }

  private addObstacle(box:Box,height:number){
    if(!(box.w>0&&box.d>0&&height>0))return null;
    const half=height*.5;
    const collider=this.world.createCollider(RAPIER.ColliderDesc.cuboid(box.w*.5,half,box.d*.5)
      .setTranslation(box.x,this.groundY+half,box.z).setFriction(.32).setRestitution(.10));
    this.obstacleHandles.add(collider.handle);
    return collider;
  }

  /** Replace only the removable festival blockers, keeping the permanent town colliders. */
  setExtraObstacles(boxes:readonly ExtraObstacle[]){
    for(const collider of this.extraObstacles){
      this.obstacleHandles.delete(collider.handle);
      this.world.removeCollider(collider,true);
    }
    this.extraObstacles.length=0;
    for(const box of boxes){
      const collider=this.addObstacle(box,box.height??wallHeight);
      if(collider)this.extraObstacles.push(collider);
    }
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
    const collider = this.world.createCollider(surface
      .setTranslation(x, this.groundY, z).setRotation(qRotation(yaw)).setFriction(.82));
    this.roadSurfaces.add(collider.handle);
    this.raisedSurfaces.push({x, z, halfW, halfL, height, inset, sin: Math.sin(yaw), cos: Math.cos(yaw)});
  }

  private surfaceHeight(x: number, z: number) {
    let elevation = 0;
    for (const patch of this.raisedSurfaces) {
      const dx = x - patch.x, dz = z - patch.z;
      const localX = dx * patch.cos - dz * patch.sin;
      const localZ = dx * patch.sin + dz * patch.cos;
      const edge = Math.min(patch.halfW - Math.abs(localX), patch.halfL - Math.abs(localZ));
      if (edge >= 0) elevation = Math.max(elevation, patch.height * (patch.inset > 0 ? ramp(edge / patch.inset, 0, 1) : 1));
    }
    return this.groundY + elevation;
  }

  static async boot(options:RemasterPhysicsOptions){
    init??=RAPIER.init();
    await init;
    return new RemasterVehiclePhysics(options);
  }

  static supports(kind:string):kind is RemasterKind{
    return (remasterKinds as readonly string[]).includes(kind);
  }

  get kind():RemasterKind|''{return this.vehicle&&RemasterVehiclePhysics.supports(this.vehicle.kind)?this.vehicle.kind:''}
  get mounted(){return this.vehicle!==null}
  get attached(){return this.vehicle}
  get grounded(){let n=0;if(this.controller)for(let i=0;i<this.controller.numWheels();i++)n+=this.controller.wheelIsInContact(i)?1:0;return n}

  mount(vehicle:Vehicle){
    if(!RemasterVehiclePhysics.supports(vehicle.kind))return false;
    if(this.vehicle===vehicle&&this.body)return true;
    this.detach();
    const spec = this.profile = profiles[vehicle.kind];
    const center = {x: 0, y: .05, z: spec.wheelbase * (spec.frontWeight - .5)};
    // A body-shell inertia keeps the centre of mass tunable independently of
    // the collision shape. The dense parts of a car sit inside its bumpers.
    const inertia = {x: spec.mass * 1.15, y: spec.mass * 1.38, z: spec.mass * .39};
    const body = this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(vehicle.x, this.surfaceHeight(vehicle.x, vehicle.z) + restHeight(spec), vehicle.z)
      .setRotation(qRotation(vehicle.yaw)).setCcdEnabled(true).setCanSleep(false)
      .setAngularDamping(1.22).setLinearDamping(.018)
      .setAdditionalMassProperties(spec.mass, center, inertia, qRotation(0)));
    if (vehicle.vx || vehicle.vz) body.setLinvel({x: vehicle.vx, y: 0, z: vehicle.vz}, true);
    this.chassis = this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(spec.width * .45 - .05, .25, spec.length * .45 - .05, .065)
      .setTranslation(0, .11, 0).setMass(0).setFriction(.20).setRestitution(.08), body);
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
    this.controller=null;this.chassis=null;this.body=null;this.vehicle=null;this.profile=null;this.accumulator=0;
  }

  place(x:number,z:number,yaw:number){
    if (!this.body || !this.profile) return;
    this.body.setTranslation({x, y: this.surfaceHeight(x, z) + restHeight(this.profile), z}, true);
    this.body.setRotation(qRotation(yaw), true);
    this.body.setLinvel({x: 0, y: 0, z: 0}, true);
    this.body.setAngvel({x: 0, y: 0, z: 0}, true);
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

  step(dt:number,controls:RemasterControls,wet=0):RemasterStepState{
    const result: RemasterStepState = {impact: null, wall: 0, traffic: 0};
    if (!this.vehicle || !this.body) return result;
    this.accumulator += ramp(dt, 0, .2);
    let damageImpact = 0;
    let stepped = false;
    while (this.accumulator + 1e-9 >= STEP) {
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
    this.detach();
    for(const entry of this.trafficBodies.values())this.world.removeRigidBody(entry.body);
    this.trafficBodies.clear();this.trafficByCollider.clear();
    this.world.free();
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
    this.syncTraffic(v);
    v.impact = 0;
    v.cooldown = Math.max(0, v.cooldown - dt);
    const vel = body.linvel(), yaw = v.yaw, sx = Math.sin(yaw), cz = Math.cos(yaw);
    const signed = vel.x * sx + vel.z * cz;
    const speed = Math.abs(signed);
    const gasInput = ramp(controls.throttle, 0, 1);
    const brakeInput = ramp(controls.brake, 0, 1);
    this.throttle += (Math.max(0, gasInput - brakeInput) - this.throttle) * blend(gasInput > this.throttle ? 9 : 20, dt);
    this.brake += (brakeInput - this.brake) * blend(19, dt);
    this.handbrake += (+controls.handbrake - this.handbrake) * blend(controls.handbrake ? 18 : 9, dt);

    const engineAllowed = controls.engineAllowed !== false;
    const reverse = engineAllowed && gasInput < .05 && brakeInput > .05 && signed < .38 && !controls.handbrake;
    const service = reverse ? 0 : Math.max(this.brake, signed < -.35 ? this.throttle : 0);
    v.braking = service > .06 || this.handbrake > .13;
    const condition = ramp(1 - v.damage / 110, 0, 1);
    const limit = spec.top * (.36 + .64 * condition);
    v.steer += (ramp(controls.steer, -1, 1) - v.steer) * blend(speed < 8 ? 14 : 10, dt);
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

    this.world.step();
    this.measure(v, chassis);
    this.sync();
    const x = ramp(v.x, WORLD_WEST, WORLD_EDGE), z = ramp(v.z, -1980, 1980);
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

  private lastImpact:RemasterImpact|null=null;
  private lastWall=0;
  private lastTraffic=0;

  private syncTraffic(mounted: Vehicle) {
    for (const v of this.tracked) {
      const nearby = v !== mounted && v.active && Math.abs(v.x - mounted.x) < 80 && Math.abs(v.z - mounted.z) < 80;
      let entry = this.trafficBodies.get(v);
      if (entry && (!nearby || entry.kind !== v.kind)) {
        this.trafficBodies.delete(v);
        this.trafficByCollider.delete(entry.handle);
        this.world.removeRigidBody(entry.body);
        entry = undefined;
      }
      if (!nearby) continue;
      const bike = v.kind === 'Bike';
      const spec = profiles[RemasterVehiclePhysics.supports(v.kind) ? v.kind : 'Courier'];
      const pos = {x: v.x, y: this.groundY + (bike ? .55 : .82), z: v.z};
      const rotation = qRotation(v.yaw);
      if (!entry) {
        const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(pos.x, pos.y, pos.z).setRotation(rotation));
        const collider = this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(
          bike ? .33 : spec.width * .46, bike ? .48 : .58, bike ? .93 : spec.length * .46, .06).setFriction(.30), body);
        entry = {body, handle: collider.handle, kind: v.kind};
        this.trafficBodies.set(v, entry);
        this.trafficByCollider.set(collider.handle, v);
      } else {
        const old = entry.body.translation();
        // A pooled car can respawn abruptly. Avoid sweeping its collider across town.
        if (Math.abs(old.x - pos.x) > 6 || Math.abs(old.z - pos.z) > 6) {
          entry.body.setTranslation(pos, false);
          entry.body.setRotation(rotation, false);
        }
      }
      entry.body.setNextKinematicTranslation(pos);
      entry.body.setNextKinematicRotation(rotation);
    }
  }

  private measure(v:Vehicle,chassis:RAPIER.Collider){
    let best:RemasterImpact|null=null,bestChange=0,wall=0,traffic=0;
    this.world.contactPairsWith(chassis,other=>{
      const otherVehicle=this.trafficByCollider.get(other.handle);
      const isWall=this.obstacleHandles.has(other.handle);
      if(!otherVehicle&&!isWall)return;
      let impulse=0;
      this.world.contactPair(chassis,other,m=>{for(let i=0;i<m.numContacts();i++)impulse+=Math.max(0,m.contactImpulse(i))});
      const change=impulse/this.profile!.mass;
      if(change<1.2)return;
      if(isWall){wall=Math.max(wall,change);if(change>bestChange){best={kind:'wall',velocityChange:change,other:null};bestChange=change}}
      else if(otherVehicle){traffic=Math.max(traffic,change);if(change>bestChange){best={kind:'traffic',velocityChange:change,other:otherVehicle};bestChange=change}otherVehicle.speed*=.62}
    });
    const impact=best as RemasterImpact|null;
    this.lastImpact=impact;this.lastWall=wall;this.lastTraffic=traffic;
    if(impact)v.crash(impact.velocityChange);
  }
}
