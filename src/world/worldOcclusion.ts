import type {Footprint} from './mapData';

type Point = Readonly<{x: number; y: number; z: number}>;
type Door = Readonly<{x: number; z: number}>;
export type OcclusionBox = Readonly<{
  minX: number; maxX: number; minZ: number; maxZ: number; bottom: number; top: number;
}>;
type Volume = {
  alongX: boolean; face: number; sign: number; distance: number;
  left: number; right: number; bottom: number; top: number;
};

const cellSize = 32;
const reach = 64;
const minimumActorDistance = 35;

/**
 * Use only City massing with a continuous opaque box as its ground-floor model.
 * Storefront recesses, custom landmarks and named venues need their own bounds.
 */
export function opaqueBuildingBoxes(buildings: readonly Footprint[], doors: readonly Door[]): OcclusionBox[] {
  const shells: OcclusionBox[] = [];
  for (const b of buildings) {
    if (b.label || (b.style !== 'house' && b.style !== 'retail') || b.h < 3) continue;
    if (doors.some(door => Math.abs(door.x - b.x) < b.w / 2 + 3 && Math.abs(door.z - b.z) < b.d / 2 + 3)) continue;
    // Keep the test volume inside the visible envelope.
    shells.push({minX: b.x - b.w / 2 + .12, maxX: b.x + b.w / 2 - .12,
      minZ: b.z - b.d / 2 + .12, maxZ: b.z + b.d / 2 - .12, bottom: .08, top: b.h - .16});
  }
  return shells;
}

/** One near face must hide the entire actor. This never affects collision or gameplay. */
export class WorldOcclusion {
  private readonly cells = new Map<number, OcclusionBox[]>();
  private readonly volumes: Volume[] = [];
  private length = 0;
  private x = Infinity;
  private y = Infinity;
  private z = Infinity;
  private directionX = 0;
  private directionZ = 0;

  constructor(boxes: readonly OcclusionBox[]) {
    for (const box of boxes) {
      for (let i = Math.floor((box.minX - reach) / cellSize); i <= Math.floor((box.maxX + reach) / cellSize); i++) {
        for (let j = Math.floor((box.minZ - reach) / cellSize); j <= Math.floor((box.maxZ + reach) / cellSize); j++) {
          const key = this.key(i, j);
          const cell = this.cells.get(key);
          if (cell) cell.push(box);
          else this.cells.set(key, [box]);
        }
      }
    }
  }

  private key(i: number, j: number) { return i * 16384 + j; }

  prepare(eye: Point, direction: Point) {
    const {x, y, z} = eye;
    if (x === this.x && y === this.y && z === this.z && direction.x === this.directionX && direction.z === this.directionZ) return;
    this.x = x;
    this.y = y;
    this.z = z;
    this.directionX = direction.x;
    this.directionZ = direction.z;
    this.length = 0;
    if (y > 13 || y < .3 || direction.x ** 2 + direction.z ** 2 < .25) return;
    const cell = this.cells.get(this.key(Math.floor(x / cellSize), Math.floor(z / cellSize)));
    if (!cell) return;
    for (const box of cell) {
      const outsideX = Math.max(box.minX - x, x - box.maxX);
      const outsideZ = Math.max(box.minZ - z, z - box.maxZ);
      if (Math.max(outsideX, outsideZ) < 2 || Math.max(0, outsideX) ** 2 + Math.max(0, outsideZ) ** 2 > reach ** 2) continue;
      const halfX = (box.maxX - box.minX) * .5, halfZ = (box.maxZ - box.minZ) * .5;
      const deltaX = box.minX + halfX - x, deltaZ = box.minZ + halfZ - z;
      if (direction.x * deltaX + direction.z * deltaZ < -Math.abs(direction.x) * halfX - Math.abs(direction.z) * halfZ) continue;

      const alongX = outsideX >= outsideZ;
      const sign = (alongX ? deltaX : deltaZ) > 0 ? 1 : -1;
      const low = alongX ? box.minX : box.minZ;
      const high = alongX ? box.maxX : box.maxZ;
      const face = sign > 0 ? low : high;
      const sideways = alongX ? z : x;
      const volume = this.volumes[this.length] ?? (this.volumes[this.length] = {
        alongX, sign, face, distance: 0, left: 0, right: 0, bottom: 0, top: 0,
      });
      volume.alongX = alongX;
      volume.sign = sign;
      volume.face = face;
      volume.distance = sign * (face - (alongX ? x : z));
      volume.left = sideways - (alongX ? box.minZ : box.minX);
      volume.right = (alongX ? box.maxZ : box.maxX) - sideways;
      volume.bottom = y - box.bottom;
      volume.top = box.top - y;
      this.length++;
    }
  }

  /** x/y/z are the center of a conservative, axis-aligned model envelope. */
  hidden(x: number, y: number, z: number, halfXZ: number, halfY: number) {
    const dx = x - this.x, dz = z - this.z;
    if (!this.length || dx * dx + dz * dz < minimumActorDistance ** 2) return false;
    const dy = y - this.y;
    for (let i = 0; i < this.length; i++) {
      const v = this.volumes[i];
      if (v.sign * ((v.alongX ? x : z) - v.face) <= halfXZ) continue;
      const depth = v.sign * (v.alongX ? dx : dz);
      const lateral = v.alongX ? dz : dx;
      // The farthest corner from each plane defines whether that entire bound
      // fits inside the shadow cast by this face as seen from the camera.
      const lateralRadius = v.distance * halfXZ;
      const verticalRadius = v.distance * halfY;
      const horizontal = lateral * v.distance;
      const vertical = dy * v.distance;
      if (v.left * depth + horizontal <= Math.abs(v.left) * halfXZ + lateralRadius ||
          v.right * depth - horizontal <= Math.abs(v.right) * halfXZ + lateralRadius ||
          v.bottom * depth + vertical <= Math.abs(v.bottom) * halfXZ + verticalRadius ||
          v.top * depth - vertical <= Math.abs(v.top) * halfXZ + verticalRadius) continue;
      return true;
    }
    return false;
  }
}
