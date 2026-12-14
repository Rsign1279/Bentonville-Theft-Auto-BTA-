import { waterBodies, waterOutline } from '../systems/waterBodies'
import { doors, edges, landmarks, museumServiceRoads, nodes, trailCenterline } from '../world/mapData'
import { registeredCenterline } from '../world/osmGraft'
import { regionalLandmarks } from '../world/regionalPlaces'
import { regionalVenues } from '../world/regionalVenues'
import type { ReplicaMapView } from './replicaMapView'

export type RadarPoint = { x: number; z: number }
export type RadarPolice = RadarPoint & { yaw: number; foot?: boolean; range?: number; halfAngle?: number }
type RadarArea = RadarPoint & { radius: number }
export type PursuitHud = {
  phase: 'spotted' | 'pursuit' | 'searching' | 'escaped'
  search?: RadarArea & { progress?: number }
  air?: RadarPoint & { radius?: number }
  beam?: RadarArea
  roadblock?: RadarPoint
  scanner?: string
}
export type RadarState = RadarPoint & {
  yaw: number
  heading?: number
  health?: number
  armor?: number
  stars: number
  target: RadarPoint | null
  missions?: readonly RadarPoint[]
  players?: readonly RadarPoint[]
  police?: readonly RadarPolice[]
  pursuit?: PursuitHud
}

type RoadKind = 'street' | 'trail' | 'highway'
type RoadSegment = { a: RadarPoint; b: RadarPoint; kind: RoadKind }
type RadarPlace = RadarPoint & { shop?: boolean }
type CanvasPoint = { x: number; y: number }
type RadarTiles = { left: number; right: number; top: number; bottom: number }
type WorldBounds = { minX: number; maxX: number; minZ: number; maxZ: number }
type RoadPaths = Record<RoadKind, Path2D>
type RadarFrame = {
  roads: number; shops: number; pois: number; missions: number; police: number; cones: number
  searchArea: boolean; air: boolean; beam: boolean; roadblock: boolean
}
type MapRaster = {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  bounds?: RadarTiles
  scale: number
  dpr: number
}

const tau = Math.PI * 2
const radarRange = 120
const scopeInk = '#1d2c28'
const areaInk = {
  search: { color: '#99caff', dashes: [6, 3] },
  beam: { color: '#f9d99c', dashes: [2, 3] },
}
const tileSide = 92
const tileKey = (x: number, z: number) => x * 65536 + z
const tileAt = (n: number) => Math.floor(n / tileSide)
const approaches = ['trail', 'street', 'highway'] as const
const roadInk = {
  street: { casing: '#263e38', center: '#788e82', width: 2.1 },
  trail: { casing: '#293e31', center: '#819c70', width: 1.3 },
  highway: { casing: '#3a453b', center: '#b8aa84', width: 3.7 },
}

const roadTiles = new Map<number, RoadSegment[]>()
const nodeById = new Map(nodes.map(node => [node.id, node]))
function addRoad(line: readonly RadarPoint[], kind: RoadKind) {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], segment = { a, b, kind }
    for (let x = tileAt(Math.min(a.x, b.x)); x <= tileAt(Math.max(a.x, b.x)); x++) {
      for (let z = tileAt(Math.min(a.z, b.z)); z <= tileAt(Math.max(a.z, b.z)); z++) {
        const key = tileKey(x, z), tile = roadTiles.get(key)
        if (tile) tile.push(segment)
        else roadTiles.set(key, [segment])
      }
    }
  }
}
for (const road of edges) {
  const a = nodeById.get(road.a), b = nodeById.get(road.b)
  if (!a || !b) continue
  const line = road.kind === 'street' ? registeredCenterline(road.a, road.b)
    : road.kind === 'trail' ? trailCenterline(road) : null
  addRoad(line ?? [a, b], road.kind)
}
for (const line of museumServiceRoads) addRoad(line, 'street')

const places: RadarPlace[] = [
  { ...doors.shop, shop: true }, { ...doors.garage, shop: true },
  { ...regionalVenues.diner.door, shop: true }, { ...regionalVenues.outfitter.door, shop: true },
  { ...regionalVenues.roadhouse.door, shop: true },
  ...landmarks, ...regionalLandmarks,
]
const shores = Object.values(waterBodies).filter(body => !body.room).map(body => {
  const points = waterOutline(body, 36)
  const minX = Math.min(...points.map(point => point.x)), maxX = Math.max(...points.map(point => point.x))
  const minZ = Math.min(...points.map(point => point.z)), maxZ = Math.max(...points.map(point => point.z))
  return { points, minX, maxX, minZ, maxZ }
})

function tilesAround(x: number, z: number): RadarTiles {
  const reach = radarRange + 16
  return { left: tileAt(x - reach), right: tileAt(x + reach), top: tileAt(z - reach), bottom: tileAt(z + reach) }
}

function worldBounds(bounds: RadarTiles) {
  return { minX: bounds.left * tileSide, maxX: (bounds.right + 1) * tileSide,
    minZ: bounds.top * tileSide, maxZ: (bounds.bottom + 1) * tileSide }
}

function localPaths(bounds: RadarTiles, replica?: ReplicaMapView) {
  const paths = { street: new Path2D(), trail: new Path2D(), highway: new Path2D() }
  if (replica) {
    const segments = replica.roads(worldBounds(bounds))
    for (const { a, b, kind } of segments) { paths[kind].moveTo(a.x, a.z); paths[kind].lineTo(b.x, b.z) }
    return { paths, segments }
  }
  const seen = new Set<RoadSegment>()
  for (let x = bounds.left; x <= bounds.right; x++) for (let z = bounds.top; z <= bounds.bottom; z++) {
    for (const road of roadTiles.get(tileKey(x, z)) ?? []) {
      if (seen.has(road)) continue
      seen.add(road)
      const path = paths[road.kind]
      path.moveTo(road.a.x, road.a.z)
      path.lineTo(road.b.x, road.b.z)
    }
  }
  return { paths, segments: [...seen] }
}

function roadVisible({ a, b }: RoadSegment, x: number, z: number) {
  const dx = b.x - a.x, dz = b.z - a.z
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2 <= radarRange ** 2
}

function markerKey(points: readonly RadarPoint[] = []): string {
  return points.map(point => `${Math.round(point.x * 2)},${Math.round(point.z * 2)}`).join('/')
}

function areaKey(area?: RadarArea) {
  return area ? `${Math.round(area.x * 2)},${Math.round(area.z * 2)},${Math.round(area.radius * 2)}` : ''
}

const dialTicks = Array.from({ length: 24 }, (_, index) => {
  const angle = index * tau / 24
  return { x: Math.cos(angle), y: Math.sin(angle), length: index % 6 === 0 ? 2.3 : 1.5 }
})

function drawDial(ctx: CanvasRenderingContext2D, radius: number, health: number, armor: number) {
  ctx.beginPath()
  for (const tick of dialTicks) {
    ctx.moveTo(tick.x * radius, tick.y * radius)
    ctx.lineTo(tick.x * (radius - tick.length), tick.y * (radius - tick.length))
  }
  ctx.strokeStyle = '#9fb8a2'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.lineWidth = 3
  const arc = (from: number, to: number, color: string) => {
    ctx.beginPath()
    ctx.arc(0, 0, radius - 3, from * Math.PI / 180, to * Math.PI / 180)
    ctx.strokeStyle = color
    ctx.stroke()
  }
  arc(15, 78, '#324d4c')
  if (armor > 0) arc(15, 15 + armor * .63, '#a9dced')
  arc(102, 165, '#354e3a')
  if (health > 0) arc(165 - health * .63, 165, '#b0e2a1')
}

/** Project world east/south axes onto a map that rotates with the camera. */
export function radarOffset(dx: number, dz: number, yaw: number, scale: number): CanvasPoint {
  const sin = Math.sin(yaw), cos = Math.cos(yaw)
  return { x: (-dx * cos + dz * sin) * scale, y: (-dx * sin - dz * cos) * scale }
}

/** Edge hints follow the circumference rather than the square canvas bounds. */
export function radarAnchor(point: CanvasPoint, radius: number): CanvasPoint {
  const distance = Math.hypot(point.x, point.y)
  if (distance <= radius) return point
  const fit = radius / distance
  return { x: point.x * fit, y: point.y * fit }
}

function diamond(ctx: CanvasRenderingContext2D, point: CanvasPoint, size: number, color: string) {
  const { x, y } = point
  ctx.beginPath()
  ctx.moveTo(x, y - size); ctx.lineTo(x + size, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size, y)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.strokeStyle = '#10201d'
  ctx.lineWidth = 1.4
  ctx.fill(); ctx.stroke()
}

function waypointRing(ctx: CanvasRenderingContext2D, point: CanvasPoint) {
  ctx.beginPath()
  ctx.arc(point.x, point.y, 8.15, 0, tau)
  ctx.strokeStyle = '#10201d'
  ctx.lineWidth = 3.3
  ctx.stroke()
  ctx.strokeStyle = '#85dfd5'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function dot(ctx: CanvasRenderingContext2D, point: CanvasPoint, size: number, color: string) {
  ctx.beginPath()
  ctx.arc(point.x, point.y, size, 0, tau)
  ctx.fillStyle = color
  ctx.strokeStyle = '#10201d'
  ctx.lineWidth = 1
  ctx.fill(); ctx.stroke()
}

function shop(ctx: CanvasRenderingContext2D, point: CanvasPoint) {
  const { x, y } = point
  ctx.fillStyle = '#1e3831'
  ctx.strokeStyle = '#a9d9b5'
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.moveTo(x - 3.7, y - 1.8); ctx.lineTo(x + 3.7, y - 1.8)
  ctx.lineTo(x + 4.2, y + 3.7); ctx.lineTo(x - 4.2, y + 3.7)
  ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y - 1.8, 1.65, Math.PI, tau)
  ctx.stroke()
}

function cone(ctx: CanvasRenderingContext2D, p: CanvasPoint, heading: number, distance: number, halfAngle: number, color: string) {
  const angle = heading - Math.PI / 2
  ctx.beginPath()
  ctx.moveTo(p.x, p.y)
  ctx.arc(p.x, p.y, distance, angle - halfAngle, angle + halfAngle)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.globalAlpha = .19
  ctx.fill()
  ctx.globalAlpha = .52
  ctx.lineWidth = 1
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.globalAlpha = 1
}

function paintRadarArea(ctx: CanvasRenderingContext2D, center: CanvasPoint, radius: number, scopeRadius: number,
  { color, dashes }: typeof areaInk[keyof typeof areaInk]) {
  const distance = Math.hypot(center.x, center.y)
  if (!Number.isFinite(distance) || !Number.isFinite(radius) || radius <= 0 || distance > scopeRadius + radius) return false
  ctx.save()
  ctx.beginPath()
  ctx.arc(center.x, center.y, radius, 0, tau)
  ctx.fillStyle = color
  ctx.globalAlpha = .12
  ctx.fill()
  ctx.globalAlpha = .95
  ctx.setLineDash(dashes)
  ctx.lineWidth = 3.8
  ctx.strokeStyle = '#15272c'
  ctx.stroke()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.restore()
  return true
}

function airMarker(ctx: CanvasRenderingContext2D, { x, y }: CanvasPoint) {
  dot(ctx, { x, y }, 5, '#1a282d')
  ctx.beginPath()
  ctx.moveTo(x - 4, y - 2.5); ctx.lineTo(x + 4, y - 2.5)
  ctx.moveTo(x, y - 2.5); ctx.lineTo(x, y + 3.5); ctx.lineTo(x + 2.5, y + 3.5)
  ctx.moveTo(x - 2.5, y + 1); ctx.lineTo(x + 2.5, y + 1)
  ctx.strokeStyle = '#f9d99c'; ctx.lineWidth = 1.4
  ctx.stroke()
}

function roadblockMarker(ctx: CanvasRenderingContext2D, { x, y }: CanvasPoint) {
  ctx.fillStyle = '#202820'
  ctx.fillRect(x - 6, y - 3, 12, 6)
  ctx.strokeStyle = '#ffd09a'; ctx.lineWidth = 1.2
  ctx.strokeRect(x - 6, y - 3, 12, 6)
  ctx.beginPath()
  ctx.moveTo(x - 4, y + 2); ctx.lineTo(x - 1.5, y - 2)
  ctx.moveTo(x + 1.5, y + 2); ctx.lineTo(x + 4, y - 2)
  ctx.stroke()
}

function player(ctx: CanvasRenderingContext2D, heading: number) {
  ctx.save()
  ctx.rotate(heading)
  ctx.beginPath()
  ctx.moveTo(0, -9); ctx.lineTo(5.6, 6.9); ctx.lineTo(0, 4.1); ctx.lineTo(-5.6, 6.9); ctx.closePath()
  ctx.strokeStyle = '#142320'; ctx.lineWidth = 2.5; ctx.stroke()
  ctx.fillStyle = '#fff4d0'; ctx.fill()
  ctx.restore()
}

export class Radar {
  private readonly ctx: CanvasRenderingContext2D | null
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private readonly observesSize = typeof ResizeObserver === 'function'
  private size?: { width: number; height: number }
  private bounds: RadarTiles | null = null
  private paths: RoadPaths | null = null
  private segments: readonly RoadSegment[] = []
  private raster?: MapRaster | null
  private replica?: ReplicaMapView
  private mapRevision = -1
  private replicaPlaces: readonly RadarPlace[] = []
  private frame = { x: 0, z: 0, shops: 0, pois: 0, missions: 0, police: 0, cones: 0, searchArea: false, air: false, beam: false, roadblock: false }
  private signature = ''

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
    if (this.observesSize) {
      new ResizeObserver(([entry]) => {
        if (entry) {
          const { width, height } = entry.contentRect
          this.size = { width, height }
        }
      }).observe(canvas)
    }
  }

  setReplicaMap(map?: ReplicaMapView) {
    this.replica = map; this.bounds = null; this.signature = ''; this.mapRevision = -1
  }

  get lastFrame(): RadarFrame {
    const { x, z, ...marks } = this.frame
    const roads = this.segments.reduce((count, road) => count + Number(roadVisible(road, x, z)), 0)
    return { roads, ...marks }
  }

  render(state: RadarState, waypoint: RadarPoint | null, now = performance.now()) {
    const { canvas, ctx } = this
    const size = this.size ?? { width: canvas.clientWidth, height: canvas.clientHeight }
    if (this.observesSize && !this.size) this.size = size
    const { width: w, height: h } = size
    if (!ctx || !w || !h || !Number.isFinite(state.x) || !Number.isFinite(state.z)) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.round(w * dpr), height = Math.round(h * dpr)
    const resized = canvas.width !== width || canvas.height !== height
    if (resized) { canvas.width = width; canvas.height = height }

    const { x, z, target, missions, players, stars, pursuit } = state
    const yaw = Number.isFinite(state.yaw) ? state.yaw : 0
    const playerHeading = state.heading ?? yaw
    const health = Math.min(100, Math.max(0, state.health ?? 100))
    const armor = Math.min(100, Math.max(0, state.armor ?? 0))
    const radius = Math.min(w, h) / 2 - 1
    if (radius < 8) return
    const scale = radius / radarRange
    const contacts = stars > 0 ? (state.police ?? []) : []
    const police = contacts.filter(p => Math.hypot(p.x - x, p.z - z) < radarRange + 44).slice(0, 8)
    const search = stars > 0 && pursuit?.phase === 'searching' ? pursuit.search : undefined
    const air = stars > 0 ? pursuit?.air : undefined
    const beam = air && pursuit?.beam
    const roadblock = stars > 0 ? pursuit?.roadblock : undefined
    const phase = police.length && !this.reducedMotion.matches ? Math.floor(now / 500) % 2 : 0
    const revision = this.replica?.revision ?? 0
    const signature = [
      w, h, dpr, health, armor, Math.round(x * 2), Math.round(z * 2), Math.round(yaw * 90), Math.round(playerHeading * 90),
      target?.x, target?.z, waypoint?.x, waypoint?.z, markerKey(missions), markerKey(players), phase,
      markerKey(police), police.map(p => `${Math.round(p.yaw * 40)}:${Number(p.foot ?? false)}:${p.range ?? ''}:${p.halfAngle ?? ''}`).join('/'),
      areaKey(search), air?.x, air?.z, areaKey(beam), roadblock?.x, roadblock?.z, revision,
    ].join('|')
    if (!resized && signature === this.signature) return
    this.signature = signature

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = scopeInk
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, tau); ctx.clip()
    this.drawMap(ctx, x, z, yaw - Math.PI, scale, dpr, revision)
    const offset = (p: RadarPoint) => radarOffset(p.x - x, p.z - z, yaw, scale)
    const searchArea = !!search && paintRadarArea(ctx, offset(search), search.radius * scale, radius, areaInk.search)
    const beamArea = !!beam && paintRadarArea(ctx, offset(beam), beam.radius * scale, radius, areaInk.beam)
    const airPoint = air && Number.isFinite(air.x) && Number.isFinite(air.z)
      ? radarAnchor(offset(air), radius - 8) : undefined
    const roadblockPoint = roadblock && offset(roadblock)
    const policeColor = phase === 0 ? '#6eafff' : '#ff817d'
    const cones = this.drawContacts(ctx, offset, radius, yaw, scale, police, policeColor)

    const occupied: CanvasPoint[] = []
    let shops = 0, pois = 0, missionCount = 0
    for (const p of this.replica ? this.replicaPlaces : places) {
      const point = offset(p)
      if (Math.hypot(point.x, point.y) > radius - 8 ||
          occupied.some(other => Math.hypot(point.x - other.x, point.y - other.y) < 10)) continue
      occupied.push(point)
      if (p.shop) {
        shop(ctx, point)
        shops++
      } else {
        dot(ctx, point, 2.8, '#e2cc95')
        pois++
      }
    }
    for (const p of missions ?? []) {
      const point = offset(p)
      if (Math.hypot(point.x, point.y) <= radius - 5) {
        diamond(ctx, point, 4.1, '#edb375')
        missionCount++
      }
    }
    for (const p of players ?? []) {
      const point = offset(p)
      if (Math.hypot(point.x, point.y) <= radius - 5) dot(ctx, point, 3.6, '#73e1cb')
    }
    if (waypoint) waypointRing(ctx, radarAnchor(offset(waypoint), Math.max(0, radius - 10)))
    if (target) {
      diamond(ctx, radarAnchor(offset(target), Math.max(0, radius - 10)), 6.3, '#ffc083')
      missionCount++
    }
    for (const contact of police) {
      dot(ctx, radarAnchor(offset(contact), radius - 8), contact.foot ? 3.2 : 4.1, policeColor)
    }
    const visibleRoadblock = !!roadblockPoint && Math.hypot(roadblockPoint.x, roadblockPoint.y) <= radius - 7
    if (visibleRoadblock) roadblockMarker(ctx, roadblockPoint)
    if (airPoint) airMarker(ctx, airPoint)
    player(ctx, yaw - playerHeading)
    drawDial(ctx, radius, health, armor)
    ctx.restore()

    const north = radarOffset(0, -1, yaw, radius - 10)
    ctx.font = '700 10px Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#1b2b26'
    ctx.fillStyle = '#f5e6c0'
    ctx.strokeText('N', w / 2 + north.x, h / 2 + north.y)
    ctx.fillText('N', w / 2 + north.x, h / 2 + north.y)
    this.frame = { x, z, shops, pois, missions: missionCount, police: police.length, cones, searchArea,
      air: !!airPoint, beam: beamArea, roadblock: visibleRoadblock }
  }

  private drawMap(ctx: CanvasRenderingContext2D, x: number, z: number, bearing: number, scale: number, dpr: number, revision: number) {
    const bounds = tilesAround(x, z), prev = this.bounds
    if (!prev || prev.left !== bounds.left || prev.right !== bounds.right ||
        prev.top !== bounds.top || prev.bottom !== bounds.bottom || revision !== this.mapRevision) {
      this.bounds = bounds
      this.mapRevision = revision
      const { paths, segments } = localPaths(bounds, this.replica)
      this.paths = paths
      this.segments = segments
      if (this.replica) this.replicaPlaces = this.replica.places(worldBounds(bounds))
    }
    ctx.save()
    ctx.rotate(bearing); ctx.scale(scale, scale); ctx.translate(-x, -z)
    const raster = this.mapRaster(scale, dpr)
    if (raster) {
      const { canvas, bounds } = raster
      const pixelsPerMeter = scale * dpr
      ctx.drawImage(canvas, bounds!.left * tileSide, bounds!.top * tileSide,
        canvas.width / pixelsPerMeter, canvas.height / pixelsPerMeter)
    } else {
      this.paintMap(ctx, scale, { minX: x - radarRange, maxX: x + radarRange, minZ: z - radarRange, maxZ: z + radarRange })
    }
    ctx.restore()
  }

  private mapRaster(scale: number, dpr: number) {
    if (this.raster === undefined) {
      const canvas = this.canvas.ownerDocument?.createElement('canvas')
      const ctx = canvas?.getContext('2d')
      this.raster = canvas && ctx ? { canvas, ctx, scale: 0, dpr: 0 } : null
    }
    const raster = this.raster, bounds = this.bounds!
    if (raster && (raster.bounds !== bounds || raster.scale !== scale || raster.dpr !== dpr)) {
      const { minX, maxX, minZ, maxZ } = worldBounds(bounds)
      const pixelsPerMeter = scale * dpr
      raster.canvas.width = Math.ceil((maxX - minX) * pixelsPerMeter)
      raster.canvas.height = Math.ceil((maxZ - minZ) * pixelsPerMeter)
      raster.ctx.setTransform(pixelsPerMeter, 0, 0, pixelsPerMeter, -minX * pixelsPerMeter, -minZ * pixelsPerMeter)
      this.paintMap(raster.ctx, scale, { minX, maxX, minZ, maxZ })
      raster.bounds = bounds
      raster.scale = scale
      raster.dpr = dpr
    }
    return raster
  }

  private paintMap(ctx: CanvasRenderingContext2D, scale: number, bounds: WorldBounds) {
    if (this.replica) {
      const water = new Path2D()
      for (const [a, b, c] of this.replica.water(bounds)) {
        water.moveTo(a.x, a.z); water.lineTo(b.x, b.z); water.lineTo(c.x, c.z); water.closePath()
      }
      ctx.fillStyle = '#294e52'; ctx.fill(water)
    } else for (const shore of shores) {
      if (bounds.maxX < shore.minX || bounds.minX > shore.maxX ||
          bounds.maxZ < shore.minZ || bounds.minZ > shore.maxZ) continue
      ctx.beginPath()
      ctx.moveTo(shore.points[0].x, shore.points[0].z)
      for (const p of shore.points) ctx.lineTo(p.x, p.z)
      ctx.closePath()
      ctx.fillStyle = '#294e52'; ctx.fill()
      ctx.strokeStyle = '#527d7e'; ctx.lineWidth = .8 / scale; ctx.stroke()
    }
    const paths = this.paths!
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const kind of approaches) {
      const { casing, center, width } = roadInk[kind], path = paths[kind]
      ctx.strokeStyle = casing; ctx.lineWidth = (width + 1.7) / scale; ctx.stroke(path)
      ctx.strokeStyle = center; ctx.lineWidth = width / scale
      if (kind === 'trail') ctx.setLineDash([2.4 / scale, 2.3 / scale])
      ctx.stroke(path)
      if (kind === 'trail') ctx.setLineDash([])
    }
  }

  private drawContacts(ctx: CanvasRenderingContext2D, offset: (point: RadarPoint) => CanvasPoint, radius: number,
    yaw: number, scale: number, police: readonly RadarPolice[], color: string) {
    ctx.beginPath(); ctx.arc(0, 0, radius * .57, 0, tau)
    ctx.strokeStyle = '#e6ebd729'; ctx.lineWidth = 1; ctx.stroke()
    let cones = 0
    for (const contact of police) {
      const point = offset(contact), range = (contact.range ?? (contact.foot ? 27 : 43)) * scale
      const halfAngle = contact.halfAngle ?? .42
      if (Math.hypot(point.x, point.y) > radius + range || !Number.isFinite(contact.yaw) ||
          !Number.isFinite(range) || range <= 0 || !Number.isFinite(halfAngle) || halfAngle <= 0) continue
      cone(ctx, point, yaw - contact.yaw, range, Math.min(Math.PI, halfAngle), color)
      cones++
    }
    return cones
  }
}
