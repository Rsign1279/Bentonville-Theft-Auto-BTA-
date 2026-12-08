import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {surfaceMaterial} from '../core/remasterRendering'
import {buildings, type Footprint} from './mapData'
import {lightSoftwareWorldVertices} from './lowWorldLighting'

// The white Five & Dime and the red Terry Block retain the original
// adjacent lots so the shop entrance and collision layout stay aligned.
const HERO = 'FIVE & DIME'
const NEIGHBOUR = 'PAPER & INK'

const HERO_LOT: Footprint = buildings.find(b => b.label === HERO) ?? {x: -57, z: 5, w: 22, d: 20, h: 8.5, style: 'dime', face: 'E', label: HERO}
const NEIGHBOUR_LOT: Footprint = buildings.find(b => b.label === NEIGHBOUR) ?? {x: -57, z: 22, w: 22, d: 12, h: 9.5, style: 'shop', face: 'E', label: NEIGHBOUR}

const OZARK = 0xb0603f
const STONE = 0xc9c2ae
const MARBLE = 0xd4cebc
const CREAM = 0xe6dfca
const COPPER = 0xe8e3d4
const IRON = 0x2e322f
const BRASS = 0xb08d4a
const AWNING = 0xa8382f
const STUCCO = 0xded6c0
const PALE = 0xe9e3d3

type V3 = readonly [number, number, number]

const PX = 1, NX = 2, PZ = 4, NZ = 8, PY = 16, NY = 32

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const hash = (seed: number) => {
  let v = seed >>> 0
  return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296 }
}
const pick = <A>(a: A[], r: () => number) => a[Math.floor(r() * a.length)]
const shade = (hex: number, k: number) => new T.Color(hex).multiplyScalar(k).getHex()

/* ------------------------------------------------------------------ textures */

function canvas2d(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width; c.height = height
  return [c, c.getContext('2d')!] as const
}

function tex(c: HTMLCanvasElement, repeat = true) {
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}

// Lettering and window glass use one atlas for both color and emission.
function reuseAtlasForEmission(shader: T.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
    'totalEmissiveRadiance *= sampledDiffuseColor.rgb;')
}

/** Preserve each finish's repeat, mip levels and anisotropy in the same draw. */
function finishMaterial(copper: T.Texture, stucco: T.Texture, awning: T.Texture) {
  const material = new T.MeshLambertMaterial({map: copper, vertexColors: true})
  material.onBeforeCompile = shader => {
    shader.uniforms.stuccoFinish = {value: stucco}
    shader.uniforms.awningFinish = {value: awning}
    shader.vertexShader = 'attribute float finishLayer;\nflat varying float vFinishLayer;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vFinishLayer = finishLayer;')
    shader.fragmentShader = 'uniform sampler2D stuccoFinish, awningFinish;\nflat varying float vFinishLayer;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        // Take gradients before choosing the texture so repetition keeps the
        // original mip selection, even where two finishes meet at an edge.
        vec2 finishDx = dFdx(vMapUv), finishDy = dFdy(vMapUv);
        if (vFinishLayer < .5) diffuseColor *= textureGrad(map, vMapUv, finishDx, finishDy);
        else if (vFinishLayer < 1.5) diffuseColor *= textureGrad(stuccoFinish, vMapUv, finishDx, finishDy);
        else diffuseColor *= textureGrad(awningFinish, vMapUv, finishDx, finishDy);
      `)
  }
  material.customProgramCacheKey = () => 'terry-block-finishes'
  return material
}

/** 16 upper-storey window interiors. Lit variants carry their own lamp glow. */
function sashAtlas(cell: number) {
  const cols = 4
  const [c, g] = canvas2d(cell * cols, cell * cols)
  for (let n = 0; n < 16; n++) {
    const r = hash(4421 + n * 977)
    const ox = (n % cols) * cell, oy = Math.floor(n / cols) * cell
    g.save(); g.translate(ox, oy); g.beginPath(); g.rect(0, 0, cell, cell); g.clip()
    const variant = n % 8
    const lit = variant === 0 || variant === 2 || variant === 3 || variant === 4 || variant === 6
    const sky = g.createLinearGradient(0, 0, cell * .5, cell)
    sky.addColorStop(0, lit ? '#8d7a5f' : '#2b3a45')
    sky.addColorStop(.42, lit ? '#6d5238' : '#1b2731')
    sky.addColorStop(1, lit ? '#4d3724' : '#141d25')
    g.fillStyle = sky; g.fillRect(0, 0, cell, cell)
    if (lit) {
      const warm = g.createRadialGradient(cell * .5, cell * .3, 8, cell * .5, cell * .42, cell * .78)
      warm.addColorStop(0, 'rgba(255,214,152,.62)')
      warm.addColorStop(.55, 'rgba(238,168,96,.20)')
      warm.addColorStop(1, 'rgba(238,168,96,0)')
      g.fillStyle = warm; g.fillRect(0, 0, cell, cell)
    }
    // ceiling line and a floor band give the room a horizon
    g.fillStyle = lit ? 'rgba(56,38,26,.55)' : 'rgba(10,14,18,.6)'
    g.fillRect(0, 0, cell, cell * .13)
    g.fillRect(0, cell * .74, cell, cell * .26)
    if (variant === 1 || variant === 5 || variant === 7) {
      for (let i = 0; i < 5; i++) {
        const x = r() * cell, w = 12 + r() * 30
        const s = g.createLinearGradient(x, 0, x + w, cell)
        s.addColorStop(0, 'rgba(198,222,232,0)')
        s.addColorStop(.5, `rgba(198,222,232,${.10 + r() * .10})`)
        s.addColorStop(1, 'rgba(198,222,232,0)')
        g.fillStyle = s; g.fillRect(x, 0, w, cell)
      }
    }
    if (variant === 0) {
      g.fillStyle = 'rgba(28,20,15,.62)'; g.fillRect(cell * .12, cell * .28, cell * .22, cell * .3)
      g.strokeStyle = 'rgba(226,198,150,.55)'; g.lineWidth = 5
      g.strokeRect(cell * .12, cell * .28, cell * .22, cell * .3)
      g.fillStyle = 'rgba(38,28,20,.7)'; g.fillRect(cell * .62, cell * .46, cell * .3, cell * .2)
      const lamp = g.createRadialGradient(cell * .7, cell * .26, 2, cell * .7, cell * .3, cell * .26)
      lamp.addColorStop(0, 'rgba(255,236,192,.95)'); lamp.addColorStop(1, 'rgba(255,206,140,0)')
      g.fillStyle = lamp; g.fillRect(cell * .4, 0, cell * .6, cell * .62)
    }
    if (variant === 2) {
      for (let i = 0; i < 22; i++) {
        const x = i * (cell / 22)
        g.fillStyle = i % 2 ? 'rgba(241,224,196,.30)' : 'rgba(226,206,178,.20)'
        g.fillRect(x, 0, cell / 44, cell)
      }
      g.fillStyle = 'rgba(120,92,62,.22)'; g.fillRect(0, 0, cell, cell * .1)
    }
    if (variant === 3) {
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i % 2 ? 'rgba(226,208,176,.34)' : 'rgba(196,176,146,.26)'
        g.fillRect(0, i * cell * .052, cell, cell * .028)
      }
      const glow = g.createLinearGradient(0, cell * .62, 0, cell)
      glow.addColorStop(0, 'rgba(255,206,140,0)'); glow.addColorStop(1, 'rgba(255,206,140,.30)')
      g.fillStyle = glow; g.fillRect(0, cell * .62, cell, cell * .38)
    }
    if (variant === 4) {
      g.fillStyle = 'rgba(30,22,16,.66)'; g.fillRect(cell * .06, cell * .4, cell * .88, cell * .06)
      for (let i = 0; i < 6; i++) {
        const x = cell * (.08 + i * .14)
        g.fillStyle = `rgba(${120 + r() * 90 | 0},${86 + r() * 60 | 0},${48 + r() * 40 | 0},.72)`
        g.fillRect(x, cell * (.34 + r() * .05), cell * .06, cell * .06)
      }
      const lamp = g.createRadialGradient(cell * .2, cell * .62, 2, cell * .2, cell * .66, cell * .3)
      lamp.addColorStop(0, 'rgba(255,224,168,.9)'); lamp.addColorStop(1, 'rgba(255,196,120,0)')
      g.fillStyle = lamp; g.fillRect(0, cell * .32, cell * .56, cell * .68)
    }
    if (variant === 5) {
      g.fillStyle = 'rgba(12,18,14,.72)'
      g.beginPath(); g.ellipse(cell * .62, cell * .52, cell * .16, cell * .3, .2, 0, Math.PI * 2); g.fill()
      g.fillStyle = 'rgba(10,14,12,.85)'; g.fillRect(cell * .6, cell * .7, cell * .05, cell * .3)
    }
    if (variant === 6) {
      for (const y of [.3, .48, .66]) {
        g.fillStyle = 'rgba(26,19,13,.7)'; g.fillRect(cell * .05, cell * y, cell * .9, cell * .04)
        for (let i = 0; i < 9; i++) {
          g.fillStyle = `rgba(${110 + r() * 110 | 0},${80 + r() * 80 | 0},${52 + r() * 50 | 0},.8)`
          g.fillRect(cell * (.07 + i * .1), cell * (y - .1), cell * .07, cell * .1)
        }
      }
    }
    const sheen = g.createLinearGradient(0, 0, cell * .8, cell)
    sheen.addColorStop(0, 'rgba(214,232,238,.16)')
    sheen.addColorStop(.5, 'rgba(214,232,238,.03)')
    sheen.addColorStop(1, 'rgba(214,232,238,.10)')
    g.fillStyle = sheen; g.fillRect(0, 0, cell, cell)
    g.restore()
  }
  return tex(c)
}

/** Hand-lettered shopfront lettering on a transparent band, for the fascia. */
const SIGN_WIDTH = 1024
const SIGN_HEIGHT = 128
const SIGN_COLUMNS = 2
const SIGN_ROWS = 8

function lettering(g: CanvasRenderingContext2D, text: string, sub: string, ink: string) {
  const family = text.includes("WALTON'S") ? 'Arial, sans-serif' : 'Georgia, serif'
  const fit = (value: string, weight: string, max: number, start: number) => {
    let size = start
    for (; size > 12; size -= 2) { g.font = `${weight} ${size}px ${family}`; if (g.measureText(value).width <= max) break }
    return size
  }
  const r = hash(text.length * 7919 + 13)
  const draw = (value: string, weight: string, size: number, cy: number, fill: string, spread: number) => {
    g.font = `${weight} ${size}px ${family}`
    g.textAlign = 'left'; g.textBaseline = 'middle'
    const widths = [...value].map(ch => g.measureText(ch).width)
    const total = widths.reduce((a, b) => a + b, 0) + spread * (value.length - 1)
    let x = (SIGN_WIDTH - total) / 2
    for (let i = 0; i < value.length; i++) {
      const ch = value[i], w = widths[i]
      g.save()
      g.translate(x + w / 2, cy + (r() - .5) * size * .05)
      g.rotate((r() - .5) * .014)
      if (fill === 'shadow') {
        g.fillStyle = 'rgba(60,34,22,.45)'
        g.fillText(ch, -w / 2, size * .04)
      } else {
        g.fillStyle = fill
        g.fillText(ch, -w / 2, 0)
      }
      g.restore()
      x += w + spread
    }
  }
  const main = fit(text, '700', SIGN_WIDTH * .9, 86)
  draw(text, '700', main, sub ? 47 : 64, 'shadow', 2.5)
  draw(text, '700', main, sub ? 47 : 64, ink, 2.5)
  if (sub) {
    const small = fit(sub, '600', SIGN_WIDTH * .5, 25)
    draw(sub, '600', small, 103, 'shadow', 4.5)
    draw(sub, '600', small, 103, ink, 4.5)
  }
}

/** Painted copper: near-white multiplier with vertical weathering and panel joints. */
function copperMap() {
  const [c, g] = canvas2d(512, 512)
  const r = hash(3391)
  g.fillStyle = '#f6f3ea'; g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 90; i++) {
    const x = r() * 512, w = 2 + r() * 26
    const grad = g.createLinearGradient(x, 0, x + w, 512)
    grad.addColorStop(0, 'rgba(190,188,178,0)')
    grad.addColorStop(.5, `rgba(184,182,172,${.05 + r() * .09})`)
    grad.addColorStop(1, 'rgba(190,188,178,0)')
    g.fillStyle = grad; g.fillRect(x, 0, w, 512)
  }
  g.strokeStyle = 'rgba(150,148,138,.35)'; g.lineWidth = 2
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.stroke() }
  return tex(c)
}

/** Fine trowelled stucco, used as a near-neutral albedo multiplier. */
function stuccoMap() {
  const [c, g] = canvas2d(256, 256)
  const r = hash(6121)
  g.fillStyle = '#f2eee4'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2600; i++) {
    const x = r() * 256, y = r() * 256, s = 1 + r() * 3
    g.fillStyle = `rgba(${r() > .5 ? 232 : 246},${r() > .5 ? 226 : 242},${r() > .5 ? 212 : 230},${.18 + r() * .3})`
    g.fillRect(x, y, s, s)
  }
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = `rgba(206,198,182,${.10 + r() * .14})`; g.lineWidth = 1 + r() * 3
    g.beginPath()
    const y = r() * 256
    g.moveTo(r() * 60, y); g.lineTo(200 + r() * 56, y + (r() - .5) * 12); g.stroke()
  }
  const texture = tex(c)
  // Russ's CC BY 2.0 wall photograph supplies the fine tone variation. Blend
  // its seamless crop into the existing map and keep the procedural fallback.
  const photo = new Image()
  const release = () => {
    photo.onload = photo.onerror = null
    texture.removeEventListener('dispose', release)
  }
  texture.addEventListener('dispose', release)
  photo.onload = () => {
    g.save()
    g.globalCompositeOperation = 'multiply'
    g.globalAlpha = .24
    g.drawImage(photo, 0, 0, c.width, c.height)
    g.restore()
    texture.needsUpdate = true
    release()
  }
  photo.onerror = release
  photo.src = `${import.meta.env.BASE_URL}world-detail/walton-stucco.webp`
  return texture
}

/** Solid awning cloth: fine vertical weave and a soft fold every metre. */
function fabricMap() {
  const [c, g] = canvas2d(256, 256)
  const r = hash(5153)
  g.fillStyle = '#f4ecd9'; g.fillRect(0, 0, 256, 256)
  for (let x = 0; x < 256; x += 2) {
    g.fillStyle = `rgba(180,160,140,${.04 + r() * .09})`; g.fillRect(x, 0, 1, 256)
  }
  for (let y = 0; y < 256; y += 2) {
    g.fillStyle = `rgba(160,140,120,${.03 + r() * .06})`; g.fillRect(0, y, 256, 1)
  }
  const fold = g.createLinearGradient(0, 0, 256, 0)
  fold.addColorStop(0, 'rgba(120,96,80,.14)')
  fold.addColorStop(.5, 'rgba(255,250,240,.10)')
  fold.addColorStop(1, 'rgba(120,96,80,.14)')
  g.fillStyle = fold; g.fillRect(0, 0, 256, 256)
  return tex(c)
}

/** Warm vertical falloff used for shop lighting on the wall and the soffit. */
function washMap() {
  const [c, g] = canvas2d(64, 128)
  const grad = g.createLinearGradient(0, 0, 0, 128)
  grad.addColorStop(0, 'rgba(255,214,158,.85)')
  grad.addColorStop(.42, 'rgba(255,198,132,.34)')
  grad.addColorStop(1, 'rgba(255,186,116,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 64, 128)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}

function spillMap() {
  const [c, g] = canvas2d(128, 128)
  const grad = g.createRadialGradient(64,64,2,64,64,64)
  grad.addColorStop(0, 'rgba(255,208,143,.90)')
  grad.addColorStop(.45, 'rgba(255,190,116,.38)')
  grad.addColorStop(1, 'rgba(255,196,128,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}

/* ------------------------------------------------------------------- batches */

const tintCache = new Map<number, T.Color>()
const tint = (hex: number) => {
  let c = tintCache.get(hex)
  if (!c) { c = new T.Color(hex); tintCache.set(hex, c) }
  return c
}

class Batch {
  private readonly position: number[] = []
  private readonly normal: number[] = []
  private readonly uv: number[] = []
  private readonly color: number[] = []
  private readonly index: number[] = []

  constructor(readonly material: T.Material, private readonly tile = 1) {}

  get triangles() { return this.index.length / 3 }

  /** a→b→c→d counter-clockwise seen from the front; UVs from the two edge lengths. */
  quad(a: V3, b: V3, c: V3, d: V3, color: number, uvs?: [number, number][]) {
    const n = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const m = new T.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])
    n.cross(m).normalize()
    const base = this.position.length / 3
    const c3 = tint(color)
    for (const p of [a, b, c, d]) {
      this.position.push(p[0], p[1], p[2])
      this.normal.push(n.x, n.y, n.z)
      this.color.push(c3.r, c3.g, c3.b)
    }
    if (uvs) {
      for (const [u, v] of uvs) this.uv.push(u, v)
    } else {
      const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / this.tile
      const h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / this.tile
      this.uv.push(0, 0, w, 0, w, h, 0, h)
    }
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  /** Emits a quad with the winding forced so its normal agrees with `dir`. */
  quadDir(a: V3, b: V3, c: V3, d: V3, color: number, dir: V3, uvs?: [number, number][]) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const nx = e1[1] * e2[2] - e1[2] * e2[1]
    const ny = e1[2] * e2[0] - e1[0] * e2[2]
    const nz = e1[0] * e2[1] - e1[1] * e2[0]
    if (nx * dir[0] + ny * dir[1] + nz * dir[2] >= 0) this.quad(a, b, c, d, color, uvs)
    else this.quad(a, d, c, b, color, uvs ? [uvs[0], uvs[3], uvs[2], uvs[1]] : undefined)
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number, faces = 63) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1)
    const ay = Math.min(y0, y1), by = Math.max(y0, y1)
    const az = Math.min(z0, z1), bz = Math.max(z0, z1)
    if (faces & PX) this.quad([bx, ay, bz], [bx, ay, az], [bx, by, az], [bx, by, bz], color)
    if (faces & NX) this.quad([ax, ay, az], [ax, ay, bz], [ax, by, bz], [ax, by, az], color)
    if (faces & PZ) this.quad([ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz], color)
    if (faces & NZ) this.quad([bx, ay, az], [ax, ay, az], [ax, by, az], [bx, by, az], color)
    if (faces & PY) this.quad([ax, by, bz], [bx, by, bz], [bx, by, az], [ax, by, az], color)
    if (faces & NY) this.quad([ax, ay, az], [bx, ay, az], [bx, ay, bz], [ax, ay, bz], color)
  }

  /** A thin bar between two points, used for awning arms and door pulls. */
  bar(from: V3, to: V3, thickness: number, color: number) {
    const x0 = Math.min(from[0], to[0]) - thickness / 2, x1 = Math.max(from[0], to[0]) + thickness / 2
    const y0 = Math.min(from[1], to[1]) - thickness / 2, y1 = Math.max(from[1], to[1]) + thickness / 2
    const z0 = Math.min(from[2], to[2]) - thickness / 2, z1 = Math.max(from[2], to[2]) + thickness / 2
    this.box(x0, x1, y0, y1, z0, z1, color)
  }

  geometry() {
    if (!this.index.length) return null
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.color, 3))
    geometry.setIndex(this.index)
    return geometry
  }
}

function cullWallBackfaces(mesh: T.Mesh<T.BufferGeometry, T.Material>, axisCount: number) {
  const geometry = mesh.geometry
  const index = geometry.getIndex()!
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const all = Array.from(index.array)
  const faceBits = new Uint8Array(index.count / 3)
  const extents = Array.from({length:axisCount * 2}, () => ({min:Infinity,max:-Infinity}))
  for (let i = 0; i < index.count; i += 3) {
    const a = all[i], b = all[i + 1], c = all[i + 2]
    for (let axis = 0; axis < axisCount; axis++) {
      const plane = position.getComponent(a, axis), sign = normal.getComponent(a, axis)
      if (Math.abs(sign) !== 1 || position.getComponent(b, axis) !== plane || position.getComponent(c, axis) !== plane) continue
      const direction = axis * 2 + Number(sign < 0), bounds = extents[direction]
      faceBits[i / 3] = 1 << direction
      bounds.min = Math.min(plane, bounds.min)
      bounds.max = Math.max(plane, bounds.max)
      break
    }
  }

  const fullCount = all.length
  const masks = [0]
  for(let axis=0;axis<axisCount;axis++) {
    const previous = masks.slice()
    for(const direction of [axis * 2, axis * 2 + 1]) {
      if(extents[direction].min !== Infinity) for(const mask of previous) masks.push(mask | (1 << direction))
    }
  }
  if(masks.length === 1) return
  // Pack the possible directions into one resident index buffer. The original
  // order inside a range stays intact, including where trim meets the walls.
  const ranges = new Map([[0, {start:0,count:fullCount}]])
  for(const mask of masks.slice(1)) {
    const start = all.length
    for(let i=0;i<fullCount;i+=3) {
      if(!(faceBits[i/3] & mask)) all.push(all[i],all[i+1],all[i+2])
    }
    ranges.set(mask, {start,count:all.length-start})
  }
  geometry.setIndex(all)
  geometry.setDrawRange(0, fullCount)
  const inverse = new T.Matrix4()
  const view = new T.Vector3()
  const select = (camera: T.Camera, side: T.Side) => {
    let mask = 0
    if (side !== T.DoubleSide) {
      inverse.copy(mesh.matrixWorld).invert()
      const ortho = camera instanceof T.OrthographicCamera, back = side === T.BackSide
      if(ortho) view.setFromMatrixColumn(camera.matrixWorld, 2).transformDirection(inverse)
      else view.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse)
      for(let axis=0;axis<axisCount;axis++) {
        const amount = view.getComponent(axis), direction = axis * 2
        const positive = extents[direction], negative = extents[direction+1]
        // Shadow passes may invert the side used by the color pass.
        const cullPositive = ortho ? (back ? amount > 1e-4 : amount < -1e-4)
          : back ? amount > positive.max + .01 : amount < positive.min - .01
        const cullNegative = ortho ? (back ? amount < -1e-4 : amount > 1e-4)
          : back ? amount < negative.min - .01 : amount > negative.max + .01
        if(positive.min !== Infinity && cullPositive) mask |= 1 << direction
        else if(negative.min !== Infinity && cullNegative) mask |= 1 << (direction+1)
      }
    }
    const {start,count} = ranges.get(mask)!
    geometry.setDrawRange(start, count)
  }
  mesh.onBeforeRender = (_renderer, _scene, camera, _geometry, material) => select(camera, material.side)
  mesh.onBeforeShadow = (_renderer, _scene, _camera, shadowCamera, _geometry, depthMaterial) => select(shadowCamera, depthMaterial.side)
}

function staticMesh(name: string, geometry: T.BufferGeometry, material: T.Material, software: boolean) {
  geometry.computeBoundingSphere()
  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  if (material.side === T.FrontSide) cullWallBackfaces(mesh, software ? 3 : 1)
  return mesh
}

/* ------------------------------------------------------------------ geometry */

interface Block {
  z0: number
  z1: number
  front: number
  depth: number
}

const FACE_OUT = .62
const WALL_BACK = .42
const SASH_SET = .30
const STORE_BACK = .19

class Streetscape {
  readonly group = new T.Group()
  count = 0

  private readonly brick: Batch
  private readonly stone: Batch
  private readonly paint: Batch
  private readonly copper: Batch
  private readonly stucco: Batch
  private readonly fabric: Batch
  private readonly glass: Batch
  private readonly sash: Batch
  private readonly signs: Batch
  private readonly signContext: CanvasRenderingContext2D
  private readonly signCells = new Map<string, number>()
  private readonly glow: Batch
  private readonly spill: Batch
  private readonly wash: Batch
  private readonly lightOverlays: T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>[] = []
  private readonly roomMat: T.MeshLambertMaterial
  private readonly roomBatch: Batch

  private readonly mats: T.Material[] = []
  private readonly textures: T.Texture[] = []

  constructor(private readonly software: boolean) {
    const finish = software ? 'lite' : 'lit'
    const texture = software ? {resolution:128, anisotropy:1} : undefined
    const brickMat = surfaceMaterial('brick', finish, texture) as T.MeshLambertMaterial
    brickMat.vertexColors = true
    const stoneMat = surfaceMaterial('stone', finish, texture) as T.MeshLambertMaterial
    stoneMat.vertexColors = true

    const copperTexture = copperMap(), stuccoTexture = stuccoMap(), fabricTexture = fabricMap(), spillTexture = spillMap(), washTexture = washMap()
    const sashTexture = sashAtlas(software ? 192 : 384)
    const [signCanvas, signContext] = canvas2d(SIGN_WIDTH * SIGN_COLUMNS, SIGN_HEIGHT * SIGN_ROWS)
    this.signContext = signContext
    const signMap = tex(signCanvas, false)
    const signMat = new T.MeshLambertMaterial({map: signMap, emissive: 0xffffff, emissiveIntensity: .08, alphaTest: .25})
    signMat.onBeforeCompile = reuseAtlasForEmission
    this.textures.push(copperTexture, stuccoTexture, fabricTexture, spillTexture, washTexture, sashTexture, signMap)
    this.signs = new Batch(signMat)
    this.mats.push(signMat)

    const finishes = finishMaterial(copperTexture, stuccoTexture, fabricTexture)
    const sashMat = new T.MeshLambertMaterial({map: sashTexture, emissive: 0xffffff, emissiveIntensity: .1, vertexColors: true})
    sashMat.onBeforeCompile = reuseAtlasForEmission
    const glass = {color: 0xa9bcb8, transparent: true, opacity: .22, depthWrite: false}
    const glassMat = software ? new T.MeshLambertMaterial(glass) : new T.MeshPhongMaterial({...glass, specular: 0xdfeeea, shininess: 120})
    const glowMat = new T.MeshLambertMaterial({color: 0x6b5b45, emissive: 0xffd9a6, emissiveIntensity: .3})
    const spillMat = new T.MeshBasicMaterial({map: spillTexture, transparent: true, opacity: .05, depthWrite: false, blending: T.AdditiveBlending})
    const washMat = new T.MeshBasicMaterial({map: washTexture, transparent: true, opacity: .12, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, forceSinglePass: true})
    const roomMat = new T.MeshLambertMaterial({vertexColors: true, emissive: 0xffb877, emissiveIntensity: .1})
    this.mats.push(finishes, sashMat, glassMat, glowMat, spillMat, washMat, roomMat, brickMat, stoneMat)

    this.brick = new Batch(brickMat)
    this.stone = new Batch(stoneMat, 1)
    const paintMat = new T.MeshLambertMaterial({vertexColors:true})
    this.mats.push(paintMat)
    this.paint = new Batch(paintMat)
    this.copper = new Batch(finishes, 2)
    this.stucco = new Batch(finishes, 1.4)
    this.fabric = new Batch(finishes, 1.1)
    this.glass = new Batch(glassMat)
    this.sash = new Batch(sashMat)
    this.glow = new Batch(glowMat)
    this.spill = new Batch(spillMat)
    this.wash = new Batch(washMat)
    this.roomMat = roomMat
    this.roomBatch = new Batch(roomMat)
    if(software) for(const material of this.mats) {
      if(material instanceof T.MeshLambertMaterial) lightSoftwareWorldVertices(material)
    }
  }

  /* -- primitives -------------------------------------------------------- */

  private at(block: Block, depth: number) { return block.front + depth }

  /** Front face of the wall, at the outer skin. */
  private face(block: Block, za: number, zb: number, ya: number, yb: number, color: number, batch = this.brick) {
    const x = this.at(block, FACE_OUT)
    batch.quad([x, ya, zb], [x, ya, za], [x, yb, za], [x, yb, zb], color)
  }

  /** Return wall (end of the block, facing along ±z) closing the new skin. */
  private returnWall(block: Block, z: number, ya: number, yb: number, color: number, dir: 1 | -1, batch = this.brick) {
    const xa = this.at(block, WALL_BACK), xb = this.at(block, FACE_OUT)
    batch.quadDir([xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z], color, [0, 0, dir])
  }

  /** Row of wall panels between openings, all sharing one vertical band. */
  private wall(block: Block, ya: number, yb: number, color: number, openings: {z: number, w: number}[] = [], batch = this.brick) {
    const limits = openings.map(o => [o.z - o.w / 2, o.z + o.w / 2] as const).sort((a, b) => a[0] - b[0])
    let z = block.z0
    for (const [a, b] of limits) {
      if (a - z > .001) this.face(block, z, a, ya, yb, color, batch)
      z = b
    }
    if (block.z1 - z > .001) this.face(block, z, block.z1, ya, yb, color, batch)
  }

  private gridUv(cell: number, cols: number, u: number, v: number): [number, number] {
    const pad = .0035, cw = 1 / cols, ch = 1 / cols
    const cx = (cell % cols) * cw, cy = Math.floor(cell / cols) * ch
    return [cx + pad + u * (cw - 2 * pad), cy + pad + v * (ch - 2 * pad)]
  }

  private atlas(batch: Batch, x: number, za: number, zb: number, ya: number, yb: number, cell: number, cols: number) {
    batch.quad(
      [x, ya, zb], [x, ya, za], [x, yb, za], [x, yb, zb], 0xffffff,
      [this.gridUv(cell, cols, 0, 0), this.gridUv(cell, cols, 1, 0), this.gridUv(cell, cols, 1, 1), this.gridUv(cell, cols, 0, 1)],
    )
  }

  /* -- components -------------------------------------------------------- */

  /** Solid painted storefront wall between the openings of one block. */
  private groundWall(block: Block, openings: {z: number, w: number}[], ya: number, yb: number, panel: number) {
    const xFace = this.at(block, FACE_OUT)
    const limits = openings.map(o => [o.z - o.w / 2, o.z + o.w / 2] as const).sort((a, b) => a[0] - b[0])
    const segment = (a: number, b: number) => {
      if (b - a < .02) return
      this.paint.quadDir([xFace, ya, b], [xFace, ya, a], [xFace, yb, a], [xFace, yb, b], panel, [1, 0, 0])
      this.stone.box(xFace - .02, xFace + .03, .04, .46, a, b, MARBLE)
    }
    let z = block.z0
    for (const [a, b] of limits) { segment(z, a); z = b }
    segment(z, block.z1)
  }

  private sashWindow(block: Block, zc: number, sill: number, w: number, h: number, cell: number, frame = CREAM) {
    const xFace = this.at(block, FACE_OUT)
    const xGlass = this.at(block, SASH_SET)
    const xFrame = xGlass + .05
    const za = zc - w / 2, zb = zc + w / 2
    const head = sill + h
    // stone sill and flat head, both breaking the wall face
    this.stone.box(xFace - .04, xFace + .11, sill - .15, sill - .01, za - .18, zb + .18, MARBLE)
    this.stone.box(xFace - .04, xFace + .08, head + .01, head + .15, za - .14, zb + .14, shade(MARBLE, .96))
    // lined reveal: jambs, head, and the sill seat, 0.32 m deep
    this.paint.quadDir([xFace, sill, za], [xGlass, sill, za], [xGlass, head, za], [xFace, head, za], shade(frame, .82), [0, 0, 1])
    this.paint.quadDir([xGlass, sill, zb], [xFace, sill, zb], [xFace, head, zb], [xGlass, head, zb], shade(frame, .82), [0, 0, -1])
    this.paint.quadDir([xFace, head, zb], [xGlass, head, zb], [xGlass, head, za], [xFace, head, za], shade(frame, .7), [0, -1, 0])
    this.paint.quadDir([xFace, sill, zb], [xGlass, sill, zb], [xGlass, sill, za], [xFace, sill, za], shade(frame, 1.06), [0, 1, 0])
    // the sash itself
    this.atlas(this.sash, xGlass, za + .03, zb - .03, sill + .02, head - .02, cell, 4)
    const stile = .075
    const midY = sill + h * .54
    this.paint.box(xFrame - .02, xFrame + .045, sill, head, za, za + stile, frame)
    this.paint.box(xFrame - .02, xFrame + .045, sill, head, zb - stile, zb, frame)
    this.paint.box(xFrame - .02, xFrame + .045, head - stile, head, za, zb, frame)
    this.paint.box(xFrame - .02, xFrame + .045, sill, sill + .11, za, zb, frame)
    this.paint.box(xFrame - .02, xFrame + .055, midY - .035, midY + .035, za, zb, shade(frame, .94))
    this.paint.box(xFrame - .02, xFrame + .035, sill, head, zc - .022, zc + .022, shade(frame, .96))
    // a shallow iron guard rail on the taller second-floor windows
    if (h > 2.2) {
      this.paint.box(xFace + .02, xFace + .10, sill - .01, sill + .06, za + .02, zb - .02, IRON)
    }
  }

  /** Side walls to the back of the lot and a closed back wall. */
  private shell(block: Block, top: number, color: number, batch = this.brick) {
    const back = this.at(block, -block.depth + .06)
    for (const z of [block.z1 + .02, block.z0 - .02]) {
      batch.quadDir([this.at(block, FACE_OUT), .1, z], [back, .1, z], [back, top, z], [this.at(block, FACE_OUT), top, z],
        color, [0, 0, z > block.z1 ? 1 : -1])
    }
    batch.quadDir([back, .1, block.z0], [back, .1, block.z1], [back, top, block.z1], [back, top, block.z0], shade(color, .92), [-1, 0, 0])
  }

  private roof(block: Block, y: number) {
    const front = this.at(block, FACE_OUT)
    const back = this.at(block, -block.depth + .06)
    this.paint.quadDir(
      [front, y, block.z1], [back, y, block.z1], [back, y, block.z0], [front, y, block.z0], 0xaca9a0, [0, 1, 0],
    )
    for (let z = block.z0 + 1; z < block.z1 - .5; z += 2.2) {
      this.paint.quadDir([front-.2,y+.008,z],[back+.2,y+.008,z],[back+.2,y+.008,z+.04],[front-.2,y+.008,z+.04],0x8f8e85,[0,1,0])
    }
    for (const z of [block.z0 + .08,block.z1 - .08]) {
      this.copper.box(back,front - .26,y+.05,y+.29,z-.13,z+.13,CREAM,PY | PX | NX | PZ | NZ)
    }
    this.copper.box(back-.10,back+.18,y+.05,y+.36,block.z0,block.z1,CREAM,PY | PX | NX)
    for (const [offset,depth,width] of [[.25,4.6,1.75],[.73,9.2,1.42]]) {
      const z = T.MathUtils.lerp(block.z0,block.z1,offset), x = back + depth
      this.paint.box(x-1.08,x+1.08,y+.05,y+.24,z-1.12,z+1.12,0x746b5e,PX | NX | PZ | NZ)
      this.stone.box(x-.97,x+.97,y+.23,y+.98,z-width/2,z+width/2,0xa19d8e,PX | NX | PZ | NZ | PY)
      for (let h = y+.35; h < y+.82; h += .11) {
        this.paint.quadDir([x+.976,h,z+.52],[x+.976,h,z-.52],[x+.976,h+.034,z-.52],[x+.976,h+.034,z+.52],0x535852,[1,0,0])
      }
    }
  }

  /** A real 3.3 m deep shop room behind the glazing: floor, ceiling, back wall, stock. */
  private room(block: Block, back: number, panel: number, openTop: number, name: string) {
    const xFace = this.at(block, FACE_OUT)
    const xBack = this.at(block, back)
    const za = block.z0 + .16, zb = block.z1 - .16
    const floor = .14, ceil = 2.77
    this.roomBatch.quadDir([xFace, floor, zb], [xBack, floor, zb], [xBack, floor, za], [xFace, floor, za], 0x8a6642, [0, 1, 0])
    this.roomBatch.box(xFace - .2, xBack, floor - .04, floor, za, zb, 0x5f442c, PY)
    this.roomBatch.quadDir([xFace, ceil, za], [xBack, ceil, za], [xBack, ceil, zb], [xFace, ceil, zb], 0xe2d6ba, [0, -1, 0])
    this.roomBatch.quadDir([xBack, floor, za], [xBack, floor, zb], [xBack, ceil, zb], [xBack, ceil, za], panel, [1, 0, 0])
    for (const side of [za, zb]) {
      this.roomBatch.quadDir([xBack, floor, side], [xFace, floor, side], [xFace, ceil, side], [xBack, ceil, side], shade(panel, .86), [0, 0, side === za ? 1 : -1])
    }
    // stock wall: three shelf runs of real goods, and a painted ghost sign above
    const r = hash((block.z0 * 331 + 17) | 0)
    for (let run = 0; run < 3; run++) {
      const y = 1.02 + run * .42
      this.roomBatch.box(xBack, xBack + .34, y, y + .04, za + .1, zb - .1, 0x8f6c46)
      for (let i = 0; i < 18; i++) {
        const gw = .11 + r() * .12, gh = .10 + r() * .16
        const z = za + .22 + i * ((zb - za - .5) / 18) + (r() - .5) * .05
        const tone = pick([0xc9a15e, 0xa5553f, 0x5f7f6d, 0xbdb5a0, 0x8f6f92, 0xc47f4d, 0x6f7f93, 0xd7c8a4], r)
        this.paint.box(xBack + .02, xBack + .3, y + .04, y + .04 + gh, z, z + gw, tone)
      }
    }
    // ceiling light: a run of warm tubes over the length of the shop
    const tubes = Math.max(2, Math.round((zb - za) / 3.2))
    for (let i = 0; i < tubes; i++) {
      const z = za + (zb - za) * ((i + .5) / tubes)
      this.glow.box(xFace - 1.35, xBack + .5, ceil - .04, ceil - .01, z - .5, z + .5, 0xffffff)
      this.paint.box(xFace - 1.4, xBack + .45, ceil - .01, ceil, z - .56, z + .56, IRON)
    }
    // the room throws its own light: a wash across the back wall and the stock
    this.wash.quadDir([xBack + .03, .2, za + .3], [xBack + .03, .2, zb - .3],
      [xBack + .03, 2.6, zb - .3], [xBack + .03, 2.6, za + .3], 0xffffff, [1, 0, 0],
      [[0, 1], [1, 1], [1, 0], [0, 0]])
    // the shop's own back-wall lettering, read through the glass at an angle
    this.signText(xBack + .012, za + 1.1, zb - 1.1, 1.94, 2.5, name, 0x8d3630)
  }

  private storefront(block: Block, zc: number, inner: number, kick: number, top: number, glassTop: number, cell: number) {
    const xFace = this.at(block, FACE_OUT)
    const xGlass = this.at(block, SASH_SET + .10)
    const za = zc - inner / 2, zb = zc + inner / 2
    // marble plinth and painted kick panel
    this.stone.box(xFace - .06, xFace + .04, .04, kick * .38, za - .06, zb + .06, MARBLE)
    this.paint.box(xFace - .10, xFace + .015, kick * .38, kick, za, zb, CREAM)
    this.paint.box(xFace - .04, xFace + .03, kick - .06, kick, za, zb, shade(CREAM, .9))
    this.paint.box(xFace - .04, xFace + .03, kick * .38, kick * .38 + .05, za, zb, shade(CREAM, .86))
    // real 0.22 m reveal, glazing, transom
    this.paint.quadDir([xFace, kick, za], [xGlass, kick, za], [xGlass, top, za], [xFace, top, za], shade(CREAM, .78), [0, 0, 1])
    this.paint.quadDir([xGlass, kick, zb], [xFace, kick, zb], [xFace, top, zb], [xGlass, top, zb], shade(CREAM, .78), [0, 0, -1])
    this.paint.quadDir([xFace, top, zb], [xFace, top, za], [xGlass, top, za], [xGlass, top, zb], shade(CREAM, .68), [0, -1, 0])
    // a low display platform inside the window, with goods standing on it
    const shelf = this.at(block, STORE_BACK + .18)
    this.paint.box(xGlass - .02, shelf, .56, .62, za + .1, zb - .1, 0x8a6a46)
    const r = hash((zc * 733 + 97) | 0)
    const count = 3 + Math.floor(r() * 3)
    for (let i = 0; i < count; i++) {
      const gw = .14 + r() * .14, gh = .16 + r() * .2
      const z = za + .3 + i * ((inner - .8) / count) + (r() - .5) * .05
      const tone = pick([0xc9a15e, 0xa5553f, 0x5f7f6d, 0xbdb5a0, 0x8f6f92, 0xc47f4d, 0x6f7f93], r)
      this.paint.box(shelf - .3, shelf - .02, .62, .62 + gh, z, z + gw, tone)
    }
    // glazing, a slim iron mullion and the transom light
    this.glass.quadDir([xGlass, kick, zb], [xGlass, kick, za], [xGlass, glassTop, za], [xGlass, glassTop, zb], 0xffffff, [1, 0, 0])
    this.paint.box(xGlass - .02, xGlass + .03, kick, glassTop, zc - .028, zc + .028, IRON)
    this.paint.box(xGlass - .02, xGlass + .02, glassTop, glassTop + .05, za, zb, CREAM)
    this.glass.quadDir([xGlass, glassTop + .05, zb], [xGlass, glassTop + .05, za], [xGlass, top -.06, za], [xGlass, top -.06, zb], 0xffffff, [1, 0, 0])
    this.paint.box(xGlass - .02, xGlass + .02, top -.08, top -.04, za, zb, CREAM)
    this.paint.box(xGlass - .02, xGlass + .02, glassTop + .05, glassTop + .09, za, zb, CREAM)
    this.paint.box(xGlass - .01, xGlass + .01, glassTop + .1, top -.09, zc - .015, zc + .015, shade(CREAM, .92))
    // pendant bulb under the ceiling of the window
    this.glow.box(xGlass - .06, xGlass - .02, glassTop - .18, glassTop - .11, zc - .07, zc + .07, 0xffffff)
    this.paint.box(xGlass - .045, xGlass - .035, glassTop - .11, glassTop + .02, zc - .006, zc + .006, IRON)
    // warm spill onto the walk
    this.spill.quadDir(
      [xFace + .04, .075, zb + .2], [xFace + 2.5, .075, zb + .2], [xFace + 2.5, .075, za - .2], [xFace + .04, .075, za - .2], 0xffffff, [0, 1, 0],
      [[0, 0], [1, 0], [1, 1], [0, 1]],
    )
  }

  private frontLamp(block:Block,z:number,y:number,radius:number) {
    const front = this.at(block,FACE_OUT)
    const wall = front+.042
    const from = Math.max(block.z0+.025,z-radius), to = Math.min(block.z1-.025,z+radius)
    this.paint.box(front,front+.19,y+.18,y+.26,z-.14,z+.14,IRON,PX | PZ | NZ | PY | NY)
    this.glow.box(front+.10,front+.167,y-.12,y+.18,z-.09,z+.09,0xffffff,PX | PZ | NZ)
    this.paint.box(front+.08,front+.18,y-.18,y-.12,z-.11,z+.11,BRASS,PX | PZ | NZ | PY | NY)
    const u = (at:number) => (z+radius-at)/(2*radius)
    this.spill.quadDir([wall,y-1.48,to],[wall,y-1.48,from],[wall,y+.75,from],[wall,y+.75,to],0xffffff,[1,0,0],
      [[u(to),0],[u(from),0],[u(from),1],[u(to),1]])
  }

  private doorway(block: Block, zc: number, width: number, top: number, plaque: string) {
    const xFace = this.at(block, FACE_OUT)
    const xDoor = this.at(block, .26)
    const za = zc - width / 2, zb = zc + width / 2
    // marble threshold step and lined jambs
    this.stone.box(xFace - .30, xFace + .46, .02, .11, za - .12, zb + .12, MARBLE)
    this.paint.quadDir([xFace, .11, za], [xDoor, .11, za], [xDoor, top, za], [xFace, top, za], shade(CREAM, .8), [0, 0, 1])
    this.paint.quadDir([xDoor, .11, zb], [xFace, .11, zb], [xFace, top, zb], [xDoor, top, zb], shade(CREAM, .8), [0, 0, -1])
    this.paint.quadDir([xFace, top, zb], [xDoor, top, zb], [xDoor, top, za], [xFace, top, za], shade(CREAM, .68), [0, -1, 0])
    this.paint.quadDir([xFace, 3.26, zb], [xFace, 3.26, za], [xDoor, 3.26, za], [xDoor, 3.26, zb], shade(CREAM, .9), [0, -1, 0])
    // transom light over the doors
    this.glass.quadDir([xDoor, 2.72, zb], [xDoor, 2.72, za], [xDoor, 3.22, za], [xDoor, 3.22, zb], 0xffffff, [1, 0, 0])
    this.paint.box(xDoor - .02, xDoor + .02, 2.72, 2.78, za, zb, CREAM)
    this.paint.box(xDoor - .02, xDoor + .02, 3.20, 3.26, za, zb, CREAM)
    // two leaves: cream stiles, glazed, iron kick plate, brass pull
    for (const side of [-1, 1]) {
      const a = side < 0 ? za : zc + .015, b = side < 0 ? zc - .015 : zb
      this.paint.box(xDoor - .01, xDoor + .05, .13, 2.72, a, a + .07, CREAM)
      this.paint.box(xDoor - .01, xDoor + .05, .13, 2.72, b - .07, b, CREAM)
      this.paint.box(xDoor - .01, xDoor + .05, 2.62, 2.72, a, b, CREAM)
      this.paint.box(xDoor - .01, xDoor + .05, .13, .28, a, b, CREAM)
      this.paint.box(xDoor - .01, xDoor + .05, .13, .52, a + .07, b - .07, IRON)
      this.glass.quadDir([xDoor + .01, .52, b - .07], [xDoor + .01, .52, a + .07], [xDoor + .01, 2.62, a + .07], [xDoor + .01, 2.62, b - .07], 0xffffff, [1, 0, 0])
      this.paint.bar([xDoor + .09, 1.06, side < 0 ? b - .22 : a + .22], [xDoor + .09, 1.06, side < 0 ? a + .3 : b - .3], .04, BRASS)
    }
    this.paint.box(xDoor - .01, xDoor + .05, 2.62, 2.72, zc - .015, zc + .015, CREAM)
    // the little marble plaque that keeps the landmark name on the street
    this.stone.box(xFace + .01, xFace + .06, 1.86, 2.30, zb + .22, zb + 1.22, MARBLE)
    this.signText(xFace + .065, zb + .26, zb + 1.18, 1.94, 2.22, plaque, 0x3a3128)
  }

  private signUV(text: string, ink: number, sub = ''): [number,number][] {
    const key = `${text}/${ink}/${sub}`
    let cell = this.signCells.get(key)
    if (cell === undefined) {
      cell = this.signCells.size
      this.signCells.set(key, cell)
      const g = this.signContext
      g.save()
      g.translate((cell % SIGN_COLUMNS) * SIGN_WIDTH, Math.floor(cell / SIGN_COLUMNS) * SIGN_HEIGHT)
      lettering(g, text, sub, `#${ink.toString(16).padStart(6, '0')}`)
      g.restore()
    }
    const u = (cell % SIGN_COLUMNS) / SIGN_COLUMNS
    const v = 1 - (Math.floor(cell / SIGN_COLUMNS) + 1) / SIGN_ROWS
    return [[u,v],[u+1/SIGN_COLUMNS,v],[u+1/SIGN_COLUMNS,v+1/SIGN_ROWS],[u,v+1/SIGN_ROWS]]
  }

  private signText(x: number, za: number, zb: number, ya: number, yb: number, text: string, ink: number, sub = '') {
    this.signs.quadDir([x, ya, zb], [x, ya, za], [x, yb, za], [x, yb, zb], 0xffffff, [1, 0, 0], this.signUV(text,ink,sub))
  }

  /** Shop lighting: a warm wash down the fascia and across the soffit under the awning. */
  private shopLight(block: Block, fasciaTop: number, fasciaBottom: number, soffit: number, projection: number) {
    const x = this.at(block, FACE_OUT + .008)
    const za = block.z0 + .2, zb = block.z1 - .2
    this.wash.quadDir([x, fasciaBottom, zb], [x, fasciaBottom, za], [x, fasciaTop, za], [x, fasciaTop, zb], 0xffffff, [1, 0, 0],
      [[0, 1], [1, 1], [1, 0], [0, 0]])
    const xs = this.at(block, FACE_OUT + .03)
    const xe = this.at(block, FACE_OUT + projection - .12)
    this.wash.quadDir([xs, soffit - .012, za], [xe, soffit - .012, za], [xe, soffit - .012, zb], [xs, soffit - .012, zb], 0xffffff, [0, -1, 0],
      [[0, 0], [1, 0], [1, 1], [0, 1]])
  }

  private cornice(block: Block, y0: number, projection: number, color = COPPER) {
    const xFace = this.at(block, FACE_OUT)
    const za = block.z0 + .004, zb = block.z1 - .004
    const r = hash((y0 * 613) | 0)
    // shadow line, dentil course, then the projecting corona and its cap
    this.paint.quadDir([xFace, y0, zb], [xFace, y0, za], [xFace, y0 + .06, za], [xFace, y0 + .06, zb], shade(color, .42), [1, 0, 0])
    for (let z = za + .16; z < zb - .3; z += .34) {
      const w = .13
      this.copper.box(xFace, xFace + projection * .62, y0 + .06, y0 + .28, z, z + w, color)
    }
    this.copper.box(xFace - .02, xFace + projection * .62, y0 + .28, y0 + .34, za, zb, shade(color, .9))
    this.copper.box(xFace - .02, xFace + projection, y0 + .34, y0 + .50, za, zb, color)
    this.copper.box(xFace - .02, xFace + projection * 1.04, y0 + .50, y0 + .62, za, zb, shade(color, 1.03))
    // corbel blocks between the dentils, reading as modillions at distance
    for (let z = za + .52; z < zb - .7; z += 1.62) {
      this.copper.box(xFace + projection * .5, xFace + projection * .86, y0 + .1, y0 + .4, z, z + .26, shade(color, .95))
    }
    return y0 + .62
  }

  private awning(block: Block, wallY: number, projection: number, color: number, striped = false) {
    const xFace = this.at(block, FACE_OUT)
    const xEdge = xFace + projection
    const za = block.z0 + .14, zb = block.z1 - .14
    const SOFFIT = 2.45, EDGE = 2.70
    // cloth: inclined top, flat soffit, deep fascia and closed ends
    const strips = striped ? Math.round((zb - za) / .37) : 1
    for (let i = 0; i < strips; i++) {
      const a = T.MathUtils.lerp(za, zb, i / strips)
      const b = T.MathUtils.lerp(za, zb, (i + 1) / strips)
      const cloth = striped && i % 2 ? 0xf4eddc : color
      this.fabric.quadDir([xFace, wallY, b], [xFace, wallY, a], [xEdge, EDGE, a], [xEdge, EDGE, b], cloth, [.4, 1, 0])
      this.fabric.quadDir([xEdge, SOFFIT, b], [xEdge, SOFFIT, a], [xEdge, EDGE, a], [xEdge, EDGE, b], shade(cloth, .92), [1, 0, 0])
    }
    this.fabric.quadDir([xFace, SOFFIT, za], [xEdge, SOFFIT, za], [xEdge, SOFFIT, zb], [xFace, SOFFIT, zb], shade(color, .58), [0, -1, 0])
    this.fabric.quadDir([xFace, SOFFIT, za], [xEdge, SOFFIT, za], [xEdge, EDGE, za], [xFace, wallY, za], shade(color, .8), [0, 0, -1])
    this.fabric.quadDir([xEdge, SOFFIT, zb], [xFace, SOFFIT, zb], [xFace, wallY, zb], [xEdge, EDGE, zb], shade(color, .8), [0, 0, 1])
    // cream painted edge on the valance, then the iron arms under the cloth
    this.fabric.quadDir([xEdge + .004, SOFFIT + .035, zb], [xEdge + .004, SOFFIT + .035, za], [xEdge + .004, SOFFIT + .07, za], [xEdge + .004, SOFFIT + .07, zb], CREAM, [1, 0, 0])
    const span = zb - za
    const arms = Math.max(2, Math.round(span / 3.4))
    for (let i = 0; i <= arms; i++) {
      const z = za + (span * i) / arms
      this.paint.bar([xFace + .02, SOFFIT - .02, z], [xEdge - .06, SOFFIT - .02, z], .05, IRON)
      this.paint.bar([xFace + .02, SOFFIT - .42, z], [xEdge - .34, SOFFIT - .02, z], .04, IRON)
    }
    this.paint.bar([xEdge - .03, SOFFIT - .02, za + .04], [xEdge - .03, SOFFIT - .02, zb - .04], .045, IRON)
  }

  private fascia(block: Block, ya: number, yb: number, panel: number, text?: string, ink = 0x8d3a30, sub = '') {
    const xFace = this.at(block, FACE_OUT)
    this.paint.quadDir([xFace, ya, block.z1], [xFace, ya, block.z0], [xFace, yb, block.z0], [xFace, yb, block.z1], panel, [1, 0, 0])
    this.paint.box(xFace - .02, xFace + .05, yb, yb + .05, block.z0, block.z1, shade(panel, 1.1))
    this.paint.box(xFace - .02, xFace + .05, ya - .05, ya, block.z0, block.z1, shade(panel, .82))
    if (text) this.signText(xFace + .015, block.z0 + .9, block.z1 - .9, ya + (yb - ya) * .18, yb - (yb - ya) * .1, text, ink, sub)
  }

  /** Trimmed sash and belt courses along the Central Avenue return. */
  private museumReturn(block: Block) {
    const xFace = this.at(block, FACE_OUT)
    const z = block.z1 + .023
    const back = this.at(block, -block.depth + .06)
    for (const y of [.12, 3.39, 4.69, 8.78, 12.42]) {
      this.stone.box(back, xFace + .08, y, y + .13, z, z + .16, MARBLE)
    }
    for (const [sill, height] of [[1.15, 2.18], [5.60, 2.50], [9.48, 2.18]]) {
      for (let i = 1; i <= 6; i++) {
        const x = xFace - i * 2.86
        const [a, b] = [x - .64, x + .64]
        const y = sill + height
        const cell = (i * 3 + Math.round(sill)) % 8
        const panel = z + .025
        this.sash.quadDir([a, sill, panel], [b, sill, panel], [b, y, panel], [a, y, panel], 0xffffff, [0, 0, 1],
          [this.gridUv(cell, 4, 0, 0), this.gridUv(cell, 4, 1, 0), this.gridUv(cell, 4, 1, 1), this.gridUv(cell, 4, 0, 1)])
        this.stone.box(a - .17, b + .17, sill - .14, sill, z, z + .20, MARBLE)
        this.stone.box(a - .14, b + .14, y, y + .16, z, z + .12, MARBLE)
        for (const xx of [a, x, b]) this.paint.box(xx - .038,xx + .038,sill,y,panel,z+.045,CREAM,PZ)
        this.paint.box(a,b,sill+height*.53,sill+height*.53+.064,panel,z+.048,CREAM,PZ)
      }
    }
    for (let x = back + .42; x < xFace - .3; x += .64) {
      this.copper.box(x, x + .17, 12.57, 12.95, z, z + .27, COPPER)
    }
    this.copper.box(back, xFace + .40, 12.93, 13.22, z, z + .38, COPPER)
  }

  private serviceAlley(block:Block,terrace:boolean) {
    const back = this.at(block,-block.depth+.045)
    const width = block.z1 - block.z0
    const panel = terrace ? 0xbeb49f : 0x807966
    this.stone.box(back-.12,back,.07,.48,block.z0+.04,block.z1-.04,panel,NX | PY)
    for (const floor of terrace ? [5.68,9.42] : [5.09]) {
      for (let cell = 0; cell < (terrace ? 3 : 4); cell++) {
        const z = block.z0 + (cell+1)*width/(terrace ? 4 : 5), a = z-.55, b = z+.55
        const head = floor + (terrace ? 1.91 : 1.36), glass = back-.032
        this.stone.box(back-.14,back,floor-.11,floor,a-.13,b+.13,panel,NX | PY)
        this.stone.box(back-.12,back,head,head+.11,a-.12,b+.12,panel,NX | NY)
        this.sash.quadDir([glass,floor,a],[glass,floor,b],[glass,head,b],[glass,head,a],0xcac1b0,[-1,0,0],
          [this.gridUv(cell+3,4,0,0),this.gridUv(cell+3,4,1,0),this.gridUv(cell+3,4,1,1),this.gridUv(cell+3,4,0,1)])
        this.paint.box(glass-.006,glass,floor,head,z-.04,z+.04,panel,NX)
      }
    }
    const door = block.z0 + width*.66
    this.paint.box(back-.06,back,.13,2.51,door-.91,door+.91,0x554d43,NX)
    this.paint.box(back-.068,back,.21,2.36,door-.79,door+.79,0x736451,NX)
    this.copper.box(back-.13,back,2.50,2.68,door-1.07,door+1.07,panel,NX | NY)
    this.paint.box(back-.07,back,.12,2.35,door-.04,door+.04,0x494234,NX)
    const pipe = block.z1-.92
    this.paint.box(back-.15,back,.27,terrace ? 12.65 : 7.96,pipe-.05,pipe+.05,0x70685a,NX | PZ | NZ)
  }

  private museumBlade(block:Block) {
    const front = this.at(block,FACE_OUT), z = block.z1-.50
    const blade = {low:6.26,high:10.70,back:front+.22,tip:front+1.13}
    const {low,high,back,tip} = blade
    this.paint.box(front,back,low+.39,low+.52,z-.11,z+.11,IRON)
    this.paint.box(front,back,high-.52,high-.39,z-.11,z+.11,IRON)
    this.paint.box(back,tip,low,high,z-.126,z+.126,0x144e61)
    const uv = this.signUV('SPARK CAFÉ',0xf5d284)
    for (const dir of [-1,1]) {
      const face = z+dir*.136, faces = dir>0 ? PZ : NZ
      this.paint.box(back+.08,back+.12,low+.14,high-.14,face-.004,face+.004,0x8ddbd6,faces)
      this.paint.box(tip-.12,tip-.08,low+.14,high-.14,face-.004,face+.004,0x8ddbd6,faces)
      const edge = face+dir*.006
      const a:[number,number,number] = [back+.20,high-.44,edge], b:[number,number,number] = [back+.20,low+.39,edge]
      const c:[number,number,number] = [tip-.20,low+.39,edge], d:[number,number,number] = [tip-.20,high-.44,edge]
      this.signs.quadDir(a,b,c,d,0xffffff,[0,0,dir],dir>0 ? uv : [uv[2],uv[3],uv[0],uv[1]])
    }
    const cx = (back+tip)/2, cy = high+.24
    for (const dir of [-1,1]) for (let i = 0; i < 8; i++) {
      const a = i*Math.PI/4,b = (i+1)*Math.PI/4, face = z+dir*.131
      const point = (angle:number,r:number):V3 => [cx+Math.cos(angle)*r,cy+Math.sin(angle)*r,face]
      this.glow.quadDir(point(a,.47),point(b,.47),point(b,.19),point(a,.19),0xffffff,[0,0,dir])
    }
    this.paint.box(cx-.15,cx+.15,cy-.155,cy+.155,z-.129,z+.129,0x23546a,PZ | NZ)
    const x = front+.12
    this.spill.quadDir([x,low-.75,block.z1-.015],[x,low-.75,z-1.40],[x,high+.95,z-1.40],[x,high+.95,block.z1-.015],0xffffff,[1,0,0],
      [[.32,0],[1,0],[1,1],[.32,1]])
  }

  private terry(block: Block) {
    const width = block.z1 - block.z0
    const middle = (block.z0 + block.z1) / 2
    const bays = [middle - width / 3, middle, middle + width / 3]
    const w2 = {sill: 5.52, head: 8.07}, w3 = {sill: 9.48, head: 11.68}
    const brick = 0xb05b42
    this.wall(block, 4.48, w2.sill, brick)
    this.wall(block, w2.sill, w2.head, shade(brick, .97), bays.map(z => ({z, w: 1.58})))
    this.wall(block, w2.head, w3.sill, brick)
    this.wall(block, w3.sill, w3.head, shade(brick, .97), bays.map(z => ({z, w: 1.39})))
    this.wall(block, w3.head, 13.61, brick)
    this.shell(block, 13.61, shade(brick, .94))
    this.roof(block, 13.52)
    this.museumReturn(block)
    this.serviceAlley(block,true)
    this.museumBlade(block)

    this.groundWall(block, [{z:bays[0],w:3.38}, {z:bays[1],w:2.22}, {z:bays[2],w:3.38}], .11, 3.54, 0xc8b194)
    this.storefront(block, bays[0], 3.38, .43, 3.54, 3.09, 0)
    this.storefront(block, bays[2], 3.38, .45, 3.54, 3.09, 1)
    this.doorway(block, bays[1], 2.22, 3.26, 'MUSEUM')
    this.room(block, -3.32, 0xbea787, 3.5, 'THE SPARK CAFÉ')
    this.fascia(block, 3.54, 4.48, 0x864b3a)
    for (const z of bays) {
      this.sashWindow(block, z, w2.sill, 1.58, w2.head - w2.sill, 1)
      this.sashWindow(block, z, w3.sill, 1.39, w3.head - w3.sill, 5)
    }
    const front = this.at(block, FACE_OUT)
    for (const z of [block.z0 + .31, block.z1 - .31]) {
      for (let y = 4.7; y < 12.5; y += .76) this.stone.box(front - .04, front + .085, y, y + .19, z - .21, z + .21, MARBLE)
    }
    this.paint.box(front, front + .055, 4.68, 5.26, middle - 3.8, middle + 3.8, 0x294863, PX | PY | NY)
    this.signText(front + .059, middle - 3.7, middle + 3.7, 4.68, 5.26, 'The Walmart Museum', 0xf2e7d1)
    this.signText(front + .017, middle + 1.50, block.z1 - .55, 3.66, 4.13, 'THE SPARK CAFÉ', 0xf7e8c6)
    this.cornice(block, 12.49, .48)
    this.stone.box(front - .23, front + .14, 13.10, 13.67, middle - 1.98, middle + 1.98, MARBLE)
    this.signText(front + .146, middle - 1.92, middle + 1.92, 13.12, 13.62, 'TERRY BLOCK', 0x534139)
    this.shopLight(block, 4.50, 3.55, 3.25, 1.38)
    this.frontLamp(block,block.z1-.65,3.33,.88)
    this.frontLamp(block,middle-1.56,3.34,.76)
    this.count++
  }

  private walton(block: Block) {
    const middle = (block.z0 + block.z1) / 2
    const width = block.z1 - block.z0
    const bays = [middle - width * .37, middle - width * .18, middle + width * .18, middle + width * .37]
    const w2 = {sill: 5.2, head: 7.07}
    const upper = [middle - width * .30, middle, middle + width * .30]
    const white = 0xf0ede2
    this.wall(block, 4.48, w2.sill, white, [], this.stucco)
    this.wall(block, w2.sill, w2.head, shade(white, .98), upper.map(z => ({z, w: .96})), this.stucco)
    this.wall(block, w2.head, 8.55, white, [], this.stucco)
    this.shell(block, 8.55, shade(white, .93), this.stucco)
    this.roof(block, 8.44)
    this.serviceAlley(block,false)
    const front = this.at(block, FACE_OUT)
    // The plain white parapet and stepped crown distinguish the dime-store
    // facade from the brick museum next door.
    this.copper.box(front - .29, front + .12, 8.53, 8.64, block.z0, block.z1, CREAM)
    for (let i = 0; i < 12; i++) {
      const a = i / 12, b = (i + 1) / 12
      const z0 = middle + (a - .5) * width * .48, z1 = middle + (b - .5) * width * .48
      const top = (t: number) => 8.61 + .47 * Math.sin(Math.PI * t)
      this.stucco.quadDir([front, 8.56, z1], [front, 8.56, z0], [front, top(a), z0], [front, top(b), z1], white, [1, 0, 0])
      this.copper.quadDir([front + .01, top(b) - .075, z1], [front + .01, top(a) - .075, z0],
        [front + .01, top(a), z0], [front + .01, top(b), z1], CREAM, [1,0,0])
      this.copper.quadDir([front + .01, top(a), z0], [front + .01, top(b), z1],
        [front - .29, top(b), z1], [front - .29, top(a), z0], CREAM, [0,1,0])
    }
    this.room(block, -3.32, 0xc0ac88, 3.48, "WALTON'S 5 & 10")
    this.groundWall(block, [...bays.map(z => ({z, w: 3.28})), {z:middle,w:2.50}], .12, 3.54, PALE)
    for (const z of bays) this.storefront(block, z, 3.28, .72, 3.54, 3.12, z < middle ? 2 : 3)
    this.doorway(block, middle, 2.50, 3.26, '105')
    this.fascia(block, 3.54, 4.48, white, "5-10   WALTON'S   5-10", 0xc12b2c)
    for (const z of upper) this.sashWindow(block, z, w2.sill, .96, w2.head - w2.sill, 2, CREAM)
    this.awning(block, 3.48, 1.72, 0xba262e, true)
    this.shopLight(block, 4.46, 3.55, 2.45, 1.72)
    this.frontLamp(block,middle-1.41,2.58,.73)
    this.frontLamp(block,middle+1.41,2.58,.73)
    this.count++
  }

  build() {
    const hero = HERO_LOT
    const neighbour = NEIGHBOUR_LOT
    if (hero.face === 'E') this.walton({z0: hero.z - hero.d / 2, z1: hero.z + hero.d / 2, front: hero.x + hero.w / 2, depth: hero.w})
    if (neighbour.face === 'E') this.terry({z0: neighbour.z - neighbour.d / 2, z1: neighbour.z + neighbour.d / 2, front: neighbour.x + neighbour.w / 2, depth: neighbour.w})

    const batches: [Batch, string][] = [
      [this.brick, 'Terry Block brick'],
      [this.stone, 'Terry Block marble'],
      [this.paint, 'Terry Block paint'],
      [this.glass, 'Terry Block glazing'],
      [this.sash, 'Terry Block sash'],
      [this.glow, 'Terry Block lamps'],
      [this.spill, 'Terry Block light spill'],
      [this.wash, 'Terry Block wall wash'],
      [this.roomBatch, 'Terry Block shop rooms'],
    ]
    batches.push([this.signs, 'Terry Block lettering'])
    const finishes: T.BufferGeometry[] = []
    for (const [layer, batch] of [this.copper, this.stucco, this.fabric].entries()) {
      const geometry = batch.geometry()
      if (!geometry) continue
      geometry.setAttribute('finishLayer', new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(layer), 1))
      finishes.push(geometry)
    }
    if (finishes.length) {
      this.group.add(staticMesh('Terry Block cornice, stucco and awnings', mergeGeometries(finishes), this.copper.material, this.software))
      for (const geometry of finishes) geometry.dispose()
    }
    for (const [batch, name] of batches) {
      const geometry = batch.geometry()
      if (!geometry) continue
      const mesh = staticMesh(name, geometry, batch.material, this.software)
      if (name === 'Terry Block glazing' || name === 'Terry Block light spill' || name === 'Terry Block wall wash') {
        mesh.castShadow = false
        mesh.receiveShadow = false
      }
      if (name === 'Terry Block lettering') mesh.castShadow = false
      if (mesh.material instanceof T.MeshBasicMaterial) this.lightOverlays.push(mesh as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>)
      this.group.add(mesh)
    }
    this.group.name = 'Terry Block streetscape'
  }

  update(night: number, wet: number) {
    const n = clamp01(night), w = clamp01(wet)
    const sash = this.sash.material as T.MeshLambertMaterial
    sash.emissiveIntensity = .10 + 1.05 * n
    ;(this.signs.material as T.MeshLambertMaterial).emissiveIntensity = .06 + .52 * n
    const glow = this.glow.material as T.MeshLambertMaterial
    glow.emissiveIntensity = .35 + 2.7 * n
    const glass = this.glass.material
    glass.opacity = .24 - .10 * n
    if (glass instanceof T.MeshPhongMaterial) glass.specular.setRGB(.76 + .14 * w, .84 + .08 * w, .83 + .08 * w)
    const spill = this.spill.material as T.MeshBasicMaterial
    spill.opacity = .30 * n + .10 * w
    const wash = this.wash.material as T.MeshBasicMaterial
    wash.opacity = .28 * n + .04 * w
    for (const mesh of this.lightOverlays) mesh.visible = mesh.material.opacity >= .012
    this.roomMat.emissiveIntensity = .05 + .42 * n
  }

  dispose() {
    this.group.removeFromParent()
    for (const child of this.group.children) if (child instanceof T.Mesh) child.geometry.dispose()
    for (const material of this.mats) material.dispose()
    for (const texture of this.textures) texture.dispose()
  }
}

export class TerryBlock {
  readonly group: T.Group
  readonly count: number
  private readonly model: Streetscape

  constructor(scene: T.Scene, software = false) {
    this.model = new Streetscape(software)
    this.model.build()
    this.group = this.model.group
    this.count = this.model.count
    scene.add(this.group)
  }

  update(night: number, wet: number) {
    this.model.update(night, wet)
  }

  dispose() {
    this.model.dispose()
  }
}

/** True for the two frontages this module rebuilds, so the generic pass skips them. */
export function isTerryBlockFacade(footprint: Footprint) {
  return footprint.label === HERO || footprint.label === NEIGHBOUR
}

export function addTerryBlock(scene: T.Scene, software = false) {
  return new TerryBlock(scene, software)
}
