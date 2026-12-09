import {Color,Mesh,PMREMGenerator,Scene,ShaderChunk,Vector3,WebGLRenderer,type MeshStandardMaterial,type Texture} from 'three';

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
const patchedIbl = iblChunk
  .replace('return PI * envMapColor.rgb * envMapIntensity;', 'return PI * envMapColor.rgb * envMapIntensity * SKY_DIFFUSE;')
  .replace('return envMapColor.rgb * envMapIntensity;', 'return envMapColor.rgb * envMapIntensity * SKY_REFLECT;');
if (patchedIbl === iblChunk || !patchedIbl.includes('SKY_DIFFUSE') || !patchedIbl.includes('SKY_REFLECT')) throw new Error('three IBL chunk changed');
ShaderChunk.envmap_physical_pars_fragment =
  '#ifndef SKY_DIFFUSE\n#define SKY_DIFFUSE 1.0\n#endif\n#ifndef SKY_REFLECT\n#define SKY_REFLECT 1.0\n#endif\n' + patchedIbl;

type Defined = {defines?: Record<string, string>};
/** Adds compile-time defines to a material whose three.js typings omit `defines`. */
export function addDefines(material: MeshStandardMaterial, defines: Record<string, string>) {
  const target = material as unknown as Defined;
  target.defines = {...target.defines, ...defines};
}

/**
 * Restores a material's authored `envMapIntensity` for the shared sky probe.
 * Call it after every other onBeforeCompile hook is installed; it chains them.
 * `diffuse` scales the probe's diffuse (ambient) term; reflective surfaces get
 * their sky light from the hemisphere like their Lambert neighbours.
 */
export function skyReflective<M extends MeshStandardMaterial>(material: M, diffuse = 0) {
  addDefines(material, {SKY_REFLECT: 'skyReflect', SKY_DIFFUSE: diffuse.toFixed(2)});
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.skyReflect = { get value() { return material.envMapIntensity / skyEnvironmentIntensity; } };
    shader.fragmentShader = 'uniform float skyReflect;\n' + shader.fragmentShader;
  };
  material.customProgramCacheKey = () => key() + '|sky-reflect';
  return material;
}

/** Probe resolution and refresh cadence per graphics preset. */
const probeBudget = {
  low: {size: 64, interval: 12},
  medium: {size: 64, interval: 8},
  high: {size: 128, interval: 3},
  ultra: {size: 128, interval: 3},
} as const;
export type ProbePreset = keyof typeof probeBudget;
const sunTolerance = .9995;
const tintTolerance = .012;

export class SkyEnvironment {
  private readonly source = new Scene();
  private readonly sunDirection = new Vector3(0,1,0);
  private readonly horizon = new Color();
  private pmrem: PMREMGenerator;
  private size: number = probeBudget.medium.size;
  private interval: number = probeBudget.medium.interval;
  private target: ReturnType<PMREMGenerator['fromScene']> | null = null;
  private builtAt = -Infinity;

  constructor(private readonly renderer: WebGLRenderer, private readonly world: Scene, sky: Mesh) {
    const mesh = new Mesh(sky.geometry, sky.material);
    mesh.renderOrder = sky.renderOrder;
    mesh.frustumCulled = false;
    this.source.add(mesh);
    this.pmrem = new PMREMGenerator(renderer);
  }

  /** Match the probe's size and refresh cadence to the graphics preset. */
  configure(preset: ProbePreset) {
    const budget = probeBudget[preset];
    this.interval = budget.interval;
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
    this.world.environmentIntensity = intensity;
  }

  /** Drop the probe, for the software path and for renderer teardown. */
  dispose() {
    this.target?.dispose();
    this.target = null;
    this.world.environment = null;
    this.pmrem.dispose();
  }

  get ready() { return !!this.target; }
}
