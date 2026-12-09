import * as T from 'three'
import type {Footprint} from './mapData'
import {setNeonReflections, type NeonReflection} from '../core/remasterRendering'

/** Original, made-up business names only. */
export const NEON_NAMES = [
  'MOONPIE ARCADE', 'OZARK NOODLE', 'PIXEL PIZZA', 'TRAILSIDE TACOS', 'LUCKY SPROCKET',
  'NIGHT OWL DINER', 'CRYSTAL SCOOP', 'BLUE HERON BOOKS', 'COPPER KETTLE', 'STARLIGHT CINEMA',
  'HOLLOW TREE TOYS', 'RIDGELINE RECORDS',
] as const
export const NEON_COLORS = [0xff3d8b, 0x37e0ff, 0xffb02e, 0x8dff5a, 0xb46bff, 0xff5a3c] as const
export const NEON_MAX_SIGNS = 12
/** Blades hang clear of the storefront sign bands, which top out near 3.6 m. */
export const NEON_MIN_HEIGHT = 4.25
const NEON_RETAIL = new Set(['shop', 'cafe', 'dime', 'hotel', 'mercantile', 'retail'])

export interface NeonSign {x: number; y: number; z: number; yaw: number; width: number; height: number; name: number; color: number;
  /** Distance from the facade wall to the middle of the blade. */
  out: number}

const yawOf = (face: Footprint['face']) => face === 'E' ? Math.PI / 2 : face === 'W' ? -Math.PI / 2 : face === 'N' ? Math.PI : 0

/**
 * Pick the retail frontages nearest the downtown square and hang one sign
 * above each awning. Deterministic for a given footprint list.
 */
export function planNeonSigns(footprints: readonly Footprint[], limit = NEON_MAX_SIGNS, centerX = 0, centerZ = 0): NeonSign[] {
  const candidates = footprints
    .filter(b => NEON_RETAIL.has(b.style) && b.h >= 5 && Math.hypot(b.x - centerX, b.z - centerZ) < 140)
    .sort((a, b) => Math.hypot(a.x - centerX, a.z - centerZ) - Math.hypot(b.x - centerX, b.z - centerZ) || a.x - b.x || a.z - b.z)
    .slice(0, limit)
  return candidates.map((b, i) => {
    const yaw = yawOf(b.face)
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const W = Math.abs(c) > .5 ? b.w : b.d, D = Math.abs(c) > .5 ? b.d : b.w
    // A blade sign projecting straight off the wall near one end of the
    // frontage, hung above the storefront sign band (about 2.7-3.6 m).
    const width = 3.1, out = D / 2 + .18 + width / 2
    const along = (W / 2 - .7) * (i % 2 ? 1 : -1)
    return {x: b.x + along * c + out * s, y: Math.max(NEON_MIN_HEIGHT, Math.min(5.3, b.h - .45)), z: b.z - along * s + out * c,
      yaw: yaw + Math.PI / 2, width, height: .56, out,
      name: i % NEON_NAMES.length, color: NEON_COLORS[(i * 5 + 1) % NEON_COLORS.length]}
  })
}

/** Lit-sign strength: zero through daylight, full at night. */
export function neonStrength(night: number) {
  const n = Math.max(0, Math.min(1, (night - .08) / .5))
  return n * n * (3 - 2 * n)
}

function atlas() {
  // The last row is plain white for the bracket arms, which carry no lettering.
  const rows = NEON_NAMES.length + 1, w = 512, h = 64
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h * rows
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h * rows)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  NEON_NAMES.forEach((name, row) => {
    const y = row * h + h / 2
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3
    ctx.strokeRect(6, row * h + 6, w - 12, h - 12)
    ctx.font = 'bold 34px "Trebuchet MS", Verdana, sans-serif'
    ctx.shadowColor = '#fff'; ctx.shadowBlur = 10
    ctx.fillStyle = '#fff'
    ctx.fillText(name, w / 2, y + 1, w - 40)
    ctx.shadowBlur = 0
  })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, NEON_NAMES.length * h, w, h)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** All signs share one merged mesh: a single draw call, shown only at night. */
export class NeonSigns {
  readonly mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  readonly signs: NeonSign[]
  private readonly reflections: NeonReflection[] = []
  private readonly order: number[]
  constructor(footprints: readonly Footprint[]) {
    this.signs = planNeonSigns(footprints)
    this.order = this.signs.map((_, i) => i)
    const positions: number[] = [], uvs: number[] = [], colors: number[] = [], index: number[] = []
    const color = new T.Color()
    const rows = NEON_NAMES.length + 1, armRow = NEON_NAMES.length
    const arm = (from: number[], to: number[], thickness: number, shade: number, tint: T.Color) => {
      const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx, dz) || 1
      const hx = -dz / length * thickness / 2, hz = dx / length * thickness / 2, hy = thickness / 2
      const corner = (end: number[], a: number, b: number) => [end[0] + hx * a, end[1] + hy * b, end[2] + hz * a]
      const a1 = corner(from, 1, 1), b1 = corner(to, 1, 1), c1 = corner(to, -1, 1), d1 = corner(from, -1, 1)
      const a2 = corner(from, 1, -1), b2 = corner(to, 1, -1), c2 = corner(to, -1, -1), d2 = corner(from, -1, -1)
      const quad = (corners: number[][]) => {
        const first = positions.length / 3
        for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
          const q = corners[u + v * 2]
          positions.push(q[0], q[1], q[2])
          uvs.push(.5, 1 - (armRow + .5) / rows)
          colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
        }
        index.push(first, first + 1, first + 2, first, first + 2, first + 3)
        index.push(first + 2, first + 1, first, first + 3, first + 2, first)
      }
      // Four faces of a slim square bar between the two ends.
      quad([a1, b1, c1, d1])
      quad([a2, b2, c2, d2])
      quad([a1, b1, b2, a2])
      quad([d1, c1, c2, d2])
    }
    for (const sign of this.signs) {
      const c = Math.cos(sign.yaw), s = Math.sin(sign.yaw)
      color.setHex(sign.color)
      // Two single-sided faces so the lettering reads correctly from both streets.
      for (const face of [1, -1]) {
        const first = positions.length / 3
        for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) {
          const across = u * sign.width * face
          positions.push(sign.x + across * c + s * face * .02, sign.y + v * sign.height, sign.z - across * s + c * face * .02)
          uvs.push(u + .5, 1 - (sign.name + .5 - v) / rows)
          colors.push(color.r, color.g, color.b)
        }
        index.push(first, first + 1, first + 2, first, first + 2, first + 3)
      }
      // The arm that carries the blade off the wall, and the brace under it.
      const frontYaw = sign.yaw - Math.PI / 2, nx = Math.sin(frontYaw), nz = Math.cos(frontYaw)
      const wallX = sign.x - nx * sign.out, wallZ = sign.z - nz * sign.out
      const top = sign.y + sign.height / 2 + .08
      arm([wallX, top, wallZ], [sign.x + nx * .06, top, sign.z + nz * .06], .06, .34, color)
      arm([wallX, top, wallZ], [sign.x, sign.y - sign.height * .12, sign.z], .045, .18, color)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setIndex(index)
    geometry.computeBoundingSphere()
    const material = new T.MeshBasicMaterial({map: atlas(), vertexColors: true, transparent: true,
      blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false})
    this.mesh = new T.Mesh(geometry, material)
    this.mesh.name = 'Downtown neon signs'
    this.mesh.visible = false
    for (let i = 0; i < 4; i++) this.reflections.push({x: 0, z: 0, width: 1, color: new T.Color()})
  }

  update(night: number, wet: number, eyeX: number, eyeZ: number) {
    const strength = neonStrength(night)
    this.mesh.visible = strength > 0 && this.signs.length > 0
    if (!this.mesh.visible) { setNeonReflections([], 0); return }
    // A gentle flicker-free hum keeps signs alive without per-frame uploads.
    this.mesh.material.color.setScalar(1 + 2.2 * strength)
    const signs = this.signs
    this.order.sort((a, b) => Math.hypot(signs[a].x - eyeX, signs[a].z - eyeZ) - Math.hypot(signs[b].x - eyeX, signs[b].z - eyeZ))
    const count = Math.min(this.reflections.length, signs.length)
    for (let i = 0; i < count; i++) {
      const sign = signs[this.order[i]], r = this.reflections[i]
      r.x = sign.x; r.z = sign.z; r.width = sign.width * .5; r.color.setHex(sign.color)
    }
    setNeonReflections(this.reflections.slice(0, count), strength * Math.max(0, Math.min(1, wet * 1.4)))
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
    setNeonReflections([], 0)
  }
}
