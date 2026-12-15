import {
  BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Mesh,
  MeshStandardMaterial, Texture, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { replicaFixtureBaseGlow, replicaFixtureKind, replicaNightLighting } from './replicaLighting';
import { isReplicaWaterSurface } from './replicaWaterOptics';

type Candidate = Mesh<BufferGeometry, MeshStandardMaterial>;

function canBake(mesh: Mesh): mesh is Candidate {
  if (isReplicaWaterSurface(mesh) || mesh.userData.replicaCrystalCopper) return false;
  const material = mesh.material;
  if (!(material instanceof MeshStandardMaterial) || mesh.children.length || mesh instanceof InstancedMesh ||
      material.transparent || material.alphaTest || material.opacity !== 1 || material.wireframe ||
      material.flatShading || !material.depthWrite || !material.depthTest || !material.colorWrite ||
      material.polygonOffset || material.clippingPlanes?.length || material.stencilWrite ||
      mesh.geometry.morphAttributes.position?.length || !mesh.geometry.getAttribute('normal')) return false;
  if (mesh.userData.group === 'streetscape' || mesh.userData.group === 'markings' || mesh.userData.group === 'parked') return false;
  return !Object.values(material).some(value => value instanceof Texture);
}

function packedGeometry(mesh: Candidate) {
  const { geometry: source, material } = mesh;
  const geometry = new BufferGeometry();
  const localPosition = source.getAttribute('position');
  const localNormal = source.getAttribute('normal');
  const localColor = material.vertexColors ? source.getAttribute('color') : undefined;
  const count = localPosition.count;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3), emission = new Float32Array(count * 4);
  const finish = new Float32Array(count * 2);
  const fixture = mesh.userData.group === 'parked' ? 0 : replicaFixtureKind(material);
  const tint = new Color(), emissive = material.emissive.clone().multiplyScalar(material.emissiveIntensity*(fixture ? replicaFixtureBaseGlow(material) : 1));
  for (let i = 0; i < count; i++) {
    const index = 3 * i;
    positions[index] = localPosition.getX(i);
    positions[index + 1] = localPosition.getY(i);
    positions[index + 2] = localPosition.getZ(i);
    normals[index] = localNormal.getX(i);
    normals[index + 1] = localNormal.getY(i);
    normals[index + 2] = localNormal.getZ(i);
    if (localColor) tint.setRGB(localColor.getX(i), localColor.getY(i), localColor.getZ(i)).multiply(material.color);
    else tint.copy(material.color);
    tint.toArray(colors, index);
    emissive.toArray(emission, 4 * i);
    emission[4 * i + 3] = fixture;
    finish[2 * i] = material.roughness;
    finish[2 * i + 1] = material.metalness;
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('replicaSurfaceFinish', new BufferAttribute(finish, 2));
  geometry.setAttribute('replicaSurfaceEmission', new BufferAttribute(emission, 4));
  // A uniform index representation also handles the few unindexed source meshes.
  geometry.setIndex(source.index?.clone() ?? new BufferAttribute(Uint32Array.from({ length: count }, (_, i) => i), 1));
  geometry.applyMatrix4(mesh.matrixWorld);
  return geometry;
}

function packedMaterial(source: MeshStandardMaterial) {
  const material = new MeshStandardMaterial({
    vertexColors: true, side: source.side, shadowSide: source.shadowSide, depthFunc: source.depthFunc,
    fog: source.fog, toneMapped: source.toneMapped, dithering: source.dithering, blending: source.blending,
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
    const parts = group.map(packedGeometry);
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
