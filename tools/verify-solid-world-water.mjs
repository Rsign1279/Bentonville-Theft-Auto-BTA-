import assert from 'node:assert/strict'
import {mkdir, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {launch, observe, start, url} from './browser.mjs'

const layout = {
  courthouse: {id: 'courthouse-wall', kind: 'wall', x: 82, z: 47, yaw: Math.PI, stopDistance: 19.05},
  districtPole: {id: 'home-office-sign-pole', kind: 'wall', x: -689.9, z: 381, yaw: Math.PI / 2, stopDistance: 13.905},
  eastEdge: {id: 'east-world-edge', kind: 'wall', x: 1966, z: 1211, yaw: Math.PI / 2, stopDistance: 14},
  parkedCourier: {id: 'parked-courier', kind: 'traffic', x: 175, z: -280, yaw: Math.PI,
    stopDistance: 15.83, parked: {x: 175, z: -298}},
  lakeLaunch: {x: -416, z: -1314, yaw: Math.PI},
  openShore: {x: -392, z: -1310, yaw: Math.PI},
}
const report = {url, checks: [], collisions: [], water: {}}
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/solid-world-water')
await mkdir(output, {recursive: true})
const browser = await launch(process.env.VERIFY_RENDERER || 'swiftshader')

function passed(description) {
  report.checks.push(description)
  console.log(`PASS ${description}`)
}

const separation = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const projection = (point, origin) =>
  (point.x - origin.x) * Math.sin(origin.yaw) + (point.z - origin.z) * Math.cos(origin.yaw)

async function hold(page, keys, action) {
  for (const key of keys) await page.keyboard.down(key)
  try {
    return await action()
  } finally {
    for (const key of keys.toReversed()) await page.keyboard.up(key)
  }
}

function snapshot(page) {
  return page.evaluate(() => window.__game.waterProof())
}

function clock(page) {
  return page.evaluate(() => window.__game.clock())
}

function elapsed(page, seconds, from) {
  return page.waitForFunction(({seconds, from}) => window.__game.clock() - from >= seconds, {seconds, from}, {timeout: 45000})
}

function waterMode(page, mode) {
  return page.waitForFunction(mode => window.__game.waterProof().mode === mode, mode, {timeout: 25000})
}

async function coldState(page, point) {
  await page.evaluate(point => {
    window.__game.reset()
    if (point) window.__game.travel(point.x, point.z, point.yaw)
  }, point)
}

async function driveInto(page, fixture) {
  assert.ok(fixture.id && [fixture.x, fixture.z, fixture.yaw, fixture.stopDistance].every(Number.isFinite) &&
    fixture.stopDistance > 3, 'Every driving fixture specifies a physical approach and target distance')
  assert.ok(['wall', 'grade', 'boundary', 'traffic'].includes(fixture.kind), `Unknown fixture kind: ${fixture.kind}`)
  // The hook arranges only a clear approach and initial speed, then uses the live
  // fixed-step driving, Rapier bodies, impulses and keyboard input unchanged.
  await coldState(page)
  const samples = await hold(page, ['KeyW'], () => page.evaluate(fixture => new Promise((done, fail) => {
    const game = window.__game
    // Clear unrelated traffic for this crash fixture. The parked-car case adds
    // a live target before both bodies are handed to the same driving code.
    game.isolateCollisionFixture()
    if (fixture.parked) game.drive(fixture.parked.x, fixture.parked.z, fixture.yaw, 0)
    game.drive(fixture.x, fixture.z, fixture.yaw, fixture.speed ?? 38)
    const poses = []
    const initialTime = game.clock()
    const timeout = setTimeout(() => fail(new Error(`Timed out while driving toward ${fixture.id}`)), 45000)
    function sample() {
      const {x, z, speed, yaw, health, inVehicle, vehicle, damage, simulationSeconds, screen} = game.debug()
      const {impact, impactCount} = window.__padProof()
      const vehicleY = fixture.kind === 'grade' ? game.solidProof().vehicleY : undefined
      if (poses.at(-1)?.simulationSeconds !== simulationSeconds) {
        poses.push({x, z, speed, yaw, health, inVehicle, vehicle, damage, simulationSeconds, screen,
          impact, impactCount, vehicleY})
      }
      if (game.clock() - initialTime >= (fixture.seconds ?? 1.6)) {
        clearTimeout(timeout)
        done(poses)
      } else {
        requestAnimationFrame(sample)
      }
    }
    sample()
  }), fixture))

  const [entry] = samples
  assert.ok(samples.length >= 12, `${fixture.id} yielded enough physical samples`)
  assert.ok(separation(entry, fixture) < .06, `${fixture.id} starts at the intended approach point`)
  assert.ok(entry.speed >= 30, `${fixture.id} approaches at vehicle speed (${entry.speed})`)
  assert.ok(samples.every(pose => pose.inVehicle && pose.vehicle === 'Courier' && pose.screen === 'playing' &&
    [pose.x, pose.z, pose.speed, pose.yaw, pose.health].every(Number.isFinite) && pose.health > 0),
  `${fixture.id} keeps a live driver and a finite vehicle pose`)

  const furthest = Math.max(...samples.map(pose => projection(pose, fixture)))
  const minimumSpeed = Math.min(...samples.map(pose => Math.abs(pose.speed)))
  const strongest = samples.filter(pose => pose.impactCount > entry.impactCount && pose.impact)
    .map(pose => pose.impact).sort((a, b) => b.strength - a.strength)[0]
  const diagnostics = {id: fixture.id, approachSpeed: entry.speed, furthest,
    stopDistance: fixture.stopDistance, minimumSpeed, impact: strongest, frames: samples.length}
  report.collisions.push(diagnostics)

  if (fixture.kind === 'grade') {
    assert.ok(samples.every(pose => Number.isFinite(pose.vehicleY)), `${fixture.id} reports finite suspension elevation`)
    diagnostics.rise = Math.max(...samples.map(pose => pose.vehicleY)) - entry.vehicleY
    assert.ok(furthest >= fixture.stopDistance, `${fixture.id} drives into the graded surface`)
    assert.ok(diagnostics.rise >= fixture.minRise, `${fixture.id} follows the physical slope (${diagnostics.rise} m)`)
    passed(`${fixture.id} lifts the Courier along the grade`)
    return
  }

  const gap = fixture.approachGap ?? (fixture.kind === 'boundary' ? 1.1 : 3.1)
  assert.ok(furthest >= fixture.stopDistance - gap, `${fixture.id} reaches the target face (${furthest} m)`)
  const keepClear = fixture.kind === 'boundary' ? 0 : 1.4
  assert.ok(furthest <= fixture.stopDistance - keepClear + .06,
    `${fixture.id} keeps the vehicle center clear of its face (${furthest} m)`)
  assert.ok(minimumSpeed < entry.speed * .5, `${fixture.id} interrupts the high-speed approach (${minimumSpeed} m/s)`)
  if (fixture.kind !== 'boundary') {
    assert.equal(strongest?.reason, fixture.kind, `${fixture.id} reports a live ${fixture.kind} impact`)
    assert.ok(strongest.strength > 3, `${fixture.id} records an impact impulse`)
  }
  passed(`${fixture.id} blocks a live high-speed Courier`)
}

async function verifyFoot(page) {
  const approach = {...layout.courthouse, z: 32}
  await coldState(page, approach)
  const started = await clock(page)
  await hold(page, ['KeyW'], () => elapsed(page, 2.0, started))
  const finish = await page.evaluate(() => window.__game.debug())
  assert.ok(!finish.inVehicle && finish.z >= 28.24 && finish.z <= 28.45, 'Walking reaches the actual courthouse facade')
  assert.ok(Math.abs(finish.x - approach.x) <= .3, 'Walking into the facade does not eject the player')
  passed('The courthouse facade also blocks the player on foot')
}

async function swimAndLeave(page, launch) {
  await coldState(page, launch)
  await page.keyboard.press('f')
  await waterMode(page, 'swim')
  const before = await snapshot(page)
  assert.ok(before.body && Number.isFinite(before.surface) && before.bottom < before.surface, 'Launch resolves a real body and bed')
  const started = await clock(page)
  await hold(page, ['KeyW'], () => elapsed(page, 1.45, started))
  const after = await snapshot(page)
  assert.equal(after.body, before.body, 'Surface movement stays in the launched lake')
  assert.ok(after.stroke > before.stroke && separation(before, after) > 1.5, 'Real movement advances both position and stroke')
  assert.ok(Math.abs(after.y - after.surface) <= .18 && !after.submerged, 'Swimming remains at the local water surface')
  await hold(page, ['KeyC'], () => page.waitForFunction(() => {
    const water = window.__game.waterProof()
    return water.submerged && water.y <= water.surface - .72
  }, undefined, {timeout: 20000}))
  const diving = await snapshot(page)
  assert.equal(diving.mode, 'swim', 'Free diving works without changing to Trail Club scuba')
  assert.ok(diving.breath < after.breath && diving.breath > 0, 'Diving spends breath while remaining safe')
  await hold(page, ['Space'], () => page.waitForFunction((minimumBreath) => {
    const water = window.__game.waterProof()
    return !water.submerged && water.y >= water.surface - .12 && water.breath >= minimumBreath
  }, diving.breath, {timeout: 20000}))
  const surfaced = await snapshot(page)
  assert.ok(surfaced.breath >= diving.breath && surfaced.y > diving.y + .6, 'Ascending recovers height and starts restoring breath')
  await page.evaluate(() => window.__game.save())
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('ozark-after-hours.slot.1')))
  assert.ok(save && separation(launch, save) <= 8, 'Saving afloat records the safe launch position')
  await page.keyboard.press('f')
  await waterMode(page, null)
  const exit = await snapshot(page)
  assert.ok(separation(exit, launch) <= 8, 'F returns from the swim to its launch area')
  report.water.launch = {before, after, diving, surfaced, exit}
  passed('Lake launch, surface strokes, a breath-limited dive, safe save and F return work through the normal controls')
}

async function descendAndAscend(page, launch) {
  await coldState(page, launch)
  await page.keyboard.press('u')
  await page.waitForFunction(() => window.__game.debug().screen === 'phone')
  const decline = page.locator('[data-phone="decline"]:visible')
  if (await decline.count()) await decline.first().click()
  await page.locator('[data-phone="app:trailclub"]').click()
  await page.locator('[data-phone="app-action:scuba"]').click()
  await waterMode(page, 'scuba')
  await page.waitForFunction(() => window.__game.debug().screen === 'playing')
  const top = await snapshot(page)
  await hold(page, ['KeyW', 'KeyC'], () => page.waitForFunction(() => {
    const water = window.__game.waterProof()
    return water.submerged && water.y <= water.surface - .85
  }, undefined, {timeout: 25000}))
  const depth = await snapshot(page)
  assert.equal(depth.body, top.body, 'Diving does not leave the lake')
  assert.ok(separation(top, depth) > .4, 'Swimming while diving changes the actual pose')
  assert.ok(depth.y >= depth.bottom - .02 && depth.y <= depth.surface - .85, 'The submerged pose lies between the bed and surface')
  await hold(page, ['Space'], () => page.waitForFunction(() => {
    const water = window.__game.waterProof()
    return !water.submerged && water.y >= water.surface - .12
  }, undefined, {timeout: 25000}))
  const ascent = await snapshot(page)
  assert.ok(ascent.y > depth.y + .65, 'A held ascend control makes real vertical progress')
  assert.ok([top.breath, depth.breath, ascent.breath, depth.wetness].every(Number.isFinite), 'Dive state and wetness stay finite')
  await page.keyboard.press('f')
  await waterMode(page, null)
  const exit = await snapshot(page)
  assert.ok(separation(exit, launch) <= 8, 'Leaving the dive returns to the original safe shore')
  report.water.dive = {top, depth, ascent, exit}
  passed('Trail Club scuba descends beneath the water surface, ascends and returns to shore')
}

async function wadeSwimWade(page, shore) {
  await coldState(page, shore)
  const ground = await snapshot(page)
  assert.equal(ground.mode, null, 'The open approach starts on land')
  await hold(page, ['KeyW'], () => waterMode(page, 'swim'))
  const entry = await snapshot(page)
  assert.ok(entry.body && separation(entry, shore) >= 1.25, 'Walking from open shore enters water through movement alone')
  assert.ok(Math.abs(entry.x - shore.x) <= 1.4 && separation(entry, shore) <= 17,
    'Entering water follows the local bank without teleporting elsewhere')
  const started = await clock(page)
  await hold(page, ['KeyW'], () => elapsed(page, .9, started))
  const afloat = await snapshot(page)
  assert.ok(afloat.mode === 'swim' && afloat.stroke > entry.stroke && separation(afloat, entry) > .85,
    'Shore entry gives normal free swimming')
  await hold(page, ['KeyS'], async () => {
    await page.waitForFunction(() => window.__game.waterProof().exitKind === 'shore')
    await waterMode(page, null)
  })
  const exit = await snapshot(page)
  assert.ok(Math.abs(exit.x - shore.x) <= 1.4 && Math.abs(exit.z - entry.z) <= 9,
    'Swimming back reaches local land without a shortcut to the launch')
  assert.ok(exit.wetness > ground.wetness, 'Leaving the water preserves fresh wetness')
  report.water.shore = {ground, entry, afloat, exit}
  passed('Walking enters an open shore and swimming back exits at the same local bank')
}

async function swimCommonsLadder(page) {
  await coldState(page, {x: -1270, z: 1660.6, yaw: Math.PI})
  await page.keyboard.press('f')
  await page.waitForFunction(() => window.__game.debug().interior === 'commons')
  // Stage on the public deck. Stepping into the lane and getting back out both
  // use actual controls, with no movement hook after the dry start.
  const deck = {x: 7062.9, z: 6200.8, yaw: Math.PI}
  const ladder = {x: 7064.38, z: 6197.99}
  await page.evaluate(point => window.__game.travel(point.x, point.z, point.yaw), deck)
  assert.equal((await snapshot(page)).mode, null, 'The Commons swim starts on the pool deck')
  await hold(page, ['KeyW'], () => page.waitForFunction(() => {
    const water = window.__game.waterProof()
    return water.body === 'commonsPool' && water.mode === 'swim' && water.exitKind === 'ladder'
  }, undefined, {timeout: 25000}))
  const waiting = await snapshot(page)
  assert.ok(separation(deck, waiting) >= 1.4 && separation(ladder, waiting) < 1.85,
    'Walking and swimming reach the physical ladder beside the lane')
  assert.ok(Math.abs(waiting.y - waiting.surface) < .18, 'The ladder prompt appears at the water surface')
  await page.keyboard.press('f')
  await page.waitForFunction(() => {
    const water = window.__game.waterProof()
    return water.mode === 'swim' && water.exitKind === 'ladder' && water.y > water.surface + .08
  }, undefined, {timeout: 18000})
  const climbing = await snapshot(page)
  await waterMode(page, null)
  const exit = await snapshot(page)
  const room = await page.evaluate(() => ({interior: window.__game.debug().interior, combat: window.__game.landmarks().combat}))
  assert.ok(separation(exit, ladder) < .65 && exit.wetness > 0, 'Ladder climb lands on its adjacent pool deck')
  assert.deepEqual(room, {interior: 'commons', combat: false}, 'Swimming and exiting preserve the Commons safe room')
  report.water.pool = {waiting, climbing, exit}
  passed('The Community Center pool has real water entry and an animated ladder exit inside its safe room')
}

try {
  const page = await browser.newPage({viewport: {width: 640, height: 400}})
  const browserErrors = observe(page)
  await start(page, '?verify&padverify&quality=performance')
  await page.waitForFunction(() => window.__game.debug().screen === 'playing')
  const proof = await page.evaluate(() => window.__game.solidProof())
  const authored = proof.fixtures
  for (const id of ['tree', 'hill', 'mountain']) {
    assert.ok(authored.some(fixture => fixture.id.includes(id)), `Missing authored ${id} approach`)
  }
  for (const fixture of [layout.courthouse, layout.districtPole, ...authored, layout.eastEdge, layout.parkedCourier]) {
    await driveInto(page, fixture)
  }
  await verifyFoot(page)
  await swimAndLeave(page, layout.lakeLaunch)
  await descendAndAscend(page, layout.lakeLaunch)
  await wadeSwimWade(page, proof.openShore ?? layout.openShore)
  await swimCommonsLadder(page)
  browserErrors.assertClean()
  console.log(`${report.checks.length} solid world and water checks passed`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await writeFile(join(output, 'runtime.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
