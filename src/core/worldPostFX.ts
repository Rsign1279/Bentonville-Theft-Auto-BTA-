import {
  BufferAttribute, BufferGeometry, Camera, Color, DepthTexture, DirectionalLight, HalfFloatType,
  LinearFilter, Material, Mesh, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial,
  MeshToonMaterial, Object3D, PerspectiveCamera, Scene, ShaderChunk, ShaderMaterial, UnsignedByteType, UnsignedIntType,
  Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { lookControls } from './lookControls';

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
  uniform vec2 texelSize, clipPlanes, viewPlane;
  uniform float brightThreshold, fogDensity, fogHeight, fogFalloff, gradeStrength, edgeStrength, aoStrength;
  uniform vec3 cameraPos, cameraRight, cameraUp, cameraForward, sunDir, sunTint, hazeColor;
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

  float luma(vec3 color) { return dot(color, vec3(.2126, .7152, .0722)); }

  vec3 toDisplay(vec3 color, bool sky) {
    if (sky) return max(color, 0.);
    #ifdef TONE_MAPPING
      color = toneMapping(max(color, 0.));
    #endif
    return color;
  }

  vec3 viewRay(vec2 ndc) {
    return normalize(cameraForward + cameraRight * ndc.x * viewPlane.x + cameraUp * ndc.y * viewPlane.y);
  }

  vec3 pointAt(vec2 uv) {
    float z = depthAt(uv);
    vec3 dir = viewRay(uv * 2. - 1.);
    return cameraPos + dir * (z / max(dot(dir, cameraForward), .15));
  }

  vec3 normalAt(vec2 uv) {
    vec2 gap = texelSize * 1.5;
    vec3 origin = pointAt(uv);
    return normalize(cross(pointAt(uv + vec2(gap.x, 0.)) - origin, pointAt(uv + vec2(0., gap.y)) - origin));
  }

  /**
   * Horizon-style occlusion in a 0.8 m contact shell. A spun six-direction
   * fan at two reaches reads curbs, wheel wells and wall meetings; the two
   * reach scales keep near contact dark without scalloping the ground.
   */
  float ambientOcclusion(vec2 uv, float depth) {
    vec3 point = pointAt(uv);
    vec3 normal = normalAt(uv);
    float radius = .9;
    float spin = fract(sin(dot(uv * texelSize.yx, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
    float scale = .5 / (depth * viewPlane.y);
    float occlusion = 0.;
    for (int i = 0; i < 6; i++) {
      float angle = float(i) * 1.0471976 + spin;
      vec2 axis = vec2(cos(angle), sin(angle));
      for (int j = 1; j < 3; j++) {
        vec3 samplePoint = pointAt(uv + axis * (radius * scale * .45 * float(j)));
        vec3 offset = samplePoint - point;
        float reach = length(offset);
        occlusion += max(0., dot(normal, offset / max(reach, 1e-4)) - .035) *
          (1. - smoothstep(.15 * radius, radius, reach));
      }
    }
    return clamp(1. - occlusion * aoStrength * .85, .3, 1.);
  }

  /**
   * Depth-aware 3/4-resolution upsample: the AO field is evaluated on a coarse
   * lattice cell centre and reinterpreted at full resolution only where the
   * cell straddles a silhouette, so halos stay off object outlines.
   */
  float contactAmbient(float depth) {
    vec2 grid = texelSize * (4. / 3.);
    vec2 coarse = (floor(screenUv / grid) + .5) * grid;
    float coarseDepth = depthAt(coarse);
    return abs(coarseDepth - depth) < max(.08, depth * .025) && coarseDepth < clipPlanes.y * .995
      ? ambientOcclusion(coarse, coarseDepth) : ambientOcclusion(screenUv, depth);
  }

  /** Optical depth through exponential height fog along a slanted ray. */
  float airMass(vec3 dir, float distance) {
    float base = cameraPos.y - fogHeight;
    float h0 = max(base, 0.), h1 = max(base + dir.y * distance, 0.);
    float average = abs(h1 - h0) < .05
      ? exp(-h0 / fogFalloff)
      : fogFalloff * (exp(-h0 / fogFalloff) - exp(-h1 / fogFalloff)) / (h1 - h0);
    return fogDensity * distance * average;
  }

  vec3 haze(vec3 dir) {
    float toward = max(dot(dir, sunDir), 0.);
    return hazeColor + sunTint * (.55 * pow(toward, 6.) + .9 * pow(toward, 42.));
  }

  /** Edge-directed four-tap filter for the aliased silhouette detail. */
  vec3 antialias(vec2 uv, vec3 center, vec3 left, vec3 right, vec3 up, vec3 down) {
    float centerLuma = luma(center);
    float gradientX = luma(right) - luma(left), gradientY = luma(up) - luma(down);
    float edge = smoothstep(.035, .16, max(abs(gradientX), abs(gradientY)) / max(centerLuma, .08));
    if (edge <= 0.) return center;
    vec3 across = abs(gradientX) > abs(gradientY) ? (up + down) * .5 : (left + right) * .5;
    float reach = smoothstep(.16, .9, max(abs(gradientX), abs(gradientY)) / max(centerLuma, .08));
    return mix(center, across, edge * edgeStrength * mix(.35, .62, reach));
  }

  void main() {
    vec2 across = texelSize * vec2(2.1, .8);
    vec2 along = texelSize * vec2(-.8, 2.1);
    vec2 a = screenUv + across, b = screenUv - across;
    vec2 c = screenUv + along, d = screenUv - along;
    vec3 ca = texture2D(worldColor, a).rgb;
    vec3 cb = texture2D(worldColor, b).rgb;
    vec3 cc = texture2D(worldColor, c).rgb;
    vec3 cd = texture2D(worldColor, d).rgb;
    vec3 center = texture2D(worldColor, screenUv).rgb;
    vec3 left = texture2D(worldColor, screenUv - vec2(texelSize.x, 0.)).rgb;
    vec3 right = texture2D(worldColor, screenUv + vec2(texelSize.x, 0.)).rgb;
    vec3 upTap = texture2D(worldColor, screenUv + vec2(0., texelSize.y)).rgb;
    vec3 downTap = texture2D(worldColor, screenUv - vec2(0., texelSize.y)).rgb;
    float depth = depthAt(screenUv);
    bool sky = depth > clipPlanes.y * .995;
    if (!sky) {
      vec3 dir = viewRay(screenUv * 2. - 1.);
      float distance = depth / max(dot(dir, cameraForward), .15);
      // Aerial perspective: exponential height fog plus forward scattering
      // toward the sun, so the horizon reads as air rather than a wash.
      float air = 1. - exp(-airMass(dir, distance));
      vec3 airTint = haze(dir);
      center = mix(center, airTint, air);
      ca = mix(ca, airTint, air); cb = mix(cb, airTint, air);
      cc = mix(cc, airTint, air); cd = mix(cd, airTint, air);
      float da = depthAt(a), db = depthAt(b), dc = depthAt(c), dd = depthAt(d);
      if (aoStrength > 0.) center *= contactAmbient(depth);
      if (depth < 92.0) {
        float occlusion = contact(depth, da) + contact(depth, db) + contact(depth, dc) + contact(depth, dd);
        center *= 1.0 - occlusion * .052 * (1.0 - smoothstep(31.0, 92.0, depth));
      }

      // The player and the next junction stay sharp. Blend distant samples
      // within their own depth band to keep thin silhouettes and HUD safe.
      if (depth > 58.0) {
        vec4 weights = 1. - smoothstep(1.0, min(12.0, 1.1 + depth * .095), abs(vec4(da, db, dc, dd) - depth));
        vec3 softened = (center + ca * weights.x + cb * weights.y + cc * weights.z + cd * weights.w) /
          (1.0 + dot(weights, vec4(1.0)));
        center = mix(center, softened, smoothstep(58.0, 195.0, depth) * .31);
      }

      float grey = dot(center, vec3(.2126, .7152, .0722));
      float highlights = smoothstep(.19, .86, grey);
      center = mix(vec3(grey), center, 1.04) * mix(vec3(.963, .995, 1.024), vec3(1.031, 1.009, .974), highlights);
    } else {
      // A one-luma hash breaks the sky gradient into perceptually flat steps
      // instead of visible bands, without adding visible grain.
      float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      center *= 1. + (dither - .5) * .012;
    }
    vec3 color = center + (glow(ca) + glow(cb) + glow(cc) + glow(cd)) * .034;
    // Anti-alias after the display curve so bright lights are filtered the way
    // the eye resolves them, instead of being averaged down in HDR.
    vec3 display = antialias(screenUv, toDisplay(color, sky), toDisplay(left, sky),
      toDisplay(right, sky), toDisplay(upTap, sky), toDisplay(downTap, sky));
    gl_FragColor = vec4(display, 1.0);
    #include <colorspace_fragment>
    // Grade in display space, where the mid-grey pivot and the tone curve
    // mean what they say. Grading in linear HDR crushes a night frame.
    if (!sky) {
      float key = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
      vec3 shadowTone = vec3(.945, .975, 1.035), lightTone = vec3(1.045, 1.015, .968);
      gl_FragColor.rgb *= mix(vec3(1.), mix(shadowTone, lightTone, smoothstep(.06, .78, key)), gradeStrength);
      gl_FragColor.rgb = mix(vec3(key), gl_FragColor.rgb, 1. + .06 * gradeStrength);
      gl_FragColor.rgb = clamp((gl_FragColor.rgb - .5) * (1. + .028 * gradeStrength) + .5, 0., 1.);
      vec2 fromCenter = screenUv - .5;
      gl_FragColor.rgb *= 1. - dot(fromCenter, fromCenter) * .10 * gradeStrength;
    }
  }
`;

/** The three subtle effects share the same four neighbours and one fullscreen triangle. */
export class WorldPostFX {
  private readonly canvasSize = new Vector2();
  private readonly texelSize = new Vector2();
  private readonly clipPlanes = new Vector2();
  private readonly viewPlane = new Vector2();
  private readonly cameraPos = new Vector3();
  private readonly cameraRight = new Vector3();
  private readonly cameraUp = new Vector3();
  private readonly cameraForward = new Vector3(0, 0, -1);
  private readonly sunDir = new Vector3(0, 1, 0);
  private readonly sunTint = new Color(.86, .80, .70);
  private readonly hazeColor = new Color(.70, .76, .82);
  private readonly atmosphere = { fogDensity: { value: 0 }, fogHeight: { value: 0 },
    fogFalloff: { value: 55 }, grade: { value: 1 }, edge: { value: 1 } };
  private readonly aoStrength = { value: 0 };
  private target?: WebGLRenderTarget;
  private pass?: { scene: Scene; camera: Camera; mesh: Mesh<BufferGeometry, ShaderMaterial> };

  constructor(private readonly renderer: WebGLRenderer) {}

  /** Air and sky state for the composite, refreshed by the weather system each frame. */
  setAtmosphere(state: { sunDirection: Vector3; sunTint: Color; haze: Color;
    density?: number; height?: number; falloff?: number; grade?: number; antialias?: number }) {
    this.sunDir.copy(state.sunDirection);
    this.sunTint.copy(state.sunTint);
    this.hazeColor.copy(state.haze);
    if (state.density !== undefined) this.atmosphere.fogDensity.value = state.density;
    if (state.height !== undefined) this.atmosphere.fogHeight.value = state.height;
    if (state.falloff !== undefined) this.atmosphere.fogFalloff.value = state.falloff;
    if (state.grade !== undefined) this.atmosphere.grade.value = state.grade;
    if (state.antialias !== undefined) this.atmosphere.edge.value = state.antialias;
  }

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
        viewPlane: { value: this.viewPlane },
        cameraPos: { value: this.cameraPos }, cameraRight: { value: this.cameraRight },
        cameraUp: { value: this.cameraUp }, cameraForward: { value: this.cameraForward },
        sunDir: { value: this.sunDir }, sunTint: { value: this.sunTint }, hazeColor: { value: this.hazeColor },
        fogDensity: this.atmosphere.fogDensity, fogHeight: this.atmosphere.fogHeight,
        fogFalloff: this.atmosphere.fogFalloff,
        gradeStrength: this.atmosphere.grade, edgeStrength: this.atmosphere.edge,
        aoStrength: this.aoStrength,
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

    this.aoStrength.value = lookControls.ao.value;
    const pass = this.pass ??= this.createPass();
    const target = this.target!;
    const size = renderer.getDrawingBufferSize(this.canvasSize);
    const width = Math.max(1, Math.round(size.x));
    const height = Math.max(1, Math.round(size.y));
    target.setSize(width, height);
    this.texelSize.set(1 / width, 1 / height);
    this.clipPlanes.set(camera.near, camera.far);
    this.cameraPos.copy(camera.position);
    this.cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    this.cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
    this.cameraForward.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    const tangent = Math.tan(camera.fov * Math.PI / 360);
    this.viewPlane.set(tangent * camera.aspect, tangent);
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
