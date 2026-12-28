import type {Navigation} from './BentonvilleStream'

export type StreetEdges = Pick<Navigation, 'roads' | 'sidewalks'>

/** One shrub or grass tuft beside a trunk, as offsets from the tree's foot. */
export type Planting = {dx: number; dz: number; width: number; height: number; cell: 5 | 6 | 7; yaw: number}

const tau = Math.PI * 2
/** Half-width of a crossed shrub card at unit scale. */
const cardReach = .95

/** True when a disc stays off every mapped road and walk. */
export function pavementClearance({roads, sidewalks}: StreetEdges) {
  type Segment = {x: number; z: number; dx: number; dz: number; length: number; half: number}
  const size = 24, cells = new Map<string, Segment[]>()
  for (const {a, b, width} of [...roads, ...sidewalks]) {
    const [x, z] = a, dx = b[0] - x, dz = b[1] - z
    const segment = {x, z, dx, dz, length: dx * dx + dz * dz || 1, half: width * .5}
    const pad = segment.half + 2
    for (let ix = Math.floor((Math.min(x, b[0]) - pad) / size); ix <= Math.floor((Math.max(x, b[0]) + pad) / size); ix++) {
      for (let iz = Math.floor((Math.min(z, b[1]) - pad) / size); iz <= Math.floor((Math.max(z, b[1]) + pad) / size); iz++) {
        const key = `${ix}:${iz}`, cell = cells.get(key)
        if (cell) cell.push(segment)
        else cells.set(key, [segment])
      }
    }
  }
  return (x: number, z: number, radius: number) => {
    for (const s of cells.get(`${Math.floor(x / size)}:${Math.floor(z / size)}`) ?? []) {
      const px = x - s.x, pz = z - s.z
      const t = Math.max(0, Math.min(1, (px * s.dx + pz * s.dz) / s.length))
      if (Math.hypot(px - t * s.dx, pz - t * s.dz) < s.half + radius) return false
    }
    return true
  }
}

/**
 * A small thicket for one tree: a leading shrub, a lower companion on another
 * side and a grass tuft between them. Deterministic from the tree's seed.
 */
export function thicket(seed: number): Planting[] {
  const angle = tau * (seed % 29) / 29
  const main = .50 + seed % 6 * .12
  const side = angle + 1.9 + (seed % 7) * .23
  const low = .34 + seed % 5 * .07
  const grass = .23 + seed % 13 * .027
  const at = (heading: number, reach: number) => ({dx: Math.cos(heading) * reach, dz: Math.sin(heading) * reach})
  return [
    {...at(angle, 1.1), width: main, height: main * (.56 + seed % 4 * .09), cell: seed % 3 === 0 ? 7 : 6, yaw: angle},
    {...at(angle - .8, 1.32), width: 1.9 * grass, height: grass, cell: 5, yaw: angle + .7},
    {...at(side, 1.3), width: low, height: low * (.62 + seed % 3 * .16), cell: seed % 3 === 0 ? 6 : 7, yaw: side},
  ]
}

/** Drops plantings that would reach onto pavement or into a solid. */
export function clearPlantings(plantings: readonly Planting[], x: number, y: number, z: number,
  offPavement?: (x: number, z: number, radius: number) => boolean,
  openGround?: (x: number, y: number, z: number) => boolean) {
  return plantings.filter(({dx, dz, width}) => {
    const reach = width * cardReach, px = x + dx, pz = z + dz
    if (offPavement && !offPavement(px, pz, reach)) return false
    return !openGround || [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]]
      .every(([ox, oz]) => openGround(px + ox, y, pz + oz))
  })
}
