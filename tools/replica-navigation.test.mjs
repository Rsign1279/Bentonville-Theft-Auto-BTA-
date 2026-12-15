import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Rng} from './src/core/rng';
      export {SpatialHash} from './src/core/spatial';
      export {RoadGraph,lanePose} from './src/world/roadGraph';
      export {PursuitRoutes} from './src/world/pursuitRoutes';
      export {Traffic} from './src/systems/traffic';
      export {Peds} from './src/systems/peds';
      export {Wanted} from './src/systems/wanted';
      export {Vehicle} from './src/entities/vehicle';
      export {ReplicaMapView,decodeReplicaAtlas} from './src/ui/replicaMapView';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {Rng, SpatialHash, RoadGraph, lanePose, PursuitRoutes, Traffic, Peds, Wanted, Vehicle, ReplicaMapView, decodeReplicaAtlas} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

function fixtures() {
  const a = [0, 0], b = [0, 52], c = [52, 52]
  const roads = [[a, b], [b, c]].map(([a, b], i) => ({id: i + 1, way: i + 1, a, b, kind: 'primary',
    name: 'Town Street', width: 10, oneWay: true, limit: 12}))
  const lanes = [
    {id: 1, road: 1, reverse: false, index: 0, a: [-2, 0], b: [-2, 52], next: [2]},
    {id: 2, road: 2, reverse: false, index: 0, a: [0, 54], b: [52, 54], next: []},
  ]
  const sidewalk = {id: 1, way: 10, kind: 'sidewalk', width: 2.5, a: [8, 0], b: [8, 52]}
  const trail = {id: 2, way: 11, kind: 'trail', width: 2, a: [15, 0], b: [15, 52]}
  const door = {id: 1, kind: 'shop', name: 'Sample Shop', point: [10, 7, 22]}
  const water = {id: 1, top: [[11, 6, 31], [9, 6, 35], [11, 6, 35]], depth: 1}
  const control = {id: 1, kind: 'signal', at: [0, 51], mast: true, direction: [0, 1]}
  const lead = {id: 'near', roads: [roads[0]], lanes: [lanes[0]], sidewalks: [sidewalk, trail],
    controls: [control], doors: [door], water: [water]}
  const follow = {id: 'far', roads, lanes, sidewalks: [sidewalk], controls: [control], doors: [door], water: [water]}
  const tiles = new Map([['near', {data: lead}]])
  return {tiles, lead, follow, roads, lanes}
}

test('replica graph follows exported one-way successors and preserves seam identities', () => {
  const {tiles, follow} = fixtures(), graph = new RoadGraph({replica: true}), rng = new Rng(1)
  const routes = new PursuitRoutes(graph)
  assert.equal(graph.nearest(0, 24, rng), undefined)
  assert.equal(graph.syncReplica(tiles), true)
  const [approach] = graph.lanes
  assert.equal(graph.syncReplica(tiles), false)
  assert.equal(approach.reverse, undefined)
  assert.equal(graph.hasNext(approach), false)
  assert.equal(graph.next(approach, rng, true), undefined)
  assert.deepEqual(lanePose(approach, 19, 4), {x: -2, z: 19, yaw: 0})
  assert.equal(routes.route(-2, 32, 0, -2, 10), null)
  tiles.set('far', {data: follow})
  assert.equal(graph.syncReplica(tiles), true)
  assert.equal(graph.lanes.length, 2)
  assert.equal(graph.lanes[0], approach)
  assert.equal(graph.next(approach, rng, true), graph.lanes[1])
  assert.deepEqual(routes.route(-2, 29, 0, 21, 54), {x: -2, z: 40})
  tiles.delete('near')
  graph.syncReplica(tiles)
  assert.equal(graph.lanes[0], approach)
  tiles.clear()
  graph.syncReplica(tiles)
  assert.equal(approach.replica.resident, false)
  assert.equal(routes.route(-2, 29, 0, 21, 54), null)
})

test('replica active routing keeps its neighborhood during small movements and moves when focus changes', () => {
  const {tiles, follow, lanes, roads} = fixtures(), graph = new RoadGraph({replica: true})
  const shift = ([x, z]) => [x + 1200, z]
  tiles.set('far', {data: {...follow, roads: roads.map(road => ({...road, id: road.id + 10, a: shift(road.a), b: shift(road.b)})),
    lanes: lanes.map(lane => ({...lane, id: lane.id + 10, road: lane.road + 10, a: shift(lane.a), b: shift(lane.b),
      next: lane.next.map(id => id + 10)}))}})
  graph.syncReplica(tiles, {x: 0, z: 10})
  assert.equal(graph.lanes.length, 1)
  const [initial] = graph.lanes
  assert.equal(graph.syncReplica(tiles, {x: 35, z: 40}), false)
  assert.equal(graph.syncReplica(tiles, {x: 1200, z: 10}), true)
  assert.equal(initial.replica.resident, false)
  assert.equal(graph.lanes.length, 2)
  assert.equal(graph.lanes[0].x, 1198)
})

test('replica observations use real speed limits, signals and walking surfaces', () => {
  const {tiles} = fixtures(), graph = new RoadGraph({replica: true}), rng = new Rng(5)
  graph.syncReplica(tiles)
  for (let i = 0; i < 4; i++) {
    const point = graph.nearest(8, 7, rng, true)
    assert.equal(lanePose(point.lane, point.s, 0).x, 8)
    assert.ok(point.lane.reverse)
  }
  assert.deepEqual(graph.replicaRoadObservation(8, 8, 0, 0), {surface: 'sidewalk', signal: undefined, spillover: false})
  assert.equal(graph.replicaRoadObservation(15, 8, 0, 0).surface, 'park')
  const light = graph.replicaRoadObservation(-2, 45, 0, 9)
  assert.equal(light.surface, 'road')
  assert.equal(light.roadLimit, 12)
  assert.equal(light.signal.red, true)
  assert.equal(graph.replicaRoadObservation(-2, 45, 0, 1).signal.red, false)
  assert.equal(graph.replicaRoadObservation(-2, 45, Math.PI, 9).signal, undefined)
})

test('replica pedestrians wait for local navigation and start at the provided walkable height', () => {
  const graph = new RoadGraph({replica: true}), peds = new Peds(graph)
  peds.setReplicaSupport(() => 7)
  for (let i = 0; i < 18; i++) peds.update(.05, 0, 20, 0)
  assert.equal(peds.list.filter(ped => ped.active).length, 0)
  graph.syncReplica(fixtures().tiles)
  for (let i = 0; i < 30; i++) peds.update(.05, 0, 20, 0, {canMove: () => true})
  const walking = peds.list.filter(ped => ped.active)
  assert.ok(walking.length > 0)
  assert.ok(walking.every(ped => ped.y === 7 && (ped.x === 8 || ped.x === 15)))
})

test('replica traffic reuses support for the accepted endpoint and resamples a clipped move', () => {
  const {tiles, follow} = fixtures(), graph = new RoadGraph({replica: true})
  tiles.set('far', {data: follow})
  graph.syncReplica(tiles)
  const traffic = new Traffic(graph), car = traffic.cars[0]
  for (const other of traffic.cars.slice(1, 12)) other.occupied = true
  traffic.cars[12].place('Courier', 100, 100, 0)
  traffic.cars[13].place('Bike', 100, 100, 0)
  const rays = []
  const surface = z => 7 + z * .01
  traffic.setReplicaSupport((x, z) => { rays.push([x, z]); return surface(z) })
  traffic.stage(0, graph.lanes[0], 12)
  car.bodyHeight = surface(car.z)
  let factor = 1, guarded
  traffic.setMotionGuard((vehicle, x, z, toX, toZ, _toYaw, support, ceiling) => {
    assert.equal(vehicle, car)
    assert.equal(support,surface(toZ))
    assert.equal(ceiling,car.bodyHeight+.65)
    guarded = [toX, toZ]
    return factor
  })
  traffic.update(1 / 60, 0, 12, 1)
  assert.deepEqual(rays, [guarded])
  assert.equal(car.bodyHeight, surface(car.z))

  rays.length = 0
  factor = .5
  traffic.update(1 / 60, 0, 12, 1)
  assert.deepEqual(rays, [guarded, [car.x, car.z]])
  assert.notDeepEqual(guarded, [car.x, car.z])
  assert.equal(car.bodyHeight, surface(car.z))
})

test('stealing a replica plane or patrol remains a game action and never hands a driven car to Wanted', () => {
  const traffic = new Traffic(new RoadGraph({replica: true})), wanted = new Wanted(traffic.cars, new SpatialHash([]))
  wanted.prepareResponseSlots()
  const plane = new Vehicle(2000).place('Plane', 50, 100, 0)
  traffic.cars.push(plane)
  assert.equal(traffic.approach(50, 102).label, 'Take plane')
  assert.equal(traffic.takeSeat(plane, 50, 102, 0).stolenValue, 160)
  assert.equal(traffic.approach(50, 102).label, 'Board plane')
  const cruiser = wanted.units[0].car.place('Patrol', 0, 0, 0)
  cruiser.police = true
  assert.equal(traffic.approach(0, 1, false), null)
  assert.ok(traffic.takeSeat(cruiser, 0, 1, 0).stolenValue > 0)
  assert.equal(wanted.releasePatrol(cruiser), true)
  assert.equal(cruiser.police, false)
  assert.notEqual(wanted.units[0].car, cruiser)
  assert.equal(wanted.units.length, 6)
  wanted.set(0)
  assert.equal(cruiser.active, true)
})

test('replica atlas and radar keep world coordinates and deduplicate seam navigation', () => {
  const {tiles, follow} = fixtures()
  const bounds = {minX: -100, minZ: -60, maxX: 240, maxZ: 82}
  const manifest = {tiles: [{id: 'near', bounds: [-100, 3, -60, 20, 9, 60]}, {id: 'far', bounds: [20, 1, -60, 240, 9, 82]}],
    landmarks: [{id: 10, name: 'Town Library', point: [40, 9, 50]}]}
  const map = new ReplicaMapView(manifest, () => tiles)
  assert.deepEqual(map.bounds, bounds)
  assert.equal(map.revision, 1)
  assert.equal(map.roads(bounds).length, 2)
  tiles.set('far', {data: follow})
  assert.equal(map.revision, 2)
  assert.equal(map.roads(bounds).length, 3)
  assert.equal(map.water(bounds).length, 1)
  assert.deepEqual(map.places(bounds), [{name: 'Town Library', x: 40, z: 50}, {name: 'Sample Shop', x: 10, z: 22, shop: true}])
  tiles.delete('near')
  assert.equal(map.revision, 3)
  assert.equal(map.roads({minX: -100, minZ: -60, maxX: 10, maxZ: 60}).length, 0)
  const bytes = new ArrayBuffer(13), view = new DataView(bytes)
  view.setUint32(0, 0x31544142, true)
  view.setUint8(4, 2)
  ;[-150, 7, -12, 80].forEach((coord, i) => view.setInt16(5 + i * 2, coord, true))
  assert.deepEqual(decodeReplicaAtlas(bytes), [{kind: 'highway', a: {x: -150, z: 7}, b: {x: -12, z: 80}}])
  assert.throws(() => decodeReplicaAtlas(new ArrayBuffer(12)), /Invalid Bentonville field-map overview/)
})
