import {
  BufferAttribute, BufferGeometry, Camera, Color, DepthTexture, DirectionalLight, HalfFloatType,
  LinearFilter, Material, Mesh, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial,
  MeshToonMaterial, Object3D, PerspectiveCamera, Scene, ShaderChunk, ShaderMaterial, UnsignedByteType, UnsignedIntType,
  Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type Texture,
} from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import type { RealismBudget } from './graphics';
import { adoptProbeMaterials, armLocalProbe, localProbeArmed } from './skyEnvironment';
import type { GroundTruthOcclusion } from './streetOcclusion';
import { lookControls } from './lookControls';
import { CameraMotion, gradeFor, type Grade } from './cinematicLook';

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
  uniform float brightThreshold, fogDensity, fogHeight, fogFalloff, gradeStrength, edgeStrength, aoStrength, contactBoost;
  uniform vec3 cameraPos, cameraRight, cameraUp, cameraForward, sunDir, sunTint, hazeColor;
  uniform vec3 gradeShadow, gradeLight;
  uniform vec4 gradeTone;
  varying vec2 screenUv;
  #ifdef MOTION_BLUR
    uniform mat4 reprojection;
    uniform vec4 subject;
    uniform float blurAmount;
  #endif
  #ifdef REPLICA_RADIANCE
    uniform sampler2D skyRadiance;
  #endif
  #ifdef GTAO
    uniform sampler2D gtaoMap;
  #endif
  #ifdef WET_SSR
    uniform float wetness;
  #endif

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

  float cornerContact(float depth, vec2 axis) {
    float foreground = depthAt(screenUv - axis);
    float background = depthAt(screenUv + axis);
    // Inverse depth is linear across one projected wall or road. Positive
    // curvature reveals a nearer perpendicular surface, as at a wall base.
    // Discard the sample when it crosses between a silhouette and the sky.
    float jump = max(abs(foreground - depth), abs(background - depth));
    float curvature = (.5 / foreground + .5 / background - 1. / depth) * depth * depth;
    return smoothstep(.065, .46, curvature) * (1. - smoothstep(.68, 1.9, jump));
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

  // Depth is already the distance along the camera's forward axis.
  // Reconstruct in view space to keep small offsets precise far from town.
  vec3 viewPoint(vec2 uv, float depth) {
    return vec3((uv * 2. - 1.) * viewPlane, -1.) * depth;
  }

  vec3 sampleView(vec2 uv) {
    return viewPoint(uv, depthAt(uv));
  }

  vec3 viewNormal(vec2 uv, vec3 origin) {
    vec2 gap = texelSize * 1.5;
    return normalize(cross(sampleView(uv + vec2(gap.x, 0.)) - origin, sampleView(uv + vec2(0., gap.y)) - origin));
  }

  #ifdef REPLICA_RADIANCE
  /** Screen-depth ray towards the same sun as the shadow map. Short rays
   * reinforce sheltered joints and thin objects below shadow-map resolution. */
  float solarContact(float depth, vec3 ray) {
    float strength = smoothstep(.08, .30, sunDir.y) * (1. - smoothstep(34., 78., depth));
    if (strength <= .001) return 1.;
    vec3 origin = ray * (depth / max(dot(ray, cameraForward), .15));
    vec3 start = vec3(dot(origin, cameraRight), dot(origin, cameraUp), depth);
    vec3 lead = vec3(dot(sunDir, cameraRight), dot(sunDir, cameraUp), dot(sunDir, cameraForward));
    vec2 hitUV = screenUv;
    float shadow = 0.;
    // Scale the starting offset to the depth precision. Six growing steps
    // cover the first metre without depending on a horizontal ground plane.
    float reach = max(.055, depth * .003);
    for (int i = 0; i < 6; i++) {
      vec3 probe = start + lead * reach;
      if (probe.z <= clipPlanes.x) break;
      hitUV = .5 + probe.xy / (2. * probe.z * viewPlane);
      if (any(lessThan(hitUV, texelSize)) || any(greaterThan(hitUV, 1. - texelSize))) break;
      float gap = probe.z - depthAt(hitUV);
      float thickness = min(.38, .08 + reach * .23);
      float separated = smoothstep(.018 + .003 * depth, .037 + .003 * depth, gap);
      float hit = separated * (1. - smoothstep(.50 * thickness, thickness, gap));
      shadow = max(shadow, hit * (1. - .65 * smoothstep(.14, 1.25, reach)));
      reach = reach * 1.55 + .032;
    }
    vec2 border = min(hitUV, 1. - hitUV);
    float edge = smoothstep(.0, .044, min(border.x, border.y));
    return 1. - strength * edge * shadow * .37;
  }
  #endif

  /**
   * Horizon-style occlusion in a 0.8 m contact shell. A spun six-direction
   * fan at two reaches reads curbs, wheel wells and wall meetings; the two
   * reach scales keep near contact dark without scalloping the ground.
   */
  float ambientOcclusion(vec2 uv, float depth) {
    vec3 point = viewPoint(uv, depth);
    vec3 normal = viewNormal(uv, point);
    float radius = 1.4;
    float spin = fract(sin(dot(uv * texelSize.yx, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
    // Project a circular contact radius independently on each viewport axis.
    vec2 radiusUv = (.5 * radius * .45 / depth) / viewPlane;
    float occlusion = 0.;
    vec2 axis = vec2(cos(spin), sin(spin));
    const mat2 rotate60 = mat2(.5, .8660254, -.8660254, .5);
    for (int i = 0; i < 6; i++) {
      for (int j = 1; j < 3; j++) {
        vec3 samplePoint = sampleView(uv + axis * radiusUv * float(j));
        vec3 offset = samplePoint - point;
        float reach = length(offset);
        occlusion += max(0., dot(normal, offset / max(reach, 1e-4)) - .035) *
          (1. - smoothstep(.15 * radius, radius, reach));
      }
      axis = rotate60 * axis;
    }
    return clamp(1. - occlusion * aoStrength * 1.1, .24, 1.);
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

  #ifdef GTAO
  /**
   * Ground-truth AO (three's GTAO, normals rebuilt from depth) at half
   * resolution after a Poisson denoise. A depth-checked upsample keeps the
   * half-resolution field off thin silhouettes.
   */
  float groundTruthAmbient(float depth) {
    vec2 half_ = texelSize * 2.;
    float sum = 0., weight = 0.;
    for (int i = 0; i < 4; i++) {
      vec2 offset = (vec2(float(i - (i / 2) * 2), float(i / 2)) - .5) * half_;
      vec2 uv = screenUv + offset;
      float w = 1. / (1e-3 + abs(depthAt(uv) - depth) / max(depth, 1.) * 40.);
      sum += texture2D(gtaoMap, uv).r * w;
      weight += w;
    }
    float ao = sum / weight;
    return clamp(mix(1., ao, aoStrength * .92), .2, 1.);
  }
  #endif

  #ifdef WET_SSR
  /** Same standing-water field as the ground materials' probe lobe (skyEnvironment). */
  float puddleAt(vec2 p) {
    float field = sin(p.x * .31 + sin(p.y * .19) * 1.9) * sin(p.y * .37 - sin(p.x * .17) * 1.4)
      + .55 * sin(p.x * 1.13 + p.y * .71) * sin(p.y * .97 - p.x * .59)
      + .25 * sin(p.x * 3.7 - p.y * 2.3) * sin(p.y * 3.1 + p.x * 1.9);
    float level = 1. - .52 * smoothstep(.04, 1., wetness);
    return smoothstep(level, level + .16, field * .28 + .5);
  }

  vec3 screenOf(vec3 world) {
    vec3 rel = world - cameraPos;
    float z = dot(rel, cameraForward);
    return vec3(vec2(dot(rel, cameraRight) / (z * viewPlane.x), dot(rel, cameraUp) / (z * viewPlane.y)) * .5 + .5, z);
  }

  /**
   * Screen-space mirror for standing water: march the reflected ray through
   * the depth buffer (22 growing steps, 4 refinements) and fetch the world
   * colour where it passes behind a surface. alpha is the confidence.
   */
  vec4 traceMirror(vec3 point, vec3 dir) {
    float t = .2, previous = 0.;
    for (int i = 0; i < 22; i++) {
      vec3 hit = screenOf(point + dir * t);
      if (hit.z < clipPlanes.x || hit.x < 0. || hit.x > 1. || hit.y < 0. || hit.y > 1.) break;
      float gap = hit.z - depthAt(hit.xy);
      if (gap > 0. && gap < .3 + t * .09) {
        float lo = previous, hi = t;
        for (int j = 0; j < 4; j++) {
          float mid = (lo + hi) * .5;
          vec3 probe = screenOf(point + dir * mid);
          if (probe.z - depthAt(probe.xy) > 0.) hi = mid; else lo = mid;
        }
        hit = screenOf(point + dir * hi);
        vec2 edge = min(hit.xy, 1. - hit.xy);
        float fade = smoothstep(0., .07, min(edge.x, edge.y)) * (1. - smoothstep(30., 60., hi));
        if (depthAt(hit.xy) > clipPlanes.y * .995) fade = 0.;
        // A vertical smear stands in for the ripples of real standing water.
        vec2 smear = vec2(0., texelSize.y * (1.5 + hi * .15));
        vec3 color = (texture2D(worldColor, hit.xy).rgb * 2. + texture2D(worldColor, hit.xy + smear).rgb +
          texture2D(worldColor, hit.xy - smear).rgb) * .25;
        return vec4(color, fade);
      }
      previous = t;
      t = t * 1.24 + .14;
    }
    return vec4(0.);
  }

  vec3 wetMirror(vec3 color, float depth) {
    if (wetness <= .04 || depth > 70.) return color;
    vec3 eye = viewPoint(screenUv, depth);
    vec3 worldUp = vec3(cameraRight.y, cameraUp.y, -cameraForward.y);
    if (dot(eye, worldUp) > -.45 || dot(viewNormal(screenUv, eye), worldUp) < .94) return color;
    vec3 point = cameraPos + cameraRight * eye.x + cameraUp * eye.y - cameraForward * eye.z;
    float puddle = puddleAt(point.xz);
    vec3 dir = normalize(point - cameraPos);
    float cosine = max(-dir.y, 0.);
    float fresnel = .02 + .98 * pow(1. - cosine, 5.);
    float strength = fresnel * smoothstep(.04, .5, wetness) * mix(.22, .9, puddle);
    if (strength < .01) return color;
    vec4 mirror = traceMirror(point + vec3(0., .02, 0.), vec3(dir.x, -dir.y, dir.z));
    return mix(color, mirror.rgb, strength * mirror.a * (1. - smoothstep(45., 70., depth)));
  }
  #endif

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
    #ifdef REPLICA_RADIANCE
      vec2 uv = vec2(.5 + atan(dir.z, dir.x) * .159154943,
        .5 + asin(clamp(dir.y, .0, 1.)) * .318309886);
      vec3 air = texture2D(skyRadiance, uv).rgb;
      air /= 1. + .48 * max(max(air.r, air.g), air.b);
      return mix(hazeColor, air, .61);
    #else
    float toward = max(dot(dir, sunDir), 0.);
    return hazeColor + sunTint * (.55 * pow(toward, 6.) + .9 * pow(toward, 42.));
    #endif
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

  #ifdef MOTION_BLUR
  /** Where this pixel moved from, in screen units, faded out toward the centre of view. */
  vec2 pixelMotion(float depth) {
    vec3 eye = viewPoint(screenUv, depth);
    vec3 point = cameraRight * eye.x + cameraUp * eye.y - cameraForward * eye.z;
    // The player's own vehicle travels with the camera, so it stays sharp.
    float held = smoothstep(subject.w, subject.w * 1.25, distance(point, subject.xyz));
    if (held <= 0.) return vec2(0.);
    vec4 before = reprojection * vec4(point, 1.);
    if (before.w <= .05) return vec2(0.);
    vec2 motion = screenUv - (before.xy / before.w * .5 + .5);
    float periphery = smoothstep(.08, .52, length((screenUv - .5) * vec2(1.15, 1.)));
    motion *= held * periphery;
    float size = length(motion);
    return size > .032 ? motion * (.032 / size) : motion;
  }

  /** Averages along the motion, skipping the held vehicle so it never streaks. */
  vec3 smear(vec3 here, vec2 motion) {
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    vec3 sum = here;
    float total = 1.;
    for (int i = 0; i < 7; i++) {
      vec2 uv = clamp(screenUv - motion * ((float(i) + jitter) / 7. - .5), texelSize, 1. - texelSize);
      vec3 eye = viewPoint(uv, depthAt(uv));
      vec3 point = cameraRight * eye.x + cameraUp * eye.y - cameraForward * eye.z;
      if (distance(point, subject.xyz) < subject.w) continue;
      sum += texture2D(worldColor, uv).rgb;
      total += 1.;
    }
    return sum / total;
  }
  #endif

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
    vec3 untouched = center;
    float air = 0.;
    vec3 airTint = vec3(0.);
    if (!sky) {
      #ifdef WET_SSR
        center = wetMirror(center, depth);
      #endif
      vec3 dir = viewRay(screenUv * 2. - 1.);
      float distance = depth / max(dot(dir, cameraForward), .15);
      #ifdef REPLICA_RADIANCE
        center *= solarContact(depth, dir);
      #endif
      // Aerial perspective: exponential height fog plus forward scattering
      // toward the sun, so the horizon reads as air rather than a wash.
      air = 1. - exp(-airMass(dir, distance));
      airTint = haze(dir);
      center = mix(center, airTint, air);
      ca = mix(ca, airTint, air); cb = mix(cb, airTint, air);
      cc = mix(cc, airTint, air); cd = mix(cd, airTint, air);
      vec4 taps = vec4(0.);
      #ifdef REPLICA_RADIANCE
        if (depth < 92.)
      #endif
        taps = vec4(depthAt(a), depthAt(b), depthAt(c), depthAt(d));
      #ifdef GTAO
        if (aoStrength > 0.) center *= groundTruthAmbient(depth);
      #else
        if (aoStrength > 0.) center *= contactAmbient(depth);
      #endif
      if (depth < 92.0) {
        float occlusion = contact(depth, taps.x) + contact(depth, taps.y) + contact(depth, taps.z) + contact(depth, taps.w);
        center *= 1.0 - min(.44, occlusion * .052 * contactBoost) * (1.0 - smoothstep(31.0, 92.0, depth));
      }
      if (contactBoost > 1.25 && depth < 80.) {
        float pixels = clamp(.69 / (depth * viewPlane.y * texelSize.y), 2.2, 13.);
        float corners = cornerContact(depth, vec2(pixels * texelSize.x, 0.)) +
          cornerContact(depth, vec2(0., pixels * texelSize.y));
        center *= 1. - min(.31, corners * .215) * (1. - smoothstep(33., 80., depth));
      }

      // The replica already filters surfaces at the material level. Keep
      // lane paint, roof edges and foliage sharp through the aerial composite.
      #ifndef REPLICA_RADIANCE
      if (depth > 58.0) {
        vec4 weights = 1. - smoothstep(1.0, min(12.0, 1.1 + depth * .095), abs(taps - depth));
        vec3 softened = (center + ca * weights.x + cb * weights.y + cc * weights.z + cd * weights.w) /
          (1.0 + dot(weights, vec4(1.0)));
        center = mix(center, softened, smoothstep(58.0, 195.0, depth) * .31);
      }
      #endif

    } else {
      // A one-luma hash breaks the sky gradient into perceptually flat steps
      // instead of visible bands, without adding visible grain.
      float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      center *= 1. + (dither - .5) * .012;
    }
    float blurred = 0.;
    #ifdef MOTION_BLUR
    if (blurAmount > 0.) {
      vec2 motion = pixelMotion(depth);
      float pixels = length(motion / texelSize);
      if (pixels > .75) {
        // Carry this pixel's haze and contact shading over to the smeared colour.
        float shade = clamp(luma(center) / max(luma(mix(untouched, airTint, air)), .001), .35, 1.3);
        blurred = smoothstep(.75, 2.5, pixels);
        center = mix(center, mix(smear(untouched, motion), airTint, air) * shade, blurred);
      }
    }
    #endif
    vec3 color = center + (glow(ca) + glow(cb) + glow(cc) + glow(cd)) * .05;
    // Anti-alias after the display curve so bright lights are filtered the way
    // the eye resolves them, instead of being averaged down in HDR.
    vec3 display = antialias(screenUv, toDisplay(color, sky), toDisplay(left, sky),
      toDisplay(right, sky), toDisplay(upTap, sky), toDisplay(downTap, sky));
    // Edge smoothing would pull sharp neighbours back into a smeared pixel.
    display = mix(display, toDisplay(color, sky), blurred);
    gl_FragColor = vec4(display, 1.0);
    #include <colorspace_fragment>
    // Grade in display space, where the tone curve means what it says. Grading
    // in linear HDR crushes a night frame. The sky takes a lighter touch, its
    // colours are already painted for the hour.
    float amount = gradeStrength * (sky ? .4 : 1.);
    vec3 graded = gl_FragColor.rgb;
    float key = dot(graded, vec3(.2126, .7152, .0722));
    graded *= mix(vec3(1.), mix(gradeShadow, gradeLight, smoothstep(.06, .78, key)), amount);
    graded = mix(vec3(dot(graded, vec3(.2126, .7152, .0722))), graded, mix(1., gradeTone.x, amount));
    graded = clamp(graded, 0., 1.);
    graded = mix(graded, graded * graded * (3. - 2. * graded), gradeTone.y * amount);
    float shade = 1. - clamp(key, 0., 1.);
    graded += gradeTone.z * amount * shade * shade * shade;
    vec2 fromCenter = screenUv - .5;
    graded *= 1. - dot(fromCenter, fromCenter) * gradeTone.w * gradeStrength;
    gl_FragColor.rgb = graded;
  }
`;

/**
 * Passes that must render inside the frame's light setup (the cascades are
 * live) just before the world pass, such as the local reflection probe's
 * faces. Empty unless a realism system registers one, so Low is untouched.
 */
export const beforeWorld = new Set<(renderer: WebGLRenderer, scene: Scene) => void>();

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
    fogFalloff: { value: 55 }, grade: { value: 1 }, edge: { value: 1 }, contact: { value: 1 } };
  private readonly aoStrength = { value: 0 };
  private readonly wetness = { value: 0 };
  /** GTAO samples per pixel (0 keeps the composite's own contact AO): High 8, Ultra 16. */
  private occlusionSamples = 0;
  /** Ultra: screen-space mirror on standing water while it rains. */
  private wetMirror = false;
  private target?: WebGLRenderTarget;
  private pass?: { scene: Scene; camera: Camera; mesh: Mesh<BufferGeometry, ShaderMaterial> };
  private occlusion?: GroundTruthOcclusion;
  /** The GTAO module loads on first use (High/Ultra); until then the contact AO stands in. */
  private occlusionLoad?: Promise<void>;
  private occlusionFailed = false;
  private readonly gradeShadow = new Vector3();
  private readonly gradeLight = new Vector3();
  private readonly gradeTone = new Vector4();
  private readonly motion = new CameraMotion();
  private readonly subject = new Vector4();
  private readonly blurAmount = { value: 0 };
  private shot?: { time: number; cut: boolean; subject: Vector3; radius: number };
  private replicaRadiance?: Texture;
  private probeSweep = 0;
  private probeSweeps = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    this.setGrade(gradeFor(0, 0, 0));
  }

  setGrade(grade: Grade) {
    this.gradeShadow.fromArray(grade.shadow);
    this.gradeLight.fromArray(grade.light);
    this.gradeTone.set(grade.saturation, grade.contrast, grade.lift, grade.vignette);
  }

  /** This frame's speed blur: the vehicle or walker to keep sharp, or nothing to switch it off. */
  setMotion(shot?: { time: number; cut: boolean; subject: Vector3; radius: number }) {
    this.shot = shot;
  }

  /** Air and sky state for the composite, refreshed by the weather system each frame. */
  setAtmosphere(state: { sunDirection: Vector3; sunTint: Color; haze: Color;
    density?: number; height?: number; falloff?: number; grade?: number; antialias?: number; contact?: number;
    wet?: number; realism?: RealismBudget; replicaRadiance?: Texture; softwareOcclusion?: number }) {
    this.replicaRadiance = state.replicaRadiance;
    if (state.wet !== undefined) this.wetness.value = Math.max(0, Math.min(1, state.wet));
    if (state.realism) {
      const tier = state.realism.tier;
      this.occlusionSamples = state.softwareOcclusion ?? (state.realism.ambientOcclusion ? 16 : tier >= 2 ? 8 : 0);
      this.wetMirror = tier >= 3;
      // High/Ultra: the world's materials compile with the local probe term
      // from the start (weight 0 until the cube is ready).
      armLocalProbe(state.realism.probe.size > 0);
    }
    this.sunDir.copy(state.sunDirection);
    this.sunTint.copy(state.sunTint);
    this.hazeColor.copy(state.haze);
    if (state.density !== undefined) this.atmosphere.fogDensity.value = state.density;
    if (state.height !== undefined) this.atmosphere.fogHeight.value = state.height;
    if (state.falloff !== undefined) this.atmosphere.fogFalloff.value = state.falloff;
    if (state.grade !== undefined) this.atmosphere.grade.value = state.grade;
    if (state.antialias !== undefined) this.atmosphere.edge.value = state.antialias;
    this.atmosphere.contact.value = state.contact ?? 1;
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
        contactBoost: this.atmosphere.contact,
        gtaoMap: { value: null }, wetness: this.wetness,
        gradeShadow: { value: this.gradeShadow }, gradeLight: { value: this.gradeLight },
        gradeTone: { value: this.gradeTone },
        reprojection: { value: this.motion.reprojection }, subject: { value: this.subject },
        blurAmount: this.blurAmount,
        skyRadiance: { value: null },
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

  render(scene: Scene, camera: PerspectiveCamera, enabled: boolean, mainView?: (active:boolean)=>void) {
    const renderer = this.renderer;
    // Materials streamed in later take the probe term before (or soon after) their first compile.
    // Often while the world streams in after a start or a teleport, rarely after.
    if (localProbeArmed() && this.probeSweep-- <= 0) { this.probeSweep = this.probeSweeps++ < 40 ? 8 : 60; adoptProbeMaterials(scene); }
    if (beforeWorld.size && !renderer.getRenderTarget()) for (const pass of beforeWorld) pass(renderer, scene);
    if (!enabled || renderer.getRenderTarget()) {
      if (!enabled) this.dispose();
      renderer.render(scene, camera);
      return;
    }

    this.aoStrength.value = lookControls.ao.value;
    const pass = this.pass ??= this.createPass();
    const target = this.target!;
    const occlusion = this.occlusionSamples > 0 && this.aoStrength.value > 0 && this.loadOcclusion();
    const mirror = this.wetMirror && this.wetness.value > .04;
    const material = pass.mesh.material, defines = material.defines;
    const radiance = this.replicaRadiance;
    if (('GTAO' in defines) !== occlusion || ('WET_SSR' in defines) !== mirror ||
        ('REPLICA_RADIANCE' in defines) !== !!radiance || ('MOTION_BLUR' in defines) !== !!this.shot) {
      if (occlusion) defines.GTAO = ''; else delete defines.GTAO;
      if (mirror) defines.WET_SSR = ''; else delete defines.WET_SSR;
      if (radiance) defines.REPLICA_RADIANCE = ''; else delete defines.REPLICA_RADIANCE;
      if (this.shot) defines.MOTION_BLUR = ''; else delete defines.MOTION_BLUR;
      material.needsUpdate = true;
    }
    const shot = this.shot;
    this.blurAmount.value = shot && this.motion.update(camera, shot.time, shot.cut) ? 1 : 0;
    if (shot) this.subject.set(shot.subject.x - camera.position.x, shot.subject.y - camera.position.y,
      shot.subject.z - camera.position.z, shot.radius);
    material.uniforms.skyRadiance.value = radiance ?? null;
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
    try { mainView?.(true); renderer.render(scene, camera); }
    finally { renderer.setRenderTarget(null); mainView?.(false); }

    // Keep the world pass in renderer.info for the frame's draw audit.
    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    try {
      if (occlusion) {
        material.uniforms.gtaoMap.value = this.occlusion!.render(target.depthTexture!, camera, width, height, this.occlusionSamples);
      }
      renderer.render(pass.scene, pass.camera);
    }
    finally { renderer.info.autoReset = autoReset; }
  }

  /** true once the GTAO pass exists; starts its import the first time it is asked for. */
  private loadOcclusion() {
    if (this.occlusion) return true;
    if (this.occlusionFailed) return false;
    this.occlusionLoad ??= import('./streetOcclusion').then(
      module => { this.occlusion = new module.GroundTruthOcclusion(this.renderer); },
      () => { this.occlusionFailed = true; },
    ).finally(() => { this.occlusionLoad = undefined; });
    return false;
  }

  dispose() {
    this.occlusion?.dispose();
    this.occlusion = undefined;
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
    const restore = () => {
      material.removeEventListener('dispose', release);
      const defines = (material as Material & { defines?: Record<string, unknown> }).defines;
      if (defines) {
        delete defines.USE_CSM;
        delete defines.CSM_CASCADES;
        delete defines.CSM_FADE;
      }
      material.onBeforeCompile = previousCompile;
      material.customProgramCacheKey = previousKey;
      material.needsUpdate = true;
    };
    const release = () => {
      restore();
      this.restore.delete(material);
      this.csm?.shaders.delete(material);
    };
    material.addEventListener('dispose', release);
    this.restore.set(material, restore);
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
