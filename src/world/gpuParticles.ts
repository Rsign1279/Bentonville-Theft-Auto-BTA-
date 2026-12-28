// GPU particles: tire smoke, spray, exhaust, sparks, embers, fire and crash smoke.
// One instanced draw call with premultiplied blending, so glowing and smoky
// sprites share it. The CPU writes a particle once, when it is born; motion,
// growth, curl and fading are all computed in the vertex shader.
import {
  Color, CustomBlending, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial,
  UniformsLib, UniformsUtils, type Scene,
} from 'three'

export const particleKinds = {smoke: 0, spray: 1, spark: 2, ember: 3, fire: 4, chip: 5, flash: 6} as const
export type ParticleKind = keyof typeof particleKinds

/** Live particle ceiling by realism tier. Low and software get none. */
export const particleCapacity = [0, 384, 768, 1280] as const

const STRIDE = 16

export type Particle = {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  /** Seconds. */
  life: number
  /** Diameter in metres at birth and at death. */
  size: number; grow: number
  /** Ground height under the sprite; sparks rest on it and smoke softens into it. */
  floor: number
  /** Smoke albedo, 0 (soot) to 1 (white). */
  shade?: number
  opacity?: number
}

const vertexShader = /* glsl */ `
  attribute vec4 birth, motion, shape, look;
  uniform float time;
  varying float shade;
  varying vec2 corner;
  varying vec4 data;
  varying float height;
  #include <common>
  #include <fog_pars_vertex>

  void main() {
    float age = time - birth.w, life = motion.w;
    float t = age / max(life, .001);
    // Unborn and dead slots collapse outside the view.
    if (life <= 0. || t < 0. || t >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float kind = shape.z, seed = look.x;
    bool streak = kind > 1.5 && kind < 2.5;
    bool heavy = streak || (kind > 4.5 && kind < 5.5);
    // Closed-form motion with drag, then gravity or buoyancy.
    float drag = heavy ? .7 : (kind < 1.5 ? 2.1 : 1.5);
    float travel = (1. - exp(-drag * age)) / drag;
    vec3 p = birth.xyz + motion.xyz * travel;
    vec3 velocity = motion.xyz * exp(-drag * age);
    if (heavy) {
      p.y -= 4.9 * age * age;
      velocity.y -= 9.8 * age;
      if (p.y < shape.w + .03) { p.y = shape.w + .03; velocity *= .2; }
    } else {
      // Warm gas rises; spray falls back. Curl grows as the plume ages.
      p.y += (kind > .5 && kind < 1.5 ? -1.6 : (kind > 5.5 ? 0. : .55)) * age * age * .5 + (kind < .5 ? .25 * age : 0.);
      float roll = age * 1.7 + seed * 6.283;
      p.xz += vec2(sin(roll + p.y * 1.3), cos(roll * .83 + p.y)) * age * (kind < .5 ? .28 : .14);
    }
    float size = mix(shape.x, shape.y, 1. - (1. - t) * (1. - t));
    vec4 mvPosition = viewMatrix * vec4(p, 1.);
    vec2 offset = position.xy;
    if (streak) {
      // Sparks stretch along their flight.
      vec3 along = mat3(viewMatrix) * velocity;
      vec2 axis = along.xy / max(length(along.xy), .001);
      offset = axis * position.x * (size + min(.5, length(along.xy) * .035)) + vec2(-axis.y, axis.x) * position.y * size;
    } else {
      float spin = seed * 6.283 + age * (seed - .5) * 1.6;
      float c = cos(spin), s = sin(spin);
      // Flames stand upright and tall; everything else tumbles.
      offset = kind > 3.5 && kind < 4.5 ? offset * vec2(.85, 1.5) * size : mat2(c, s, -s, c) * offset * size;
    }
    mvPosition.xy += offset;
    height = p.y - shape.w + (offset.y);
    corner = position.xy * 2.;
    data = vec4(t, kind, seed, look.y);
    shade = look.z;
    // Never let a puff fill the lens.
    data.w *= smoothstep(.8, 2.6, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`

const fragmentShader = /* glsl */ `
  uniform vec3 light;
  varying float shade;
  varying vec2 corner;
  varying vec4 data;
  varying float height;
  #include <common>
  #include <fog_pars_fragment>

  float grain(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)),
      dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453);
    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
  }

  void main() {
    float t = data.x, kind = data.y, seed = data.z;
    float r = dot(corner, corner);
    if (r >= 1.) discard;
    float alpha, glow = 0.;
    vec3 color;
    if (kind < 1.5) {
      // Smoke and spray: a ragged puff that breaks up as it thins.
      float lumps = grain(corner * 2.3 + seed * 37.) * .65 + grain(corner * 5.1 - seed * 19.) * .35;
      alpha = smoothstep(0., .75, (1. - r) * (.55 + lumps) - t * .34);
      alpha *= smoothstep(0., .08, t) * (1. - t);
      // Lit like the air around it, a little brighter on top.
      color = vec3(shade) * light * (1.05 + .22 * corner.y + .2 * (lumps - .5));
    } else if (kind < 3.5) {
      // Sparks and embers: white-hot, cooling to orange then red.
      color = mix(vec3(1.5, 1.05, .55), vec3(.95, .2, .03), smoothstep(.1, .9, t));
      alpha = (1. - r) * (1. - t * t);
      if (kind > 2.5) alpha *= .65 + .35 * sin(seed * 40. + t * 31.);
      glow = 1.;
    } else if (kind < 4.5) {
      // Fire: a warm emissive core that burns out into dark smoke.
      vec2 lick = corner * vec2(3.2, 2.1) + seed * 23. + vec2(0., -t * 4.);
      float lumps = grain(lick) * .65 + grain(lick * 2.3) * .35;
      // Torn tongues: the noise eats further in toward the top.
      float body = 1. - r - (1. - lumps) * (.9 + .5 * corner.y) - t * .2;
      alpha = smoothstep(-.05, .3, body) * (1. - smoothstep(.55, 1., t));
      glow = 1. - smoothstep(.12, .5, t);
      vec3 flame = mix(vec3(.9, .24, .03), vec3(1.35, .88, .32), smoothstep(.05, .45, body) * (1. - t));
      color = mix(vec3(.05) * light + vec3(.012), flame, glow);
      glow *= .72;
    } else if (kind < 5.5) {
      alpha = step(r, .55) * min(1., (1. - t) * 3.);
      color = vec3(.035) * light * (1. + seed);
    } else {
      // A short flash of light at the point of impact.
      alpha = (1. - r) * (1. - r) * (1. - t);
      color = vec3(1.3, .9, .48);
      glow = 1.;
    }
    alpha *= data.w * smoothstep(-.05, .22, height);
    if (alpha <= .004) discard;
    gl_FragColor = vec4(color, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef USE_FOG
      // Aerial perspective: smoke takes the air's colour, glow only dims.
      float clearness = 1. - smoothstep(fogNear, fogFar, vFogDepth);
      clearness *= exp(-max(vFogDepth - 60., 0.) * .00066 * smoothstep(100., 300., fogFar));
      gl_FragColor.rgb = mix(fogColor * (1. - glow), gl_FragColor.rgb, clearness);
    #endif
    // Premultiplied: glow adds light, smoke covers what is behind it.
    gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * (1. - glow));
  }`

export class GpuParticles {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private readonly data: Float32Array
  private readonly buffer: InstancedInterleavedBuffer
  private head = 0
  private used = 0
  private lastDeath = -1
  private dirtyFrom = 0
  private dirtyCount = 0
  private seed = 1
  private shown = true
  time = 0

  constructor(private readonly scene: Scene, readonly capacity: number) {
    this.data = new Float32Array(capacity * STRIDE)
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE)
    this.buffer.setUsage(DynamicDrawUsage)
    const quad = new PlaneGeometry(1, 1)
    const geometry = new InstancedBufferGeometry()
    geometry.index = quad.index
    geometry.setAttribute('position', quad.getAttribute('position'))
    ;['birth', 'motion', 'shape', 'look'].forEach((name, i) =>
      geometry.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, i * 4)))
    geometry.instanceCount = 0
    const material = new ShaderMaterial({
      name: 'GPU particles', vertexShader, fragmentShader, fog: true,
      uniforms: UniformsUtils.merge([UniformsLib.fog, {
        time: {value: 0}, light: {value: new Color(1, 1, 1)},
      }]),
      transparent: true, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    })
    this.mesh = new Mesh(geometry, material)
    this.mesh.name = 'gpu-particles'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 9100
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  /** Writes one particle into the ring; the oldest slot is reused when full. */
  emit(kind: ParticleKind, p: Particle) {
    const at = this.head * STRIDE, d = this.data, code = particleKinds[kind]
    d[at] = p.x; d[at + 1] = p.y; d[at + 2] = p.z; d[at + 3] = this.time
    d[at + 4] = p.vx; d[at + 5] = p.vy; d[at + 6] = p.vz; d[at + 7] = p.life
    d[at + 8] = p.size; d[at + 9] = p.grow; d[at + 10] = code; d[at + 11] = p.floor
    d[at + 12] = this.random(); d[at + 13] = p.opacity ?? 1; d[at + 14] = p.shade ?? .5
    if (!this.dirtyCount) this.dirtyFrom = this.head
    this.dirtyCount = Math.min(this.capacity, this.dirtyCount + 1)
    this.head = (this.head + 1) % this.capacity
    this.used = Math.min(this.capacity, this.used + 1)
    this.lastDeath = Math.max(this.lastDeath, this.time + p.life)
  }

  /** Uploads new births and hides the draw call once everything has died. */
  update(time: number, light: Color) {
    this.time = time
    const uniforms = this.mesh.material.uniforms
    uniforms.time.value = time
    uniforms.light.value.copy(light)
    if (this.dirtyCount) {
      this.buffer.clearUpdateRanges()
      const tail = Math.min(this.dirtyCount, this.capacity - this.dirtyFrom)
      this.buffer.addUpdateRange(this.dirtyFrom * STRIDE, tail * STRIDE)
      if (this.dirtyCount > tail) this.buffer.addUpdateRange(0, (this.dirtyCount - tail) * STRIDE)
      this.buffer.needsUpdate = true
      this.dirtyCount = 0
    }
    this.mesh.geometry.instanceCount = this.used
    this.mesh.visible = this.shown && time < this.lastDeath
  }

  setVisible(visible: boolean) {
    this.shown = visible
    this.mesh.visible = visible && this.time < this.lastDeath
  }

  dispose() {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
