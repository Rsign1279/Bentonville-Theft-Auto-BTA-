import * as T from 'three'
import {waterBedObstacles, waterBottom, waterMargin, type WaterBody} from '../systems/waterBodies'
import {sunState} from '../core/sunState'
import {waterNormalMap} from './waterNormals'

const TAU = Math.PI * 2

type ShapeBuffers = { xyz: number[]; data: number[]; tint: number[]; indices: number[] }
function freshBuffers(): ShapeBuffers { return {xyz: [], data: [], tint: [], indices: []} }

export function waterMeshOrigin(body: WaterBody) {
  const shape = body.shape
  return shape.kind === 'sampled' ? {x:0,z:0} : shape.kind === 'ribbon' ? shape.points[0] : shape
}

function vertex(buffer: ShapeBuffers, body: WaterBody, x: number, y: number, z: number, tint?: T.Color) {
  const origin = waterMeshOrigin(body)
  x += origin.x
  z += origin.z
  const index = buffer.xyz.length / 3
  buffer.xyz.push(x - origin.x, y, z - origin.z)
  buffer.data.push(Math.max(0, waterMargin(body, x, z)), body.surface - waterBottom(body, x, z))
  buffer.tint.push(tint?.r ?? 0, tint?.g ?? 0, tint?.b ?? 0, tint ? 1 : 0)
  return index
}

function ellipse(buffer: ShapeBuffers, body: WaterBody, floor: boolean, rings: number, radials: number,
  profile?: readonly number[]) {
  const shape = body.shape
  if (shape.kind !== 'ellipse') return
  vertex(buffer, body, 0, floor ? waterBottom(body, shape.x, shape.z) : body.surface, 0)
  const count = floor ? rings + 1 : rings
  for (let ring = 1; ring <= count; ring++) {
    const rim = ring > rings, radius = rim ? 1.008 : profile?.[ring - 1] ?? ring / rings
    for (let i = 0; i < radials; i++) {
      const angle = TAU * i / radials
      const x = radius * shape.radiusX * Math.cos(angle), z = radius * shape.radiusZ * Math.sin(angle)
      vertex(buffer, body, x, floor ? rim ? -.16 : waterBottom(body, x + shape.x, z + shape.z) : body.surface, z)
      const start = 1 + (ring - 1) * radials
      const current = start + i, next = start + (i + 1) % radials
      if (ring === 1) buffer.indices.push(0, next, current)
      else buffer.indices.push(current, next - radials, next, current, current - radials, next - radials)
    }
  }
}

function rectangle(buffer: ShapeBuffers, body: WaterBody, floor: boolean) {
  const shape = body.shape
  if (shape.kind !== 'rect') return
  const {halfWidth: w, halfDepth: d, x: centerX, z: centerZ} = shape
  const grid = floor ? 8 : 2
  const zSteps = floor ? 10 : 2
  const at = (x: number, z: number) => waterBottom(body, x + centerX, z + centerZ)
  for (let row = 0; row <= zSteps; row++) for (let col = 0; col <= grid; col++) {
    const x = w * (2 * col / grid - 1), z = d * (2 * row / zSteps - 1)
    const index = vertex(buffer, body, x, floor ? at(x, z) : body.surface, z)
    if (row > 0 && col > 0) {
      const prevRow = index - grid - 1
      buffer.indices.push(index, prevRow, prevRow - 1, index, prevRow - 1, index - 1)
    }
  }
  if (!floor) return
  const corners = [[-w, -d], [w, -d], [w, d], [-w, d]]
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4]
    const a = vertex(buffer, body, ax, at(ax, az), az), b = vertex(buffer, body, bx, at(bx, bz), bz)
    const c = vertex(buffer, body, bx, body.surface + .025, bz), e = vertex(buffer, body, ax, body.surface + .025, az)
    buffer.indices.push(a, c, b, a, e, c)
  }
}

function ribbon(buffer: ShapeBuffers, body: WaterBody, floor: boolean) {
  const shape = body.shape
  if (shape.kind !== 'ribbon') return
  const {points, banks} = shape
  const origin = waterMeshOrigin(body)
  const subdivisions = floor ? 6 : 4
  for (let i = 0; i < points.length; i++) {
    const a = banks[i], b = banks[banks.length - 1 - i]
    for (let j = 0; j <= subdivisions; j++) {
      const t = j / subdivisions
      const x = T.MathUtils.lerp(a.x, b.x, t), z = T.MathUtils.lerp(a.z, b.z, t)
      const y = floor ? waterBottom(body, x, z) : body.surface
      const index = vertex(buffer, body, x - origin.x, y, z - origin.z)
      if (i > 0 && j > 0) {
        const previous = index - subdivisions - 1
        buffer.indices.push(index, previous - 1, previous, index, index - 1, previous - 1)
      }
    }
  }
}

function copyGeometry(buffer: ShapeBuffers, body: WaterBody, source: T.BufferGeometry, matrix: T.Matrix4, tint: T.Color) {
  const positions = source.getAttribute('position')
  const start = buffer.xyz.length / 3
  const point = new T.Vector3()
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(matrix)
    vertex(buffer, body, point.x, point.y, point.z, tint)
  }
  if (source.index) for (let i = 0; i < source.index.count; i++) buffer.indices.push(start + source.index.getX(i))
  else for (let i = 0; i < positions.count; i++) buffer.indices.push(start + i)
}

function streambed(buffer: ShapeBuffers, body: WaterBody, software: boolean) {
  if (body.shape.kind === 'rect') return
  const origin = waterMeshOrigin(body)
  const transform = new T.Object3D()
  const rock = new T.IcosahedronGeometry(.5, 0)
  const log = new T.CylinderGeometry(.48, .57, 1, software ? 5 : 7).rotateX(Math.PI / 2)
  const plant = new T.BufferGeometry()
  plant.setAttribute('position', new T.Float32BufferAttribute([
    -.10, 0, 0, .10, 0, 0, -.03, .42, .07, .10, 0, 0, .12, .43, .13, -.03, .42, .07,
    -.03, .42, .07, .12, .43, .13, .28, .91, .18,
  ], 3))
  const stone = new T.Color(0x77766a), bark = new T.Color(0x78573a), grass = new T.Color(0x577344)
  for (const object of (body.id==='replicaWater'?[]:waterBedObstacles[body.id]) ?? []) {
    transform.position.set(object.x - origin.x, (object.bottom + object.top) / 2, object.z - origin.z)
    transform.scale.set(object.w, object.top - object.bottom, object.d)
    transform.rotation.set(0, 0, 0)
    transform.updateMatrix()
    copyGeometry(buffer, body, object.kind === 'rock' ? rock : log, transform.matrix, object.kind === 'rock' ? stone : bark)
  }
  const patches = body.id === 'northLake' ? [
    [-426, -1327], [-407, -1327], [-432, -1350], [-402, -1345], [-445, -1362], [-394, -1370],
  ] : body.id === 'museumPond' ? [
    [309, -648], [283, -653], [256, -663], [355, -650], [416, -674],
  ] : [
    [-1052, 1021], [-1080, 1042], [-1117, 1058], [-1135, 1064],
  ]
  for (const [x, z] of patches) for (let i = 0; i < (software ? 6 : 10); i++) {
    const angle = i * 2.39996, radius = .32 + (i % 3) * .31
    const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius
    if (waterMargin(body, px, pz) < .4) continue
    const size = body.id === 'colerCreek' ? .18 + (i % 3) * .05 : .36 + (i % 4) * .081
    transform.position.set(px - origin.x, waterBottom(body, px, pz) - .018, pz - origin.z)
    transform.scale.set(size, size, size * .72)
    transform.rotation.set(0, angle, 0)
    transform.updateMatrix()
    copyGeometry(buffer, body, plant, transform.matrix, grass)
  }
  rock.dispose()
  log.dispose()
  plant.dispose()
}

const overviewSurfaceRings = [.82, 1]

export function waterGeometry(body: WaterBody, floor: boolean, software: boolean, overview = false) {
  const buffer = freshBuffers()
  const profile = !floor && software && overview && body.id === 'museumPond' ? overviewSurfaceRings : undefined
  if (body.shape.kind === 'ellipse') ellipse(buffer, body, floor,
    profile?.length ?? (floor ? (software ? 9 : 17) : (software ? 6 : 11)), 64, profile)
  else if (body.shape.kind === 'rect') rectangle(buffer, body, floor)
  else if(body.shape.kind==='ribbon') ribbon(buffer, body, floor)
  if (floor) streambed(buffer, body, software)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(buffer.xyz, 3))
  geometry.setAttribute('waterData', new T.Float32BufferAttribute(buffer.data, 2))
  geometry.setAttribute('bedColor', new T.Float32BufferAttribute(buffer.tint, 4))
  geometry.setIndex(buffer.indices)
  geometry.computeBoundingSphere()
  if (!floor && geometry.boundingSphere) geometry.boundingSphere.radius += .12
  return geometry
}

const patternSize = 64
function waterPattern() {
  const bytes = new Uint8Array(patternSize * patternSize * 4)
  let state = 296142
  for (let y = 0; y < patternSize; y++) for (let x = 0; x < patternSize; x++) {
    state = Math.imul(state, 1664525) + 1013904223 >>> 0
    const u = x / patternSize * TAU, v = y / patternSize * TAU
    const i = (y * patternSize + x) * 4
    const pebble = Math.sin(u * 5 + Math.sin(v * 4)) * Math.sin(v * 7 + Math.sin(u * 3))
    const sand = Math.sin(u * 3 - v * 4 + .72 * Math.sin(v * 3))
    const wave = Math.sin(u * 2 + .82 * Math.sin(v * 3)) + Math.cos(v * 3 + .64 * Math.sin(u))
    bytes[i] = (sand * .22 + .67) * 255
    bytes[i + 1] = Math.max(0, pebble) ** 3 * (132 + (state >>> 25))
    bytes[i + 2] = Math.max(0, 1 - Math.abs(wave + .14 * Math.sin(u * 3 - v * 4))) ** 5 * 255
    bytes[i + 3] = 255
  }
  const map = new T.DataTexture(bytes, patternSize, patternSize, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapNearestFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export const maxWaterRipples = 6
export interface WaterRippleUniforms { entries: {value: T.Vector4[]}; active: {value: number} }

const shared = `
  varying vec3 world;
  varying vec2 basin;
  varying vec4 decoration;
  uniform sampler2D pattern;
  uniform float time;
  uniform float daylight;
  uniform vec3 sunDirection, sunColor;
  uniform float wet;
  uniform float level;
  uniform float kind;
  uniform vec2 lane;
  const vec2 waveA = vec2(.29,.19);
  const vec2 waveB = vec2(-.22,.48);
  float phaseA() { return dot(world.xz,waveA)+time*1.55; }
  float phaseB() { return dot(world.xz,waveB)-time*1.25; }
`

const ripple = `
  uniform vec4 ripples[${maxWaterRipples}];
  uniform float activeRipples;
  float wake() {
    float waves=0.0;
    if (activeRipples>.5) {
      for (int i = 0; i < ${maxWaterRipples}; ++i) {
        vec4 wave=ripples[ i ];
        float seconds=time-wave.z;
        if (wave.w>.0 && seconds>=0.0 && seconds<2.1) {
          vec2 delta=world.xz-wave.xy;
          float distance2=dot(delta,delta);
          if (distance2<49.0) {
            float phase=sqrt(distance2)-seconds*1.86;
            float band=1.0-smoothstep(.05,.65,abs(phase));
            waves+=band*(.55+.45*cos(phase*17.0))*(1.0-seconds*.475)*wave.w;
          }
        }
      }
    }
    return min(waves,1.0);
  }
`

const bottomFragment = `
  float sand=1.0-smoothstep(.27,3.8,basin.y);
  bool beneath=cameraPosition.y<level-.12;
  vec2 materialUv=world.xz*vec2(.41,.48);
  vec3 chips=texture2D(pattern,materialUv).rgb;
  vec3 color=mix(vec3(.090,.109,.085),vec3(.39,.31,.195),sand);
  color=mix(color,vec3(.23,.229,.195),chips.g*(.4+.37*sand));
  if (kind>2.5) {
    vec2 grid=fract(world.xz*2.4);
    float grout=min(min(grid.x,1.0-grid.x),min(grid.y,1.0-grid.y));
    float tile=smoothstep(.014,.038,grout);
    color=mix(vec3(.32,.43,.43),vec3(.52,.70,.67)*(.89+chips.r*.21),tile);
    float line=abs(mod(world.x-lane.x+lane.y*.5,lane.y)-lane.y*.5);
    if (world.y<level-.67) color=mix(vec3(.045,.13,.20),color,smoothstep(.047,.063,line));
  }
  color=mix(color,decoration.rgb,decoration.a);
  float light=.18+daylight*(.57+.22*sand)*(1.0-.28*wet);
  if (beneath || kind>2.5) {
    vec2 lightUv=world.xz*.127+vec2(time*.085,-time*.041)+vec2(.14,-.09)*basin.y;
    float bands=texture2D(pattern,lightUv).b;
    light+=bands*daylight*(1.0-.76*wet)*.39/(1.0+basin.y*.15);
  }
  vec3 absorbed=mix(vec3(.50,.75,.76),vec3(.13,.36,.41),clamp(basin.y*.075,0.0,1.0));
  color*=mix(vec3(1.0),absorbed,beneath?.41:.17)*light*(.84+.24*chips.r);
  gl_FragColor=vec4(color,1.0);
`

function topFragment(software: boolean) {
  return `
    vec3 incident=normalize(cameraPosition-world);
    bool beneath=cameraPosition.y<level-.09;
    float falloff=clamp(basin.x*.38,0.0,1.0);
    float swell=cos(phaseA());
    vec2 slope=waveA*swell*.064;
    ${software ? '' : 'slope+=waveB*cos(phaseB())*.033 + vec2(.012,.009)*sin(dot(world.xz,vec2(1.78,-1.37))-time*2.15)*(1.0+wet);'}
    slope*=falloff;
    if (kind>1.5) slope*=.44;
    float incidence=clamp(abs(incident.y-dot(slope,incident.xz)),0.0,1.0);
    float grazing=1.0-incidence;
    float g2=grazing*grazing;
    float fresnel=.035+.965*g2*g2*grazing;
    float depth=clamp(basin.y/(kind>2.5?2.4:kind>1.5?1.1:5.9),0.0,1.0);
    vec3 sky=mix(vec3(.027,.061,.105),vec3(.48,.63,.67),daylight);
    float shoreSilhouette=${software ? '.63+.28*swell' : 'texture2D(pattern,world.xz*.035+incident.xz*(3.1+basin.y*.05)+slope*17.0).r'};
    sky*=mix(.67+.37*shoreSilhouette,1.0,smoothstep(.02,.33,incidence));
    if (kind>2.5) {
      float roof=abs(fract((world.z+incident.z*5.2+slope.y*12.0)*.208)-.5)*2.0;
      sky=mix(vec3(.12,.21,.23),vec3(.73,.81,.72),smoothstep(.86,1.0,roof)*.57)*daylight;
    }
    vec2 bent=world.xz+(slope+incident.xz*.052)*(1.0+min(basin.y,6.0)*2.7);
    float floorBand=texture2D(pattern,bent*.139+vec2(time*.074,-time*.033)).b;
    vec3 shallow=kind>2.5?vec3(.08,.34,.36):vec3(.087,.235,.185);
    vec3 tint=mix(shallow,vec3(.015,.073,.092),depth);
    tint*=.29+.71*daylight;
    tint+=floorBand*(1.0-depth)*daylight*vec3(.040,.079,.058);
    vec3 rgb=mix(tint,sky,fresnel*.85);
    // A sharp solar reflection, not a painted highlight: the wave slope tilts
    // the mirror so the glint breaks into the same sparkle a real pond shows.
    vec3 reflected=reflect(-incident,normalize(vec3(-slope.x,1.0,-slope.y)));
    float glint=pow(max(dot(reflected,sunDirection),0.0),8.0);
    rgb+=sunColor*glint*daylight*(1.0-.55*wet)*3.0;
    float wash=(1.0-smoothstep(.08,1.03,basin.x))*(.55+.45*swell);
    if(kind>2.5) wash*=.15;
    float rings=wake();
    rgb=mix(rgb,vec3(.43,.61,.56)*(.3+.7*daylight),wash*.34+rings*.42);
    float opacity=min(.97,.12+.52*depth+fresnel*.61+wash*.15+rings*.24);
    if (beneath) {
      rgb=mix(vec3(.025,.105,.129),sky,incidence*.71)*(.27+.73*daylight);
      opacity=mix(.86,.17,incidence);
    }
    gl_FragColor=vec4(rgb,opacity);`
}

// At the elevated museum view, combine bed transmission and reflection at
// the vertices. One opaque pass avoids shading the entire pond twice.
const overviewVaryings = `
  varying vec2 bands;
  varying vec3 base;
  varying float effect;
`

const overviewVertex = `
    attribute vec2 waterData;
    uniform float time;
    uniform float daylight;
    uniform float wet;
    ${overviewVaryings}
    #include <fog_pars_vertex>
    void main() {
      vec3 local=position;
      vec3 world=(modelMatrix*vec4(position,1.0)).xyz;
      float wave=sin(dot(world.xz,vec2(.29,.19))+time*1.55);
      local.y+=wave*.044*clamp(waterData.x*.09143,0.0,1.0);
      vec3 eye=normalize(cameraPosition-world);
      float g=1.0-clamp(eye.y,0.0,1.0);
      float reflection=.035+.965*g*g*g*g*g;
      float depth=clamp(waterData.y/5.9,0.0,1.0);
      vec3 tint=mix(vec3(.087,.235,.185),vec3(.015,.073,.092),depth)*(.29+.71*daylight);
      vec3 sky=mix(vec3(.027,.061,.105),vec3(.48,.63,.67),daylight)*(.75+.11*wave);
      float sand=1.0-smoothstep(.22,3.8,waterData.y);
      vec3 bed=mix(vec3(.090,.109,.085),vec3(.35,.31,.205),sand);
      bed*=.18+daylight*(.57+.22*sand)*(1.0-.28*wet);
      vec3 surface=mix(tint,sky,reflection*.85);
      base=mix(bed,surface,min(.93,.12+.52*depth+reflection*.61));
      bands=(world.xz+eye.xz*(.22+waterData.y*.17))*.139+vec2(time*.074,-time*.033);
      effect=(1.0-depth)*daylight*(1.0-.55*wet);
      vec4 mvPosition=modelViewMatrix*vec4(local,1.0);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`

const overviewFragment = `
    uniform sampler2D pattern;
    ${overviewVaryings}
    #include <fog_pars_fragment>
    void main() {
      vec2 patternLight=texture2D(pattern,bands).rb;
      gl_FragColor=vec4(base*(.94+.12*patternLight.x)+patternLight.y*effect*vec3(.040,.079,.058),1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`

let texture: T.DataTexture | undefined
export function waterMaterial(body: WaterBody, floor: boolean, software: boolean, rings: WaterRippleUniforms, overview = false) {
  texture ??= waterPattern()
  const kind = body.id === 'northLake' ? 0 : body.id === 'museumPond' ? 1 : body.id === 'colerCreek' ? 2 : 3
  const distantPond = !floor && software && overview && body.id === 'museumPond'
  // Memorial preserves the six original lanes under its transparent surface.
  const lane = body.id === 'memorialPool' && body.shape.kind === 'rect'
    ? new T.Vector2(body.shape.x-body.shape.halfWidth,body.shape.halfWidth/3) : new T.Vector2(7052.62,2.44)
  const material = new T.ShaderMaterial({
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      time: {value: 0}, daylight: {value: 1}, wet: {value: 0}, level: {value: body.surface}, kind: {value: kind}, lane: {value: lane},
      pattern: {value: texture}, ripples: rings.entries, activeRipples: rings.active,
      sunDirection: sunState.direction, sunColor: sunState.color,
    },
    fog: true,
    side: distantPond || floor && body.shape.kind !== 'rect' ? T.FrontSide : T.DoubleSide,
    transparent: !floor && !distantPond,
    depthWrite: floor || distantPond,
    forceSinglePass: true,
    vertexShader: distantPond ? overviewVertex : `
      attribute vec2 waterData;
      attribute vec4 bedColor;
      ${shared}
      #include <fog_pars_vertex>
      void main() {
        vec3 local=position;
        world=(modelMatrix*vec4(position,1.0)).xyz;
        basin=waterData;
        decoration=bedColor;
        ${floor ? '' : `float amplitude=kind>2.5?.028:kind>1.5?.36:kind>.5?.61:1.0;
          local.y+=amplitude*clamp(basin.x*.09143,0.0,1.0)*(.062*sin(phaseA())+.035*sin(phaseB()));`}
        vec4 mvPosition=modelViewMatrix*vec4(local,1.0);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: distantPond ? overviewFragment : `
      ${shared}
      ${floor ? '' : ripple}
      #include <fog_pars_fragment>
      void main() {
        ${floor ? bottomFragment : topFragment(software)}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  if (floor) material.name = `${body.name} / illuminated bed`
  else material.name = `${body.name} / reflective surface`
  return material
}

/* ------------------------------------------------------------------------
 * Realistic water (tier 3): Medium, High and Ultra on hardware renderers.
 *
 * Everything above this line is the shipped look for Low, software and the
 * museum overview, and must stay byte-identical (tools/water-realism.test.mjs
 * pins the shader sources and geometry). The tier below is added beside it:
 * a tileable CPU-built slope map in two scrolling layers plus a broad third,
 * Schlick Fresnel, bed absorption along the real view path, lapping shore
 * foam, a GGX sun glint (and a capped moon glint), sky reflection from the
 * scene's PMREM sky, an optional local probe (High) and an optional planar
 * capture (Ultra).
 * --------------------------------------------------------------------- */

/** 0 shipped look, 1 Medium, 2 High (probe), 3 Ultra (probe + planar). */
export type WaterDetailLevel = 0 | 1 | 2 | 3
export type WaterDetailTier = 'off' | 'low' | 'medium' | 'high' | 'ultra' | number

/**
 * The local reflection probe as the game hands it to setDetail. Structurally
 * a subset of LocalProbeHook (core/realismHooks): only `texture` is read, as
 * the reflection cube when non-null. The other fields are optional extras.
 */
export interface WaterReflectionProbe {
  /** A cube render-target texture with mipmaps, or null while it warms up. */
  readonly texture: T.Texture | null
  /** 0..1 blend of the probe over the sky; default 1. */
  weight?: number
  /** Mip count override; default log2 of the cube face size. */
  maxLod?: number
  renderer?: T.WebGLRenderer
}

export function waterDetailLevel(tier: WaterDetailTier | null | undefined): WaterDetailLevel {
  if (typeof tier === 'number') return (Number.isFinite(tier) ? Math.max(0, Math.min(3, Math.round(tier))) : 0) as WaterDetailLevel
  return tier === 'medium' ? 1 : tier === 'high' ? 2 : tier === 'ultra' ? 3 : 0
}

/**
 * `?water=off|medium|high|ultra` forces the water tier for captures and
 * testing, ahead of whatever the game passes to setDetail. Hardware only:
 * the software renderer keeps the shipped look whatever the URL says.
 */
export function waterDetailOverride(search = (globalThis as {location?: {search?: string}}).location?.search ?? '') {
  const value = new URLSearchParams(search).get('water')
  return value === null ? null : waterDetailLevel(value as WaterDetailTier)
}

type DetailListener = (level: WaterDetailLevel, probe: WaterReflectionProbe | null) => void
const detailListeners = new Set<DetailListener>()
/** Shared water tier so one setDetail call reaches the lakes and the fountain. */
export const waterDetailBus = {
  level: 0 as WaterDetailLevel,
  probe: null as WaterReflectionProbe | null,
  set(level: WaterDetailLevel, probe: WaterReflectionProbe | null) {
    this.level = level
    this.probe = probe
    for (const listener of detailListeners) listener(level, probe)
  },
  listen(listener: DetailListener) { detailListeners.add(listener); return () => detailListeners.delete(listener) },
}

/** Per-water look: detail gain, foam amount, absorption (1/m), in-scatter colour. */
interface WaterLook { gain: number; foam: number; absorb: T.Vector3; scatter: T.Vector3; swell: number }
const looks: Record<number, WaterLook> = {
  0: {gain: 1, foam: .5, absorb: new T.Vector3(.74, .26, .36), scatter: new T.Vector3(.0042, .0118, .0082), swell: 1},
  1: {gain: .72, foam: .4, absorb: new T.Vector3(.82, .31, .42), scatter: new T.Vector3(.0050, .0128, .0072), swell: .7},
  2: {gain: .62, foam: .45, absorb: new T.Vector3(.34, .12, .15), scatter: new T.Vector3(.0046, .0090, .0066), swell: .55},
  3: {gain: .3, foam: .05, absorb: new T.Vector3(.30, .055, .042), scatter: new T.Vector3(.0045, .026, .036), swell: .25},
}

/** GLSL shared by the realistic lakes and the fountain. Needs `time`. */
export const waterDetailChunk = `
  uniform sampler2D detail;
  vec2 rotate2(vec2 v, float c, float s) { return vec2(c*v.x-s*v.y, s*v.x+c*v.y); }
  // Two scrolling layers at different scales and headings, plus a broad
  // third so the 8.7 m and 3 m tiles never line up into a visible grid.
  vec2 detailLayers(vec2 p, float t) {
    vec2 a = texture2D(detail, p*.115 + vec2(.018,.011)*t).rg*2.0-1.0;
    vec2 b = rotate2(texture2D(detail, rotate2(p,.34,.94)*.33 + vec2(-.031,.047)*t).rg*2.0-1.0, .34, -.94);
    vec2 c = rotate2(texture2D(detail, rotate2(p,.81,-.59)*.037 + vec2(.004,.003)*t).rg*2.0-1.0, .81, .59);
    return a*.105 + b*.07 + c*.05;
  }
  float detailWeb(vec2 p) { return texture2D(detail, p).b; }
  float schlick(float cosine) { float g = 1.0-clamp(cosine,0.0,1.0); float g2 = g*g; return .02+.98*g2*g2*g; }
  // GGX lobe for a light of unit radiance, already times N.L.
  float glintLobe(vec3 n, vec3 v, vec3 l, float roughness) {
    vec3 h = normalize(l+v);
    float nh = max(dot(n,h),0.0), a2 = roughness*roughness*roughness*roughness;
    float d = nh*nh*(a2-1.0)+1.0;
    float D = a2/(3.14159*d*d);
    float nl = max(dot(n,l),0.0);
    return D*schlick(max(dot(h,v),0.0))*nl/(4.0*max(dot(n,v),.12)*max(nl,.12));
  }
  // Raindrop rings on a jittered 0.62 m grid, two offset grids for density.
  vec2 rainRings(vec2 p, float t, float amount) {
    vec2 sum = vec2(0.0);
    for (int g = 0; g < 2; g++) {
      vec2 q = p/.62 + float(g)*vec2(.5,.37);
      vec2 cell = floor(q);
      float h = fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
      float h2 = fract(h*17.31+.13);
      vec2 center = cell + .3 + .4*vec2(h, h2);
      float age = fract(t*.95 + h*3.1);
      vec2 delta = q-center;
      float r = length(delta);
      float ring = (r-age*.32)/.045;
      float wave = exp(-ring*ring)*sin(ring*2.4)*(1.0-age);
      sum += delta/max(r,.001)*wave;
    }
    return sum*amount*.22;
  }
`

const realisticShared = `
  ${shared}
  ${waterDetailChunk}
  uniform float detailGain, foamAmount, swell;
  uniform vec3 absorb, scatterTint;
  float moonUp() { return clamp((1.0-daylight)/.81,0.0,1.0)*smoothstep(-.02,.12,-sunDirection.y); }
  float sunUp() { return smoothstep(-.035,.07,sunDirection.y); }
`

const realisticWake = `
  uniform vec4 ripples[${maxWaterRipples}];
  uniform float activeRipples;
  // The shipped wake intensity, plus its radial slope for the normal.
  vec3 wakeSlope() {
    vec3 sum = vec3(0.0);
    if (activeRipples>.5) {
      for (int i = 0; i < ${maxWaterRipples}; ++i) {
        vec4 wave=ripples[ i ];
        float seconds=time-wave.z;
        if (wave.w>.0 && seconds>=0.0 && seconds<2.1) {
          vec2 delta=world.xz-wave.xy;
          float distance2=dot(delta,delta);
          if (distance2<49.0) {
            float radius=sqrt(distance2);
            float phase=radius-seconds*1.86;
            float band=1.0-smoothstep(.05,.65,abs(phase));
            float fade=(1.0-seconds*.475)*wave.w;
            sum.z+=band*(.55+.45*cos(phase*17.0))*fade;
            sum.xy+=delta/max(radius,.01)*band*sin(phase*17.0)*fade*.16;
          }
        }
      }
    }
    sum.z=min(sum.z,1.0);
    return sum;
  }
`

function realisticVertex(floor: boolean) {
  return `
    attribute vec2 waterData;
    attribute vec4 bedColor;
    #ifdef WATER_FLOW
      attribute vec2 flow;
      varying vec2 current;
    #endif
    ${realisticShared}
    #include <fog_pars_vertex>
    void main() {
      vec3 local=position;
      world=(modelMatrix*vec4(position,1.0)).xyz;
      basin=waterData;
      decoration=bedColor;
      #ifdef WATER_FLOW
        current=flow;
      #endif
      ${floor ? '' : `float amplitude=kind>2.5?.028:kind>1.5?.36:kind>.5?.61:1.0;
        local.y+=amplitude*clamp(basin.x*.09143,0.0,1.0)*(.062*sin(phaseA())+.035*sin(phaseB()));`}
      vec4 mvPosition=modelViewMatrix*vec4(local,1.0);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`
}

const realisticBed = `
  float sand=1.0-smoothstep(.27,3.8,basin.y);
  bool beneath=cameraPosition.y<level-.12;
  vec2 materialUv=world.xz*vec2(.41,.48);
  vec3 chips=texture2D(pattern,materialUv).rgb;
  vec3 color=mix(vec3(.090,.109,.085),vec3(.39,.31,.195),sand);
  color=mix(color,vec3(.23,.229,.195),chips.g*(.4+.37*sand));
  if (kind>2.5) {
    vec2 grid=fract(world.xz*2.4);
    float grout=min(min(grid.x,1.0-grid.x),min(grid.y,1.0-grid.y));
    float tile=smoothstep(.014,.038,grout);
    color=mix(vec3(.32,.43,.43),vec3(.52,.70,.67)*(.89+chips.r*.21),tile);
    float line=abs(mod(world.x-lane.x+lane.y*.5,lane.y)-lane.y*.5);
    if (world.y<level-.67) color=mix(vec3(.045,.13,.20),color,smoothstep(.047,.063,line));
  }
  if (kind>1.5 && kind<2.5) {
    // Creek: rounded pebbles bedded in olive-brown silt.
    // Each Worley cell is a stone, shaded as a dome from its edge distance,
    // varied in tone, with fine gravel and silt between and a film of algae.
    float edge=detailWeb(world.xz*.75+chips.rg*.06);
    float dome=sqrt(clamp(1.0-edge*1.6,0.0,1.0));
    float tone=texture2D(pattern,world.xz*.31).g;
    vec3 pebbles=mix(vec3(.30,.27,.21),vec3(.47,.43,.35),tone)*(.62+.38*dome);
    vec3 gravel=mix(vec3(.20,.18,.13),vec3(.28,.25,.18),chips.r);
    color=mix(gravel,pebbles,smoothstep(.0,.35,dome)*.85);
    color=mix(color,color*vec3(.78,.92,.70),.35*chips.b);
  }
  color=mix(color,decoration.rgb,decoration.a);
  float light=.06+.12*daylight+daylight*(.57+.22*sand)*(1.0-.28*wet);
  float column=max(level-world.y,0.0);
  // Caustics: the cellular web sampled twice with different drift, focused
  // where the water is shallow and the sun is up.
  vec2 cuv=world.xz*.19;
  float webA=detailWeb(cuv+vec2(time*.021,-time*.013));
  float webB=detailWeb(rotate2(cuv,.6,.8)*1.31-vec2(time*.017,time*.024));
  float caustic=pow(max(webA*webB*2.6,0.0),1.6)*sunUp()*daylight*(1.0-.8*wet)*(kind>1.5&&kind<2.5?.45:1.0);
  if (beneath) {
    vec2 lightUv=world.xz*.127+vec2(time*.085,-time*.041)+vec2(.14,-.09)*basin.y;
    float bands=texture2D(pattern,lightUv).b;
    light+=bands*daylight*(1.0-.76*wet)*.39/(1.0+basin.y*.15);
    vec3 absorbed=mix(vec3(.50,.75,.76),vec3(.13,.36,.41),clamp(basin.y*.075,0.0,1.0));
    color*=absorbed*.41+.59;
    color*=light*(.84+.24*chips.r)*(1.0+caustic*1.4/(1.0+column*.5));
  } else {
    vec3 view=normalize(cameraPosition-world);
    float viewPath=column/max(view.y,.07);
    float sunPath=column/max(sunDirection.y,.3);
    vec3 seen=exp(-absorb*viewPath);
    // The basin rim beyond the waterline is wet shore, not water.
    float submerged=smoothstep(0.0,.4,basin.x);
    vec3 lit=color*light*(.84+.24*chips.r)*(1.0+caustic*2.2*exp(-column*.55)*submerged);
    vec3 under=lit*seen*exp(-absorb*sunPath*.5)+scatterTint*(.04+3.3*daylight*daylight*(1.0-.4*wet))*(1.0-seen);
    color=mix(lit*.72,under,submerged);
  }
  gl_FragColor=vec4(color,1.0);
`

const realisticTop = `
  vec3 eye=cameraPosition-world;
  float range=length(eye);
  vec3 incident=eye/range;
  bool beneath=cameraPosition.y<level-.09;
  float falloff=clamp(basin.x*.38,0.0,1.0);
  vec2 slope=waveA*cos(phaseA())*.064+waveB*cos(phaseB())*.033;
  slope*=falloff*swell;
  float far=mix(1.0,.42,smoothstep(25.0,420.0,range));
  float storm=1.0+.9*wet;
  #ifdef WATER_FLOW
    float speed=length(current);
    float phase0=fract(time*.45), phase1=fract(time*.45+.5);
    // Creek riffles are shorter than lake chop: sample the map at 1.3x.
    vec2 drift0=detailLayers(world.xz*1.3-current*phase0*2.2,time*.35);
    vec2 drift1=detailLayers(world.xz*1.3-current*phase1*2.2+vec2(.43,.71),time*.35);
    float blend=abs(1.0-2.0*phase0);
    slope+=mix(drift0,drift1,blend)*detailGain*(.7+speed*.9)*far*storm;
  #else
    slope+=detailLayers(world.xz,time)*detailGain*far*storm;
  #endif
  vec3 wake=wakeSlope();
  slope+=wake.xy;
  if (wet>.12 && range<34.0) slope+=rainRings(world.xz,time,smoothstep(.12,.7,wet)*(1.0-range/34.0));
  vec3 normal=normalize(vec3(-slope.x,1.0,-slope.y));
  float facing=max(dot(normal,incident),0.0);
  float fresnel=schlick(facing);
  float roughness=clamp(.035+range*.0007+wet*.09,.035,.42);
  vec3 ray=reflect(-incident,normal);
  ray.y=abs(ray.y);
  // Far water mirrors the sky alone: past ~60 m the environment map, the
  // probe and the planar capture only hold distant tree crowns, which read
  // as dark blobs afloat on the lake, cut off from their shore by the thin
  // unreflected bank. The environment is read just above the tree line there.
  // Lake Bella Vista only (kind 0); the pond and creek keep their mirrored banks.
  float mirrorReach=kind<.5?1.0-smoothstep(40.0,90.0,range):1.0;
  vec3 skyRay=normalize(vec3(ray.x,max(ray.y,.11*(1.0-mirrorReach)),ray.z));
  vec3 reflection=reflectedSky(skyRay,roughness);
  #ifdef WATER_PROBE
    vec3 probe=textureLod(probeMap,vec3(probeFlip*ray.x,ray.yz),roughness*probeLod).rgb;
    reflection=mix(reflection,probe,probeWeight*mirrorReach);
  #endif
  #ifdef WATER_PLANAR
    if (planarWeight>0.0) {
      vec4 projected=planarMatrix*vec4(world.x,level,world.z,1.0);
      // Ripples smear the mirror image mostly along the view (vertical
      // streaks on screen), and less so with distance where the fine
      // normals alias. A mip floor keeps small dark features (birds, far
      // foliage) from breaking into speckle at half resolution.
      vec2 ahead=normalize(-incident.xz+vec2(1e-4,0.0));
      vec2 bend=vec2(dot(normal.xz,vec2(ahead.y,-ahead.x))*.45,dot(normal.xz,ahead)*1.6);
      // Clamp rather than fade at the capture's edges: the edge texels are
      // the right content there, while the sky behind them is far brighter.
      vec2 mirror=clamp(projected.xy/projected.w+bend*(.03/(1.0+range*.045)),vec2(.002),vec2(.998));
      float inside=step(0.0,projected.w);
      vec3 captured=texture2D(planarMap,mirror,1.1+roughness*4.0).rgb;
      reflection=mix(reflection,captured,inside*planarWeight*mirrorReach);
    }
  #endif
  // Shore foam laps in and out with a slow travelling swash.
  float lap=.5+.5*sin(time*.82+dot(world.xz,vec2(.071,.047))*5.0);
  float reach=(.35+1.5*lap)*foamAmount*(1.0+.6*wet);
  float shore=1.0-smoothstep(0.0,max(reach,.01),basin.x);
  float webA=detailWeb(world.xz*.23+vec2(time*.013,-time*.006)+slope*.4);
  float webB=detailWeb(world.xz*.61-vec2(time*.009,time*.021));
  float foam=shore*smoothstep(.22,.78,webA*.72+webB*.48+shore*.42)*foamAmount;
  foam+=(1.0-smoothstep(0.0,.12,basin.x))*.9*foamAmount;
  #ifdef WATER_FLOW
    foam+=smoothstep(.55,.95,webA*webB*2.2+speed*.25)*(1.0-smoothstep(.0,1.6,basin.x))*.6*foamAmount;
  #endif
  foam=clamp(foam+wake.z*.55,0.0,1.0);
  vec3 foamColor=vec3(.70,.75,.74)*(.08+.55*daylight)*mix(vec3(1.0),sunColor,.25*sunUp());
  // Glint from the sun, capped so it blooms but never floods the frame.
  float sharp=clamp(.06+range*.00035+wet*.06,.06,.22);
  vec3 glint=sunColor*glintLobe(normal,incident,sunDirection,sharp)*sunUp()*daylight*(1.0-.85*wet)*2.4;
  glint=min(glint,vec3(24.0));
  vec3 moon=vec3(.50,.58,.72)*glintLobe(normal,incident,-sunDirection,sharp*1.4)*moonUp()*(1.0-.9*wet)*.12;
  glint+=min(moon,vec3(.9));
  // Light through the backs of waves facing the sun.
  float crest=texture2D(detail,world.xz*.115+vec2(.018,.011)*time).a;
  vec3 through=scatterTint*crest*pow(max(dot(-incident,sunDirection)*.5+.5,0.0),3.0)*sunUp()*daylight*(1.0-fresnel)*2.2;
  vec3 premultiplied=reflection*fresnel*(1.0-foam)+foamColor*foam+through;
  float opacity=1.0-(1.0-fresnel)*(1.0-foam);
  float lift=dot(glint,vec3(.2126,.7152,.0722));
  opacity=clamp(opacity+lift,0.0,1.0);
  vec3 rgb=(premultiplied+glint)/max(opacity,.001);
  if (beneath) {
    vec3 sky=reflectedSky(vec3(incident.x,abs(incident.y),incident.z),.2);
    float incidence=clamp(abs(incident.y),0.0,1.0);
    rgb=mix(vec3(.025,.105,.129),sky,incidence*.71)*(.27+.73*daylight);
    opacity=mix(.86,.17,incidence);
  }
  gl_FragColor=vec4(rgb,opacity);
`

/** The sky reflection GLSL, shared with the fountain. Needs `daylight`. */
export const waterSkyChunk = `
  #ifdef WATER_ENV
    uniform sampler2D envMap;
    #include <cube_uv_reflection_fragment>
  #endif
  uniform float envActive, envTrust, skyKnown;
  uniform vec3 envTint, skyHorizon, skyZenith;
  vec3 reflectedSky(vec3 ray, float roughness) {
    #ifdef WATER_ENV
      if (envActive>.5 && envTrust>.5) return textureCubeUV(envMap,ray,roughness).rgb*envTint;
    #endif
    if (skyKnown>.5) return mix(skyHorizon,skyZenith,sqrt(clamp(ray.y,0.0,1.0)));
    vec3 horizon=mix(vec3(.030,.050,.075),vec3(.56,.66,.72),daylight);
    vec3 zenith=mix(vec3(.010,.018,.034),vec3(.26,.42,.66),daylight);
    return mix(horizon,zenith,sqrt(clamp(ray.y,0.0,1.0)));
  }
`

const reflectionUniforms = `
  ${waterSkyChunk}
  #ifdef WATER_PROBE
    uniform samplerCube probeMap;
    uniform float probeFlip, probeLod, probeWeight;
  #endif
  #ifdef WATER_PLANAR
    uniform sampler2D planarMap;
    uniform mat4 planarMatrix;
    uniform float planarWeight;
  #endif
`

/**
 * Live sky colours for the reflections. The sky probe (SkyEnvironment) is
 * rebuilt only every few seconds, so after a jump in the hour it can show a
 * noon sky at night. The visible sky shader's own colour uniforms are always
 * current: record them when the probe changes and scale the probe by
 * live/recorded, which is exactly 1 while it is fresh. They also drive the
 * analytic sky when no probe exists yet.
 */
interface SkyColours { upper: {value: T.Color}; lower: {value: T.Color}; solar: {value: T.Vector3} }
export const waterSky = {
  envTint: {value: new T.Vector3(1, 1, 1)},
  /** 1 once the sky probe is known to match the live sky; else the analytic sky stands in. */
  envTrust: {value: 0},
  skyHorizon: {value: new T.Color(.56, .66, .72)},
  skyZenith: {value: new T.Color(.26, .42, .66)},
  skyKnown: {value: 0},
  colours: undefined as SkyColours | null | undefined,
  scene: undefined as T.Scene | undefined,
  calls: 0,
  searched: -Infinity,
  env: null as T.Texture | null,
  /** True while update() ran on every frame since the current probe appeared. */
  watching: false,
  trusted: false,
  built: new T.Color(),
  live: new T.Color(),
  /** Start watching a scene whose sky probe may not exist yet (call at construction). */
  watch(scene: T.Scene) {
    if (this.scene !== scene) this.reset(scene)
    if (!scene.environment) { this.env = null; this.watching = true }
  },
  /** Frames without update(): a rebuild may go unseen, so stop trusting the record. */
  idle() { this.watching = false },
  reset(scene: T.Scene) {
    this.scene = scene; this.colours = undefined; this.searched = -Infinity
    this.env = null; this.watching = false; this.trusted = false
  },
  update(scene: T.Scene) {
    if (this.scene !== scene) this.reset(scene)
    const env = scene.environment
    const changed = env !== this.env
    this.calls++
    if (!this.colours && (changed || this.calls - this.searched > 120)) {
      this.searched = this.calls
      this.colours = null
      scene.traverse(object => {
        const uniforms = ((object as T.Mesh).material as T.ShaderMaterial | undefined)?.uniforms
        if (!this.colours && uniforms?.upper && uniforms.lower && uniforms.solar && uniforms.sunBlend) this.colours = uniforms as unknown as SkyColours
      })
    }
    const colours = this.colours
    this.skyKnown.value = Number(!!colours)
    if (colours) {
      this.skyHorizon.value.copy(colours.lower.value)
      this.skyZenith.value.copy(colours.upper.value)
    }
    const live = this.live.copy(this.skyHorizon.value).add(this.skyZenith.value)
    if (changed) {
      // A probe that appears while we watch was built this frame from the
      // live sky. One that was already there may be from another hour (after
      // a jump in time), so the live analytic sky stands in until it rebuilds.
      this.trusted = this.watching && !!colours
      this.env = env
      this.built.copy(live)
    }
    this.watching = true
    this.envTrust.value = Number(this.trusted)
    if (!this.trusted) return
    const ratio = (a: number, b: number) => Math.min(6, Math.max(.03, (a + .002) / (b + .002)))
    this.envTint.value.set(ratio(live.r, this.built.r), ratio(live.g, this.built.g), ratio(live.b, this.built.b))
  },
}

/** Uniforms a realistic water material shares with its owner. */
export interface RealisticWaterUniforms {
  envMap: {value: T.Texture | null}
  envActive: {value: number}
  envTint: {value: T.Vector3}
  envTrust: {value: number}
  skyHorizon: {value: T.Color}
  skyZenith: {value: T.Color}
  skyKnown: {value: number}
  probeMap: {value: T.Texture | null}
  probeFlip: {value: number}
  probeLod: {value: number}
  probeWeight: {value: number}
  planarMap: {value: T.Texture | null}
  planarMatrix: {value: T.Matrix4}
  planarWeight: {value: number}
}

export function realisticReflectionUniforms(): RealisticWaterUniforms {
  return {
    envMap: {value: null}, envActive: {value: 0},
    envTint: waterSky.envTint, envTrust: waterSky.envTrust, skyHorizon: waterSky.skyHorizon, skyZenith: waterSky.skyZenith, skyKnown: waterSky.skyKnown,
    probeMap: {value: null}, probeFlip: {value: 1}, probeLod: {value: 7}, probeWeight: {value: 1},
    planarMap: {value: null}, planarMatrix: {value: new T.Matrix4()}, planarWeight: {value: 0},
  }
}

type Defines = Record<string, string | number | boolean>
/**
 * Keep a realistic material's reflection defines in step with the scene sky
 * (its PMREM size), the probe and the planar capture. Recompiles only when
 * one of them switches on or off, or the sky probe changes resolution.
 */
export function syncWaterReflections(material: T.ShaderMaterial, env: T.Texture | null | undefined,
  probe: T.Texture | null | undefined, planar: T.Texture | null | undefined) {
  const uniforms = material.uniforms as unknown as RealisticWaterUniforms
  const defines = material.defines as Defines
  const height = (env?.image as {height?: number} | undefined)?.height ?? 0
  const cubeUv = !!env && (env as {mapping?: number}).mapping === T.CubeUVReflectionMapping && height >= 16
  let changed = false
  const set = (name: string, value: string | false) => {
    if (value === false) { if (name in defines) { delete defines[name]; changed = true } }
    else if (defines[name] !== value) { defines[name] = value; changed = true }
  }
  if (cubeUv) {
    const maxMip = Math.log2(height) - 2
    set('WATER_ENV', '')
    set('ENVMAP_TYPE_CUBE_UV', '')
    set('CUBEUV_TEXEL_WIDTH', String(1 / (3 * Math.max(2 ** maxMip, 7 * 16))))
    set('CUBEUV_TEXEL_HEIGHT', String(1 / height))
    set('CUBEUV_MAX_MIP', maxMip.toFixed(1))
  } else for (const name of ['WATER_ENV', 'ENVMAP_TYPE_CUBE_UV', 'CUBEUV_TEXEL_WIDTH', 'CUBEUV_TEXEL_HEIGHT', 'CUBEUV_MAX_MIP']) set(name, false)
  uniforms.envMap.value = cubeUv ? env! : null
  uniforms.envActive.value = Number(cubeUv)
  set('WATER_PROBE', probe ? '' : false)
  if (probe) {
    uniforms.probeMap.value = probe
    // three flips image cube maps on X; a cube render target needs no flip.
    uniforms.probeFlip.value = (probe as {isRenderTargetTexture?: boolean}).isRenderTargetTexture ? 1 : -1
    const face = (probe.image as {width?: number}[] | undefined)?.[0]?.width ?? (probe.image as {width?: number})?.width ?? 128
    uniforms.probeLod.value = Math.log2(Math.max(2, face))
  } else uniforms.probeMap.value = null
  set('WATER_PLANAR', planar ? '' : false)
  uniforms.planarMap.value = planar ?? null
  if (!planar) uniforms.planarWeight.value = 0
  if (changed) material.needsUpdate = true
  return changed
}

/** Kind index shared with the shipped shaders. */
export function waterKind(body: WaterBody) {
  return body.id === 'northLake' ? 0 : body.id === 'museumPond' ? 1 : body.id === 'colerCreek' ? 2 : 3
}

/**
 * Surface for the realistic tier. Rivers (ribbons) get a per-vertex `flow`
 * attribute: no flow data exists in waterBodies (the memorial `lane` uniform
 * is swimming lanes, not current), so the creek is taken to run from its
 * first point to its last, faster where it narrows and slack at the banks.
 */
export function realisticWaterGeometry(body: WaterBody, floor: boolean) {
  const geometry = waterGeometry(body, floor, false)
  const shape = body.shape
  if (floor || shape.kind !== 'ribbon') return geometry
  const subdivisions = 4
  const flow = new Float32Array(shape.points.length * (subdivisions + 1) * 2)
  for (let i = 0; i < shape.points.length; i++) {
    const a = shape.points[Math.max(0, i - 1)], b = shape.points[Math.min(shape.points.length - 1, i + 1)]
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1
    const speed = Math.min(1.1, Math.max(.3, 1.6 / Math.max(shape.points[i].halfWidth, .4)))
    for (let j = 0; j <= subdivisions; j++) {
      const across = 2 * j / subdivisions - 1
      const slack = 1 - .65 * across * across
      const index = (i * (subdivisions + 1) + j) * 2
      flow[index] = dx / length * speed * slack
      flow[index + 1] = dz / length * speed * slack
    }
  }
  geometry.setAttribute('flow', new T.Float32BufferAttribute(flow, 2))
  return geometry
}

/** The realistic tier's material for one body (surface or bed). */
export function realisticWaterMaterial(body: WaterBody, floor: boolean, rings: WaterRippleUniforms,
  reflections: RealisticWaterUniforms = realisticReflectionUniforms()) {
  texture ??= waterPattern()
  const kind = waterKind(body)
  const look = looks[kind]
  const lane = body.id === 'memorialPool' && body.shape.kind === 'rect'
    ? new T.Vector2(body.shape.x-body.shape.halfWidth,body.shape.halfWidth/3) : new T.Vector2(7052.62,2.44)
  const defines: Defines = {}
  if (!floor && body.shape.kind === 'ribbon') defines.WATER_FLOW = ''
  const material = new T.ShaderMaterial({
    defines,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      time: {value: 0}, daylight: {value: 1}, wet: {value: 0}, level: {value: body.surface}, kind: {value: kind}, lane: {value: lane},
      pattern: {value: texture}, detail: {value: waterNormalMap().texture},
      detailGain: {value: look.gain}, foamAmount: {value: look.foam}, swell: {value: look.swell},
      absorb: {value: look.absorb.clone()}, scatterTint: {value: look.scatter.clone()},
      ripples: rings.entries, activeRipples: rings.active,
      sunDirection: sunState.direction, sunColor: sunState.color,
      ...(floor ? {} : reflections),
    },
    fog: true,
    side: floor && body.shape.kind !== 'rect' ? T.FrontSide : T.DoubleSide,
    transparent: !floor,
    depthWrite: floor,
    forceSinglePass: true,
    vertexShader: realisticVertex(floor),
    fragmentShader: `
      ${realisticShared}
      ${floor ? '' : realisticWake + reflectionUniforms}
      #ifdef WATER_FLOW
        varying vec2 current;
      #endif
      #include <fog_pars_fragment>
      void main() {
        ${floor ? realisticBed : realisticTop}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  material.name = `${body.name} / ${floor ? 'realistic bed' : 'realistic surface'}`
  return material
}
