import type {PursuitSignal, PursuitSurface} from '../systems/pursuitOffenses'
import {campusList, campuses, lakeBellaVista, type Box} from './campuses'
import {buildings, edges, museumServiceRoads, museumServiceRoadWidth, nodes, rand, scale, squarePavement, trailCenterline, type Point} from './mapData'
import {registeredCenterline} from './osmGraft'

type RoadSegment = {a: Point; b: Point; limit: number; halfWidth: number; sidewalk: number; trail: boolean}
type Approach = Omit<PursuitSignal, 'red'>
type RoadObservation = {roadLimit?: number; surface?: PursuitSurface; signal?: PursuitSignal; restricted: boolean; spillover: boolean}

const cellSize = 64
const carTolerance = .40
const nodeById = new Map(nodes.map(node => [node.id, node]))
const roads = new Map<string, RoadSegment[]>()
const yards = new Map<string, Box[]>()
const approaches = new Map<string, Approach[]>()
const junctions = new Map<string, {width: number; neighbors: string[]}>()

function cell(x: number, z: number) { return `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}` }

function addToCells<T>(grid: Map<string, T[]>, entry: T, x0: number, z0: number, x1: number, z1: number) {
  for (let x = Math.floor(x0 / cellSize); x <= Math.floor(x1 / cellSize); x++) {
    for (let z = Math.floor(z0 / cellSize); z <= Math.floor(z1 / cellSize); z++) {
      const key = `${x}:${z}`
      const entries = grid.get(key)
      if (entries) entries.push(entry)
      else grid.set(key, [entry])
    }
  }
}

function addRoad(line: readonly Point[], width: number, limit: number, trail: boolean, highway = false) {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    if (length < .05) continue
    // City changes sidewalk width at the midpoint of each rendered section.
    const count = Math.ceil(length / 92), halfWidth = width / 2
    for (let j = 0; j < count; j++) {
      const start = {x: a.x + dx * j / count, z: a.z + dz * j / count}
      const end = {x: a.x + dx * (j + 1) / count, z: a.z + dz * (j + 1) / count}
      const downtown = Math.abs((start.x + end.x) / 2) < 248 && Math.abs((start.z + end.z) / 2) < 245
      const sidewalk = trail || highway ? 0 : downtown ? scale.downtownSidewalk : scale.sidewalk
      const pad = halfWidth + sidewalk + carTolerance
      addToCells(roads, {a: start, b: end, halfWidth, limit, sidewalk, trail},
        Math.min(start.x, end.x) - pad, Math.min(start.z, end.z) - pad,
        Math.max(start.x, end.x) + pad, Math.max(start.z, end.z) + pad)
    }
  }
}

for (const edge of edges) {
  const a = nodeById.get(edge.a)!, b = nodeById.get(edge.b)!
  const trail = edge.kind === 'trail', highway = edge.kind === 'highway'
  if (!trail) {
    for (const [from, to] of [[a.id, b.id], [b.id, a.id]]) {
      const junction = junctions.get(from) ?? {width: 0, neighbors: []}
      junction.width = Math.max(junction.width, edge.width)
      junction.neighbors.push(to)
      junctions.set(from, junction)
    }
  }
  const line = (edge.kind === 'street' ? registeredCenterline(edge.a, edge.b) : trailCenterline(edge)) ?? [a, b]
  addRoad(line, edge.width, edge.speed, trail, highway)
}

for (const line of museumServiceRoads) addRoad(line, museumServiceRoadWidth, 8.9, false, true)
addRoad(lakeBellaVista.trail, 3.85, 0, true)

for (const footprint of buildings) {
  if (footprint.style !== 'house') continue
  const {x, z} = footprint, w = footprint.w + 8.6, d = footprint.d + 8.6
  addToCells(yards, {x, z, w, d}, x - w / 2, z - d / 2, x + w / 2, z + d / 2)
}

const random = rand(80303)
const signalList: Approach[] = []
const laneApproaches = new Map<string, Approach>()
for (const {id, x, z} of nodes) {
  const junction = junctions.get(id)
  if (!junction) continue
  const {width, neighbors} = junction
  if (neighbors.length < 2 || width > 19) continue
  addToCells(roads, {a: {x, z}, b: {x, z}, halfWidth: width / 2, limit: 0, sidewalk: 0, trail: false},
    x - width / 2, z - width / 2, x + width / 2, z + width / 2)
  if (neighbors.length < 3 || Math.abs(x) > 425 || Math.abs(z) > 420) continue
  const downtown = Math.abs(x) < 180 && Math.abs(z) < 168
  // Preserve City's seeded subset at outer junctions. No other draws occur in roads().
  if (!downtown && random() > .4) continue
  const marked = downtown || width >= 12
  const stop = width / 2 + (marked ? 2.85 : .65)
  const added = new Map<string, Approach>()
  for (const key of neighbors) {
    const neighbor = nodeById.get(key)!, dx = x - neighbor.x, dz = z - neighbor.z
    const eastWest = Math.abs(dx) > Math.abs(dz)
    const forwardX = eastWest ? Math.sign(dx) : 0, forwardZ = eastWest ? 0 : Math.sign(dz)
    const side = `${forwardX}:${forwardZ}`
    let approach = added.get(side)
    if (!approach) {
      approach = {id: `${id}/${side}`, x: x - forwardX * stop, z: z - forwardZ * stop,
        forwardX, forwardZ, halfWidth: width / 2 + .12}
      added.set(side, approach)
      signalList.push(approach)
      addToCells(approaches, approach, approach.x - 19, approach.z - 19, approach.x + 19, approach.z + 19)
    }
    laneApproaches.set(`${key}>${id}`, approach)
  }
}

export const pursuitSignals: readonly Readonly<Approach>[] = signalList

export function trafficSignalApproach(from: string, to: string): Readonly<Approach> | undefined {
  return laneApproaches.get(`${from}>${to}`)
}

/** The renderer alternates north/south and east/west every eight seconds. */
export function northSouthSignalGreen(seconds: number) { return Math.floor(seconds / 8) % 2 === 0 }

const publicPaving: readonly Box[] = [
  ...campusList.flatMap(({drive, parking}) => [drive, ...parking]), lakeBellaVista.drive, lakeBellaVista.parking,
  {x: -556, z: 374, w: 130, d: 17}, {x: -553, z: 298, w: 43, d: 17},   // Home Office staff and visitor parking
  {x: 450, z: 490, w: 84, d: 9}, {x: 429, z: -641, w: 49, d: 25},     // Market and public museum parking
  {x: -432, z: 1343, w: 36, d: 18},                                    // Thaden terminal lot approach
]

const publicParks: readonly Box[] = [
  ...squarePavement.map(({x, z, width: w, length: d}) => ({x, z, w, d})),
  {x: 100, z: -314, w: 89, d: 96}, {x: -1062, z: 1072, w: 343, d: 270},
  ...[campuses.orchards, campuses.memorial].flatMap(campus => campus.grounds ?? []),
]

const plazas: readonly Box[] = [
  {x: 109, z: -130, w: 71, d: 35}, {x: 453, z: 507, w: 113, d: 31},
  {x: 79, z: 6, w: 69, d: 61}, {x: 449, z: -635, w: 35, d: 12},
]

const restrictedAirside = (campuses.airport.grounds ?? []).filter(ground => ground.kind === 'runway' || ground.kind === 'taxiway')

function inside(box: Box, x: number, z: number, pad = 0) {
  return Math.abs(x - box.x) <= box.w / 2 + pad && Math.abs(z - box.z) <= box.d / 2 + pad
}

function signalAt(entries: readonly Approach[], x: number, z: number, fx: number, fz: number, seconds: number): PursuitSignal | undefined {
  let result: Approach | undefined, closest = Infinity
  for (const a of entries) {
    if (fx * a.forwardX + fz * a.forwardZ < .48) continue
    const dx = x - a.x, dz = z - a.z
    const along = dx * a.forwardX + dz * a.forwardZ
    const across = Math.abs(dx * a.forwardZ - dz * a.forwardX)
    if (along < -16 || along > 3.1 || across > a.halfWidth + .30 || Math.abs(along) >= closest) continue
    closest = Math.abs(along)
    result = a
  }
  if (result) return {...result, red: result.forwardZ === 0 ? northSouthSignalGreen(seconds) : !northSouthSignalGreen(seconds)}
}

/** Sample the authored public carriageways, pedestrian surfaces and signed airfield access. */
export function pursuitRoadObservation(x: number, z: number, yaw: number, seconds: number): RoadObservation {
  const key = cell(x, z), fx = Math.sin(yaw), fz = Math.cos(yaw)
  let bestLimit = 0, bestRoad = Infinity, onRoad = false, sidewalk = false, trail = false
  for (const part of roads.get(key) ?? []) {
    const dx = part.b.x - part.a.x, dz = part.b.z - part.a.z, length = Math.hypot(dx, dz)
    const rx = x - part.a.x, rz = z - part.a.z
    // The square paving used at junctions has no direction or local speed limit.
    if (!length) {
      onRoad ||= Math.abs(rx) <= part.halfWidth && Math.abs(rz) <= part.halfWidth
      continue
    }
    const dot = (rx * dx + rz * dz) / length
    if (dot < -.50 || dot > length + .50) continue
    const across = Math.abs(rx * dz - rz * dx) / length
    if (across <= part.halfWidth + carTolerance) {
      if (part.trail) { trail = true; continue }
      onRoad = true
      const direction = Math.abs((dx * fx + dz * fz) / length)
      const score = across / part.halfWidth + (1 - direction) * .95
      if (score < bestRoad) { bestRoad = score; bestLimit = part.limit }
    } else if (part.sidewalk > 0 && across <= part.halfWidth + part.sidewalk + carTolerance) sidewalk = true
  }

  const restricted = restrictedAirside.some(box => inside(box, x, z))
  const signal = signalAt(approaches.get(key) ?? [], x, z, fx, fz, seconds)
  if (onRoad) return {roadLimit: bestLimit || undefined, surface: 'road', signal, restricted, spillover: false}
  if (publicPaving.some(box => inside(box, x, z, .5))) return {surface: 'road', signal, restricted, spillover: false}
  if (trail || publicParks.some(box => inside(box, x, z))) return {surface: 'park', signal, restricted, spillover: false}
  if (plazas.some(box => inside(box, x, z))) return {surface: 'sidewalk', signal, restricted, spillover: true}
  const yard = yards.get(key)?.some(box => inside(box, x, z))
  return {surface: sidewalk ? 'sidewalk' : yard ? 'yard' : undefined, signal, restricted, spillover: false}
}
