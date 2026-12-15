import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { transitStops, type TransitStop } from './regionalPlaces'
import { replicaTransit, type TransitPoint } from './replicaTransit'
import type { Navigation } from './BentonvilleStream'
import { transitBusParts } from '../entities/transitBus'

type Position = { x: number; z: number }
type Pose = Position & { y: number; yaw: number; pitch: number; roll: number }
type TimePoint = TransitPoint

const dayMinutes = 24 * 60
const firstRun = 6 * 60
const lastRun = 18 * 60
const headway = 120
const dwell = 8
const laneOffset = 2.7
const epsilon = 1e-7
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const wrap = (x: number, max: number) => ((x % max) + max) % max
const clockMinute = (hour: number) => wrap(hour, 24) * 60

// The shuttle uses a closed loop of existing Walton and Midtown road links.
// Intermediate waypoints retain gaps for the road graph's neighboring blocks.
const circuit: TimePoint[] = [
  { x: -360, z: 318, stop: 0 }, { x: -360, z: 388 }, { x: -360, z: 559 },
  { x: -279, z: 559, stop: 1 }, { x: -215, z: 559 }, { x: -119, z: 559 },
  { x: -119, z: 470, stop: 2 }, { x: -119, z: 388 }, { x: -119, z: 240 },
  { x: -172, z: 240, stop: 3 }, { x: -215, z: 240 }, { x: -360, z: 240 },
]

function direction(a: Position, b: Position) {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  return { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
}

function offset(p: Position, d: Position, ahead = 0) {
  return { x: p.x + d.x * ahead - d.z * laneOffset, z: p.z + d.z * ahead + d.x * laneOffset }
}

function makeRoute() {
  const trace: (Position & { distance: number })[] = []
  const reaches: number[] = []
  const append = (p: Position) => {
    const last = trace.at(-1)
    const distance = last ? last.distance + Math.hypot(p.x - last.x, p.z - last.z) : 0
    trace.push({ ...p, distance })
  }
  for (let i = 0; i < circuit.length; i++) {
    const point = circuit[i]
    const previous = circuit[(i + circuit.length - 1) % circuit.length]
    const next = circuit[(i + 1) % circuit.length]
    const before = direction(previous, point), after = direction(point, next)
    if (Math.abs(before.x - after.x) + Math.abs(before.z - after.z) < epsilon) {
      append(offset(point, before))
      if (point.stop !== undefined) reaches[point.stop] = trace.at(-1)!.distance
      continue
    }
    const a = offset(point, before, -8), b = offset(point, after, 8)
    const corner = { x: point.x - (before.z + after.z) * laneOffset, z: point.z + (before.x + after.x) * laneOffset }
    for (let step = 0; step <= 8; step++) {
      const t = step / 8, u = 1 - t
      append({ x: u * u * a.x + 2 * t * u * corner.x + t * t * b.x, z: u * u * a.z + 2 * t * u * corner.z + t * t * b.z })
    }
  }
  append(trace[0])
  return timetable(trace,reaches,transitStops)
}

function timetable(trace:(Position&{distance:number})[],reaches:number[],stops:readonly TransitStop[]){
  const length = trace.at(-1)!.distance
  const visits = stops.map((stop, index) => {
    const distance = reaches[index], endDistance = reaches[index + 1] ?? length
    // Quantized departures produce a stable printable timetable.
    const travelMinutes = Math.ceil((endDistance - distance) / 28) * 5
    return { stop, distance, endDistance, travelMinutes, arrival: 0 }
  })
  let arrival = 0
  for (const visit of visits) {
    visit.arrival = arrival
    arrival += dwell + visit.travelMinutes
  }
  return { trace, visits, totalMinutes: arrival }
}

function makeReplicaRoute(points:readonly TransitPoint[],stops:readonly TransitStop[]){
  const trace:(Position&{distance:number})[]=[]
  const reaches:number[]=[]
  for(const point of [...points,points[0]]){
    const previous=trace.at(-1)
    const gap=previous?Math.hypot(point.x-previous.x,point.z-previous.z):0
    if(!previous||gap>epsilon)trace.push({x:point.x,z:point.z,distance:(previous?.distance??0)+gap})
    if(point.stop!==undefined&&reaches[point.stop]===undefined)reaches[point.stop]=trace.at(-1)!.distance
  }
  return timetable(trace,reaches,stops)
}

const route = makeRoute()
type Route = typeof route
const boundsFor = (route:Route) => route.trace.reduce((bounds, point) => ({
  minX: Math.min(bounds.minX, point.x),
  maxX: Math.max(bounds.maxX, point.x),
  minZ: Math.min(bounds.minZ, point.z),
  maxZ: Math.max(bounds.maxZ, point.z),
}), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity })

const transitBounds = boundsFor(route)

function positionAt(distance: number, route:Route): Pose {
  const index = route.trace.findIndex((point, i) => i > 0 && point.distance >= distance)
  const end = index > 0 ? index : route.trace.length - 1
  const a = route.trace[end - 1], b = route.trace[end], span = b.distance - a.distance
  const t = clamp((distance - a.distance) / span, 0, 1)
  return { x: a.x + (b.x - a.x) * t, y: 0, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch: 0, roll: 0 }
}

function routePose(phase: number, route:Route): Pose {
  let index = 0
  while (index < route.visits.length - 1 && route.visits[index + 1].arrival <= phase) index++
  const visit = route.visits[index]
  const progress = clamp((phase - visit.arrival - dwell) / visit.travelMinutes, 0, 1)
  const travel = progress * progress * (3 - 2 * progress)
  return positionAt(visit.distance + travel * (visit.endDistance - visit.distance), route)
}

export function transitStopAt(x: number, z: number, stops:readonly TransitStop[]=transitStops): TransitStop | undefined {
  return stops.find(stop => (x - stop.x) ** 2 + (z - stop.z) ** 2 <= 5 ** 2)
}

export function transitDeparture(hour: number, stopId: string, routePlan:Route=route, unavailable?:ReadonlySet<number>) {
  const route=routePlan
  const index = route.visits.findIndex(visit => visit.stop.id === stopId)
  if (index < 0 || !Number.isFinite(hour)) return undefined
  const visit = route.visits[index], now = clockMinute(hour)
  const offset = visit.arrival + dwell
  const runsSinceStart = Math.max(0, Math.ceil((now - firstRun - offset - epsilon) / headway))
  let today = firstRun + runsSinceStart * headway
  while (today <= lastRun && unavailable?.has(today)) today += headway
  const runStart = today <= lastRun ? today : firstRun + dayMinutes
  const leavesAt = runStart + offset
  return {
    runStart, leavesAt, destination: route.visits[(index + 1) % route.visits.length].stop,
    arrivalAt: leavesAt + visit.travelMinutes,
    boarding: now >= leavesAt - dwell - epsilon && now <= leavesAt + epsilon,
    minutes: Math.max(0, Math.ceil(leavesAt - now - epsilon)),
  }
}

export type TransitRide = { runStart: number; leavesAt: number; arrivalAt: number; destination: TransitStop }

export function boardTransit(hour: number, x: number, z: number, routePlan:Route=route, stops:readonly TransitStop[]=transitStops): TransitRide | undefined {
  const stop = transitStopAt(x, z, stops)
  if (!stop) return undefined
  const departure = transitDeparture(hour, stop.id, routePlan)
  if (departure?.boarding) return departure
}

export function transitPassenger(hour: number, ride: TransitRide, routePlan:Route=route) {
  const initially = clockMinute(hour)
  const minute = ride.runStart - initially > dayMinutes / 2 ? initially + dayMinutes : initially
  if (minute >= ride.arrivalAt - epsilon) return { arrived: true as const, ...ride.destination }
  const pose = routePose(clamp(minute, ride.leavesAt - dwell, ride.arrivalAt) - ride.runStart,routePlan)
  return { arrived: false as const, ...pose, y: 1.25 }
}

export const shuttleRunStarts = Array.from({ length: (lastRun - firstRun) / headway + 1 }, (_, index) => firstRun + index * headway)
export type ActiveShuttle = Pose & { runStart: number; speed: number }
const noNearbyShuttleRuns: readonly ActiveShuttle[] = []

export function activeShuttleRuns(hour: number, routePlan: Route = route, hoursPerSecond = 1 / 33) {
  if (!Number.isFinite(hour)) return []
  const minute = clockMinute(hour)
  const shuttles: ActiveShuttle[] = []
  for (const runStart of shuttleRunStarts) {
    const phase = minute - runStart
    if (phase < 0 || phase >= routePlan.totalMinutes) continue
    const pose = routePose(phase, routePlan)
    const next = routePose(phase + Math.max(0, hoursPerSecond) * 6, routePlan)
    shuttles.push({ ...pose, runStart, speed: Math.hypot(next.x - pose.x, next.z - pose.z) * 10 })
  }
  return shuttles
}

export function activeTransit(hour: number, routePlan:Route=route, removed?:ReadonlySet<number>, physical?:ReadonlySet<number>) {
  if (!Number.isFinite(hour)) return []
  const now = clockMinute(hour)
  const buses: Pose[] = []
  for (let start = firstRun; start <= lastRun; start += headway) {
    if (now >= start && now < start + routePlan.totalMinutes && !removed?.has(start) && !physical?.has(start)) {
      buses.push(routePose(now - start,routePlan))
    }
  }
  return buses
}

export function transitClock(minute: number) {
  const display = wrap(Math.round(minute), dayMinutes)
  return `${String(Math.floor(display / 60)).padStart(2, '0')}:${String(display % 60).padStart(2, '0')}`
}

type Species = 'birds' | 'deer' | 'squirrels' | 'fish'
type Habitat = { kind: Species; x: number; z: number; span: number; phase: number }
const habitats = [
  { kind: 'birds', x: -416, z: -1450, span: 89, phase: 0.4 },
  { kind: 'birds', x: -439, z: -1439, span: 74, phase: 0.65 },
  { kind: 'birds', x: -462, z: -1442, span: 79, phase: 0.91 },
  { kind: 'birds', x: -1023, z: 1017, span: 35, phase: 1.7 },
  { kind: 'deer', x: -419, z: -1299, span: 6, phase: 1.1 },
  { kind: 'deer', x: -437, z: -1296, span: 7, phase: 2.1 },
  { kind: 'deer', x: -1000, z: 1018, span: 7, phase: 0.2 },
  { kind: 'deer', x: -991, z: 1028, span: 7, phase: 3.1 },
  { kind: 'squirrels', x: -994, z: 1039, span: 3.8, phase: 0.8 },
  { kind: 'squirrels', x: -1025, z: 1021, span: 2.5, phase: 2.3 },
  { kind: 'squirrels', x: -384, z: -1289, span: 4, phase: 3.3 },
  { kind: 'fish', x: -426, z: -1331, span: 4.6, phase: 1.1 },
  { kind: 'fish', x: -414, z: -1329, span: 4.1, phase: 2.1 },
  { kind: 'fish', x: -414, z: -1331, span: 5.8, phase: 4.2 },
] as const satisfies readonly Habitat[]

const replicaHabitats = [
  {kind:'birds',x:-251,z:1331,span:28,phase:.4},
  {kind:'birds',x:-286,z:1304,span:24,phase:.9},
  {kind:'deer',x:-296,z:1320,span:4,phase:1.1},
  {kind:'squirrels',x:-277,z:1305,span:2.5,phase:2.1},
  {kind:'fish',x:-261,z:1320,span:4.3,phase:1.1},
  {kind:'fish',x:-253,z:1325,span:5.2,phase:2.1},
  {kind:'fish',x:-250,z:1316,span:3.4,phase:4.2},
] as const satisfies readonly Habitat[]

export function wildlifePoses(time: number, x: number, z: number, daylight: boolean,
  sample: (kind: Species, pose: Pose) => void, locations:readonly Habitat[]=habitats) {
  for (const { kind, x: originX, z: originZ, span, phase } of locations) {
    // Distant groups never construct instance matrices.
    const radius = span + (kind === 'birds' ? 95 : kind === 'fish' ? 25 : 61)
    if ((x - originX) ** 2 + (z - originZ) ** 2 > radius ** 2 || !daylight && (kind === 'birds' || kind === 'squirrels')) continue
    const rate = kind === 'squirrels' ? .45 : kind === 'birds' ? .24 : kind === 'fish' ? .58 : .17
    const spin = time * rate + phase
    const angle = kind === 'squirrels' ? spin + Math.sin(spin) * .85 : spin
    const flatten = kind === 'birds' ? .57 : .7
    const y = kind === 'birds' ? 12 + Math.sin(spin * 1.7) * 2 : kind === 'fish' ? .206 + Math.sin(spin * 2.3) * .028 : Math.abs(Math.sin(spin * 12)) * .045
    sample(kind, {
      x: originX + Math.cos(angle) * span, y, z: originZ + Math.sin(angle) * span * flatten,
      yaw: Math.atan2(-Math.sin(angle), Math.cos(angle) * flatten),
      pitch: kind === 'deer' ? Math.sin(spin * 2) * .11 : 0,
      roll: kind === 'birds' ? .29 + Math.sin(spin * 1.8) * .12 : kind === 'fish' ? Math.sin(spin * 6) * .18 : 0,
    })
  }
}

type Part = [tint: number, x: number, y: number, z: number, w: number, h: number, d: number, lean?: number]
const paint = new T.MeshLambertMaterial({ vertexColors: true })

function geometry(boxes: Part[], curves: Part[] = [], wheels: Part[] = []) {
  const color = new T.Color()
  const crate = new T.BoxGeometry()
  const rounded = new T.SphereGeometry(.5, 7, 5)
  const wheel = new T.CylinderGeometry(.5, .5, 1, 10).rotateZ(Math.PI / 2)
  const stamp = (part: Part, shape: T.BufferGeometry) => {
    const [tint, x, y, z, w, h, d, lean = 0] = part
    const g = shape.clone().scale(w, h, d).rotateZ(lean).translate(x, y, z)
    const colors = new Float32Array(g.attributes.position.count * 3)
    color.setHex(tint)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    return g
  }
  const pieces = [...boxes.map(p => stamp(p, crate)), ...curves.map(p => stamp(p, rounded)), ...wheels.map(p => stamp(p, wheel))]
  const combined = mergeGeometries(pieces)!
  for (const part of [crate, rounded, wheel, ...pieces]) part.dispose()
  return combined
}

function wildlifeGeometry(kind: Species) {
  switch (kind) {
    case 'birds': return geometry([
      [0x626b72, -.48, .11, -.10, .81, .054, .36, -.16],
      [0x626b72, .48, .11, -.10, .81, .054, .36, .16],
      [0xd5b156, 0, .17, .48, .09, .06, .17],
    ], [[0x768089, 0, .12, -.03, .31, .29, .72], [0xa8a9ab, 0, .20, .32, .23, .24, .24]])
    case 'deer': return geometry([
      ...([-1, 1].flatMap(side => [-.50, .50].map(z => [0x86604d, side * .20, .40, z, .095, .78, .13] as Part))),
      [0xa67b58, -.17, 1.52, .75, .105, .29, .115, .43],
      [0xa67b58, .17, 1.52, .75, .105, .29, .115, -.43],
      [0x563d32, 0, 1.34, 1.05, .14, .105, .11],
    ], [[0xa67b58, 0, .94, 0, .61, .72, 1.54], [0xa67b58, 0, 1.18, .58, .37, .68, .43],
      [0xb78862, 0, 1.40, .86, .29, .28, .44], [0xf0d1aa, 0, .97, -.76, .24, .30, .33]])
    case 'squirrels': return geometry([], [
      [0x9c7155, 0, .20, -.04, .31, .35, .54], [0xbd8d67, 0, .29, .22, .28, .28, .31],
      [0x9c7155, -.09, .42, .22, .10, .17, .105], [0x9c7155, .09, .42, .22, .10, .17, .105],
      [0x825642, 0, .42, -.35, .25, .55, .31, -.18],
    ])
    case 'fish': return geometry([[0x547b71, 0, 0, -.38, .065, .24, .26]],
      [[0x6e8f7b, 0, 0, .02, .19, .20, .69], [0x9baaa1, 0, -.03, .08, .177, .16, .52]])
  }
}

export type ReplicaTransitOptions = {
  navigation():Navigation|undefined
  ground(x:number,z:number):number|undefined
  water?(x:number,z:number):number|undefined
}

export class RegionalLife {
  private readonly buses: T.InstancedMesh
  private readonly signs: T.InstancedMesh
  private readonly wildlife: Record<Species, T.InstancedMesh>
  private readonly batches: T.InstancedMesh[]
  private readonly transform = new T.Object3D()
  readonly stats = { buses: 0, stops: 0, wildlife: 0 }
  private replicaRoute?:Route
  private replicaBounds?:ReturnType<typeof boundsFor>
  private readonly removedRuns = new Set<number>()
  private readonly physicalRuns = new Set<number>()

  constructor(scene: T.Scene, private readonly replica?:ReplicaTransitOptions) {
    this.buses = this.batch(scene, geometry(transitBusParts.boxes, [], transitBusParts.wheels), 1 + Math.floor(route.totalMinutes / headway), 'Walton Link shuttles')
    this.signs = this.batch(scene, geometry([
      [0x364c51, 0, 1.15, 0, .10, 2.3, .1],
      [0x27606e, 0, 2.12, 0, .72, .71, .12],
      [0xf1dfb5, 0, 2.14, .073, .46, .30, .023],
      [0x27606e, 0, 2.16, .089, .34, .12, .017],
      [0x364c51, -.13, 1.98, .087, .10, .084, .015],
      [0x364c51, .13, 1.98, .087, .10, .084, .015],
    ]), transitStops.length, 'Walton Link stops')
    this.wildlife = {
      birds: this.batch(scene, wildlifeGeometry('birds'), 4, 'Birds'),
      deer: this.batch(scene, wildlifeGeometry('deer'), 4, 'Deer'),
      squirrels: this.batch(scene, wildlifeGeometry('squirrels'), 3, 'Squirrels'),
      fish: this.batch(scene, wildlifeGeometry('fish'), 3, 'Lake fish'),
    }
    this.batches = [this.buses, this.signs, ...Object.values(this.wildlife)]
  }

  private get route(){
    if(!this.replica)return route
    if(!this.replicaRoute){
      const navigation=this.replica.navigation()
      const registered=navigation&&replicaTransit(navigation)
      if(registered){
        this.replicaRoute=makeReplicaRoute(registered.points,registered.stops)
        this.replicaBounds=boundsFor(this.replicaRoute)
      }
    }
    return this.replicaRoute
  }

  get stops():readonly TransitStop[]{return this.replica?this.route?.visits.map(visit=>visit.stop)??[]:transitStops}
  stopAt(x:number,z:number){return transitStopAt(x,z,this.stops)}
  departure(hour:number,stopId:string){const route=this.route;return route?transitDeparture(hour,stopId,route,this.removedRuns):undefined}
  board(hour:number,x:number,z:number){
    const stop=this.stopAt(x,z)
    if(!stop)return
    const departure=this.departure(hour,stop.id)
    if(departure?.boarding)return departure
  }
  get removedShuttles():ReadonlySet<number>{return this.removedRuns}
  markShuttlePhysical(runStart:number,on:boolean){
    if(on)this.physicalRuns.add(runStart)
    else this.physicalRuns.delete(runStart)
  }
  removeShuttle(runStart:number,on:boolean){
    if(on)this.removedRuns.add(runStart)
    else this.removedRuns.delete(runStart)
  }
  activeShuttlesNear(hour:number,x:number,z:number,hoursPerSecond?:number): readonly ActiveShuttle[]{
    if(!this.replica)return noNearbyShuttleRuns
    const route=this.route,bounds=this.replicaBounds,reach=45
    if(!route||!bounds||x<bounds.minX-reach||x>bounds.maxX+reach||z<bounds.minZ-reach||z>bounds.maxZ+reach)return noNearbyShuttleRuns
    const nearby:ActiveShuttle[]=[]
    for(const run of activeShuttleRuns(hour,route,hoursPerSecond)){
      if(this.removedRuns.has(run.runStart)||(run.x-x)**2+(run.z-z)**2>=reach**2)continue
      const y=this.replica.ground(run.x,run.z)
      if(y!==undefined)nearby.push({...run,y})
    }
    return nearby
  }
  passenger(hour:number,ride:TransitRide){return transitPassenger(hour,ride,this.route)}

  update(hour: number, time: number, x: number, z: number, outdoor: boolean) {
    for (const mesh of this.batches) mesh.count = 0
    if (outdoor) {
      const reach = 145, route=this.route
      const bounds=this.replica?this.replicaBounds:transitBounds
      if (route&&bounds&&x >= bounds.minX - reach && x <= bounds.maxX + reach &&
        z >= bounds.minZ - reach && z <= bounds.maxZ + reach) {
        const poses = activeTransit(hour,route,this.removedRuns,this.physicalRuns)
        for (const pose of poses) if ((pose.x - x) ** 2 + (pose.z - z) ** 2 < reach ** 2) {
          const y=this.replica?this.replica.ground(pose.x,pose.z):0
          if(y!==undefined)this.place(this.buses,{...pose,y})
        }
        for (const stop of this.stops) if ((stop.x - x) ** 2 + (stop.z - z) ** 2 < 90 ** 2) {
          const y=this.replica?this.replica.ground(stop.x,stop.z):0
          if(y!==undefined)this.place(this.signs, { x: stop.x, y: y+.03, z: stop.z, yaw: 0, pitch: 0, roll: 0 })
        }
      }
      const availability=this.replica
      wildlifePoses(time,x,z,hour>5.5&&hour<20.5,(kind,pose)=>{
        if(!availability){this.place(this.wildlife[kind],pose);return}
        const surface=availability.water?.(pose.x,pose.z)
        const ground=availability.ground(pose.x,pose.z)
        if(kind==='fish'){
          if(surface===undefined)return
          pose.y+=surface-1.1
        }else{
          if(ground===undefined||(kind!=='birds'&&surface!==undefined&&surface+.05>ground))return
          pose.y+=ground
        }
        this.place(this.wildlife[kind],pose)
      },availability?replicaHabitats:undefined)
    }
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
    }
    this.stats.buses = this.buses.count
    this.stats.stops = this.signs.count
    this.stats.wildlife = Object.values(this.wildlife).reduce((count, mesh) => count + mesh.count, 0)
  }

  private batch(scene: T.Scene, geo: T.BufferGeometry, capacity: number, name: string) {
    const mesh = new T.InstancedMesh(geo, paint, capacity)
    mesh.name = name
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  }

  private place(mesh: T.InstancedMesh, pose: Pose) {
    this.transform.position.set(pose.x, pose.y, pose.z)
    this.transform.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ')
    this.transform.updateMatrix()
    mesh.setMatrixAt(mesh.count++, this.transform.matrix)
  }
}
