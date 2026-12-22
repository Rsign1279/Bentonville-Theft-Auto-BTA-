import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Material, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Texture, Vector3, type Frustum, Matrix4, Sphere,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { replicaFixtureBaseGlow, replicaFixtureKind, replicaNightLighting } from './replicaLighting';
import { prepareReplicaFlatLighting } from './replicaSoftwareMaterials';
import { isReplicaWaterSurface } from './replicaWaterOptics';

type Candidate = Mesh<BufferGeometry, MeshStandardMaterial>;

function canBake(mesh: Mesh): mesh is Candidate {
  if (isReplicaWaterSurface(mesh) || mesh.userData.replicaCrystalCopper ||
      mesh.userData.group === 'replica_architecture' || mesh.userData.group === 'replica_parcels') return false;
  const material = mesh.material;
  if (!(material instanceof MeshStandardMaterial) || mesh.children.length || mesh instanceof InstancedMesh ||
      material.transparent || material.alphaTest || material.opacity !== 1 || material.wireframe ||
      material.flatShading || !material.depthWrite || !material.depthTest || !material.colorWrite ||
      material.polygonOffset || material.clippingPlanes?.length || material.stencilWrite ||
      mesh.geometry.morphAttributes.position?.length || !mesh.geometry.getAttribute('normal')) return false;
  if (mesh.userData.group === 'streetscape' || mesh.userData.group === 'markings' || mesh.userData.group === 'parked') return false;
  return !Object.values(material).some(value => value instanceof Texture);
}

function packedGeometry(mesh: Candidate, transform: Matrix4 = mesh.matrixWorld, includeFinish = true) {
  const { geometry: source, material } = mesh;
  const geometry = new BufferGeometry();
  const localPosition = source.getAttribute('position');
  const localNormal = source.getAttribute('normal');
  const localColor = material.vertexColors ? source.getAttribute('color') : undefined;
  const count = localPosition.count;
  const positions = new Float32Array(count * 3), normals = localNormal ? new Float32Array(count * 3) : undefined;
  const colors = new Float32Array(count * 3);
  const emission = includeFinish ? new Float32Array(count * 4) : undefined;
  const finish = includeFinish ? new Float32Array(count * 2) : undefined;
  const fixture = mesh.userData.group === 'parked' ? 0 : replicaFixtureKind(material);
  const tint = new Color(), emissive = material.emissive.clone().multiplyScalar(material.emissiveIntensity*(fixture ? replicaFixtureBaseGlow(material) : 1));
  for (let i = 0; i < count; i++) {
    const index = 3 * i;
    positions[index] = localPosition.getX(i);
    positions[index + 1] = localPosition.getY(i);
    positions[index + 2] = localPosition.getZ(i);
    if (normals) {
      normals[index] = localNormal.getX(i);
      normals[index + 1] = localNormal.getY(i);
      normals[index + 2] = localNormal.getZ(i);
    }
    if (localColor) tint.setRGB(localColor.getX(i), localColor.getY(i), localColor.getZ(i)).multiply(material.color);
    else tint.copy(material.color);
    tint.toArray(colors, index);
    if (emission && finish) {
      emissive.toArray(emission, 4 * i);
      emission[4 * i + 3] = fixture;
      finish[2 * i] = material.roughness;
      finish[2 * i + 1] = material.metalness;
    }
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  if (normals) geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  if (finish && emission) {
    geometry.setAttribute('replicaSurfaceFinish', new BufferAttribute(finish, 2));
    geometry.setAttribute('replicaSurfaceEmission', new BufferAttribute(emission, 4));
  }
  // A uniform index representation also handles the few unindexed source meshes.
  geometry.setIndex(source.index?.clone() ?? new BufferAttribute(Uint32Array.from({ length: count }, (_, i) => i), 1));
  geometry.applyMatrix4(transform);
  return geometry;
}

function packedMaterial(source: MeshStandardMaterial) {
  const material = new MeshStandardMaterial({
    vertexColors: true, side: source.side, shadowSide: source.shadowSide, depthFunc: source.depthFunc,
    fog: source.fog, toneMapped: source.toneMapped, dithering: source.dithering, blending: source.blending,
    flatShading: source.flatShading,
  });
  material.customProgramCacheKey = () => 'replica-opaque-material-batch';
  material.onBeforeCompile = shader => {
    shader.uniforms.replicaNightLighting = replicaNightLighting;
    const varyings = 'varying vec2 vReplicaFinish; varying vec4 vReplicaEmission;';
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 replicaSurfaceFinish;
      attribute vec4 replicaSurfaceEmission;
      ${varyings}`);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vReplicaFinish = replicaSurfaceFinish;
      vReplicaEmission = replicaSurfaceEmission;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      ${varyings}
      uniform float replicaNightLighting;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vReplicaFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vReplicaFinish.y;')
      .replace('vec3 totalEmissiveRadiance = emissive;', `
        vec3 totalEmissiveRadiance = vReplicaEmission.rgb;
        if (replicaNightLighting > .0 && vReplicaEmission.a > .5) {
          vec3 glow = vReplicaEmission.a > 1.5 ? vec3(1.7,1.22,.86) : vec3(.47,.27,.12);
          totalEmissiveRadiance += glow * replicaNightLighting;
        }`);
  };
  return material;
}

/** Opaque streamed PBR primitives can differ in finish without needing a draw per material. */
export function batchReplicaScenery(scene: Group) {
  const groups = new Map<string, Candidate[]>();
  const center = new Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse(node => {
    if (!(node instanceof Mesh) || !node.visible || !canBake(node) || node.matrixWorld.determinant() <= 0) return;
    node.geometry.computeBoundingSphere();
    if (!node.geometry.boundingSphere) return;
    center.copy(node.geometry.boundingSphere.center).applyMatrix4(node.matrixWorld);
    const {material} = node;
    const key = [Math.floor(center.x / 256), Math.floor(center.z / 256), node.renderOrder, node.layers.mask,
      node.castShadow, node.receiveShadow, material.side, material.shadowSide, material.depthFunc,
      material.fog, material.toneMapped, material.dithering, material.blending, node.userData.group === 'landmarks'].join('|');
    const group = groups.get(key) ?? [];
    group.push(node);
    groups.set(key, group);
  });
  const candidates = [...groups.values()].filter(group => group.length >= 3);
  if (!candidates.length) return;
  const geometries = new Set<BufferGeometry>(), materials = new Set<MeshStandardMaterial>();
  for (const group of candidates) {
    const parts = group.map(mesh => packedGeometry(mesh));
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) continue;
    const source = group[0];
    const batch = new Mesh(geometry, packedMaterial(source.material));
    batch.name = 'Replica opaque scenery';
    if (source.userData.group === 'landmarks') batch.userData.group = 'landmarks';
    batch.layers.mask = source.layers.mask;
    batch.renderOrder = source.renderOrder;
    batch.castShadow = source.castShadow;
    batch.receiveShadow = source.receiveShadow;
    batch.geometry.computeBoundingSphere();
    scene.add(batch);
    for (const mesh of group) {
      geometries.add(mesh.geometry);
      materials.add(mesh.material);
      mesh.removeFromParent();
    }
  }
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    geometries.delete(node.geometry);
    for (const material of [node.material].flat()) materials.delete(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

type FlatSource = {
  mesh: Candidate;
  offset: number;
  index?: BufferAttribute;
  version: number;
  start: number;
  end: number;
};
type FlatDraw = {
  mesh: Candidate;
  sources: FlatSource[];
  mask: number;
  active: boolean;
};

const flatGroups = new Set(['markings', 'streetscape', 'corridors', 'furniture']);

function flatSource(mesh: Mesh): mesh is Candidate {
  const material = mesh.material;
  return mesh.children.length === 0 && !(mesh instanceof InstancedMesh) && flatGroups.has(mesh.userData.group) &&
    material instanceof MeshStandardMaterial && !(material instanceof MeshPhysicalMaterial) &&
    material.flatShading && !mesh.geometry.hasAttribute('normal') && !!mesh.geometry.index &&
    !mesh.geometry.groups.length && !mesh.geometry.morphAttributes.position?.length &&
    !(material.vertexColors && mesh.geometry.getAttribute('color')?.itemSize === 4) &&
    material.visible && material.onBeforeCompile === Material.prototype.onBeforeCompile &&
    material.customProgramCacheKey === Material.prototype.customProgramCacheKey &&
    !material.transparent && !material.alphaTest && !material.alphaHash && !material.alphaToCoverage &&
    material.opacity === 1 && material.colorWrite && material.depthTest && material.depthWrite && !material.wireframe &&
    !material.polygonOffset && !material.clippingPlanes?.length && !material.stencilWrite &&
    replicaFixtureKind(material) === 0 && !Object.values(material).some(value => value instanceof Texture);
}

function packFlatDraw(tile: Group, meshes: Candidate[]): FlatDraw | undefined {
  // The normal opaque material order also determines the order of coplanar
  // paint inside the packed draw.
  const materialOrder = (mesh: Candidate) => {
    const id: unknown = Reflect.get(mesh.material, 'id');
    return typeof id === 'number' ? id : 0;
  };
  meshes.sort((a, b) => materialOrder(a) - materialOrder(b));
  const parts = meshes.map(mesh => packedGeometry(mesh, mesh.matrix, false));
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry?.index) return;
  geometry.index.setUsage(DynamicDrawUsage);
  const [first] = meshes;
  // Most archive paints and enamel pieces share a finish. Keep the stock
  // shader's uniform finish and emission instead of adding per-vertex work.
  const material = first.material.clone();
  material.color.setRGB(1, 1, 1);
  material.vertexColors = true;
  prepareReplicaFlatLighting(material);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Replica packed flat streets';
  mesh.renderOrder = first.renderOrder;
  mesh.layers.mask = first.layers.mask;
  mesh.visible = false;
  mesh.frustumCulled = false;
  tile.add(mesh);
  let offset = 0;
  const sources = meshes.map(mesh => {
    const source = {mesh, offset, version: -1, start: 0, end: 0};
    offset += mesh.geometry.getAttribute('position').count;
    return source;
  });
  return {mesh, sources, mask: first.layers.mask, active: false};
}

/** Keep archive instance IDs stable for vehicle leases. Only the camera's
 * draw buffer is compacted, in the original order. */
class ParkedDetailDraw {
  private readonly draw: InstancedMesh;
  private readonly bounds: Sphere[];
  private readonly selected: Int32Array;
  private readonly mask: number;
  private version = -1;
  private readonly matrix = new Matrix4();

  constructor(private readonly source: InstancedMesh) {
    this.mask = source.layers.mask;
    const draw = this.draw = new InstancedMesh(source.geometry, source.material, source.count);
    draw.name = 'Visible parked trim';
    draw.matrix.copy(source.matrix);
    draw.matrixAutoUpdate = false;
    draw.layers.mask = this.mask;
    draw.renderOrder = source.renderOrder;
    draw.receiveShadow = source.receiveShadow;
    draw.frustumCulled = draw.visible = false;
    draw.instanceMatrix.setUsage(DynamicDrawUsage);
    source.parent!.add(draw);
    if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
    this.bounds = Array.from({length: source.count}, () => new Sphere());
    this.selected = new Int32Array(source.count);
  }

  update(view: Frustum, active: boolean) {
    const {source, draw, bounds, selected, matrix} = this;
    source.layers.mask = active ? 0 : this.mask;
    draw.visible = false;
    if (!active || !source.visible) return;
    if (this.version !== source.instanceMatrix.version) {
      this.version = source.instanceMatrix.version;
      selected.fill(-1);
      for (let i = 0; i < bounds.length; i++) {
        source.getMatrixAt(i, matrix);
        bounds[i].copy(source.geometry.boundingSphere!).applyMatrix4(matrix).applyMatrix4(source.matrixWorld);
      }
    }
    let count = 0, dirty = false;
    for (let i = 0; i < source.count; i++) {
      if (!bounds[i].radius || !view.intersectsSphere(bounds[i])) continue;
      if (selected[count] !== i) {
        selected[count] = i;
        source.getMatrixAt(i, matrix);
        draw.setMatrixAt(count, matrix);
        dirty = true;
      }
      count++;
    }
    draw.visible = count > 0;
    draw.count = count;
    if (dirty) draw.instanceMatrix.needsUpdate = true;
  }
}

/** Render the compact street view while the loader keeps the original parking
 * slice owners, and the viewport keeps their individual visibility state. */
export class ReplicaFlatDraws {
  private readonly tiles = new WeakMap<Group, FlatDraw[]>();
  private readonly parked = new WeakMap<Group, ParkedDetailDraw[]>();

  prepareParking(tile: Group) {
    if (this.parked.has(tile)) return;
    tile.updateMatrixWorld(true);
    const sources: InstancedMesh[] = [];
    tile.traverse(node => {
      if (node instanceof InstancedMesh && node.userData.group === 'parked' && !node.castShadow &&
          !node.instanceColor && !node.morphTexture && !Array.isArray(node.material) &&
          !node.material.transparent && !node.geometry.morphAttributes.position) sources.push(node);
    });
    this.parked.set(tile, sources.map(source => new ParkedDetailDraw(source)));
  }

  cameraParking(tile: Group, view: Frustum, active: boolean) {
    for (const trim of this.parked.get(tile) ?? []) trim.update(view, active);
  }

  prepare(tile: Group) {
    if (this.tiles.has(tile)) return;
    this.prepareParking(tile);
    const groups = new Map<string, Candidate[]>();
    for (const node of tile.children) {
      if (!(node instanceof Mesh) || !flatSource(node) || node.matrix.determinant() <= 0) continue;
      const material = node.material;
      const key = [node.renderOrder, node.layers.mask, material.side, material.depthFunc, material.fog,
        material.toneMapped, material.dithering, material.blending, material.roughness, material.metalness,
        material.emissive.r, material.emissive.g, material.emissive.b, material.emissiveIntensity,
        material.envMapIntensity].join('|');
      const group = groups.get(key);
      if (group) group.push(node); else groups.set(key, [node]);
    }
    const batches: FlatDraw[] = [];
    for (const members of groups.values()) {
      if (members.length < 3) continue;
      const batch = packFlatDraw(tile, members);
      if (batch) batches.push(batch);
    }
    this.tiles.set(tile, batches);
  }

  update(tiles: Iterable<Group>, view: Frustum, active: boolean, riding = false) {
    for (const tile of tiles) {
      this.cameraParking(tile, view, active && !riding);
      for (const draw of this.tiles.get(tile) ?? []) {
        let changed = draw.active !== active;
        if (changed) {
          draw.active = active;
          for (const {mesh} of draw.sources) mesh.layers.mask = active ? 0 : draw.mask;
        }
        if (!active) {
          draw.mesh.visible = false;
          continue;
        }
        let retained = 0, firstChange = draw.sources.length;
        for (let i = 0; i < draw.sources.length; i++) {
          const source = draw.sources[i];
          const {mesh} = source;
          const {index, drawRange} = mesh.geometry;
          const visible = mesh.visible && mesh.material.visible && (!mesh.frustumCulled || view.intersectsObject(mesh));
          const start = visible ? drawRange.start : 0;
          const end = visible && index ? Math.min(index.count, start + drawRange.count) : 0;
          const version = index?.version ?? -1;
          if (index === source.index && version === source.version && start === source.start && end === source.end) {
            if (firstChange === draw.sources.length) retained += end - start;
            continue;
          }
          firstChange = Math.min(firstChange, i);
          source.index = index ?? undefined;
          source.version = version;
          source.start = start;
          source.end = end;
          changed = true;
        }
        if (!changed) continue;
        const packed = draw.mesh.geometry.index!;
        const indices = packed.array;
        let count = retained, firstWrite = -1, lastWrite = -1;
        for (let source = firstChange; source < draw.sources.length; source++) {
          const {index, start, end, offset} = draw.sources[source];
          if (!index) continue;
          const faces = index.array;
          for (let i = start; i < end; i++, count++) {
            const face = faces[i] + offset;
            if (indices[count] === face) continue;
            indices[count] = face;
            if (firstWrite < 0) firstWrite = count;
            lastWrite = count;
          }
        }
        draw.mesh.visible = count > 0;
        draw.mesh.geometry.setDrawRange(0, count);
        if (firstWrite >= 0) {
          packed.addUpdateRange(firstWrite, lastWrite - firstWrite + 1);
          packed.needsUpdate = true;
        }
      }
    }
  }
}
