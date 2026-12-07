import { angleDelta } from './time';

interface MovingObject {
  x: number;
  y?: number;
  z: number;
  yaw: number;
  speed?: number;
  pitch?: number;
  roll?: number;
  bodyHeight?: number;
  odometer?: number;
  stride?: number;
  pace?: number;
  active: boolean;
}

export interface MotionPose {
  alpha: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  pitch: number;
  roll: number;
  bodyHeight: number;
  odometer: number;
  stride: number;
  pace: number;
}

const pose = (): MotionPose => ({
  alpha: 1, x: 0, y: 0, z: 0, yaw: 0, speed: 0, pitch: 0, roll: 0, bodyHeight: 0, odometer: 0, stride: 0, pace: 0,
});

function copyPose(actor: MovingObject, into: MotionPose) {
  into.alpha = 1;
  into.x = actor.x;
  into.y = actor.y ?? 0;
  into.z = actor.z;
  into.yaw = actor.yaw;
  into.speed = actor.speed ?? 0;
  into.pitch = actor.pitch ?? 0;
  into.roll = actor.roll ?? 0;
  into.bodyHeight = actor.bodyHeight ?? 0;
  into.odometer = actor.odometer ?? 0;
  into.stride = actor.stride ?? 0;
  into.pace = actor.pace ?? 0;
  return into;
}

export class RenderMotion<T extends MovingObject> {
  private readonly history = new Map<T, MotionPose>();
  private readonly sampled = pose();

  capture(actor: T) {
    if (!actor.active) {
      this.history.delete(actor);
      return;
    }
    let p = this.history.get(actor);
    if (!p) this.history.set(actor, p = pose());
    copyPose(actor, p);
  }

  sample(actor: T, alpha: number, into = this.sampled) {
    if (!(alpha < 1)) return copyPose(actor, into);
    const a = this.history.get(actor);
    if (!a || !(Math.abs(actor.x - a.x) < 4 && Math.abs(actor.z - a.z) < 4)) return copyPose(actor, into);
    const k = 1 - alpha;
    const y = actor.y ?? 0;
    const speed = actor.speed ?? 0;
    const pitch = actor.pitch ?? 0;
    const roll = actor.roll ?? 0;
    const height = actor.bodyHeight ?? 0;
    const odometer = actor.odometer ?? 0;
    const stride = actor.stride ?? 0;
    const pace = actor.pace ?? 0;

    into.alpha = 1 - k;
    into.x = actor.x + (a.x - actor.x) * k;
    into.y = y + (a.y - y) * k;
    into.z = actor.z + (a.z - actor.z) * k;
    into.yaw = actor.yaw + angleDelta(actor.yaw, a.yaw) * k;
    into.speed = speed + (a.speed - speed) * k;
    into.pitch = pitch + (a.pitch - pitch) * k;
    into.roll = roll + (a.roll - roll) * k;
    into.bodyHeight = height + (a.bodyHeight - height) * k;
    into.odometer = odometer + (Math.abs(a.odometer - odometer) < 4 ? a.odometer - odometer : 0) * k;
    into.stride = stride + (Math.abs(a.stride - stride) < Math.PI ? a.stride - stride : 0) * k;
    into.pace = pace + (a.pace - pace) * k;
    return into;
  }
}
