import { Box3, BufferAttribute, BufferGeometry, Camera, DynamicDrawUsage, Frustum, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';

const cellWidth = 48;
const clipCellWidth = cellWidth / 2;
const largeMesh = 192;
const retainedGroups = new Set(['water', 'parked']);
const viewportGroups = new Set(['terrain', 'streetscape', 'markings']);
const reuseTravelSquared = 1.25 ** 2;
const reuseHeadingCosine = Math.cos(Math.PI / 144);
const guardAngle = .04;
const guardScale = (scale: number) => {
  const halfAngle = Math.atan(1 / Math.abs(scale));
  return 1 / (Math.tan(Math.min(Math.PI / 2 - .001, halfAngle + guardAngle)) * Math.abs(scale));
};
type Indices = Uint8Array | Uint16Array | Uint32Array;
type ClipCell = { bounds: Box3; indices: Indices; visible: boolean };
type Cell = ClipCell & { clips?: ClipCell[] };
type GeometryCell = { bounds: Box3; entries: number[] };
type GeometryParent = GeometryCell & { clips?: Map<number,GeometryCell> };
type VisibleMesh = {
  mesh: Mesh;
  cells: Cell[];
  index: BufferAttribute;
  sourceOrder?: Indices;
  drawIndices: Indices;
  landmark: boolean;
};

/** Compact only the index buffers of the software renderer's visible scene. */
export class ReplicaSoftwareScenery {
  private readonly tiles = new WeakMap<Group, VisibleMesh[]>();
  private readonly viewportPrepared = new WeakSet<Group>();
  private readonly frustum = new Frustum();
  private readonly guardedFrustum = new Frustum();
  private readonly clip = new Matrix4();
  private readonly cameraPoint = new Vector3();
  private readonly lastTransform = new Matrix4();
  private readonly lastProjection = new Matrix4();
  private lastScenes?: Iterable<Group>;
  private lastReach = 0;

  prepare(scene: Group, includeViewport = true) {
    this.tiles.set(scene, this.partition(scene, true, includeViewport));
    if (includeViewport) this.viewportPrepared.add(scene);
  }

  prepareViewport(scene: Group) {
    if (this.viewportPrepared.has(scene)) return;
    this.viewportPrepared.add(scene);
    const viewport = this.partition(scene, false, true);
    this.tiles.set(scene, [...this.tiles.get(scene) ?? [], ...viewport]);
  }

  private partition(scene: Group, includeScenery: boolean, includeViewport: boolean) {
    scene.updateMatrixWorld(true);
    const prepared: VisibleMesh[] = [];
    const viewportSources = new Set<BufferGeometry>();
    const pointA = new Vector3(), pointB = new Vector3(), pointC = new Vector3();
    scene.traverse(node => {
      if (!(node instanceof Mesh) || node instanceof InstancedMesh || !node.visible || retainedGroups.has(node.userData.group)) return;
      const viewportOnly=viewportGroups.has(node.userData.group);
      if (viewportOnly ? !includeViewport : !includeScenery) return;
      const source: BufferGeometry = node.geometry;
      const sourceIndex = source.getIndex();
      const positions = source.getAttribute('position');
      if (!sourceIndex || !positions || sourceIndex.count < 3 * largeMesh || source.groups.length ||
          source.drawRange.start !== 0 || source.drawRange.count !== Infinity) return;
      const indices = sourceIndex.array;
      if (!(indices instanceof Uint8Array || indices instanceof Uint16Array || indices instanceof Uint32Array)) return;
      const landmark=node.userData.group==='landmarks';
      const clipOpaque=!landmark && (Array.isArray(node.material)?node.material:[node.material])
        .every(material=>!material.transparent && material.depthWrite && material.depthTest);
      if(viewportOnly&&!clipOpaque)return;
      const cells = new Map<string,GeometryParent>();
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2];
        pointA.fromBufferAttribute(positions, a).applyMatrix4(node.matrixWorld);
        pointB.fromBufferAttribute(positions, b).applyMatrix4(node.matrixWorld);
        pointC.fromBufferAttribute(positions, c).applyMatrix4(node.matrixWorld);
        const sumX=pointA.x+pointB.x+pointC.x, sumZ=pointA.z+pointB.z+pointC.z;
        const x=Math.floor(sumX/(3*cellWidth)), z=Math.floor(sumZ/(3*cellWidth));
        const key = `${x}_${z}`;
        const cell:GeometryParent = cells.get(key) ?? { bounds: new Box3(), entries: [] };
        cell.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
        cell.entries.push(a, b, c);
        if(clipOpaque){
          const quadrant=(Math.floor(sumX/(3*clipCellWidth))-2*x)*2+Math.floor(sumZ/(3*clipCellWidth))-2*z;
          const clips=cell.clips??=new Map();
          const clip=clips.get(quadrant)??{bounds:new Box3(),entries:[]};
          clip.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
          clip.entries.push(a,b,c);
          clips.set(quadrant,clip);
        }
        cells.set(key, cell);
      }
      if (cells.size <= 1) return;
      const arrayType = indices.constructor as Uint32ArrayConstructor | Uint16ArrayConstructor | Uint8ArrayConstructor;
      const cellBuffers = [...cells.values()].map(({ bounds, entries, clips }) => ({
        bounds: bounds.expandByScalar(landmark?12:6), indices: new arrayType(entries), visible: true,
        ...(clips&&clips.size>1?{clips:[...clips.values()].map(clip=>({
          bounds:clip.bounds.expandByScalar(6),indices:new arrayType(clip.entries),visible:true,
        }))}:{}),
      }));
      const drawIndices = indices.slice();
      const index = new BufferAttribute(drawIndices, 1).setUsage(DynamicDrawUsage);
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
      geometry.boundingBox = source.boundingBox?.clone() ?? null;
      geometry.boundingSphere = source.boundingSphere?.clone() ?? null;
      geometry.setIndex(index);
      node.geometry = geometry;
      if (viewportOnly) viewportSources.add(source);
      prepared.push({mesh:node,cells:cellBuffers,index,sourceOrder:viewportOnly?indices:undefined,drawIndices,landmark});
    });
    if (viewportSources.size) {
      // A tile entering Low from High can already have GPU buffers for the
      // previous index. Release geometries that no mesh still references.
      scene.traverse(node => { if (node instanceof Mesh) viewportSources.delete(node.geometry); });
      for (const source of viewportSources) source.dispose();
    }
    return prepared;
  }

  update(camera: Camera, scenes: Iterable<Group>, reach: number, compactLow = false, aerial = false) {
    camera.updateMatrixWorld();
    const previous = this.lastTransform.elements, current = camera.matrixWorld.elements;
    if (compactLow && scenes===this.lastScenes && reach===this.lastReach &&
        this.lastProjection.equals(camera.projectionMatrix) &&
        (current[12]-previous[12])**2+(current[13]-previous[13])**2+(current[14]-previous[14])**2<reuseTravelSquared &&
        current[8]*previous[8]+current[9]*previous[9]+current[10]*previous[10]>reuseHeadingCosine &&
        current[4]*previous[4]+current[5]*previous[5]+current[6]*previous[6]>reuseHeadingCosine) return;
    const clipModeChanged=!!this.lastScenes!==compactLow;
    this.lastScenes=compactLow?scenes:undefined;
    this.lastReach=reach;
    if(compactLow){
      this.lastProjection.copy(camera.projectionMatrix);
      this.lastTransform.copy(camera.matrixWorld);
    }
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.clip);
    if(compactLow){
      // Whole-tile ground can stay visible well beyond the building detail
      // radius. Widen both angles for the cached camera transform, including
      // the nearly vertical viewport portraits used on narrow handsets.
      const projection=this.clip.copy(camera.projectionMatrix).elements;
      const xScale=guardScale(projection[0]),yScale=guardScale(projection[5]);
      for(let column=0;column<projection.length;column+=4){
        projection[column]*=xScale;
        projection[column+1]*=yScale;
      }
      this.clip.multiply(camera.matrixWorldInverse);
      this.guardedFrustum.setFromProjectionMatrix(this.clip);
    }
    this.cameraPoint.copy(camera.position);
    const detail = compactLow ? Math.max(108, reach*.65) : Math.max(120, reach*.76);
    for (const tile of scenes) {
      for (const {mesh,cells,index,sourceOrder,drawIndices,landmark} of this.tiles.get(tile) ?? []) {
        if(sourceOrder&&!compactLow){
          if(clipModeChanged){
            drawIndices.set(sourceOrder);
            mesh.geometry.setDrawRange(0,Infinity);
            mesh.visible=true;
            index.clearUpdateRanges();
            index.needsUpdate=true;
          }
          continue;
        }
        const view=sourceOrder?this.guardedFrustum:this.frustum;
        let changed = clipModeChanged;
        let count = 0;
        for (const cell of cells) {
          const { min, max } = cell.bounds;
          const dx = Math.max(0, min.x - this.cameraPoint.x, this.cameraPoint.x - max.x);
          const dz = Math.max(0, min.z - this.cameraPoint.z, this.cameraPoint.z - max.z);
          // High and Ultra flyovers still use frustum culling. The street
          // radius would slice large roofs that remain visible from above.
          const limit = aerial||sourceOrder ? Infinity : detail + (cell.visible ? 12 : 0);
          const visible = landmark ? !compactLow||view.intersectsBox(cell.bounds) :
            dx * dx + dz * dz <= limit * limit && view.intersectsBox(cell.bounds);
          changed ||= cell.visible !== visible;
          cell.visible = visible;
          if (!visible) continue;
          if(compactLow&&cell.clips){
            // The parent still selects the original reach. Tight bounds below
            // it only reject triangles wholly outside the low camera frustum.
            for (const clip of cell.clips) {
              const inView=view.intersectsBox(clip.bounds);
              changed ||= clip.visible!==inView;
              clip.visible=inView;
              if(inView)count+=clip.indices.length;
            }
          } else count += cell.indices.length;
        }
        if (!changed) continue;
        mesh.geometry.setDrawRange(0, count);
        mesh.visible = count > 0;
        if (!count) continue;
        let offset = 0;
        for (const cell of cells) {
          if (!cell.visible) continue;
          if(compactLow&&cell.clips){
            for(const clip of cell.clips){
              if(!clip.visible)continue;
              drawIndices.set(clip.indices,offset);
              offset+=clip.indices.length;
            }
          }else{
            drawIndices.set(cell.indices, offset);
            offset += cell.indices.length;
          }
        }
        index.clearUpdateRanges();
        index.addUpdateRange(0, count);
        index.needsUpdate = true;
      }
    }
  }
}
