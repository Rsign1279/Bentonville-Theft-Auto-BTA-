import * as T from 'three'
import {waterBedObstacles, waterBottom, waterMargin, type WaterBody} from '../systems/waterBodies'

const TAU = Math.PI * 2

type ShapeBuffers = { xyz: number[]; data: number[]; tint: number[]; indices: number[] }
function freshBuffers(): ShapeBuffers { return {xyz: [], data: [], tint: [], indices: []} }

export function waterMeshOrigin(body: WaterBody) {
  const shape = body.shape
  return shape.kind === 'ribbon' ? shape.points[0] : shape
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
  for (const object of waterBedObstacles[body.id] ?? []) {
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

const overviewBedRings = [.73, .91, 1]
const overviewSurfaceRings = [.82, 1]

export function waterGeometry(body: WaterBody, floor: boolean, software: boolean, overview = false) {
  const buffer = freshBuffers()
  const profile = software && overview && body.id === 'museumPond' ? floor ? overviewBedRings : overviewSurfaceRings : undefined
  if (body.shape.kind === 'ellipse') ellipse(buffer, body, floor,
    profile?.length ?? (floor ? (software ? 9 : 17) : (software ? 6 : 11)), 64, profile)
  else if (body.shape.kind === 'rect') rectangle(buffer, body, floor)
  else ribbon(buffer, body, floor)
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
    float glitter=clamp((dot(incident,vec3(.719,.446,-.533))+.018*swell-.908)*10.9,0.0,1.0);
    rgb+=glitter*glitter*glitter*daylight*(1.0-.65*wet)*vec3(.44,.365,.23);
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

// At the elevated museum view the bed is a broad color gradient. Shading its
// depth and the surface reflection at vertices removes the extra per-pixel
// incidence, wake and refraction calculations from the software renderer.
const overviewVaryings = `
  varying vec2 bands;
  varying vec3 base;
  varying float effect;
  varying float opacity;
`

function overviewVertex(floor: boolean) {
  return `
    attribute vec2 waterData;
    attribute vec4 bedColor;
    uniform float time;
    uniform float daylight;
    uniform float wet;
    ${overviewVaryings}
    #include <fog_pars_vertex>
    void main() {
      vec3 local=position;
      vec3 world=(modelMatrix*vec4(position,1.0)).xyz;
      ${floor ? `
        float sand=1.0-smoothstep(.22,3.8,waterData.y);
        vec3 bed=mix(vec3(.090,.109,.085),vec3(.39,.31,.195),sand);
        base=mix(bed,bedColor.rgb,bedColor.a)*(.18+daylight*(.57+.22*sand)*(1.0-.28*wet));
        bands=world.xz*.42;
        effect=0.0;
        opacity=1.0;
      ` : `
        float wave=sin(dot(world.xz,vec2(.29,.19))+time*1.55);
        local.y+=wave*.044*clamp(waterData.x*.09143,0.0,1.0);
        vec3 eye=normalize(cameraPosition-world);
        float g=1.0-clamp(eye.y,0.0,1.0);
        float reflection=.035+.965*g*g*g*g*g;
        float depth=clamp(waterData.y/5.9,0.0,1.0);
        vec3 tint=mix(vec3(.087,.235,.185),vec3(.015,.073,.092),depth)*(.29+.71*daylight);
        vec3 sky=mix(vec3(.027,.061,.105),vec3(.48,.63,.67),daylight)*(.75+.11*wave);
        base=mix(tint,sky,reflection*.85);
        bands=(world.xz+eye.xz*(.22+waterData.y*.17))*.139+vec2(time*.074,-time*.033);
        effect=(1.0-depth)*daylight*(1.0-.55*wet);
        opacity=min(.93,.12+.52*depth+reflection*.61);
      `}
      vec4 mvPosition=modelViewMatrix*vec4(local,1.0);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`
}

function overviewFragment(floor: boolean) {
  return `
    uniform sampler2D pattern;
    ${overviewVaryings}
    #include <fog_pars_fragment>
    void main() {
      ${floor ? `
        float grit=texture2D(pattern,bands).r;
        gl_FragColor=vec4(base*(.88+.21*grit),1.0);
      ` : `
        float caustic=texture2D(pattern,bands).b;
        gl_FragColor=vec4(base+caustic*effect*vec3(.040,.079,.058),opacity);
      `}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`
}

let texture: T.DataTexture | undefined
export function waterMaterial(body: WaterBody, floor: boolean, software: boolean, rings: WaterRippleUniforms, overview = false) {
  texture ??= waterPattern()
  const kind = body.id === 'northLake' ? 0 : body.id === 'museumPond' ? 1 : body.id === 'colerCreek' ? 2 : 3
  const distantPond = software && overview && body.id === 'museumPond'
  // Memorial preserves the six original lanes under its transparent surface.
  const lane = body.id === 'memorialPool' && body.shape.kind === 'rect'
    ? new T.Vector2(body.shape.x-body.shape.halfWidth,body.shape.halfWidth/3) : new T.Vector2(7052.62,2.44)
  const material = new T.ShaderMaterial({
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      time: {value: 0}, daylight: {value: 1}, wet: {value: 0}, level: {value: body.surface}, kind: {value: kind}, lane: {value: lane},
      pattern: {value: texture}, ripples: rings.entries, activeRipples: rings.active,
    },
    fog: true,
    side: floor && body.shape.kind !== 'rect' ? T.FrontSide : T.DoubleSide,
    transparent: !floor,
    depthWrite: floor,
    forceSinglePass: true,
    vertexShader: distantPond ? overviewVertex(floor) : `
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
    fragmentShader: distantPond ? overviewFragment(floor) : `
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
