import {Color,Mesh,PMREMGenerator,Scene,Vector3,WebGLRenderer,type Texture} from 'three';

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
const minimumInterval = .35;
const sunTolerance = .99975;
const tintTolerance = .012;

export class SkyEnvironment {
  private readonly source = new Scene();
  private readonly sunDirection = new Vector3(0,1,0);
  private readonly horizon = new Color();
  private readonly pmrem: PMREMGenerator;
  private target: ReturnType<PMREMGenerator['fromScene']> | null = null;
  private builtAt = -Infinity;

  constructor(private readonly renderer: WebGLRenderer, private readonly world: Scene, sky: Mesh) {
    const mesh = new Mesh(sky.geometry, sky.material);
    mesh.renderOrder = sky.renderOrder;
    mesh.frustumCulled = false;
    this.source.add(mesh);
    this.pmrem = new PMREMGenerator(renderer);
  }

  /** True when the probe is far enough out of date to rebuild. */
  stale(direction: Vector3, horizon: Color, now: number) {
    if (!this.target) return true;
    if (now - this.builtAt < minimumInterval) return false;
    if (this.sunDirection.dot(direction) < sunTolerance) return true;
    return Math.abs(this.horizon.r - horizon.r) + Math.abs(this.horizon.g - horizon.g) +
      Math.abs(this.horizon.b - horizon.b) > tintTolerance;
  }

  update(direction: Vector3, horizon: Color, intensity: number, now: number) {
    if (this.stale(direction, horizon, now)) {
      const previous = this.renderer.getRenderTarget();
      const target = this.pmrem.fromScene(this.source, 0, .05, 40);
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
