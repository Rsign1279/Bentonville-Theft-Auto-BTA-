import type {Scene} from 'three'
import {ReplicaStreetDressing} from './replicaStreetDressing'
import type {ParkedGround} from './replicaParked'
import type {RemasterVehiclePhysics} from '../entities/remasterVehiclePhysics'
import type {BentonvilleStream, Navigation, Road, Sidewalk, Tile, XZ} from './BentonvilleStream'
import {nearestStreetProp, StreetMischiefView, type StreetProp, type StreetPropKind} from './streetMischiefView'

type Point = {x: number; z: number}
type CameraPosition = {position: Point & {y?:number}}
type PlaceAllowed = (x: number, z: number) => boolean
const cellSize = 128
const streetReach = 74
const maximumCells = 4
const layoutStride = 16
const alternativesPerKind = 4
const minimumFixtureSpacingSquared = 7.5 ** 2
const fixtureKinds: readonly StreetPropKind[] = ['blaster', 'bench', 'bin', 'shop', 'mailbox']
const names = [
  ['Cedar street bench', 'Cedar litter bin', 'Juniper post box', 'Thimblefern Paper Cart', 'Folded field notebook', 4],
  ['Dogwood street bench', 'Dogwood litter bin', 'Clover post box', 'Buttonpine Pocket Goods', 'Button tin', 7],
  ['Maple street bench', 'Maple litter bin', 'Pinecone post box', 'Bramble Spoke Sundries', 'Reflector patch', 5],
  ['Redbud street bench', 'Redbud litter bin', 'Fern post box', 'Hearthseed Seed Cart', 'Sunflower seed packet', 3],
] as const
const idPrefix = 'replica-street/'
const streetPath = (path: Sidewalk) => path.kind === 'sidewalk' || path.kind === 'walk' || path.kind === 'residential'
const squareDistance = (x: number, z: number, point: Point) => (point.x - x) ** 2 + (point.z - z) ** 2
const gridKey = (x: number, z: number) => `${x}_${z}`

function hash(value: number) {
  value = Math.imul(value ^ value >>> 16, 0x45d9f3b)
  value = Math.imul(value ^ value >>> 16, 0x45d9f3b)
  return (value ^ value >>> 16) >>> 0
}

/** Guard used by save loading even before the receiving scene's tiles arrive. */
export function replicaStreetSaveIds(anchors: readonly StreetProp[]) {
  const staticIds = new Set(anchors.map(prop => prop.id))
  return {
    size: 20_001 * fixtureKinds.length + staticIds.size,
    has: (id: string) => {
      if (staticIds.has(id)) return true
      const match = /^replica-street\/(bench|bin|mailbox|blaster|shop)\/(0|[1-9]\d{0,4})$/.exec(id)
      return !!match && Number(match[2]) <= 20_000
    },
  }
}

function closestPoint(segment: {a: XZ; b: XZ}, x: number, z: number): Point {
  const [ax, az] = segment.a, dx = segment.b[0] - ax, dz = segment.b[1] - az
  const lengthSquared = dx * dx + dz * dz
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared)) : 0
  return {x: ax + t * dx, z: az + t * dz}
}

class PlacementGrid<T> {
  private readonly cells = new Map<string, T[]>()

  add(value: T, a: XZ, b: XZ, radius: number) {
    for (let i = Math.floor((Math.min(a[0], b[0]) - radius) / 32); i <= Math.floor((Math.max(a[0], b[0]) + radius) / 32); i++) {
      for (let j = Math.floor((Math.min(a[1], b[1]) - radius) / 32); j <= Math.floor((Math.max(a[1], b[1]) + radius) / 32); j++) {
        const key = gridKey(i, j)
        const items = this.cells.get(key)
        if (items) items.push(value)
        else this.cells.set(key, [value])
      }
    }
  }

  at(x: number, z: number): readonly T[] {
    return this.cells.get(gridKey(Math.floor(x / 32), Math.floor(z / 32))) ?? []
  }
}

type Clearance = {point: Point; radius: number}
type Candidate = {id: number; x: number; z: number; yaw: number; edgeX: number; edgeZ: number; offset: number; rank: number}

/** A stable cell layout from the pinned public sidewalk and road centerlines. */
export function replicaStreetCells(navigation: Navigation, origin: XZ, owner: Pick<Tile, 'i'|'j'>, tileSize: number,
  reserveAlternatives = false) {
  const roads = new PlacementGrid<Road>(), crossings = new PlacementGrid<Sidewalk>(), keepClear = new PlacementGrid<Clearance>()
  for (const road of navigation.roads) roads.add(road, road.a, road.b, 24)
  for (const crossing of navigation.sidewalks) {
    if (crossing.kind === 'crossing') crossings.add(crossing, crossing.a, crossing.b, 5)
  }
  const clearAround = ([x,z]: XZ, radius: number) => keepClear.add({point: {x,z}, radius}, [x,z], [x,z], radius)
  for (const control of navigation.controls) clearAround(control.at, 7.5)
  for (const door of navigation.doors) clearAround([door.point[0], door.point[2]], Math.max(4.1, door.width + 1.5))
  const inRoad = (x: number, z: number, nearby: readonly Road[], extra = .45) => nearby.some(road =>
    squareDistance(x, z, closestPoint(road,x,z)) < (road.width / 2 + extra) ** 2)
  const candidates = new Map<string, Candidate[]>()
  const seen = new Set<number>()
  for (const path of navigation.sidewalks) {
    if (!streetPath(path) || seen.has(path.id)) continue
    seen.add(path.id)
    const dx = path.b[0] - path.a[0], dz = path.b[1] - path.a[1], length = Math.hypot(dx, dz)
    if (!(length >= 4.6)) continue
    const along = .20 + .60 * (hash(path.id) % 1024) / 1024
    const x = path.a[0] + dx * along, z = path.a[1] + dz * along
    if (Math.floor((x-origin[0])/tileSize)!==owner.i || Math.floor((z-origin[1])/tileSize)!==owner.j) continue
    const nearby = roads.at(x,z)
    let nearest: Point | undefined, distance = 23 ** 2
    for (const road of nearby) {
      if (road.kind === 'motorway' || road.kind === 'motorway_link' || road.kind === 'trunk_link') continue
      const point = closestPoint(road,x,z), d = squareDistance(x,z,point)
      if (d < distance) {nearest = point; distance = d}
    }
    if (!nearest) continue
    const sign = (dz * (x - nearest.x) - dx * (z - nearest.z)) >= 0 ? 1 : -1
    const edgeX = sign * dz / length, edgeZ = -sign * dx / length
    const offset = Math.min(1.25, path.width * .48 + .15)
    const xAt = x + edgeX * offset, zAt = z + edgeZ * offset
    if (inRoad(xAt,zAt,nearby) || crossings.at(xAt,zAt).some(crossing =>
      squareDistance(xAt,zAt,closestPoint(crossing,xAt,zAt)) < 4.5 ** 2) ||
      keepClear.at(xAt,zAt).some(clearance => squareDistance(xAt,zAt,clearance.point) < clearance.radius ** 2)) continue
    const key = gridKey(Math.floor((x-origin[0])/cellSize), Math.floor((z-origin[1])/cellSize))
    const candidate = {id:path.id, x:xAt, z:zAt, yaw:Math.atan2(edgeX,edgeZ), edgeX, edgeZ, offset, rank:hash(path.id + 702)}
    const items = candidates.get(key)
    if (items) items.push(candidate)
    else candidates.set(key, [candidate])
  }
  const cells = new Map<string, readonly StreetProp[]>()
  for (const [key, items] of candidates) {
    items.sort((a,b) => a.rank - b.rank || a.id - b.id)
    const placed: StreetProp[] = []
    const placedIds = new Set<number>()
    const variety = hash(items[0].id + 113) % names.length, row = names[variety]
    const placement = (kind: StreetPropKind, item: Candidate): StreetProp => {
      const extra = kind === 'shop' ? Math.max(.15, 1.05 - item.offset) : 0
      const x = item.x + item.edgeX * extra, z = item.z + item.edgeZ * extra
      const name = kind === 'bench' ? row[0] : kind === 'bin' ? row[1] : kind === 'mailbox' ? row[2]
        : kind === 'shop' ? row[3] : 'Prism Wave blaster'
      const commerce = kind === 'shop' ? {item:row[4], value:row[5]} : {}
      return {id:`${idPrefix}${kind}/${item.id}`,kind,name,x,z,yaw:item.yaw,...commerce}
    }
    // A sparse neighborhood still has a pickup and street furniture.
    for (const kind of fixtureKinds) {
      for (const item of items) {
        if (placedIds.has(item.id) || placed.some(prop =>
          squareDistance(item.x,item.z,prop) < minimumFixtureSpacingSquared)) continue
        placed.push(placement(kind,item))
        placedIds.add(item.id)
        break
      }
    }
    const alternates: StreetProp[] = []
    if (reserveAlternatives) for (const kind of fixtureKinds) {
      const primary = placed.find(prop => prop.kind === kind)
      const spare: StreetProp[] = [], shared: StreetProp[] = []
      let count = 0
      for (const item of items) {
        const prop = placement(kind,item)
        if (prop.id === primary?.id) continue
        if (placedIds.has(item.id) || placed.some(other => other.kind !== kind &&
            squareDistance(prop.x,prop.z,other) < minimumFixtureSpacingSquared)) {
          if (shared.length < alternativesPerKind) shared.push(prop)
        } else {
          spare.push(prop)
          if (++count === alternativesPerKind) break
        }
      }
      alternates.push(...spare,...shared.slice(0,alternativesPerKind-count))
    }
    cells.set(key,[...placed,...alternates])
  }
  return cells
}

type ActiveCell = {
  source: readonly StreetProp[]
  props: readonly StreetProp[]
  version: number
  view: StreetMischiefView | null
}

/** Only nearby, collision-ready furniture owns meshes and colliders. */
export class ReplicaStreetNetwork {
  private readonly base: StreetMischiefView
  private readonly cells = new Map<string, ActiveCell>()
  private readonly remembered = new Map<string, ReadonlySet<string>>()
  private readonly source = new WeakMap<Navigation, ReturnType<typeof replicaStreetCells>>()
  private readonly tiles = new Map<string, Tile>()
  private physics: RemasterVehiclePhysics | null = null
  private dressing: ReplicaStreetDressing | undefined
  private parkedRemoved:ReadonlySet<number>=new Set()
  private scanVersion = -1
  private scanX = Infinity
  private scanZ = Infinity
  private shown: readonly StreetProp[]
  private destroyed = false

  constructor(private readonly scene: Scene, private readonly stream: BentonvilleStream,
    private readonly groundAt: (x: number, z: number) => number, private readonly allowed: PlaceAllowed,
    private readonly anchors: readonly StreetProp[] = [], private readonly canPlace: PlaceAllowed = () => true) {
    this.base = new StreetMischiefView(scene,groundAt,anchors)
    this.shown = anchors
    for (const tile of stream.manifest.tiles) this.tiles.set(tile.id,tile)
  }

  get props() {return this.shown}

  nearbyParked(x:number,y:ParkedGround,z:number,rangeSquared:number){
    return this.dressing?.nearbyParked(x,y,z,rangeSquared);
  }

  findParked(id:number){return this.dressing?.findParked(id)}

  get sidewalkAprons(){return this.dressing?.sidewalkAprons}

  setParkedRemoved(ids:ReadonlySet<number>){
    this.parkedRemoved=ids;
    this.dressing?.setParkedRemoved(ids);
  }

  attachCollisions(physics: RemasterVehiclePhysics) {
    if (this.physics || this.destroyed) return
    this.physics = physics
    this.base.attachCollisions(physics,false)
    this.dressing?.attachCollisions(physics)
    for (const {view} of this.cells.values()) view?.attachCollisions(physics,false)
    physics.refreshStreetFixtures()
  }

  nearest(x: number, z: number, used: ReadonlySet<string>, range = 2.4) {
    return nearestStreetProp(x,z,used,range,this.shown)
  }

  reset(used: ReadonlySet<string>) {
    this.base.reset(used)
    for (const {view} of this.cells.values()) view?.reset(used)
  }

  topple(id: string, now: number) {
    if (!id.startsWith(idPrefix)) this.base.topple(id,now)
    else for (const {view} of this.cells.values()) view?.topple(id,now)
  }

  hitFurniture(x: number, z: number, canHit: (prop: StreetProp) => boolean) {
    let found = this.base.hitFurniture(x,z,canHit)
    for (const {view} of this.cells.values()) {
      const candidate = view?.hitFurniture(x,z,canHit)
      if (candidate && (!found || squareDistance(x,z,candidate) < squareDistance(x,z,found))) found = candidate
    }
    return found
  }

  emitPulse(...args: Parameters<StreetMischiefView['emitPulse']>) {this.base.emitPulse(...args)}

  update(camera: CameraPosition, outdoor: boolean, used: ReadonlySet<string>, now: number, focus = camera.position, quality: 0 | 1 | 2 | 3 = 0) {
    if (this.destroyed) return
    this.base.update(camera,outdoor,used,now)
    if (outdoor) {
      const x = Math.floor(focus.x/layoutStride), z = Math.floor(focus.z/layoutStride)
      if (x !== this.scanX || z !== this.scanZ || this.scanVersion !== this.stream.tileVersion) {
        this.scanX=x; this.scanZ=z; this.scanVersion=this.stream.tileVersion
        this.refresh(focus,used)
      }
    } else if (this.cells.size) {
      this.dropCells()
      this.scanVersion = -1
    }
    for (const {view} of this.cells.values()) view?.update(camera,outdoor,used,now)
    if (outdoor && quality && !this.dressing) {
      this.dressing = new ReplicaStreetDressing(this.scene,this.stream,this.groundAt,this.canPlace)
      this.dressing.setParkedRemoved(this.parkedRemoved)
      if (this.physics) this.dressing.attachCollisions(this.physics)
    }
    this.dressing?.update(focus,outdoor?quality:0,this.shown,camera.position)
  }

  dispose() {
    if (this.destroyed) return
    this.destroyed = true
    this.dropCells(false)
    this.base.dispose(false)
    this.dressing?.dispose()
    this.physics?.refreshStreetFixtures()
    this.physics = null
  }

  private dropCells(refresh = true) {
    let changed = false
    for (const {view} of this.cells.values()) if (view) {view.dispose(false); changed = true}
    this.cells.clear()
    this.shown = this.anchors
    if (refresh && changed) this.physics?.refreshStreetFixtures()
  }

  private refresh(focus: Point, used: ReadonlySet<string>) {
    const {origin,size} = this.stream.manifest
    const reach = streetReach + 10
    const candidates: {key: string; props: readonly StreetProp[]; distance: number}[] = []
    for (let i = Math.floor((focus.x-origin[0]-reach)/cellSize); i <= Math.floor((focus.x-origin[0]+reach)/cellSize); i++) {
      for (let j = Math.floor((focus.z-origin[1]-reach)/cellSize); j <= Math.floor((focus.z-origin[1]+reach)/cellSize); j++) {
        const tileKey = gridKey(Math.floor(i*cellSize/size), Math.floor(j*cellSize/size))
        const tile = this.tiles.get(tileKey), data = this.stream.tiles.get(tileKey)?.data
        if (!tile || !data) continue
        let index = this.source.get(data)
        if (!index) {index=replicaStreetCells(data,origin,tile,size,true); this.source.set(data,index)}
        const key = gridKey(i,j), props = index.get(key)
        if (!props) continue
        let distance = Infinity
        for (const prop of props) distance = Math.min(distance,squareDistance(focus.x,focus.z,prop))
        if (distance <= (this.cells.has(key) ? reach : streetReach) ** 2) candidates.push({key, props, distance})
      }
    }
    candidates.sort((a,b) => a.distance-b.distance || a.key.localeCompare(b.key))
    const desired = candidates.slice(0,maximumCells)
    let changed = false, reindex = false
    for (const [key,cell] of this.cells) {
      if (desired.some(candidate => candidate.key === key && candidate.props === cell.source)) continue
      if (cell.view) {cell.view.dispose(false); changed=true}
      this.cells.delete(key)
      reindex = true
    }
    for (const {key,props:source} of desired) {
      const previous = this.cells.get(key), version = this.stream.tileVersion
      if (previous?.version === version) continue
      const remembered = this.remembered.get(key)
      const eligible = (prop: StreetProp) => this.allowed(prop.x,prop.z) && Number.isFinite(this.groundAt(prop.x,prop.z)) &&
        !this.anchors.some(anchor => squareDistance(prop.x,prop.z,anchor) < 8 ** 2)
      const props = (previous?.props ?? []).filter(eligible)
      for (const kind of fixtureKinds) {
        if (props.some(prop => prop.kind === kind)) continue
        const available = source.filter(prop => prop.kind === kind)
        // Preserve a known placement across streaming and keep collected fallback props collected on reload.
        const preferred = available.find(prop => used.has(prop.id)) ?? available.find(prop => remembered?.has(prop.id))
        const ordered = preferred ? [preferred,...available.filter(prop => prop !== preferred)] : available
        const prop = ordered.find(prop => props.every(other => squareDistance(prop.x,prop.z,other) >= minimumFixtureSpacingSquared) &&
          eligible(prop) && this.canPlace(prop.x,prop.z))
        if (prop) props.push(prop)
      }
      if (previous && props.length === previous.props.length && props.every((prop,i) => prop === previous.props[i])) {
        previous.version = version
        continue
      }
      if (previous?.view) {previous.view.dispose(false); changed=true}
      // A collider-bearing neighbor can make more (or fewer) sites available as it streams.
      const view = props.length ? new StreetMischiefView(this.scene,this.groundAt,props) : null
      view?.reset(used)
      if (this.physics && view) {view.attachCollisions(this.physics,false); changed=true}
      this.cells.set(key,{source,props,version,view})
      if (props.length) this.remembered.set(key,new Set(props.map(prop => prop.id)))
      reindex = true
    }
    if (changed) this.physics?.refreshStreetFixtures()
    if (reindex) this.shown = [...this.anchors,...Array.from(this.cells.values()).flatMap(({props}) => props)]
  }
}
