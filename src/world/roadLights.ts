import {
  AddEquation, AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, DstColorFactor, DynamicDrawUsage,
  Frustum, Matrix4, Mesh, OneFactor, ShaderMaterial, Sphere, SrcAlphaFactor, Vector3, type Camera, type Scene,
} from 'three';

const cellSize = 32;
const visibleRange = 118;
const capacity = 24;
/** Extra pools a Medium+ style may add on top of the base 24 (round three, Package B). */
const maxExtraPools = 40;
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
type Patch = Lamp & {positions: Float32Array; bottom: number; top: number; distance: number; crowd?: number};

const lightsByScene = new WeakMap<Scene, Map<string, Lamp>>();

/**
 * How a Medium+ world module asks for the pools to be drawn. Without a style the
 * batch keeps its original additive look, capacity and range (Low and legacy).
 */
export type RoadLightStyle = {
  /** Pools drawn beyond the base 24 (0..40). */
  extraPools: number;
  /** Distance (m) at which pools fade out completely; the fade starts 70 % of the way. */
  range: number;
  /** Peak lamp-to-ambient ratio at the pool centre: the surface is scaled by (1 + gain), so pale paving keeps its texture. */
  gain: number;
  /** Optional warm light added on top (output units), so a dark road still shows sodium colour under the head. One extra draw. */
  lift?: number;
};
type Installation = {
  cells: Map<string, Patch[]>;
  groundAt: (x: number, z: number) => number | undefined;
  style: RoadLightStyle | null;
  streamed: boolean;
  /** Forces the next update to reselect pools. */
  dirty: boolean;
};
const installations = new WeakMap<Scene, Installation>();

/** Sets or clears (null) the Medium+ pool style for the scene's batch. */
export function setRoadLightStyle(scene: Scene, style: RoadLightStyle | null) {
  const installation = installations.get(scene);
  if (!installation) return;
  installation.style = style ? {...style, extraPools: Math.max(0, Math.min(maxExtraPools, Math.round(style.extraPools)))} : null;
  installation.dirty = true;
}

export type LateRoadLight = {x: number; z: number; height: number; color: number; yaw?: number; fallbackGround?: number};
/**
 * Adds lamps to a batch that is already installed (world modules load after the
 * city). Returns a function that removes them again. A no-op before install.
 */
export function addRoadLights(scene: Scene, list: readonly LateRoadLight[]): () => void {
  const installation = installations.get(scene);
  if (!installation) return () => {};
  const added: Patch[] = [];
  for (const light of list) {
    if (light.height < (installation.streamed ? .8 : 2.8) || light.height > 14) continue;
    const patch = bakePatch({x: light.x, z: light.z, height: light.height, radius: Math.min(12.4, light.height * 1.42),
      yaw: light.yaw ?? 0, tint: new Color(light.color)}, (x,z) => installation.groundAt(x,z) ?? light.fallbackGround ?? 0);
    const id = cellKey(Math.floor(light.x / cellSize), Math.floor(light.z / cellSize));
    let cell = installation.cells.get(id);
    if (!cell) installation.cells.set(id, cell = []);
    cell.push(patch);
    added.push(patch);
  }
  forgetCrowding(installation);
  installation.dirty = true;
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const gone = new Set(added);
    for (const [id, cell] of installation.cells) {
      const kept = cell.filter(patch => !gone.has(patch));
      if (kept.length !== cell.length) {
        if (kept.length) installation.cells.set(id, kept); else installation.cells.delete(id);
      }
    }
    forgetCrowding(installation);
    installation.dirty = true;
  };
}
const cellKey = (x: number, z: number) => `${x}:${z}`;

function forgetCrowding(installation: Installation) {
  for (const cell of installation.cells.values()) for (const patch of cell) patch.crowd = undefined;
}
/**
 * How many other pools overlap this one. With the Medium+ style the pools scale the
 * lit surface, so overlapping pools would multiply; each pool's share is divided
 * among its neighbours so a row of downtown lamps lights the walk evenly.
 */
function crowding(installation: Installation, patch: Patch) {
  if (patch.crowd !== undefined) return patch.crowd;
  let crowd = 0;
  const i0 = Math.floor(patch.x / cellSize), j0 = Math.floor(patch.z / cellSize);
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
    for (const other of installation.cells.get(cellKey(i, j)) ?? []) {
      if (other === patch) continue;
      const reach = (patch.radius + other.radius) * .8, d = Math.hypot(other.x - patch.x, other.z - patch.z);
      if (d < reach) crowd += 1 - d / reach;
    }
  }
  return patch.crowd = crowd;
}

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
  uniform float lightMode, gain, fadeStart, fadeEnd, lift;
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
    if (lightMode > .5) {
      // Light, not paint: blended as dst * (1 + src), so the pool scales what the
      // surface already shows under the night ambient. Dark asphalt brightens to a
      // mid grey, pale paving keeps its texture and never turns into a flat white
      // sheet. A cone: a hot centre under the head, a soft shoulder, no rim.
      float r = clamp(radial, 0.0, 1.0);
      float cone = pow(1.0 / (1.0 + 3.2 * r), 1.6);
      float edge = 1.0 - smoothstep(.45, 1.0, r);
      float far = 1.0 - smoothstep(fadeStart, fadeEnd, eyeDepth);
      float core = 1.0 - dampRoad * .35;
      vec3 warm = mix(vec3(max(lightTint.r, max(lightTint.g, lightTint.b))), lightTint, .85);
      gl_FragColor = vec4(warm * (gain * brightness * cone * edge * far * core), 1.0);
      if (lightMode > 1.5) {
        // The colour pass: a little warm light added under the hot core only, so dark
        // asphalt turns sodium-orange instead of a brighter blue-grey.
        float hot = cone * edge;
        gl_FragColor = vec4(lightTint * (lift * brightness * hot * far * core), 1.0);
      }
    }
  }
`;

/** Streams one additive ground batch. No lights are added to the world light array. */
export function installRoadLights(scene: Scene, groundAt: Installation['groundAt'], reflectionExcludedLayer?: number,
  streamed = false) {
  const lamps = lightsByScene.get(scene);
  if (!lamps?.size && !streamed) return undefined;
  const cells = new Map<string, Patch[]>();
  const installation: Installation = {cells, groundAt, style: null, dirty: false, streamed};
  installations.set(scene, installation);
  for (const lamp of lamps?.values() ?? []) {
    const id = cellKey(Math.floor(lamp.x / cellSize), Math.floor(lamp.z / cellSize));
    let cell = cells.get(id);
    if (!cell) cells.set(id, cell = []);
    cell.push(bakePatch(lamp, (x,z) => groundAt(x,z) ?? 0));
  }
  const room = capacity + maxExtraPools;
  const position = new BufferAttribute(new Float32Array(room * pointCount * 3), 3).setUsage(DynamicDrawUsage);
  const tint = new BufferAttribute(new Float32Array(room * pointCount * 3), 3).setUsage(DynamicDrawUsage);
  const uv = new Float32Array(room * pointCount * 2);
  const indices = new Uint16Array(room * patchIndexCount);
  for (let patch = 0; patch < room; patch++) {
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
  const lightMode = {value: 0}, gain = {value: 0}, fadeStart = {value: 84}, fadeEnd = {value: 118}, lift = {value: 0};
  const material = new ShaderMaterial({
    name: 'Soft streetlight spill',
    uniforms: {brightness, dampRoad, lightMode, gain, fadeStart, fadeEnd, lift},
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
  // Styled only, made on first use: the additive colour pass over the same patches
  // (shares geometry and uniforms), so Low and legacy keep a single mesh.
  let colour: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  const showColour = (show: boolean) => {
    if (show && !colour) {
      const colourMaterial = material.clone();
      colourMaterial.name = 'Soft streetlight colour';
      colourMaterial.uniforms = {...material.uniforms, lightMode: {value: 2}};
      colourMaterial.blending = CustomBlending;
      colourMaterial.blendEquation = AddEquation;
      colourMaterial.blendSrc = OneFactor;
      colourMaterial.blendDst = OneFactor;
      colour = new Mesh(geometry, colourMaterial);
      colour.name = 'Baked streetlight ground colour';
      colour.frustumCulled = false;
      colour.renderOrder = 1;
      if (reflectionExcludedLayer !== undefined) colour.layers.set(reflectionExcludedLayer);
      scene.add(colour);
    }
    if (colour) colour.visible = show;
  };

  const projection = new Matrix4(), frustum = new Frustum(), bounds = new Sphere();
  const direction = new Vector3(), oldDirection = new Vector3();
  const oldPosition = new Vector3(Infinity, Infinity, Infinity);
  const candidates: Patch[] = [], active: Patch[] = [];
  let previousProjection = 0, styled: RoadLightStyle | null = null;
  const update = (camera: Camera, night: number, wet: number, enabled: boolean) => {
    if (!enabled || night < .04 || (!streamed && camera.position.y > 62)) {
      mesh.visible = false;
      showColour(false);
      return;
    }
    const style = installation.style;
    if (style !== styled) {
      styled = style;
      material.blending = style ? CustomBlending : AdditiveBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = style ? DstColorFactor : SrcAlphaFactor;
      material.blendDst = OneFactor;
      lightMode.value = style ? 1 : 0;
      active.length = 0;
      fadeEnd.value = style ? style.range : visibleRange;
      fadeStart.value = style ? style.range * .7 : 84;
    }
    if (style) gain.value = style.gain;
    lift.value = style?.lift ?? 0;
    const range = style ? style.range : visibleRange, limit = capacity + (style ? style.extraPools : 0);
    brightness.value = Math.min(1, Math.max(0, (night - .04) / .88)) * (style ? 1 : .28);
    dampRoad.value = wet;
    mesh.visible = active.length > 0;
    showColour(mesh.visible && lift.value > 0);
    const zoom = camera.projectionMatrix.elements[0];
    camera.getWorldDirection(direction);
    if (!installation.dirty && oldPosition.distanceToSquared(camera.position) < 9 && oldDirection.dot(direction) > .9986 &&
        Math.abs(zoom - previousProjection) <= Math.abs(zoom) * .01) return;
    installation.dirty = false;
    oldPosition.copy(camera.position);
    oldDirection.copy(direction);
    previousProjection = zoom;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const {x, y, z} = camera.position;
    candidates.length = 0;
    for (let i = Math.floor((x - range) / cellSize); i <= Math.floor((x + range) / cellSize); i++) {
      for (let j = Math.floor((z - range) / cellSize); j <= Math.floor((z + range) / cellSize); j++) {
        const cell = cells.get(cellKey(i, j));
        if (!cell) continue;
        for (const patch of cell) {
          const middleY = (patch.top + patch.bottom) * .5;
          patch.distance = (patch.x - x) ** 2 + (middleY - y) ** 2 + (patch.z - z) ** 2;
          if (patch.distance > range ** 2) continue;
          bounds.center.set(patch.x, middleY, patch.z);
          bounds.radius = patch.radius + (patch.top - patch.bottom) * .5 + 4;
          if (frustum.intersectsSphere(bounds)) candidates.push(patch);
        }
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const count = Math.min(limit, candidates.length);
    let changed = false;
    for (let i = 0; i < count; i++) {
      const patch = candidates[i];
      if (active[i] === patch) continue;
      active[i] = patch;
      changed = true;
      const firstPoint = i * pointCount;
      position.array.set(patch.positions, firstPoint * 3);
      const {r, g, b} = patch.tint, share = style ? 1 / (1 + crowding(installation, patch)) : 1;
      for (let p = firstPoint; p < firstPoint + pointCount; p++) tint.setXYZ(p, r * share, g * share, b * share);
    }
    active.length = count;
    mesh.visible = count > 0;
    showColour(mesh.visible && lift.value > 0);
    geometry.setDrawRange(0, count * patchIndexCount);
    if (changed) for (const attribute of [position, tint]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * pointCount * 3);
      attribute.needsUpdate = true;
    }
  };
  return Object.assign(update, {
    dispose() {
      mesh.removeFromParent();
      material.dispose();
      geometry.dispose();
      colour?.removeFromParent();
      colour?.material.dispose();
      if (installations.get(scene) === installation) installations.delete(scene);
    },
  });
}
