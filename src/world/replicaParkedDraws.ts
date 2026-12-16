import { Box3, DynamicDrawUsage, InstancedBufferAttribute, InstancedInterleavedBuffer, InstancedMesh,
  InterleavedBufferAttribute, Matrix4, type Frustum, type Group } from 'three';

type ParkedDraw = {
  source: InstancedMesh;
  view: InstancedMesh;
  worldMatrix: Matrix4;
  sourceVersion: number;
  sourceCount: number;
  sourceMask: number;
  bounds: Box3[];
  slots: Int32Array;
  active: boolean;
};

/** Compact the software render view while leaving the archive's instance IDs
 * and matrices available to the parking and theft systems. */
export class ReplicaParkedDraws {
  private readonly tiles = new WeakMap<Group, ParkedDraw[]>();
  private readonly transform = new Matrix4();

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
      draws.push({ source, view, worldMatrix: new Matrix4(), sourceVersion: -1, sourceCount: -1,
        sourceMask: 0, bounds: Array.from({ length: capacity }, () => new Box3()), slots: new Int32Array(capacity).fill(-1), active: false });
    });
    for (const {source, view} of draws) source.add(view);
    this.tiles.set(tile, draws);
  }

  update(tiles: Iterable<Group>, frustum: Frustum, active: boolean) {
    for (const tile of tiles) {
      for (const draw of this.tiles.get(tile) ?? []) {
        const { source, view, worldMatrix, bounds, slots } = draw;
        if (draw.active !== active) {
          draw.active = active;
          if (active) {
            draw.sourceMask = view.layers.mask = source.layers.mask;
            source.layers.mask = 0;
          } else {
            source.layers.mask = draw.sourceMask;
            view.visible = false;
          }
        }
        if (!active || !source.visible) continue;
        source.updateWorldMatrix(true, false);
        const instance = source.instanceMatrix;
        const refresh = instance.version !== draw.sourceVersion || source.count !== draw.sourceCount ||
          !worldMatrix.equals(source.matrixWorld);
        if (refresh) {
          draw.sourceVersion = instance.version;
          draw.sourceCount = source.count;
          worldMatrix.copy(source.matrixWorld);
          for (let i = 0; i < source.count; i++) {
            source.getMatrixAt(i, this.transform);
            // The lease hides the original car with a zero-scale transform.
            if (this.transform.getMaxScaleOnAxis() === 0) {
              bounds[i].makeEmpty();
            } else {
              this.transform.premultiply(worldMatrix);
              bounds[i].copy(source.geometry.boundingBox!).applyMatrix4(this.transform).expandByScalar(.025);
            }
          }
        }
        const target = view.instanceMatrix;
        let count = 0, first = Infinity, end = 0;
        for (let i = 0; i < source.count; i++) {
          if (bounds[i].isEmpty() || !frustum.intersectsBox(bounds[i])) continue;
          if (refresh || slots[count] !== i) {
            slots[count] = i;
            target.array.set(instance.array.subarray(i * 16, (i + 1) * 16), count * 16);
            first = Math.min(first, count * 16);
            end = (count + 1) * 16;
          }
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
