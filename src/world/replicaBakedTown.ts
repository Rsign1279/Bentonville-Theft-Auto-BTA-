import { Group, Mesh, type Object3D } from 'three';

export const bakedTownLayers = ['architecture', 'parcels'] as const;
export type BakedTownLayer = typeof bakedTownLayers[number];
export type BakedTownLod = 'near' | 'far';
type FileReceipt = { bytes: number; sha256: string };
export type BakedTownIndex = Map<string, Partial<Record<BakedTownLod, FileReceipt>>>;

export function bakedTownPath(layer: BakedTownLayer, tile: string, lod: BakedTownLod) {
  return `${layer}/${tile}${lod === 'far' ? '.far' : ''}.glb`;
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
}

/** Resolve and validate the complete retirement list before changing the scene.
 * The original glTF node indices are stable even when display names repeat. */
export function mountBakedArchitecture(scene: Group, baked: Group, sourceIndex: (node: Object3D) => number | undefined) {
  const ids: unknown = baked.userData.sourceNodes;
  if (baked.userData.architectureVersion !== 1 || !Array.isArray(ids) || !ids.length ||
      !ids.every(id => Number.isSafeInteger(id) && id >= 0) || new Set(ids).size !== ids.length)
    throw Error('Invalid replacement building metadata');
  bakedMeshes(baked, 'replica_architecture');
  const requested = new Set<number>(ids);
  const retired: Object3D[] = [];
  for (const original of scene.children) {
    const id = sourceIndex(original);
    if (id === undefined || !requested.has(id)) continue;
    if (!replaceable.has(original.userData.group)) throw Error('Replacement references a protected source');
    retired.push(original);
    requested.delete(id);
  }
  if (requested.size) throw Error('Replacement references a missing building source');

  // The authored residential roof/porch collider generator still needs the
  // original roof polygons in their original traversal order and world space.
  scene.updateMatrixWorld(true);
  const roofSurvey: Mesh[] = [];
  scene.traverse(node => {
    if (node instanceof Mesh && (node.userData.group === 'buildings' || node.userData.group === 'infill')) roofSurvey.push(node);
  });
  scene.remove(...retired);
  scene.add(baked);
  return { retired, roofSurvey };
}

export function mountBakedParcels(scene: Group, baked: Group) {
  if (baked.userData.parcelVersion !== 1) throw Error('Invalid baked parcel metadata');
  bakedMeshes(baked, 'replica_parcels');
  scene.add(baked);
}
