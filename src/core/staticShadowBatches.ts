import * as T from 'three';

export interface StaticShadowItem {
  readonly m: Float32Array;
}

export type VisitStaticShadowPool = (source: T.InstancedMesh, items: readonly StaticShadowItem[]) => void;

interface ShadowBatch {
  geometry: T.BufferGeometry;
  center: T.Vector3;
  halfSize: T.Vector3;
  items: StaticShadowItem[];
  next: StaticShadowItem[];
  mesh?: T.InstancedMesh;
}

// The final clip transform is evaluated in GPU float precision.
const clipPadding = .02;

function overlapsShadows(frusta: readonly T.Frustum[], batch: ShadowBatch, m: Float32Array) {
  const {x, y, z} = batch.center;
  const {x: hx, y: hy, z: hz} = batch.halfSize;
  const cx = m[12] + m[0]*x + m[4]*y + m[8]*z;
  const cy = m[13] + m[1]*x + m[5]*y + m[9]*z;
  const cz = m[14] + m[2]*x + m[6]*y + m[10]*z;
  const ex = Math.abs(m[0])*hx + Math.abs(m[4])*hy + Math.abs(m[8])*hz;
  const ey = Math.abs(m[1])*hx + Math.abs(m[5])*hy + Math.abs(m[9])*hz;
  const ez = Math.abs(m[2])*hx + Math.abs(m[6])*hy + Math.abs(m[10])*hz;
  for (const frustum of frusta) {
    let outside = false;
    for (const {normal: n, constant} of frustum.planes) {
      const support = Math.abs(n.x)*ex + Math.abs(n.y)*ey + Math.abs(n.z)*ez;
      if (n.x*cx + n.y*cy + n.z*cz + constant + support < -clipPadding) {
        outside = true;
        break;
      }
    }
    if (!outside) return true;
  }
  return false;
}

function updateBatch(batch: ShadowBatch, scene: T.Scene, material: T.MeshBasicMaterial) {
  const items = batch.next, previous = batch.items;
  batch.items = items;
  batch.next = previous;
  if (!items.length) return;

  let mesh = batch.mesh;
  if (!mesh || mesh.instanceMatrix.count < items.length) {
    if (mesh) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    const capacity = 2 ** Math.ceil(Math.log2(items.length));
    mesh = new T.InstancedMesh(batch.geometry, material, capacity);
    mesh.name = 'City shadow casters';
    mesh.castShadow = true;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.mesh = mesh;
    scene.add(mesh);
    previous.length = 0;
  }
  mesh.count = items.length;
  let first = 0;
  while (first < items.length && items[first] === previous[first]) first++;
  if (first < items.length) {
    let end = items.length;
    while (end > first && items[end-1] === previous[end-1]) end--;
    const attribute = mesh.instanceMatrix;
    const matrices = attribute.array as Float32Array;
    for (let i = first; i < end; i++) matrices.set(items[i].m, i * 16);
    attribute.addUpdateRange(first * 16, (end - first) * 16);
    attribute.needsUpdate = true;
  }
  mesh.visible = true;
}

/** Coalesce opaque static casters by geometry across the active sun shadow passes. */
export function attachStaticShadowBatches(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  visitPools: (visit: VisitStaticShadowPool) => void,
) {
  const batches = new Map<T.BufferGeometry, ShadowBatch>();
  const muted: T.InstancedMesh[] = [];
  const material = new T.MeshBasicMaterial();
  const identity = new T.Matrix4();
  const frusta: T.Frustum[] = [];
  const availableFrusta: T.Frustum[] = [];
  const shadows = renderer.shadowMap;
  const render = shadows.render.bind(shadows);

  const collect: VisitStaticShadowPool = (source, items) => {
    const sourceMaterial = source.material;
    // Keeping other caster types on Three's path preserves special depth
    // materials, layer masks, and any future moving world pools.
    if (items.length !== source.count || Array.isArray(sourceMaterial) || !sourceMaterial.visible || sourceMaterial.transparent ||
        sourceMaterial.side !== T.FrontSide || sourceMaterial.shadowSide !== null ||
        sourceMaterial.alphaTest || sourceMaterial.alphaToCoverage || sourceMaterial.alphaHash ||
        ('wireframe' in sourceMaterial && sourceMaterial.wireframe) ||
        ('displacementMap' in sourceMaterial && sourceMaterial.displacementMap) ||
        sourceMaterial.clippingPlanes?.length || source.customDepthMaterial ||
        source.layers.mask !== 1 || !source.matrixWorld.equals(identity)) return;

    const {geometry} = source;
    let batch = batches.get(geometry);
    if (!batch) {
      geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!;
      const createdBatch: ShadowBatch = {geometry, center: bounds.getCenter(new T.Vector3()),
        halfSize: bounds.getSize(new T.Vector3()).multiplyScalar(.5), items: [], next: []};
      batch = createdBatch;
      batches.set(geometry, batch);
      const evict = () => {
        geometry.removeEventListener('dispose', evict);
        if (batches.get(geometry) !== createdBatch) return;
        batches.delete(geometry);
        // Streamed source pools can replace and dispose their cloned geometry.
        const mesh = createdBatch.mesh;
        mesh?.removeFromParent();
        mesh?.dispose();
      };
      geometry.addEventListener('dispose', evict);
    }
    for (const item of items) if (overlapsShadows(frusta, batch, item.m)) batch.next.push(item);
    muted.push(source);
    source.castShadow = false;
  };

  shadows.render = (lights, targetScene, view) => {
    if (!shadows.enabled || (!shadows.autoUpdate && !shadows.needsUpdate) || shadows.type !== T.PCFShadowMap ||
        targetScene !== scene || view !== camera || !view.layers.isEnabled(0) ||
        lights.length === 0 || lights.some(light => !(light instanceof T.DirectionalLight))) {
      render(lights, targetScene, view);
      return;
    }

    // The renderer already updated world matrices and built the main render
    // list. Coalesce the union of active sun volumes once and let Three render
    // each map with its own clip planes and material state.
    frusta.length = 0;
    for (const source of lights) {
      const sun = source as T.DirectionalLight;
      if (!sun.shadow.autoUpdate && !sun.shadow.needsUpdate) continue;
      sun.shadow.updateMatrices(sun);
      const index = frusta.length;
      const frustum = availableFrusta[index] ?? (availableFrusta[index] = new T.Frustum());
      frusta.push(frustum.copy(sun.shadow.getFrustum()));
    }
    if (!frusta.length) {
      render(lights, targetScene, view);
      return;
    }
    for (const batch of batches.values()) batch.next.length = 0;
    try {
      visitPools(collect);
      for (const batch of batches.values()) updateBatch(batch, scene, material);
      render(lights, targetScene, view);
    } finally {
      for (const source of muted) source.castShadow = true;
      muted.length = 0;
      for (const {mesh} of batches.values()) if (mesh) mesh.visible = false;
    }
  };
}
