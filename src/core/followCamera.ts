import { Euler, Vector3, type PerspectiveCamera } from 'three';
import { angleDelta, clamp } from './time';

export interface CameraSubject {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  crouch: number;
  headBob: number;
}

type CameraClip = (x: number, z: number, endX: number, endZ: number, y: number, endY: number) => number;
type CameraPoint = readonly [number, number, number];

const damp = (rate: number, dt: number) => -Math.expm1(-rate * dt);

/** Largest camera displacement an impact may cause, in metres. */
export const IMPULSE_MAX_OFFSET = .18;
/** Largest roll an impact may cause, in radians (1.2 degrees). */
export const IMPULSE_MAX_ROLL = 1.2 * Math.PI / 180;
/** Largest field-of-view kick, in degrees. */
export const IMPULSE_MAX_FOV = 1.5;
// Critically damped springs: the offset returns in about a quarter second, roll and
// field of view a little faster. The shake on top is a decaying 17 Hz wobble.
const SPRING = 150, ROLL_SPRING = 220, SHAKE_DECAY = 11, SHAKE_HZ = 17;

export class FollowCamera {
  private readonly baseFov: number;
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private readonly target = new Vector3();
  private readonly up = new Vector3();
  private readonly chassis = new Euler(0, 0, 0, 'YXZ');
  private orbitYaw = 0;
  private orbitPitch = .19;
  private boom = 0;
  private freeBoom = 0;
  // Impact impulse state (world offset spring, roll spring, field-of-view kick, shake).
  private kickX = 0; private kickY = 0; private kickZ = 0;
  private kickVX = 0; private kickVY = 0; private kickVZ = 0;
  private kickRoll = 0; private kickRollV = 0;
  private kickFov = 0; private appliedFov = 0;
  private shake = 0; private shakeTime = 0; private shakeSeed = 0;
  private readonly shakeAxis = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {
    this.baseFov = camera.fov;
  }

  resetFov() {
    this.setFov(this.baseFov);
  }

  private setFov(value: number) {
    if (this.camera.fov === value) return;
    this.camera.fov = value;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Pushes the camera along the world direction (dx, dz) with strength 0..1 and lets it
   * spring back: at most 0.18 m, 1.2 degrees of roll and 1.5 degrees of field of view.
   * Applied by update(); nothing under reduced motion or in fixed() shots.
   */
  impulse(dx: number, dz: number, strength: number) {
    const s = clamp(Number.isFinite(strength) ? strength : 0, 0, 1);
    if (s <= 0) return;
    const length = Math.hypot(dx, dz);
    const nx = length > 1e-6 ? dx / length : 0, nz = length > 1e-6 ? dz / length : 0;
    // Velocity that peaks the critically damped spring near the requested displacement.
    const peak = IMPULSE_MAX_OFFSET * s * Math.E * Math.sqrt(SPRING);
    this.kickVX += nx * peak; this.kickVZ += nz * peak; this.kickVY -= peak * .35;
    const side = (this.shakeSeed++ & 1) ? 1 : -1;
    this.kickRollV += side * IMPULSE_MAX_ROLL * s * Math.E * Math.sqrt(ROLL_SPRING);
    this.kickFov = Math.min(IMPULSE_MAX_FOV, this.kickFov + IMPULSE_MAX_FOV * s);
    this.shake = Math.min(1, this.shake + s); this.shakeTime = 0;
  }

  /** True while an impact still moves the camera. */
  get shaking() {
    return this.kickFov > 1e-3 || this.shake > 1e-3 || Math.abs(this.kickRoll) > 1e-5 ||
      Math.hypot(this.kickX, this.kickY, this.kickZ, this.kickVX, this.kickVY, this.kickVZ) > 1e-4;
  }

  private clearImpulse() {
    this.kickX = this.kickY = this.kickZ = this.kickVX = this.kickVY = this.kickVZ = 0;
    this.kickRoll = this.kickRollV = this.kickFov = this.shake = 0;
  }

  private stepImpulse(dt: number) {
    const h = Math.min(dt, 1 / 20), k = SPRING, c = 2 * Math.sqrt(SPRING);
    // Semi-implicit Euler in two halves keeps the stiff spring stable at 20 fps.
    for (let i = 0; i < 2; i++) {
      const s = h / 2;
      this.kickVX += (-k * this.kickX - c * this.kickVX) * s; this.kickX += this.kickVX * s;
      this.kickVY += (-k * this.kickY - c * this.kickVY) * s; this.kickY += this.kickVY * s;
      this.kickVZ += (-k * this.kickZ - c * this.kickVZ) * s; this.kickZ += this.kickVZ * s;
      this.kickRollV += (-ROLL_SPRING * this.kickRoll - 2 * Math.sqrt(ROLL_SPRING) * this.kickRollV) * s;
      this.kickRoll += this.kickRollV * s;
    }
    const length = Math.hypot(this.kickX, this.kickY, this.kickZ);
    if (length > IMPULSE_MAX_OFFSET) {
      const scale = IMPULSE_MAX_OFFSET / length;
      this.kickX *= scale; this.kickY *= scale; this.kickZ *= scale;
    }
    this.kickRoll = clamp(this.kickRoll, -IMPULSE_MAX_ROLL, IMPULSE_MAX_ROLL);
    this.kickFov *= Math.exp(-9 * h);
    this.shakeTime += h;
    this.shake *= Math.exp(-SHAKE_DECAY * h);
    if (this.kickFov < 1e-3) this.kickFov = 0;
    if (this.shake < 1e-3) this.shake = 0;
  }

  /** Adds the impulse to the pose update() just set; cockpit views move less so the eye stays inside. */
  private applyImpulse(dt: number, reduceMotion: boolean, cockpit: boolean) {
    if (reduceMotion) this.clearImpulse();
    else if (this.shaking) this.stepImpulse(dt);
    const fov = this.kickFov;
    if (fov !== this.appliedFov) {
      this.camera.fov += fov - this.appliedFov;
      this.appliedFov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (reduceMotion || !this.shaking) return;
    const reach = cockpit ? .3 : 1;
    const wobble = this.shake * Math.sin(this.shakeTime * SHAKE_HZ * Math.PI * 2) * .035 * reach;
    const axis = this.shakeAxis.set(Math.sin(this.shakeSeed * 2.4), .6, Math.cos(this.shakeSeed * 2.4)).normalize();
    this.camera.position.set(this.camera.position.x + this.kickX * reach + axis.x * wobble,
      this.camera.position.y + this.kickY * reach + axis.y * wobble,
      this.camera.position.z + this.kickZ * reach + axis.z * wobble);
    this.camera.lookAt(this.target);
    if (this.kickRoll !== 0) this.camera.rotateZ(this.kickRoll);
  }

  /** The field of view without the impact kick, so the chase easing never integrates the kick. */
  private removeKick() {
    if (this.appliedFov === 0) return;
    this.camera.fov -= this.appliedFov;
    this.appliedFov = 0;
    this.camera.updateProjectionMatrix();
  }

  fixed(eye: CameraPoint, aim: CameraPoint) {
    this.clearImpulse();
    this.removeKick();
    this.resetFov();
    this.camera.position.set(...eye);
    this.target.set(...aim);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
  }

  update(subject: CameraSubject, yaw: number, pitch: number, kind: string, cockpit: boolean,
    interior: boolean, snap: boolean, dt: number, clip: CameraClip, reduceMotion = false) {
    this.removeKick();
    this.place(subject, yaw, pitch, kind, cockpit, interior, snap, dt, clip, reduceMotion);
    this.applyImpulse(dt, reduceMotion, cockpit);
  }

  private place(subject: CameraSubject, yaw: number, pitch: number, kind: string, cockpit: boolean,
    interior: boolean, snap: boolean, dt: number, clip: CameraClip, reduceMotion: boolean) {
    const driving = kind !== '';
    const plane = kind === 'Plane';
    const bus = kind === 'Bus';
    const chase = driving && !cockpit;
    const speed = Math.abs(subject.speed);
    const fov = this.baseFov + Math.min(7, Math.max(0, speed - 7) * .25);
    if (chase && !reduceMotion) {
      const next = snap ? fov : this.camera.fov + (fov - this.camera.fov) * damp(4.2, dt);
      this.setFov(Math.abs(fov - next) < .02 ? fov : next);
    } else this.resetFov();
    this.orbitYaw = snap ? yaw : this.orbitYaw + angleDelta(this.orbitYaw, yaw) * damp(chase && !reduceMotion ? 13 : 24, dt);
    this.orbitPitch = snap ? pitch : this.orbitPitch + (pitch - this.orbitPitch) * damp(20, dt);
    const sin = Math.sin(this.orbitYaw), cos = Math.cos(this.orbitYaw);

    if (cockpit) {
      const sports = kind === 'GT' || kind === 'Sprint';
      this.chassis.set(subject.pitch, subject.yaw, subject.roll, 'YXZ');
      this.eye.set(plane ? 0 : bus ? -.59 : .46, plane ? 1.49 : bus ? 2.32 : sports ? 1.255 : 1.385, bus ? 3.14 : -.31).applyEuler(this.chassis);
      this.eye.set(this.eye.x + subject.x, this.eye.y + subject.y, this.eye.z + subject.z);
      const anchor = subject.y + .84;
      const clearance = clip(subject.x, subject.z, this.eye.x, this.eye.z, anchor, this.eye.y);
      this.eye.set(subject.x + (this.eye.x - subject.x) * clearance, anchor + (this.eye.y - anchor) * clearance,
        subject.z + (this.eye.z - subject.z) * clearance);
      this.aim.set(this.eye.x + sin * 9, this.eye.y - (this.orbitPitch - .12) * 8, this.eye.z + cos * 9);
      this.up.set(0, 1, 0).applyEuler(this.chassis);
      this.camera.up.copy(this.up);
      this.camera.position.copy(this.eye);
      this.target.copy(this.aim);
      this.camera.lookAt(this.target);
      return;
    }

    const distance = plane ? 10.6 + Math.min(2.8, speed * .058) : bus ? 8.8 + Math.min(1.8, speed * .065)
      : driving ? 6.15 + Math.min(2.35, speed * .074) : interior ? 2.4 : 3.65;
    this.freeBoom = snap ? distance : this.freeBoom + (distance - this.freeBoom) * damp(4.8, dt);
    const side = driving ? 0 : .61;
    const carHeight = plane ? 1.57 : bus ? 2.58 : kind === 'GT' || kind === 'Sprint' ? 1.01 : kind === 'Bike' ? 1.32 : 1.12;
    const h = subject.y + (driving ? carHeight : 1.49 - .37 * subject.crouch + subject.headBob * .24);
    const elevation = driving ? clamp(.066 + this.orbitPitch * .57, -.035, .65) : clamp(.14 + this.orbitPitch, .025, .91);
    const horizontal = this.freeBoom * Math.cos(elevation);
    const dx = -sin * horizontal - cos * side;
    const dz = -cos * horizontal + sin * side;
    const rise = this.freeBoom * Math.sin(elevation);
    const permitted = clip(subject.x, subject.z, subject.x + dx, subject.z + dz, h + .35, h + .35 + rise);
    this.boom = snap || permitted < this.boom ? permitted : this.boom + (permitted - this.boom) * damp(5.2, dt);
    this.eye.set(subject.x + dx * this.boom, h + .35 + rise * this.boom, subject.z + dz * this.boom);
    const lead = (driving ? 2.55 + Math.min(2.35, Math.max(0, subject.speed) * .085) : interior ? 1.1 : 1.8) * (.62 + .38 * this.boom);
    const lookUp = Math.max(0, -.12 - this.orbitPitch) * (2.4 + 5.3 * this.boom);
    // Lead into a grade or turn only while the camera is following the car.
    // Free look keeps the driver's framing, and a retracted boom limits the offset.
    const aligned = Math.abs(angleDelta(subject.yaw, yaw));
    const scale = chase && !reduceMotion && subject.speed > 0 ? clamp(1 - aligned / .4, 0, 1) * this.boom : 0;
    const turnLead = clamp(angleDelta(this.orbitYaw, yaw), -.16, .16) * lead * scale * 1.75;
    const gradeLead = -clamp(subject.pitch, -.12, .12) * lead * scale * .65;
    this.aim.set(subject.x + sin * lead + cos * (turnLead - side * this.boom),
      h + (interior ? .04 : .17) + lookUp + gradeLead,
      subject.z + cos * lead - sin * (turnLead - side * this.boom));
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.eye);
    this.target.copy(this.aim);
    this.camera.lookAt(this.target);
  }
}
