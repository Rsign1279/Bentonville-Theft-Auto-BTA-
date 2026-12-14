import type { Manifest, Navigation, Resident } from '../world/BentonvilleStream'

export type MapPoint = { x: number; z: number }
export type MapBounds = { minX: number; minZ: number; maxX: number; maxZ: number }
export type MapRoadKind = 'street' | 'trail' | 'highway'
export type MapRoad = { a: MapPoint; b: MapPoint; kind: MapRoadKind }
export type MapPlace = MapPoint & { name: string; shop?: boolean }

const at = (x: number, z: number) => ({ x, z })
const inside = (x: number, z: number, b: MapBounds) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
const intersects = (b: MapBounds, points: readonly MapPoint[]) =>
  !(points.every(p => p.x < b.minX) || points.every(p => p.x > b.maxX) ||
    points.every(p => p.z < b.minZ) || points.every(p => p.z > b.maxZ))
const highway = /^(motorway|trunk|primary_link)/
const shops = new Set(['shop', 'cafe', 'garage', 'market'])

/** Ordinal and integer coordinates for the small optional atlas overlay. */
export function decodeReplicaAtlas(bytes: ArrayBuffer): MapRoad[] {
  const view = new DataView(bytes)
  if (view.byteLength < 4 || view.getUint32(0, true) !== 0x31544142 || (view.byteLength - 4) % 9) {
    throw new Error('Invalid Bentonville field-map overview')
  }
  const kinds: MapRoadKind[] = ['street', 'trail', 'highway']
  const roads: MapRoad[] = []
  for (let i = 4; i < view.byteLength; i += 9) {
    const kind = kinds[view.getUint8(i)]
    if (!kind) throw new Error('Invalid Bentonville field-map road type')
    roads.push({ kind, a: at(view.getInt16(i + 1, true), view.getInt16(i + 3, true)),
      b: at(view.getInt16(i + 5, true), view.getInt16(i + 7, true)) })
  }
  return roads
}

/** Uses the replica coordinate system and indexes resident navigation without holding extra tiles. */
export class ReplicaMapView {
  readonly bounds: MapBounds
  readonly landmarks: MapPlace[]
  private readonly tiles = new Map<string, Manifest['tiles'][number]>()
  private readonly snapshot = new Map<string, Navigation>()
  private version = 0
  private overview?: Promise<MapRoad[]>

  constructor(manifest: Manifest, private readonly resident: () => ReadonlyMap<string, Pick<Resident, 'data'>>,
    private readonly overviewUrl?: URL) {
    const bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity }
    for (const tile of manifest.tiles) {
      this.tiles.set(tile.id, tile)
      const [minX, , minZ, maxX, , maxZ] = tile.bounds
      bounds.minX = Math.min(bounds.minX, minX); bounds.minZ = Math.min(bounds.minZ, minZ)
      bounds.maxX = Math.max(bounds.maxX, maxX); bounds.maxZ = Math.max(bounds.maxZ, maxZ)
    }
    this.bounds = bounds
    this.landmarks = manifest.landmarks.map(({ name, point: [x, , z] }) => ({ x, z, name }))
  }

  get revision() {
    const resident = this.resident()
    let count = 0, changed = false
    for (const [id, { data }] of resident) if (data) {
      count++
      if (this.snapshot.get(id) !== data) changed = true
    }
    if (changed || count !== this.snapshot.size) {
      this.snapshot.clear()
      for (const [id, { data }] of resident) if (data) this.snapshot.set(id, data)
      this.version++
    }
    return this.version
  }

  private *local(bounds: MapBounds) {
    for (const [id, data] of this.snapshot) {
      const tile = this.tiles.get(id)
      if (!tile) continue
      const [minX, , minZ, maxX, , maxZ] = tile.bounds
      if (minX <= bounds.maxX && maxX >= bounds.minX && minZ <= bounds.maxZ && maxZ >= bounds.minZ) yield data
    }
  }

  roads(bounds: MapBounds) {
    const result: MapRoad[] = [], roads = new Set<number>(), sidewalks = new Set<number>()
    for (const tile of this.local(bounds)) {
      for (const road of tile.roads) {
        if (roads.has(road.id)) continue
        roads.add(road.id)
        const a = at(...road.a), b = at(...road.b)
        if (intersects(bounds, [a, b])) result.push({ a, b, kind: highway.test(road.kind) ? 'highway' : 'street' })
      }
      for (const walk of tile.sidewalks) {
        if (walk.kind !== 'trail' || sidewalks.has(walk.id)) continue
        sidewalks.add(walk.id)
        const a = at(...walk.a), b = at(...walk.b)
        if (intersects(bounds, [a, b])) result.push({ a, b, kind: 'trail' })
      }
    }
    return result
  }

  water(bounds: MapBounds) {
    const result: MapPoint[][] = [], seen = new Set<number>()
    for (const tile of this.local(bounds)) for (const item of tile.water) {
      if (item.interior !== undefined || seen.has(item.id)) continue
      seen.add(item.id)
      const points = item.top.map(([x, , z]) => at(x, z))
      if (intersects(bounds, points)) result.push(points)
    }
    return result
  }

  places(bounds: MapBounds) {
    const result = this.landmarks.filter(p => inside(p.x, p.z, bounds)), seen = new Set<number>()
    for (const tile of this.local(bounds)) for (const door of tile.doors) {
      const [x, , z] = door.point
      if (!shops.has(door.kind) || seen.has(door.id) || !inside(x, z, bounds)) continue
      seen.add(door.id)
      result.push({ x, z, name: door.name ?? 'Shop', shop: true })
    }
    return result
  }

  overviewRoads() {
    if (!this.overviewUrl) return Promise.resolve([])
    return this.overview ??= fetch(this.overviewUrl).then(response => {
      if (!response.ok) throw new Error(`Field map ${response.status}`)
      return response.arrayBuffer()
    }).then(decodeReplicaAtlas).catch(() => {
      // Local roads remain usable while offline or if the optional overlay is unavailable.
      this.overview = undefined
      return []
    })
  }
}
