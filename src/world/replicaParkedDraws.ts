import { Box3, DynamicDrawUsage, InstancedBufferAttribute, InstancedInterleavedBuffer, InstancedMesh,
  Frustum, InterleavedBufferAttribute, Matrix4, type Group, type Object3D, type Plane } from 'three';
import { boxClipMask, boxOutsidePlane } from '../core/frustumBounds';

type ParkedDraw = {
  source: InstancedMesh;
  view: InstancedMesh;
  worldMatrix: Matrix4;
  sourceVersion: number;
  sourceCount: number;
  sourceMask: number;
  liveCount: number;
  bounds: Box3[];
  batchBounds: Box3;
  rejectingPlanes: Int8Array;
  frustumRevision: number;
  slots: Int32Array;
  slotVersions: Int32Array;
  active: boolean;
};

function rejectingPlane(box: Box3, planes: readonly Plane[], previous: number, edgeMask: number) {
  // Most archived trim is outside the view. Check the last rejecting plane
  // first, and still test every other plane whenever that rejection expires.
  if (previous >= 0 && (edgeMask & (1 << previous)) && boxOutsidePlane(box, planes[previous])) return previous;
  while (edgeMask) {
    const bit = edgeMask & -edgeMask;
    edgeMask ^= bit;
    const p = 31 - Math.clz32(bit);
    if (p !== previous && boxOutsidePlane(box, planes[p])) return p;
  }
  return -1;
}

/** Compact the software render view while leaving the archive's instance IDs
 * and matrices available to the parking and theft systems. */
export class ReplicaParkedDraws {
  private readonly tiles = new WeakMap<Group, ParkedDraw[]>();
  private readonly transform = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly updatedParents = new WeakMap<Object3D, number>();
  private frustumRevision = 0;
  private frame = 0;

  prepare(tile: Group) {
    if (this.tiles.has(tile)) return;
    const draws: ParkedDraw[] = [];
    tile.traverse(source => {
      if (!(source instanceof InstancedMesh) || source.userData.group !== 'parked' || !source.frustumCulled ||
          source.instanceColor || source.morphTexture || source.instanceMatrix.count < 2 ||
          Object.values(source.geometry.attributes).some(attribute => attribute instanceof InstancedBufferAttribute ||
            attribute instanceof InterleavedBufferAttribute && attribute.data instanceof InstancedInterleavedBuffer) ||
          (Array.isArray(source.material) ? source.material : [source.material]).some(material => material.transparent)) return;
      if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
      if (!source.geometry.boundingBox || source.geometry.boundingBox.isEmpty()) return;

      const capacity = source.instanceMatrix.count;
      const view = new InstancedMesh(source.geometry, source.material, capacity);
      view.name = 'Replica visible parked instances';
      view.count = 0;
      view.visible = false;
      view.frustumCulled = false;
      view.matrixAutoUpdate = false;
      view.renderOrder = source.renderOrder;
      view.instanceMatrix.setUsage(DynamicDrawUsage);
      view.instanceMatrix.onUpload(() => view.instanceMatrix.clearUpdateRanges());
      draws.push({ source, view, worldMatrix: new Matrix4(), sourceVersion: -1, sourceCount: -1,
        sourceMask: 0, liveCount: 0, bounds: Array.from({ length: capacity }, () => new Box3()),
        batchBounds: new Box3(), rejectingPlanes: new Int8Array(capacity).fill(-1), frustumRevision: -1,
        slots: new Int32Array(capacity).fill(-1), slotVersions: new Int32Array(capacity).fill(-1), active: false });
    });
    for (const {source, view} of draws) source.add(view);
    this.tiles.set(tile, draws);
  }

  update(tiles: Iterable<Group>, frustum: Frustum, active: boolean) {
    const frame = ++this.frame;
    if (active && !this.frustum.planes.every((plane, i) => plane.equals(frustum.planes[i]))) {
      this.frustum.copy(frustum);
      this.frustumRevision++;
    }
    for (const tile of tiles) {
      for (const draw of this.tiles.get(tile) ?? []) {
        const { source, view, worldMatrix, bounds, batchBounds, slots, slotVersions, rejectingPlanes } = draw;
        if (draw.active !== active) {
          draw.active = active;
          if (active) {
            draw.sourceMask = view.layers.mask = source.layers.mask;
            source.layers.mask = 0;
            draw.frustumRevision = -1;
          } else {
            source.layers.mask = draw.sourceMask;
            view.visible = false;
          }
        }
        if (!active || !source.visible) continue;
        const parent = source.parent;
        if (parent && this.updatedParents.get(parent) !== frame) {
          parent.updateWorldMatrix(true, false);
          this.updatedParents.set(parent, frame);
        }
        source.updateWorldMatrix(false, false);
        const instance = source.instanceMatrix;
        const refresh = instance.version !== draw.sourceVersion || source.count !== draw.sourceCount ||
          !worldMatrix.equals(source.matrixWorld);
        if (!refresh && draw.frustumRevision === this.frustumRevision) continue;
        draw.frustumRevision = this.frustumRevision;
        if (refresh) {
          draw.sourceVersion = instance.version;
          draw.sourceCount = source.count;
          draw.liveCount = 0;
          worldMatrix.copy(source.matrixWorld);
          batchBounds.makeEmpty();
          for (let i = 0; i < source.count; i++) {
            source.getMatrixAt(i, this.transform);
            // The lease hides the original car with a zero-scale transform.
            if (this.transform.getMaxScaleOnAxis() === 0) {
              bounds[i].makeEmpty();
            } else {
              this.transform.premultiply(worldMatrix);
              bounds[i].copy(source.geometry.boundingBox!).applyMatrix4(this.transform).expandByScalar(.025);
              batchBounds.union(bounds[i]);
              draw.liveCount++;
            }
          }
        }
        // Avoid a sweep over every instance when the entire parking row is
        // behind or beside the chase camera. Keep the archive slots intact.
        const edges = draw.liveCount ? boxClipMask(batchBounds, frustum.planes) : -1;
        if (edges < 0) {
          view.count = 0;
          view.visible = false;
          continue;
        }
        if (!edges && !refresh && view.visible && view.count === draw.liveCount) continue;
        const target = view.instanceMatrix;
        let count = 0, first = Infinity, end = 0;
        for (let i = 0; i < source.count; i++) {
          if (bounds[i].isEmpty()) continue;
          const plane = edges ? rejectingPlane(bounds[i], frustum.planes, rejectingPlanes[i], edges) : -1;
          rejectingPlanes[i] = plane;
          if (plane >= 0) continue;
          const from = i * 16, to = count * 16;
          const stale = slotVersions[count] !== instance.version;
          if (slots[count] !== i || stale && !sameMatrix(instance.array, from, target.array, to)) {
            slots[count] = i;
            for (let channel = 0; channel < 16; channel++) target.array[to + channel] = instance.array[from + channel];
            first = Math.min(first, to);
            end = to + 16;
          }
          slotVersions[count] = instance.version;
          count++;
        }
        view.count = count;
        view.visible = count > 0;
        if (end > first) {
          target.addUpdateRange(first, end - first);
          target.needsUpdate = true;
        }
      }
    }
  }
}

function sameMatrix(source: ArrayLike<number>, from: number, target: ArrayLike<number>, to: number) {
  for (let channel = 0; channel < 16; channel++) {
    if (source[from + channel] !== target[to + channel]) return false;
  }
  return true;
}
