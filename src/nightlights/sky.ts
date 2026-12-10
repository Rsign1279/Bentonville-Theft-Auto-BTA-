// Round three, Package B: the night and fair-weather layer over the painted sky.
// One far-plane dome drawn after the sky: stars that twinkle only above the
// horizon haze, a moon disc with its phase where the game's moon sits (opposite
// the sun), a warm glow dome over town at night and summer cumulus by day with
// sunlit edges at golden hour. Procedural, no textures.
import * as T from 'three';

const vertexShader=/* glsl */`
  varying vec3 ray;
  void main() {
    ray = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }`;

const fragmentShader=/* glsl */`
  uniform vec3 sunDir, sunColor, horizon, townDir;
  uniform float night, day, golden, wet, time, moonPhase, starStrength, cloudStrength, townGlow, drift, moonRadius;
  varying vec3 ray;

  float hash13(vec3 p) {
    p = fract(p * .1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0., a = .5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; }
    return v;
  }

  // Stars on a 3D cell grid over the unit sphere: one candidate per cell, kept
  // well inside its cell, anti-aliased by the screen footprint of the grid.
  vec3 stars(vec3 dir) {
    vec3 total = vec3(0.);
    for (int layer = 0; layer < 2; layer++) {
      float density = layer == 0 ? 150. : 320.;
      vec3 p = dir * density;
      vec3 cell = floor(p);
      float h = hash13(cell + float(layer) * 71.);
      float keep = layer == 0 ? .007 : .0035;
      if (h > keep) continue;
      vec3 jitter = vec3(hash13(cell + 3.1), hash13(cell + 7.7), hash13(cell + 1.3));
      vec3 star = cell + .3 + .4 * jitter;
      float pixel = max(length(fwidth(p)), 1e-4);
      float d = length(p - star - dir * dot(p - star, dir));
      float spot = 1. - smoothstep(.0, 1.15 * pixel, d);
      float magnitude = pow(h / keep, 2.2);
      float bright = (layer == 0 ? 1.1 : .42) * (1. - magnitude * .8);
      float twinkle = .72 + .28 * sin(time * (1.3 + 3.1 * jitter.x) + jitter.y * 40.);
      vec3 hue = mix(vec3(.78, .86, 1.), vec3(1., .9, .76), jitter.z);
      total += hue * spot * bright * twinkle;
    }
    return total;
  }

  void main() {
    vec3 dir = normalize(ray);
    float e = dir.y;
    vec3 color = vec3(0.);
    float alpha = 0.;

    // Light dome over town: a low warm band, strongest toward downtown.
    float lowSky = exp(-max(e, 0.) / .075) * smoothstep(-.06, .02, e);
    vec2 across = normalize(dir.xz + 1e-5);
    float toward = mix(1., .25 + .75 * pow(max(0., dot(across, townDir.xy)), 2.), townDir.z);
    color += vec3(.62, .40, .25) * lowSky * toward * townGlow * night;

    // Stars above the haze line (the painted ridges reach about 11 degrees).
    float clearSky = smoothstep(.17, .36, e) * starStrength * night * night * (1. - wet);
    if (clearSky > .001) color += stars(dir) * clearSky * (1. - .55 * exp(-max(e, 0.) / .12));

    // Moon opposite the sun, as the base sky has it, drawn larger with its phase.
    vec3 moonDir = -sunDir;
    float moonVisible = smoothstep(.12, .55, night) * smoothstep(-.02, .03, moonDir.y) * (1. - .85 * wet);
    if (moonVisible > .001) {
      vec3 right = normalize(cross(vec3(0., 1., 0.), moonDir) + vec3(1e-4, 0., 0.));
      vec3 up = cross(moonDir, right);
      float facing = dot(dir, moonDir);
      vec2 disc = vec2(dot(dir, right), dot(dir, up)) / moonRadius;
      float r2 = dot(disc, disc);
      if (facing > 0.) {
        float edgeWidth = max(fwidth(r2), .02);
        float inside = 1. - smoothstep(1. - edgeWidth, 1., r2);
        if (inside > 0.) {
          vec3 n = vec3(disc, sqrt(max(0., 1. - r2)));
          float phaseAngle = moonPhase * 6.2831853;
          vec3 light = vec3(sin(phaseAngle), 0., -cos(phaseAngle));
          float lit = smoothstep(-.06, .08, dot(n, light));
          float maria = fbm(disc * 2.6 + 4.) ;
          float albedo = .92 - .34 * smoothstep(.42, .7, maria);
          vec3 moon = vec3(1., .97, .9) * (lit * albedo * (.82 + .18 * n.z) + .035);
          color = mix(color, moon * 1.6, inside * moonVisible);
          alpha = max(alpha, inside * moonVisible);
        }
        float glowAngle = sqrt(max(0., 2. * (1. - facing)));
        float litShare = .5 - .5 * cos(moonPhase * 6.2831853);
        color += vec3(.55, .62, .74) * exp(-glowAngle / .05) * .16 * litShare * moonVisible * (1. - inside * moonVisible);
      }
    }

    // Fair-weather cumulus on a cloud deck, fading into the horizon band the base sky paints.
    float deck = smoothstep(.05, .2, e) * cloudStrength * (1. - .8 * wet);
    if (deck > .001) {
      vec2 p = dir.xz / max(e, .05) * .62 + vec2(drift, drift * .37);
      float base = fbm(p);
      float shape = smoothstep(.52, .78, base + .12 * fbm(p * 3.1 + 5.));
      if (shape > .001) {
        vec2 toSun = normalize(sunDir.xz + 1e-4) * .09;
        float ahead = fbm(p + toSun);
        float lit = clamp((base - ahead) * 7. + .45, 0., 1.);
        float rim = smoothstep(.0, .35, 1. - shape) * lit;
        vec3 shadeDay = mix(horizon * .78, vec3(.74, .79, .86), .45);
        vec3 brightDay = mix(vec3(1.), sunColor, .45 + .4 * golden) * 1.15;
        vec3 cloud = mix(shadeDay, brightDay, lit * .85);
        // At night: dark vapour, faintly warm underneath from the town and cool on top from the moon.
        vec3 nightCloud = horizon * .45 + vec3(.05, .032, .02) * townGlow * 2. + vec3(.012, .016, .024) * lit;
        cloud = mix(cloud, nightCloud, night);
        cloud += sunColor * rim * (.25 + .9 * golden) * day;
        cloud = mix(cloud, horizon, smoothstep(.3, .06, e) * .6);
        float cover = shape * deck * (.55 + .45 * day);
        color = mix(color, cloud, cover);
        alpha = alpha + cover * (1. - alpha);
      }
    }
    // Premultiplied: additive light (stars, glows) carries no alpha, moon and clouds cover.
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`;

export type SkyLayer=ReturnType<typeof createSkyLayer>;

export function createSkyLayer(){
  const uniforms={
    sunDir:{value:new T.Vector3(0,1,0)},sunColor:{value:new T.Color(1,1,1)},horizon:{value:new T.Color(.7,.75,.8)},
    townDir:{value:new T.Vector3(0,1,0)},
    night:{value:0},day:{value:1},golden:{value:0},wet:{value:0},time:{value:0},moonPhase:{value:.62},
    starStrength:{value:1},cloudStrength:{value:1},townGlow:{value:.12},drift:{value:0},moonRadius:{value:.017},
  };
  const material=new T.ShaderMaterial({name:'Night and cumulus sky layer',uniforms,vertexShader,fragmentShader,
    side:T.BackSide,transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,
    blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation,toneMapped:false,fog:false});
  const mesh=new T.Mesh(new T.SphereGeometry(1,32,16),material);
  mesh.name='Stars, moon, town glow and cumulus';
  mesh.frustumCulled=false;
  mesh.renderOrder=9001;
  return {mesh,uniforms};
}
