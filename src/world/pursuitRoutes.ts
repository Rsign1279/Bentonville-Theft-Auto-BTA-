import {angleDelta, clamp} from '../core/time'
import {edges, type Point} from './mapData'
import {lanePose, type Lane, type RoadGraph} from './roadGraph'

type RouteClearance = (fromX: number, fromZ: number, toX: number, toZ: number, yaw: number, width?: number) => boolean
type LaneMatch = { lane: Lane; along: number; distance: number }
type Plan = { lane: Lane; along: number; next?: Lane; target?: number }
type Visit = Plan & { node: string | Lane; cost: number; rank: number; outgoing: Lane[] }
type PursuitGraph = Pick<RoadGraph, 'lanes'> & Partial<Pick<RoadGraph, 'replica' | 'replicaRoadsWithin'>>
export type RoadblockSite = Point & { yaw: number; width: number }

const cellSize = 96
const roadReach = 74
const searchLimit = 96
const interceptReach = 130
const key = (x: number, z: number) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`
const segmentKey = (from: string, to: string) => `${from}>${to}`

// The bridge pavilions and greenway are pedestrian space. Museum Way is their
// mapped street approach, while the two I-49 ramps are actual driving lanes.
const controlledApproaches = new Map(edges.filter(edge =>
  edge.name === 'Museum Way' || edge.name === '14th Street off-ramp' || edge.name === 'I-49 entrance',
).map(edge => [segmentKey(edge.a, edge.b), edge.name === 'Museum Way' ? 18 : 34]))

function project(lane: Lane, x: number, z: number): LaneMatch {
  let along = clamp((x - lane.x) * lane.dx + (z - lane.z) * lane.dz, 0, lane.len)
  let distance = (x - lane.x - lane.dx * along) ** 2 + (z - lane.z - lane.dz * along) ** 2
  if (!lane.line || lane.line.length < 3) return {lane, along, distance}

  distance = Infinity
  for (let i = 1; i < lane.line.length; i++) {
    const a = lane.line[i - 1], b = lane.line[i], dx = b.x - a.x, dz = b.z - a.z
    const length = dx * dx + dz * dz
    if (length < 1e-6) continue
    const amount = clamp(((x - a.x) * dx + (z - a.z) * dz) / length, 0, 1)
    const gap = (x - a.x - dx * amount) ** 2 + (z - a.z - dz * amount) ** 2
    if (gap < distance) {
      distance = gap
      along = clamp((a.x + dx * amount - lane.x) * lane.dx + (a.z + dz * amount - lane.z) * lane.dz, 0, lane.len)
    }
  }
  return {lane, along, distance}
}

const laneOffset = (lane: Lane) => lane.width * .23

/** Bounded pathfinding on the same registered road geometry used by civilian traffic. */
export class PursuitRoutes {
  private readonly cells = new Map<string, Lane[]>()

  constructor(private readonly graph: PursuitGraph, private readonly clear?: RouteClearance) {
    if (graph.replica) return
    for (const lane of graph.lanes) {
      if (lane.from > lane.to || lane.len < 4) continue
      const points = lane.line ?? [lane, lanePose(lane, lane.len, 0)]
      const xs = points.map(point => point.x), zs = points.map(point => point.z)
      for (let x = Math.floor((Math.min(...xs) - interceptReach) / cellSize); x <= Math.floor((Math.max(...xs) + interceptReach) / cellSize); x++) {
        for (let z = Math.floor((Math.min(...zs) - interceptReach) / cellSize); z <= Math.floor((Math.max(...zs) + interceptReach) / cellSize); z++) {
          const id = `${x},${z}`, cell = this.cells.get(id)
          if (cell) cell.push(lane)
          else this.cells.set(id, [lane])
        }
      }
    }
  }

  private nearby(x: number, z: number, radius: number) {
    return this.graph.replica ? this.graph.replicaRoadsWithin?.(x, z, radius) ?? [] : this.cells.get(key(x, z)) ?? []
  }

  private nearest(x: number, z: number, allowClosed = false) {
    let best: LaneMatch | undefined
    for (const lane of this.nearby(x, z, roadReach)) {
      if (!allowClosed && lane.closed) continue
      const match = project(lane, x, z)
      if (!best || match.distance < best.distance) best = match
    }
    return best && best.distance <= roadReach ** 2 ? best : undefined
  }

  readonly route = (fromX: number, fromZ: number, fromYaw: number, toX: number, toZ: number): Point | null => {
    if (![fromX, fromZ, fromYaw, toX, toZ].every(Number.isFinite)) return null
    const exact = this.nearest(fromX, fromZ, true)
    // A festival barricade takes both directions out of service. Do not send
    // a unit along the closed centerline to reach a supposedly open neighbor.
    if (exact?.lane.closed && exact.distance < (exact.lane.width * .48) ** 2) return null
    const start = exact?.lane.closed ? this.nearest(fromX, fromZ) : exact
    const end = this.nearest(toX, toZ)
    if (!start || !end) return null
    const plan = this.find(start, end, fromYaw)
    if (!plan) return null

    const {lane, along, next, target} = plan
    const remainder = lane.len - along
    let heading = lane
    let s = Math.min(lane.len, along + 11, target === undefined ? Infinity : target)
    let side = laneOffset(lane)
    if (target === undefined && next) {
      if (remainder <= 4) {
        heading = next
        s = Math.min(5.5, next.len * .45)
        side = laneOffset(next)
      } else if (remainder < 15) {
        // Aim into the junction before turning rather than cutting its corner.
        s = Math.min(s, lane.len - .8)
        side *= clamp(remainder / 12, .32, 1)
      }
    }
    const point = lanePose(heading, s, side)
    if (!this.clear || this.clear(fromX, fromZ, point.x, point.z, point.yaw)) return {x: point.x, z: point.z}
    if (heading !== lane) return null
    const shorter = lanePose(lane, Math.min(s, along + 4), side)
    return this.clear(fromX, fromZ, shorter.x, shorter.z, shorter.yaw) ? {x: shorter.x, z: shorter.z} : null
  }

  private find(start: LaneMatch, end: LaneMatch, yaw: number): Plan | undefined {
    const target = lanePose(end.lane, end.along, 0)
    const agenda: Visit[] = [], known = new Map<string | Lane, number>()
    let result: Plan | undefined, total = Infinity
    const consider = (cost: number, plan: Plan) => {
      if (cost < total) { total = cost; result = plan }
    }
    const enqueue = (cost: number, arrived: Lane, plan: Plan) => {
      const node = arrived.replica ? arrived : arrived.to
      if (cost >= (known.get(node) ?? Infinity)) return
      const pos = lanePose(arrived, arrived.len, 0)
      const rank = cost + Math.hypot(pos.x - target.x, pos.z - target.z)
      if (rank >= total) return
      known.set(node, cost)
      agenda.push({...plan, node, cost, rank, outgoing: arrived.end})
    }

    for (const lane of [start.lane, start.lane.reverse]) {
      if (!lane || lane.closed) continue
      const startPose = lanePose(start.lane, start.along, 0)
      const along = lane === start.lane ? start.along : lane.replica ? project(lane, startPose.x, startPose.z).along : lane.len - start.along
      const turn = Math.abs(angleDelta(yaw, lanePose(lane, along, 0).yaw))
      const cost = turn * 7
      const plan = {lane, along}
      if (lane === end.lane || lane === end.lane.reverse) {
        const s = lane === end.lane ? end.along : lane.replica ? project(lane, target.x, target.z).along : lane.len - end.along
        if (s >= along) consider(cost + s - along, {...plan, target: s})
      }
      enqueue(cost + lane.len - along, lane, plan)
    }

    for (let count = 0; agenda.length && count < searchLimit; count++) {
      let first = 0
      for (let i = 1; i < agenda.length; i++) if (agenda[i].rank < agenda[first].rank) first = i
      const visit = agenda[first]
      agenda[first] = agenda[agenda.length - 1]
      agenda.pop()
      if (visit.rank >= total) break
      if (visit.cost > known.get(visit.node)!) continue
      for (const lane of visit.outgoing) {
        if (lane.closed) continue
        const plan: Plan = {lane: visit.lane, along: visit.along, next: visit.next ?? lane}
        const atGoal = lane === end.lane || lane === end.lane.reverse
        if (atGoal) {
          const s = lane === end.lane ? end.along : lane.replica ? project(lane, target.x, target.z).along : lane.len - end.along
          consider(visit.cost + s, plan)
        } else enqueue(visit.cost + lane.len, lane, plan)
      }
    }
    return result
  }

  readonly roadblock = (x: number, z: number, yaw: number): RoadblockSite | null => {
    if (![x, z, yaw].every(Number.isFinite)) return null
    let best: RoadblockSite | null = null, score = Infinity
    const aheadX = Math.sin(yaw), aheadZ = Math.cos(yaw)
    for (const span of this.nearby(x, z, interceptReach)) {
      if (span.closed) continue
      const edge = Math.max(10, span.width * .66)
      if (span.len <= edge * 2 + 2) continue
      const desired = span.highway ? 64 : span.limit >= 15 ? 45 : 32
      const basis = project(span, x + aheadX * desired, z + aheadZ * desired)
      if (basis.distance > interceptReach ** 2) continue
      const approach = controlledApproaches.get(segmentKey(span.from, span.to)) ??
        controlledApproaches.get(segmentKey(span.to, span.from)) ?? 0
      const lane = Math.abs(angleDelta(yaw, lanePose(span, basis.along, 0).yaw)) <= Math.PI / 2 ? span : span.reverse
      if (!lane || lane.closed) continue
      const along = lane === span ? basis.along : lane.len - basis.along
      for (const shift of [0, 12, -12, 24]) {
        const s = clamp(along + shift, edge, lane.len - edge)
        const point = lanePose(lane, s, lane.highway ? laneOffset(lane) : 0)
        const dx = point.x - x, dz = point.z - z, forward = dx * aheadX + dz * aheadZ
        const distance = Math.hypot(dx, dz)
        if (forward < desired * .63 || distance > interceptReach) continue
        const turn = Math.abs(angleDelta(yaw, point.yaw))
        if (turn > .98) continue
        const width = lane.highway ? lane.width * .34 : lane.width - 1.15
        const rank = Math.abs(distance - desired) + Math.abs(dx * aheadZ - dz * aheadX) * .74 + turn * 22 - approach
        if (rank >= score || this.clear && !this.clear(point.x, point.z, point.x, point.z, point.yaw, width)) continue
        best = {...point, width}
        score = rank
      }
    }
    return best
  }
}
