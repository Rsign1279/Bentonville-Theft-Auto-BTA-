import {
  Box3, Color, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Scene, Vector3, Vector4, HalfFloatType, UnsignedByteType, type Camera, type Texture, type WebGLRenderer,
} from 'three';
import type { RealismTier } from '../core/graphics';
import { WaterPlanarReflection } from './waterPlanar';
import { replicaWaterShore } from './replicaWaterShore';

type WaterSource = Mesh & { material: MeshStandardMaterial };
type Appearance = {
  sunDirection: Vector3; sunColor: Color; horizonColor: Color; zenithColor: Color; night: number; wet: number;
};
type Profile = {
  source: WaterSource;
  near: boolean;
  plane?: { point: Vector3; bounds: Box3 };
  shorePrepared: boolean;
  uniforms: {
    replicaWaterMirrorId: {value: number};
    replicaWaterShoreMap: {value: Texture | null};
    replicaWaterShoreBounds: {value: Vector4};
    replicaWaterHasShore: {value: number};
  };
  enable: (yes: boolean) => void;
};
type Entry = { submergedSurfaces: Mesh[]; profiles: Set<Profile>; ripples: Map<MeshStandardMaterial, number> };
type Mirror = {
  profile?: Profile;
  planar?: WaterPlanarReflection;
  eye: Vector3; forward: Vector3; nextCapture: number;
  texture: {value: Texture | null}; matrix: {value: Matrix4};
  level: {value: number}; weight: {value: number};
};

/** Apply optics only to exposed water geometry, leaving embankments and architectural glass intact. */
export function isReplicaWaterSurface(mesh: Mesh): mesh is WaterSource {
  return mesh.userData.group === 'water' && !(mesh instanceof InstancedMesh) && mesh.material instanceof MeshStandardMaterial &&
    /^(?:water tone \d+|intermittent basin|creek surface)$/i.test(mesh.material.name);
}

const worldCode = `
  uniform sampler2D replicaWaterMirror0, replicaWaterMirror1, replicaWaterShoreMap;
  uniform mat4 replicaWaterMirrorMatrix0, replicaWaterMirrorMatrix1;
  uniform vec3 replicaWaterLower, replicaWaterUpper, replicaWaterSun, replicaWaterSunColor;
  uniform vec4 replicaWaterShoreBounds;
  uniform float replicaWaterTime, replicaWaterDark, replicaWaterRain, replicaWaterDetail;
  uniform float replicaWaterMirrorLevel0, replicaWaterMirrorLevel1, replicaWaterMirrorWeight0, replicaWaterMirrorWeight1;
  uniform float replicaWaterMirrorId, replicaWaterHasShore;
  varying vec3 vReplicaWaterPoint;

  float replicaBedHash(vec2 cell) {
    vec3 p = fract(vec3(cell.xyx) * vec3(.1031,.1030,.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  vec3 shadeReplicaShelf(vec2 location, float shore, float cosine, vec2 slope,
      float waveFootprint, float seconds, float daylight, float soil) {
    // A gently sloping visual shelf follows the surveyed edge into a deeper
    // water column. Scene geometry and swimming depth remain archive-owned.
    float metres = shore * 18.;
    float bedDepth = .14 + 3.85 * pow(smoothstep(0.,9.5,metres),.81);
    float lightPath = bedDepth / max(.29, cosine);
    vec2 bedPoint = location + slope * min(2., bedDepth) * 1.1;
    float contours = .52 + .26 * sin(dot(bedPoint, vec2(.19,.32)))
      + .22 * sin(dot(bedPoint, vec2(-.49,.23)) + sin(bedPoint.y * .43));
    vec3 silt = mix(vec3(.124,.109,.073),vec3(.219,.176,.105), contours * (.6 + .4 * soil));
    vec3 submerged = vec3(.014,.035,.026);
    if (metres < 7.2) {
      // Pebbles are drawn in world space and aggregate to gravel at a distance.
      vec2 grain = bedPoint * vec2(3.1, 3.7);
      vec2 cell = floor(grain);
      float seed = replicaBedHash(cell);
      vec2 stonePoint = fract(grain) - vec2(.41 + .17 * seed, .43 + .16 * replicaBedHash(cell + 9.));
      float pebble = 1. - smoothstep(.12, .32 + .12 * waveFootprint, length(stonePoint));
      float visibleGrain = (1. - smoothstep(.11,.56,waveFootprint)) * (.31 + .69 * cosine);
      silt = mix(silt, mix(vec3(.076,.085,.069),vec3(.233,.215,.151),seed), pebble * visibleGrain);
      silt -= vec3(.044,.036,.019) * smoothstep(.61,.94,contours);

      // Two refracted capillary systems bend the moving caustic filaments.
      float ray1 = sin(dot(bedPoint,vec2(5.7,-4.1)) + .98 * seconds + .73 * sin(bedPoint.y * 4.4));
      float ray2 = sin(dot(bedPoint,vec2(3.1,6.4)) - .84 * seconds + .61 * cos(bedPoint.x * 3.7));
      float caustic = pow(max(0.,.58 + .31 * ray1 + .25 * ray2), 5.);
      float shaft = (1. - smoothstep(.10, .53, waveFootprint)) * (1. - .76 * replicaWaterRain);
      silt += vec3(.073,.081,.052) * caustic * shaft;
    }
    vec3 transmission = exp(-lightPath * vec3(.92,.59,.78));
    return (submerged * (1. - transmission) + silt * transmission) * daylight;
  }

  vec3 shadeReplicaWater(vec3 source) {
    vec3 eye = cameraPosition - vReplicaWaterPoint;
    float distance = length(eye);
    vec3 sight = eye / max(distance, .01);
    vec2 location = vReplicaWaterPoint.xz;
    float seconds = replicaWaterTime;
    float waveFootprint = length(fwidth(location));
    float nearWave = 1. - smoothstep(.18, .85, waveFootprint);
    float fetch = sin(dot(location, vec2(.041, -.067)) + seconds * .19)
      + cos(dot(location, vec2(.084, .027)) - seconds * .13);
    float rippleX = sin(dot(location, vec2(.76, .59)) - seconds * .67 + fetch * .89);
    float rippleY = cos(dot(location, vec2(-.58, 1.11)) + seconds * .94 + .79 * rippleX);
    vec2 slope = vec2(.042 * rippleX + .026 * rippleY, .027 * rippleY - .029 * rippleX);
    if (replicaWaterDetail > 1.) {
      // Mix short crossed ripples inside slower gusts. The coverage fades with the
      // pixel footprint so the opposite bank does not break into parallel stripes.
      float gust = .46 + .24 * sin(dot(location, vec2(.27,.13)) + fetch * 1.8)
        + .19 * cos(dot(location, vec2(-.31,.21)) - seconds * .23);
      float fineX = cos(dot(location, vec2(-2.34, 3.7)) + seconds * 1.4 + rippleY * 2.4);
      float fineY = sin(dot(location, vec2(4.37, 1.57)) - seconds * 1.6 + rippleX * 2.1);
      slope = slope * (.24 + .41 * gust) + vec2(fineX, fineY) * (.039 * gust * nearWave);
    }
    bool hasShelf = replicaWaterHasShore > .5 && replicaWaterDetail > 1.;
    float shore = 1.;
    if (hasShelf) {
      vec2 groundUV = (location - replicaWaterShoreBounds.xy) * replicaWaterShoreBounds.zw;
      shore = texture2D(replicaWaterShoreMap, clamp(groundUV,0.,1.)).r;
    }
    // Banks shorten the prevailing wave fetch. Keep rain roughness even in sheltered areas.
    float shelter = hasShelf ? mix(.62,1.,smoothstep(.02,.29,shore)) : 1.;
    slope *= mix(.88 * shelter, 1.62, replicaWaterRain);
    vec3 normal = normalize(vec3(slope.x, 1., slope.y));
    float cosine = max(dot(sight, normal), 0.);
    float fresnel = .0204 + .9796 * pow(1. - cosine, 4.3);
    vec3 reflected = reflect(-sight, normal);
    vec3 reflection = mix(replicaWaterLower, replicaWaterUpper, smoothstep(-.015, .73, reflected.y) * .88);
    vec3 bank = vec3(.026,.044,.029) * (1. - .77 * replicaWaterDark);
    reflection = mix(bank, reflection * .52, smoothstep(-.01,.23,reflected.y));

    float mirrorAmount = 0.;
    if (replicaWaterMirrorId > .5) {
      bool first = replicaWaterMirrorId < 1.5;
      float level = first ? replicaWaterMirrorLevel0 : replicaWaterMirrorLevel1;
      mat4 mirrorMatrix = first ? replicaWaterMirrorMatrix0 : replicaWaterMirrorMatrix1;
      vec4 projection = mirrorMatrix * vec4(vReplicaWaterPoint.x, level, vReplicaWaterPoint.z, 1.);
      vec2 st = projection.xy / max(projection.w, .001);
      st += slope * (.125 + .15 * replicaWaterRain) / (.63 + cosine);
      vec2 edge = min(st, 1. - st);
      mirrorAmount = (first ? replicaWaterMirrorWeight0 : replicaWaterMirrorWeight1)
        * smoothstep(.015, .12, min(edge.x, edge.y)) * step(.001, projection.w)
        * (1. - smoothstep(223., 316., distance));
      if (mirrorAmount > .001) {
        vec2 lookup = clamp(st, .004, .996);
        float mip = .15 + .93 * replicaWaterRain + .31 * (1. - nearWave);
        if (replicaWaterDetail > 1.) mip += .46 + .39 * (1. - cosine);
        vec3 mirrorColor = first ? texture2D(replicaWaterMirror0, lookup, mip).rgb
          : texture2D(replicaWaterMirror1, lookup, mip).rgb;
        reflection = mix(reflection, mirrorColor * vec3(.63,.76,.66), mirrorAmount);
      }
    }
    // Low-angle light catches small wave crests without tinting the basin blue.
    float reflectionLuma = dot(reflection, vec3(.2126,.7152,.0722));
    reflection = mix(vec3(reflectionLuma) * vec3(.88,1.03,.89), reflection, .66);
    float halfAngle = max(dot(normalize(sight + replicaWaterSun), normal), 0.);
    float glitter = pow(halfAngle, mix(124., 58., replicaWaterRain)) * .80 + pow(halfAngle, 36.) * .12;
    glitter *= max(replicaWaterSun.y * 1.8, 0.) * (1. - replicaWaterDark);

    float soil = clamp(dot(source, vec3(.2126,.7152,.0722)), 0., 1.);
    float daylight = 1. - replicaWaterDark * .81;
    float reflective = min(.94, .085 + .866 * fresnel + mirrorAmount * (.32 + .18 * (1. - cosine)));
    float path = (1.43 + .62 * (1. - soil)) / max(.41, cosine);
    vec3 sediment = mix(vec3(.102,.082,.042), vec3(.143,.128,.066), soil);
    vec3 column = sediment * exp(-path * vec3(1.35,.87,1.08));
    vec3 bottom = (vec3(.009,.022,.015) + column * (.96 + .09 * fetch)) * daylight;
    if (hasShelf) {
      bottom = shadeReplicaShelf(location, shore, cosine, slope, waveFootprint, seconds, daylight, soil);
      // A broken, low wet-edge glint follows the actual outline and falls away at altitude.
      float lip = smoothstep(.005,.019,shore) * (1. - smoothstep(.024,.049,shore));
      float edgeBreak = smoothstep(-.54,.77, sin(dot(location,vec2(1.11,.94)) + .53 * seconds + fetch));
      bottom = mix(bottom, vec3(.172,.165,.111) * daylight, lip * edgeBreak * nearWave * .37);
      reflective *= mix(.76,1.,smoothstep(.025,.42,shore));
    }
    return mix(bottom, reflection, reflective) + replicaWaterSunColor * glitter;
  }
`;

function reflectionPlane(source: WaterSource) {
  const bounds = new Box3().setFromObject(source);
  if (bounds.isEmpty()) return;
  const position = source.geometry.getAttribute('position');
  const heights: number[] = [];
  const p = new Vector3();
  for (let i = 0, stride = Math.max(1, Math.floor(position.count / 1600)); i < position.count; i += stride) {
    p.fromBufferAttribute(position, i).applyMatrix4(source.matrixWorld);
    heights.push(p.y);
  }
  if (!heights.length) return;
  heights.sort((a,b) => a - b);
  const point = bounds.getCenter(new Vector3());
  point.y = heights[Math.floor(heights.length * .5)];
  return {point, bounds};
}

const mirrorSlot = (): Mirror => ({
  eye: new Vector3(Infinity, 0, 0), forward: new Vector3(), nextCapture: 0,
  texture: {value: null}, matrix: {value: new Matrix4()}, level: {value: 0}, weight: {value: 0},
});

/** The archived geometry stays in place. Rich tiers shade real basin outlines and budget mirrored views by visibility. */
export class ReplicaWaterOptics {
  private readonly tiles = new WeakMap<Group, Entry>();
  private readonly patches = new WeakMap<MeshStandardMaterial, Profile>();
  private readonly mirrors = [mirrorSlot(), mirrorSlot()];
  private readonly uniforms = {
    replicaWaterTime: {value: 0}, replicaWaterLower: {value: new Color()}, replicaWaterUpper: {value: new Color()},
    replicaWaterSun: {value: new Vector3()}, replicaWaterSunColor: {value: new Color()},
    replicaWaterDark: {value: 0}, replicaWaterRain: {value: 0}, replicaWaterDetail: {value: 0},
    replicaWaterMirror0: this.mirrors[0].texture, replicaWaterMirror1: this.mirrors[1].texture,
    replicaWaterMirrorMatrix0: this.mirrors[0].matrix, replicaWaterMirrorMatrix1: this.mirrors[1].matrix,
    replicaWaterMirrorLevel0: this.mirrors[0].level, replicaWaterMirrorLevel1: this.mirrors[1].level,
    replicaWaterMirrorWeight0: this.mirrors[0].weight, replicaWaterMirrorWeight1: this.mirrors[1].weight,
  };
  private readonly frustum = new Frustum();
  private readonly transform = new Matrix4();
  private readonly center = new Vector3();
  private readonly forward = new Vector3();
  private tier: RealismTier = 0;
  private version = -1;
  private active: Entry[] = [];
  private nextFrame = 0;

  prepare(scene: Group, lod: 'near' | 'far') {
    const submergedSurfaces: Mesh[] = [];
    const ripples = new Map<MeshStandardMaterial, number>(), profiles = new Set<Profile>();
    scene.updateMatrixWorld(true);
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      if (/^Surface[ _]ripples/i.test(node.name) && node.material instanceof MeshStandardMaterial) {
        ripples.set(node.material, node.material.opacity);
        submergedSurfaces.push(node);
      }
      if (!isReplicaWaterSurface(node)) return;
      const {material} = node;
      let profile = this.patches.get(material);
      if (!profile) {
        profile = this.patch(node, lod === 'near' && !/^creek surface$/i.test(material.name));
        this.patches.set(material, profile);
      }
      profiles.add(profile);
      submergedSurfaces.push(node);
    });
    if (profiles.size) this.tiles.set(scene, {submergedSurfaces, profiles, ripples});
  }

  private patch(source: WaterSource, near: boolean): Profile {
    let enabled = false;
    const material = source.material, original = material.onBeforeCompile, originalKey = material.customProgramCacheKey;
    const uniforms = {
      replicaWaterMirrorId: {value: 0}, replicaWaterShoreMap: {value: null as Texture | null},
      replicaWaterShoreBounds: {value: new Vector4()}, replicaWaterHasShore: {value: 0},
    };
    material.addEventListener('dispose', () => uniforms.replicaWaterShoreMap.value?.dispose());
    const compile: MeshStandardMaterial['onBeforeCompile'] = (shader, renderer) => {
      original.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vReplicaWaterPoint;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvReplicaWaterPoint = (modelMatrix * vec4(transformed,1.)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${worldCode}`)
        .replace('#include <opaque_fragment>', 'outgoingLight = shadeReplicaWater(diffuseColor.rgb);\n#include <opaque_fragment>');
    };
    return {source, near, uniforms, shorePrepared: false, enable: yes => {
      if (enabled === yes) return;
      enabled = yes;
      material.onBeforeCompile = yes ? compile : original;
      material.customProgramCacheKey = yes ? () => `${originalKey.call(material)}|replica-water-optics-v5` : originalKey;
      material.needsUpdate = true;
    }};
  }

  private prepareShore(profile: Profile, plane: NonNullable<Profile['plane']>) {
    if (profile.shorePrepared) return;
    profile.shorePrepared = true;
    const shore = replicaWaterShore(profile.source, plane.bounds);
    if (!shore) return;
    profile.uniforms.replicaWaterShoreMap.value = shore.map;
    profile.uniforms.replicaWaterShoreBounds.value.copy(shore.transform);
    profile.uniforms.replicaWaterHasShore.value = 1;
  }

  private resetMirror(mirror: Mirror, release: boolean) {
    if (mirror.profile) mirror.profile.uniforms.replicaWaterMirrorId.value = 0;
    mirror.profile = undefined;
    mirror.weight.value = 0;
    mirror.eye.set(Infinity, 0, 0);
    mirror.nextCapture = 0;
    if (release) {
      mirror.planar?.dispose();
      mirror.planar = undefined;
      mirror.texture.value = null;
    }
  }

  private visibleFootprint(bounds: Box3, camera: Camera) {
    let left = 1, bottom = 1, right = -1, top = -1;
    const {min, max} = bounds;
    for (let corner = 0; corner < 8; corner++) {
      const point = this.center.set(corner & 1 ? min.x : max.x,
        corner & 2 ? min.y : max.y, corner & 4 ? min.z : max.z);
      if (point.sub(camera.position).dot(this.forward) <= .05) continue;
      point.add(camera.position).applyMatrix4(this.transform);
      left = Math.min(left, point.x);
      bottom = Math.min(bottom, point.y);
      right = Math.max(right, point.x);
      top = Math.max(top, point.y);
    }
    return Math.max(0, Math.min(1, right) - Math.max(-1, left))
      * Math.max(0, Math.min(1, top) - Math.max(-1, bottom));
  }

  update(tiles: Iterable<{scene: Group}>, version: number, camera: Camera, tier: RealismTier, time: number,
    appearance: Appearance, outdoor: boolean) {
    if (tier === 0 && this.tier === 0) return;
    if (tier !== this.tier && tier >= 2 && this.tier >= 2) {
      for (const mirror of this.mirrors) this.resetMirror(mirror, true);
    }
    if (version !== this.version || tier !== this.tier) {
      this.active = [];
      this.version = version;
      this.tier = tier;
      for (const tile of tiles) {
        const entry = this.tiles.get(tile.scene);
        if (!entry) continue;
        this.active.push(entry);
        for (const profile of entry.profiles) profile.enable(tier > 0);
        for (const [ripple, opacity] of entry.ripples) ripple.opacity = opacity * (tier >= 2 ? .035 : tier === 1 ? .20 : 1);
      }
    }
    if (tier < 2 || !outdoor) {
      for (const mirror of this.mirrors) this.resetMirror(mirror, tier < 2);
    }
    if (tier === 0 || !outdoor) return;
    const u = this.uniforms;
    u.replicaWaterTime.value = time;
    u.replicaWaterDetail.value = tier;
    u.replicaWaterLower.value.copy(appearance.horizonColor);
    u.replicaWaterUpper.value.copy(appearance.zenithColor);
    u.replicaWaterSun.value.copy(appearance.sunDirection);
    u.replicaWaterSunColor.value.copy(appearance.sunColor);
    u.replicaWaterDark.value = appearance.night;
    u.replicaWaterRain.value = appearance.wet;
    if (tier < 2) return;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    camera.getWorldDirection(this.forward);
    const ranked: { profile: Profile; visible: number }[] = [];
    for (const {profiles} of this.active) for (const profile of profiles) {
      const {source} = profile;
      if (!profile.near || !source.visible || !source.parent) continue;
      const plane = profile.plane ??= reflectionPlane(source);
      if (!plane || !this.frustum.intersectsBox(plane.bounds)) continue;
      this.prepareShore(profile, plane);
      const height = camera.position.y - plane.point.y;
      if (height < .26 || height > 160) continue;
      const distance = plane.bounds.clampPoint(camera.position, this.center).distanceToSquared(camera.position);
      if (distance > 294 ** 2) continue;
      // A nearby wedge can intersect the frustum with only a sliver on screen.
      // Reserve the mirrors for the basin surfaces the player substantially sees.
      const visible = Math.max(distance < 20 ** 2 ? .02 : 0, this.visibleFootprint(plane.bounds,camera));
      if (visible > 0) ranked.push({profile, visible});
    }
    const selected = ranked.sort((a,b) => b.visible - a.visible).slice(0, tier === 3 ? 2 : 1).map(item => item.profile);
    for (const mirror of this.mirrors) if (mirror.profile && !selected.includes(mirror.profile)) this.resetMirror(mirror, false);
    for (const profile of selected) {
      if (this.mirrors.some(mirror => mirror.profile === profile)) continue;
      const index = this.mirrors.findIndex(mirror => !mirror.profile);
      const mirror = this.mirrors[index];
      mirror.profile = profile;
      profile.uniforms.replicaWaterMirrorId.value = index + 1;
    }
  }

  capture(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    if (!(camera instanceof PerspectiveCamera)) return;
    const now = performance.now();
    if (now < this.nextFrame) return;
    let next: Mirror | undefined;
    for (const mirror of this.mirrors) {
      if (!mirror.profile?.plane) continue;
      const moved = mirror.eye.distanceToSquared(camera.position) > 1.2 ** 2;
      const turned = mirror.forward.dot(this.forward) < .992;
      if (mirror.weight.value > 0 && (now < mirror.nextCapture || (!moved && !turned && now - mirror.nextCapture < 760))) continue;
      // A slow frame can make both planes due again. Serve the one waiting
      // longest so the first basin does not repeatedly starve the second.
      if (!next || mirror.nextCapture < next.nextCapture) next = mirror;
    }
    const plane = next?.profile?.plane;
    if (!next || !plane) return;
    this.nextFrame = now + 70;
    next.nextCapture = now + (this.tier === 3 ? 215 : 305);
    const type = renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType;
    const planar = next.planar ??= new WaterPlanarReflection(this.tier === 3 ? .37 : .28, .003, type);
    const ok = planar.capture(renderer, scene, camera, plane.point.y, () => {
      const hidden: Mesh[] = [];
      for (const {submergedSurfaces} of this.active) for (const source of submergedSurfaces) if (source.visible) {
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
      next.eye.copy(camera.position);
      next.forward.copy(this.forward);
      next.texture.value = planar.target.texture;
      next.matrix.value.copy(planar.matrix);
      next.level.value = plane.point.y;
      next.weight.value = .96;
    }
  }

  dispose() {
    for (const mirror of this.mirrors) this.resetMirror(mirror, true);
    this.active = [];
  }
}
