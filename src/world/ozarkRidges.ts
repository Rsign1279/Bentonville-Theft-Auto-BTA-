import {BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector2, type Color, type Vector3} from 'three'
import {mieLobe} from '../core/aerialPerspective'
import {ozarkCrest} from './ozarkAtmosphere'

const TAU = Math.PI * 2
const DEG = Math.PI / 180

/**
 * Four ridge lines, farthest first. That is also the draw order: every vertex is
 * written at the far plane, so nearer layers paint over farther ones.
 * `mean` and `swing` are degrees of elevation seen from the valley floor.
 * `radius` only sets how much a layer shifts as the viewer travels.
 */
const layers = [
  {radius: 3400, mean: 3.5, swing: 1.6, macro: 0, frequency: 2.3, floor: -2, spurs: 23, crowns: .05},
  {radius: 2500, mean: 2.6, swing: 1.35, macro: 0, frequency: 3.6, floor: -3, spurs: 31, crowns: .09},
  {radius: 1750, mean: 1.8, swing: 1.15, macro: 1, frequency: 5.1, floor: -5, spurs: 43, crowns: .17},
  {radius: 1100, mean: 1.0, swing: .9, macro: 2, frequency: 7.3, floor: -10, spurs: 59, crowns: .30},
] as const

/** Rows from the crest (0) down to the foot (1) of each ridge face. */
const rows = [0, .07, .17, .31, .5, 1]

function hash(x: number, y: number) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const low = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * u
  const high = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * u
  return low + (high - low) * v
}

/** Octaves sampled around a circle, so the profile closes on itself. Range about -1..1. */
function circularNoise(turn: number, frequency: number, octaves: number, seed: number) {
  let sum = 0, weight = 1, total = 0
  for (let octave = 0; octave < octaves; octave++) {
    const f = frequency * 2 ** octave
    sum += weight * (noise(Math.cos(turn * TAU) * f + seed + octave * 17.3, Math.sin(turn * TAU) * f + seed * 1.7) * 2 - 1)
    total += weight
    weight *= .53
  }
  return sum / total
}

const paintedElevation = (turn: number, layer: number) => (128 - ozarkCrest(turn, layer)) * 180 / 256
const paintedMeans = [0, 1, 2].map(layer => {
  let sum = 0
  for (let i = 0; i < 256; i++) sum += paintedElevation(i / 256, layer)
  return sum / 256
})

/** Crest elevation in degrees at a compass turn (same convention as the sky atlas). */
export function ridgeElevation(turn: number, layer: number) {
  const {mean, swing, macro, frequency, crowns} = layers[layer]
  // The broad shape follows the sky atlas, so sky-lit reflections stay in step.
  const broad = (paintedElevation(turn, macro) - paintedMeans[macro]) * .22
  const relief = circularNoise(turn, frequency, 5, 11 + layer * 29) * swing * 1.7
  // Flat-topped bluffs and saddles of the plateau, then a fringe of tree crowns.
  const bluff = Math.max(0, circularNoise(turn, frequency * 2.6, 2, 71 + layer * 13)) * swing * .55
  const fringe = circularNoise(turn, 150 + layer * 18, 2, 5 + layer) * crowns
  return Math.max(.25, mean + broad + relief + bluff) + fringe
}

function ridgeGeometry(columns: number) {
  const stride = columns + 1
  const count = layers.length * stride * rows.length
  const position = new Float32Array(count * 3), surface = new Float32Array(count * 4)
  const indices: number[] = []
  layers.forEach((layer, l) => {
    const base = l * stride * rows.length
    for (let c = 0; c <= columns; c++) {
      const turn = (c % columns) / columns
      const crest = ridgeElevation(turn, l)
      for (let r = 0; r < rows.length; r++) {
        const drop = rows[r]
        const elevation = crest + (layer.floor - crest) * drop
        // Spurs step toward the viewer and hollows fall back. They slant as they
        // descend, which gives the face its folded, sculpted light.
        const slant = turn + drop * .021 * (l % 2 ? 1 : -1)
        const spur = 1 - Math.abs(circularNoise(slant, layer.spurs / TAU, 3, 41 + l * 7))
        const depth = layer.radius * drop * (.12 + .3 * spur * spur)
        const radius = layer.radius - (r === rows.length - 1 ? layer.radius * .2 : depth)
        const i = base + r * stride + c
        position.set([-Math.cos(turn * TAU) * radius, Math.tan(elevation * DEG) * radius,
          Math.sin(turn * TAU) * radius], i * 3)
        surface.set([l, drop, c / columns, elevation], i * 4)
      }
    }
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < columns; c++) {
      const a = base + r * stride + c, b = a + stride
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('surface', new BufferAttribute(surface, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // Face every normal back toward the viewer and close the seam's shading.
  const normal = geometry.getAttribute('normal') as BufferAttribute
  for (let i = 0; i < count; i++) {
    const inward = -(normal.getX(i) * position[i * 3] + normal.getZ(i) * position[i * 3 + 2])
    if (inward < 0) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i))
  }
  for (let start = 0; start < count; start += stride) {
    const x = (normal.getX(start) + normal.getX(start + columns)) / 2
    const y = (normal.getY(start) + normal.getY(start + columns)) / 2
    const z = (normal.getZ(start) + normal.getZ(start + columns)) / 2
    normal.setXYZ(start, x, y, z)
    normal.setXYZ(start + columns, x, y, z)
  }
  return geometry
}

/** The sky's live colour uniforms. Sharing them keeps the hills in the same light and weather. */
export type RidgeLight = {
  distant: {value: Color}
  middleRidge: {value: Color}
  ridge: {value: Color}
  lower: {value: Color}
  sunlight: {value: Color}
  solar: {value: Vector3}
  sunBlend: {value: number}
  aerialHaze: {value: Color}
  aerialLoft: {value: number}
}

/**
 * The Ozark skyline as layered ridge geometry: one draw call, no per-frame CPU
 * work. It is depth tested at the far plane, so it only fills pixels that would
 * otherwise show sky and can never cut into streets, buildings or the Square.
 */
export function createOzarkRidges(light: RidgeLight, options: {software: boolean; haze: boolean; anchor: readonly [number, number]}) {
  const material = new ShaderMaterial({
    name: 'Ozark ridge relief',
    uniforms: {
      distant: light.distant, middleRidge: light.middleRidge, ridge: light.ridge, lower: light.lower,
      sunlight: light.sunlight, solar: light.solar, sunBlend: light.sunBlend,
      aerialHaze: light.aerialHaze, aerialLoft: light.aerialLoft,
      anchor: {value: new Vector2(...options.anchor)},
      haze: {value: options.haze ? 1 : 0},
    },
    defines: options.software ? {} : {FOREST_GRAIN: ''},
    side: DoubleSide, depthWrite: false, toneMapped: false, fog: false,
    vertexShader: `
      attribute vec4 surface;
      uniform vec2 anchor;
      varying vec4 face;
      varying vec3 slope;
      varying vec3 bearing;
      void main() {
        face = surface;
        slope = normal;
        // Ridges ride with the viewer and drift a little against their travel.
        vec2 shift = clamp(cameraPosition.xz - anchor, -1500., 1500.) * .2;
        bearing = vec3(position.x - shift.x, position.y, position.z - shift.y);
        vec3 seen = mat3(viewMatrix) * bearing;
        gl_Position = (projectionMatrix * vec4(seen, 1.)).xyww;
      }`,
    fragmentShader: `
      uniform vec3 distant, middleRidge, ridge, lower, sunlight, solar, aerialHaze;
      uniform float sunBlend, aerialLoft, haze;
      varying vec4 face;
      varying vec3 slope;
      varying vec3 bearing;
      ${mieLobe}
      #ifdef FOREST_GRAIN
      float cell(vec2 p, float period) {
        p.x = mod(p.x, period);
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float grove(vec2 p, float period) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(cell(i, period), cell(i + vec2(1., 0.), period), f.x),
          mix(cell(i + vec2(0., 1.), period), cell(i + vec2(1.), period), f.x), f.y);
      }
      #endif
      void main() {
        float layer = face.x, drop = face.y;
        vec3 ink;
        float mist, relief;
        if (layer < .5) {
          ink = mix(distant, lower, .25);
          mist = .45 + .4 * aerialLoft;
          relief = .12;
        } else if (layer < 1.5) {
          ink = distant;
          mist = .42 + .44 * aerialLoft;
          relief = .26;
        } else if (layer < 2.5) {
          ink = middleRidge;
          mist = .35 + .52 * aerialLoft;
          relief = .42;
        } else {
          ink = ridge;
          mist = .27 + .65 * aerialLoft;
          relief = .56;
        }
        float facing = dot(normalize(slope), solar);
        float lit = smoothstep(-.45, .8, facing);
        ink *= 1. + (lit - .5) * relief * sunBlend;
        ink += sunlight * ink * max(0., facing) * relief * .35 * sunBlend;
        #ifdef FOREST_GRAIN
        float woods = grove(vec2(face.z * 720., face.w * 3.4), 720.) * .62
          + grove(vec2(face.z * 2160., face.w * 9.), 2160.) * .38;
        ink *= 1. + (woods - .5) * relief * .9 * (1. - .6 * aerialLoft);
        #endif
        // Blue scatters in first with distance, so each farther layer cools.
        ink = mix(ink, aerialHaze, (1. - pow(vec3(1. - mist), vec3(.82, 1., 1.24))) * haze);
        // Valley air pools at the foot of each ridge and separates the next one.
        float valley = smoothstep(.04, .5, drop) * (1. - step(2.5, layer));
        ink = mix(ink, mix(lower, aerialHaze, haze), valley * .2);
        // The nearest foot settles into the sky's own below-horizon colour.
        float foot = smoothstep(.5, 1., drop) * step(2.5, layer);
        ink = mix(ink, mix(ridge, aerialHaze, haze * .12), foot);
        // Sunward haze glows: the far layers hold the most air.
        ink *= 1. + (sunlight * 1.3 - .35) * mieLobe(dot(normalize(bearing), solar))
          * mix(.42, .24, layer / 3.) * sunBlend;
        gl_FragColor = vec4(ink, 1.);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new Mesh(ridgeGeometry(options.software ? 192 : 384), material)
  mesh.name = 'Ozark ridge relief'
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  // Just after the sky (9000), before anything transparent.
  mesh.renderOrder = 9001
  return mesh
}
