import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Quaternion, Vector3 } from 'three';
import { angleDelta, clamp } from '../core/time';
import { aircraftParts, aircraftPartsForId } from '../entities/aircraftModel';
import { reserveAirframe } from '../entities/aircraftIdentity';
import { bodyStyles, Vehicle } from '../entities/vehicle';

export type FlightPose = { x: number; y: number; z: number; yaw: number; pitch: number; roll: number };
export type AircraftContact = { fraction: number; landable: boolean };
export type FlightControls = { throttle: number; brake: number; steer: number; climb: boolean; descend: boolean };
type Aircraft = Pick<Vehicle, 'id' | 'kind' | 'scooter' | 'active' | 'airborne' | 'x' | 'z' | 'yaw' | 'bodyHeight' | 'pitch' | 'roll'>;
export interface FlightWorld {
  loaded(x: number, z: number): boolean;
  groundAt(x: number, z: number, ceiling: number): number | undefined;
  sweep(vehicle: Vehicle, from: Readonly<FlightPose>, to: Readonly<FlightPose>): AircraftContact | null;
  landable?(x: number, z: number, floor: number): boolean;
  /** Clearance for marked gaps between surveyed tiles. Never used for ground travel. */
  minimumAltitude?(x: number, z: number): number | undefined;
}

const maximumAltitude = 420;
const clearance = .055;
const onGround = .12;
const takeoffSpeed = 11.5;
const point = { x: 0, y: 0, z: 0 };
const blockedContact: AircraftContact = { fraction: 0, landable: false };
const allParts = new Map<string, typeof aircraftParts>();

function partsFor(vehicle: Aircraft) {
  if (vehicle.kind === 'Plane') return aircraftPartsForId(vehicle.id);
  const { kind, scooter } = vehicle;
  const key = scooter ? 'Scooter' : kind;
  const cached = allParts.get(key);
  if (cached) return cached;
  if (kind === 'Bike') {
    const bike = [{ shape: new RAPIER.RoundCuboid(scooter ? .21 : .17, .48, .96, .028), x: 0, y: .58, z: 0 }];
    allParts.set(key, bike);
    return bike;
  }
  const body = bodyStyles[kind as keyof typeof bodyStyles] ?? bodyStyles.Courier;
  const parts = [
    { shape: new RAPIER.RoundCuboid(body.width / 2 - .03, (body.belt - .19) * .5, body.length / 2 - .04, .035),
      x: 0, y: (body.belt + .19) * .5, z: 0 },
    { shape: new RAPIER.RoundCuboid(body.width * .395, (body.roof - body.belt) * .5, (body.screen - body.deck) * .5, .035),
      x: 0, y: (body.roof + body.belt) * .5, z: (body.screen + body.deck) * .5 },
  ];
  allParts.set(key, parts);
  return parts;
}

/** Sweeps the actual aircraft and flight-car volumes through the streamed world. */
export class AircraftCollision {
  private readonly origin = new Vector3();
  private readonly delta = new Vector3();
  private readonly otherOrigin = new Vector3();
  private readonly attitude = new Quaternion();
  private readonly otherAttitude = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');

  constructor(private readonly queryWorld: RAPIER.World,
    private readonly support: (collider: RAPIER.Collider) => boolean,
    private readonly vehicles: () => readonly Vehicle[]) {}

  readonly sweep = (vehicle: Vehicle, from: Readonly<FlightPose>, to: Readonly<FlightPose>): AircraftContact | null => {
    const { origin, delta, attitude, otherOrigin, otherAttitude, euler } = this;
    const parts = partsFor(vehicle);
    delta.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const stationary = delta.lengthSq() < 1e-12;
    attitude.setFromEuler(euler.set(from.pitch, from.yaw, from.roll));
    const turn = Math.abs(angleDelta(from.yaw, to.yaw)) + Math.abs(to.pitch - from.pitch) + Math.abs(to.roll - from.roll);
    // Bound corner travel during a translating cast. This also handles
    // rotation on the spot while taxiing at very low speed.
    const radius = vehicle.kind === 'Plane' ? 6.1 * (reserveAirframe(vehicle.id)?.scale ?? 1) : 2.8;
    const pad = .014 + turn * radius;
    const fixed = RAPIER.QueryFilterFlags.ONLY_FIXED;
    let fraction = 1, landable = false;
    for (const part of parts) {
      origin.set(part.x, part.y, part.z).applyQuaternion(attitude);
      origin.x += from.x; origin.y += from.y; origin.z += from.z;
      if (stationary && turn < 1e-6) {
        if (this.queryWorld.intersectionWithShape(origin, attitude, part.shape, fixed)) return blockedContact;
      } else {
        const hit = this.queryWorld.castShape(origin, attitude, delta, part.shape, pad, fraction, false, fixed);
        if (hit && hit.time_of_impact < fraction) {
          fraction = hit.time_of_impact;
          landable = hit.normal1.y > .62 && this.support(hit.collider);
        }
      }
    }
    for (const other of this.vehicles()) {
      if (!other.active || other === vehicle) continue;
      const aircraft = other.kind === 'Plane' || vehicle.kind === 'Plane';
      const bus = other.kind === 'Bus' || vehicle.kind === 'Bus';
      const span = aircraft ? 16 : bus ? 9 : 5.4;
      if (other.x < Math.min(from.x, to.x) - span || other.x > Math.max(from.x, to.x) + span ||
          other.z < Math.min(from.z, to.z) - span || other.z > Math.max(from.z, to.z) + span ||
          other.bodyHeight < Math.min(from.y, to.y) - 4 || other.bodyHeight > Math.max(from.y, to.y) + 4) continue;
      otherAttitude.setFromEuler(euler.set(other.pitch, other.yaw, other.roll));
      for (const part of parts) {
        origin.set(part.x, part.y, part.z).applyQuaternion(attitude);
        origin.x += from.x; origin.y += from.y; origin.z += from.z;
        for (const target of partsFor(other)) {
          otherOrigin.set(target.x, target.y, target.z).applyQuaternion(otherAttitude);
          otherOrigin.x += other.x; otherOrigin.y += other.bodyHeight; otherOrigin.z += other.z;
          if (stationary && turn < 1e-6) {
            if (part.shape.intersectsShape(origin, attitude, target.shape, otherOrigin, otherAttitude)) return blockedContact;
          } else {
            const hit = part.shape.castShape(origin, attitude, delta, target.shape, otherOrigin, otherAttitude, point, pad, fraction, false);
            if (hit && hit.time_of_impact < fraction) { fraction = hit.time_of_impact; landable = false; }
          }
        }
      }
      if (fraction === 0 && !landable) break;
    }
    return fraction < 1 ? { fraction: Math.max(0, fraction - .008), landable } : null;
  };
}

const flightTuning = {
  plane: { thrust: 17, turn: 1.18, taxiTurn: 1.08, liftRate: 10, bankRate: 12 },
  car: { thrust: 19, turn: 1.44, taxiTurn: 1.26, liftRate: 11, bankRate: 14 },
};
const ease = (rate: number, dt: number) => -Math.expm1(-rate * dt);
export const VEHICLE_FLIGHT_HINT = 'W/S · throttle and brake    A/D · steer    Space · climb    Shift · descend';

export class VehicleFlight {
  private flying: Vehicle | null = null;
  private vertical = 0;
  private landing = false;
  private readonly current: FlightPose = { ...point, yaw: 0, pitch: 0, roll: 0 };
  private readonly next: FlightPose = { ...point, yaw: 0, pitch: 0, roll: 0 };

  owns(vehicle: Vehicle) { return vehicle.kind === 'Plane' || this.flying === vehicle; }
  isAirborne(vehicle: Vehicle) { return this.flying === vehicle; }

  reset() {
    if (this.flying) this.flying.airborne = false;
    this.flying = null;
    this.vertical = 0;
    this.landing = false;
  }

  private launch(vehicle: Vehicle) {
    this.flying = vehicle;
    this.vertical = vehicle.kind === 'Plane' ? 3.4 : 4.5;
    this.landing = false;
    vehicle.airborne = true;
  }

  toggle(vehicle: Vehicle, world: FlightWorld): 'launched' | 'landing' | 'held' | 'plane' | 'unsupported' {
    if (vehicle.kind === 'Plane') return 'plane';
    if (vehicle.kind === 'Bike' || vehicle.kind === 'Bus') return 'unsupported';
    if (this.flying === vehicle) { this.landing = true; return 'landing'; }
    if (!world.loaded(vehicle.x, vehicle.z)) return 'held';
    const floor = world.groundAt(vehicle.x, vehicle.z, vehicle.bodyHeight + .55);
    if (floor === undefined || world.landable?.(vehicle.x, vehicle.z, floor) === false) return 'held';
    this.launch(vehicle);
    return 'launched';
  }

  /** Uses arcade thrust and banking at the same fixed step as the road car. */
  step(dt: number, vehicle: Vehicle, controls: FlightControls, world: FlightWorld) {
    const { current, next } = this;
    const plane = vehicle.kind === 'Plane';
    const tune = plane ? flightTuning.plane : flightTuning.car;
    const h = clamp(dt, 0, .05);
    current.x = vehicle.x; current.y = vehicle.bodyHeight; current.z = vehicle.z;
    current.yaw = vehicle.yaw; current.pitch = vehicle.pitch; current.roll = vehicle.roll;
    if (!this.owns(vehicle) || h === 0 || !world.loaded(current.x, current.z)) return { landed: false, wall: 0 };
    vehicle.cooldown = Math.max(0, vehicle.cooldown - h);

    if (plane && !this.isAirborne(vehicle) && controls.climb && vehicle.speed >= takeoffSpeed) this.launch(vehicle);
    const flying = this.isAirborne(vehicle), thrust = clamp(controls.throttle, 0, 1), brake = clamp(controls.brake, 0, 1);
    const steer = clamp(controls.steer, -1, 1);
    const speed = vehicle.speed;
    const braking = brake > .03 && speed > .1;
    const raw = speed + h * (thrust * tune.thrust - brake * (braking ? 31 : 8));
    const driven = Math.sign(raw) * Math.max(0, Math.abs(raw) - h * (flying ? .35 : 1.6));
    let forward = clamp(driven, flying ? 0 : -5.5, plane ? flying ? 58 : 26 : 42);
    if (this.landing) forward = Math.max(0, forward - h * 4);

    const canSteer = flying ? 1 : clamp(Math.abs(forward) * .30, 0, 1);
    const direction = flying || forward >= 0 ? 1 : -1;
    next.yaw = current.yaw + h * steer * (flying ? tune.turn : tune.taxiTurn) * canSteer * direction;
    const heading = current.yaw + angleDelta(current.yaw, next.yaw) * .5;
    next.x = current.x + Math.sin(heading) * forward * h;
    next.z = current.z + Math.cos(heading) * forward * h;
    next.pitch = 0; next.roll = 0;
    const entryAltitude = world.minimumAltitude?.(next.x, next.z);
    if (!world.loaded(next.x, next.z) || entryAltitude !== undefined && (!flying || current.y < entryAltitude)) {
      next.x = current.x;
      next.z = current.z;
      forward = 0;
    }

    const floor = world.groundAt(next.x, next.z, current.y + .46);
    if (flying) {
      if (controls.climb) this.landing = false;
      const climb = controls.climb ? 1 : 0, descend = controls.descend || this.landing ? 1 : 0;
      const wantsVertical = (climb - descend) * (plane ? 10 : 12) - (plane && forward < 7 && !climb ? 2.1 : 0);
      this.vertical += (wantsVertical - this.vertical) * ease(tune.liftRate, h);
      next.y = Math.min(maximumAltitude, current.y + this.vertical * h);
      const minimum = world.minimumAltitude?.(next.x, next.z);
      if (minimum !== undefined && next.y < minimum && this.vertical < 0) {
        // An aircraft may gain altitude at a gap boundary while its horizontal
        // position is held. Returning through a gap must keep its clearance.
        next.y = Math.min(current.y, minimum);
        this.vertical = 0;
      }
      // Do not pitch the nose up far enough to put the rear of the craft
      // through the runway during its transition to flight.
      const airborneClearance = floor === undefined ? 1 : clamp((current.y - floor - .45) * .5, 0, 1);
      next.pitch = (current.pitch + (-this.vertical * .018 - current.pitch) * ease(tune.bankRate, h)) * airborneClearance;
      next.roll = (current.roll + (-steer * .33 - current.roll) * ease(tune.bankRate, h)) * airborneClearance;
    } else {
      if (floor === undefined || Math.abs(floor - current.y) > .48 || world.landable?.(next.x, next.z, floor) === false) {
        vehicle.speed = vehicle.vx = vehicle.vz = 0;
        return { landed: false, wall: 0 };
      }
      next.y = floor + clearance;
    }

    const contact = world.sweep(vehicle, current, next);
    const fraction = contact?.fraction ?? 1;
    const x = current.x + (next.x - current.x) * fraction;
    const y = current.y + (next.y - current.y) * fraction;
    const z = current.z + (next.z - current.z) * fraction;
    const yaw = current.yaw + angleDelta(current.yaw, next.yaw) * fraction;
    const landingFloor = flying && this.vertical < 0 && (contact?.landable || floor !== undefined && y < floor + onGround)
      ? world.groundAt(x, z, y + .12) : undefined;
    let landed = false;

    if (landingFloor !== undefined && world.landable?.(x, z, landingFloor) !== false) {
      const landingPose = { x, y: landingFloor + clearance, z, yaw, pitch: 0, roll: 0 };
      if (!world.sweep(vehicle, landingPose, landingPose)) {
        vehicle.bodyHeight = landingPose.y;
        next.roll = next.pitch = 0;
        forward = Math.min(plane ? 21 : 16, forward);
        this.reset();
        landed = true;
      }
    }

    let wall = 0;
    if (!landed) {
      vehicle.bodyHeight = y;
      if (contact) {
        wall = Math.hypot(forward, this.vertical) * (1 - fraction);
        if (wall > 3) vehicle.crash(wall);
        forward *= .08;
        this.vertical = 0;
      }
    }
    vehicle.x = x; vehicle.z = z; vehicle.yaw = yaw;
    vehicle.pitch = landed ? 0 : current.pitch + (next.pitch - current.pitch) * fraction;
    vehicle.roll = landed ? 0 : current.roll + (next.roll - current.roll) * fraction;
    vehicle.speed = forward; vehicle.vx = Math.sin(yaw) * forward; vehicle.vz = Math.cos(yaw) * forward;
    vehicle.braking = braking; vehicle.reverseDrive = !flying && forward < 0;
    vehicle.odometer += Math.hypot(x - current.x, z - current.z);
    return { landed, wall };
  }
}
