// Round three, Package A: the Ozark edge. Wooded hills ring the map beyond the
// drivable plane (north and west highest), with lighter haze so they read as
// blue-green ridges rather than a white wall; a farm on the flat band south of
// the plane; limestone ledges where the creek and the pond cut the hills.
import {sunInscatter} from '../core/aerialPerspective'
import * as T from 'three'
import {WORLD_EDGE, WORLD_WEST} from '../world/campuses'
import {bluffs, farm} from './scenerySites'

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}
const noise = (x: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
  return hash(i) * (1 - u) + hash(i + 1) * u
}
const noise2 = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const h = (a: number, b: number) => hash(a * 57.3 + b * 311.7)
  return (h(i, j) * (1 - ux) + h(i + 1, j) * ux) * (1 - uy) + (h(i, j + 1) * (1 - ux) + h(i + 1, j + 1) * ux) * uy
}

const plane = {x0: WORLD_WEST, x1: WORLD_EDGE, z0: -WORLD_EDGE, z1: WORLD_EDGE}
const perimeter = 2 * (plane.x1 - plane.x0) + 2 * (plane.z1 - plane.z0)

/** A point on the plane's edge and its outward normal, `along` metres clockwise from the north-west corner. */
function edgePoint(along: number) {
  let s = ((along % perimeter) + perimeter) % perimeter
  const w = plane.x1 - plane.x0, d = plane.z1 - plane.z0
  if (s < w) return {x: plane.x0 + s, z: plane.z0, nx: 0, nz: -1}
  s -= w
  if (s < d) return {x: plane.x1, z: plane.z0 + s, nx: 1, nz: 0}
  s -= d
  if (s < w) return {x: plane.x1 - s, z: plane.z1, nx: 0, nz: 1}
  s -= w
  return {x: plane.x0, z: plane.z1 - s, nx: -1, nz: 0}
}

/** Height of the scenery hills `out` metres beyond the plane edge. North and west stand highest (to about 65 m). */
export function hillHeight(x: number, z: number, out: number) {
  const north = smooth(400, -1800, z), west = smooth(-600, -2200, x)
  const side = .45 + .55 * Math.max(north, west)
  const ridge = 30 + 26 * noise(x * .0014 + z * .0011 + 3.1) + 12 * noise(x * .0047 - z * .0039 + 7.7)
  const ramp = smooth(120, 360, out) * (1 - .25 * smooth(650, 1150, out))
  const hollows = .72 + .28 * noise2(x * .006, z * .006)
  return ramp * side * ridge * hollows + smooth(120, 300, out) * 3 * noise2(x * .03, z * .03) - .35
}

/** Tree sites on the near hill slopes, for the impostor batch (visual only). */
export function hillTreeSites(spacing = 19): {x: number; y: number; z: number; height: number; seed: number}[] {
  const out: {x: number; y: number; z: number; height: number; seed: number}[] = []
  let k = 0
  for (let along = 0; along < perimeter; along += spacing) {
    const e = edgePoint(along)
    for (let o = 135; o < 430; o += spacing * .9) {
      const seed = hash(++k * .731)
      if (seed < .18) continue
      const jitterA = (hash(k * 1.37) - .5) * spacing * .9, jitterO = (hash(k * 2.11) - .5) * spacing * .8
      const x = e.x + e.nx * (o + jitterO) + (e.nz !== 0 ? jitterA : 0), z = e.z + e.nz * (o + jitterO) + (e.nx !== 0 ? jitterA : 0)
      const y = hillHeight(x, z, o + jitterO)
      if (y < .3) continue
      out.push({x, y, z, height: 13 + hash(k * 3.7) * 9, seed})
    }
  }
  return out
}

function canopyTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const paint = canvas.getContext('2d')!
  paint.fillStyle = '#5f7a4a'
  paint.fillRect(0, 0, size, size)
  let s = 77
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  // Crowns seen from afar: lit tops and shaded gaps, wrapping on both axes.
  for (let i = 0; i < 260; i++) {
    const x = r() * size, y = r() * size, radius = 6 + r() * 13, light = .7 + r() * .55
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      const g = paint.createRadialGradient(x + dx - radius * .3, y + dy - radius * .3, radius * .1, x + dx, y + dy, radius)
      g.addColorStop(0, `rgba(${Math.round(120 * light)},${Math.round(150 * light)},${Math.round(92 * light)},.9)`)
      g.addColorStop(.7, `rgba(${Math.round(70 * light)},${Math.round(98 * light)},${Math.round(56 * light)},.8)`)
      g.addColorStop(1, 'rgba(40,58,34,0)')
      paint.fillStyle = g
      paint.fillRect(x + dx - radius, y + dy - radius, radius * 2, radius * 2)
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  texture.name = 'Canopy far crowns'
  return texture
}

/**
 * Fog for far scenery: reaches further than the town fog and never fully
 * whites out; what it does add leans blue-green, the way Ozark ridges fade.
 */
export const FAR_FOG = `#ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth * .5 );
      #else
        float fogFactor = smoothstep( fogNear, fogFar * 1.9, vFogDepth ) * .82;
      #endif
      // Distant Ozark woods read blue-green-grey, darker than the town haze.
      vec3 farFogColor = mix( fogColor, vec3( dot( fogColor, vec3( .3, .59, .11 ) ) ) * vec3( .64, .76, .80 ), .7 );
      ${sunInscatter('farFogColor')}
      gl_FragColor.rgb = mix( gl_FragColor.rgb, farFogColor, fogFactor );
      #endif`

/** Lighter, longer haze for far scenery: hills fade to blue-green, not to a white wall. */
function farHaze(material: T.Material, key: string, crownMap?: T.Texture) {
  material.onBeforeCompile = shader => {
    if (crownMap) {
      shader.uniforms.crownMap = {value: crownMap}
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vSceneryWorld;`).replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vSceneryWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D crownMap;
        varying vec3 vSceneryWorld;`).replace('#include <color_fragment>', `#include <color_fragment>
        vec3 crowns = texture2D(crownMap, vSceneryWorld.xz / 46.0).rgb * texture2D(crownMap, vSceneryWorld.xz / 317.0 + .37).rgb;
        diffuseColor.rgb *= mix(vec3(1.0), crowns * 4.2, smoothstep(.2, 1.0, vSceneryCrown));`)
        .replace('varying vec3 vSceneryWorld;', 'varying vec3 vSceneryWorld;\nvarying float vSceneryCrown;')
      shader.vertexShader = shader.vertexShader.replace('varying vec3 vSceneryWorld;', 'varying vec3 vSceneryWorld;\nattribute float aCrown;\nvarying float vSceneryCrown;')
        .replace('vSceneryWorld = (modelMatrix', 'vSceneryCrown = aCrown;\n        vSceneryWorld = (modelMatrix')
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', FAR_FOG)
  }
  material.customProgramCacheKey = () => key
}

export class Scenery {
  readonly hills: T.Mesh
  readonly props: T.Mesh
  private readonly crowns = canopyTexture()
  constructor(scene: T.Scene) {
    this.hills = new T.Mesh(this.hillGeometry(), new T.MeshLambertMaterial({vertexColors: true}))
    farHaze(this.hills.material as T.Material, 'canopy-far-hills', this.crowns)
    this.hills.name = 'Canopy Ozark hills'
    this.props = new T.Mesh(this.propGeometry(), new T.MeshLambertMaterial({vertexColors: true}))
    farHaze(this.props.material as T.Material, 'canopy-far-props')
    this.props.name = 'Canopy farm and bluffs'
    for (const mesh of [this.hills, this.props]) {
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      mesh.visible = false
      mesh.receiveShadow = true
      scene.add(mesh)
    }
    this.props.castShadow = true
  }
  private hillGeometry() {
    const offsets = [0, 70, 125, 170, 220, 280, 350, 430, 530, 660, 820, 1020, 1300]
    const step = 44, columns = Math.ceil(perimeter / step)
    const positions: number[] = [], colors: number[] = [], crowns: number[] = [], index: number[] = []
    const forest = new T.Color(0x47643a), forestLight = new T.Color(0x6a8550), pasture = new T.Color(0x86985c), stone = new T.Color(0x9d9884)
    const color = new T.Color()
    for (let c = 0; c <= columns; c++) {
      const along = c * step, e = edgePoint(along)
      for (let r = 0; r < offsets.length; r++) {
        const o = offsets[r]
        // Corners: sweep the outer rows round so the ring stays closed.
        const cornerX = e.nz !== 0 ? 0 : 0
        const x = e.x + e.nx * o + cornerX, z = e.z + e.nz * o
        const y = hillHeight(x, z, o)
        positions.push(x, y, z)
        const wooded = smooth(110, 230, o)
        const n = noise2(x * .004, z * .004)
        color.copy(pasture).lerp(forest.clone().lerp(forestLight, n), wooded)
        const slope = Math.abs(hillHeight(x + 30, z + 30, o + 30) - y) / 42
        color.lerp(stone, smooth(.75, 1.25, slope) * .45)
        colors.push(color.r, color.g, color.b)
        crowns.push(wooded)
      }
    }
    const rows = offsets.length
    for (let c = 0; c < columns; c++) for (let r = 0; r < rows - 1; r++) {
      const a = c * rows + r, b = (c + 1) * rows + r
      index.push(a, a + 1, b, b, a + 1, b + 1)
    }
    // Close the four corners with fans so no gap shows between the sides.
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('aCrown', new T.Float32BufferAttribute(crowns, 1))
    geometry.setIndex(index)
    this.closeCorners(geometry, offsets)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    return geometry
  }
  /** Adds corner patches: a quarter disc of hills around each plane corner. */
  private closeCorners(geometry: T.BufferGeometry, offsets: readonly number[]) {
    const positions = Array.from(geometry.getAttribute('position').array as Float32Array)
    const colors = Array.from(geometry.getAttribute('color').array as Float32Array)
    const crowns = Array.from(geometry.getAttribute('aCrown').array as Float32Array)
    const index = Array.from(geometry.getIndex()!.array as Uint32Array | Uint16Array)
    const corners = [
      {x: plane.x0, z: plane.z0, a0: Math.PI, a1: Math.PI * 1.5},
      {x: plane.x1, z: plane.z0, a0: Math.PI * 1.5, a1: Math.PI * 2},
      {x: plane.x1, z: plane.z1, a0: 0, a1: Math.PI * .5},
      {x: plane.x0, z: plane.z1, a0: Math.PI * .5, a1: Math.PI},
    ]
    const forest = new T.Color(0x47643a), pasture = new T.Color(0x86985c), color = new T.Color()
    for (const corner of corners) {
      const steps = 8, start = positions.length / 3
      for (let i = 0; i <= steps; i++) {
        const a = corner.a0 + (corner.a1 - corner.a0) * i / steps
        for (const o of offsets) {
          const x = corner.x + Math.cos(a) * o, z = corner.z + Math.sin(a) * o
          positions.push(x, hillHeight(x, z, o), z)
          color.copy(pasture).lerp(forest, smooth(110, 230, o))
          colors.push(color.r, color.g, color.b)
          crowns.push(smooth(110, 230, o))
        }
      }
      const rows = offsets.length
      for (let i = 0; i < steps; i++) for (let r = 0; r < rows - 1; r++) {
        const a = start + i * rows + r, b = start + (i + 1) * rows + r
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('aCrown', new T.Float32BufferAttribute(crowns, 1))
    geometry.setIndex(index)
  }
  private propGeometry() {
    const parts: T.BufferGeometry[] = []
    const put = (g: T.BufferGeometry, color: number, x: number, y: number, z: number, yaw = 0, jitter = 0) => {
      g.rotateY(yaw)
      g.translate(x, y, z)
      const c = new T.Color(color)
      const n = g.getAttribute('position').count, data = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const k = 1 + (jitter ? (hash(i * .37 + x * .11 + z * .07) - .5) * jitter : 0)
        data[i * 3] = c.r * k; data[i * 3 + 1] = c.g * k; data[i * 3 + 2] = c.b * k
      }
      g.setAttribute('color', new T.BufferAttribute(data, 3))
      g.deleteAttribute('uv')
      parts.push(g.index ? g.toNonIndexed() : g)
    }
    // Pasture: a lighter mown field with a white board fence.
    const p = farm.pasture
    put(new T.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0).rotateX(-Math.PI / 2), 0x93a15e, (p.x0 + p.x1) / 2, -.05, (p.z0 + p.z1) / 2)
    const fence = (x0: number, z0: number, x1: number, z1: number) => {
      const length = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0)
      for (const h of [.55, .95, 1.35]) put(new T.BoxGeometry(.06, .16, length), 0xeeeadf, (x0 + x1) / 2, h, (z0 + z1) / 2, yaw)
      for (let t = 0; t <= length; t += 2.6) {
        const x = x0 + (x1 - x0) * t / length, z = z0 + (z1 - z0) * t / length
        put(new T.BoxGeometry(.14, 1.5, .14), 0xe4dfd2, x, .7, z)
      }
    }
    fence(p.x0, p.z0, p.x1, p.z0)
    fence(p.x0, p.z0, p.x0, p.z1)
    fence(p.x1, p.z0, p.x1, p.z1)
    // A red gambrel barn with white trim, a silo, two long poultry houses.
    const b = farm.barn
    put(new T.BoxGeometry(b.w, b.h * .55, b.d), 0x9b2f24, b.x, b.h * .275, b.z, b.yaw, .06)
    const roof = new T.CylinderGeometry(b.w * .56, b.w * .56, b.d + .6, 4, 1, false, Math.PI / 4).rotateZ(Math.PI / 2).rotateY(Math.PI / 2)
    roof.scale(1, .62, 1)
    put(roof, 0x4b4d4f, b.x, b.h * .55, b.z, b.yaw)
    put(new T.BoxGeometry(4.2, 4.6, .2), 0xf2eee6, b.x + Math.sin(b.yaw) * (b.d / 2 + .05), 2.3, b.z + Math.cos(b.yaw) * (b.d / 2 + .05), b.yaw)
    put(new T.CylinderGeometry(farm.silo.r, farm.silo.r, farm.silo.h, 12), 0xb9bdbd, farm.silo.x, farm.silo.h / 2, farm.silo.z)
    put(new T.SphereGeometry(farm.silo.r, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x9aa0a2, farm.silo.x, farm.silo.h, farm.silo.z)
    for (const house of farm.poultry) {
      put(new T.BoxGeometry(house.w, house.h * .6, house.d), 0xe9e6dc, house.x, house.h * .3, house.z, house.yaw, .04)
      const top = new T.CylinderGeometry(house.w * .6, house.w * .6, house.d, 4, 1, false, Math.PI / 4).rotateX(Math.PI / 2)
      top.scale(1, .35, 1)
      put(top, 0xa7aaa6, house.x, house.h * .6, house.z, house.yaw)
      for (let f = -1; f <= 1; f += 2) put(new T.CylinderGeometry(.9, .9, .6, 10).rotateX(Math.PI / 2), 0x55585a, house.x + Math.sin(house.yaw) * f * house.d * .51, house.h * .35, house.z + Math.cos(house.yaw) * f * house.d * .51, house.yaw)
    }
    for (const [i, bale] of farm.bales.entries()) {
      put(new T.CylinderGeometry(.85, .85, 1.25, 12).rotateZ(Math.PI / 2), 0xc9ab66, bale.x, .83, bale.z, i * .7, .1)
    }
    // Limestone ledges: stacked, set-back beds with dark seams between them.
    for (const [index, bluff] of bluffs.entries()) {
      const length = Math.hypot(bluff.x1 - bluff.x0, bluff.z1 - bluff.z0)
      const yaw = Math.atan2(bluff.x1 - bluff.x0, bluff.z1 - bluff.z0)
      const nx = Math.sin(bluff.face), nz = Math.cos(bluff.face)
      let y = bluff.base, bed = 0
      while (y < bluff.height + bluff.base) {
        const thick = .45 + hash(index * 9 + bed * 1.7) * .6
        const back = bed * .32 + hash(index * 3 + bed) * .25
        for (let t = 0; t < length;) {
          const piece = 1.8 + hash(index * 31 + bed * 7 + t) * 3.2, along = Math.min(piece, length - t)
          const cx = bluff.x0 + (bluff.x1 - bluff.x0) * (t + along / 2) / length - nx * back
          const cz = bluff.z0 + (bluff.z1 - bluff.z0) * (t + along / 2) / length - nz * back
          const shade = [0xb0aa95, 0xa39d88, 0xbab39d, 0x98937f][Math.floor(hash(t * 1.3 + bed + index) * 4)]
          const depth = 2.4 + hash(t + bed * 2.2) * 1.5
          put(new T.BoxGeometry(along * .97, thick * .9, depth), shade, cx - nx * depth * .4, y + thick * .45, cz - nz * depth * .4, yaw, .12)
          t += along
        }
        y += thick
        bed++
      }
    }
    const merged = mergeColored(parts)
    for (const part of parts) part.dispose()
    return merged
  }
  update(visible: boolean) {
    this.hills.visible = this.props.visible = visible
  }
  dispose() {
    for (const mesh of [this.hills, this.props]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      ;(mesh.material as T.Material).dispose()
    }
    this.crowns.dispose()
  }
}

function mergeColored(parts: readonly T.BufferGeometry[]) {
  let count = 0
  for (const part of parts) count += part.getAttribute('position').count
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3)
  let offset = 0
  for (const part of parts) {
    const n = part.getAttribute('position').count
    position.set(part.getAttribute('position').array as Float32Array, offset * 3)
    normal.set(part.getAttribute('normal').array as Float32Array, offset * 3)
    color.set(part.getAttribute('color').array as Float32Array, offset * 3)
    offset += n
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3))
  geometry.setAttribute('color', new T.BufferAttribute(color, 3))
  geometry.computeBoundingSphere()
  return geometry
}
