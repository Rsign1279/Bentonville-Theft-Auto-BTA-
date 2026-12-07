import {SpatialHash, type Box} from '../core/spatial'
import type {InteriorSolid} from './interiorPlan'

const radius = .08
const edge = .48
const gap = .0008
const wallDepth = 4
const limit = (value: number, half: number) => Math.max(-half, Math.min(half, value))

/** Local collision includes the same shell as the artwork and continuous sweeps against fitted props. */
export class InteriorNavigation {
  private readonly grid: SpatialHash
  private readonly halfWidth: number
  private readonly halfDepth: number
  private readonly bounded = {x: 0, z: 0}
  private readonly surfacesX: number[] = []
  private readonly surfacesZ: number[] = []

  constructor(width: number, private readonly depth: number,
    private readonly solids: readonly InteriorSolid[]) {
    this.halfWidth = width / 2 - edge
    this.halfDepth = depth / 2 - edge
    this.surfacesX.push(-this.halfWidth, this.halfWidth)
    this.surfacesZ.push(-this.halfDepth, this.halfDepth)
    const boxes: Box[] = []
    for (const [x0, x1, z0, z1] of solids) {
      boxes.push({x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0})
      this.surfacesX.push(limit(x0 - radius - gap, this.halfWidth), limit(x1 + radius + gap, this.halfWidth))
      this.surfacesZ.push(limit(z0 - radius - gap, this.halfDepth), limit(z1 + radius + gap, this.halfDepth))
    }
    for (const side of [-1, 1]) {
      boxes.push({x: side * (this.halfWidth + radius + wallDepth / 2), z: 0, w: wallDepth, d: depth + wallDepth},
        {x: 0, z: side * (this.halfDepth + radius + wallDepth / 2), w: width + wallDepth, d: wallDepth})
    }
    this.grid = new SpatialHash(boxes)
  }

  private free(x: number, z: number) {
    return !this.solids.some(([x0, x1, z0, z1]) =>
      x > x0 - radius && x < x1 + radius && z > z0 - radius && z < z1 + radius)
  }

  /** Older room saves may now land inside furniture. Find a clear point inside the playable shell. */
  recover(x: number, z: number) {
    const px = limit(x, this.halfWidth), pz = limit(z, this.halfDepth)
    const point = this.bounded
    point.x = px
    point.z = pz
    if (this.free(px, pz)) return point

    let best = Infinity
    const consider = (cx: number, cz: number) => {
      const distance = (cx - px) ** 2 + (cz - pz) ** 2
      if (distance >= best || !this.free(cx, cz)) return
      best = distance
      point.x = cx
      point.z = cz
    }
    for (const sx of this.surfacesX) consider(sx, pz)
    for (const sz of this.surfacesZ) consider(px, sz)
    for (const sx of this.surfacesX) {
      if ((sx - px) ** 2 >= best) continue
      for (const sz of this.surfacesZ) consider(sx, sz)
    }
    if (best === Infinity) {
      point.x = 0
      point.z = this.depth / 2 - 3.5
    }
    return point
  }

  move(x: number, z: number, toX: number, toZ: number) {
    const from = this.recover(x, z)
    const dx = toX - x, dz = toZ - z
    if (!dx && !dz) return from
    const result = this.grid.moveCircle(from.x, from.z, from.x + dx, from.z + dz, radius)
    return this.recover(result.x, result.z)
  }

  clipCamera(x: number, z: number, toX: number, toZ: number) {
    const hit = this.grid.castCircle(x, z, toX, toZ, .045)
    return hit === 1 ? 1 : Math.max(0, hit - .015)
  }
}
