import * as T from 'three'
import {edges, nodes, trailCenterline, type MapEdge, type Point} from './mapData'
import {registeredCenterline} from './osmGraft'

/**
 * Road wear decals (round three, Medium and up): asphalt patches, crack seal,
 * utility covers, oil, skid marks and turning scuffs, placed once from the
 * road graph and streamed near the camera as one instanced batch.
 *
 * The decals multiply what is already drawn (blend zero / src colour), so they
 * take the road's own light, shadow, wet sheen and fog with no lighting code of
 * their own. Visual only: no solid, no collider, nothing on Low or software.
 * The atlas is painted here at run time from original vector shapes (no file).
 */

export const DECAL_CELLS = {
  patch: 0, patchIrregular: 1, seal: 2, sealBranch: 3,
  manhole: 4, utilityPlates: 5, oil: 6, drips: 7,
  skid: 8, scuff: 9, pothole: 10, tarSnake: 11,
  trench: 12, smear: 13, stains: 14,
} as const
export type DecalKind = keyof typeof DECAL_CELLS
const ATLAS_COLUMNS = 4

export interface RoadDecal {
  x: number; y: number; z: number
  /** Heading of the decal's length axis (radians, like the road slabs). */
  yaw: number
  /** Across and along size in metres. */
  w: number; d: number
  cell: number
  /** 0..1, how strongly the decal darkens. */
  strength: number
  kind: DecalKind
  /** Carriageway the decal belongs to, for checks: centre line segment and width. */
  road: {ax: number; az: number; bx: number; bz: number; width: number}
}

function hash(a: number, b: number, c = 0) {
  let n = Math.imul(Math.round(a * 16) ^ 0x2c1b3c6d, 0x27d4eb2d) ^ Math.imul(Math.round(b * 16) + c * 977, 0x165667b1)
  n = Math.imul(n ^ (n >>> 15), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 0xffffffff
}

const roadTop = (kind: MapEdge['kind']) => kind === 'highway' ? .076 : .063
const nodeById = new Map(nodes.map(node => [node.id, node]))

/** Every decal on the drivable streets and highways, deterministic. */
export function planRoadDecals(): RoadDecal[] {
  const out: RoadDecal[] = []
  const degree = new Map<string, number>(), widthAt = new Map<string, number>()
  for (const e of edges) if (e.kind !== 'trail') for (const id of [e.a, e.b]) {
    degree.set(id, (degree.get(id) ?? 0) + 1)
    widthAt.set(id, Math.max(widthAt.get(id) ?? 0, e.width))
  }
  for (const e of edges) {
    if (e.kind === 'trail') continue
    const a = nodeById.get(e.a), b = nodeById.get(e.b)
    if (!a || !b) continue
    const detour = trailCenterline(e)
    const line: Point[] = (e.kind === 'street' ? registeredCenterline(e.a, e.b) : detour) ?? [a, b]
    const W = e.width, y = roadTop(e.kind), highway = e.kind === 'highway'
    const lanes = highway ? Math.max(1, Math.floor((W - 6.2) / 7.2)) : W >= 17 ? 2 : 1
    const pitch = highway ? 3.6 : 3.5, start = highway ? 1.025 : 0
    const laneCentre = (k: number, side: number) => side * (start + pitch * (k + .5))
    // Room kept clear of the junction boxes at either end of the edge.
    const clearA = (degree.get(e.a) ?? 0) >= 2 ? (widthAt.get(e.a) ?? W) / 2 + 2.5 : 1.5
    const clearB = (degree.get(e.b) ?? 0) >= 2 ? (widthAt.get(e.b) ?? W) / 2 + 2.5 : 1.5
    const total = line.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - line[i].x, q.z - line[i].z), 0)
    let walked = 0
    for (let j = 1; j < line.length; j++) {
      const p = line[j - 1], q = line[j], sx = q.x - p.x, sz = q.z - p.z, span = Math.hypot(sx, sz)
      if (span < 1) { walked += span; continue }
      const ex = sx / span, ez = sz / span, yaw = Math.atan2(sx, sz)
      const road = {ax: p.x, az: p.z, bx: q.x, bz: q.z, width: W}
      const place = (t: number, across: number, w: number, d: number, kind: DecalKind, strength: number, turn = 0) => {
        const along = walked + t
        if (along - d / 2 < clearA || along + d / 2 > total - clearB) return
        if (t - d / 2 < 0 || t + d / 2 > span) return
        // Whole footprint inside the carriageway, clear of the kerb by 15 cm.
        const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn))
        const halfAcross = (w * c + d * s) / 2
        if (Math.abs(across) + halfAcross > W / 2 - .15) return
        out.push({
          x: p.x + ex * t + ez * across, y, z: p.z + ez * t - ex * across, yaw: yaw + turn, w, d,
          cell: DECAL_CELLS[kind], strength, kind, road,
        })
      }
      for (let t = 3.5; t < span - 3; t += 6.5) {
        const h = hash(p.x + ex * t, p.z + ez * t, j), g = hash(p.z + t, p.x - t, 7 + j), side = g < .5 ? -1 : 1
        const k = Math.floor(hash(t, p.x, 3) * lanes) % lanes
        const jitter = (hash(t, p.z, 5) - .5) * 1.2
        if (h < .17) place(t, (g - .5) * (W - 3.5), 1.7 + g * 1.9, 2.2 + h * 20, h < .08 ? 'patch' : 'patchIrregular', .85)
        else if (h < .28) place(t, (g - .5) * (W - 2.4), 1.25, 3.4 + g * 2.6, 'seal', .9, g < .3 ? Math.PI / 2 : (g - .5) * .5)
        else if (h < .33) place(t, (g - .5) * (W - 4), 3.1, 3.1, 'sealBranch', .85, g * 6)
        else if (h < .40 && !highway) place(t, laneCentre(k, side) + jitter * .4, 1.05, 1.05, 'manhole', 1, g * 6)
        else if (h < .43 && !highway) place(t, laneCentre(k, side) + jitter, 1.3, .9, 'utilityPlates', .9, g * .3)
        else if (h < .55) place(t, laneCentre(k, side) + jitter * .5, 1.1 + g * .8, 1.4 + g * 1.4, h < .5 ? 'oil' : 'drips', .8, g * 2)
        else if (h < .60) place(t, (g - .5) * (W - 3), 1.35, 1.35, 'pothole', .9, g * 6)
        else if (h < .65) place(t, (g - .5) * (W - 4), 3.2, 3.2, 'tarSnake', .8, g * 6)
        else if (h < .69) place(t, (g - .5) * (W - 2.5), 1.0, 5 + g * 4, 'trench', .85)
        else if (h < .74) place(t, laneCentre(k, side), 2.2, 3.5 + g * 2, 'smear', .7)
        else if (h < .78) place(t, (g - .5) * (W - 3), 2.2, 2.2, 'stains', .8, g * 6)
      }
      walked += span
    }
    // Skid marks on the approaches, braking toward each junction.
    if (!highway) for (const [end, sign] of [[e.b, 1], [e.a, -1]] as const) {
      if ((degree.get(end) ?? 0) < 3 || hash(a.x + b.x, a.z + b.z, sign) > .5) continue
      const node = nodeById.get(end)!, other = sign > 0 ? a : b
      const dx = node.x - other.x, dz = node.z - other.z, len = Math.hypot(dx, dz)
      if (len < 30) continue
      const ex = dx / len, ez = dz / len, gap = (widthAt.get(end) ?? W) / 2 + 2.6, d = 5.5 + 3 * hash(len, W)
      const across = -1.75, t = len - gap - d / 2
      out.push({
        x: other.x + ex * t + ez * across, y: roadTop(e.kind), z: other.z + ez * t - ex * across, yaw: Math.atan2(dx, dz), w: 2.25, d,
        cell: DECAL_CELLS.skid, strength: .8, kind: 'skid', road: {ax: other.x, az: other.z, bx: node.x, bz: node.z, width: W},
      })
    }
  }
  // Turning scuffs on the busier junction boxes.
  for (const n of nodes) {
    const w = widthAt.get(n.id) ?? 0, deg = degree.get(n.id) ?? 0
    if (deg < 3 || w > 19 || w < 8) continue
    const h = hash(n.x, n.z, 11)
    if (h > .7) continue
    const r = w * .22
    out.push({
      x: n.x + (h - .35) * r, y: .086, z: n.z + (hash(n.z, n.x, 13) - .5) * r, yaw: h * 12, w: w * .42, d: w * .42,
      cell: DECAL_CELLS.scuff, strength: .75, kind: 'scuff', road: {ax: n.x - w / 2, az: n.z, bx: n.x + w / 2, bz: n.z, width: w},
    })
  }
  return out
}

/* ------------------------------------------------------------------ atlas */

/** Paints the 4 x 4 multiply atlas: white is "no change", darker greys darken the road. */
export function paintRoadDecalAtlas(size = 1024): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, size, size)
  const cell = size / ATLAS_COLUMNS
  let seed = 90211
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const grey = (v: number, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`
  const speckle = (count: number, lo: number, hi: number, alpha: number, r = 2.2) => {
    for (let i = 0; i < count; i++) {
      g.fillStyle = grey(lo + random() * (hi - lo), alpha)
      const s = .6 + random() * r
      g.fillRect(random() * 256 - 128, random() * 256 - 128, s, s)
    }
  }
  const blob = (cx: number, cy: number, rx: number, ry: number, points: number, rough: number) => {
    g.beginPath()
    for (let i = 0; i <= points; i++) {
      const a = i / points * Math.PI * 2, k = 1 + (random() - .5) * rough
      const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k
      if (i) g.lineTo(x, y); else g.moveTo(x, y)
    }
    g.closePath()
  }
  const soft = (cx: number, cy: number, r: number, v: number, a: number) => {
    const gradient = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    gradient.addColorStop(0, grey(v, a))
    gradient.addColorStop(1, grey(v, 0))
    g.fillStyle = gradient
    g.fillRect(cx - r, cy - r, r * 2, r * 2)
  }
  const crack = (x: number, y: number, angle: number, length: number, width: number, v: number, depth: number) => {
    g.strokeStyle = grey(v)
    g.lineWidth = width
    g.lineCap = g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(x, y)
    let px = x, py = y
    for (let s = 0; s < length; s += 9) {
      angle += (random() - .5) * .7
      px += Math.cos(angle) * 9
      py += Math.sin(angle) * 9
      g.lineTo(px, py)
      if (depth > 0 && random() < .07) crack(px, py, angle + (random() < .5 ? 1 : -1) * (.6 + random() * .6), length * .35, width * .7, v + .04, depth - 1)
    }
    g.stroke()
  }
  const draw: Record<DecalKind, () => void> = {
    patch() {
      g.fillStyle = grey(.74)
      g.beginPath(); g.roundRect(-112, -116, 224, 232, 10); g.fill()
      speckle(900, .58, .92, .55)
      g.strokeStyle = grey(.5); g.lineWidth = 7; g.stroke()
    },
    patchIrregular() {
      blob(0, 0, 108, 112, 11, .28)
      g.fillStyle = grey(.7); g.fill()
      g.save(); g.clip(); speckle(800, .56, .9, .5); g.restore()
      g.strokeStyle = grey(.5); g.lineWidth = 6; g.stroke()
    },
    seal() {
      g.strokeStyle = grey(.5); g.lineWidth = 26; g.lineCap = g.lineJoin = 'round'
      g.beginPath()
      for (let y = -118; y <= 118; y += 6) {
        const x = Math.sin(y * .045) * 34 + Math.sin(y * .13 + 1) * 12
        if (y === -118) g.moveTo(x, y); else g.lineTo(x, y)
      }
      g.stroke()
      g.strokeStyle = grey(.42); g.lineWidth = 6; g.stroke()
    },
    sealBranch() {
      crack(-110, 10, -.1, 220, 13, .52, 2)
      crack(-20, -100, 1.4, 190, 11, .55, 2)
    },
    manhole() {
      soft(0, 0, 124, .82, .9)
      g.fillStyle = grey(.5); g.beginPath(); g.arc(0, 0, 96, 0, Math.PI * 2); g.fill()
      g.fillStyle = grey(.66); g.beginPath(); g.arc(0, 0, 84, 0, Math.PI * 2); g.fill()
      g.save(); g.beginPath(); g.arc(0, 0, 80, 0, Math.PI * 2); g.clip()
      g.strokeStyle = grey(.5); g.lineWidth = 5
      for (let i = -96; i <= 96; i += 19) { g.beginPath(); g.moveTo(i, -96); g.lineTo(i, 96); g.stroke(); g.beginPath(); g.moveTo(-96, i); g.lineTo(96, i); g.stroke() }
      g.restore()
      g.fillStyle = grey(.66); g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill()
      g.fillStyle = grey(.35); for (const x of [-52, 52]) { g.beginPath(); g.ellipse(x, 0, 10, 5, 0, 0, Math.PI * 2); g.fill() }
    },
    utilityPlates() {
      for (const [x, w] of [[-62, 96], [66, 76]] as const) {
        g.fillStyle = grey(.56); g.fillRect(x - w / 2, -w / 2 - 10, w, w + 20)
        g.strokeStyle = grey(.42); g.lineWidth = 5; g.strokeRect(x - w / 2, -w / 2 - 10, w, w + 20)
        g.strokeStyle = grey(.62); g.lineWidth = 3
        for (let i = -w / 2 + 8; i < w / 2; i += 12) { g.beginPath(); g.moveTo(x + i, -w / 2 - 6); g.lineTo(x + i, w / 2 + 6); g.stroke() }
      }
    },
    oil() {
      for (let i = 0; i < 9; i++) soft((random() - .5) * 110, (random() - .5) * 120, 40 + random() * 50, .42, .32)
      soft(0, 0, 70, .38, .4)
    },
    drips() {
      for (let i = 0; i < 46; i++) soft((random() - .5) * 70 + Math.sin(i) * 20, (random() - .5) * 220, 6 + random() * 14, .35, .5)
      soft(0, 0, 90, .6, .35)
    },
    skid() {
      for (const x of [-88, 88]) {
        const gradient = g.createLinearGradient(0, -126, 0, 126)
        gradient.addColorStop(0, grey(.62, 0)); gradient.addColorStop(.2, grey(.5, .8))
        gradient.addColorStop(.85, grey(.42, 1)); gradient.addColorStop(1, grey(.42, .2))
        g.fillStyle = gradient
        g.fillRect(x - 13, -126, 26, 252)
      }
      g.save(); g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 260; i++) { g.fillStyle = grey(.08, .5); g.fillRect((random() < .5 ? -88 : 88) + (random() - .5) * 26, random() * 252 - 126, 3, 1.5) }
      g.restore()
    },
    scuff() {
      g.lineCap = 'round'
      for (let i = 0; i < 16; i++) {
        const r = 40 + random() * 80, a = random() * Math.PI * 2
        g.strokeStyle = grey(.6 + random() * .15, .28); g.lineWidth = 10 + random() * 14
        g.beginPath(); g.arc((random() - .5) * 40, (random() - .5) * 40, r, a, a + .9 + random() * 1.2); g.stroke()
      }
    },
    pothole() {
      blob(0, 0, 96, 88, 9, .3)
      g.fillStyle = grey(.64); g.fill()
      g.save(); g.clip(); speckle(500, .45, .8, .6, 3); g.restore()
      g.strokeStyle = grey(.46); g.lineWidth = 8; g.stroke()
    },
    tarSnake() {
      for (let i = 0; i < 5; i++) crack((random() - .5) * 180, (random() - .5) * 180, random() * 6.3, 120 + random() * 90, 7 + random() * 4, .48, 1)
    },
    trench() {
      g.fillStyle = grey(.72); g.fillRect(-90, -124, 180, 248)
      speckle(700, .56, .9, .5)
      g.strokeStyle = grey(.56); g.lineWidth = 7; g.strokeRect(-90, -124, 180, 248)
    },
    smear() {
      for (let i = 0; i < 6; i++) soft((random() - .5) * 60, (random() - .5) * 170, 60 + random() * 40, .7, .3)
    },
    stains() {
      for (let i = 0; i < 14; i++) soft((random() - .5) * 190, (random() - .5) * 190, 10 + random() * 30, .5, .45)
    },
  }
  for (const [kind, index] of Object.entries(DECAL_CELLS) as [DecalKind, number][]) {
    const x = (index % ATLAS_COLUMNS) * cell, y = Math.floor(index / ATLAS_COLUMNS) * cell
    g.save()
    g.beginPath(); g.rect(x + 2, y + 2, cell - 4, cell - 4); g.clip()
    g.translate(x + cell / 2, y + cell / 2)
    g.scale(cell / 256, cell / 256)
    draw[kind]()
    g.restore()
  }
  return canvas
}

/* ------------------------------------------------------------------ batch */

const vertexShader = /* glsl */ `
attribute float decalCell;
attribute float decalStrength;
uniform float range;
varying vec2 vUv;
varying float vFade;
void main() {
  float row = floor( decalCell / ${ATLAS_COLUMNS}.0 ), column = decalCell - row * ${ATLAS_COLUMNS}.0;
  vUv = vec2( column + .012 + .976 * uv.x, ${ATLAS_COLUMNS - 1}.0 - row + .012 + .976 * uv.y ) / ${ATLAS_COLUMNS}.0;
  vec4 world = modelMatrix * instanceMatrix * vec4( position, 1.0 );
  float distance = length( world.xyz - cameraPosition );
  vFade = decalStrength * ( 1.0 - smoothstep( range * .72, range, distance ) );
  gl_Position = projectionMatrix * viewMatrix * world;
}`
const fragmentShader = /* glsl */ `
uniform sampler2D atlas;
uniform float depth;
varying vec2 vUv;
varying float vFade;
void main() {
  vec3 tone = texture2D( atlas, vUv ).rgb;
  // Multiply blend: the output is the factor applied to what is underneath.
  gl_FragColor = vec4( mix( vec3( 1.0 ), pow( clamp( tone, vec3( 0.0 ), vec3( 1.0 ) ), vec3( depth ) ), vFade ), 1.0 );
}`

const cellSize = 48
type Cell = RoadDecal[]

export interface RoadDecalStats { planned: number; drawn: number; range: number; atlas: number; bakeMs: number }

/** One instanced multiply batch, refreshed when the camera moves a few metres. */
export class RoadDecals {
  readonly mesh: T.InstancedMesh
  readonly stats: RoadDecalStats = {planned: 0, drawn: 0, range: 0, atlas: 0, bakeMs: 0}
  private readonly cells = new Map<string, Cell>()
  private readonly texture: T.CanvasTexture
  private readonly cellAttribute: T.InstancedBufferAttribute
  private readonly strengthAttribute: T.InstancedBufferAttribute
  private readonly uniforms = {atlas: {value: null as T.Texture | null}, range: {value: 90}, depth: {value: 1.55}}
  private readonly last = new T.Vector3(Infinity, 0, 0)
  private lastRange = -1
  private readonly capacity: number

  constructor(scene: T.Scene, decals: readonly RoadDecal[] = planRoadDecals(), capacity = 900, atlasSize = 1024) {
    const started = performance.now()
    this.capacity = capacity
    for (const decal of decals) {
      const key = `${Math.floor(decal.x / cellSize)}:${Math.floor(decal.z / cellSize)}`
      let list = this.cells.get(key)
      if (!list) this.cells.set(key, list = [])
      list.push(decal)
    }
    this.texture = new T.CanvasTexture(paintRoadDecalAtlas(atlasSize))
    this.texture.colorSpace = T.NoColorSpace
    this.texture.anisotropy = 4
    this.texture.name = 'Road wear decal atlas'
    this.uniforms.atlas.value = this.texture
    const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.cellAttribute = new T.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(T.DynamicDrawUsage)
    this.strengthAttribute = new T.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('decalCell', this.cellAttribute)
    geometry.setAttribute('decalStrength', this.strengthAttribute)
    const material = new T.ShaderMaterial({
      name: 'Road wear decals', uniforms: this.uniforms, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, toneMapped: false, fog: false,
      blending: T.CustomBlending, blendEquation: T.AddEquation,
      blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    this.mesh = new T.InstancedMesh(geometry, material, capacity)
    this.mesh.name = 'Road wear decals'
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1
    this.mesh.visible = false
    scene.add(this.mesh)
    this.stats.planned = decals.length
    this.stats.atlas = atlasSize
    this.stats.bakeMs = Math.round(performance.now() - started)
  }

  /** range 0 hides the batch. `depth` > 1 deepens the darkening (wet asphalt hides less). */
  update(camera: T.Camera, range: number, visible = true) {
    if (!visible || range <= 0) { this.mesh.visible = false; return }
    this.mesh.visible = this.mesh.count > 0
    const p = camera.position
    this.uniforms.range.value = range
    if (range === this.lastRange && this.last.distanceToSquared(p) < 9) return
    this.last.copy(p)
    this.lastRange = range
    const reach = range * range, matrix = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), v = new T.Vector3(), up = new T.Vector3(0, 1, 0)
    const near: [number, RoadDecal][] = []
    for (let i = Math.floor((p.x - range) / cellSize); i <= Math.floor((p.x + range) / cellSize); i++) {
      for (let j = Math.floor((p.z - range) / cellSize); j <= Math.floor((p.z + range) / cellSize); j++) {
        for (const decal of this.cells.get(`${i}:${j}`) ?? []) {
          const distance = (decal.x - p.x) ** 2 + (decal.z - p.z) ** 2
          if (distance < reach) near.push([distance, decal])
        }
      }
    }
    near.sort((a, b) => a[0] - b[0])
    const count = Math.min(this.capacity, near.length)
    for (let i = 0; i < count; i++) {
      const decal = near[i][1]
      matrix.compose(v.set(decal.x, decal.y, decal.z), q.setFromAxisAngle(up, decal.yaw), s.set(decal.w, 1, decal.d))
      this.mesh.setMatrixAt(i, matrix)
      this.cellAttribute.setX(i, decal.cell)
      this.strengthAttribute.setX(i, decal.strength)
    }
    this.mesh.count = count
    this.mesh.visible = count > 0
    this.stats.drawn = count
    this.stats.range = range
    for (const attribute of [this.mesh.instanceMatrix, this.cellAttribute, this.strengthAttribute]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, count * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as T.Material).dispose()
    this.texture.dispose()
  }
}
