import {
  BackSide,Color,CylinderGeometry,Material,Mesh,MeshBasicMaterial,MeshStandardMaterial,PMREMGenerator,Scene,ShaderChunk,
  ShaderMaterial,Vector3,Vector4,WebGLRenderer,type Object3D,type Texture,
} from 'three';

/**
 * Image-based lighting from the procedural sky.
 *
 * The visible sky is a shader on a unit sphere. Rendering that sphere alone
 * into a small cube and running it through the PMREM filter gives every
 * Standard material a sky radiance probe that matches the horizon exactly,
 * including the sun disc, the ridges and the storm tint. Rebuilds are throttled
 * to a visible change in the sun or the horizon colour, so the cost lands a
 * few times a minute rather than every frame.
 */

/** Radiation scale that keeps the added sky bounce level with the authored frame. */
export const skyEnvironmentIntensity = .22;

/*
 * three r180 replaces every Standard material's envMapIntensity uniform with
 * scene.environmentIntensity whenever the material has no envMap of its own.
 * The world never sets envMap (one shared probe), so authored reflection
 * strengths on paint and glazing were silently scaled down to the scene value.
 * Two defines scale the probe terms back per material; untouched materials keep
 * the stock behaviour because both default to 1.0.
 */
const iblChunk = ShaderChunk.envmap_physical_pars_fragment;
const stockRadiance = 'vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {';
const anisotropy = '#ifdef USE_ANISOTROPY';
const patchedIbl = iblChunk
  .replace('return PI * envMapColor.rgb * envMapIntensity;', 'return PI * envMapColor.rgb * envMapIntensity * SKY_DIFFUSE;')
  .replace('return envMapColor.rgb * envMapIntensity;', 'return envMapColor.rgb * envMapIntensity * SKY_REFLECT;')
  .replace(stockRadiance, 'vec3 skyIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {')
  .replace(anisotropy, '#include <local_probe_radiance>\n\t' + anisotropy);
if (patchedIbl === iblChunk || !patchedIbl.includes('SKY_DIFFUSE') || !patchedIbl.includes('SKY_REFLECT') ||
  !patchedIbl.includes('skyIBLRadiance') || !patchedIbl.includes('<local_probe_radiance>')) throw new Error('three IBL chunk changed');

/*
 * Local reflection probe (package E). Materials that carry LOCAL_PROBE blend
 * a box-projected sample of the live city cube (LocalProbe, High/Ultra) over
 * the sky PMREM for their sharper lobes; rough lobes keep the sky probe, so a
 * dry road or a brick wall looks as before. Without the define the wrapper
 * only forwards to the stock sky lookup, which keeps Low and Medium as they were.
 *
 * LOCAL_PROBE_SURFACE marks the world's PBR ground materials (remaster:*:pbr),
 * whose shader already carries rmWet, vRmWorld and vRmNormal: when it rains
 * their flat faces gather standing water, a mirror-flat lobe over the probe.
 */
const localProbeChunk = /* glsl */ `
#if defined( LOCAL_PROBE ) && defined( ENVMAP_TYPE_CUBE_UV )
uniform samplerCube localProbeMap;
uniform vec4 localProbeCenter;
uniform vec4 localProbeBox;
uniform float localProbeScale;
#ifndef LOCAL_PROBE_GAIN
#define LOCAL_PROBE_GAIN ( envMapIntensity * localProbeScale )
#endif
vec3 localProbeLookup( const in vec3 world, const in vec3 dir ) {
  // Box projection: follow the reflected ray to the walls of a street-sized
  // box around the capture point, then look up the cube toward that point.
  vec3 lo = localProbeCenter.xyz - vec3( localProbeBox.x, localProbeBox.y, localProbeBox.x );
  vec3 hi = localProbeCenter.xyz + vec3( localProbeBox.x, localProbeBox.z, localProbeBox.x );
  vec3 d = dir + vec3( equal( dir, vec3( 0.0 ) ) ) * 1e-4;
  vec3 exits = max( ( hi - world ) / d, ( lo - world ) / d );
  float t = min( min( exits.x, exits.y ), exits.z );
  vec2 offset = abs( world.xz - localProbeCenter.xz ) / max( localProbeBox.x, 1.0 );
  float parallax = ( 1.0 - smoothstep( .72, .98, max( offset.x, offset.y ) ) ) * step( 0.0, t );
  vec3 hit = world + d * max( t, 0.0 ) - localProbeCenter.xyz;
  return parallax > 0.0 ? normalize( mix( dir, normalize( hit + d * 1e-3 ), parallax ) ) : dir;
}
#ifdef LOCAL_PROBE_SURFACE
float localProbePuddle() {
  float up = smoothstep( .9, .97, normalize( vRmNormal ).y );
  if ( up <= 0.0 || rmWet <= .04 ) return 0.0;
  vec2 p = vRmWorld.xz;
  float field = sin( p.x * .31 + sin( p.y * .19 ) * 1.9 ) * sin( p.y * .37 - sin( p.x * .17 ) * 1.4 )
    + .55 * sin( p.x * 1.13 + p.y * .71 ) * sin( p.y * .97 - p.x * .59 )
    + .25 * sin( p.x * 3.7 - p.y * 2.3 ) * sin( p.y * 3.1 + p.x * 1.9 );
  float level = 1.0 - .52 * smoothstep( .04, 1.0, rmWet );
  return up * smoothstep( level, level + .16, field * .28 + .5 );
}
#endif
#endif
vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
  #if defined( LOCAL_PROBE ) && defined( ENVMAP_TYPE_CUBE_UV )
    vec3 probeNormal = normal;
    float probeRoughness = roughness;
    #ifdef LOCAL_PROBE_SURFACE
      float puddle = localProbePuddle();
      probeNormal = normalize( mix( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, puddle ) );
      probeRoughness = mix( roughness, .03, puddle );
    #endif
    vec3 sky = skyIBLRadiance( viewDir, probeNormal, probeRoughness );
    vec3 world = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
    vec3 relative = abs( world - localProbeCenter.xyz );
    float reach = max( max( relative.x, relative.z ), relative.y * .8 ) / localProbeBox.x;
    float weight = localProbeCenter.w * ( 1.0 - smoothstep( .3, .74, probeRoughness ) ) *
      ( 1.0 - smoothstep( .78, 2.35, reach ) );
    if ( weight <= 0.0 ) return sky;
    vec3 reflectVec = reflect( - viewDir, probeNormal );
    reflectVec = normalize( mix( reflectVec, probeNormal, probeRoughness * probeRoughness ) );
    reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
    vec3 lookup = localProbeLookup( world, reflectVec );
    float lod = localProbeBox.w * min( 1.0, probeRoughness * 1.3 );
    vec3 local = textureLod( localProbeMap, lookup, lod ).rgb * LOCAL_PROBE_GAIN;
    #ifdef LOCAL_PROBE_SURFACE
      local *= 1.0 + .5 * puddle;
    #endif
    #ifdef LOCAL_PROBE_SHARP
      // Clear coats and glass: lift the mirror-sharp lobe where Fresnel keeps it
      // faint (faces turned toward the viewer), so the street reads in paint and
      // panes beside their diffuse colour; grazing faces are bright enough already.
      float facing = clamp( dot( probeNormal, viewDir ), 0.0, 1.0 );
      local *= 1.0 + LOCAL_PROBE_SHARP * facing * ( 1.0 - smoothstep( .08, .3, probeRoughness ) );
    #endif
    #ifdef LOCAL_PROBE_UNDER
      // Vehicle panels: the cube is drawn with the cars hidden, so it holds sunlit
      // road where a real car sees its own shadow and underbody. Darken downward lookups.
      local *= mix( 1.0, .3, 1.0 - smoothstep( -.55, -.05, reflectVec.y ) );
    #endif
    return mix( sky, local, weight );
  #else
    return skyIBLRadiance( viewDir, normal, roughness );
  #endif
}
`;
(ShaderChunk as unknown as Record<string, string>).local_probe_radiance = localProbeChunk;
ShaderChunk.envmap_physical_pars_fragment =
  '#ifndef SKY_DIFFUSE\n#define SKY_DIFFUSE 1.0\n#endif\n#ifndef SKY_REFLECT\n#define SKY_REFLECT 1.0\n#endif\n' + patchedIbl;

/** Vehicle paint, glazing and sculpted bodies (names set in models.ts). */
const vehicleSurface = /^(Vehicle |Sculpted vehicle)/;

/** Extra strength of the probe's mirror-sharp lobe on paint and glass (skyReflective materials). */
export const probeSharpLift = .7;

/** Shared uniforms of every material that may sample the local probe. */
export const localProbeUniforms = {
  localProbeMap: {value: null as Texture | null},
  /** xyz capture centre, w probe weight (0 while the cube is not ready). */
  localProbeCenter: {value: new Vector4(0, 0, 0, 0)},
  /** x box half-width, y floor depth below the centre, z ceiling height above it, w top mip level. */
  localProbeBox: {value: new Vector4(20, 1.5, 40, 6)},
  localProbeScale: {value: 1 / skyEnvironmentIntensity},
};

type Defined = {defines?: Record<string, string>};
/** Adds compile-time defines to a material whose three.js typings omit `defines`. */
export function addDefines(material: MeshStandardMaterial, defines: Record<string, string>) {
  const target = material as unknown as Defined;
  target.defines = {...target.defines, ...defines};
}

/*
 * Materials that may sample the local probe, with the gain their probe term
 * uses ('' = the default, the probe at full strength outdoors). The defines go
 * on only while a probe is live, so Low and Medium compile exactly as before.
 */
type ProbeEntry = {gain: string; surface: boolean; sharp?: number};
const probeMaterials = new Map<MeshStandardMaterial, ProbeEntry>();
const probeSkipped = new WeakSet<Material>();
let probeLive = false;

function setProbeDefines(material: MeshStandardMaterial, entry: ProbeEntry, on: boolean) {
  const target = material as unknown as Defined;
  const defines = target.defines ??= {};
  const had = 'LOCAL_PROBE' in defines;
  if (on) {
    defines.LOCAL_PROBE = '';
    if (entry.gain) defines.LOCAL_PROBE_GAIN = entry.gain;
    if (entry.surface) defines.LOCAL_PROBE_SURFACE = '';
    if (entry.sharp) defines.LOCAL_PROBE_SHARP = entry.sharp.toFixed(2);
    // Named at creation in models.ts (after skyReflective), so read when the defines go on.
    if (vehicleSurface.test(material.name)) defines.LOCAL_PROBE_UNDER = '';
  } else {
    delete defines.LOCAL_PROBE;
    delete defines.LOCAL_PROBE_GAIN;
    delete defines.LOCAL_PROBE_SURFACE;
    delete defines.LOCAL_PROBE_SHARP;
    delete defines.LOCAL_PROBE_UNDER;
  }
  if (had !== on) material.needsUpdate = true;
}

function registerProbeMaterial(material: MeshStandardMaterial, gain: string, surface: boolean, sharp = 0) {
  const entry: ProbeEntry = {gain, surface, sharp};
  probeMaterials.set(material, entry);
  material.addEventListener('dispose', () => probeMaterials.delete(material));
  if (probeLive) setProbeDefines(material, entry, true);
}

/** Chain an onBeforeCompile step that hands the shader the probe uniforms. */
function wireProbeUniforms(material: MeshStandardMaterial) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey === Material.prototype.customProgramCacheKey
    ? () => compile.toString() : material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    Object.assign(shader.uniforms, localProbeUniforms);
  };
  material.customProgramCacheKey = () => key() + '|local-probe';
}

/** The world's PBR ground and wall materials carry the wet-surface uniforms the puddle lobe reads. */
const remasterSurface = /^remaster:[a-z]+:pbr$/;

/**
 * Lets every lit Standard material under `root` take the local probe: the
 * world's own surfaces, later skinned characters and glb car bodies alike.
 * Materials that opted out of sky reflection (SKY_REFLECT 0, the foliage) or
 * carry their own envMap are left alone. Hidden meshes are taken too, so
 * they compile once with the probe term when they first show. Cheap after
 * the first pass.
 */
export function adoptProbeMaterials(root: Object3D) {
  root.traverse(object => {
    const material = (object as Mesh).material;
    if (!(object as Mesh).isMesh || !material) return;
    for (const slot of Array.isArray(material) ? material : [material]) {
      if (probeSkipped.has(slot) || probeMaterials.has(slot as MeshStandardMaterial)) continue;
      const standard = slot as MeshStandardMaterial;
      const defines = (slot as unknown as Defined).defines;
      if (!standard.isMeshStandardMaterial || standard.envMap || defines?.SKY_REFLECT === '0.0') { probeSkipped.add(slot); continue; }
      wireProbeUniforms(standard);
      registerProbeMaterial(standard, '', remasterSurface.test(standard.name));
    }
  });
}

let probeArmed = false;
let probeTexture: Texture | null = null;

function applyProbeDefines() {
  const on = probeArmed || !!probeTexture;
  if (on === probeLive) return;
  probeLive = on;
  for (const [material, entry] of probeMaterials) setProbeDefines(material, entry, on);
}

/**
 * Compiles the probe term into the registered materials ahead of the cube
 * (High/Ultra), so the cube going live later changes uniforms only, never
 * programs: no burst of recompiles mid-game. The probe weight stays 0, and
 * the materials reflect the sky alone, until setLocalProbe() hands over a cube.
 * WorldPostFX arms it from the frame's realism budget before the first render.
 */
export function armLocalProbe(on: boolean) {
  if (on === probeArmed) return;
  probeArmed = on;
  applyProbeDefines();
}

/** true while the budget has a probe (materials compile with the probe term). */
export function localProbeArmed() { return probeArmed; }

/**
 * Points every registered material at the cube; `texture` null returns them
 * to the sky (weight 0), and drops the probe term unless the budget armed it.
 */
export function setLocalProbe(texture: Texture | null) {
  localProbeUniforms.localProbeMap.value = texture;
  probeTexture = texture;
  if (!texture) localProbeUniforms.localProbeCenter.value.w = 0;
  applyProbeDefines();
}

/** Materials currently registered for the local probe (for tests and stats). */
export function localProbeMaterials() { return probeMaterials.size; }

/**
 * Restores a material's authored `envMapIntensity` for the shared sky probe.
 * Call it after every other onBeforeCompile hook is installed; it chains them.
 * `diffuse` scales the probe's diffuse (ambient) term; reflective surfaces get
 * their sky light from the hemisphere like their Lambert neighbours. The local
 * probe (High/Ultra) scales by the same authored strength.
 */
export function skyReflective<M extends MeshStandardMaterial>(material: M, diffuse = 0) {
  addDefines(material, {SKY_REFLECT: 'skyReflect', SKY_DIFFUSE: diffuse.toFixed(2)});
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.skyReflect = { get value() { return material.envMapIntensity / skyEnvironmentIntensity; } };
    Object.assign(shader.uniforms, localProbeUniforms);
    shader.fragmentShader = 'uniform float skyReflect;\n' + shader.fragmentShader;
  };
  material.customProgramCacheKey = () => key() + '|sky-reflect';
  registerProbeMaterial(material, '( envMapIntensity * SKY_REFLECT )', false, probeSharpLift);
  return material;
}

/** Probe resolution and refresh cadence per graphics preset. */
const probeBudget = {
  low: {size: 64, interval: 12, city: false},
  medium: {size: 128, interval: 8, city: true},
  high: {size: 128, interval: 3, city: true},
  ultra: {size: 128, interval: 3, city: true},
} as const;
export type ProbePreset = keyof typeof probeBudget;
const sunTolerance = .9995;
const tintTolerance = .012;

/*
 * Medium and up: the sky probe also sees a street-level horizon, a ground
 * disc and a ring of low facades, lit from the live horizon and sun, with
 * warm windows after dusk. Paint and glass then reflect a dark road and a
 * skyline below the horizon instead of the sky's ridge colour. Low keeps the
 * sky-only probe. Away from buildings (lakes, fields, highways) the caller
 * turns the street off, so open water and country roads reflect open sky.
 */
const eyeHeight = 1.45;
const ringRadius = 30;
const skylineVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const skylineFragment = /* glsl */ `
uniform vec3 daylight, sunDir, windowGlow;
uniform float night;
varying vec3 vWorld;
float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
void main() {
  float azimuth = atan(vWorld.z, vWorld.x) / 6.2831853 + .5;
  float block = floor(azimuth * 46.0);
  float local = fract(azimuth * 46.0);
  float height = mix(2.2, 9.5, pow(hash(block), 1.6));
  float y = vWorld.y + ${eyeHeight.toFixed(2)};
  float cornice = step(height - .35, y);
  if (y > height || local < .015 || local > .985 && y > height - 1.4) discard;
  vec3 facade = mix(vec3(.30, .16, .12), vec3(.42, .40, .36), hash(block + 7.1));
  facade = mix(facade, facade * 1.25, cornice);
  vec3 inward = -normalize(vec3(vWorld.x, 0.0, vWorld.z));
  float facing = max(dot(inward, sunDir), 0.0) * smoothstep(-.02, .2, sunDir.y);
  vec3 color = facade * daylight * (.55 + 1.1 * facing) * (.75 + .25 * smoothstep(0.0, 6.0, y));
  // Window grid with a few panes lit at night; shopfronts glow along the street.
  vec2 cell = vec2(local * 7.0, y / 2.6);
  vec2 pane = fract(cell);
  float window = step(.22, pane.x) * step(pane.x, .78) * step(.3, pane.y) * step(pane.y, .82) * step(3.2, y);
  float lit = step(.58, hash(block * 13.0 + floor(cell.x) * 3.1 + floor(cell.y) * 7.7));
  color = mix(color, daylight * vec3(.10, .12, .14), window * .65);
  color += windowGlow * night * (window * lit + .5 * (1.0 - smoothstep(.4, 3.0, y)));
  gl_FragColor = vec4(color, 1.0);
}`;
const groundFragment = /* glsl */ `
uniform vec3 daylight, windowGlow;
uniform float night;
varying vec3 vWorld;
void main() {
  float r = length(vWorld.xz);
  vec3 color = daylight * mix(vec3(.085, .086, .088), vec3(.07, .085, .06), smoothstep(14.0, 26.0, r));
  color += windowGlow * night * .05 * smoothstep(10.0, ${ringRadius}.0, r);
  gl_FragColor = vec4(color, 1.0);
}`;

function cityHorizon() {
  const uniforms = {
    daylight: {value: new Color()}, sunDir: {value: new Vector3(0, 1, 0)},
    windowGlow: {value: new Color(1.0, .66, .36)}, night: {value: 0},
  };
  const skyline = new Mesh(
    new CylinderGeometry(ringRadius, ringRadius, 12, 64, 1, true).translate(0, 6 - eyeHeight, 0),
    new ShaderMaterial({uniforms, vertexShader: skylineVertex, fragmentShader: skylineFragment, side: BackSide, toneMapped: false, fog: false}),
  );
  const ground = new Mesh(
    new CylinderGeometry(ringRadius, ringRadius, .01, 48, 1, false).translate(0, -eyeHeight, 0),
    new ShaderMaterial({uniforms, vertexShader: skylineVertex, fragmentShader: groundFragment, toneMapped: false, fog: false}),
  );
  skyline.frustumCulled = ground.frustumCulled = false;
  skyline.name = 'sky probe skyline';
  ground.name = 'sky probe ground';
  return {meshes: [skyline, ground], uniforms};
}

export class SkyEnvironment {
  private readonly source = new Scene();
  private readonly sunDirection = new Vector3(0,1,0);
  private readonly horizon = new Color();
  private pmrem: PMREMGenerator;
  private size: number = probeBudget.medium.size;
  private interval: number = probeBudget.medium.interval;
  private target: ReturnType<PMREMGenerator['fromScene']> | null = null;
  private radianceTarget: ReturnType<PMREMGenerator['fromEquirectangular']> | null = null;
  private radianceVersion = -1;
  private builtAt = -Infinity;
  private city: ReturnType<typeof cityHorizon> | null = null;
  private cityShown = false;

  constructor(private readonly renderer: WebGLRenderer, private readonly world: Scene, sky: Mesh) {
    const mesh = new Mesh(sky.geometry, sky.material);
    mesh.renderOrder = sky.renderOrder;
    mesh.frustumCulled = false;
    this.source.add(mesh);
    this.pmrem = new PMREMGenerator(renderer);
  }

  /**
   * Match the probe's size, refresh cadence and street horizon to the graphics
   * preset; `street` false (no buildings around the camera) keeps the horizon off.
   */
  configure(preset: ProbePreset, street = true) {
    const budget = probeBudget[preset];
    this.interval = budget.interval;
    const shown = budget.city && street;
    if (shown !== this.cityShown) {
      this.cityShown = shown;
      const city = this.city ??= cityHorizon();
      for (const mesh of city.meshes) {
        if (shown) this.source.add(mesh);
        else this.source.remove(mesh);
      }
      this.builtAt = -Infinity;
      this.sunDirection.set(0, 0, 0);
    }
    if (budget.size === this.size) return;
    this.size = budget.size;
    // The generator keeps a ping-pong target sized for the last probe.
    this.pmrem.dispose();
    this.pmrem = new PMREMGenerator(this.renderer);
    this.builtAt = -Infinity;
    this.sunDirection.set(0, 0, 0);
  }

  /** True when the probe is far enough out of date to rebuild. */
  stale(direction: Vector3, horizon: Color, now: number) {
    if (!this.target) return true;
    if (now - this.builtAt < this.interval) return false;
    if (this.sunDirection.dot(direction) < sunTolerance) return true;
    return Math.abs(this.horizon.r - horizon.r) + Math.abs(this.horizon.g - horizon.g) +
      Math.abs(this.horizon.b - horizon.b) > tintTolerance;
  }

  update(direction: Vector3, horizon: Color, intensity: number, now: number) {
    if (this.stale(direction, horizon, now)) {
      if (this.cityShown && this.city) {
        const uniforms = this.city.uniforms;
        // Street light from the live horizon: full by day, a dim blue ambient at night.
        const sun = Math.max(0, Math.min(1, (direction.y + .08) / .5));
        uniforms.daylight.value.copy(horizon).multiplyScalar(.9 + .9 * sun);
        uniforms.sunDir.value.copy(direction);
        uniforms.night.value = Math.max(0, Math.min(1, (.06 - direction.y) / .16));
      }
      const previous = this.renderer.getRenderTarget();
      const target = this.pmrem.fromScene(this.source, 0, .05, 40, {size: this.size});
      this.renderer.setRenderTarget(previous);
      this.target?.dispose();
      this.target = target;
      this.world.environment = target.texture as Texture;
      this.sunDirection.copy(direction);
      this.horizon.copy(horizon);
      this.builtAt = now;
    }
    if (this.target) this.world.environment = this.target.texture;
    this.world.environmentIntensity = intensity;
  }

  /** Filter the shared HDR atmosphere without rendering six cloud raymarches. */
  useRadiance(texture: Texture, intensity: number) {
    if (this.radianceVersion !== texture.version) {
      this.radianceTarget = this.pmrem.fromEquirectangular(texture, this.radianceTarget ?? undefined);
      this.radianceVersion = texture.version;
    }
    this.world.environment = this.radianceTarget!.texture;
    this.world.environmentIntensity = intensity;
  }

  /** Drop the probe, for the software path and for renderer teardown. */
  dispose() {
    this.target?.dispose();
    this.target = null;
    this.radianceTarget?.dispose();
    this.radianceTarget = null;
    this.radianceVersion = -1;
    this.world.environment = null;
    this.pmrem.dispose();
    for (const mesh of this.city?.meshes ?? []) {
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
    }
  }

  get ready() { return !!this.target; }
}
