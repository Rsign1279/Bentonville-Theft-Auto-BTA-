import {
  Box3, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, type Frustum, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, Sphere, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ReplicaNaturalFoliage, type CampusShrub, type NaturalFoliageOptions } from './replicaNaturalFoliage';

type ForestCell = {
  x: number; y: number; z: number;
  near: InstancedMesh; worldBounds: Sphere; midVisible: boolean;
};
type ForestSpecies = { cells: ForestCell[]; mid: InstancedMesh };
type ForestGroup = ForestSpecies | ReplicaNaturalFoliage;
const cellWidth = 64;
const detailRadius = [35, 62, 100, 142] as const;
const forestMaterials = [
  { name: /dogwood/i, color: 0x4e6549, crownHeight: .42, width: .73 },
  { name: /maple/i, color: 0x4a593c, crownHeight: .47, width: .73 },
  { name: /oak/i, color: 0x405641, crownHeight: .44, width: .78 },
] as const;

function removeCrystalCrownOverlays(scene:Group, decorate: boolean): CampusShrub[] {
  const foliage:Mesh<BufferGeometry,MeshStandardMaterial>[]=[];
  scene.traverse(node=>{
    if(node instanceof Mesh&&node.userData.group==='campus'&&node.material instanceof MeshStandardMaterial&&
        /^crystal · Canopy [0-5]$/.test(node.material.name)&&node.geometry.index)
      foliage.push(node as Mesh<BufferGeometry,MeshStandardMaterial>);
  });
  const planted: CampusShrub[] = [];
  const perMesh = Math.floor(96 / Math.max(1, foliage.length));
  const inverse = scene.matrixWorld.clone().invert();
  const matrix = new Matrix4(), box = new Box3();
  // The archive's canopy triangles include low path shrubs as well as
  // separate polygon crowns layered onto the surveyed native trees.
  for (const mesh of foliage) {
    const source=mesh.geometry,position=source.getAttribute('position'),index=source.index!;
    const parents=new Uint32Array(position.count);
    const samePosition=new Map<string,number>();
    const root=(index:number):number=>{
      while(parents[index]!==index){
        parents[index]=parents[parents[index]];
        index=parents[index];
      }
      return index;
    };
    const unite=(a:number,b:number)=>{parents[root(b)]=root(a)};
    for(let i=0;i<position.count;i++){
      parents[i]=i;
      const key=`${Math.round(position.getX(i)*1000)}_${Math.round(position.getY(i)*1000)}_${Math.round(position.getZ(i)*1000)}`;
      const prior=samePosition.get(key);
      if(prior===undefined)samePosition.set(key,i);
      else unite(prior,i);
    }
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i);
      unite(a,index.getX(i+1));
      unite(a,index.getX(i+2));
    }
    const bounds=new Map<number,[number,number,number,number,number,number]>();
    for(let i=0;i<position.count;i++){
      const id=root(i),x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      const box=bounds.get(id);
      if(!box){bounds.set(id,[x,y,z,x,y,z]);continue;}
      box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.min(box[2],z);
      box[3]=Math.max(box[3],x);box[4]=Math.max(box[4],y);box[5]=Math.max(box[5],z);
    }
    const omit = new Set<number>();
    const candidates: {id: number; bounds: [number,number,number,number,number,number]; size: number}[] = [];
    for (const [id,b] of bounds) {
      const size = Math.max(b[3]-b[0],b[4]-b[1],b[5]-b[2]);
      if (size > 1.9) omit.add(id);
      else if (decorate && size >= .24 && b[4]-b[1] >= .17) candidates.push({id,bounds:b,size});
    }
    if (candidates.length) {
      candidates.sort((a,b)=>b.size-a.size);
      matrix.multiplyMatrices(inverse, mesh.matrixWorld);
      for (const {id,bounds:b} of candidates.slice(0,perMesh)) {
        box.min.set(b[0],b[1],b[2]);
        box.max.set(b[3],b[4],b[5]);
        box.applyMatrix4(matrix);
        planted.push({
          x: (box.min.x + box.max.x) * .5, y: box.min.y, z: (box.min.z + box.max.z) * .5,
          width: (box.max.x - box.min.x) * .5, height: box.max.y - box.min.y,
          depth: (box.max.z - box.min.z) * .5, color: mesh.material.color.getHex(),
        });
        omit.add(id);
      }
    }
    const kept:number[]=[];
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i);
      if(!omit.has(root(a)))kept.push(a,index.getX(i+1),index.getX(i+2));
    }
    if(kept.length===index.count)continue;
    // Suppress duplicate tree crowns and visual placeholders that have
    // acquired a detailed replacement. The archive's colliders stay intact.
    const geometry=source.clone();
    geometry.setIndex(kept);
    mesh.geometry=geometry;
    if (!kept.length) mesh.visible = false;
    let retained=false;
    scene.traverse(other=>{if(other instanceof Mesh&&other.geometry===source)retained=true;});
    if(!retained)source.dispose();
  }
  return planted;
}

/** Split the exported kilometre-wide batches without changing tree positions or full-detail geometry. */
export function clusterReplicaFoliage(scene: Group, options?: NaturalFoliageOptions): ForestGroup[] {
  const forest: InstancedMesh[] = [];
  // GLTFLoader replaces spaces in archive node names with underscores.
  const pattern=options?.far?/^Distant[ _]crowns\b/i:/^Forest[ _]/i;
  scene.traverse(node => {
    if (node instanceof InstancedMesh && pattern.test(node.name)) forest.push(node);
  });
  if(options?.natural){
    scene.updateWorldMatrix(true,true);
    const shrubs = !options.far && forest.length
      ? removeCrystalCrownOverlays(scene, !options.software || !!options.detailed) : [];
    return forest.length?[new ReplicaNaturalFoliage(scene,forest,options,shrubs)]:[];
  }
  const species: ForestSpecies[] = [];
  const matrix = new Matrix4(), point = new Vector3(), tint = new Color();
  for (const source of forest) {
    const parent = source.parent;
    if (!parent || !source.count) continue;
    source.updateWorldMatrix(true, false);
    const profile = forestMaterials.find(tree => tree.name.test(source.name)) ?? forestMaterials[2];
    const crown = new IcosahedronGeometry(1).scale(profile.width, profile.crownHeight, profile.width * .95).translate(0, .58, 0);
    const indexedTrunk = new CylinderGeometry(.045, .090, .67, 5, 1).translate(0, .335, 0);
    const trunk = indexedTrunk.toNonIndexed();
    for (const [geometry, color] of [[crown, profile.color], [trunk, 0x514331]] as const) {
      tint.setHex(color);
      const colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
    }
    const distantGeometry = mergeGeometries([crown, trunk]);
    crown.dispose();
    indexedTrunk.dispose();
    trunk.dispose();
    if (!distantGeometry) continue;
    const distantMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: .9 });
    const mid = new InstancedMesh(distantGeometry, distantMaterial, source.count);
    mid.name = `${source.name} distance LOD`;
    mid.matrix.copy(source.matrix);
    mid.matrixAutoUpdate = false;
    mid.layers.mask = source.layers.mask;
    mid.receiveShadow = source.receiveShadow;
    mid.instanceMatrix.setUsage(DynamicDrawUsage);
    mid.frustumCulled = false; // The pool contains only frustum-visible cells.
    mid.count = 0;
    mid.visible = false;
    parent.add(mid);
    const cells: ForestCell[] = [];
    const buckets = new Map<string, { indices: number[]; x: number; y: number; z: number }>();
    for (let i = 0; i < source.count; i++) {
      source.getMatrixAt(i, matrix);
      point.setFromMatrixPosition(matrix).applyMatrix4(source.matrixWorld);
      const key = `${Math.floor(point.x / cellWidth)}_${Math.floor(point.z / cellWidth)}`;
      const bucket = buckets.get(key) ?? { indices: [], x: 0, y: 0, z: 0 };
      bucket.indices.push(i);
      bucket.x += point.x;
      bucket.y += point.y;
      bucket.z += point.z;
      buckets.set(key, bucket);
    }
    for (const {indices, x, y, z} of buckets.values()) {
      const count = indices.length;
      const near = new InstancedMesh(source.geometry, source.material, count);
      near.name = source.name;
      near.matrix.copy(source.matrix);
      near.matrixAutoUpdate = false;
      near.layers.mask = source.layers.mask;
      near.receiveShadow = source.receiveShadow;
      parent.add(near);
      near.castShadow = source.castShadow;
      near.visible = false;
      for (const [index, oldIndex] of indices.entries()) {
        source.getMatrixAt(oldIndex, matrix);
        near.setMatrixAt(index, matrix);
        if (source.instanceColor) {
          source.getColorAt(oldIndex, tint);
          near.setColorAt(index, tint);
        }
      }
      near.computeBoundingSphere();
      const worldBounds = near.boundingSphere!.clone().applyMatrix4(source.matrixWorld);
      worldBounds.radius += 5;
      cells.push({ x: x / count, y: y / count, z: z / count, near, worldBounds, midVisible: false });
    }
    species.push({ cells, mid });
    source.removeFromParent();
    source.dispose();
  }
  return species;
}

export function setReplicaFoliageDetail(groups: readonly ForestGroup[] | undefined, enabled: boolean) {
  for (const group of groups ?? []) {
    if (group instanceof ReplicaNaturalFoliage) group.setDetailedSoftware(enabled);
  }
}

export function updateReplicaFoliage(species: readonly ForestGroup[], x: number, y: number, z: number,
  tier: 0 | 1 | 2 | 3, frustum?: Frustum, reach = Infinity, time = performance.now() / 1000) {
  const radius = detailRadius[tier];
  for (const group of species) {
    if(group instanceof ReplicaNaturalFoliage){group.update(x,y,z,tier,frustum,reach,time);continue;}
    const {cells,mid}=group;
    let changed = false;
    for (const cell of cells) {
      const dx = cell.x - x, dy = cell.y - y, dz = cell.z - z;
      const distance = dx * dx + dy * dy + dz * dz;
      // Hysteresis avoids oscillation at the detail boundary while the chase camera moves.
      const limit = radius + (cell.near.visible ? 10 : 0);
      cell.near.visible = distance < limit * limit;
      const farLimit = reach + cell.worldBounds.radius + (cell.midVisible ? 12 : 0);
      const visible = !cell.near.visible && distance < farLimit * farLimit && (!frustum || frustum.intersectsSphere(cell.worldBounds));
      changed ||= cell.midVisible !== visible;
      cell.midVisible = visible;
    }
    if (!changed) continue;
    const matrix = mid.instanceMatrix;
    let offset = 0;
    for (const cell of cells) {
      if (!cell.midVisible) continue;
      matrix.array.set(cell.near.instanceMatrix.array, offset);
      offset += cell.near.count * 16;
    }
    mid.count = offset / 16;
    mid.visible = mid.count > 0;
    if (!offset) continue;
    matrix.clearUpdateRanges();
    matrix.addUpdateRange(0, offset);
    matrix.needsUpdate = true;
  }
}
