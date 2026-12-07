import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/systems/regionalWater';
      export * from './src/systems/waterBodies';
      export * from './src/world/swimmerPose';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const {RegionalWater, drawSwimmer, northLake, northLakeDock, northLakeLaunch, waterBedObstacles,
  waterBodies, waterMargin, wetSwimAppearance} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const still = {forward: 0, side: 0, vertical: 0}
const ticks = (water, seconds, controls = still, yaw = 0) => {
  for (let i = 0; i < 60 * seconds; i++) {
    const exit = water.step(1 / 60, controls, yaw)
    if (exit) return exit
  }
}

test('walking in from a natural bank gives way to swimming and a dry exit nearby', () => {
  const water = new RegionalWater()
  const x = northLake.x + northLake.radiusX - .13
  assert.ok(water.enterShore(x, northLake.z, Math.PI / 2))
  assert.equal(water.bodyId, 'northLake')
  assert.equal(water.exitKind, 'shore')
  assert.equal(water.wetness, 1)
  const dry = ticks(water, 2, {...still, forward: 1}, Math.PI / 2)
  assert.ok(dry.x > northLake.x + northLake.radiusX)
  assert.ok(Math.hypot(dry.x - x, dry.z - northLake.z) < 2)
  assert.equal(water.mode, null)
  water.dry(15)
  assert.equal(water.wetness, .5)
  water.dry(15)
  assert.equal(water.wetness, 0)
})

test('a held dive surfaces safely and releases only after breathing and letting go', () => {
  const water = new RegionalWater()
  assert.ok(water.enterShore(northLake.x, northLake.z, Math.PI))
  ticks(water, 6, {...still, vertical: -1})
  assert.ok(water.submerged && water.depth > 4)
  assert.ok(water.breath > 0 && water.breath < 1)
  ticks(water, 16, {...still, vertical: -1})
  assert.equal(water.submerged, false)
  assert.equal(water.resurfacing, true)
  assert.equal(water.pose.y, northLake.surface)
  ticks(water, 2)
  assert.equal(water.resurfacing, false)
  assert.equal(water.breath, 1)
})

test('the Commons edge contains swimmers and a ladder climbs onto the same room deck', () => {
  const water = new RegionalWater()
  const pool = waterBodies.commonsPool
  assert.equal(water.enterShore(7057.5, 6199.1, 0), false)
  assert.ok(water.enterShore(7057.5, 6199.1, 0, 'commons'))
  assert.equal(ticks(water, 2, {...still, forward: 1}), undefined)
  assert.ok(waterMargin(pool, water.pose.x, water.pose.z) >= .279)
  assert.equal(water.exitKind, null)
  water.leave()
  assert.ok(water.enterShore(7063.22, 6186.8, Math.PI / 2, 'commons'))
  assert.equal(water.exitKind, 'ladder')
  assert.equal(water.leave(true), null)
  ticks(water, .2)
  assert.ok(water.climbProgress > 0 && water.climbProgress < 1)
  const deck = ticks(water, 1)
  assert.deepEqual(deck, pool.exits[0])
  assert.ok(waterMargin(pool, deck.x, deck.z) < 0)
  assert.equal(water.mode, null)
})

test('the lake dock ladder raises the swimmer before boarding from its water side', () => {
  const water = new RegionalWater()
  const [ladder] = waterBodies.northLake.ladders
  const {rungs, exit} = ladder
  const westEdge = northLakeDock.x - northLakeDock.w / 2
  const clearDeck = (x, z) => x === exit.x && z === exit.z
  assert.ok(water.enterShore(rungs.x - 1, rungs.z, exit.yaw))
  assert.equal(water.exitKind, 'ladder')
  assert.equal(water.leave(true, clearDeck), null)
  const from = {...water.pose}
  ticks(water, .4, still, exit.yaw)
  assert.ok(water.pose.y > northLakeDock.top)
  assert.ok(water.pose.x > from.x && water.pose.x <= westEdge)
  for (let frame = 0; frame < 16; frame++) {
    water.step(1 / 60, still, exit.yaw)
    if (water.pose.x <= westEdge) continue
    assert.ok(water.pose.y >= northLakeDock.top + .30, 'clears the wet edge before stepping over the deck')
  }
  assert.deepEqual(ticks(water, .2, still, exit.yaw), exit)
  assert.equal(water.mode, null)
  assert.equal(water.wetness, 1)

  assert.ok(water.enterShore(rungs.x + 1, rungs.z, -exit.yaw))
  assert.equal(water.exitKind, null)
  water.leave()
  assert.ok(water.enterShore(rungs.x - 1, rungs.z, exit.yaw))
  const bank = water.safeExit
  assert.deepEqual(water.leave(true, () => false), bank)

  assert.ok(water.enter('swim', northLakeLaunch.x, northLakeLaunch.z))
  assert.deepEqual(water.leave(true), northLakeLaunch)
})

test('submerged lake obstacles block movement around the rock but can be swum over', () => {
  const water = new RegionalWater()
  assert.ok(water.enter('scuba', northLakeLaunch.x, northLakeLaunch.z))
  const rock = waterBedObstacles.northLake[0]
  Object.assign(water.pose, {x: rock.x + rock.w / 2 + .85, z: rock.z, y: rock.top - .17})
  ticks(water, 2, {...still, side: -1})
  assert.ok(water.pose.x >= rock.x + rock.w / 2 + .27)
  ticks(water, 3, {...still, vertical: 1})
  ticks(water, 2, {...still, side: -1})
  assert.ok(water.pose.x < rock.x)
})

test('indoor and outdoor swimming use animated clothed actor parts and leave the selected fit intact', () => {
  const look = {variant: 0, jacket: 0xc57236, trousers: 0x333f42, trim: 0xa95a34,
    cap: 0x31565a, pack: 0x31494b, sleeves: 0x684c39, hairStyle: 'short', hair: 0x493529,
    skin: 0xb98260, height: .98, bodyWidth: .94}
  assert.equal(wetSwimAppearance(look, 0), look)
  const soaked = wetSwimAppearance(look, 1)
  assert.ok(soaked.jacket < look.jacket && soaked.trousers < look.trousers && soaked.sleeves < look.sleeves)
  assert.equal(soaked.skin, look.skin)
  assert.equal(soaked.bodyWidth, look.bodyWidth)
  assert.equal(soaked.hair, look.hair)

  const water = new RegionalWater()
  assert.ok(water.enter('swim', northLakeLaunch.x, northLakeLaunch.z))
  const sample = time => {
    const parts = []
    drawSwimmer({remaining: () => 150, at: () => {}, part: (...args) => parts.push(args),
      segment: (...args) => parts.push(args)}, water, look, time, 1)
    return parts
  }
  const atRest = sample(0)
  ticks(water, 1)
  assert.equal(water.pose.speed, 0)
  assert.equal(sample(1).length, atRest.length)
  assert.notDeepEqual(sample(1), atRest)
  ticks(water, 2, {...still, forward: 1}, Math.PI)
  assert.ok(water.pose.speed > 2)
  assert.notDeepEqual(sample(3), atRest)
  water.leave()
  assert.ok(water.enterShore(7057.5, 6198.9, Math.PI, 'commons'))
  assert.equal(sample(0).length, atRest.length)
  ticks(water, 1)
  assert.notDeepEqual(sample(1), atRest)
})
