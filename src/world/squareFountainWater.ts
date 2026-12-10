import * as T from 'three'
import {squareSceneryMargin} from './squareDetails'
import {sunState} from '../core/sunState'
import {waterNormalMap} from './waterNormals'
import {realisticReflectionUniforms, syncWaterReflections, waterDetailBus, waterDetailChunk, waterSky, waterSkyChunk, waterDetailLevel, waterDetailOverride,
  type RealisticWaterUniforms, type WaterDetailLevel, type WaterDetailTier, type WaterReflectionProbe} from './waterSurfaces'

const centerZ = 2
const waterHeight = .628
/** Jets spray from the rim (r 3.41) inward and land on this ring. */
const landing = 1.66
const jetCount = 12
const jetParticles = 22
const mistPerJet = 2

const fountainVertex = `
  varying vec2 basin;
  varying vec3 world;
  #include <fog_pars_vertex>
  void main() {
    basin = position.xz;
    world = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`

/** Realistic fountain pool: same detail map and foam web as the lakes. */
const fountainFragment = `
  uniform float time, daylight;
  uniform vec3 sunDirection, sunColor;
  varying vec2 basin;
  varying vec3 world;
  ${waterDetailChunk}
  ${waterSkyChunk}
  #ifdef WATER_PROBE
    uniform samplerCube probeMap;
    uniform float probeFlip, probeLod, probeWeight;
  #endif
  #include <fog_pars_fragment>
  void main() {
    float r = length(basin);
    vec2 outward = basin / max(r, .001);
    vec3 eye = cameraPosition - world;
    float range = length(eye);
    vec3 incident = eye / range;
    float sunUp = smoothstep(-.035,.07,sunDirection.y);
    // Fine chop from the falling jets, rings running out from the landing
    // ring, and drop impacts right where the jets hit.
    vec2 slope = detailLayers(world.xz*2.4, time*1.7)*.55;
    float d = r - ${landing.toFixed(2)};
    float rings = sin(abs(d)*15.0 - time*7.2) * exp(-abs(d)*1.1);
    slope += outward * sign(d) * rings * .085 * smoothstep(3.54,3.1,r);
    float splash = 1.0 - smoothstep(.0,.42,abs(d));
    slope += rainRings(world.xz*1.6, time*2.6, splash*1.3 + .25);
    slope += outward * sin(r*26.0 - time*9.0) * .03 * smoothstep(3.0,3.45,r);
    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
    float fresnel = schlick(max(dot(normal, incident), 0.0));
    float roughness = clamp(.04 + range*.0008, .04, .3);
    vec3 ray = reflect(-incident, normal);
    ray.y = abs(ray.y);
    vec3 reflection = reflectedSky(ray, roughness);
    #ifdef WATER_PROBE
      reflection = mix(reflection, textureLod(probeMap, vec3(probeFlip*ray.x, ray.yz), roughness*probeLod).rgb, probeWeight);
    #endif
    // Weathered stone floor (algae-darkened) under ~0.5 m of water, with caustics.
    float column = .38 + .2 * (1.0 - smoothstep(1.2, 3.4, r));
    vec2 cuv = world.xz * .62 + slope * .8;
    float webA = detailWeb(cuv + vec2(time*.05, -time*.03));
    float webB = detailWeb(rotate2(cuv, .6, .8) * 1.37 - vec2(time*.04, time*.055));
    float caustic = pow(max(webA*webB*2.6, 0.0), 1.5) * sunUp * daylight;
    vec2 tile = fract(world.xz * 1.6 + slope * .3);
    float grout = mix(.55, 1.0, smoothstep(.02, .06, min(min(tile.x, 1.0-tile.x), min(tile.y, 1.0-tile.y))));
    vec3 floorColor = mix(vec3(.21,.24,.21), vec3(.13,.16,.13), detailWeb(world.xz * .37)) * grout * (.05 + .95*daylight*daylight) * (1.0 + caustic*1.3);
    float path = column / max(incident.y, .08);
    vec3 seen = exp(-vec3(1.4,.48,.46) * path);
    vec3 waterTone = floorColor * seen + vec3(.016,.070,.064) * (.04 + 2.8*daylight*daylight) * (1.0 - seen);
    vec3 rgb = mix(waterTone, reflection, fresnel);
    float webF = detailWeb(world.xz*1.3 + vec2(time*.09, -time*.07) + slope);
    float foam = splash * smoothstep(.3, .85, webF + splash*.35) * .9;
    foam += smoothstep(3.36, 3.54, r) * smoothstep(.35, .8, webF) * .45;
    rgb = mix(rgb, vec3(.82,.88,.88) * (.06 + .78*daylight), clamp(foam, 0.0, 1.0));
    float sharp = clamp(.07 + range*.0005, .07, .2);
    vec3 glint = sunColor * glintLobe(normal, incident, sunDirection, sharp) * sunUp * daylight * 2.0;
    rgb += min(glint, vec3(16.0));
    gl_FragColor = vec4(rgb, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`

/** Soft instanced spray: streak sprites along each jet's arc plus landing mist. */
function jetGeometry() {
  const plane = new T.PlaneGeometry(1, 1)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('uv', plane.getAttribute('uv'))
  const total = jetCount * (jetParticles + mistPerJet)
  const jets = new Float32Array(total * 4), kinds = new Float32Array(total)
  let n = 0
  for (let i = 0; i < jetCount; i++) {
    const yaw = i / jetCount * Math.PI * 2
    const span = i % 2 ? 1.6 : 1.92, arch = i % 2 ? 2.90 : 3.80
    for (let j = 0; j < jetParticles + mistPerJet; j++, n++) {
      jets.set([yaw, span, arch, (j / jetParticles + Math.sin(i * 12.9898 + j * 78.233) * .013 + 1) % 1], n * 4)
      kinds[n] = j < jetParticles ? 0 : 1 + (j - jetParticles) * .37 + i * .11
    }
  }
  geometry.setAttribute('jet', new T.InstancedBufferAttribute(jets, 4))
  geometry.setAttribute('spray', new T.InstancedBufferAttribute(kinds, 1))
  geometry.instanceCount = total
  plane.dispose()
  return geometry
}

function jetMaterial() {
  return new T.ShaderMaterial({
    uniforms: {time: {value: 0}, light: {value: 1}, center: {value: new T.Vector3(0, waterHeight, centerZ)}},
    transparent: true, depthWrite: false, forceSinglePass: true, side: T.DoubleSide,
    vertexShader: `
      attribute vec4 jet;
      attribute float spray;
      uniform float time;
      uniform vec3 center;
      varying vec2 sprite;
      varying float fade;
      void main() {
        float s = sin(jet.x), c = cos(jet.x);
        sprite = uv - .5;
        vec3 view;
        vec3 point;
        vec3 along;
        vec3 side;
        float streak, width;
        if (spray < .5) {
          float at = fract(time * .62 + jet.w);
          float radius = 3.41 - jet.y * at;
          point = center + vec3(radius * s, .08 * (1.0 - at) + jet.z * at * (1.0 - at), radius * c);
          along = normalize(vec3(-jet.y * s, -.08 + jet.z * (1.0 - 2.0 * at), -jet.y * c));
          view = normalize(cameraPosition - point);
          side = normalize(cross(along, view));
          // Coherent near the nozzle, breaking up and widening as it falls.
          streak = .30 + .12 * at;
          width = .028 + .07 * at * at;
          fade = smoothstep(0.0, .05, at) * (1.0 - smoothstep(.9, 1.0, at)) * (.5 + .25 * (1.0 - at));
        } else {
          float age = fract(time * .9 + spray * 1.7);
          float radius = 3.41 - jet.y + (fract(spray * 7.31) - .5) * .22;
          point = center + vec3(radius * s, .05 + age * .32, radius * c);
          view = normalize(cameraPosition - point);
          side = normalize(cross(vec3(0.0, 1.0, 0.0), view));
          along = normalize(cross(view, side));
          streak = width = .22 + age * .42;
          fade = (1.0 - age) * age * 1.1;
        }
        vec3 corner = point + along * position.y * streak + side * position.x * width;
        gl_Position = projectionMatrix * viewMatrix * vec4(corner, 1.0);
      }`,
    fragmentShader: `
      uniform float light;
      varying vec2 sprite;
      varying float fade;
      void main() {
        float body = exp(-sprite.x * sprite.x * 14.0) * (1.0 - smoothstep(.25, .5, abs(sprite.y)));
        float alpha = body * fade * .62;
        if (alpha < .004) discard;
        gl_FragColor = vec4(vec3(.86, .93, .95) * light, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** One animated disc and one shared line buffer for the square fountain. */
export class SquareFountainWater {
  private readonly water: T.Mesh<T.CircleGeometry, T.ShaderMaterial | T.MeshLambertMaterial>
  private readonly streams: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>
  private readonly shipped: T.ShaderMaterial | T.MeshLambertMaterial
  private realistic: T.ShaderMaterial | undefined
  private jets: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial> | undefined
  private readonly reflections: RealisticWaterUniforms = realisticReflectionUniforms()
  private readonly urlDetail = waterDetailOverride()
  private requested: WaterDetailLevel
  private probe: WaterReflectionProbe | null
  private readonly unlisten: () => void

  constructor(private readonly scene: T.Scene, private readonly software: boolean) {
    const geometry = new T.CircleGeometry(3.54, 40).rotateX(-Math.PI / 2)
    const material = software ? new T.MeshLambertMaterial({color: 0x426b70}) : new T.ShaderMaterial({
      uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {time: {value: 0}, light: {value: 1}}]),
      fog: true,
      vertexShader: `
        varying vec2 basin;
        #include <fog_pars_vertex>
        void main() {
          basin = position.xz;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float time;
        uniform float light;
        varying vec2 basin;
        #include <fog_pars_fragment>
        void main() {
          float r = length(basin);
          float ripples = (sin(r * 13.2 - time * 3.8) + .58 * sin(dot(basin,vec2(6.9,4.1)) + time * 1.2)) * .27 + .50;
          float rim = smoothstep(3.04,3.53,r);
          float spray = 1.0 - smoothstep(.12,.54,abs(r - 1.7));
          vec3 depth = mix(vec3(.028,.091,.102), vec3(.067,.151,.143), rim);
          float foam = smoothstep(.79,1.0,ripples) * (.08 + .27 * spray + .13 * rim);
          gl_FragColor = vec4((depth * (.83 + ripples * .26) + foam * vec3(.39,.52,.55)) * light, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    this.water = new T.Mesh(geometry, material)
    this.water.name = 'Bentonville Square / fountain ripples'
    this.water.position.set(0, waterHeight, centerZ)
    const arcs = software ? 10 : 12, segments = software ? 5 : 9
    const points = new Float32Array(arcs * segments * 6)
    const colors = new Float32Array(points.length)
    const tints = new T.Color(0xd3e9e3)
    let offset = 0
    for (let i = 0; i < arcs; i++) {
      const yaw = i / arcs * Math.PI * 2
      const sin = Math.sin(yaw), cos = Math.cos(yaw)
      const span = i % 2 ? 1.6 : 1.92
      const arch = i % 2 ? 2.90 : 3.80
      for (let j = 0; j < segments; j++) {
        for (const at of [j / segments, (j + 1) / segments]) {
          const radius = 3.41 - span * at
          const tint = .60 + .30 * 4 * at * (1 - at)
          colors[offset] = tints.r * tint
          colors[offset + 1] = tints.g * tint
          colors[offset + 2] = tints.b * tint
          points[offset++] = radius * sin
          points[offset++] = waterHeight + .08 * (1 - at) + arch * at * (1 - at)
          points[offset++] = centerZ + radius * cos
        }
      }
    }
    const lines = new T.BufferGeometry()
    lines.setAttribute('position', new T.BufferAttribute(points, 3))
    lines.setAttribute('color', new T.BufferAttribute(colors, 3))
    this.streams = new T.LineSegments(lines, new T.LineBasicMaterial({vertexColors: true, transparent: true, opacity: .61, depthWrite: false}))
    this.streams.name = 'Bentonville Square / fountain jets'
    scene.add(this.water, this.streams)
    this.shipped = material
    this.requested = waterDetailBus.level
    this.probe = waterDetailBus.probe
    this.unlisten = waterDetailBus.listen((level, probe) => { this.requested = level; this.probe = probe })
  }

  /**
   * Same tiers as RegionalWaterView.setDetail. Medium and up: realistic pool
   * with the lake detail map, foam and sky reflection; High adds the probe;
   * High and Ultra replace the line jets with soft instanced spray. Software
   * keeps the shipped look. `?water=` overrides the tier.
   */
  setDetail(tier: WaterDetailTier, probe: WaterReflectionProbe | null = null) {
    this.requested = waterDetailLevel(tier)
    this.probe = probe
  }

  get detail(): WaterDetailLevel { return this.software ? 0 : this.urlDetail ?? this.requested }

  dispose() {
    this.unlisten()
    this.realistic?.dispose()
    this.jets?.geometry.dispose()
    this.jets?.material.dispose()
  }

  private realisticMaterial() {
    return this.realistic ??= new T.ShaderMaterial({
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog), time: {value: 0}, daylight: {value: 1},
        sunDirection: sunState.direction, sunColor: sunState.color, detail: {value: waterNormalMap().texture},
        ...this.reflections,
      },
      defines: {},
      fog: true,
      vertexShader: fountainVertex,
      fragmentShader: fountainFragment,
      name: 'Bentonville Square / realistic fountain pool',
    })
  }

  update(x: number, z: number, reach: number, night: number, time: number) {
    const distance = x * x + (z - centerZ) ** 2
    this.water.visible = reach > 3 && distance < (reach + squareSceneryMargin) ** 2
    this.streams.visible = reach > 3 && distance < Math.min(reach, 96) ** 2
    const level = this.detail
    if (level > 0 && this.water.visible) {
      const material = this.realisticMaterial()
      this.water.material = material
      waterSky.update(this.scene)
      syncWaterReflections(material, this.scene.environment, level >= 2 ? this.probe?.texture ?? null : null, null)
      this.reflections.probeWeight.value = this.probe?.weight ?? 1
      material.uniforms.time.value = time
      material.uniforms.daylight.value = 1 - night * .81
    } else this.water.material = this.shipped
    const spray = level >= 2 && this.streams.visible
    if (spray) {
      if (!this.jets) {
        this.jets = new T.Mesh(jetGeometry(), jetMaterial())
        this.jets.name = 'Bentonville Square / fountain spray'
        this.jets.frustumCulled = false
        this.jets.renderOrder = 12
        this.scene.add(this.jets)
      }
      this.jets.material.uniforms.time.value = time
      this.jets.material.uniforms.light.value = .2 + .8 * (1 - night * .81)
      this.streams.visible = false
    }
    if (this.jets) this.jets.visible = spray
    if (this.streams.visible) this.streams.material.opacity = .64 - night * .23
    if (level > 0) return
    if (this.water.visible && this.water.material instanceof T.ShaderMaterial) {
      this.water.material.uniforms.time.value = time
      this.water.material.uniforms.light.value = 1 - night * .56
    }
  }
}
