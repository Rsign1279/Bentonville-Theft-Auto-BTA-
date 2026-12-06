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
    this.sample(actor, 1, p);
  }

  sample(actor: T, alpha: number, into = this.sampled) {
    const a = this.history.get(actor);
    const interpolate = a && alpha < 1 && Math.abs(actor.x - a.x) < 4 && Math.abs(actor.z - a.z) < 4;
    const k = interpolate ? 1 - alpha : 0;
    const y = actor.y ?? 0;
    const speed = actor.speed ?? 0;
    const pitch = actor.pitch ?? 0;
    const roll = actor.roll ?? 0;
    const height = actor.bodyHeight ?? 0;
    const odometer = actor.odometer ?? 0;
    const stride = actor.stride ?? 0;
    const pace = actor.pace ?? 0;

    into.alpha = 1 - k;
    into.x = actor.x + (a ? a.x - actor.x : 0) * k;
    into.y = y + (a ? a.y - y : 0) * k;
    into.z = actor.z + (a ? a.z - actor.z : 0) * k;
    into.yaw = actor.yaw + (interpolate ? angleDelta(actor.yaw, a.yaw) * k : 0);
    into.speed = speed + (a ? a.speed - speed : 0) * k;
    into.pitch = pitch + (a ? a.pitch - pitch : 0) * k;
    into.roll = roll + (a ? a.roll - roll : 0) * k;
    into.bodyHeight = height + (a ? a.bodyHeight - height : 0) * k;
    into.odometer = odometer + (a && Math.abs(a.odometer - odometer) < 4 ? a.odometer - odometer : 0) * k;
    into.stride = stride + (a && Math.abs(a.stride - stride) < Math.PI ? a.stride - stride : 0) * k;
    into.pace = pace + (a ? a.pace - pace : 0) * k;
    return into;
  }
}
