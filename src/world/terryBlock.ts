import * as T from 'three'
import {surfaceMaterial} from '../core/remasterRendering'
import {buildings, type Footprint} from './mapData'

/*
 * Terry Block / Walton's 5 & 10 — the hero streetscape on the west side of
 * Bentonville Square, with the pale Paper & Ink shopfront next door.
 *
 * The square's retail footprint is a flat eight-metre box with a shallow
 * storefront band. This module replaces two of those frontages with a real
 * three-storey masonry streetscape: Ozark common brick corner piers, a
 * white-painted copper cornice with dentils and modillions, framed two-over-two
 * sash windows in genuine openings, the 1950s stucco-and-lettering fascia across
 * a solid red awning on iron arms, a 3.3 m deep lit shop room behind the
 * glazing, and this block's own side walls, back wall and roof.
 *
 * Everything is generated here. Brick and marble ride the world's existing
 * world-scaled surface materials; sash interiors, lettering, fabric, painted
 * copper and stucco are drawn procedurally at load. No image files, no photo
 * traces.
 *
 * Attach (this file owns no call sites; these are the two the game uses):
 *
 *   const terry = addTerryBlock(scene)
 *   // beside city.update(...) in the render path:
 *   terry.update(weather.night, weather.wet)
 *   terry.group.visible = outdoor
 *
 * Both frontages must be left out of the generic passes, because this module
 * is now the only geometry on those lots:
 *
 *   addStorefronts(scene, {include: b => … && !isTerryBlockFacade(b)})
 *   for (const b of buildings) { obstacles.push(…); if (!isTerryBlockFacade(b)) this.building(b) }
 *
 * Collision is untouched: obstacles are still registered from the footprints,
 * the doorway is still centred on doors.shop (−45.4, 5), and every mission
 * coordinate in `mapData` still resolves the same way. The new front plane
 * stands 0.62 m proud of the footprint edge, so the shopfront reads with real
 * depth over the pavement; the room behind it runs to 3.32 m.
 */

const HERO = 'FIVE & DIME'
const NEIGHBOUR = 'PAPER & INK'

/*
 * Footprints are captured at load, so a host that filters or splices these two
 * labels out of `mapData.buildings` before building the city (to suppress the
 * generic mass and shopfront) still leaves this module the geometry it needs.
 * The fallbacks are the values `mapData` authors for both lots.
 */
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
const AWNING_DEEP = 0x96362c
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

/** 16 upper-storey window interiors. Lit variants carry their own lamp glow. */
function sashAtlas() {
  const cols = 4, cell = 384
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
function lettering(text: string, sub: string, ink: string) {
  const [c, g] = canvas2d(2048, 256)
  const family = '"Bookman Old Style", Georgia, "Times New Roman", serif'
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
    let x = (c.width - total) / 2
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
  const main = fit(text, '700', c.width * .93, 168)
  draw(text, '700', main, sub ? 104 : 128, 'shadow', 5)
  draw(text, '700', main, sub ? 104 : 128, ink, 5)
  if (sub) {
    const small = fit(sub, '600', c.width * .5, 46)
    draw(sub, '600', small, 204, 'shadow', 9)
    draw(sub, '600', small, 204, ink, 9)
  }
  const t = tex(c, false)
  return t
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
  return tex(c)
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
  const grad = g.createRadialGradient(64, 82, 2, 64, 82, 80)
  grad.addColorStop(0, 'rgba(255,222,168,.70)')
  grad.addColorStop(.45, 'rgba(255,204,142,.26)')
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
  private readonly edges: number[] = []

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
    this.edges.push(a[0], a[1], a[2], c[0], c[1], c[2])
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

  mesh(name: string) {
    if (!this.index.length) return null
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.color, 3))
    geometry.setIndex(this.index)
    geometry.computeBoundingSphere()
    const mesh = new T.Mesh(geometry, this.material)
    mesh.name = name
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    return mesh
  }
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
  private readonly signs: Batch[] = []
  private readonly glow: Batch
  private readonly spill: Batch
  private readonly wash: Batch
  private readonly roomMat: T.MeshLambertMaterial
  private readonly roomBatch: Batch

  private readonly mats: T.Material[] = []
  private readonly textures: T.Texture[] = []

  constructor() {
    const brickMat = surfaceMaterial('brick') as T.MeshLambertMaterial
    brickMat.vertexColors = true
    const stoneMat = surfaceMaterial('stone') as T.MeshLambertMaterial
    stoneMat.vertexColors = true

    const copperTexture = copperMap(), stuccoTexture = stuccoMap(), fabricTexture = fabricMap(), spillTexture = spillMap(), washTexture = washMap()
    const sashTexture = sashAtlas()
    this.textures.push(copperTexture, stuccoTexture, fabricTexture, spillTexture, washTexture, sashTexture)

    const copperMat = new T.MeshLambertMaterial({map: copperTexture, vertexColors: true})
    const stuccoMat = new T.MeshLambertMaterial({map: stuccoTexture, vertexColors: true})
    const fabricMat = new T.MeshLambertMaterial({map: fabricTexture, vertexColors: true})
    const sashMat = new T.MeshLambertMaterial({map: sashTexture, emissiveMap: sashTexture, emissive: 0xffffff, emissiveIntensity: .1, vertexColors: true})
    const glassMat = new T.MeshPhongMaterial({color: 0xa9bcb8, specular: 0xdfeeea, shininess: 120, transparent: true, opacity: .22, depthWrite: false})
    const glowMat = new T.MeshLambertMaterial({color: 0x6b5b45, emissive: 0xffd9a6, emissiveIntensity: .3})
    const spillMat = new T.MeshBasicMaterial({map: spillTexture, transparent: true, opacity: .05, depthWrite: false, blending: T.AdditiveBlending})
    const washMat = new T.MeshBasicMaterial({map: washTexture, transparent: true, opacity: .12, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide})
    const roomMat = new T.MeshLambertMaterial({vertexColors: true, emissive: 0xffb877, emissiveIntensity: .1})
    this.mats.push(copperMat, stuccoMat, fabricMat, sashMat, glassMat, glowMat, spillMat, washMat, roomMat, brickMat, stoneMat)

    this.brick = new Batch(brickMat)
    this.stone = new Batch(stoneMat, 1)
    this.paint = new Batch(new T.MeshLambertMaterial({vertexColors: true}))
    this.copper = new Batch(copperMat, 2)
    this.stucco = new Batch(stuccoMat, 1.4)
    this.fabric = new Batch(fabricMat, 1.1)
    this.glass = new Batch(glassMat)
    this.sash = new Batch(sashMat)
    this.glow = new Batch(glowMat)
    this.spill = new Batch(spillMat)
    this.wash = new Batch(washMat)
    this.roomMat = roomMat
    this.roomBatch = new Batch(roomMat)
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
    this.paint.quadDir(
      [this.at(block, FACE_OUT), y, block.z1], [this.at(block, -block.depth + .06), y, block.z1],
      [this.at(block, -block.depth + .06), y, block.z0], [this.at(block, FACE_OUT), y, block.z0], 0x44443e, [0, 1, 0],
    )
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
    this.signText(0, xBack + .012, za + 1.1, zb - 1.1, 1.94, 2.5, name, 0x8d3630)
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
      [xFace + .04, .055, zb + .2], [xFace + 2.5, .055, zb + .2], [xFace + 2.5, .055, za - .2], [xFace + .04, .055, za - .2], 0xffffff, [0, 1, 0],
      [[0, 0], [1, 0], [1, 1], [0, 1]],
    )
  }

  private doorway(block: Block, zc: number, width: number, top: number) {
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
    this.signText(3000 + block.z0, xFace + .065, zb + .26, zb + 1.18, 1.94, 2.22, 'FIVE & DIME', 0x3a3128)
  }

  private signText(_seed: number, x: number, za: number, zb: number, ya: number, yb: number, text: string, ink: number, sub = '') {
    const map = lettering(text, sub, `#${ink.toString(16).padStart(6, '0')}`)
    this.textures.push(map)
    const material = new T.MeshLambertMaterial({map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .08, transparent: true, alphaTest: .3})
    this.mats.push(material)
    const batch = new Batch(material)
    batch.quadDir([x, ya, zb], [x, ya, za], [x, yb, za], [x, yb, zb], 0xffffff, [1, 0, 0],
      [[0, 0], [1, 0], [1, 1], [0, 1]])
    this.signs.push(batch)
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

  private awning(block: Block, wallY: number, projection: number, color: number) {
    const xFace = this.at(block, FACE_OUT)
    const xEdge = xFace + projection
    const za = block.z0 + .14, zb = block.z1 - .14
    const SOFFIT = 2.45, EDGE = 2.70
    // cloth: inclined top, flat soffit, deep fascia and closed ends
    this.fabric.quadDir([xFace, wallY, zb], [xFace, wallY, za], [xEdge, EDGE, za], [xEdge, EDGE, zb], color, [.4, 1, 0])
    this.fabric.quadDir([xFace, SOFFIT, za], [xEdge, SOFFIT, za], [xEdge, SOFFIT, zb], [xFace, SOFFIT, zb], shade(color, .58), [0, -1, 0])
    this.fabric.quadDir([xEdge, SOFFIT, zb], [xEdge, SOFFIT, za], [xEdge, EDGE, za], [xEdge, EDGE, zb], shade(color, .92), [1, 0, 0])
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
    if (text) this.signText(1000, xFace + .015, block.z0 + .9, block.z1 - .9, ya + (yb - ya) * .18, yb - (yb - ya) * .1, text, ink, sub)
  }

  /* -- the two frontages ------------------------------------------------- */

  private terry(block: Block) {
    const zc = (i: number) => block.z0 + 2 + i * 4
    const bays = [0, 1, 2, 3, 4].map(zc)
    const entrance = bays[2]
    const displays = bays.filter((_, i) => i !== 2)

    // wall body: piers around each upper opening, spandrels, parapet
    const w2 = {sill: 5.46, head: 7.86}, w3 = {sill: 9.22, head: 11.32}
    const open2 = bays.map(z => ({z, w: 1.44})), open3 = bays.map(z => ({z, w: 1.36}))
    this.wall(block, 4.90, w2.sill, OZARK)
    this.wall(block, w2.sill, w2.head, shade(OZARK, .97), open2)
    this.wall(block, w2.head, w3.sill, OZARK)
    this.wall(block, w3.sill, w3.head, shade(OZARK, .97), open3)
    this.wall(block, w3.head, 12.26, OZARK)
    this.wall(block, 12.26, 13.78, shade(OZARK, .95))
    // returns, roof, coping
    this.returnWall(block, block.z1 + .02, .1, 13.78, shade(OZARK, .9), 1)
    this.returnWall(block, block.z0 - .02, .1, 13.78, shade(OZARK, .9), -1)
    this.shell(block, 13.78, shade(OZARK, .8))
    this.room(block, -3.32, 0xbfa887, 3.5, "WALTON'S 5 & 10")
    this.stone.box(this.at(block, WALL_BACK), this.at(block, FACE_OUT + .08), 13.78, 13.94, block.z0 - .04, block.z1 + .04, MARBLE)
    this.roof(block, 11.38)

    // storefront band: kick, glazing, transom, 1950s stucco fascia, marble belt
    this.groundWall(block, [...displays.map(z => ({z, w: 3.44})), {z: entrance, w: 2.24}], .12, 3.54, CREAM)
    for (const z of displays) this.storefront(block, z, 3.44, .96, 3.54, 3.10, z < 5 ? 0 : 1)
    this.doorway(block, entrance, 2.24, 3.26)
    this.paint.quadDir([this.at(block, FACE_OUT), 3.24, entrance + 1.13], [this.at(block, FACE_OUT), 3.24, entrance - 1.13],
      [this.at(block, FACE_OUT), 3.56, entrance - 1.13], [this.at(block, FACE_OUT), 3.56, entrance + 1.13], CREAM, [1, 0, 0])
    for (const z of [block.z0 + .22, block.z0 + 4, block.z0 + 8, block.z0 + 12, block.z1 - .22]) {
      const wide = z === block.z0 + .22 || z === block.z1 - .22
      const half = wide ? .23 : .14
      const xFace = this.at(block, FACE_OUT)
      this.paint.box(xFace - .12, xFace + (wide ? .05 : .02), .12, 3.56, z - half, z + half, CREAM)
      this.stone.box(xFace - .14, xFace + (wide ? .07 : .03), .12, .72, z - half - .03, z + half + .03, MARBLE)
      this.paint.box(xFace - .12, xFace + (wide ? .06 : .03), 3.28, 3.56, z - half - .04, z + half + .04, shade(CREAM, .95))
    }
    this.fascia(block, 3.54, 4.58, CREAM, "WALTON'S 5 - 10", 0x8d3630, 'BENTONVILLE · ARKANSAS')
    this.stone.box(this.at(block, FACE_OUT - .02), this.at(block, FACE_OUT + .09), 4.58, 4.90, block.z0, block.z1, MARBLE)
    this.stone.box(this.at(block, FACE_OUT - .02), this.at(block, FACE_OUT + .07), 8.30, 8.50, block.z0, block.z1, MARBLE)

    // upper windows and the pale copper cornice
    const rr = hash(90210)
    for (const z of bays) this.sashWindow(block, z, w2.sill, 1.44, w2.head - w2.sill, 0 + Math.floor(rr() * 3))
    for (const z of bays) this.sashWindow(block, z, w3.sill, 1.36, w3.head - w3.sill, 3 + Math.floor(rr() * 5))
    const top = this.cornice(block, 12.26, .54)
    this.stone.box(this.at(block, WALL_BACK), this.at(block, FACE_OUT + .02), 13.90, 13.96, block.z0 - .02, block.z1 + .02, MARBLE)

    this.awning(block, 3.44, 1.92, AWNING)
    this.shopLight(block, 4.52, 3.56, 2.45, 1.92)
    this.count++
    return top
  }

  private paperInk(block: Block) {
    const bays = [block.z0 + 2, block.z0 + 6, block.z1 - 2]
    const entrance = bays[1]
    const displays = [bays[0], bays[2]]
    const wall = STUCCO
    const w2 = {sill: 4.98, head: 7.02}, w3 = {sill: 8.16, head: 9.96}
    const open2 = bays.map(z => ({z, w: 1.30})), open3 = bays.map(z => ({z, w: 1.22}))
    this.wall(block, 4.40, w2.sill, wall, [], this.stucco)
    this.wall(block, w2.sill, w2.head, shade(wall, .99), open2, this.stucco)
    this.wall(block, w2.head, w3.sill, wall, [], this.stucco)
    this.wall(block, w3.sill, w3.head, shade(wall, .99), open3, this.stucco)
    this.wall(block, w3.head, 10.26, wall, [], this.stucco)
    this.wall(block, 10.26, 11.32, shade(wall, .96), [], this.stucco)
    this.returnWall(block, block.z1 + .02, .1, 11.32, shade(wall, .94), 1, this.stucco)
    this.returnWall(block, block.z0 - .02, .1, 11.32, shade(wall, .94), -1, this.stucco)
    this.shell(block, 11.32, shade(wall, .9), this.stucco)
    this.roof(block, 11.38)
    this.room(block, -3.32, 0xd6cdb4, 3.2, 'PAPER & INK')
    this.stone.box(this.at(block, WALL_BACK), this.at(block, FACE_OUT + .07), 11.32, 11.46, block.z0 - .03, block.z1 + .03, MARBLE)

    this.groundWall(block, [...displays.map(z => ({z, w: 3.30})), {z: entrance, w: 2.10}], .1, 3.30, PALE)
    for (const z of displays) this.storefront(block, z, 3.30, .86, 3.26, 2.86, 2)
    this.doorway(block, entrance, 2.10, 3.00)
    this.paint.quadDir([this.at(block, FACE_OUT), 2.98, entrance + 1.06], [this.at(block, FACE_OUT), 2.98, entrance - 1.06],
      [this.at(block, FACE_OUT), 3.32, entrance - 1.06], [this.at(block, FACE_OUT), 3.32, entrance + 1.06], PALE, [1, 0, 0])
    for (const z of [block.z0 + .2, bays[0] + 2, bays[2] - 2, block.z1 - .2]) {
      const xFace = this.at(block, FACE_OUT)
      this.paint.box(xFace - .12, xFace + .04, .1, 3.30, z - .16, z + .16, PALE)
      this.stone.box(xFace - .14, xFace + .05, .1, .5, z - .19, z + .19, MARBLE)
    }
    this.fascia(block, 3.26, 4.16, PALE, 'PAPER & INK', 0x33534a, 'STATIONERY · PRESS')
    this.stone.box(this.at(block, FACE_OUT - .02), this.at(block, FACE_OUT + .07), 4.16, 4.42, block.z0, block.z1, MARBLE)
    this.stone.box(this.at(block, FACE_OUT - .02), this.at(block, FACE_OUT + .06), 7.44, 7.60, block.z0, block.z1, MARBLE)
    const rr = hash(70117)
    for (const z of bays) this.sashWindow(block, z, w2.sill, 1.30, w2.head - w2.sill, Math.floor(rr() * 8), PALE)
    for (const z of bays) this.sashWindow(block, z, w3.sill, 1.22, w3.head - w3.sill, Math.floor(rr() * 8), PALE)
    this.cornice(block, 10.26, .40, shade(COPPER, .97))
    this.awning(block, 3.18, 1.70, AWNING_DEEP)
    this.shopLight(block, 4.10, 3.28, 2.45, 1.70)
    this.count++
  }

  build() {
    const hero = HERO_LOT
    const neighbour = NEIGHBOUR_LOT
    if (hero && hero.face === 'E') this.terry({z0: hero.z - hero.d / 2, z1: hero.z + hero.d / 2, front: hero.x + hero.w / 2, depth: hero.w})
    if (neighbour && neighbour.face === 'E') this.paperInk({z0: neighbour.z - neighbour.d / 2, z1: neighbour.z + neighbour.d / 2, front: neighbour.x + neighbour.w / 2, depth: neighbour.w})

    const batches: [Batch, string][] = [
      [this.brick, 'Terry Block brick'],
      [this.stucco, 'Paper & Ink stucco'],
      [this.stone, 'Terry Block marble'],
      [this.paint, 'Terry Block paint'],
      [this.copper, 'Terry Block cornice'],
      [this.fabric, 'Terry Block awnings'],
      [this.glass, 'Terry Block glazing'],
      [this.sash, 'Terry Block sash'],
      [this.glow, 'Terry Block lamps'],
      [this.spill, 'Terry Block light spill'],
      [this.wash, 'Terry Block wall wash'],
      [this.roomBatch, 'Terry Block shop rooms'],
    ]
    for (const batch of this.signs) batches.push([batch, 'Terry Block lettering'])
    for (const [batch, name] of batches) {
      const mesh = batch.mesh(name)
      if (!mesh) continue
      if (name === 'Terry Block glazing' || name === 'Terry Block light spill' || name === 'Terry Block wall wash') {
        mesh.castShadow = false
        mesh.receiveShadow = false
      }
      this.group.add(mesh)
    }
    this.group.name = 'Terry Block streetscape'
  }

  update(night: number, wet: number) {
    const n = clamp01(night), w = clamp01(wet)
    const sash = this.sash.material as T.MeshLambertMaterial
    sash.emissiveIntensity = .10 + 1.05 * n
    for (const batch of this.signs) (batch.material as T.MeshLambertMaterial).emissiveIntensity = .06 + .52 * n
    const glow = this.glow.material as T.MeshLambertMaterial
    glow.emissiveIntensity = .35 + 2.7 * n
    const glass = this.glass.material as T.MeshPhongMaterial
    glass.opacity = .24 - .10 * n
    glass.specular.setRGB(.76 + .14 * w, .84 + .08 * w, .83 + .08 * w)
    const spill = this.spill.material as T.MeshBasicMaterial
    spill.opacity = .02 + .30 * n + .10 * w
    const wash = this.wash.material as T.MeshBasicMaterial
    wash.opacity = .02 + .28 * n + .04 * w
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

  constructor(scene: T.Scene) {
    this.model = new Streetscape()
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

export function addTerryBlock(scene: T.Scene) {
  return new TerryBlock(scene)
}
