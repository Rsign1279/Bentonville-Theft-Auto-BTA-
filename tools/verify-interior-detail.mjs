/** Match room performance and camera views against a production baseline. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {adapter, frames, launch, observe, start, state, url} from './browser.mjs'

const viewport = {width: 1280, height: 720}
const gameplayQuery = '?verify&padverify&quality=performance'
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const label = process.env.INTERIOR_LABEL || 'candidate'
const rounds = Number(process.env.INTERIOR_ROUNDS || 3)
const frameCount = Number(process.env.INTERIOR_FRAMES || 72)
const output = resolve(process.env.OUTPUT_DIR || `artifacts/interior-detail-${label}`)
const baseline = process.env.INTERIOR_BASELINE
  ? JSON.parse(await readFile(resolve(process.env.INTERIOR_BASELINE), 'utf8')) : null
assert.ok(Number.isInteger(rounds) && rounds >= 3 && rounds <= 9, 'INTERIOR_ROUNDS must be 3–9')
assert.ok(Number.isInteger(frameCount) && frameCount >= 48 && frameCount <= 240, 'INTERIOR_FRAMES must be 48–240')

const rooms = [
  ['shop', 'Five & Dime', -45.4, 5], ['garage', 'Motor Works', 147, 175.3], ['museum', 'Gallery 02', 429, -651],
  ['diner', 'Ozark Coffee', 5, 45.4], ['gym', 'Stride House', 145, -38],
  ['pool', 'Ozark Hotel Game Room', -57, 45.4], ['home', 'Paper & Ink Loft', -44.6, 22],
  ['station', 'Square Patrol Desk', 52.4, -14], ['outfitter', 'Trailhead Outfitters', -100, 27.1],
  ['roadhouse', 'Hwy 71 Diner', -374.6, 120], ['lobby', 'Crystal Bridges Lobby', 398, -650.6],
  ['precinct', 'Bentonville Police', -127.6, 1], ['commons', 'Bentonville Community Center', -1270, 1660.6],
  ['tigerGym', 'Tiger Gym', 896, 1324.6], ['wolverineGym', 'Wolverine Gym', -2020, -105.4],
  ['library', 'Bentonville Public Library', 110, 469.6], ['amazeum', 'Scott Family Amazeum', 865, -630.4],
  ['thaden', 'Thaden Field Terminal', -460.6, 1370],
]
const quiet = {id: 'quiet-square', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .19, hour: 16.15, budget: 49}
const heavy = {id: 'staged-rainy-chase', hour: 22.1, budget: 58, moving: true}
const sceneIds = [quiet.id, ...rooms.map(([room]) => `inside-${room}`), heavy.id]
const selected = process.env.INTERIOR_ONLY?.split(',') ?? sceneIds
assert.ok(selected.length && new Set(selected).size === selected.length && selected.every(id => sceneIds.includes(id)),
  'INTERIOR_ONLY must contain known scene IDs')

// These positions look through the new openings in the expanded interiors.
// They are visual checks only and do not have matching main-branch scenes.
const extraRooms = [
  ['commons', [
    ['reception', 0, 13.7, Math.PI], ['court', -7.5, 2.1, Math.PI], ['pool', 7.5, 1.48, Math.PI],
    ['studio', -15.4, 11.5, -Math.PI / 2], ['study', 15.6, 11.5, Math.PI / 2],
  ]],
  ['tigerGym', [
    ['office', -17.9, 3.3, -Math.PI / 2], ['science', -17.9, -3, -Math.PI / 2],
    ['library', -17.9, -10.7, -Math.PI / 2], ['art', 17.9, 1.7, Math.PI / 2],
    ['cafeteria', 17.9, -9.1, Math.PI / 2],
  ]],
  ['wolverineGym', [
    ['media', -17.9, 2.2, -Math.PI / 2], ['cafeteria', -17.9, -8.7, -Math.PI / 2],
    ['office', 17.9, 3.4, Math.PI / 2], ['design', 17.9, -3.4, Math.PI / 2],
    ['library', 17.9, -11.1, Math.PI / 2],
  ]],
]

const report = {label, revision: process.env.INTERIOR_REVISION || null, url, mode, viewport, rounds, frameCount,
  scenes: [], mismatches: []}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = fraction => sorted[Math.ceil(sorted.length * fraction) - 1]
  return {min: sorted[0], median: at(.5), p95: at(.95), max: sorted.at(-1)}
}

function average(values) {
  return values.reduce((total, value) => total + value, 0) / values.length
}

async function captureWindow(page, fixture, count) {
  return page.evaluate(({fixture, count}) => new Promise((done, fail) => {
    const game = window.__game
    if (fixture.moving) game.stress()
    else {
      game.look(fixture.x, fixture.z, fixture.yaw, fixture.pitch)
      game.setHour(fixture.hour)
    }
    const started = game.clock(), warmup = fixture.moving ? .25 : .5
    const intervals = [], draws = [], triangles = []
    let first, sampleStart, previous, raf
    const timeout = setTimeout(() => {
      cancelAnimationFrame(raf)
      fail(new Error(`Frame timeout: ${fixture.id}`))
    }, 90000)
    function compact(shot) {
      const {screen, interior, x, z, viewYaw, vehicle, odometer, hour, night, wet, stars, police, nearbyTraffic,
        width, height, quality, resolution, shadows, drawDistance, autoResolution, draws, triangles} = shot
      return {screen, interior, x, z, viewYaw, vehicle, odometer, hour, night, wet, stars, police, nearbyTraffic,
        width, height, quality, resolution, shadows, drawDistance, autoResolution, draws, triangles,
        camera: window.__padProof().camera}
    }
    function sample(timestamp) {
      const time = game.clock()
      if (!first && time - started + 1e-8 >= warmup) {
        first = compact(game.debug())
        sampleStart = time
        previous = timestamp
      } else if (first) {
        const shot = game.debug()
        intervals.push(timestamp - previous)
        draws.push(shot.draws)
        triangles.push(shot.triangles)
        previous = timestamp
        if (intervals.length >= count || (fixture.moving && time - sampleStart >= 1.65)) {
          clearTimeout(timeout)
          done({first, last: compact(shot), intervals, draws, triangles})
          return
        }
      }
      raf = requestAnimationFrame(sample)
    }
    raf = requestAnimationFrame(sample)
  }), {fixture, count})
}

function validate(fixture, batch) {
  const resolution = mode === 'swiftshader' ? .4 : .7
  for (const shot of [batch.first, batch.last]) {
    assert.equal(shot.screen, 'playing', fixture.id)
    assert.equal(shot.interior, fixture.room ?? '', fixture.id)
    assert.equal(shot.quality, 'performance', fixture.id)
    assert.equal(shot.resolution, resolution, fixture.id)
    assert.equal(shot.width, Math.floor(viewport.width * resolution), fixture.id)
    assert.equal(shot.height, Math.floor(viewport.height * resolution), fixture.id)
    assert.equal(shot.shadows, false, fixture.id)
    assert.equal(shot.drawDistance, 180, fixture.id)
    assert.equal(shot.autoResolution, false, fixture.id)
    assert.ok(shot.draws > 0 && shot.triangles > 0, `${fixture.id} rendered a scene`)
    if (fixture.moving) {
      assert.equal(shot.vehicle, 'Courier', fixture.id)
      assert.ok(shot.wet > .95 && shot.night > .95 && shot.stars >= 2 && shot.police >= 2 && shot.nearbyTraffic >= 8,
        `${fixture.id} retained its moving rainy pursuit workload`)
    } else {
      assert.equal(shot.vehicle, '', fixture.id)
      assert.ok(Math.hypot(shot.x - fixture.x, shot.z - fixture.z) < .05, `${fixture.id} holds the fixed actor position`)
      assert.ok(shot.wet < .05 && shot.night < .05, `${fixture.id} has matched dry daylight: ${shot.hour} h, wet ${shot.wet}`)
    }
  }
  if (fixture.moving) assert.ok(batch.last.odometer > batch.first.odometer, `${fixture.id} moved along the road`)
}

function verifyCamera(id, seen, previous, tolerance) {
  const distance = Math.hypot(seen.x - previous.x, seen.y - previous.y, seen.z - previous.z)
  assert.ok(distance < tolerance, `${id} moved the matched camera by ${distance.toFixed(3)} m`)
  const turn = seen.yaw - previous.yaw
  assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < .05, `${id} holds the matched camera direction`)
}

function compare(scene) {
  const before = baseline.scenes.find(previous => previous.fixture.id === scene.fixture.id)
  assert.ok(before, `Missing baseline for ${scene.fixture.id}`)
  assert.deepEqual(scene.fixture, before.fixture)
  verifyCamera(scene.fixture.id, scene.first.camera, before.first.camera, scene.fixture.moving ? 2 : .08)
  assert.ok(Math.abs(scene.first.hour - before.first.hour) < .1, `${scene.fixture.id} holds its lighting time`)
  assert.ok(Math.abs(scene.first.wet - before.first.wet) < .05, `${scene.fixture.id} holds its weather`)
  if (scene.corner) verifyCamera(scene.corner.screenshot, scene.corner.camera, before.corner.camera, .08)
  scene.change = {draws: scene.draws.median - before.draws.median, triangles: scene.triangles.median - before.triangles.median,
    meanMs: scene.timing.mean - before.timing.mean, medianMs: scene.timing.median - before.timing.median,
    p95Ms: scene.timing.p95 - before.timing.p95}
}

async function sampleScene(page, fixture) {
  const blocks = []
  if (fixture.moving) await page.keyboard.down('KeyW')
  try {
    for (let round = 0; round < rounds; round++) {
      const windows = [], intervals = []
      while (intervals.length < frameCount) {
        const remaining = frameCount - intervals.length
        const batch = await captureWindow(page, fixture, fixture.moving ? Math.max(8, remaining) : remaining)
        validate(fixture, batch)
        windows.push(batch)
        intervals.push(...batch.intervals)
      }
      blocks.push({timing: distribution(intervals), windows})
    }
    const windows = blocks.flatMap(block => block.windows)
    const intervals = windows.flatMap(window => window.intervals)
    const scene = {fixture, first: windows[0].first, last: windows.at(-1).last, frames: intervals.length, blocks,
      timing: {mean: average(intervals), median: distribution(blocks.map(block => block.timing.median)).median,
        p95: distribution(blocks.map(block => block.timing.p95)).median, pooledP95: distribution(intervals).p95},
      draws: distribution(windows.flatMap(window => window.draws)),
      triangles: distribution(windows.flatMap(window => window.triangles)), screenshot: `${fixture.id}.png`}
    report.scenes.push(scene)
    await page.screenshot({path: resolve(output, scene.screenshot)})
    return scene
  } finally {
    if (fixture.moving) await page.keyboard.up('KeyW')
  }
}

async function enterRoom(page, [room, name, x, z]) {
  await page.evaluate(([x, z]) => {
    window.__game.reset()
    window.__game.travel(x, z)
  }, [x, z])
  await page.waitForFunction(() => window.__game.debug().prompt.startsWith('Enter '), null, {timeout: 5000})
  await page.keyboard.press('f')
  await page.waitForFunction(room => window.__game.debug().interior === room, room, {timeout: 5000})
  const entry = await state(page)
  await page.keyboard.down('KeyW')
  try {
    await page.waitForFunction(t => window.__game.clock() - t >= .4, entry.simulationSeconds, {timeout: 5000})
  } finally {
    await page.keyboard.up('KeyW')
  }
  const walked = await state(page)
  assert.equal(walked.interior, room, `${name} walk remained inside`)
  assert.ok(entry.z - walked.z > .45, `${name} accepted forward keyboard movement from the entrance`)
  return {x: entry.x, z: entry.z, walkDistance: Math.hypot(walked.x - entry.x, walked.z - entry.z)}
}

async function sampleRoom(page, roomFixture) {
  const [room, name, x, z] = roomFixture
  const entry = await enterRoom(page, roomFixture)
  const fixture = {id: `inside-${room}`, room, name, door: [x, z], x: entry.x, z: entry.z - 1.2,
    yaw: Math.PI, pitch: .08, hour: 15.2}
  const scene = await sampleScene(page, fixture)
  const [side, depth] = room === 'home' ? [1, .9] : [2.3, 1.8]
  const corner = {x: entry.x + side, z: entry.z - depth, yaw: -2.64, pitch: .03}
  await page.evaluate(pose => window.__game.look(pose.x, pose.z, pose.yaw, pose.pitch), corner)
  await frames(page, 12)
  assert.equal((await state(page)).interior, room)
  scene.corner = {pose: corner, camera: await page.evaluate(() => window.__padProof().camera),
    screenshot: `${fixture.id}-corner.png`}
  await page.screenshot({path: resolve(output, scene.corner.screenshot)})
  scene.doorway = {entry, street: await leaveRoom(page, roomFixture, entry)}
  return scene
}

async function leaveRoom(page, [, name, x, z], entry) {
  await page.evaluate(([x, z]) => window.__game.travel(x, z), [entry.x, entry.z + 2.6])
  await page.waitForFunction(() => window.__game.debug().prompt === 'Return to the street', null, {timeout: 5000})
  await page.keyboard.press('f')
  await page.waitForFunction(() => window.__game.debug().interior === '', null, {timeout: 5000})
  const street = await page.evaluate(() => {
    const {x, z} = window.__game.debug()
    return {x, z}
  })
  assert.ok(Math.hypot(street.x - x, street.z - z) < 4, `${name} returned to the same outdoor door`)
  return street
}

async function freshPage(browser, visit) {
  // Each page has a fresh context, so weather and test saves cannot carry forward.
  const page = await browser.newPage({viewport, deviceScaleFactor: 1})
  const observer = observe(page), sockets = []
  page.on('websocket', socket => sockets.push(socket.url()))
  try {
    await start(page, gameplayQuery)
    const result = await visit(page)
    observer.assertClean()
    assert.deepEqual(sockets, [], 'Offline verification opened no WebSockets')
    return result
  } finally {
    await page.close()
  }
}

async function captureExtraRooms(browser) {
  report.extraViews = []
  for (const [room, views] of extraRooms) {
    await freshPage(browser, async page => {
      const roomFixture = rooms.find(([id]) => id === room)
      const entry = await enterRoom(page, roomFixture)
      for (const [name, x, z, yaw] of views) {
        const pose = {x: entry.x + x, z: 6200 + z, yaw, pitch: .10}
        await page.evaluate(pose => window.__game.look(pose.x, pose.z, pose.yaw, pose.pitch), pose)
        await frames(page, 12)
        const shot = await state(page)
        assert.equal(shot.interior, room)
        assert.ok(Math.hypot(shot.x - pose.x, shot.z - pose.z) < .05, `Expected the expanded ${room} at ${name}`)
        const screenshot = `expanded-${room}-${name}.png`
        report.extraViews.push({room, pose, camera: await page.evaluate(() => window.__padProof().camera), screenshot,
          method: 'scripted camera after normal room entry'})
        await page.screenshot({path: resolve(output, screenshot)})
      }
      await leaveRoom(page, roomFixture, entry)
    })
  }
}

function checkScene(scene) {
  const {fixture} = scene
  try {
    if (fixture.budget) assert.ok(scene.first.draws <= fixture.budget, `${scene.first.draws} first draw calls exceed ${fixture.budget}`)
    if (baseline) compare(scene)
  } catch (error) {
    report.mismatches.push({id: fixture.id, message: error.message})
    console.error('FAIL', fixture.id, error.message)
  }
  console.log(fixture.id, JSON.stringify({firstDraws: scene.first.draws, draws: scene.draws.median,
    triangles: scene.triangles.median, walkDistance: scene.doorway?.entry.walkDistance, ...scene.timing, change: scene.change}))
}

await mkdir(output, {recursive: true})
const browser = await launch(mode)
try {
  await freshPage(browser, async page => {
    report.adapter = await adapter(page)
    report.userAgent = await page.evaluate(() => navigator.userAgent)
    if (baseline) {
      for (const key of ['adapter', 'userAgent', 'mode', 'viewport', 'rounds', 'frameCount']) {
        assert.deepEqual(report[key], baseline[key], `Matched ${key}`)
      }
    }
    await frames(page, 90)
    if (selected.includes(quiet.id)) checkScene(await sampleScene(page, quiet))
  })
  for (const fixture of rooms) {
    if (!selected.includes(`inside-${fixture[0]}`)) continue
    await freshPage(browser, async page => checkScene(await sampleRoom(page, fixture)))
  }
  if (selected.includes(heavy.id)) await freshPage(browser, async page => checkScene(await sampleScene(page, heavy)))
  if (process.env.INTERIOR_EXTRA_SHOTS === '1') await captureExtraRooms(browser)
  assert.equal(report.scenes.length, selected.length, 'Every requested scene was sampled')
  assert.equal(report.mismatches.length, 0, 'Canonical budgets and matched scenes')
  console.log(`PASS ${report.scenes.length} scenes, ${report.scenes.filter(scene => scene.doorway).length} normal room entrances, walks and exits`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser.close()
  await writeFile(resolve(output, 'interior-detail-metrics.json'), JSON.stringify(report, null, 2))
}
