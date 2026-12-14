import {
  Box3, Color, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Scene, Vector3, type Camera, type Texture, type WebGLRenderer,
} from 'three';
import type { RealismTier } from '../core/graphics';
import { WaterPlanarReflection } from './waterPlanar';

type WaterSource = Mesh & { material: MeshStandardMaterial };
type Appearance = {
  sunDirection: Vector3; sunColor: Color; horizonColor: Color; zenithColor: Color; night: number; wet: number;
};
type Plane = { point: Vector3; bounds: Box3; source: WaterSource };
type Patch = { enable: (yes: boolean) => void };
type Entry = { sources: WaterSource[]; planes: Plane[]; ripples: Map<MeshStandardMaterial, number>; patches: Set<Patch> };

/** Apply optics only to exposed water geometry, leaving embankments and architectural glass intact. */
export function isReplicaWaterSurface(mesh: Mesh): mesh is WaterSource {
  return mesh.userData.group === 'water' && !(mesh instanceof InstancedMesh) && mesh.material instanceof MeshStandardMaterial &&
    /^(?:water tone \d+|intermittent basin|creek surface)$/i.test(mesh.material.name);
}

const worldCode = `
  uniform sampler2D replicaWaterSkyMirror;
  uniform mat4 replicaWaterMirrorMatrix;
  uniform vec3 replicaWaterLower, replicaWaterUpper, replicaWaterSun, replicaWaterSunColor;
  uniform float replicaWaterTime, replicaWaterDark, replicaWaterRain, replicaWaterMirrorLevel;
  uniform float replicaWaterMirrorWeight, replicaWaterDetail;
  varying vec3 vReplicaWaterPoint;

  vec3 shadeReplicaWater(vec3 source) {
    vec3 eye = cameraPosition - vReplicaWaterPoint;
    float distance = length(eye);
    vec3 sight = eye / max(distance, .01);
    vec2 location = vReplicaWaterPoint.xz;
    float seconds = replicaWaterTime;
    float wind = sin(dot(location, vec2(.031, -.059)) + seconds * .16);
    float longWave = cos(dot(location, vec2(.57, .81)) + seconds * .76 + wind * 1.19);
    float chop = cos(dot(location, vec2(2.27, -1.18)) - seconds * 1.38 + longWave * .48);
    float shortWave = cos(dot(location, vec2(4.06, 6.45)) + seconds * 1.8 + chop * .54);
    float close = 1. - smoothstep(7., 72., distance);
    float waveStrength = mix(.76, 1.76, replicaWaterRain);
    float waveDetail = 1. - smoothstep(.28, 1.14, length(fwidth(location)));
    vec2 slope = (.041 + wind * .015) * longWave * vec2(.67,.81) + (.006 + .025 * waveDetail) * chop * vec2(.84,-.53);
    if (replicaWaterDetail > 1.) slope += .021 * shortWave * close * vec2(.65,.74);
    slope *= waveStrength;
    vec3 normal = normalize(vec3(slope.x, 1., slope.y));
    float cosine = max(dot(sight, normal), 0.);
    float fresnel = .0204 + .9796 * pow(1. - cosine, 5.);
    vec3 reflected = reflect(-sight, normal);
    vec3 reflection = mix(replicaWaterLower, replicaWaterUpper, smoothstep(-.03, .73, reflected.y) * .87);
    vec3 plantBank = vec3(.027,.052,.029) * (1. - .75 * replicaWaterDark);
    reflection = mix(reflection, plantBank, 1. - smoothstep(.004,.11, reflected.y));

    // On the closest Ultra basin, a small mirrored camera adds real bridges,
    // buildings and foliage. Other heights already have the full sky term.
    if (replicaWaterMirrorWeight > .001 && abs(vReplicaWaterPoint.y - replicaWaterMirrorLevel) < 1.0) {
      vec4 projection = replicaWaterMirrorMatrix * vec4(vReplicaWaterPoint, 1.);
      vec2 st = projection.xy / max(projection.w, .001);
      st += slope * (.108 + .078 * replicaWaterRain) * (1. - .41 * close);
      vec2 edge = min(st, 1. - st);
      float mask = smoothstep(.015, .115, min(edge.x, edge.y));
      float blend = replicaWaterMirrorWeight * mask * (1. - smoothstep(167.,273.,distance));
      vec3 boatside = texture2D(replicaWaterSkyMirror, clamp(st,0.,1.)).rgb;
      reflection = mix(reflection, boatside * vec3(.81,.89,.85), blend);
    }

    float halfAngle = max(dot(normalize(sight + replicaWaterSun), normal), 0.);
    float glitter = pow(halfAngle, mix(118., 53., replicaWaterRain)) * .78 + pow(halfAngle, 34.) * .13;
    glitter *= max(replicaWaterSun.y * 1.8, 0.) * (1. - replicaWaterDark);
    // Oblique light has a longer path through the water column. Source
    // luminance distinguishes archive depth bands without carrying the cyan.
    float bedTone = dot(clamp(source, 0., 1.), vec3(.2126,.7152,.0722));
    float path = (.65 + .90 * (1. - bedTone)) / max(.44, cosine);
    vec3 transmittedBed = vec3(.066,.085,.057) * exp(-path * vec3(1.28,.72,.79));
    vec3 bottom = (vec3(.006,.014,.013) + transmittedBed) * (.92 + .085 * wind + .038 * longWave);
    float daylight = 1. - replicaWaterDark * .77;
    vec3 caustic = .008 * vec3(.66,1.,.75) * (close * cosine * cosine * max(0., chop * shortWave));
    float reflectionWeight = min(.96, .020 + .939 * fresnel + .035 * replicaWaterMirrorWeight * (1. - cosine * .72));
    // River banks and the rough surface scatter the brightest grazing rays.
    // In particular this softens the archive's inclined near-shore triangles.
    reflection = mix(reflection, plantBank, .29 * (1. - smoothstep(.07,.39,cosine)));
    return mix((bottom + caustic) * daylight, reflection, reflectionWeight) + replicaWaterSunColor * glitter;
  }
`;

function reflectionPlanes(source: WaterSource) {
  // One archive material can span several stepped pools. Quantized world
  // elevation keeps each candidate level independent without retessellation.
  const bins = new Map<number, { bounds: Box3; count: number; level: number }>();
  const position = source.geometry.getAttribute('position');
  const p = new Vector3();
  for (let i = 0, stride = Math.max(1, Math.floor(position.count / 3200)); i < position.count; i += stride) {
    p.fromBufferAttribute(position, i).applyMatrix4(source.matrixWorld);
    const band = Math.round(p.y * 3.5);
    const bin = bins.get(band) ?? {bounds: new Box3(), count: 0, level: 0};
    bin.bounds.expandByPoint(p);
    bin.count++;
    bin.level += p.y;
    bins.set(band, bin);
  }
  return [...bins.values()].filter(bin => bin.count >= 4)
    .sort((a,b) => b.count - a.count).slice(0, 12).map(({bounds, level, count}) => {
      const point = bounds.getCenter(new Vector3());
      point.y = level / count;
      return {point, bounds, source};
    });
}

/** Tier 1 uses sky optics on the original mesh. Tier 3 adds one budgeted planar capture. */
export class ReplicaWaterOptics {
  private readonly tiles = new WeakMap<Group, Entry>();
  private readonly patches = new WeakMap<MeshStandardMaterial, Patch>();
  private readonly uniforms = {
    replicaWaterTime: {value: 0}, replicaWaterLower: {value: new Color()}, replicaWaterUpper: {value: new Color()},
    replicaWaterSun: {value: new Vector3()}, replicaWaterSunColor: {value: new Color()},
    replicaWaterDark: {value: 0}, replicaWaterRain: {value: 0}, replicaWaterDetail: {value: 0},
    replicaWaterSkyMirror: {value: null as Texture | null}, replicaWaterMirrorMatrix: {value: new Matrix4()},
    replicaWaterMirrorLevel: {value: 0}, replicaWaterMirrorWeight: {value: 0},
  };
  private readonly frustum = new Frustum();
  private readonly transform = new Matrix4();
  private readonly center = new Vector3();
  private readonly forward = new Vector3();
  private readonly eye = new Vector3(Infinity, 0, 0);
  private readonly direction = new Vector3();
  private tier: RealismTier = 0;
  private version = -1;
  private active: Entry[] = [];
  private candidate?: Plane;
  private planar?: WaterPlanarReflection;
  private nextFrame = 0;

  prepare(scene: Group, lod: 'near' | 'far') {
    const sources: WaterSource[] = [], planes: Plane[] = [];
    const ripples = new Map<MeshStandardMaterial, number>(), patches = new Set<Patch>();
    scene.updateMatrixWorld(true);
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      if (/^Surface[ _]ripples/i.test(node.name) && node.material instanceof MeshStandardMaterial) {
        ripples.set(node.material, node.material.opacity);
      }
      if (!isReplicaWaterSurface(node)) return;
      const {material} = node;
      let patch = this.patches.get(material);
      if (!patch) {
        patch = this.patch(material);
        this.patches.set(material, patch);
      }
      patches.add(patch);
      sources.push(node);
      if (lod === 'near' && !/^creek surface$/i.test(material.name)) planes.push(...reflectionPlanes(node));
    });
    if (sources.length) this.tiles.set(scene, {sources, planes, ripples, patches});
  }

  private patch(material: MeshStandardMaterial): Patch {
    let enabled = false;
    const original = material.onBeforeCompile, originalKey = material.customProgramCacheKey;
    const compile: MeshStandardMaterial['onBeforeCompile'] = (shader, renderer) => {
      original.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vReplicaWaterPoint;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvReplicaWaterPoint = (modelMatrix * vec4(transformed,1.)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${worldCode}`)
        .replace('#include <opaque_fragment>', 'outgoingLight = shadeReplicaWater(diffuseColor.rgb);\n#include <opaque_fragment>');
    };
    return { enable: yes => {
      if (enabled === yes) return;
      enabled = yes;
      material.onBeforeCompile = yes ? compile : original;
      material.customProgramCacheKey = yes ? () => `${originalKey.call(material)}|replica-water-optics-v3` : originalKey;
      material.needsUpdate = true;
    } };
  }

  update(tiles: Iterable<{scene: Group}>, version: number, camera: Camera, tier: RealismTier, time: number,
    appearance: Appearance, outdoor: boolean) {
    if (tier === 0 && this.tier === 0) return;
    if (version !== this.version || tier !== this.tier) {
      this.active = [];
      this.version = version;
      this.tier = tier;
      for (const tile of tiles) {
        const entry = this.tiles.get(tile.scene);
        if (!entry) continue;
        this.active.push(entry);
        for (const patch of entry.patches) patch.enable(tier > 0);
        for (const [ripple, opacity] of entry.ripples) ripple.opacity = opacity * (tier >= 2 ? .075 : tier === 1 ? .20 : 1);
      }
      if (tier < 3) {
        this.planar?.dispose();
        this.planar = undefined;
        this.uniforms.replicaWaterSkyMirror.value = null;
      }
    }
    this.candidate = undefined;
    if (tier === 0 || !outdoor) {
      this.uniforms.replicaWaterMirrorWeight.value = 0;
      return;
    }
    const u = this.uniforms;
    u.replicaWaterTime.value = time;
    u.replicaWaterDetail.value = tier;
    u.replicaWaterLower.value.copy(appearance.horizonColor);
    u.replicaWaterUpper.value.copy(appearance.zenithColor);
    u.replicaWaterSun.value.copy(appearance.sunDirection);
    u.replicaWaterSunColor.value.copy(appearance.sunColor);
    u.replicaWaterDark.value = appearance.night;
    u.replicaWaterRain.value = appearance.wet;
    if (tier < 3) {
      u.replicaWaterMirrorWeight.value = 0;
      return;
    }
    this.frustum.setFromProjectionMatrix(this.transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    camera.getWorldDirection(this.forward);
    let best = Infinity;
    for (const {planes} of this.active) for (const plane of planes) {
      if (!plane.source.visible || !plane.source.parent || !this.frustum.intersectsBox(plane.bounds)) continue;
      const height = camera.position.y - plane.point.y;
      if (height < .26 || height > 150) continue;
      const nearest = plane.bounds.clampPoint(camera.position, this.center);
      const distance = nearest.distanceToSquared(camera.position);
      if (distance > 268 ** 2) continue;
      const direction = this.center.copy(plane.point).sub(camera.position);
      const cosine = direction.normalize().dot(this.forward);
      const score = distance + (1 - cosine) * 390 + height * 3;
      if (score < best) {
        this.candidate = plane;
        best = score;
      }
    }
    if (!this.candidate || Math.abs(u.replicaWaterMirrorLevel.value - this.candidate.point.y) > .38) {
      u.replicaWaterMirrorWeight.value = 0;
    }
  }

  capture(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    const plane = this.candidate;
    if (!plane || !(camera instanceof PerspectiveCamera) || !renderer.extensions.has('EXT_color_buffer_float')) return;
    const u = this.uniforms;
    const now = performance.now();
    const moved = this.eye.distanceToSquared(camera.position) > 1.2 ** 2;
    const turned = this.direction.dot(this.forward) < .992;
    const level = plane.point.y;
    const changed = Math.abs(u.replicaWaterMirrorLevel.value - level) > .38;
    if (this.planar?.ready && !changed && (now < this.nextFrame || (!moved && !turned && now - this.nextFrame < 650))) return;
    this.nextFrame = now + 175;
    const planar = this.planar ??= new WaterPlanarReflection(.35);
    const ok = planar.capture(renderer, scene, camera, level, () => {
      const hidden: WaterSource[] = [];
      for (const {sources} of this.active) for (const source of sources) if (source.visible) {
        source.visible = false;
        hidden.push(source);
      }
      const refresh = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      return () => {
        for (const source of hidden) source.visible = true;
        renderer.shadowMap.needsUpdate = refresh;
      };
    });
    if (ok) {
      this.eye.copy(camera.position);
      this.direction.copy(this.forward);
      u.replicaWaterSkyMirror.value = planar.target.texture;
      u.replicaWaterMirrorMatrix.value.copy(planar.matrix);
      u.replicaWaterMirrorLevel.value = level;
      u.replicaWaterMirrorWeight.value = .78;
    }
  }

  dispose() {
    this.planar?.dispose();
    this.planar = undefined;
    this.uniforms.replicaWaterSkyMirror.value = null;
    this.active = [];
  }
}
