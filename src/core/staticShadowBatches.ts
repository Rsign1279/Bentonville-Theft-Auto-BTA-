import * as T from 'three';

export interface StaticShadowItem {
  readonly m: Float32Array;
}

export type VisitStaticShadowPool = (source: T.InstancedMesh, items: readonly StaticShadowItem[]) => void;

interface ShadowBatch {
  geometry: T.BufferGeometry;
  center: T.Vector3;
  halfSize: T.Vector3;
  cascades: Map<T.Camera, ShadowInstances>;
}

interface ShadowInstances {
  camera: T.Camera;
  items: StaticShadowItem[];
  next: StaticShadowItem[];
  mesh?: T.InstancedMesh;
}

// The final clip transform is evaluated in GPU float precision.
const clipPadding = .02;

function collectInstance(lights: readonly T.DirectionalLight[], cascades: readonly ShadowInstances[],
  batch: ShadowBatch, item: StaticShadowItem) {
  const m = item.m;
  const {x, y, z} = batch.center;
  const {x: hx, y: hy, z: hz} = batch.halfSize;
  const cx = m[12] + m[0]*x + m[4]*y + m[8]*z;
  const cy = m[13] + m[1]*x + m[5]*y + m[9]*z;
  const cz = m[14] + m[2]*x + m[6]*y + m[10]*z;
  const ex = Math.abs(m[0])*hx + Math.abs(m[4])*hy + Math.abs(m[8])*hz;
  const ey = Math.abs(m[1])*hx + Math.abs(m[5])*hy + Math.abs(m[9])*hz;
  const ez = Math.abs(m[2])*hx + Math.abs(m[6])*hy + Math.abs(m[10])*hz;
  cascade: for (let i = 0; i < lights.length; i++) {
    for (const {normal: n, constant} of lights[i].shadow.getFrustum().planes) {
      const support = Math.abs(n.x)*ex + Math.abs(n.y)*ey + Math.abs(n.z)*ez;
      if (n.x*cx + n.y*cy + n.z*cz + constant + support < -clipPadding) continue cascade;
    }
    cascades[i].next.push(item);
  }
}

function updateInstances(batch: ShadowBatch, cascade: ShadowInstances, scene: T.Scene, material: T.MeshBasicMaterial) {
  const items = cascade.next, previous = cascade.items;
  cascade.items = items;
  cascade.next = previous;
  if (!items.length) return;

  let mesh = cascade.mesh;
  if (!mesh || mesh.instanceMatrix.count < items.length) {
    if (mesh) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    const capacity = 2 ** Math.ceil(Math.log2(items.length));
    const proxy = new T.InstancedMesh(batch.geometry, material, capacity);
    proxy.name = 'City shadow casters';
    proxy.castShadow = true;
    proxy.visible = false;
    proxy.frustumCulled = false;
    proxy.matrixAutoUpdate = false;
    proxy.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Three traverses the same scene for each shadow map. A zero instance
    // count skips the draw entirely when the mesh belongs to another map.
    proxy.onBeforeShadow = (_renderer, _object, _view, shadowCamera) => {
      if (shadowCamera !== cascade.camera) proxy.count = 0;
    };
    proxy.onAfterShadow = () => { proxy.count = cascade.items.length; };
    cascade.mesh = mesh = proxy;
    scene.add(proxy);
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
  return mesh;
}

/** Coalesce opaque static casters by geometry within each active sun shadow pass. */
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
  const activeLights: T.DirectionalLight[] = [];
  const selectedCascades: ShadowInstances[] = [];
  const shown: ShadowInstances[] = [];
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
        halfSize: bounds.getSize(new T.Vector3()).multiplyScalar(.5), cascades: new Map()};
      batch = createdBatch;
      batches.set(geometry, batch);
      const evict = () => {
        geometry.removeEventListener('dispose', evict);
        if (batches.get(geometry) !== createdBatch) return;
        batches.delete(geometry);
        // Streamed source pools can replace and dispose their cloned geometry.
        for (const {mesh} of createdBatch.cascades.values()) {
          mesh?.removeFromParent();
          mesh?.dispose();
        }
      };
      geometry.addEventListener('dispose', evict);
    }
    selectedCascades.length = 0;
    for (const sun of activeLights) {
      const camera = sun.shadow.camera;
      let cascade = batch.cascades.get(camera);
      if (!cascade) batch.cascades.set(camera, cascade = {camera, items: [], next: []});
      selectedCascades.push(cascade);
    }
    for (const item of items) collectInstance(activeLights, selectedCascades, batch, item);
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
    // list. Gather each map's casters from its own frustum before Three starts
    // the shadow render. Camera identity lets the proxy select its map.
    activeLights.length = 0;
    for (const source of lights) {
      const sun = source as T.DirectionalLight;
      if (!sun.shadow.autoUpdate && !sun.shadow.needsUpdate) continue;
      if (activeLights.some(light => light.shadow.camera === sun.shadow.camera)) {
        render(lights, targetScene, view);
        return;
      }
      sun.shadow.updateMatrices(sun);
      activeLights.push(sun);
    }
    if (!activeLights.length) {
      render(lights, targetScene, view);
      return;
    }
    for (const {cascades} of batches.values()) for (const sun of activeLights) {
      const cascade = cascades.get(sun.shadow.camera);
      if (cascade) cascade.next.length = 0;
    }
    try {
      visitPools(collect);
      for (const batch of batches.values()) for (const sun of activeLights) {
        const cascade = batch.cascades.get(sun.shadow.camera);
        if (cascade && updateInstances(batch, cascade, scene, material)) shown.push(cascade);
      }
      render(lights, targetScene, view);
    } finally {
      for (const source of muted) source.castShadow = true;
      muted.length = 0;
      for (const {mesh, items} of shown) if (mesh) {
        mesh.count = items.length;
        mesh.visible = false;
      }
      shown.length = 0;
    }
  };
}
