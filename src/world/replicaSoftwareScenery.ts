import { Box3, BufferAttribute, BufferGeometry, Camera, DynamicDrawUsage, Frustum, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';

const cellWidth = 48;
const largeMesh = 192;
const retainedGroups = new Set(['terrain', 'water', 'streetscape', 'markings', 'parked']);
const reuseTravelSquared = 1.25 ** 2;
const reuseHeadingCosine = Math.cos(Math.PI / 144);
type Indices = Uint8Array | Uint16Array | Uint32Array;
type Cell = { bounds: Box3; indices: Indices; visible: boolean };
type VisibleMesh = {
  mesh: Mesh;
  cells: Cell[];
  index: BufferAttribute;
  drawIndices: Indices;
  landmark: boolean;
};

/** Compact only the index buffers of the software renderer's visible scene. */
export class ReplicaSoftwareScenery {
  private readonly tiles = new WeakMap<Group, VisibleMesh[]>();
  private readonly frustum = new Frustum();
  private readonly clip = new Matrix4();
  private readonly cameraPoint = new Vector3();
  private readonly lastTransform = new Matrix4();
  private readonly lastProjection = new Matrix4();
  private lastScenes?: Iterable<Group>;
  private lastReach = 0;

  prepare(scene: Group) {
    scene.updateMatrixWorld(true);
    const prepared: VisibleMesh[] = [];
    const pointA = new Vector3(), pointB = new Vector3(), pointC = new Vector3();
    scene.traverse(node => {
      if (!(node instanceof Mesh) || node instanceof InstancedMesh || !node.visible || retainedGroups.has(node.userData.group)) return;
      const source: BufferGeometry = node.geometry;
      const sourceIndex = source.getIndex();
      const positions = source.getAttribute('position');
      if (!sourceIndex || !positions || sourceIndex.count < 3 * largeMesh || source.groups.length ||
          source.drawRange.start !== 0 || source.drawRange.count !== Infinity) return;
      const indices = sourceIndex.array;
      if (!(indices instanceof Uint8Array || indices instanceof Uint16Array || indices instanceof Uint32Array)) return;
      const cells = new Map<string, { bounds: Box3; entries: number[] }>();
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2];
        pointA.fromBufferAttribute(positions, a).applyMatrix4(node.matrixWorld);
        pointB.fromBufferAttribute(positions, b).applyMatrix4(node.matrixWorld);
        pointC.fromBufferAttribute(positions, c).applyMatrix4(node.matrixWorld);
        const x = Math.floor((pointA.x + pointB.x + pointC.x) / (3 * cellWidth));
        const z = Math.floor((pointA.z + pointB.z + pointC.z) / (3 * cellWidth));
        const key = `${x}_${z}`;
        const cell = cells.get(key) ?? { bounds: new Box3(), entries: [] };
        cell.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
        cell.entries.push(a, b, c);
        cells.set(key, cell);
      }
      if (cells.size <= 1) return;
      const arrayType = indices.constructor as Uint32ArrayConstructor | Uint16ArrayConstructor | Uint8ArrayConstructor;
      const landmark=node.userData.group==='landmarks';
      const cellBuffers = [...cells.values()].map(({ bounds, entries }) => ({
        bounds: bounds.expandByScalar(landmark?12:6), indices: new arrayType(entries), visible: true,
      }));
      const drawIndices = indices.slice();
      const index = new BufferAttribute(drawIndices, 1).setUsage(DynamicDrawUsage);
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
      geometry.boundingBox = source.boundingBox?.clone() ?? null;
      geometry.boundingSphere = source.boundingSphere?.clone() ?? null;
      geometry.setIndex(index);
      node.geometry = geometry;
      prepared.push({ mesh: node, cells: cellBuffers, index, drawIndices, landmark });
    });
    this.tiles.set(scene, prepared);
  }

  update(camera: Camera, scenes: Iterable<Group>, reach: number, compactLow = false, aerial = false) {
    camera.updateMatrixWorld();
    const previous = this.lastTransform.elements, current = camera.matrixWorld.elements;
    if (compactLow && scenes===this.lastScenes && reach===this.lastReach &&
        this.lastProjection.equals(camera.projectionMatrix) &&
        (current[12]-previous[12])**2+(current[13]-previous[13])**2+(current[14]-previous[14])**2<reuseTravelSquared &&
        current[8]*previous[8]+current[9]*previous[9]+current[10]*previous[10]>reuseHeadingCosine &&
        current[4]*previous[4]+current[5]*previous[5]+current[6]*previous[6]>reuseHeadingCosine) return;
    this.lastScenes=compactLow?scenes:undefined;
    this.lastReach=reach;
    if(compactLow){
      this.lastProjection.copy(camera.projectionMatrix);
      this.lastTransform.copy(camera.matrixWorld);
    }
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.clip);
    this.cameraPoint.copy(camera.position);
    const detail = compactLow ? Math.max(108, reach*.65) : Math.max(120, reach*.76);
    for (const tile of scenes) {
      for (const { mesh, cells, index, drawIndices, landmark } of this.tiles.get(tile) ?? []) {
        let changed = false;
        let count = 0;
        for (const cell of cells) {
          const { min, max } = cell.bounds;
          const dx = Math.max(0, min.x - this.cameraPoint.x, this.cameraPoint.x - max.x);
          const dz = Math.max(0, min.z - this.cameraPoint.z, this.cameraPoint.z - max.z);
          // High and Ultra flyovers still use frustum culling. The street
          // radius would slice large roofs that remain visible from above.
          const limit = aerial ? Infinity : detail + (cell.visible ? 12 : 0);
          const visible = landmark ? !compactLow||this.frustum.intersectsBox(cell.bounds) :
            dx * dx + dz * dz <= limit * limit && this.frustum.intersectsBox(cell.bounds);
          changed ||= cell.visible !== visible;
          cell.visible = visible;
          if (visible) count += cell.indices.length;
        }
        if (!changed) continue;
        mesh.geometry.setDrawRange(0, count);
        mesh.visible = count > 0;
        if (!count) continue;
        let offset = 0;
        for (const cell of cells) {
          if (!cell.visible) continue;
          drawIndices.set(cell.indices, offset);
          offset += cell.indices.length;
        }
        index.clearUpdateRanges();
        index.addUpdateRange(0, count);
        index.needsUpdate = true;
      }
    }
  }
}
