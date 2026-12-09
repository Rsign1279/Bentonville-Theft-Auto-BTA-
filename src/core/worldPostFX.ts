import {
  BufferAttribute, BufferGeometry, Camera, DepthTexture, DirectionalLight, HalfFloatType,
  LinearFilter, Material, Mesh, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial,
  MeshToonMaterial, Object3D, PerspectiveCamera, Scene, ShaderChunk, ShaderMaterial, UnsignedByteType, UnsignedIntType,
  Vector2, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { CSM } from 'three/addons/csm/CSM.js';

// All of our cascade lights have the same color and direction. Accumulate
// their shadow weights before evaluating the material's direct lighting.
const singleSunlight = /* glsl */ `#if defined( USE_SHADOWMAP ) && defined( CSM_FADE )
    getDirectionalLightInfo( directionalLights[0], directLight );
    float sunlight = 0.0;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
      {
      vec2 split = CSM_cascades[ i ];
      float center = (split.x + split.y) * 0.5;
      float edge = linearDepth < center ? split.x : split.y;
      float margin = 0.25 * edge * edge;
      float lo = split.x - margin * 0.5;
      float hi = split.y + margin * 0.5;
      if (linearDepth >= lo && linearDepth < hi) {
        float ratio = margin > 0.0 ? clamp(min(linearDepth - lo, hi - linearDepth) / margin, 0.0, 1.0) : 1.0;
        float shadow = 1.0;
        if (receiveShadow && ratio > 0.0) {
          directionalLightShadow = directionalLightShadows[ i ];
          shadow = getShadow(directionalShadowMap[ i ], directionalLightShadow.shadowMapSize,
            directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias,
            directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ]);
        }
        #if UNROLLED_LOOP_INDEX == CSM_CASCADES - 1
          sunlight += linearDepth > center ? mix(1.0, shadow, ratio) : ratio * shadow;
        #else
          sunlight += ratio * shadow;
        #endif
      }
      #if UNROLLED_LOOP_INDEX == CSM_CASCADES - 1
        if (linearDepth >= hi) sunlight += 1.0;
      #endif
      }
    }
    #pragma unroll_loop_end
    directLight.color *= sunlight;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  `;

const fragmentShader = /* glsl */ `
  uniform sampler2D worldColor, worldDepth;
  uniform vec2 texelSize, clipPlanes;
  uniform float brightThreshold;
  varying vec2 screenUv;

  float depthAt(vec2 uv) {
    float z = texture2D(worldDepth, uv).r;
    float near = clipPlanes.x;
    float far = clipPlanes.y;
    return far * near / (far - z * (far - near));
  }

  vec3 glow(vec3 color) {
    float peak = max(max(color.r, color.g), color.b);
    return color * smoothstep(brightThreshold, brightThreshold * 1.4, peak);
  }

  float contact(float depth, float sampleDepth) {
    float separation = depth - sampleDepth;
    // Small positive depth steps form contact shadows. Reject long steps at
    // rooflines and horizon silhouettes so these do not develop dark halos.
    return smoothstep(.045, .28, separation) * (1.0 - smoothstep(.38, 1.7, separation));
  }

  void main() {
    vec2 across = texelSize * vec2(2.1, .8);
    vec2 along = texelSize * vec2(-.8, 2.1);
    vec2 a = screenUv + across, b = screenUv - across;
    vec2 c = screenUv + along, d = screenUv - along;
    vec3 color = texture2D(worldColor, screenUv).rgb;
    vec3 ca = texture2D(worldColor, a).rgb;
    vec3 cb = texture2D(worldColor, b).rgb;
    vec3 cc = texture2D(worldColor, c).rgb;
    vec3 cd = texture2D(worldColor, d).rgb;
    float depth = depthAt(screenUv);
    bool sky = depth > clipPlanes.y * .995;
    if (!sky) {
      float da = depthAt(a), db = depthAt(b), dc = depthAt(c), dd = depthAt(d);
      if (depth < 92.0) {
        float occlusion = contact(depth, da) + contact(depth, db) + contact(depth, dc) + contact(depth, dd);
        color *= 1.0 - occlusion * .052 * (1.0 - smoothstep(31.0, 92.0, depth));
      }

      // The player and the next junction stay sharp. Blend distant samples
      // within their own depth band to keep thin silhouettes and HUD safe.
      if (depth > 58.0) {
        vec4 weights = 1. - smoothstep(1.0, min(12.0, 1.1 + depth * .095), abs(vec4(da, db, dc, dd) - depth));
        vec3 softened = (color + ca * weights.x + cb * weights.y + cc * weights.z + cd * weights.w) /
          (1.0 + dot(weights, vec4(1.0)));
        color = mix(color, softened, smoothstep(58.0, 195.0, depth) * .31);
      }

      float grey = dot(color, vec3(.2126, .7152, .0722));
      float highlights = smoothstep(.19, .86, grey);
      color = mix(vec3(grey), color, 1.04) * mix(vec3(.963, .995, 1.024), vec3(1.031, 1.009, .974), highlights);
    }
    color += (glow(ca) + glow(cb) + glow(cc) + glow(cd)) * .034;
    gl_FragColor = vec4(max(color, 0.0), 1.0);
    // The procedural sky is already exposure-shaped by the weather system.
    if (!sky) {
      #include <tonemapping_fragment>
    }
    #include <colorspace_fragment>
  }
`;

/** The three subtle effects share the same four neighbours and one fullscreen triangle. */
export class WorldPostFX {
  private readonly canvasSize = new Vector2();
  private readonly texelSize = new Vector2();
  private readonly clipPlanes = new Vector2();
  private target?: WebGLRenderTarget;
  private pass?: { scene: Scene; camera: Camera; mesh: Mesh<BufferGeometry, ShaderMaterial> };

  constructor(private readonly renderer: WebGLRenderer) {}

  private createPass() {
    const floatingPoint = this.renderer.extensions.has('EXT_color_buffer_float');
    const target = new WebGLRenderTarget(1, 1, {
      type: floatingPoint ? HalfFloatType : UnsignedByteType,
      minFilter: LinearFilter, magFilter: LinearFilter,
      depthTexture: new DepthTexture(1, 1, UnsignedIntType),
    });
    const plane = new BufferGeometry();
    plane.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const material = new ShaderMaterial({
      name: 'Street atmosphere composite',
      uniforms: {
        worldColor: { value: target.texture }, worldDepth: { value: target.depthTexture },
        texelSize: { value: this.texelSize }, clipPlanes: { value: this.clipPlanes },
        brightThreshold: { value: floatingPoint ? .96 : .76 },
      },
      depthTest: false, depthWrite: false, fog: false,
      vertexShader: /* glsl */ `
        varying vec2 screenUv;
        void main() {
          screenUv = position.xy * .5 + .5;
          gl_Position = vec4(position.xy, 0., 1.);
        }
      `,
      fragmentShader,
    });
    const mesh = new Mesh(plane, material);
    mesh.frustumCulled = false;
    const scene = new Scene();
    scene.add(mesh);
    this.target = target;
    return { scene, camera: new Camera(), mesh };
  }

  render(scene: Scene, camera: PerspectiveCamera, enabled: boolean) {
    const renderer = this.renderer;
    if (!enabled || renderer.getRenderTarget()) {
      if (!enabled) this.dispose();
      renderer.render(scene, camera);
      return;
    }

    const pass = this.pass ??= this.createPass();
    const target = this.target!;
    const size = renderer.getDrawingBufferSize(this.canvasSize);
    const width = Math.max(1, Math.round(size.x * .87));
    const height = Math.max(1, Math.round(size.y * .87));
    target.setSize(width, height);
    this.texelSize.set(1 / width, 1 / height);
    this.clipPlanes.set(camera.near, camera.far);
    renderer.setRenderTarget(target);
    try { renderer.render(scene, camera); }
    finally { renderer.setRenderTarget(null); }

    // Keep the world pass in renderer.info for the frame's draw audit.
    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    try { renderer.render(pass.scene, pass.camera); }
    finally { renderer.info.autoReset = autoReset; }
  }

  dispose() {
    if (!this.pass) return;
    this.target?.dispose();
    this.pass.mesh.geometry.dispose();
    this.pass.mesh.material.dispose();
    this.target = undefined;
    this.pass = undefined;
  }
}

const hasDirectLighting = (material: Material) => material instanceof MeshStandardMaterial ||
  material instanceof MeshLambertMaterial || material instanceof MeshPhongMaterial || material instanceof MeshToonMaterial;

/** Three texel-snapped, cross-faded cascades from the same directional weather light. */
export class CascadedSun {
  private csm?: CSM;
  private lighting = '';
  private readonly restore = new Map<Material, () => void>();
  private active = false;
  private aspect = 0;
  private fov = 0;
  private readonly applyMaterial = (object: Object3D) => {
    if (!(object instanceof Mesh)) return;
    const material = object.material;
    if (Array.isArray(material)) {
      for (const slot of material) this.setupMaterial(slot);
    } else if (material) this.setupMaterial(material);
  };

  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene,
    private readonly camera: PerspectiveCamera, private readonly sun: DirectionalLight) {}

  private setupMaterial(material: Material) {
    if (!hasDirectLighting(material) || this.restore.has(material)) return;
    const previousCompile = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey;
    this.csm!.setupMaterial(material);
    const cascadeCompile = material.onBeforeCompile;
    const lighting = this.lighting;
    material.onBeforeCompile = function (shader, renderer) {
      previousCompile.call(this, shader, renderer);
      cascadeCompile.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lighting);
    };
    material.customProgramCacheKey = function () {
      const key = previousKey === Material.prototype.customProgramCacheKey ? previousCompile.toString() : previousKey.call(this);
      return `${key}|regional-cascades-light-once`;
    };
    material.needsUpdate = true;
    this.restore.set(material, () => {
      const defines = (material as Material & { defines?: Record<string, unknown> }).defines;
      if (defines) {
        delete defines.USE_CSM;
        delete defines.CSM_CASCADES;
        delete defines.CSM_FADE;
      }
      material.onBeforeCompile = previousCompile;
      material.customProgramCacheKey = previousKey;
      material.needsUpdate = true;
    });
  }

  private createCascades() {
    const csm = new CSM({
      camera: this.camera, parent: this.scene, mode: 'practical', cascades: 3,
      maxFar: 185, shadowMapSize: 512, lightMargin: 110, lightNear: 1, lightFar: 360, shadowBias: -.00036,
    });
    this.lighting = ShaderChunk.lights_fragment_begin.replace(
      /#if defined\( USE_SHADOWMAP \) && defined\( CSM_FADE \)[\s\S]*?(?=#elif defined \(USE_SHADOWMAP\))/,
      singleSunlight,
    );
    csm.fade = true;
    // Snap on the 512-texel grid for all three cascades. The nearest map
    // lands on exact pairs of texels and keeps sharp detail around the car.
    csm.lights[0].shadow.mapSize.set(1024, 1024);
    for (const [index, light] of csm.lights.entries()) {
      light.shadow.normalBias = .058;
      light.shadow.radius = index === 0 ? 1.7 : 1.15;
      light.visible = false;
    }
    return csm;
  }

  render(enabled: boolean, draw: () => void) {
    if (!enabled) {
      if (this.active) {
        for (const restore of this.restore.values()) restore();
        this.restore.clear();
        this.csm!.shaders.clear();
        this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
        this.active = false;
      }
      draw();
      return;
    }

    const csm = this.csm ??= this.createCascades();
    const { aspect, fov } = this.camera;
    if (!this.active || Math.abs(aspect - this.aspect) > .002 || Math.abs(fov - this.fov) > 1.25) {
      csm.updateFrustums();
      this.aspect = aspect;
      this.fov = fov;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.active = true;
    this.scene.traverseVisible(this.applyMaterial);
    if (this.renderer.shadowMap.needsUpdate) {
      csm.lightDirection.subVectors(this.sun.target.position, this.sun.position).normalize();
      csm.update();
    }
    const visible = this.sun.visible;
    this.sun.visible = false;
    for (const light of csm.lights) {
      light.color.copy(this.sun.color);
      light.intensity = this.sun.intensity;
      light.visible = true;
    }
    try { draw(); }
    finally {
      this.sun.visible = visible;
      for (const light of csm.lights) light.visible = false;
    }
  }
}
