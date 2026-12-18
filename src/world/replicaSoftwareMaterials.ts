import { Color, Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Group } from 'three';

type Lod = 'near' | 'far';
type Lighting = {
  ground: { value: Color };
  sun: { value: Vector3 };
  direct: { value: number };
};
type MaterialHook = Pick<Material, 'onBeforeCompile' | 'customProgramCacheKey'>;
type Entry = { material: MeshStandardMaterial; standard: MaterialHook; fast: MaterialHook };

const nearGroups = new Set([
  'terrain', 'west_ground', 'paving', 'landings', 'clarendon_roads', 'bcc_site', 'campus',
  'buildings', 'new_shells', 'landmarks', 'places', 'facade_depth', 'frontages',
  'clarendon', 'clarendon_trim', 'infill',
]);
const farGroups = new Set(['terrain', 'skyline']);
const compiled = new WeakMap<Group, { entries: Entry[]; enabled: boolean }>();
const lighting: Lighting = {
  ground: { value: new Color(1, 1, 1) },
  sun: { value: new Vector3(-.54, .58, .61).normalize() },
  direct: { value: .31 },
};
const lightChunks = ['lights_physical_fragment', 'lights_fragment_begin', 'lights_fragment_maps', 'lights_fragment_end'];
const flatLighting = `
  vec3 replicaWorldNormal = inverseTransformDirection(normal, viewMatrix);
  float replicaUp = clamp(replicaWorldNormal.y, 0.0, 1.0);
  float replicaSideLight = max(0.0, dot(replicaWorldNormal, replicaFastSun));
  float replicaHeightShade = mix(.66, 1.0, replicaUp) + replicaFastDirect *
    (replicaSideLight - max(0.0, replicaFastSun.y) * replicaUp);
  vec3 replicaFlatLight = replicaFastGround * replicaHeightShade;
`;

/** The weather already evaluates the flat ground's daylight and twilight irradiance. */
export function setReplicaSoftwareLight(ground: Color | undefined, night: number, sun?: Vector3) {
  if (ground) lighting.ground.value.copy(ground);
  if (sun) lighting.sun.value.copy(sun);
  lighting.direct.value = .31 * (1 - Math.min(1, Math.max(0, night)));
}

/** Very rough non-metallic street batches use the other Low scenery's
 * irradiance while retaining the exact flat face normal and emissive tint. */
export function prepareReplicaFlatLighting(material: MeshStandardMaterial) {
  if (material.roughness < .78 || material.metalness !== 0) return;
  material.customProgramCacheKey = () => 'replica-packed-flat-light-v1';
  material.onBeforeCompile = shader => {
    shader.uniforms.replicaFastGround = lighting.ground;
    shader.uniforms.replicaFastSun = lighting.sun;
    shader.uniforms.replicaFastDirect = lighting.direct;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 replicaFastGround;
        uniform vec3 replicaFastSun;
        uniform float replicaFastDirect;`)
      .replace('#include <aomap_fragment>', flatLighting)
      .replace('totalDiffuse + totalSpecular + totalEmissiveRadiance',
        'diffuseColor.rgb * replicaFlatLight + totalEmissiveRadiance');
    for (const chunk of lightChunks) shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, '');
  };
}

function needFastHook(mesh: Mesh, material: MeshStandardMaterial, group: unknown, lod: Lod) {
  const allowedGroups = lod === 'near' ? nearGroups : farGroups;
  const opaqueScenery = lod === 'near' && mesh.name === 'Replica opaque scenery';
  if (!opaqueScenery && (typeof group !== 'string' || !allowedGroups.has(group))) return false;
  if (material instanceof MeshPhysicalMaterial || material.transparent || material.opacity !== 1 ||
      material.alphaTest || material.alphaHash || !material.depthWrite || material.wireframe ||
      !mesh.geometry.hasAttribute('normal')) return false;
  const cacheKey = material.customProgramCacheKey();
  return material.onBeforeCompile === Material.prototype.onBeforeCompile ||
    cacheKey.startsWith('replica-ground-') || cacheKey === 'replica-opaque-material-batch' ||
    cacheKey === 'replica-crystal-copper-weathering-v2';
}

function fastHook(material: MeshStandardMaterial, standard: MaterialHook): MaterialHook {
  const cacheKey = material.customProgramCacheKey();
  return {
    customProgramCacheKey: () => `${cacheKey}:replica-vertex-lit-v1`,
    onBeforeCompile(shader, renderer) {
      standard.onBeforeCompile.call(material, shader, renderer);
      shader.uniforms.replicaFastGround = lighting.ground;
      shader.uniforms.replicaFastSun = lighting.sun;
      shader.uniforms.replicaFastDirect = lighting.direct;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec3 replicaFastGround;
          uniform vec3 replicaFastSun;
          uniform float replicaFastDirect;
          varying vec3 vReplicaFastLight;`)
        .replace('#include <normal_vertex>', `#include <normal_vertex>
          vec3 replicaWorldNormal = inverseTransformDirection(transformedNormal, viewMatrix);
          float replicaUp = clamp(replicaWorldNormal.y, 0.0, 1.0);
          float replicaSideLight = max(0.0, dot(replicaWorldNormal, replicaFastSun));
          float replicaHeightShade = mix(.66, 1.0, replicaUp) + replicaFastDirect *
            (replicaSideLight - max(0.0, replicaFastSun.y) * replicaUp);
          vReplicaFastLight = replicaFastGround * replicaHeightShade;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n varying vec3 vReplicaFastLight;')
        .replace('#include <aomap_fragment>', `
          #ifdef USE_AOMAP
            diffuseColor.rgb *= mix(1.0, texture2D(aoMap, vAoMapUv).r, aoMapIntensity);
          #endif`)
        .replaceAll('reflectedLight.indirectDiffuse *=', 'diffuseColor.rgb *=')
        .replace('totalDiffuse + totalSpecular + totalEmissiveRadiance',
          'diffuseColor.rgb * vReplicaFastLight + totalEmissiveRadiance');
      for (const chunk of lightChunks) shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, '');
    },
  };
}

/**
 * Simplify light evaluation for the software Low preset without changing the
 * draw lists, mapped colors, tile ownership, or lamp emission. The GPU path
 * and higher software presets use the original per-pixel shader.
 */
export function prepareReplicaSoftwareMaterials(scene: Group, lod: Lod, enabled = true) {
  let work = compiled.get(scene);
  if (!work) {
    if (!enabled) return;
    const targets = new Map<MeshStandardMaterial, boolean>();
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (const material of [node.material].flat()) {
        if (!(material instanceof MeshStandardMaterial) || targets.get(material) === false) continue;
        targets.set(material, needFastHook(node, material, node.userData.group, lod));
      }
    });
    const entries: Entry[] = [];
    for (const [material, supported] of targets) {
      if (!supported) continue;
      const standard = { onBeforeCompile: material.onBeforeCompile, customProgramCacheKey: material.customProgramCacheKey };
      entries.push({ material, standard, fast: fastHook(material, standard) });
    }
    work = { entries, enabled: false };
    compiled.set(scene, work);
  }
  if (enabled === work.enabled) return;
  work.enabled = enabled;
  for (const { material, standard, fast } of work.entries) {
    const hook = enabled ? fast : standard;
    material.onBeforeCompile = hook.onBeforeCompile;
    material.customProgramCacheKey = hook.customProgramCacheKey;
    material.needsUpdate = true;
  }
}
