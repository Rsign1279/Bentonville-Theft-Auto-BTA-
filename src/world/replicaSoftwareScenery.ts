import { Box3, BufferAttribute, BufferGeometry, Camera, DynamicDrawUsage, FrontSide, Frustum, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';

const identity = new Matrix4();
const cellWidth = 48;
const clipSubdivisions = 4;
const clipCellWidth = cellWidth / clipSubdivisions;
const largeMesh = 192;
const retainedGroups = new Set(['water', 'parked']);
const viewportGroups = new Set(['terrain', 'streetscape', 'markings']);
const reuseTravelSquared = 1.25 ** 2;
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
type ClipCell = { bounds: Box3; indices: Indices; visible: boolean };
type Cell = ClipCell & { clips?: ClipCell[]; partial: boolean };
type GeometryCell = { bounds: Box3; entries: number[] };
type GeometryParent = GeometryCell & { clips?: Map<number,GeometryCell> };
type VisibleMesh = {
  mesh: Mesh;
  cells: Cell[];
  index: BufferAttribute;
  sourceOrder?: Indices;
  drawIndices: Indices;
  packed: Indices[];
  nextPacked: Indices[];
  landmark: boolean;
  facing?: Vector3;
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

/** Return -1 outside, 0 intersecting an edge, and 1 wholly inside. */
function frustumRelation(view: Frustum, bounds: Box3) {
  const { min, max } = bounds;
  let outsideEdge = false;
  for (const plane of view.planes) {
    const {x,y,z} = plane.normal;
    if (x*(x>=0?max.x:min.x)+y*(y>=0?max.y:min.y)+z*(z>=0?max.z:min.z)+plane.constant < 0) return -1;
    if (x*(x>=0?min.x:max.x)+y*(y>=0?min.y:max.y)+z*(z>=0?min.z:max.z)+plane.constant < 0) outsideEdge = true;
  }
  return outsideEdge ? 0 : 1;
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
      // Most archive vertices are already in world coordinates. Adjacent
      // triangles usually belong to the same cell and need no map lookup.
      const transformed = !node.matrixWorld.equals(identity);
      const cells = new Map<string,GeometryParent>();
      let cell: GeometryParent | undefined, lastX = NaN, lastZ = NaN;
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2];
        pointA.fromBufferAttribute(positions, a);
        pointB.fromBufferAttribute(positions, b);
        pointC.fromBufferAttribute(positions, c);
        if (transformed) {
          pointA.applyMatrix4(node.matrixWorld);
          pointB.applyMatrix4(node.matrixWorld);
          pointC.applyMatrix4(node.matrixWorld);
        }
        const sumX=pointA.x+pointB.x+pointC.x, sumZ=pointA.z+pointB.z+pointC.z;
        const x=Math.floor(sumX/(3*cellWidth)), z=Math.floor(sumZ/(3*cellWidth));
        if (!cell || x!==lastX || z!==lastZ) {
          lastX=x; lastZ=z;
          const key = `${x}_${z}`;
          cell = cells.get(key);
          if (!cell) {
            cell = {bounds:new Box3(),entries:[]};
            cells.set(key,cell);
          }
        }
        cell.entries.push(a, b, c);
        if(clipOpaque){
          const localX=Math.floor(sumX/(3*clipCellWidth))-clipSubdivisions*x;
          const localZ=Math.floor(sumZ/(3*clipCellWidth))-clipSubdivisions*z;
          const quadrant=localX*clipSubdivisions+localZ;
          const clips=cell.clips??=new Map();
          let clip=clips.get(quadrant);
          if(!clip){
            clip={bounds:new Box3(),entries:[]};
            clips.set(quadrant,clip);
          }
          clip.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
          clip.entries.push(a,b,c);
        }else cell.bounds.expandByPoint(pointA).expandByPoint(pointB).expandByPoint(pointC);
      }
      if (cells.size <= 1 && (cells.values().next().value?.clips?.size ?? 0) <= 1) return;
      const arrayType = indices.constructor as Uint32ArrayConstructor | Uint16ArrayConstructor | Uint8ArrayConstructor;
      const cellBuffers = [...cells.values()].map(({ bounds, entries, clips }) => {
        const indices = new arrayType(entries);
        // The union is exact before padding. A single child also has the
        // parent's index order, so it can share both indices and face planes.
        if (clips) for (const clip of clips.values()) bounds.union(clip.bounds);
        return {
          bounds:bounds.expandByScalar(landmark?12:6), indices, visible:true, partial:false,
          clips:clips && [...clips.values()].map(clip => ({
            bounds:clip.bounds.expandByScalar(clipPadding),
            indices:clips.size===1 ? indices : new arrayType(clip.entries), visible:true,
          })),
        };
      });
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
        facing: (landmark || node.userData.group==='facade_depth') && clipOpaque &&
          !Array.isArray(node.material) && node.material.side===FrontSide && !node.material.wireframe &&
          node.matrixWorld.determinant()>0 && !source.morphAttributes.position
          ? new Vector3(Infinity,Infinity,Infinity) : undefined});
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
        const {mesh,cells,index,sourceOrder,drawIndices,packed,nextPacked,landmark}=entry;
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
        const eye = compactLow && camera.projectionMatrix.elements[11]===-1 ? entry.facing : undefined;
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
          const relation=!inRange?-1:landmark&&!compactLow?1:clips?frustumRelation(view,cell.bounds):
            view.intersectsBox(cell.bounds)?1:-1;
          const visible=relation>=0;
          changed ||= cell.visible !== visible;
          cell.visible = visible;
          if (!visible) continue;
          const partial=!!clips&&relation===0;
          changed ||= cell.partial!==partial;
          cell.partial=partial;
          if(partial&&clips){
            // Full cells can use the original index order without testing
            // their smaller bounds. Edge cells reject offscreen subcells.
            for (const clip of clips) {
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
        nextPacked.length=0;
        for(const cell of cells){
          if(!cell.visible)continue;
          if(cell.partial&&cell.clips){
            for(const clip of cell.clips)if(clip.visible)nextPacked.push(clip.indices);
          }else nextPacked.push(cell.indices);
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
        // The already packed prefix stays in the GPU buffer as a view moves.
        // Keep earlier pending ranges if another view skipped drawing this tile.
        if(offset<count){
          index.addUpdateRange(offset,count-offset);
          for(let i=first;i<nextPacked.length;i++){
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
