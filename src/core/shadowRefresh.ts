import type {Quality} from './graphics';

const turning = Math.cos(.034);
const fastTurn = Math.cos(.24);

/** Keep the static world shadow map across frames while the view settles. */
export class ShadowRefresh {
  private capturedAt = -Infinity;
  private x = 0;
  private z = 0;
  private eyeX = 0;
  private eyeZ = 0;
  private forwardX = 0;
  private forwardY = 0;
  private forwardZ = 0;

  invalidate() {
    this.capturedAt = -Infinity;
  }

  update(time: number, x: number, z: number, view: readonly number[], quality: Quality, wet: number, cut: boolean) {
    const elapsed = time - this.capturedAt;
    const dx = x - this.x, dz = z - this.z;
    const cameraX = view[12] - this.eyeX, cameraZ = view[14] - this.eyeZ;
    const travel = Math.max(dx*dx + dz*dz,cameraX*cameraX + cameraZ*cameraZ);
    const alignment = view[8]*this.forwardX + view[9]*this.forwardY + view[10]*this.forwardZ;
    const cinematic = quality === 'cinematic';
    const moving = travel > .36 || alignment < turning;
    // Actors use their own contact shadows. Small wind and sunlight changes
    // can share the last projected map until the next scheduled refresh.
    const interval = (moving ? (cinematic ? .064 : .080) : (cinematic ? .10 : .13)) + wet*.07;
    const quickTravel = 2.5 + wet*2;
    if (!cut && elapsed >= 0 && elapsed < interval && travel < quickTravel*quickTravel && alignment >= fastTurn) return false;

    this.capturedAt = time;
    this.x = x;
    this.z = z;
    this.eyeX = view[12];
    this.eyeZ = view[14];
    this.forwardX = view[8];
    this.forwardY = view[9];
    this.forwardZ = view[10];
    return true;
  }
}
