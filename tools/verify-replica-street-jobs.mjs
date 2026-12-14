import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import RAPIER from '@dimforge/rapier3d-compat'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {decodeCollision} from './src/world/BentonvilleStream';
      export {WorldMotion} from './src/world/worldMotion';
      export {RoadGraph} from './src/world/roadGraph';
      export {PursuitRoutes} from './src/world/pursuitRoutes';
      export {ReplicaSafeAreas} from './src/world/replicaSafeAreas';
      export {REPLICA_STREET_JOBS} from './src/world/replicaStreetJobs';
      export {StreetJobs,streetJobs} from './src/systems/streetJobs';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{name: 'shared-library', setup(bundler) {
    bundler.onResolve({filter: /^@dimforge\/rapier3d-compat$/}, ({path}) => ({path: import.meta.resolve(path), external: true}))
  }}],
})
const {decodeCollision, WorldMotion, RoadGraph, PursuitRoutes, ReplicaSafeAreas, REPLICA_STREET_JOBS, StreetJobs, streetJobs} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const root = new URL('../public/replica/v1/', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'))
const points = REPLICA_STREET_JOBS.flatMap(job => job.stages.flatMap(stage => stage.kind === 'escape' ? [] : [stage.point]))
const tiles = manifest.tiles.filter(({bounds: [minX, , minZ, maxX, , maxZ]}) => points.some(({x, z}) =>
  x >= minX - 110 && x <= maxX + 110 && z >= minZ - 110 && z <= maxZ + 110))
const navigation = new Map(), surfaces = new Set()

await RAPIER.init()
const world = new RAPIER.World({x: 0, y: -9.81, z: 0})
try {
  for (const tile of tiles) {
    const data = JSON.parse(await readFile(new URL(tile.data, root), 'utf8'))
    const bytes = await readFile(new URL(tile.collision, root))
    navigation.set(tile.id, {data})
    const meshes = decodeCollision(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), tile.ranges)
    for (const [kind, {points, faces}] of meshes) {
      const c = world.createCollider(RAPIER.ColliderDesc.trimesh(points, faces,
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES))
      if (kind === 'terrain' || kind === 'roads') surfaces.add(c.handle)
    }
  }
  world.step()
  const support = (x, z) => {
    const ray = new RAPIER.Ray({x, y: 200, z}, {x: 0, y: -1, z: 0})
    const hit = world.castRay(ray, 500, false, undefined, undefined, undefined, undefined, c => surfaces.has(c.handle))
    assert.ok(hit, `No streamed support at ${x}, ${z}`)
    return 200 - hit.timeOfImpact
  }
  const safe = new ReplicaSafeAreas({manifest, waterAt: () => undefined})
  const motion = new WorldMotion(world), graph = new RoadGraph({replica: true})
  graph.syncReplica(navigation)
  const routes = new PursuitRoutes(graph)
  const jobs = new StreetJobs(REPLICA_STREET_JOBS), legacy = new StreetJobs()
  assert.deepEqual(jobs.view().rows.map(({id, payout}) => [id, payout]), legacy.view().rows.map(({id, payout}) => [id, payout]))
  let checked = 0
  for (const job of REPLICA_STREET_JOBS) {
    assert.ok(jobs.start(job.id))
    assert.notDeepEqual(jobs.active.target, streetJobs.find(candidate => candidate.id === job.id).stages[0].point)
    let previous, routeYaw = 0
    for (const stage of job.stages) {
      if (stage.kind === 'escape') continue
      const {x, z} = stage.point, y = support(x, z)
      assert.ok(safe.streetAllowed(x, z), `${job.id}: ${stage.point.name} is on protected property`)
      if (stage.ride === 'foot') {
        assert.ok(motion.canStand(x, y, z), `${job.id}: ${stage.point.name} intersects a fixed obstacle`)
      } else if (stage.kind === 'claim') {
        assert.ok(job.assignment, `${job.id}: a claim must name an assignment`)
        previous = stage.point
      } else {
        const forward = graph.replicaRoadsWithin(x, z, 10)
        assert.equal(graph.replicaRoadObservation(x, z, routeYaw, 0).surface, 'road', `${job.id}: ${stage.point.name} is outside the road`)
        assert.ok([...forward].some(lane => motion.canPark(stage.ride === 'bike' ? 'Bike' : job.assignment?.kind ?? 'Courier',
          x, y, z, Math.atan2(lane.dx, lane.dz))), `${job.id}: ${stage.point.name} does not have a clear vehicle approach`)
        if (previous) {
          routeYaw = Math.atan2(x - previous.x, z - previous.z)
          assert.ok(routes.route(previous.x, previous.z, routeYaw, x, z), `${job.id}: ${stage.point.name} lacks a directed route`)
        }
        previous = stage.point
      }
      checked++
    }
    if (job.assignment) {
      const {point: {x, z}, kind, yaw} = job.assignment
      assert.ok(motion.canPark(kind, x, support(x, z), z, yaw), `${job.id}: the parked ${kind} overlaps fixed geometry`)
    }
    const restored = new StreetJobs(REPLICA_STREET_JOBS)
    restored.load(jobs.save())
    assert.deepEqual(restored.active, jobs.active, `${job.id}: restoring the job changes its map placement`)
    jobs.cancel()
  }
  console.log(`PASS ${REPLICA_STREET_JOBS.length} replica side jobs · ${checked} surveyed checkpoints · assignments, collision clearance, directed routes, and save restore`)
} finally {
  world.free()
}
