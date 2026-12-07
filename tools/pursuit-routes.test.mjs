import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {PursuitRoutes} from './src/world/pursuitRoutes';
      export {RoadGraph,lanePose} from './src/world/roadGraph';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {PursuitRoutes, RoadGraph, lanePose} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

function blockGraph(additions = []) {
  const points = {a: {x: 0, z: 0}, b: {x: 0, z: 40}, c: {x: 40, z: 40},
    d: {x: 40, z: 0}, e: {x: 40, z: 86}}
  const lanes = []
  const connect = (from, to, line = null) => {
    const a = points[from], b = points[to], len = Math.hypot(b.x - a.x, b.z - a.z)
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len
    const defaults = {len, width: 9, limit: 12, highway: false, closed: false, routable: true}
    const next = {...defaults, ...a, from, to, dx, dz, line}
    const reverse = {...defaults, ...b, from: to, to: from, dx: -dx, dz: -dz, line: line?.slice().reverse() ?? null}
    next.reverse = reverse
    reverse.reverse = next
    lanes.push(next, reverse)
    return next
  }
  connect('a', 'b', additions.length ? [points.a, ...additions, points.b] : null)
  const closure = connect('b', 'c')
  connect('a', 'd')
  connect('d', 'c')
  connect('c', 'e')
  for (const l of lanes) l.end = lanes.filter(candidate => candidate.from === l.to)
  return {lanes, closure}
}

test('car follows the road into a corner and turns only within the intersection', () => {
  const graph = blockGraph(), routes = new PursuitRoutes(graph)
  const ahead = routes.route(-2, 24, 0, 40, 65)
  assert.ok(ahead.z > 30 && ahead.z < 40 && ahead.x < 0, JSON.stringify(ahead))
  const turn = routes.route(-.4, 38.5, 0, 40, 65)
  assert.ok(turn.x > 4 && turn.x < 7 && turn.z >= 40, JSON.stringify(turn))
})

test('closures reroute around the block and an officer in a closed lane never receives a waypoint inside it', () => {
  const graph = blockGraph(), routes = new PursuitRoutes(graph)
  assert.ok(routes.route(-2, 24, 0, 40, 65).z > 24)
  graph.closure.closed = graph.closure.reverse.closed = true
  const open = routes.route(-2, 24, 0, 40, 65)
  assert.ok(open.z < 24, JSON.stringify(open))
  assert.equal(routes.route(20, 40, Math.PI / 2, 40, 65), null)
})

test('waypoints use the curved registered lane rather than the chord through its inside', () => {
  const graph = blockGraph([{x: -9, z: 11}, {x: -9, z: 29}])
  const routes = new PursuitRoutes(graph)
  const next = routes.route(-10.95, 12, 0, -9, 28)
  assert.ok(next.z >= 22.5 && next.z <= 23.5 && next.x < -10, JSON.stringify(next))
  assert.equal(routes.route(-10.95, 12, 0, 1500, 1000), null)
})

test('fixed-geometry clearance permits a shorter approach and rejects a fully obstructed one', () => {
  const graph = blockGraph(), tried = []
  const routes = new PursuitRoutes(graph, (x, z, endX, endZ, yaw, width) => {
    tried.push({x, z, endX, endZ, yaw, width})
    return Math.hypot(endX - x, endZ - z) < 5
  })
  const next = routes.route(-2.07, 12, 0, 40, 65)
  assert.ok(Math.abs(next.z - 16) < .001)
  assert.equal(tried.length, 2)
  assert.ok(tried.every(point => point.width === undefined))
  assert.equal(new PursuitRoutes(graph, () => false).route(-2, 24, 0, 40, 65), null)
})

test('interchange roadblocks fit an open authored ramp and leave its junctions clear', () => {
  const graph = new RoadGraph(), routes = new PursuitRoutes(graph)
  const ramp = graph.lanes.find(lane => lane.from === '-1552:540' && lane.to === '-1680:680')
  const driver = lanePose(ramp, 40, 0)
  const site = routes.roadblock(driver.x, driver.z, driver.yaw)
  assert.ok(site)
  const along = (site.x - ramp.x) * ramp.dx + (site.z - ramp.z) * ramp.dz
  const expected = lanePose(ramp, along, 0)
  assert.ok(Math.hypot(site.x - expected.x, site.z - expected.z) < .01)
  assert.ok(along >= 50 && along <= ramp.len - 10)
  assert.ok(site.width > 5 && site.width < ramp.width)
  graph.setClosed([`${ramp.from}>${ramp.to}`])
  assert.notDeepEqual(routes.roadblock(driver.x, driver.z, driver.yaw), site)
  assert.equal(new PursuitRoutes(graph, () => false).roadblock(driver.x, driver.z, driver.yaw), null)
})

test('the museum approach uses its street and stays out of the pedestrian bridge and paths', () => {
  const graph = new RoadGraph(), routes = new PursuitRoutes(graph)
  const approach = graph.lanes.find(lane => lane.from === '375:-539' && lane.to === '428:-594')
  const driver = lanePose(approach, 14, 0)
  const site = routes.roadblock(driver.x, driver.z, driver.yaw)
  assert.ok(site)
  const along = (site.x - approach.x) * approach.dx + (site.z - approach.z) * approach.dz
  const laneCenter = lanePose(approach, along, 0)
  assert.ok(Math.hypot(site.x - laneCenter.x, site.z - laneCenter.z) < .01)
  assert.ok(along >= 34 && along <= approach.len - 10)
  assert.ok(site.width < approach.width)
})
