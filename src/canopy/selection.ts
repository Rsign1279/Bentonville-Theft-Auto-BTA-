// Round three, Package A: which trees are drawn as branch-and-card models and
// which as impostors. Pure (no three.js) so tools/canopy-selection.test.mjs can
// check caps and hysteresis directly.

export type LodPoint = Readonly<{x: number; z: number}>

/** A tree keeps its level of detail until it is this much farther out than the range that granted it. */
export const LOD_HOLD = 1.1

/** A uniform grid over tree positions for range queries. */
export class TreeGrid {
  private readonly cells = new Map<number, number[]>()
  constructor(readonly points: readonly LodPoint[], readonly size = 32) {
    points.forEach((p, i) => {
      const key = this.key(Math.floor(p.x / size), Math.floor(p.z / size))
      let list = this.cells.get(key)
      if (!list) this.cells.set(key, list = [])
      list.push(i)
    })
  }
  private key(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096) }
  /** Calls visit(index, distanceSq) for every point within radius of x,z. */
  near(x: number, z: number, radius: number, visit: (index: number, distanceSq: number) => void) {
    const s = this.size, r2 = radius * radius
    for (let i = Math.floor((x - radius) / s); i <= Math.floor((x + radius) / s); i++) {
      for (let j = Math.floor((z - radius) / s); j <= Math.floor((z + radius) / s); j++) {
        const list = this.cells.get(this.key(i, j))
        if (!list) continue
        for (const index of list) {
          const p = this.points[index], d = (p.x - x) ** 2 + (p.z - z) ** 2
          if (d <= r2) visit(index, d)
        }
      }
    }
  }
}

/**
 * The nearest trees up to `cap` inside `range`, as indices sorted ascending.
 * A tree already in `previous` stays eligible out to range * LOD_HOLD and its
 * distance is discounted by the same factor, so a tree near the edge neither
 * pops in and out as the camera wobbles nor loses its place to a newcomer that
 * is only slightly closer. `visible` (optional) drops trees outside the view.
 */
export function pickCards(grid: TreeGrid, x: number, z: number, cap: number, range: number,
  previous: ReadonlySet<number>, visible?: (index: number) => boolean): number[] {
  if (cap <= 0 || range <= 0) return []
  const enter = range * range, hold = LOD_HOLD * LOD_HOLD
  const found: {index: number; priority: number}[] = []
  grid.near(x, z, range * LOD_HOLD, (index, d) => {
    const kept = previous.has(index)
    if (!kept && d > enter) return
    if (visible && !visible(index)) return
    found.push({index, priority: kept ? d / hold : d})
  })
  found.sort((a, b) => a.priority - b.priority || a.index - b.index)
  return found.slice(0, cap).map(f => f.index).sort((a, b) => a - b)
}

/** Trees inside `range` (held to range * LOD_HOLD once shown) that are not cards, ascending. */
export function pickImpostors(grid: TreeGrid, x: number, z: number, range: number,
  previous: ReadonlySet<number>, cards: ReadonlySet<number>, allow?: (index: number) => boolean): number[] {
  if (range <= 0) return []
  const enter = range * range
  const out: number[] = []
  grid.near(x, z, range * LOD_HOLD, (index, d) => {
    if (cards.has(index)) return
    if (d > enter && !previous.has(index)) return
    if (allow && !allow(index)) return
    out.push(index)
  })
  return out.sort((a, b) => a - b)
}

/** The `count` points nearest x,z (for the moving pool of solid trunks), ascending by index. */
export function nearest(grid: TreeGrid, x: number, z: number, count: number, radius: number): number[] {
  const found: {index: number; d: number}[] = []
  grid.near(x, z, radius, (index, d) => found.push({index, d}))
  found.sort((a, b) => a.d - b.d || a.index - b.index)
  return found.slice(0, count).map(f => f.index).sort((a, b) => a - b)
}
