/** Matched terrain and water measurements against a production build. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {adapter, frames, launch, observe, start, state, url} from './browser.mjs'

const viewport = {width: 1280, height: 720}
const query = '?verify&padverify&quality=performance'
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const label = process.env.SOLID_WATER_LABEL || 'candidate'
const rounds = Number(process.env.SOLID_WATER_ROUNDS || 3)
const frameCount = Number(process.env.SOLID_WATER_FRAMES || 72)
const output = resolve(process.env.OUTPUT_DIR || `artifacts/solid-water-${label}`)
const baseline = process.env.SOLID_WATER_BASELINE
  ? JSON.parse(await readFile(resolve(process.env.SOLID_WATER_BASELINE), 'utf8')) : null
assert.ok(Number.isInteger(rounds) && rounds >= 3 && rounds <= 9, 'SOLID_WATER_ROUNDS must be 3–9')
assert.ok(Number.isInteger(frameCount) && frameCount >= 48 && frameCount <= 240, 'SOLID_WATER_FRAMES must be 48–240')

const day = 16.15
const fixtures = [
  {id: 'quiet-square', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .19, hour: day, budget: 49},
  {id: 'coler-forest-trail', x: -1030, z: 984, yaw: Math.atan2(-70, 56), pitch: .16, hour: day},
  {id: 'east-town-edge', x: 1937, z: 680, yaw: Math.PI / 2, pitch: .16, hour: day},
  {id: 'lake-bella-vista-bank', x: -318, z: -1286, yaw: Math.atan2(-98, -204), pitch: .2, hour: day},
  {id: 'crystal-bridges-pond', vantage: 'museum', hour: day},
  {id: 'staged-rainy-chase', hour: 22.1, moving: true, budget: 58},
]
const selected = process.env.SOLID_WATER_ONLY?.split(',') ?? fixtures.map(fixture => fixture.id)
assert.ok(selected.length && new Set(selected).size === selected.length && selected.every(id => fixtures.some(fixture => fixture.id === id)),
  'SOLID_WATER_ONLY must contain known fixture IDs')
const report = {label, revision: process.env.SOLID_WATER_REVISION || null, url, mode, viewport, rounds, frameCount,
  timings: [], existingWater: [], mismatches: []}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = fraction => sorted[Math.ceil(sorted.length * fraction) - 1]
  return {min: sorted[0], median: at(.5), p95: at(.95), max: sorted.at(-1)}
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

async function captureWindow(page, fixture, count) {
  return page.evaluate(({fixture, count}) => new Promise((done, fail) => {
    const game = window.__game
    if (fixture.moving) game.stress()
    else {
      game.reset()
      if (fixture.vantage) game.vantage(fixture.vantage)
      else game.look(fixture.x, fixture.z, fixture.yaw, fixture.pitch)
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
        water: game.regional().water, camera: window.__padProof().camera}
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
    assert.equal(shot.interior, '', fixture.id)
    assert.equal(shot.water, null, fixture.id)
    assert.equal(shot.quality, 'performance', fixture.id)
    assert.equal(shot.resolution, resolution, fixture.id)
    assert.equal(shot.width, Math.floor(viewport.width * resolution), fixture.id)
    assert.equal(shot.height, Math.floor(viewport.height * resolution), fixture.id)
    assert.equal(shot.shadows, false, fixture.id)
    assert.equal(shot.drawDistance, 180, fixture.id)
    assert.equal(shot.autoResolution, false, fixture.id)
    assert.ok(shot.draws > 0 && shot.triangles > 0, `${fixture.id} rendered the world`)
    if (fixture.moving) {
      assert.equal(shot.vehicle, 'Courier', fixture.id)
      assert.ok(shot.wet > .95 && shot.night > .95 && shot.stars >= 2 && shot.police >= 2 && shot.nearbyTraffic >= 8,
        `${fixture.id} retained the rainy pursuit workload`)
    } else {
      assert.equal(shot.vehicle, '', fixture.id)
      assert.ok(shot.wet < .05 && shot.night < .05, `${fixture.id} has dry daylight`)
      if (!fixture.vantage) assert.ok(Math.hypot(shot.x - fixture.x, shot.z - fixture.z) < .05,
        `${fixture.id} holds the matched land position`)
    }
  }
  if (fixture.moving) assert.ok(batch.last.odometer > batch.first.odometer, `${fixture.id} moved along the road`)
}

function compare(scene) {
  const before = baseline.timings.find(previous => previous.fixture.id === scene.fixture.id)
  assert.ok(before, `Missing baseline for ${scene.fixture.id}`)
  assert.deepEqual(scene.fixture, before.fixture)
  const {first} = scene, original = before.first
  const now = first.camera, then = original.camera
  const distance = Math.hypot(now.x - then.x, now.y - then.y, now.z - then.z)
  assert.ok(distance < (scene.fixture.moving ? 2 : .08), `${scene.fixture.id} matched camera shifted ${distance.toFixed(3)} m`)
  const turn = first.viewYaw - original.viewYaw
  assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < .05, `${scene.fixture.id} holds the camera direction`)
  assert.ok(Math.abs(first.hour - original.hour) < .1, `${scene.fixture.id} holds the lighting time`)
  assert.ok(Math.abs(first.wet - original.wet) < .05, `${scene.fixture.id} holds the weather`)
  scene.change = {draws: scene.draws.median - before.draws.median, triangles: scene.triangles.median - before.triangles.median,
    meanMs: scene.timing.mean - before.timing.mean, medianMs: scene.timing.median - before.timing.median,
    p95Ms: scene.timing.p95 - before.timing.p95}
}

async function measure(page, fixture) {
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
    report.timings.push(scene)
    await page.screenshot({path: resolve(output, scene.screenshot)})
    try {
      if (fixture.budget) assert.ok(scene.first.draws <= fixture.budget, `${scene.first.draws} first draws exceed ${fixture.budget}`)
      if (baseline) compare(scene)
    } catch (error) {
      report.mismatches.push({id: fixture.id, message: error.message})
      console.error('FAIL', fixture.id, error.message)
    }
    console.log(fixture.id, JSON.stringify({firstDraws: scene.first.draws, draws: scene.draws.median,
      triangles: scene.triangles.median, ...scene.timing, change: scene.change}))
  } finally {
    if (fixture.moving) await page.keyboard.up('KeyW')
  }
}

const lakeLaunch = {x: -416, z: -1314, yaw: Math.PI, pitch: .18}

async function placeView(page, pose) {
  await page.evaluate(({x, z, yaw, pitch, hour}) => {
    window.__game.look(x, z, yaw, pitch)
    window.__game.setHour(hour)
  }, {...pose, hour: day})
}

async function launchLakeMode(page, waterMode) {
  await placeView(page, lakeLaunch)
  await page.keyboard.press('u')
  await page.waitForFunction(() => window.__game.debug().screen === 'phone')
  const decline = page.locator('[data-phone="decline"]:visible')
  if (await decline.count()) await decline.first().click()
  await page.locator('[data-phone="app:trailclub"]').click()
  await page.locator(`[data-phone="app-action:${waterMode}"]`).click()
  await page.waitForFunction(mode => window.__game.regional().water === mode, waterMode, {timeout: 5000})
}

async function northLakeCapture(page, waterMode) {
  await launchLakeMode(page, waterMode)
  const entered = await state(page)
  const diving = waterMode === 'scuba'
  if (diving) await page.keyboard.down('ControlLeft')
  await page.keyboard.down('KeyW')
  try {
    await page.waitForFunction(([started, duration]) => window.__game.clock() - started >= duration,
      [entered.simulationSeconds, diving ? 2.15 : 1.4], {timeout: 10000})
  } finally {
    await page.keyboard.up('KeyW')
    if (diving) await page.keyboard.up('ControlLeft')
  }
  const moved = await state(page)
  assert.ok(Math.hypot(moved.x - entered.x, moved.z - entered.z) > .8, `North Lake ${waterMode} moved with keyboard input`)
  assert.equal(await page.evaluate(() => window.__game.regional().water), waterMode)
  const camera = await page.evaluate(() => window.__padProof().camera)
  if (diving) assert.ok(camera.y < .18, 'Scuba capture is below the surface')
  const screenshot = `north-lake-${waterMode}.png`
  await page.screenshot({path: resolve(output, screenshot)})
  await page.keyboard.press('f')
  await page.waitForFunction(() => window.__game.regional().water === null, null, {timeout: 5000})
  const returned = await state(page)
  assert.ok(Math.hypot(returned.x - lakeLaunch.x, returned.z - lakeLaunch.z) < 8, `${waterMode} returned to the public lake launch`)
  report.existingWater.push({mode: waterMode, launch: {x: lakeLaunch.x, z: lakeLaunch.z}, start: {x: entered.x, z: entered.z},
    end: {x: moved.x, z: moved.z}, returned: {x: returned.x, z: returned.z}, camera, screenshot})
  console.log('PASS existing North Lake', waterMode, screenshot)
}

async function hold(page, key, action) {
  await page.keyboard.down(key)
  try {
    return await action()
  } finally {
    await page.keyboard.up(key)
  }
}

async function waterProof(page) {
  return page.evaluate(() => window.__game.waterProof())
}

async function candidatePhoto(page, id, method) {
  const shot = {id, method, water: await waterProof(page), camera: await page.evaluate(() => window.__padProof().camera),
    screenshot: `${id}.png`}
  report.candidateOnly.push(shot)
  await page.screenshot({path: resolve(output, shot.screenshot)})
  console.log('PASS candidate-only', id)
}

async function captureCandidateWater(browser) {
  report.candidateOnly = []
  await freshPage(browser, async page => {
    await placeView(page, {x: 343, z: -634, yaw: Math.PI, pitch: .18})
    assert.equal((await waterProof(page)).mode, null, 'Pond entry starts on land')
    await hold(page, 'KeyW', () => page.waitForFunction(() => {
      const {body, mode, stroke} = window.__game.waterProof()
      return body === 'museumPond' && mode === 'swim' && stroke > 2
    }, null, {timeout: 20000}))
    await candidatePhoto(page, 'crystal-bridges-pond-swim', 'walked from dry bank and swam with keyboard input')
  })
  await freshPage(browser, async page => {
    await placeView(page, {x: -1051, z: 1018, yaw: -.85, pitch: .23})
    await frames(page, 12)
    await candidatePhoto(page, 'coler-creek-bank', 'fixed terrain view from the creek bank')
  })
  await freshPage(browser, async page => {
    await placeView(page, {x: -1270, z: 1660.6, yaw: Math.PI, pitch: .18})
    await page.waitForFunction(() => window.__game.debug().prompt.startsWith('Enter '))
    await page.keyboard.press('f')
    await page.waitForFunction(() => window.__game.debug().interior === 'commons')
    await placeView(page, {x: 7062.9, z: 6200.8, yaw: Math.PI, pitch: .18})
    assert.equal((await waterProof(page)).mode, null, 'Commons entry starts on the pool deck')
    await hold(page, 'KeyW', () => page.waitForFunction(() => {
      const {body, mode, exitKind} = window.__game.waterProof()
      return body === 'commonsPool' && mode === 'swim' && exitKind === 'ladder'
    }, null, {timeout: 25000}))
    await candidatePhoto(page, 'community-center-pool-swim', 'used the public entrance, then walked from the deck into the pool')
    await page.keyboard.press('f')
    await page.waitForFunction(() => {
      const {mode, exitKind, y, surface} = window.__game.waterProof()
      return mode === 'swim' && exitKind === 'ladder' && y > surface + .08
    }, null, {timeout: 10000})
    await candidatePhoto(page, 'community-center-pool-ladder', 'used F to climb the pool ladder')
    await page.waitForFunction(() => window.__game.waterProof().mode === null)
    assert.equal((await state(page)).interior, 'commons', 'Ladder climb remains inside the Commons')
  })
  await freshPage(browser, async page => {
    await launchLakeMode(page, 'swim')
    await hold(page, 'KeyC', () => hold(page, 'KeyW', () => page.waitForFunction(() => {
      const {mode, submerged, breath, surface, y} = window.__game.waterProof()
      return mode === 'swim' && submerged && breath > 0 && surface - y > .72
    }, null, {timeout: 20000})))
    await candidatePhoto(page, 'north-lake-free-dive', 'dove with keyboard controls in swim mode')
  })
  await freshPage(browser, async page => {
    await placeView(page, {x: 1700, z: -425.5, yaw: 0, pitch: .18})
    assert.equal((await waterProof(page)).mode, null, 'Memorial Park entry starts on the pool deck')
    await hold(page, 'KeyW', () => page.waitForFunction(() => {
      const {body, mode, stroke} = window.__game.waterProof()
      return body === 'memorialPool' && mode === 'swim' && stroke > 2
    }, null, {timeout: 15000}))
    await candidatePhoto(page, 'memorial-park-pool-swim', 'walked from the pool deck and swam with keyboard input')
    await hold(page, 'KeyC', () => hold(page, 'KeyW', () => page.waitForFunction(() => {
      const {body, mode, submerged, breath, surface, y} = window.__game.waterProof()
      return body === 'memorialPool' && mode === 'swim' && submerged && breath > 0 && surface - y > .65
    }, null, {timeout: 15000})))
    await candidatePhoto(page, 'memorial-park-pool-dive', 'used keyboard dive and swim controls in Memorial Park Pool')
  })
}

async function freshPage(browser, visit) {
  const page = await browser.newPage({viewport, deviceScaleFactor: 1})
  const observer = observe(page), sockets = []
  page.on('websocket', socket => sockets.push(socket.url()))
  try {
    await start(page, query)
    if (!report.adapter) {
      report.adapter = await adapter(page)
      report.userAgent = await page.evaluate(() => navigator.userAgent)
      if (baseline) {
        for (const key of ['adapter', 'userAgent', 'mode', 'viewport', 'rounds', 'frameCount']) {
          assert.deepEqual(report[key], baseline[key], `Matched ${key}`)
        }
      }
      await frames(page, 90)
    }
    await visit(page)
    observer.assertClean()
    assert.deepEqual(sockets, [], 'Offline verification opened no WebSockets')
  } finally {
    await page.close()
  }
}

await mkdir(output, {recursive: true})
const browser = await launch(mode)
try {
  for (const fixture of fixtures) {
    if (selected.includes(fixture.id)) await freshPage(browser, page => measure(page, fixture))
  }
  if (!process.env.SOLID_WATER_ONLY) {
    for (const waterMode of ['swim', 'scuba', 'kayak']) await freshPage(browser, page => northLakeCapture(page, waterMode))
  }
  if (process.env.SOLID_WATER_CANDIDATE_SHOTS === '1') await captureCandidateWater(browser)
  assert.equal(report.timings.length, selected.length)
  assert.equal(report.mismatches.length, 0, 'Canonical budgets and matched scenes')
  console.log(`PASS ${report.timings.length} timed scenes and ${report.existingWater.length} existing North Lake modes`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser.close()
  await writeFile(resolve(output, 'solid-water-metrics.json'), JSON.stringify(report, null, 2))
}
