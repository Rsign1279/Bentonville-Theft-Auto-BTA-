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

  fixed(eye: CameraPoint, aim: CameraPoint) {
    this.resetFov();
    this.camera.position.set(...eye);
    this.target.set(...aim);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
  }

  update(subject: CameraSubject, yaw: number, pitch: number, kind: string, cockpit: boolean,
    interior: boolean, snap: boolean, dt: number, clip: CameraClip, reduceMotion = false) {
    const driving = kind !== '';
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
      this.eye.set(.46, sports ? 1.255 : 1.385, -.31).applyEuler(this.chassis);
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

    const distance = driving ? 6.15 + Math.min(2.35, speed * .074) : interior ? 2.4 : 3.65;
    this.freeBoom = snap ? distance : this.freeBoom + (distance - this.freeBoom) * damp(4.8, dt);
    const side = driving ? 0 : .61;
    const carHeight = kind === 'GT' || kind === 'Sprint' ? 1.01 : kind === 'Bike' ? 1.32 : 1.12;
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
