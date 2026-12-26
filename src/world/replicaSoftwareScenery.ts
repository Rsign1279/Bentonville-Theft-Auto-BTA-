import { Box3, BufferAttribute, BufferGeometry, Camera, DynamicDrawUsage, FrontSide, Frustum, Group, InstancedMesh,
  Material, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, SkinnedMesh, Vector3 } from 'three';
import { boxClipMask, boxOutsidePlane } from '../core/frustumBounds';

const identity = new Matrix4();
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
type RoofSlope = { x: number; z: number };
type ShallowRoof = { anchorX: number; anchorZ: number; slopeX: number; slopeZ: number } & RoofBackfaces;
type ClipCell = { bounds: Box3; indices: Indices; visible: boolean; drawIndices: Indices;
  belowRoof?: { lowestFace: number; indices: Indices };
  belowShallow?: Omit<ShallowRoof, 'offsets'> & { indices: Indices } };
type Cell = ClipCell & { clips?: ClipCell[]; partial: boolean };
type GeometryCell = { bounds: Box3; entries: number[]; roofBackfaces?: RoofBackfaces; shallowRoof?: ShallowRoof };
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
  terrain: boolean;
  facing?: Vector3;
  staticRoof?: { material: MeshStandardMaterial; transform: Matrix4 };
};

// Cull only fixed, one-sided geometry. A plane must face away even
// after 2 m of travel plus the 1.25 m cached frustum guard. Keep a further
// margin for float rounding at the far edge of the map.
const facePlanes = new WeakMap<Indices, Float32Array>();
function facingIndices(entry: VisibleMesh, eye: Vector3) {
  const {mesh, nextPacked, drawIndices, index} = entry;
  const position = mesh.geometry.getAttribute('position');
  let count = 0, first = Infinity, last = 0;
  for (const chunk of nextPacked) {
    let planes = facePlanes.get(chunk);
    if (!planes) {
      const transformed = !mesh.matrixWorld.equals(identity);
      planes = new Float32Array(chunk.length / 3 * 4);
      const a = new Vector3(), b = new Vector3(), c = new Vector3();
      for (let i = 0, p = 0; i < chunk.length; i += 3, p += 4) {
        a.fromBufferAttribute(position, chunk[i]);
        b.fromBufferAttribute(position, chunk[i+1]);
        c.fromBufferAttribute(position, chunk[i+2]);
        if (transformed) {
          a.applyMatrix4(mesh.matrixWorld);
          b.applyMatrix4(mesh.matrixWorld);
          c.applyMatrix4(mesh.matrixWorld);
        }
        const normal = b.sub(a).cross(c.sub(a)).normalize();
        normal.toArray(planes, p);
        planes[p+3] = normal.dot(a) - 3.5;
      }
      facePlanes.set(chunk, planes);
    }
    for (let i = 0, p = 0; i < chunk.length; i += 3, p += 4) {
      if (planes[p]*eye.x + planes[p+1]*eye.y + planes[p+2]*eye.z < planes[p+3]) continue;
      if (drawIndices[count] !== chunk[i] || drawIndices[count+1] !== chunk[i+1] || drawIndices[count+2] !== chunk[i+2]) {
        drawIndices[count] = chunk[i];
        drawIndices[count+1] = chunk[i+1];
        drawIndices[count+2] = chunk[i+2];
        first = Math.min(first, count);
        last = count + 3;
      }
      count += 3;
    }
  }
  mesh.visible = count > 0;
  mesh.geometry.setDrawRange(0, count);
  if (last) {
    index.addUpdateRange(first, last-first);
    index.needsUpdate = true;
  }
  entry.facing!.copy(eye);
}

const archiveRoof = /^roof_(?:white|grey|dark|peel|gravel|copper|silver)$/;

function noteRoofFace(cell: GeometryCell, y: number) {
  const faces = cell.roofBackfaces ??= { lowestFace: y, offsets: [] };
  faces.lowestFace = Math.min(faces.lowestFace, y);
  faces.offsets.push(cell.entries.length);
}

function shallowRoofSlope(a: Vector3, b: Vector3, c: Vector3, slope: RoofSlope) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
  const cx = c.x - a.x, cy = c.y - a.y, cz = c.z - a.z;
  const y = bz * cx - bx * cz;
  if (y <= 0) return false;
  slope.x = (by * cz - bz * cy) / y;
  slope.z = (bx * cy - by * cx) / y;
  // Roof transitions, steep pitches and near-vertical panels keep their indices.
  return Math.abs(slope.x) + Math.abs(slope.z) <= .028;
}

function noteShallowRoof(cell: GeometryCell, a: Vector3, slope: RoofSlope, anchorX: number, anchorZ: number) {
  if (slope.x === 0 && slope.z === 0) {
    noteRoofFace(cell, a.y);
    return;
  }
  const proof = cell.shallowRoof ??= { anchorX, anchorZ, lowestFace: Infinity, slopeX: 0, slopeZ: 0, offsets: [] };
  const atAnchor = a.y - slope.x * (anchorX - a.x) - slope.z * (anchorZ - a.z);
  proof.lowestFace = Math.min(proof.lowestFace, atAnchor);
  proof.slopeX = Math.max(proof.slopeX, Math.abs(slope.x));
  proof.slopeZ = Math.max(proof.slopeZ, Math.abs(slope.z));
  proof.offsets.push(cell.entries.length);
}

function omitTriangles(indices: Indices, offsets: number[], Index: IndexArray) {
  const retained = new Index(indices.length - 3 * offsets.length);
  let read = 0, write = 0;
  for (const offset of offsets) {
    if (offset > read) {
      retained.set(indices.subarray(read, offset), write);
      write += offset - read;
    }
    read = offset + 3;
  }
  retained.set(indices.subarray(read), write);
  return retained;
}

function clipCell(cell: GeometryCell, padding: number, Index: IndexArray): ClipCell {
  const indices = new Index(cell.entries);
  const result: ClipCell = { bounds: cell.bounds.expandByScalar(padding), indices, drawIndices: indices, visible: true };
  const faces = cell.roofBackfaces;
  if (faces) {
    result.belowRoof = { lowestFace: faces.lowestFace, indices: omitTriangles(indices, faces.offsets, Index) };
  }
  if (cell.shallowRoof) {
    const { offsets, lowestFace, ...proof } = cell.shallowRoof;
    const all = faces ? [...faces.offsets, ...offsets].sort((a, b) => a - b) : offsets;
    result.belowShallow = { ...proof, lowestFace: Math.min(lowestFace, faces?.lowestFace ?? Infinity),
      indices: omitTriangles(indices, all, Index) };
  }
  return result;
}

function updateRoofIndices(cell: ClipCell, eye: Vector3 | null) {
  if (!cell.belowRoof && !cell.belowShallow) return false;
  let indices = cell.indices;
  if (eye) {
    const highestEye = eye.y + reuseTravel;
    const shallow = cell.belowShallow;
    // Bound the highest signed plane distance across the whole cached eye
    // volume. The small slack also covers world-coordinate float rounding.
    if (shallow && highestEye + .025 +
        shallow.slopeX * (Math.abs(eye.x - shallow.anchorX) + reuseTravel) +
        shallow.slopeZ * (Math.abs(eye.z - shallow.anchorZ) + reuseTravel) < shallow.lowestFace) {
      indices = shallow.indices;
    } else if (cell.belowRoof && highestEye < cell.belowRoof.lowestFace) {
      indices = cell.belowRoof.indices;
    }
  }
  if (indices === cell.drawIndices) return false;
  cell.drawIndices = indices;
  return true;
}

function intersectsEdgePlanes(view: Frustum, box: Box3, mask: number) {
  while (mask) {
    const bit = mask & -mask;
    mask ^= bit;
    if (boxOutsidePlane(box, view.planes[31 - Math.clz32(bit)])) return false;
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

  prepareViewport(scene: Group, terrainOnly = false) {
    if (this.viewportPrepared.has(scene)) return;
    this.viewportPrepared.add(scene);
    const viewport = this.partition(scene, false, true, terrainOnly);
    this.tiles.set(scene, [...this.tiles.get(scene) ?? [], ...viewport]);
  }

  private partition(scene: Group, includeScenery: boolean, includeViewport: boolean, terrainOnly = false) {
    scene.updateMatrixWorld(true);
    const prepared: VisibleMesh[] = [];
    const viewportSources = new Set<BufferGeometry>();
    const pointA = new Vector3(), pointB = new Vector3(), pointC = new Vector3();
    const slope: RoofSlope = { x: 0, z: 0 };
    scene.traverse(node => {
      if (!(node instanceof Mesh) || node instanceof InstancedMesh || !node.visible || retainedGroups.has(node.userData.group)) return;
      const terrain = node.userData.group === 'terrain';
      if (terrainOnly && !terrain) return;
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
        const roofBackface=roof&&shallowRoofSlope(pointA,pointB,pointC,slope);
        if(roofBackface)noteShallowRoof(cell,pointA,slope,(x+.5)*cellWidth,(z+.5)*cellWidth);
        cell.entries.push(a, b, c);
        if(clipOpaque){
          const localX=Math.floor(sumX/(3*clipCellWidth))-clipSubdivisions*x;
          const localZ=Math.floor(sumZ/(3*clipCellWidth))-clipSubdivisions*z;
          const quadrant=localX*clipSubdivisions+localZ;
          const clips=cell.clips??=new Map();
          const clip=clips.get(quadrant)??{bounds:new Box3(),entries:[]};
          clip.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
          if(roofBackface)noteShallowRoof(clip,pointA,slope,
            x*cellWidth+(localX+.5)*clipCellWidth,z*cellWidth+(localZ+.5)*clipCellWidth);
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
        drawIndices,packed:[],nextPacked:[],landmark,terrain,
        facing: (landmark || node.userData.group==='facade_depth') && clipOpaque &&
          !Array.isArray(node.material) && node.material.side===FrontSide && !node.material.wireframe &&
          node.matrixWorld.determinant()>0 && !source.morphAttributes.position
          ? new Vector3(Infinity,Infinity,Infinity) : undefined,
        ...(roof&&cellBuffers.some(cell=>cell.belowRoof||cell.belowShallow)?{staticRoof:{material,transform:node.matrixWorld.clone()}}:{})});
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
    camera.updateWorldMatrix(true, false);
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
    } else {
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.clip);
    }
    this.cameraPoint.setFromMatrixPosition(camera.matrixWorld);
    const detail = compactLow ? Math.max(108, reach*.65) : Math.max(120, reach*.76);
    for (const tile of scenes) {
      for (const entry of this.tiles.get(tile) ?? []) {
        const {mesh,cells,index,sourceOrder,drawIndices,packed,nextPacked,landmark,terrain,staticRoof}=entry;
        const eye = compactLow && !staticRoof && camera.projectionMatrix.elements[11]===-1 ? entry.facing : undefined;
        if(sourceOrder&&!compactLow){
          if(clipModeChanged){
            drawIndices.set(sourceOrder);
            packed.length=0;
            mesh.geometry.setDrawRange(0,Infinity);
            if (!terrain) mesh.visible=true;
            index.clearUpdateRanges();
            index.addUpdateRange(0,drawIndices.length);
            index.needsUpdate=true;
          }
          continue;
        }
        const view=compactLow?this.guardedFrustum:this.frustum;
        // The indices may be reused for the next 1.25 m of chase movement.
        // A proven upward face stays back-facing throughout that eye volume.
        const roofEye=compactLow&&camera instanceof PerspectiveCamera&&staticRoof&&
          mesh.material===staticRoof.material&&staticRoof.material.side===FrontSide&&!staticRoof.material.displacementMap&&
          mesh.matrixWorld.equals(staticRoof.transform)?this.cameraPoint:null;
        let changed = clipModeChanged;
        if (eye) changed ||= eye.distanceToSquared(this.cameraPoint)>4;
        else if (entry.facing && Number.isFinite(entry.facing.x)) {
          entry.facing.set(Infinity,Infinity,Infinity);
          changed = true;
        }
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
          const edgePlanes=!inRange?-1:landmark&&!compactLow?0:clips?boxClipMask(cell.bounds,view.planes):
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
                if(staticRoof&&updateRoofIndices(clip,roofEye))changed=true;
                count+=clip.drawIndices.length;
              }
            }
          } else {
            if(staticRoof&&updateRoofIndices(cell,roofEye))changed=true;
            count+=cell.drawIndices.length;
          }
        }
        if (!changed) continue;
        const previousCount=mesh.geometry.drawRange.count;
        mesh.geometry.setDrawRange(0, count);
        // The stream owns terrain visibility while switching to water beds.
        if (!terrain) mesh.visible = count > 0;
        if (!count) continue;
        nextPacked.length=0;
        for(const cell of cells){
          if(!cell.visible)continue;
          if(cell.partial&&cell.clips){
            for(const clip of cell.clips)if(clip.visible)nextPacked.push(clip.drawIndices);
          }else nextPacked.push(cell.drawIndices);
        }
        if (eye) {
          facingIndices(entry, this.cameraPoint);
          // The packed prefix is no longer the complete source order.
          packed.length = 0;
          continue;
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
