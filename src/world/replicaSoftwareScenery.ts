import { Box3, BufferAttribute, BufferGeometry, Camera, DynamicDrawUsage, FrontSide, Frustum, Group, InstancedMesh,
  Material, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, SkinnedMesh, Vector3 } from 'three';

const cellWidth = 48;
const clipSubdivisions = 4;
const clipCellWidth = cellWidth / clipSubdivisions;
const largeMesh = 192;
const retainedGroups = new Set(['water', 'parked']);
const viewportGroups = new Set(['terrain', 'streetscape', 'markings']);
const reuseTravel = 1.25;
const reuseTravelSquared = reuseTravel ** 2;
const clipPadding = 1.38;
const reuseRotationTrace = 1 + 2*Math.cos(Math.PI / 144);
const reuseLensAngle = .009;
const guardAngle = .04;
const guardScale = (scale: number) => {
  const halfAngle = Math.atan(1 / Math.abs(scale));
  return 1 / (Math.tan(Math.min(Math.PI / 2 - .001, halfAngle + guardAngle)) * Math.abs(scale));
};
const widerProjection = (scale:number, angle:number) =>
  1 / Math.tan(Math.min(Math.PI / 2 - .001, Math.atan(1 / Math.abs(scale)) + angle));
type Indices = Uint8Array | Uint16Array | Uint32Array;
type RoofBackfaces = { lowestFace: number; offsets: number[] };
type ClipCell = { bounds: Box3; indices: Indices; visible: boolean; drawIndices: Indices;
  belowRoof?: { lowestFace: number; indices: Indices } };
type Cell = ClipCell & { clips?: ClipCell[]; partial: boolean };
type GeometryCell = { bounds: Box3; entries: number[]; roofBackfaces?: RoofBackfaces };
type GeometryParent = GeometryCell & { clips?: Map<number,GeometryCell> };
type IndexArray = Uint32ArrayConstructor | Uint16ArrayConstructor | Uint8ArrayConstructor;
type VisibleMesh = {
  mesh: Mesh;
  cells: Cell[];
  index: BufferAttribute;
  sourceOrder?: Indices;
  drawIndices: Indices;
  packed: Indices[];
  nextPacked: Indices[];
  landmark: boolean;
  staticRoof?: { material: MeshStandardMaterial; transform: Matrix4 };
};

const archiveRoof = /^roof_(?:white|grey|dark|peel|gravel|copper|silver)$/;

function noteRoofFace(cell: GeometryCell, y: number) {
  const faces = cell.roofBackfaces ??= { lowestFace: y, offsets: [] };
  faces.lowestFace = Math.min(faces.lowestFace, y);
  faces.offsets.push(cell.entries.length);
}

function clipCell(cell: GeometryCell, padding: number, Index: IndexArray): ClipCell {
  const indices = new Index(cell.entries);
  const result: ClipCell = { bounds: cell.bounds.expandByScalar(padding), indices, drawIndices: indices, visible: true };
  const faces = cell.roofBackfaces;
  if (faces) {
    const retained = new Index(indices.length - 3 * faces.offsets.length);
    let read = 0, write = 0;
    for (const offset of faces.offsets) {
      if (offset > read) {
        retained.set(indices.subarray(read, offset), write);
        write += offset - read;
      }
      read = offset + 3;
    }
    retained.set(indices.subarray(read), write);
    result.belowRoof = { lowestFace: faces.lowestFace, indices: retained };
  }
  return result;
}

function updateRoofIndices(cell: ClipCell, highestEye: number) {
  if (!cell.belowRoof) return false;
  const indices = highestEye < cell.belowRoof.lowestFace ? cell.belowRoof.indices : cell.indices;
  if (indices === cell.drawIndices) return false;
  cell.drawIndices = indices;
  return true;
}

/** Return -1 outside, otherwise the planes any child still needs to test. */
function frustumClipMask(view: Frustum, bounds: Box3) {
  const { min, max } = bounds;
  let mask = 0;
  for (let i = 0; i < view.planes.length; i++) {
    const plane = view.planes[i];
    const {x,y,z} = plane.normal;
    if (x*(x>=0?max.x:min.x)+y*(y>=0?max.y:min.y)+z*(z>=0?max.z:min.z)+plane.constant < 0) return -1;
    if (x*(x>=0?min.x:max.x)+y*(y>=0?min.y:max.y)+z*(z>=0?min.z:max.z)+plane.constant < 0) mask |= 1 << i;
  }
  return mask;
}

function intersectsEdgePlanes(view: Frustum, {min,max}: Box3, mask: number) {
  while (mask) {
    const bit = mask & -mask;
    mask ^= bit;
    const {normal:{x,y,z},constant} = view.planes[31 - Math.clz32(bit)];
    if (x*(x>=0?max.x:min.x)+y*(y>=0?max.y:min.y)+z*(z>=0?max.z:min.z)+constant < 0) return false;
  }
  return true;
}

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
  private minimumScaleX=0;
  private minimumScaleY=0;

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
      const clipOpaque=(Array.isArray(node.material)?node.material:[node.material])
        .every(material=>!material.transparent && material.depthWrite && material.depthTest);
      if(viewportOnly&&!clipOpaque)return;
      const material=node.material;
      // The GPU reverses its winding rule for mirrored transforms. Limit this
      // filter to static, single-sided archive roofing without vertex deformation.
      const roof=landmark&&clipOpaque&&material instanceof MeshStandardMaterial&&archiveRoof.test(material.name)&&
        material.side===FrontSide&&material.opacity===1&&!material.displacementMap&&
        material.onBeforeCompile===Material.prototype.onBeforeCompile&&!(node instanceof SkinnedMesh)&&
        !source.morphAttributes.position?.length&&node.matrixWorld.determinant()>0;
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
        const roofBackface=roof&&pointA.y===pointB.y&&pointA.y===pointC.y&&
          (pointB.z-pointA.z)*(pointC.x-pointA.x)>(pointB.x-pointA.x)*(pointC.z-pointA.z);
        if(roofBackface)noteRoofFace(cell,pointA.y);
        cell.entries.push(a, b, c);
        if(clipOpaque){
          const localX=Math.floor(sumX/(3*clipCellWidth))-clipSubdivisions*x;
          const localZ=Math.floor(sumZ/(3*clipCellWidth))-clipSubdivisions*z;
          const quadrant=localX*clipSubdivisions+localZ;
          const clips=cell.clips??=new Map();
          const clip=clips.get(quadrant)??{bounds:new Box3(),entries:[]};
          clip.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
          if(roofBackface)noteRoofFace(clip,pointA.y);
          clip.entries.push(a,b,c);
          clips.set(quadrant,clip);
        }
        cells.set(key, cell);
      }
      if (cells.size <= 1 && (cells.values().next().value?.clips?.size ?? 0) <= 1) return;
      const arrayType = indices.constructor as IndexArray;
      const cellBuffers = [...cells.values()].map(cell => ({
        ...clipCell(cell,landmark?12:6,arrayType),partial:false,
        ...(cell.clips?{clips:[...cell.clips.values()].map(clip=>clipCell(clip,clipPadding,arrayType))}:{}),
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
      prepared.push({mesh:node,cells:cellBuffers,index,sourceOrder:viewportOnly?indices:undefined,
        drawIndices,packed:[],nextPacked:[],landmark,
        ...(roof&&cellBuffers.some(cell=>cell.belowRoof)?{staticRoof:{material,transform:node.matrixWorld.clone()}}:{})});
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
        this.projectionFits(camera.projectionMatrix) &&
        (current[12]-previous[12])**2+(current[13]-previous[13])**2+(current[14]-previous[14])**2<reuseTravelSquared &&
        current[0]*previous[0]+current[1]*previous[1]+current[2]*previous[2]+
        current[4]*previous[4]+current[5]*previous[5]+current[6]*previous[6]+
        current[8]*previous[8]+current[9]*previous[9]+current[10]*previous[10]>reuseRotationTrace) return;
    const clipModeChanged=!!this.lastScenes!==compactLow;
    this.lastScenes=compactLow?scenes:undefined;
    this.lastReach=reach;
    if(compactLow){
      this.lastProjection.copy(camera.projectionMatrix);
      this.lastTransform.copy(camera.matrixWorld);
      this.minimumScaleX=widerProjection(camera.projectionMatrix.elements[0],reuseLensAngle);
      this.minimumScaleY=widerProjection(camera.projectionMatrix.elements[5],reuseLensAngle);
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
      // A cached turn can move an edge through an old depth plane. The
      // side guard still holds, and the current GPU projection clips depth.
      this.guardedFrustum.planes[4].constant=Infinity;
      this.guardedFrustum.planes[5].constant=Infinity;
    }
    this.cameraPoint.copy(camera.position);
    const detail = compactLow ? Math.max(108, reach*.65) : Math.max(120, reach*.76);
    for (const tile of scenes) {
      for (const entry of this.tiles.get(tile) ?? []) {
        const {mesh,cells,index,sourceOrder,drawIndices,packed,nextPacked,landmark,staticRoof}=entry;
        if(sourceOrder&&!compactLow){
          if(clipModeChanged){
            drawIndices.set(sourceOrder);
            packed.length=0;
            mesh.geometry.setDrawRange(0,Infinity);
            mesh.visible=true;
            index.clearUpdateRanges();
            index.addUpdateRange(0,drawIndices.length);
            index.needsUpdate=true;
          }
          continue;
        }
        const view=compactLow?this.guardedFrustum:this.frustum;
        // The indices may be reused for the next 1.25 m of chase movement.
        // A flat upward face stays back-facing throughout that eye volume.
        const highestEye=compactLow&&camera instanceof PerspectiveCamera&&staticRoof&&
          mesh.material===staticRoof.material&&staticRoof.material.side===FrontSide&&!staticRoof.material.displacementMap&&
          mesh.matrixWorld.equals(staticRoof.transform)?current[13]+reuseTravel:Infinity;
        let changed = clipModeChanged;
        let count = 0;
        for (const cell of cells) {
          const { min, max } = cell.bounds;
          const dx = Math.max(0, min.x - this.cameraPoint.x, this.cameraPoint.x - max.x);
          const dz = Math.max(0, min.z - this.cameraPoint.z, this.cameraPoint.z - max.z);
          // High and Ultra flyovers still use frustum culling. The street
          // radius would slice large roofs that remain visible from above.
          const limit = aerial||sourceOrder ? Infinity : detail + (cell.visible ? 12 : 0);
          const clips=compactLow?cell.clips:undefined;
          const inRange=landmark||dx * dx + dz * dz <= limit * limit;
          const edgePlanes=!inRange?-1:landmark&&!compactLow?0:clips?frustumClipMask(view,cell.bounds):
            view.intersectsBox(cell.bounds)?0:-1;
          const visible=edgePlanes>=0;
          changed ||= cell.visible !== visible;
          cell.visible = visible;
          if (!visible) continue;
          const partial=!!clips&&edgePlanes>0;
          changed ||= cell.partial!==partial;
          cell.partial=partial;
          if(partial&&clips){
            // Full cells can use the original index order without testing
            // their smaller bounds. Edge cells reject offscreen subcells.
            for (const clip of clips) {
              // Each clip's padded box sits inside the coarser padded box.
              const inView=intersectsEdgePlanes(view,clip.bounds,edgePlanes);
              changed ||= clip.visible!==inView;
              clip.visible=inView;
              if(inView){
                if(clip.belowRoof&&updateRoofIndices(clip,highestEye))changed=true;
                count+=clip.drawIndices.length;
              }
            }
          } else {
            if(cell.belowRoof&&updateRoofIndices(cell,highestEye))changed=true;
            count+=cell.drawIndices.length;
          }
        }
        if (!changed) continue;
        const previousCount=mesh.geometry.drawRange.count;
        mesh.geometry.setDrawRange(0, count);
        mesh.visible = count > 0;
        if (!count) continue;
        nextPacked.length=0;
        for(const cell of cells){
          if(!cell.visible)continue;
          if(cell.partial&&cell.clips){
            for(const clip of cell.clips)if(clip.visible)nextPacked.push(clip.drawIndices);
          }else nextPacked.push(cell.drawIndices);
        }
        let offset = 0;
        let first=0;
        while(first<nextPacked.length&&nextPacked[first]===packed[first])offset+=nextPacked[first++].length;
        let last=nextPacked.length;
        let changedEnd=count;
        if(count===previousCount){
          let previous=packed.length;
          while(last>first&&previous>first&&nextPacked[last-1]===packed[previous-1]){
            changedEnd-=nextPacked[--last].length;
            previous--;
          }
        }
        // Equal chunks at the same buffer offsets are already packed. Preserve
        // earlier pending ranges if another view skipped drawing this tile.
        if(offset<changedEnd){
          index.addUpdateRange(offset,changedEnd-offset);
          for(let i=first;i<last;i++){
            const chunk=nextPacked[i];
            drawIndices.set(chunk,offset);
            offset+=chunk.length;
          }
          index.needsUpdate=true;
        }
        entry.packed=nextPacked;
        entry.nextPacked=packed;
      }
    }
  }

  private projectionFits(projection:Matrix4){
    const previous=this.lastProjection.elements, current=projection.elements;
    // Use the guard angle for modest symmetric chase-camera FOV changes as
    // well as camera motion. Depth clips and asymmetric projections remain exact.
    for(let i=0;i<16;i++)if(i!==0&&i!==5&&current[i]!==previous[i])return false;
    if(current[8]||current[9]||current[11]!==-1)return current[0]===previous[0]&&current[5]===previous[5];
    return Math.abs(current[0])>=this.minimumScaleX&&Math.abs(current[5])>=this.minimumScaleY;
  }
}
