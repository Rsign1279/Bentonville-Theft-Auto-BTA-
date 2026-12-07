/** Compare fixed world views against an immutable production preview. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {adapter, frames, launch, observe, start, url} from './browser.mjs'

const viewport = {width: 1280, height: 720}
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const label = process.env.WORLD_LABEL || 'candidate'
const rounds = Number(process.env.WORLD_ROUNDS || 3)
const frameCount = Number(process.env.WORLD_FRAMES || 72)
const output = resolve(process.env.OUTPUT_DIR || `artifacts/world-detail-${label}`)
const baseline = process.env.WORLD_BASELINE
  ? JSON.parse(await readFile(resolve(process.env.WORLD_BASELINE), 'utf8')) : null
assert.ok(Number.isInteger(rounds) && rounds >= 3 && rounds <= 9, 'WORLD_ROUNDS must be 3–9')
assert.ok(Number.isInteger(frameCount) && frameCount >= 48 && frameCount <= 240, 'WORLD_FRAMES must be 48–240')

const day = 16.15
const night = 22.1
const i49Heading = Math.atan2(-1590 + 1552, 230 - 540)
const fixtures = [
  {id: 'square-day', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .19, hour: day, budget: 49},
  {id: 'square-night', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .19, hour: night},
  {id: 'suburb-day', x: 587, z: 257, yaw: 0, pitch: .13, hour: day},
  {id: 'i49-day', x: -1525, z: 607, yaw: -.24, pitch: .15, hour: day},
  {id: 'coler-forest-trail', x: -1030, z: 984, yaw: Math.atan2(-70, 56), pitch: .16, hour: day},
  {id: 'orchards-park', x: 951, z: -280, yaw: Math.PI, pitch: .3, hour: day},
  {id: 'lake-bella-vista', x: -318, z: -1286, yaw: Math.atan2(-98, -204), pitch: .2, hour: day},
  {id: 'bentonville-high', x: 840, z: 1462, yaw: Math.PI / 2, pitch: .3, hour: day},
  {id: 'west-high', x: -2010, z: -80, yaw: Math.PI, pitch: .3, hour: day},
  {id: 'east-town-edge', x: 1937, z: 680, yaw: Math.PI / 2, pitch: .16, hour: day},
  {id: 'i49-night-run', x: -1546.9, z: 600, yaw: i49Heading, speed: 34, hour: night, wet: true, route: 'drive'},
  {id: 'rainy-night-pursuit', hour: night, wet: true, route: 'pursuit', budget: 58},
]

const report = {label, revision: process.env.WORLD_REVISION || null, url, mode, viewport, rounds, frameCount,
  scenes: [], mismatches: []}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = fraction => sorted[Math.ceil(sorted.length * fraction) - 1]
  return {min: sorted[0], median: at(.5), p95: at(.95), max: sorted.at(-1)}
}

async function captureWindow(page, fixture, count) {
  return page.evaluate(({fixture, count}) => new Promise((done, fail) => {
    const game = window.__game
    if (fixture.route === 'pursuit') game.stress()
    else {
      game.reset()
      if (fixture.route === 'drive') game.drive(fixture.x, fixture.z, fixture.yaw, fixture.speed)
      else game.look(fixture.x, fixture.z, fixture.yaw, fixture.pitch)
      game.setHour(fixture.hour)
      if (fixture.wet) game.rain()
    }
    const started = game.clock(), warmup = fixture.route ? .25 : .5
    const intervals = [], draws = [], triangles = []
    let first, sampleStart, previous, raf
    const timeout = setTimeout(() => {
      cancelAnimationFrame(raf)
      fail(new Error(`Frame timeout at ${fixture.id}`))
    }, 90000)
    const snapshot = state => {
      const {screen, x, z, viewYaw, interior, vehicle, odometer, hour, night, wet, stars, police, nearbyTraffic,
        width, height, quality, resolution, shadows, drawDistance, autoResolution, draws, triangles, renderTiming} = state
      return {screen, x, z, viewYaw, interior, vehicle, odometer, hour, night, wet, stars, police, nearbyTraffic,
        width, height, quality, resolution, shadows, drawDistance, autoResolution, draws, triangles, renderTiming,
        camera: window.__padProof().camera}
    }
    function sample(timestamp) {
      const time = game.clock()
      if (!first && time - started + 1e-8 >= warmup) {
        first = snapshot(game.debug())
        sampleStart = time
        previous = timestamp
      } else if (first) {
        const state = game.debug()
        intervals.push(timestamp - previous)
        draws.push(state.draws)
        triangles.push(state.triangles)
        previous = timestamp
        if (intervals.length >= count || (fixture.route && time - sampleStart >= 1.65)) {
          clearTimeout(timeout)
          done({first, last: snapshot(state), intervals, draws, triangles})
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
    assert.equal(shot.quality, 'performance', fixture.id)
    assert.equal(shot.resolution, resolution, fixture.id)
    assert.equal(shot.shadows, false, fixture.id)
    assert.equal(shot.drawDistance, 180, fixture.id)
    assert.equal(shot.autoResolution, false, fixture.id)
    assert.equal(shot.width, Math.floor(viewport.width * resolution), fixture.id)
    assert.equal(shot.height, Math.floor(viewport.height * resolution), fixture.id)
    assert.ok(shot.draws > 0 && shot.triangles > 0, `${fixture.id} rendered the world`)
    assert.ok(fixture.hour === night ? shot.night > .95 : shot.night < .05, `${fixture.id} actual daylight matches setup`)
    assert.ok(fixture.wet ? shot.wet > .95 : shot.wet < .05, `${fixture.id} actual wetness matches setup`)
    if (fixture.route === 'pursuit') {
      assert.ok(shot.stars >= 2 && shot.police >= 2 && shot.nearbyTraffic >= 8, `${fixture.id} retained pursuit workload`)
    }
  }
  if (fixture.route) {
    assert.equal(batch.first.vehicle, 'Courier', fixture.id)
    assert.equal(batch.last.vehicle, 'Courier', fixture.id)
    assert.ok(batch.last.odometer > batch.first.odometer, `${fixture.id} moved along the road`)
  } else {
    assert.ok(Math.hypot(batch.first.x - fixture.x, batch.first.z - fixture.z) < .05, `${fixture.id} held its actor position`)
    assert.ok(Math.hypot(batch.last.x - batch.first.x, batch.last.z - batch.first.z) < .05, `${fixture.id} remained stationary`)
  }
}

function addMismatch(id, message) {
  report.mismatches.push({id, message})
  console.error('FAIL', id, message)
}

function compare(scene) {
  const before = baseline.scenes.find(previous => previous.fixture.id === scene.fixture.id)
  assert.ok(before, `Missing baseline for ${scene.fixture.id}`)
  assert.deepEqual(scene.fixture, before.fixture)
  const start = scene.first, from = before.first
  const tolerance = scene.fixture.route ? 2 : .08
  assert.ok(Math.hypot(start.camera.x - from.camera.x, start.camera.y - from.camera.y, start.camera.z - from.camera.z) < tolerance,
    `${scene.fixture.id} holds the matched camera position: ${JSON.stringify({before: from.camera, after: start.camera})}`)
  const angle = start.viewYaw - from.viewYaw
  assert.ok(Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) < .05, `${scene.fixture.id} matched camera direction`)
  assert.ok(Math.abs(start.hour - from.hour) < .1, `${scene.fixture.id} matched lighting time`)
  assert.ok(Math.abs(start.wet - from.wet) < .05, `${scene.fixture.id} matched wetness`)
  scene.change = {draws: scene.draws.median - before.draws.median, triangles: scene.triangles.median - before.triangles.median,
    meanMs: scene.timing.mean - before.timing.mean, medianMs: scene.timing.median - before.timing.median,
    p95Ms: scene.timing.p95 - before.timing.p95}
}

function timing(intervals) {
  return {...distribution(intervals), mean: intervals.reduce((sum, value) => sum + value, 0) / intervals.length}
}

async function measureScene(page, fixture) {
  const blocks = []
  if (fixture.route) await page.keyboard.down('KeyW')
  try {
    for (let round = 0; round < rounds; round++) {
      const windows = [], intervals = []
      while (intervals.length < frameCount) {
        const remaining = frameCount - intervals.length
        const batch = await captureWindow(page, fixture, fixture.route ? Math.max(8, remaining) : remaining)
        validate(fixture, batch)
        windows.push(batch)
        intervals.push(...batch.intervals)
      }
      blocks.push({timing: timing(intervals), windows})
    }
    const windows = blocks.flatMap(block => block.windows)
    const intervals = windows.flatMap(window => window.intervals)
    const scene = {fixture, first: windows[0].first, last: windows.at(-1).last, frames: intervals.length, blocks,
      timing: {mean: timing(intervals).mean, median: distribution(blocks.map(block => block.timing.median)).median,
        p95: distribution(blocks.map(block => block.timing.p95)).median, pooledP95: distribution(intervals).p95},
      draws: distribution(windows.flatMap(window => window.draws)),
      triangles: distribution(windows.flatMap(window => window.triangles)), screenshot: `${fixture.id}.png`}
    report.scenes.push(scene)
    await page.screenshot({path: resolve(output, scene.screenshot)})
    if (fixture.budget && scene.first.draws > fixture.budget) {
      addMismatch(fixture.id, `First draw calls ${scene.first.draws}, expected at most ${fixture.budget}`)
    }
    if (baseline) {
      try {
        compare(scene)
      } catch (error) {
        addMismatch(fixture.id, error.message)
      }
    }
    console.log(fixture.id, JSON.stringify({firstDraws: scene.first.draws, draws: scene.draws.median,
      triangles: scene.triangles.median, ...scene.timing, change: scene.change}))
  } finally {
    if (fixture.route) await page.keyboard.up('KeyW')
  }
}

await mkdir(output, {recursive: true})
const browser = await launch(mode)
try {
  const page = await browser.newPage({viewport, deviceScaleFactor: 1})
  const observer = observe(page), sockets = []
  page.on('websocket', socket => sockets.push(socket.url()))
  await start(page, '?verify&padverify&quality=performance')
  report.adapter = await adapter(page)
  report.userAgent = await page.evaluate(() => navigator.userAgent)
  if (baseline) {
    for (const key of ['adapter', 'userAgent', 'mode', 'viewport', 'rounds', 'frameCount']) {
      assert.deepEqual(report[key], baseline[key], `Matched ${key}`)
    }
    assert.equal(baseline.scenes.length, fixtures.length, 'Baseline captured every fixture')
  }
  await frames(page, 90)
  for (const fixture of fixtures) await measureScene(page, fixture)
  observer.assertClean()
  assert.deepEqual(sockets, [], 'Offline verification opened no WebSockets')
  assert.equal(report.mismatches.length, 0, 'Canonical budgets and matched scenes')
  console.log(`PASS ${report.scenes.length} matched world scenes`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser.close()
  await writeFile(resolve(output, 'world-detail-metrics.json'), JSON.stringify(report, null, 2))
}
