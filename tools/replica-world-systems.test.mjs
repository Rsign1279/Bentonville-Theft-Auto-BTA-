import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = new URL('..', import.meta.url)
const staged = existsSync(new URL('public/replica/v1/manifest.json', root))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {SpatialHash} from './src/core/spatial';
      export {RoadGraph} from './src/world/roadGraph';
      export {Peds} from './src/systems/peds';
      export {Traffic} from './src/systems/traffic';
      export {Wanted} from './src/systems/wanted';
      export {PursuitReports} from './src/systems/pursuitReports';
      export {ORIGINAL_PURSUIT_EXTENT,REPLICA_PURSUIT_EXTENT,setPursuitExtent,insidePursuitExtent} from './src/systems/pursuitExtent';`,
    resolveDir: fileURLToPath(root),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {SpatialHash, RoadGraph, Traffic, Peds, Wanted, PursuitReports, ORIGINAL_PURSUIT_EXTENT, REPLICA_PURSUIT_EXTENT,
  setPursuitExtent, insidePursuitExtent} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

test.afterEach(() => setPursuitExtent(ORIGINAL_PURSUIT_EXTENT))

test('the replica pursuit extent covers the whole archive and the original keeps its square', () => {
  assert.equal(insidePursuitExtent(3257, -2192, REPLICA_PURSUIT_EXTENT), true)
  assert.equal(insidePursuitExtent(-1042, 5410, REPLICA_PURSUIT_EXTENT), true)
  assert.equal(insidePursuitExtent(-10100, 11900, REPLICA_PURSUIT_EXTENT), true)
  assert.equal(insidePursuitExtent(9e4, 0, REPLICA_PURSUIT_EXTENT), false)
  assert.equal(insidePursuitExtent(NaN, 0, REPLICA_PURSUIT_EXTENT), false)
  assert.equal(insidePursuitExtent(-1042, 5410, ORIGINAL_PURSUIT_EXTENT), false)
  assert.equal(insidePursuitExtent(-120, 82, ORIGINAL_PURSUIT_EXTENT), true)
})

test('a witness call made far from the Square is kept in replica mode and dropped in the original', () => {
  const point = {x: -1042, z: 5410, yaw: 1, speed: 4}
  const journal = {version: 1, pending: [{witness: 'walker-3', point, heat: 1, remaining: 1}]}
  setPursuitExtent(ORIGINAL_PURSUIT_EXTENT)
  const original = new PursuitReports()
  original.load(journal, 0)
  assert.equal(original.save(0).pending.length, 0)
  setPursuitExtent(REPLICA_PURSUIT_EXTENT)
  const replica = new PursuitReports()
  replica.load(journal, 0)
  assert.deepEqual(replica.save(0).pending.map(call => call.point), [point])
})

test('a saved pursuit far from the Square restores its last known position in replica mode', () => {
  const save = {lastKnown: {x: 3257, z: -2192, yaw: .5, speed: 6, riding: true}, clearTime: 2}
  const restore = () => {
    const wanted = new Wanted(new Traffic(new RoadGraph()).cars, new SpatialHash([]))
    wanted.loadPursuit(2, save, {x: 0, z: 0})
    return wanted
  }
  setPursuitExtent(REPLICA_PURSUIT_EXTENT)
  assert.equal(restore().lastKnown?.x, 3257)
  setPursuitExtent(ORIGINAL_PURSUIT_EXTENT)
  assert.notEqual(restore().lastKnown?.x, 3257)
})

test('a tackled replica walker is knocked down, dazed, rises and walks on unhurt at the same height', () => {
  const graph = new RoadGraph({replica: true}), peds = new Peds(graph)
  const surface = 7
  peds.setReplicaSupport(() => surface)
  const sidewalk = {id: 1, way: 10, kind: 'sidewalk', width: 2.5, a: [8, 0], b: [8, 52]}
  const road = {id: 1, way: 1, a: [0, 0], b: [0, 52], kind: 'primary', name: 'Town Street', width: 10, oneWay: true, limit: 12}
  graph.syncReplica(new Map([['near', {data: {id: 'near', roads: [road], lanes: [{id: 1, road: 1, reverse: false, index: 0, a: [-2, 0], b: [-2, 52], next: []}],
    sidewalks: [sidewalk], controls: [], doors: [], water: []}}]]))
  const options = {canMove: () => true, vehicles: []}
  for (let i = 0; i < 60; i++) peds.update(.05, 0, 20, 0, options)
  const walker = peds.list.find(ped => ped.active)
  assert.ok(walker, 'a replica walker is on the navigation graph')
  const actor = {x: walker.x - Math.sin(1.2), z: walker.z - Math.cos(1.2), yaw: 1.2}
  const hit = peds.strike(actor, 'shove', () => true, () => false)
  assert.equal(hit?.ped, walker)
  assert.ok(walker.stun > 0)
  let fell = 0, dizzy = false
  for (let i = 0; i < 40; i++) {
    peds.update(.05, 0, 20, 0, options)
    fell = Math.max(fell, walker.streetFall)
    dizzy ||= walker.streetDizzy
  }
  assert.ok(fell > .9, 'the walker goes fully down')
  assert.ok(dizzy, 'the walker is dazed on the ground')
  for (let i = 0; i < 200; i++) peds.update(.05, 0, 20, 0, options)
  assert.equal(walker.streetFall, 0)
  assert.equal(walker.streetDizzy, false)
  assert.equal(walker.stun, 0)
  assert.equal(walker.y, surface)
  assert.ok(Number.isFinite(walker.x) && Number.isFinite(walker.z))
})

test('the staged replica archive lies inside the replica pursuit extent', {skip: !staged}, async () => {
  const {readFile} = await import('node:fs/promises')
  const manifest = JSON.parse(await readFile(new URL('public/replica/v1/manifest.json', root), 'utf8'))
  for (const tile of manifest.tiles) {
    const [x0, , z0, x1, , z1] = tile.bounds
    for (const [x, z] of [[x0, z0], [x1, z1]]) assert.ok(insidePursuitExtent(x, z, REPLICA_PURSUIT_EXTENT), tile.id)
  }
  for (const spawn of manifest.spawns) assert.ok(insidePursuitExtent(spawn.at[0], spawn.at[1], REPLICA_PURSUIT_EXTENT), spawn.id)
})
