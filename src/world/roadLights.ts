import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Frustum, Matrix4,
  Mesh, ShaderMaterial, Sphere, Vector3, type Camera, type Scene,
} from 'three';

const cellSize = 32;
const visibleRange = 118;
const capacity = 24;
const segments = 5;
const pointCount = (segments + 1) ** 2;
const patchIndexCount = segments * segments * 6;

type Lamp = {
  x: number;
  z: number;
  height: number;
  radius: number;
  yaw: number;
  tint: Color;
};
type Patch = Lamp & {positions: Float32Array; bottom: number; top: number; distance: number};

const lightsByScene = new WeakMap<Scene, Map<string, Lamp>>();
const cellKey = (x: number, z: number) => `${x}:${z}`;

/** Registers original bulb positions while the world is built. */
export function registerRoadLight(scene: Scene, x: number, z: number, lampHeight: number, color: number, yaw = 0) {
  if (lampHeight < 2.8 || lampHeight > 14) return;
  let lights = lightsByScene.get(scene);
  if (!lights) lightsByScene.set(scene, lights = new Map());
  const key = cellKey(Math.round(x * 2), Math.round(z * 2));
  if (lights.has(key)) return;
  lights.set(key, {x, z, height: lampHeight, radius: Math.min(12.4, lampHeight * 1.42), yaw, tint: new Color(color)});
}

function bakePatch(lamp: Lamp, groundAt: (x: number, z: number) => number): Patch {
  const positions = new Float32Array(pointCount * 3);
  const sin = Math.sin(lamp.yaw), cos = Math.cos(lamp.yaw);
  let bottom = Infinity, top = -Infinity;
  for (let row = 0; row <= segments; row++) for (let col = 0; col <= segments; col++) {
    const u = (col * 2 / segments - 1) * lamp.radius * .83;
    const v = (row * 2 / segments - 1) * lamp.radius;
    const x = lamp.x + u * cos + v * sin, z = lamp.z - u * sin + v * cos;
    const y = groundAt(x, z) + .036;
    const offset = (row * (segments + 1) + col) * 3;
    positions[offset] = x;
    positions[offset + 1] = y;
    positions[offset + 2] = z;
    bottom = Math.min(y, bottom);
    top = Math.max(y, top);
  }
  return {...lamp, positions, bottom, top, distance: Infinity};
}

const vShader = /* glsl */ `
  attribute vec3 bulbTint;
  varying vec2 lightUV;
  varying vec3 lightTint;
  varying float eyeDepth;
  void main() {
    lightUV = uv * 2.0 - 1.0;
    lightTint = bulbTint;
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    eyeDepth = -eye.z;
    gl_Position = projectionMatrix * eye;
  }
`;
const fShader = /* glsl */ `
  uniform float brightness;
  uniform float dampRoad;
  varying vec2 lightUV;
  varying vec3 lightTint;
  varying float eyeDepth;
  void main() {
    float radial = dot(lightUV, lightUV);
    float cutoff = 1.0 - smoothstep(.25, 1.0, radial);
    float inverseSquare = 1.0 / (1.0 + 3.75 * radial);
    float fade = 1.0 - smoothstep(84.0, 118.0, eyeDepth);
    float alpha = cutoff * inverseSquare * fade * brightness;
    float wetCore = 1.0 + dampRoad * .16 * (1.0 - smoothstep(0.0, .5, radial));
    gl_FragColor = vec4(lightTint * wetCore, alpha);
    #include <colorspace_fragment>
  }
`;

/** Streams one additive ground batch. No lights are added to the world light array. */
export function installRoadLights(scene: Scene, groundAt: (x: number, z: number) => number, reflectionExcludedLayer?: number) {
  const lamps = lightsByScene.get(scene);
  if (!lamps?.size) return undefined;
  const cells = new Map<string, Patch[]>();
  for (const lamp of lamps.values()) {
    const id = cellKey(Math.floor(lamp.x / cellSize), Math.floor(lamp.z / cellSize));
    let cell = cells.get(id);
    if (!cell) cells.set(id, cell = []);
    cell.push(bakePatch(lamp, groundAt));
  }
  const position = new BufferAttribute(new Float32Array(capacity * pointCount * 3), 3).setUsage(DynamicDrawUsage);
  const tint = new BufferAttribute(new Float32Array(capacity * pointCount * 3), 3).setUsage(DynamicDrawUsage);
  const uv = new Float32Array(capacity * pointCount * 2);
  const indices = new Uint16Array(capacity * patchIndexCount);
  for (let patch = 0; patch < capacity; patch++) {
    const firstPoint = patch * pointCount;
    let index = patch * patchIndexCount;
    for (let row = 0; row <= segments; row++) for (let col = 0; col <= segments; col++) {
      const point = firstPoint + row * (segments + 1) + col;
      uv[point * 2] = col / segments;
      uv[point * 2 + 1] = row / segments;
      if (row >= segments || col >= segments) continue;
      const next = point + segments + 1;
      indices.set([point, next, point + 1, point + 1, next, next + 1], index);
      index += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setAttribute('bulbTint', tint);
  geometry.setIndex(new BufferAttribute(indices, 1));
  const brightness = {value: 0}, dampRoad = {value: 0};
  const material = new ShaderMaterial({
    name: 'Soft streetlight spill',
    uniforms: {brightness, dampRoad},
    vertexShader: vShader,
    fragmentShader: fShader,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Baked streetlight ground pools';
  mesh.frustumCulled = false;
  mesh.visible = false;
  if (reflectionExcludedLayer !== undefined) mesh.layers.set(reflectionExcludedLayer);
  scene.add(mesh);

  const projection = new Matrix4(), frustum = new Frustum(), bounds = new Sphere();
  const direction = new Vector3(), oldDirection = new Vector3();
  const oldPosition = new Vector3(Infinity, Infinity, Infinity);
  const candidates: Patch[] = [], active: Patch[] = [];
  let previousProjection = 0;
  return (camera: Camera, night: number, wet: number, enabled: boolean) => {
    if (!enabled || night < .04 || camera.position.y > 62) {
      mesh.visible = false;
      return;
    }
    brightness.value = Math.min(1, Math.max(0, (night - .04) / .88)) * .28;
    dampRoad.value = wet;
    mesh.visible = active.length > 0;
    const zoom = camera.projectionMatrix.elements[0];
    camera.getWorldDirection(direction);
    if (oldPosition.distanceToSquared(camera.position) < 9 && oldDirection.dot(direction) > .9986 &&
        Math.abs(zoom - previousProjection) <= Math.abs(zoom) * .01) return;
    oldPosition.copy(camera.position);
    oldDirection.copy(direction);
    previousProjection = zoom;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const {x, y, z} = camera.position;
    candidates.length = 0;
    for (let i = Math.floor((x - visibleRange) / cellSize); i <= Math.floor((x + visibleRange) / cellSize); i++) {
      for (let j = Math.floor((z - visibleRange) / cellSize); j <= Math.floor((z + visibleRange) / cellSize); j++) {
        const cell = cells.get(cellKey(i, j));
        if (!cell) continue;
        for (const patch of cell) {
          const middleY = (patch.top + patch.bottom) * .5;
          patch.distance = (patch.x - x) ** 2 + (middleY - y) ** 2 + (patch.z - z) ** 2;
          if (patch.distance > visibleRange ** 2) continue;
          bounds.center.set(patch.x, middleY, patch.z);
          bounds.radius = patch.radius + (patch.top - patch.bottom) * .5 + 4;
          if (frustum.intersectsSphere(bounds)) candidates.push(patch);
        }
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const count = Math.min(capacity, candidates.length);
    let changed = false;
    for (let i = 0; i < count; i++) {
      const patch = candidates[i];
      if (active[i] === patch) continue;
      active[i] = patch;
      changed = true;
      const firstPoint = i * pointCount;
      position.array.set(patch.positions, firstPoint * 3);
      const {r, g, b} = patch.tint;
      for (let p = firstPoint; p < firstPoint + pointCount; p++) tint.setXYZ(p, r, g, b);
    }
    active.length = count;
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count * patchIndexCount);
    if (changed) for (const attribute of [position, tint]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * pointCount * 3);
      attribute.needsUpdate = true;
    }
  };
}
