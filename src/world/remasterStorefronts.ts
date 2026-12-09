import * as T from 'three'
import {showroomDepth,storefrontBays} from './shopDepth'
import {isHistoricChurch} from './downtownLandmarks'
import {buildings, type Footprint} from './mapData'
import {NeonSigns} from './neonSigns'

type Item = {m: Float32Array; color: T.Color; cell: number; detail: boolean}
type Batch = {geometry: T.BufferGeometry; material: T.Material; cells: boolean; mesh?: T.InstancedMesh; items: Item[]; next: Item[]}
type Frontage = {x: number; z: number; sin: number; cos: number; bound: T.Sphere; items: Item[][]; lod: 0 | 1 | 2}

const painted = [0xd6c9ad, 0x778a74, 0xe1dccd, 0x6d3a30, 0x35544b, 0x3b403c, 0xb7a98c]
const stone = 0xc9c2ae
const iron = 0x2b2d2b
const goods = [0xc9a15e, 0xa5553f, 0x5f7f6d, 0xbdb5a0, 0x8f6f92, 0xc47f4d, 0x6f7f93]
const floors = [0x6c4a33, 0x7c5539, 0x5d4433, 0x84634a]
const shelves = [0x8a6a4c, 0x9a7a58, 0x745840, 0xa88963]
const reveals = 0x2c2723
const retail = new Set(['shop', 'cafe', 'dime', 'hotel', 'mercantile', 'retail'])

const yawOf = (face: Footprint['face']) => face === 'E' ? Math.PI / 2 : face === 'W' ? -Math.PI / 2 : face === 'N' ? Math.PI : 0
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const hash = (seed: number) => {
  let v = seed >>> 0
  return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296 }
}
const pick = <A>(a: A[], r: () => number) => a[Math.floor(r() * a.length)]
const shade = (hex: number, k: number) => new T.Color(hex).multiplyScalar(k)

function interiorAtlas(software: boolean) {
  const cell = 512, cols = 4
  const c = document.createElement('canvas')
  const scale = software ? .5 : 1
  c.width = c.height = cell * cols * scale
  const g = c.getContext('2d')!
  g.scale(scale, scale)
  for (let n = 0; n < cols * cols; n++) {
    const r = hash(9109 + n * 7919), ox = n % cols * cell, oy = Math.floor(n / cols) * cell
    g.save(); g.translate(ox, oy); g.beginPath(); g.rect(0, 0, cell, cell); g.clip()
    const dark = n >= 12
    const casework = dark ? n % 3 : Math.floor(n / 4)
    const warm = dark ? .10 : .62 + r() * .26
    const wall = dark ? [42, 36, 32] : [Math.round(96 + r() * 34), Math.round(72 + r() * 26), Math.round(54 + r() * 20)]
    const floor = dark ? [30, 25, 22] : [Math.round(82 + r() * 30), Math.round(57 + r() * 22), Math.round(38 + r() * 16)]
    g.fillStyle = `rgb(${wall[0]},${wall[1]},${wall[2]})`; g.fillRect(0, 0, cell, cell)
    const vx = cell * (.42 + r() * .16), vy = cell * .44
    const floorGrad = g.createLinearGradient(0, cell, 0, vy)
    floorGrad.addColorStop(0, `rgb(${floor[0]},${floor[1]},${floor[2]})`)
    floorGrad.addColorStop(1, `rgb(${Math.round(floor[0] * .56)},${Math.round(floor[1] * .56)},${Math.round(floor[2] * .56)})`)
    g.fillStyle = floorGrad
    g.beginPath(); g.moveTo(0, cell); g.lineTo(cell, cell); g.lineTo(vx + cell * .30, vy); g.lineTo(vx - cell * .30, vy); g.closePath(); g.fill()
    g.strokeStyle = `rgba(${Math.round(floor[0] * .55)},${Math.round(floor[1] * .55)},${Math.round(floor[2] * .55)},.55)`
    g.lineWidth = 2
    for (let i = 1; i < 7; i++) {
      const t = i / 7, y = cell - (cell - vy) * t
      g.beginPath(); g.moveTo(vx - cell * .30 - (vx - cell * .30) * (1 - t) * .9, y); g.lineTo(vx + cell * .30 + (cell - vx - cell * .30) * (1 - t) * .9, y); g.stroke()
    }
    for (let i = -4; i <= 4; i++) {
      g.beginPath(); g.moveTo(vx + i * cell * .035, vy); g.lineTo(vx + i * cell * .35, cell); g.stroke()
    }
    const back = g.createLinearGradient(0, 0, 0, cell * .62)
    back.addColorStop(0, `rgba(${Math.round(wall[0] * 1.18)},${Math.round(wall[1] * 1.18)},${Math.round(wall[2] * 1.18)},1)`)
    back.addColorStop(1, `rgba(${wall[0]},${wall[1]},${wall[2]},1)`)
    g.fillStyle = back; g.fillRect(vx - cell * .30, 0, cell * .60, vy)
    const shelfTone = `rgb(${Math.round(wall[0] * .58)},${Math.round(wall[1] * .58)},${Math.round(wall[2] * .58)})`
    const board = `rgba(${Math.round(wall[0] * 1.24)},${Math.round(wall[1] * 1.17)},${wall[2]},.78)`
    g.fillStyle = shelfTone
    g.fillRect(vx - cell * .29, 55, 9, vy - 60)
    g.fillRect(vx + cell * .27, 55, 9, vy - 60)
    for (let i = 0; i < 4; i++) {
      const y = vy - 18 - i * 52
      g.fillStyle = shelfTone; g.fillRect(vx - cell * .29, y, cell * .57, 7)
      g.fillStyle = board; g.fillRect(vx - cell * .282, y, cell * .55, 2)
      if (i === 3) continue
      const count = 3 + Math.floor(r() * 4)
      for (let j = 0; j < count; j++) {
        const w = 13 + r() * 25, h = 14 + r() * 25
        const tone = pick(goods, r)
        const cc = new T.Color(tone).multiplyScalar(dark ? .32 : .72 + r() * .4)
        const x = vx - cell * .27 + j * (cell * .53 / count) + r() * 9
        g.fillStyle = `#${cc.getHexString()}`
        if (casework === 0) {
          const spine = w * .27
          g.fillRect(x, y - h, spine, h)
          g.fillRect(x + spine + 2, y - h * .83, spine * .82, h * .83)
          g.fillRect(x + spine * 2 + 3, y - h * .69, spine * .93, h * .69)
          g.fillStyle = 'rgba(233,218,179,.43)'
          g.fillRect(x + 1, y - h + 4, spine - 2, 1.4)
          g.fillRect(x + spine + 3, y - h * .33, spine * .82 - 2, 2)
        } else if (casework === 1) {
          const mug = Math.min(h * .67, w * .71)
          g.beginPath(); g.moveTo(x, y - mug); g.lineTo(x + mug, y - mug)
          g.lineTo(x + mug * .83, y - 2); g.lineTo(x + mug * .17, y - 2); g.closePath(); g.fill()
          g.lineWidth = 2.5; g.strokeStyle = g.fillStyle
          g.beginPath(); g.ellipse(x + mug, y - mug * .63, mug * .26, mug * .24, 0, -Math.PI / 2, Math.PI / 2); g.stroke()
          g.fillStyle = 'rgba(233,218,179,.35)'; g.fillRect(x + 2, y - mug, mug - 4, 1.5)
        } else {
          g.fillRect(x, y - h * .62, w, h * .62)
          g.fillStyle = 'rgba(238,224,190,.28)'
          g.fillRect(x, y - h * .62, w, 2)
          g.fillRect(x + w * .20, y - h * .44, w * .60, h * .20)
        }
      }
    }
    if (r() > .52) {
      const cx = vx + (r() - .5) * cell * .42
      g.fillStyle = shelfTone; g.fillRect(cx - cell * .18, vy - 92, cell * .36, cell * .16)
      g.fillStyle = `rgba(${Math.round(wall[0] * .45)},${Math.round(wall[1] * .45)},${Math.round(wall[2] * .45)},1)`
      g.fillRect(cx - cell * .18, vy - 84, cell * .36, 5)
    }
    if (!dark) {
      for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
        const px = vx + (r() - .5) * cell * .44, py = cell * (.10 + r() * .12)
        const halo = g.createRadialGradient(px, py, 2, px, py, 40 + r() * 34)
        halo.addColorStop(0, 'rgba(255,222,168,.95)')
        halo.addColorStop(.18, 'rgba(255,203,132,.55)')
        halo.addColorStop(1, 'rgba(255,186,110,0)')
        g.fillStyle = halo; g.beginPath(); g.arc(px, py, 74, 0, Math.PI * 2); g.fill()
        g.strokeStyle = 'rgba(38,30,24,.75)'; g.lineWidth = 2
        g.beginPath(); g.moveTo(px, 0); g.lineTo(px, py - 8); g.stroke()
      }
    }
    const vignette = g.createRadialGradient(cell * .5, cell * .48, cell * .2, cell * .5, cell * .5, cell * .74)
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, dark ? 'rgba(0,0,0,.55)' : 'rgba(0,0,0,.34)')
    g.fillStyle = vignette; g.fillRect(0, 0, cell, cell)
    if (!dark) {
      // The room stays darker than the street, so the pane reads as glass with
      // a room behind it rather than a lit card pasted on the wall.
      const soffit = g.createLinearGradient(0, 0, 0, cell * .26)
      soffit.addColorStop(0, 'rgba(9,9,8,.72)'); soffit.addColorStop(1, 'rgba(9,9,8,0)')
      g.fillStyle = soffit; g.fillRect(0, 0, cell, cell * .26)
      g.fillStyle = 'rgba(14,13,12,.26)'; g.fillRect(0, 0, cell, cell)
      // Two or three people standing behind the display, rim-lit by the shop lamps.
      for (let i = 0, count = 1 + Math.floor(r() * 3); i < count; i++) {
        const fx = cell * (.14 + r() * .72), s = cell * (.20 + r() * .10), fy = vy + (cell - vy) * (.55 + r() * .35)
        const body = () => {
          g.beginPath(); g.arc(fx, fy - s * .80, s * .16, 0, Math.PI * 2)
          g.moveTo(fx - s * .26, fy); g.lineTo(fx - s * .19, fy - s * .58)
          g.lineTo(fx + s * .19, fy - s * .58); g.lineTo(fx + s * .26, fy); g.closePath()
        }
        body(); g.fillStyle = 'rgba(12,10,9,.86)'; g.fill()
        body(); g.strokeStyle = 'rgba(255,214,168,.22)'; g.lineWidth = 2; g.stroke()
      }
    }
    g.globalAlpha = .08 + warm * .05; g.fillStyle = '#ffd9a0'; g.fillRect(0, 0, cell, cell); g.globalAlpha = 1
    g.restore()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = software ? 1 : 4
  return map
}

function reflectionMap() {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 256
  const g = c.getContext('2d')!
  g.clearRect(0, 0, 256, 256)
  const sky = g.createLinearGradient(0, 0, 0, 256)
  sky.addColorStop(0, 'rgba(196,224,230,.52)')
  sky.addColorStop(.45, 'rgba(150,182,186,.16)')
  sky.addColorStop(1, 'rgba(255,214,164,.05)')
  g.fillStyle = sky; g.fillRect(0, 0, 256, 256)
  // A distant cornice and its windows break up the reflection near the eye line.
  g.fillStyle = 'rgba(122,147,143,.17)'; g.fillRect(0, 147, 256, 37)
  g.fillStyle = 'rgba(206,222,214,.21)'; g.fillRect(0, 145, 256, 3)
  for (let x = 7; x < 256; x += 23) {
    g.fillStyle = 'rgba(91,125,131,.18)'; g.fillRect(x, 153, 11, 20)
    g.fillStyle = 'rgba(212,224,210,.19)'; g.fillRect(x - 1, 173, 13, 2)
  }
  for (const [x, w, a] of [[38, 22, .20], [104, 13, .13], [176, 30, .17]]) {
    const s = g.createLinearGradient(x, 0, x + w, 256)
    s.addColorStop(0, `rgba(232,244,244,${a})`)
    s.addColorStop(.65, `rgba(208,226,228,${a * .4})`)
    s.addColorStop(1, 'rgba(208,226,228,0)')
    g.fillStyle = s; g.fillRect(x, 0, w, 256)
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function spillMap() {
  const c = document.createElement('canvas')
  c.width = 128; c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 78, 2, 64, 78, 82)
  grad.addColorStop(0, 'rgba(255,220,164,.72)')
  grad.addColorStop(.45, 'rgba(255,206,144,.28)')
  grad.addColorStop(1, 'rgba(255,196,128,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

const dummy = new T.Object3D()
const boxGeo = new T.BoxGeometry(1, 1, 1)
const planeGeo = new T.PlaneGeometry(1, 1)
const tileGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const bulbGeo = new T.IcosahedronGeometry(.5, 0)

export interface StorefrontOptions {
  include?: (footprint: Footprint) => boolean
  software?: boolean
}

export class Storefronts {
  readonly group = new T.Group()
  readonly count: number
  private readonly software: boolean
  private readonly batches: Batch[] = []
  private readonly frontages: Frontage[] = []
  private readonly selected: Frontage[] = []
  private readonly frustum = new T.Frustum()
  private readonly projectionView = new T.Matrix4()
  private readonly previousEye = new T.Vector3(Infinity, Infinity, Infinity)
  private readonly previousDirection = new T.Vector3()
  private readonly direction = new T.Vector3()
  private previousProjection = 0
  private readonly backMat: T.MeshBasicMaterial | T.MeshLambertMaterial
  private readonly glassMat: T.MeshPhongMaterial
  private readonly glassReflection = {value: .07}
  private readonly glowMat: T.MeshLambertMaterial
  private readonly trimMat: T.MeshLambertMaterial
  private readonly spillMat: T.MeshBasicMaterial
  /** Night signage downtown; absent on the software tier (no extra draw calls). */
  readonly neon: NeonSigns | null

  constructor(private readonly scene: T.Scene, options: StorefrontOptions = {}) {
    const software = this.software = options.software ?? false
    const atlas = interiorAtlas(software)
    this.backMat = software
      ? new T.MeshBasicMaterial({map: atlas})
      : new T.MeshLambertMaterial({map: atlas, emissive: 0xffffff, emissiveIntensity: .2})
    this.backMat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float interiorCell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
        #include <uv_vertex>
        vMapUv = vec2((mod(interiorCell,4.)+.006+.988*uv.x)/4.,(3.-floor(interiorCell/4.)+.006+.988*uv.y)/4.);`)
      if (!software) shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>', 'totalEmissiveRadiance *= sampledDiffuseColor.rgb;',
      )
    }
    this.backMat.customProgramCacheKey = () => software ? 'storefront-lightweight-back' : 'storefront-back'
    this.glassMat = new T.MeshPhongMaterial({map: software ? null : reflectionMap(), color: 0x8fa8a6, specular: 0xe4f1ec, shininess: 120, transparent: true, opacity: .27, depthWrite: false})
    if (!software) {
      this.glassMat.onBeforeCompile = shader => {
        shader.uniforms.storefrontReflection = this.glassReflection
        shader.fragmentShader = `uniform float storefrontReflection;\n${shader.fragmentShader}`
          .replace('#include <map_fragment>', 'vec4 paneReflection = texture2D(map, vMapUv);')
          .replace('#include <emissivemap_fragment>', `
            float angle = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            float reflectance = storefrontReflection * (0.58 + 0.92 * angle * angle);
            totalEmissiveRadiance += paneReflection.rgb * paneReflection.a * reflectance / opacity;
          `)
      }
      this.glassMat.customProgramCacheKey = () => 'storefront-glass-reflection'
    }
    this.glowMat = new T.MeshLambertMaterial({emissive: 0xffffff, emissiveIntensity: .1})
    this.glowMat.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;')
    }
    this.glowMat.customProgramCacheKey = () => 'storefront-glow'
    this.trimMat = new T.MeshLambertMaterial()
    if (!software) {
      this.trimMat.emissive.setHex(0xffffff)
      this.trimMat.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute float interiorCell;\nflat varying float vTube;\n' +
          shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vTube = step(.5, interiorCell);')
        shader.fragmentShader = 'flat varying float vTube;\n' +
          shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb * vTube;')
      }
      this.trimMat.customProgramCacheKey = () => 'storefront-trim-and-fixtures'
    }
    this.spillMat = new T.MeshBasicMaterial({map: software ? null : spillMap(), transparent: true, opacity: .04, depthWrite: false, blending: T.AdditiveBlending})

    const batch = (geometry: T.BufferGeometry, material: T.Material, cells = false) => {
      this.batches.push({geometry, material, cells, items: [], next: []})
      return this.batches.length - 1
    }
    const paint = batch(boxGeo, this.trimMat, !software)
    const back = batch(planeGeo, this.backMat, true)
    const glass = batch(planeGeo, this.glassMat)
    const glow = batch(bulbGeo, this.glowMat)
    const spill = batch(tileGeo, this.spillMat)

    let count = 0
    for (const b of buildings) {
      if (!retail.has(b.style) || isHistoricChurch(b) || options.include && !options.include(b)) continue
      const depth = showroomDepth(b)
      // Shallow historic storefronts use the city facade atlas at street level.
      if (!depth && b.style !== 'retail') continue
      const yaw = yawOf(b.face)
      const c = Math.cos(yaw), s = Math.sin(yaw)
      const W = Math.abs(c) > .5 ? b.w : b.d, D = Math.abs(c) > .5 ? b.d : b.w
      const front = D / 2
      const point = (u: number, n: number): [number, number] => [b.x + u * c + n * s, b.z - u * s + n * c]
      const [frontX, frontZ] = point(0, front)
      const items = this.batches.map((): Item[] => [])
      this.frontages.push({x: frontX, z: frontZ, sin: s, cos: c,
        bound: new T.Sphere(new T.Vector3(frontX, 1.4, frontZ), W / 2 + 7), items, lod: 0})
      const put = (batch: number, x: number, y: number, z: number, w: number, h: number, d: number, rotation: number, color: number, cell = -1, detail = false) => {
        if (software && (detail || batch === glass || batch === glow || batch === spill)) return
        dummy.position.set(x, y, z); dummy.rotation.set(0, rotation, 0, 'YXZ'); dummy.scale.set(w, h, d); dummy.updateMatrix()
        items[batch].push({m: new Float32Array(dummy.matrix.elements), color: new T.Color(color), cell, detail})
      }
      const r = hash((b.x * 2438 + b.z * 3671) | 0)
      const bayCount = storefrontBays(b, Math.max(3, Math.floor(W / 4)))
      const span = W - .44
      const origin = -span / 2
      const bay = span / bayCount
      const door = Math.floor(bayCount / 2)
      const frame = pick(painted, r)
      const trim = r() < .42 ? stone : shade(frame, 1.22).getHex()
      const kick = r() < .5 ? shade(trim, .62).getHex() : stone
      const floor = pick(floors, r)
      const shelf = pick(shelves, r)
      const inner = bay - .30
      const frameDepth = .46
      const glassDepth = front + .36
      const backdrop=front+.19-depth,roomMid=front+.265-depth/2
      const windowCell = (variant: number) => variant >= 12 ? variant
        : (b.style === 'cafe' ? 4 : b.style === 'mercantile' || b.style === 'retail' ? 8 : 0) + variant % 4

      for (let i = 0; i <= bayCount; i++) {
        const [x, z] = point(origin + i * bay, front + frameDepth / 2)
        put(paint, x, 1.36, z, .40, 2.72, frameDepth, yaw, frame)
        const [cx, cz] = point(origin + i * bay, front + .31)
        put(paint, cx, .14, cz, .52, .28, .62, yaw, shade(frame, .72).getHex(), -1, true)
      }

      for (let i = 0; i < bayCount; i++) {
        const u = origin + (i + .5) * bay
        const entry = i === door
        const [hx, hz] = point(u, front + .24)
        put(paint, hx, 2.70, hz, bay + .02, .12, .44, yaw, frame)
        if (!entry) {
          const [bx, bz] = point(u, front + .28)
          put(paint, bx, .28, bz, inner, .56, .34, yaw, kick)
          const [sx, sz] = point(u, front + .23)
          put(paint, sx, .585, sz, inner + .06, .10, .38, yaw, trim)
          const [gx, gz] = point(u, glassDepth)
          put(glass, gx, 1.445, gz, inner - .02, 1.72, 1, yaw, 0xffffff)
          const [tx, tz] = point(u, glassDepth)
          put(glass, tx, 2.485, tz, inner - .02, .30, 1, yaw, 0xffffff)
          // Three mullions divide the pane, so the shopfront reads as glazing
          // joined in bays instead of one sheet of dark glass.
          for (const mullion of software ? [0] : [-1, 0, 1]) {
            const [mx, mz] = point(u + mullion * inner * .26, front + .40)
            put(paint, mx, 1.445, mz, .055, 1.72, .045, yaw, iron)
          }
          const [rx, rz] = point(u, front + .405)
          put(paint, rx, 2.32, rz, inner, .06, .05, yaw, frame)
          const [px, pz] = point(u, software ? front+.195 : backdrop)
          put(back, px, 1.50, pz, inner - .02, 2.32, 1, yaw, 0xffffff, windowCell(Math.floor(r() * 16)))
          if (software) continue
          const [fx, fz] = point(u, roomMid)
          put(paint, fx, .565, fz, inner - .04, .04, .19+depth, yaw, floor, -1, true)
          for (const side of [-1, 1]) {
            const [jx, jz] = point(u + side * (bay / 2 - .135), roomMid)
            put(paint, jx, 1.445, jz, .07, 1.72, .20+depth, yaw, reveals, -1, true)
          }
          const [ox, oz] = point(u, roomMid)
          put(paint, ox, 2.315, oz, inner - .02, .06, .20+depth, yaw, reveals, -1, true)
          for (let k = 0; k < 3; k++) {
            const y = .95 + k * .45
            const [shx, shz] = point(u, depth?backdrop+.41:front+.255)
            put(paint, shx, y, shz, inner - .12, .035,depth?.49:.115, yaw, shelf, -1, true)
            for (let j = 0; j < 2; j++) {
              const [gxx, gzz] = point(u - inner * .22 + j * inner * .30 + (r() - .5) * .08,depth?backdrop+.45:front+.275)
              put(paint, gxx, y + .085, gzz, .13 + r() * .11, .13 + r() * .10, .085, yaw, pick(goods, r), -1, true)
            }
          }
          const [bxx, bzz] = point(u + (r() - .5) * .35, front + .27)
          put(glow, bxx, 2.24, bzz, .145, .13, .145, yaw, 0xffd7a0, -1, true)
          const [cxx, czz] = point(u + (r() - .5) * .35, front + .27)
          put(paint, cxx, 2.40, czz, .018, .22, .018, yaw, 0x4a4138, 1, true)
          const [lsx, lsz] = point(u, front + .285)
          put(paint, lsx, 2.305, lsz, inner - .34, .025, .05, yaw, 0xffe0b0, 1, true)
          const [spx, spz] = point(u, front + 1.02)
          put(spill, spx, .045, spz, inner + .16, 1, 1.65, yaw, 0xffd2a2, -1, true)
        } else {
          const [dx, dz] = point(u, front + .35)
          put(glass, dx, 1.36, dz, .98, 2.12, 1, yaw, 0xffffff)
          const [px, pz] = point(u, front + .23)
          put(back, px, 1.36, pz, .98, 2.12, 1, yaw, 0xffffff, 12 + door % 4)
          for (const side of [-1, 1]) {
            const [jx, jz] = point(u + side * .52, front + .39)
            put(paint, jx, 1.36, jz, .07, 2.12, .05, yaw, trim)
            const [rx, rz] = point(u + side * (bay / 2 - .135), front + .265)
            put(paint, rx, 1.36, rz, .08, 2.20, .24, yaw, reveals, -1, true)
          }
          const [tx, tz] = point(u, front + .37)
          put(paint, tx, 2.44, tz, 1.06, .07, .05, yaw, trim)
          const [kx, kz] = point(u, front + .375)
          put(paint, kx, .22, kz, .92, .18, .03, yaw, shade(trim, .85).getHex(), -1, true)
          const [gx, gz] = point(u + .34, front + .395)
          put(paint, gx, 1.04, gz, .05, .24, .05, yaw, iron, -1, true)
          const [hx2, hz2] = point(u, front + .26)
          put(paint, hx2, 2.315, hz2, inner - .02, .06, .20, yaw, reveals, -1, true)
          const [bx2, bz2] = point(u, front + .29)
          put(paint, bx2, 2.50, bz2, inner - .30, .26, .035, yaw, 0xffe0b0, 1, true)
          const [sx2, sz2] = point(u, front + .72)
          put(spill, sx2, .045, sz2, 1.5, 1, 1.1, yaw, 0xffd2a2, -1, true)
        }
      }
      count++
    }

    this.count = count
    this.neon = software ? null : new NeonSigns(buildings.filter(b => !options.include || options.include(b)))
    if (this.neon) this.group.add(this.neon.mesh)
    this.group.name = 'Bentonville storefronts'
    scene.add(this.group)
  }

  private stream(camera: T.Camera) {
    camera.getWorldDirection(this.direction)
    const eye = camera.position
    const projection = camera.projectionMatrix.elements[0]
    // The frontage bounds already have padding for small chase-camera movements.
    const sameProjection = Math.abs(projection - this.previousProjection) <= Math.abs(projection) * .009
    if (eye.distanceToSquared(this.previousEye) < 4 &&
        this.direction.dot(this.previousDirection) > .998 &&
        sameProjection) return
    this.previousEye.copy(eye)
    this.previousDirection.copy(this.direction)
    this.previousProjection = projection
    this.frustum.setFromProjectionMatrix(this.projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))

    this.selected.length = 0
    let changed = false
    for (const front of this.frontages) {
      const dx = eye.x - front.x, dz = eye.z - front.z
      const depth = dx * front.sin + dz * front.cos
      const side = Math.max(0, Math.abs(dx * front.cos - dz * front.sin) - front.bound.radius + 7)
      const distance = Math.hypot(depth, side)
      let lod: Frontage['lod'] = 0
      // The base city retains masonry and shop silhouettes outside the shop-detail radius.
      if (distance <= (this.software ? 72 : 128) && depth >= -6 && this.frustum.intersectsSphere(front.bound)) {
        // Past this range the baked window view carries the small interior props.
        lod = !this.software && distance < (front.lod === 2 ? 36 : 32) ? 2 : 1
        this.selected.push(front)
      }
      changed ||= front.lod !== lod
      front.lod = lod
    }
    if (!changed) return

    for (let layer = 0; layer < this.batches.length; layer++) {
      const batch = this.batches[layer]
      const items = batch.next, previous = batch.items
      items.length = 0
      for (const front of this.selected) {
        for (const item of front.items[layer]) if (front.lod === 2 || !item.detail) items.push(item)
      }
      const count = items.length
      let first = 0, last = count
      while (first < count && first < previous.length && items[first] === previous[first]) first++
      if (first === count && count === previous.length) continue
      if (count === previous.length) while (last > first && items[last - 1] === previous[last - 1]) last--
      batch.items = items
      batch.next = previous
      if (count === 0) {
        if (batch.mesh) {
          batch.mesh.count = 0
          batch.mesh.visible = false
        }
        continue
      }
      if (!batch.mesh || count > batch.mesh.instanceMatrix.count) {
        if (batch.mesh) this.disposeMesh(batch)
        const capacity = Math.max(32, 2 ** Math.ceil(Math.log2(count * 1.15)))
        const geometry = batch.cells ? batch.geometry.clone() : batch.geometry
        if (batch.cells) geometry.setAttribute('interiorCell', new T.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(T.DynamicDrawUsage))
        const mesh = batch.mesh = new T.InstancedMesh(geometry, batch.material, capacity)
        mesh.name = 'Bentonville storefront details'
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage)
        mesh.frustumCulled = false // Each active storefront has already been culled against its own bounds.
        this.group.add(mesh)
        first = 0
      }
      const mesh = batch.mesh
      mesh.count = count
      mesh.visible = true
      if (first === last) continue
      const matrices = mesh.instanceMatrix.array as Float32Array
      const cells = batch.cells ? mesh.geometry.getAttribute('interiorCell') as T.InstancedBufferAttribute : undefined
      for (let index = first; index < last; index++) {
        const item = items[index]
        matrices.set(item.m, index * 16)
        mesh.setColorAt(index, item.color)
        cells?.setX(index, item.cell)
      }
      const upload = (attribute: T.InstancedBufferAttribute) => {
        attribute.addUpdateRange(first * attribute.itemSize, (last - first) * attribute.itemSize)
        attribute.needsUpdate = true
      }
      upload(mesh.instanceMatrix)
      upload(mesh.instanceColor!)
      if (cells) upload(cells)
    }
  }

  update(night: number, wet: number, camera?: T.Camera) {
    if (camera) this.stream(camera)
    const n = clamp01(night), w = clamp01(wet)
    if (this.neon) {
      const eye = camera?.position
      this.neon.update(n, w, eye?.x ?? 0, eye?.z ?? 0)
    }
    if (this.backMat instanceof T.MeshBasicMaterial) {
      this.backMat.color.setScalar(.76 + .50 * n)
      return
    }
    this.backMat.emissiveIntensity = .34 + 1.86 * n
    this.glowMat.emissiveIntensity = .30 + 2.6 * n
    this.trimMat.emissiveIntensity = this.glowMat.emissiveIntensity
    this.glassMat.opacity = .27 - .10 * n
    this.glassMat.specular.setRGB(.78 + .12 * w, .85 + .08 * w, .84 + .08 * w)
    this.glassReflection.value = .07 + .05 * n + .16 * w
    this.spillMat.opacity = .025 + .34 * n + .12 * w
  }

  private disposeMesh(batch: Batch) {
    const mesh = batch.mesh!
    this.group.remove(mesh)
    mesh.dispose()
    if (batch.cells) mesh.geometry.dispose()
  }

  dispose() {
    this.scene.remove(this.group)
    for (const batch of this.batches) if (batch.mesh) this.disposeMesh(batch)
    for (const material of new Set(this.batches.map(batch => batch.material))) material.dispose()
    this.backMat.map?.dispose()
    this.glassMat.map?.dispose()
    this.spillMat.map?.dispose()
    this.neon?.dispose()
  }
}

export function addStorefronts(scene: T.Scene, options?: StorefrontOptions) {
  return new Storefronts(scene, options)
}
