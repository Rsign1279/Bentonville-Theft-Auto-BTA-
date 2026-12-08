import {angleDelta} from '../core/time';
import type {LeadAppearance} from './leadAppearance';
import {localActorFallbackRoundReserve,localActorRoundReserve,type Models} from './models';
import {detailedHeroRoundParts,fallbackHeroRoundParts,Ped} from './ped';

export type CompanionPose = Readonly<{x: number; y: number; z: number; yaw: number}>;
type CompanionVehicle = Readonly<{x: number; z: number; yaw: number; speed?: number; bodyHeight?: number}>;
type MoveCircle = (x: number, z: number, toX: number, toZ: number, radius: number) => {x: number; z: number};

export interface CompanionOptions {
  follow: boolean;
  vehicle: CompanionVehicle | null;
  moveCircle: MoveCircle;
  groundHeight(x: number, z: number): number;
}

const FOLLOW_DISTANCE = 1.8;
const BOARD_RANGE = 8;
const WALK_RADIUS = .31;
const TOP_SPEED = 7;

/** Render and movement for the unoccupied lead. The campaign owns choices and saves. */
export class Companion extends Ped {
  private previous = {x: 0, y: 0, z: 0, yaw: 0, pace: 0, stride: 0};
  private rendered = {x: 0, y: 0, z: 0, yaw: 0, pace: 0, stride: 0, detail: true};
  private passenger: CompanionVehicle | null = null;
  private lastVehicle: CompanionVehicle | null = null;
  private walkSide = 1;
  private tangent: {x: number; z: number} | null = null;

  constructor(appearance: LeadAppearance) {
    super(appearance.variant);
    this.hero = true;
    this.setLook(appearance);
  }

  get pose(): CompanionPose { return {x: this.x, y: this.y, z: this.z, yaw: this.yaw}; }
  get riding() { return this.passenger !== null; }

  setLook(appearance: LeadAppearance) {
    this.heroAppearance = appearance;
    this.variant = appearance.variant;
  }

  place({x, y, z, yaw}: CompanionPose) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.pace = this.stride = 0;
    this.passenger = this.lastVehicle = null;
    this.walkSide = 1;
    this.tangent = null;
    this.capture();
  }

  update(dt: number, leader: CompanionPose, options: CompanionOptions) {
    const {follow, vehicle, moveCircle, groundHeight} = options;
    const entered = vehicle !== this.lastVehicle;
    this.lastVehicle = vehicle;
    this.capture();

    if (this.passenger && this.passenger !== vehicle) {
      const exit = vehicle ? this.pose : leader;
      const point = moveCircle(exit.x, exit.z, exit.x - Math.sin(exit.yaw) * FOLLOW_DISTANCE,
        exit.z - Math.cos(exit.yaw) * FOLLOW_DISTANCE, WALK_RADIUS);
      this.place({x: point.x, z: point.z, y: groundHeight(point.x, point.z), yaw: exit.yaw});
      this.lastVehicle = vehicle;
    }
    if (vehicle && (this.passenger === vehicle ||
      (follow && (entered || Math.abs(vehicle.speed ?? 0) < 2) && Math.hypot(this.x - vehicle.x, this.z - vehicle.z) <= BOARD_RANGE))) {
      this.passenger = vehicle;
      this.x = vehicle.x;
      this.y = vehicle.bodyHeight ?? leader.y;
      this.z = vehicle.z;
      this.yaw = vehicle.yaw;
      this.tangent = null;
      this.animate(dt, 0);
      return;
    }
    if (!follow || dt <= 0) {
      this.animate(Math.max(0, dt), 0);
      return;
    }

    this.follow(dt, leader, moveCircle, groundHeight);
  }

  private follow(dt: number, leader: CompanionPose, moveCircle: MoveCircle, groundHeight: CompanionOptions['groundHeight']) {
    const toX = leader.x - Math.sin(leader.yaw) * FOLLOW_DISTANCE;
    const toZ = leader.z - Math.cos(leader.yaw) * FOLLOW_DISTANCE;
    const dx = toX - this.x, dz = toZ - this.z;
    const distance = Math.hypot(dx, dz);
    if (distance < .08) {
      this.animate(dt, 0);
      return;
    }

    const stride = Math.min(distance, Math.min(TOP_SPEED, 1 + distance * 3) * dt);
    const stepX = dx / distance, stepZ = dz / distance;
    const {x: nextX, z: nextZ} = this.step(stepX, stepZ, stride, distance, moveCircle);
    const moved = Math.hypot(nextX - this.x, nextZ - this.z);
    if (moved > .001) {
      const direction = Math.atan2(nextX - this.x, nextZ - this.z);
      this.yaw += angleDelta(this.yaw, direction) * Math.min(1, dt * 12);
      this.x = nextX;
      this.z = nextZ;
      this.y = groundHeight(nextX, nextZ);
    }
    this.animate(dt, Math.min(TOP_SPEED, moved / dt));
  }

  private step(dx: number, dz: number, stride: number, distance: number, moveCircle: MoveCircle) {
    const walk = (x: number, z: number, length: number) =>
      moveCircle(this.x, this.z, this.x + x * length, this.z + z * length, WALK_RADIUS);
    if (this.tangent) {
      // Keep walking along the same side until there is room to turn the corner.
      const length = Math.min(2.5, distance);
      const ahead = walk(dx, dz, length);
      if (Math.hypot(ahead.x - this.x - dx * length, ahead.z - this.z - dz * length) < .02) this.tangent = null;
      else {
        const around = walk(this.tangent.x, this.tangent.z, stride);
        if (Math.hypot(around.x - this.x, around.z - this.z) >= stride * .35) return around;
        this.tangent = null;
        this.walkSide *= -1;
      }
    }
    const direct = walk(dx, dz, stride);
    if (Math.hypot(direct.x - this.x, direct.z - this.z) >= stride * .35 || distance <= FOLLOW_DISTANCE) return direct;
    this.tangent = {x: -this.walkSide * dz, z: this.walkSide * dx};
    return walk(this.tangent.x, this.tangent.z, stride);
  }

  draw(models: Models, alpha: number | CompanionPose = 1) {
    const reserve = models.refinedActors ? localActorRoundReserve : localActorFallbackRoundReserve;
    const rounds = models.remaining('round') - reserve;
    if (this.riding || models.remaining('box') < 32 || rounds < fallbackHeroRoundParts) return;
    const detail = rounds >= detailedHeroRoundParts;
    if (typeof alpha !== 'number') {
      super.draw(models, {...alpha, detail});
      return;
    }
    const before = this.previous, pose = this.rendered;
    pose.x = before.x + (this.x - before.x) * alpha;
    pose.y = before.y + (this.y - before.y) * alpha;
    pose.z = before.z + (this.z - before.z) * alpha;
    pose.yaw = before.yaw + angleDelta(before.yaw, this.yaw) * alpha;
    pose.pace = before.pace + (this.pace - before.pace) * alpha;
    pose.stride = before.stride + (this.stride - before.stride) * alpha;
    pose.detail = detail;
    super.draw(models, pose);
  }

  private capture() {
    this.previous.x = this.x;
    this.previous.y = this.y;
    this.previous.z = this.z;
    this.previous.yaw = this.yaw;
    this.previous.pace = this.pace;
    this.previous.stride = this.stride;
  }
}
