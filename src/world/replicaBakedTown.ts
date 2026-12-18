import { BufferAttribute, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';

export const bakedTownLayers = ['architecture', 'parcels'] as const;
export type BakedTownLayer = typeof bakedTownLayers[number];
export type BakedTownLod = 'near' | 'far';
type FileReceipt = { bytes: number; sha256: string };
export type BakedTownIndex = Map<string, Partial<Record<BakedTownLod, FileReceipt>>>;

export function bakedTownPath(layer: BakedTownLayer, tile: string, lod: BakedTownLod) {
  return `${layer}/${tile}${lod === 'far' ? '.far' : ''}.glb`;
}

/** Bound optional work through the response body and any verification. A
 * custom fetch that ignores abort must still let the archived tile load. */
export async function withBakedArtworkDeadline<T>(milliseconds: number, read: (signal: AbortSignal) => Promise<T>,
  caller?: AbortSignal): Promise<T> {
  if (caller?.aborted) throw caller.reason;
  const controller = new AbortController();
  const cancel = () => controller.abort(caller?.reason);
  const stopped = new Promise<never>((_, reject) => {
    controller.signal.onabort = () => reject(controller.signal.reason);
  });
  const timer = setTimeout(() => controller.abort(new DOMException('Optional replica artwork timed out', 'TimeoutError')), milliseconds);
  caller?.addEventListener('abort', cancel, { once: true });
  try {
    const result = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw controller.signal.reason;
      return read(controller.signal);
    });
    return await Promise.race([result, stopped]);
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', cancel);
    controller.signal.onabort = null;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readBakedTownIndex(value: unknown, tileIds: ReadonlySet<string>): BakedTownIndex {
  if (!record(value) || value.version !== 1 || !record(value.tiles)) throw Error('Invalid baked town index');
  const index: BakedTownIndex = new Map();
  for (const [id, receipts] of Object.entries(value.tiles)) {
    if (!tileIds.has(id) || !record(receipts)) throw Error('Unknown baked town tile');
    const lods: Partial<Record<BakedTownLod, FileReceipt>> = {};
    for (const [lod, receipt] of Object.entries(receipts)) {
      if ((lod !== 'near' && lod !== 'far') || !record(receipt) || typeof receipt.bytes !== 'number' ||
          !Number.isSafeInteger(receipt.bytes) || receipt.bytes < 20 || receipt.bytes > 12_000_000 ||
          typeof receipt.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.sha256)) throw Error('Invalid baked town receipt');
      lods[lod] = { bytes: receipt.bytes, sha256: receipt.sha256 };
    }
    if (lods.near || lods.far) index.set(id, lods);
  }
  return index;
}

const replaceable = new Set(['buildings', 'infill', 'skyline']);

function bakedMeshes(baked: Group, group: string) {
  const meshes: Mesh[] = [];
  baked.traverse(node => {
    if (!(node instanceof Mesh)) return;
    // GLTFLoader puts a node's extras on the Group when a mesh has several
    // material primitives. Its primitive Mesh children inherit that label.
    let owner: Object3D | null = node;
    while (owner && owner !== baked && owner.userData.group === undefined) owner = owner.parent;
    if (!owner || owner === baked || owner.userData.group !== group) throw Error('Unexpected baked town mesh group');
    meshes.push(node);
  });
  if (!meshes.length) throw Error('Empty baked town model');
  for (const mesh of meshes) mesh.userData.group = group;
  return meshes;
}

/** Resolve and validate the complete retirement list before changing the scene.
 * The original glTF node indices are stable even when display names repeat. */
export function mountBakedArchitecture(scene: Group, baked: Group, sourceIndex: (node: Object3D) => number | undefined) {
  const ids: unknown = baked.userData.sourceNodes;
  if (baked.userData.architectureVersion !== 1 || !Array.isArray(ids) || !ids.length ||
      !ids.every(id => Number.isSafeInteger(id) && id >= 0) || new Set(ids).size !== ids.length)
    throw Error('Invalid replacement building metadata');
  const meshes = bakedMeshes(baked, 'replica_architecture');
  const requested = new Set<number>(ids);
  const cuts: unknown = baked.userData.sourceCuts ?? {};
  if (!record(cuts) || Object.keys(cuts).some(id => !/^(?:0|[1-9]\d*)$/.test(id) || !requested.has(Number(id))))
    throw Error('Invalid archived facade selection');
  const sliced = new Map<Mesh, number[]>();
  const retired: Object3D[] = [];
  for (const original of scene.children) {
    const id = sourceIndex(original);
    if (id === undefined || !requested.has(id)) continue;
    if (!replaceable.has(original.userData.group)) throw Error('Replacement references a protected source');
    const ordinals = cuts[id];
    if (ordinals !== undefined) {
      const index = original instanceof Mesh ? original.geometry.index : undefined;
      if (!(original instanceof Mesh) || original.children.length || !index || index.count % 3 ||
          !Array.isArray(ordinals) || ordinals.length === 0 || ordinals.length >= index.count / 3 ||
          ordinals.some((face, at) => !Number.isSafeInteger(face) || face < 0 || face >= index.count / 3 ||
            (at > 0 && face <= ordinals[at - 1]))) throw Error('Invalid archived facade face range');
      sliced.set(original, ordinals);
    } else retired.push(original);
    requested.delete(id);
  }
  if (requested.size) throw Error('Replacement references a missing building source');

  // The authored residential roof/porch collider generator still needs the
  // original roof polygons in their original traversal order and world space.
  scene.updateMatrixWorld(true);
  const roofSurvey: Mesh[] = [];
  const originalGeometry = new Map<Mesh, Mesh>();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    if (sliced.has(node)) {
      const archived = node.clone(false);
      originalGeometry.set(node, archived);
    }
    if (node.userData.group === 'buildings' || node.userData.group === 'infill') roofSurvey.push(originalGeometry.get(node) ?? node);
  });
  scene.remove(...retired);
  for (const [node, ordinals] of sliced) {
    const archived = originalGeometry.get(node)!;
    const source = archived.geometry.index!.array;
    const retained = source.slice(0, ordinals.length * 3);
    for (const [i, face] of ordinals.entries()) retained.set(source.subarray(face * 3, face * 3 + 3), i * 3);
    node.geometry = node.geometry.clone().setIndex(new BufferAttribute(retained, 1));
    retired.push(archived);
  }
  for (const mesh of meshes) {
    const material = mesh.material;
    // Pass 34: the baked metal-roof sheets (roughness .62, metalness .35) mirrored the cyan sky on flat commercial
    // roofs. Keep them matte weathered membrane: high roughness, almost no metalness, softened seam normals.
    if (material instanceof MeshStandardMaterial && /^Seamed metal roof/.test(material.name) && !material.userData.pass34Matte) {
      material.userData.pass34Matte = true;
      material.roughness = .93;
      material.metalness = .03;
      material.normalScale.multiplyScalar(.45);
      material.envMapIntensity = Math.min(material.envMapIntensity, .35);
    }
    // Pass 39: subdivide wide horizontal hotel glazing bands on the Square hotel (w967676430)
    // into crisp individual dark square window panes separated by matte brick/stone piers (zero extra geometry/draws).
    if (material instanceof MeshStandardMaterial && /^(?:Daylit glass|Distance glazing)/.test(material.name) && !material.userData.pass39HotelPanes) {
      material.userData.pass39HotelPanes = true;
      const prevKey = material.customProgramCacheKey?.bind(material);
      material.customProgramCacheKey = () => `${prevKey ? prevKey() : 'std'}-p39-hotel-panes-v2`;
      const prevCompile = material.onBeforeCompile.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        prevCompile(shader, renderer);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vP39HotelWorld;')
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvP39HotelWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vP39HotelWorld;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            bool p39HotelIn = vP39HotelWorld.x > 634.0 && vP39HotelWorld.x < 680.0 &&
              vP39HotelWorld.z > -912.0 && vP39HotelWorld.z < -835.0 &&
              vP39HotelWorld.y > 42.2 && vP39HotelWorld.y < 65.5;
            float p39HotelPier = 0.0;
            if (p39HotelIn) {
              vec3 p39N = normalize(cross(dFdx(vP39HotelWorld), dFdy(vP39HotelWorld)));
              float p39Axis = abs(p39N.x) > abs(p39N.z) ? vP39HotelWorld.z : vP39HotelWorld.x;
              float p39Cell = fract((p39Axis + 0.15) / 2.48);
              float p39Bay = floor((p39Axis + 0.15) / 2.48);
              if (p39Cell < 0.21 || p39Cell > 0.79) {
                p39HotelPier = 1.0;
                float p39Course = 0.96 + 0.04 * sin(vP39HotelWorld.y * 28.0);
                float p39Tone = 0.96 + 0.08 * fract(sin(p39Bay * 12.9898) * 43758.5453);
                float p39Edge = min(abs(p39Cell - 0.21), abs(p39Cell - 0.79));
                float p39Jamb = p39Edge < 0.03 ? 0.80 : 1.0;
                vec3 p39Masonry = vP39HotelWorld.y < 46.5 ? vec3(0.56, 0.45, 0.32) : vec3(0.305, 0.132, 0.066);
                diffuseColor.rgb = p39Masonry * p39Course * p39Tone * p39Jamb;
              } else {
                float p39U = (p39Cell - 0.21) / 0.58;
                bool p39Frame = p39U < 0.05 || p39U > 0.95 || abs(p39U - 0.5) < 0.028;
                if (p39Frame) {
                  diffuseColor.rgb = vec3(0.034, 0.032, 0.030);
                } else {
                  float p39PaneSide = p39U < 0.5 ? 0.92 : 1.08;
                  diffuseColor.rgb = vec3(0.013, 0.017, 0.021) * p39PaneSide;
                }
              }
            }`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            if (p39HotelIn) {
              roughnessFactor = p39HotelPier > 0.5 ? 0.89 : 0.48;
            }`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
            if (p39HotelIn) {
              metalnessFactor = p39HotelPier > 0.5 ? 0.01 : 0.05;
            }`);
      };
      material.needsUpdate = true;
    }
    if (!(material instanceof MeshStandardMaterial) || !material.transparent ||
        material.name !== 'Clear coated market display glass') continue;
    // A lighter, rougher coating keeps the display readable through reflected sky.
    material.opacity = .23;
    material.roughness = .36;
    material.metalness = .07;
  }
  scene.add(baked);
  return { retired, roofSurvey };
}

export function mountBakedParcels(scene: Group, baked: Group) {
  if (baked.userData.parcelVersion !== 1) throw Error('Invalid baked parcel metadata');
  bakedMeshes(baked, 'replica_parcels');
  scene.add(baked);
}
