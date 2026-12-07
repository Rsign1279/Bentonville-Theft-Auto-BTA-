/** Matched software-render captures against an already running production preview. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {adapter, frames, launch, observe, start, url} from './browser.mjs'

const label = process.env.REALISM_LABEL || 'candidate'
const scope = process.env.REALISM_SCOPE || 'all'
assert.ok(['all', 'stack', 'landmarks'].includes(scope), 'REALISM_SCOPE must be all, stack or landmarks')
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const viewport = {width: 1280, height: 720}
const samples = Number(process.env.REALISM_FRAMES || 24)
assert.ok(Number.isInteger(samples) && samples >= 12 && samples <= 120)
const output = resolve(process.env.OUTPUT_DIR || `artifacts/realism-${label}`)
const baseline = process.env.REALISM_BASELINE
  ? JSON.parse(await readFile(resolve(process.env.REALISM_BASELINE), 'utf8')) : null
const report = {label, scope, revision: process.env.REALISM_REVISION || null, url, mode, viewport, samples, scenes: [], mismatches: []}

// Walk-level view input points are held still. The Square eye matches mapData.views.square.
const exterior = [
  {id: 'quiet-square', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .19, hour: 16.15, outdoors: true, budget: 49},
  {id: 'square-signage', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .1, hour: 18.15, outdoors: true},
  {id: 'dusk-horizon', vantage: 'square', eye: [16, 8.3, 28.5], aim: [-9.5, 2.2, -11], hour: 18.8, outdoors: true},
  {id: 'crystal-bridges-approach', x: 410, z: -638, yaw: Math.PI, pitch: .1, hour: 16.15, outdoors: true},
  {id: 'community-center-approach', x: -1270, z: 1649, yaw: 0, pitch: .1, hour: 16.15, outdoors: true},
]
const stackRooms = [
  ['shop', 'Five & Dime', -45.4, 5], ['garage', 'Motor Works', 147, 175.3], ['museum', 'Gallery 02', 429, -651],
  ['diner', 'Ozark Coffee', 5, 45.4], ['gym', 'Stride House', 145, -38],
  ['pool', 'Ozark Hotel Game Room', -57, 45.4], ['home', 'Paper & Ink Loft', -44.6, 22],
  ['station', 'Square Patrol Desk', 52.4, -14], ['outfitter', 'Trailhead Outfitters', -100, 27.1],
  ['roadhouse', 'Hwy 71 Diner', -374.6, 120], ['lobby', 'Crystal Bridges Lobby', 398, -650.6],
  ['precinct', 'Bentonville Police', -127.6, 1], ['commons', 'Bentonville Community Center', -1270, 1660.6],
  ['tigerGym', 'Tiger Gym', 896, 1324.6], ['wolverineGym', 'Wolverine Gym', -2020, -105.4],
]
// Main added these doors after the Phase 5 baseline was captured.
const landmarkRooms = [
  ['library', 'Bentonville Public Library', 110, 469.6],
  ['amazeum', 'Scott Family Amazeum', 865, -630.4],
  ['thaden', 'Thaden Field Terminal', -460.6, 1370],
]
const rooms = scope === 'all' ? [...stackRooms, ...landmarkRooms] : scope === 'stack' ? stackRooms : landmarkRooms
const rainy = {id: 'wet-downtown', x: 7, z: 33, yaw: -Math.PI / 2, pitch: .16, hour: 22.1, wet: true, outdoors: true}
const heavy = {id: 'staged-rainy-chase', staged: true, hour: 22.1, wet: true, outdoors: true, budget: 58}

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return {
    first: values[0], min: sorted[0], median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1),
  }
}

async function frameSeries(page, requested, staged = false) {
  return page.evaluate(({requested, staged}) => new Promise((done, fail) => {
    const game = window.__game
    if (staged) game.stress()
    const started = game.clock(), warmup = staged ? .25 : 0
    const intervals = [], draws = [], triangles = []
    let first, sampleStart, previous, frame
    const timeout = setTimeout(() => {
      cancelAnimationFrame(frame)
      fail(new Error('Realism frame sample did not finish'))
    }, 90000)
    function compact(value) {
      const {screen, x, z, yaw, viewYaw, interior, vehicle, hour, night, wet, stars, police,
        nearbyTraffic, width, height, quality, resolution, shadows, drawDistance, autoResolution} = value
      return {screen, x, z, yaw, viewYaw, interior, vehicle, hour, night, wet, stars, police,
        nearbyTraffic, width, height, quality, resolution, shadows, drawDistance, autoResolution}
    }
    function record(now) {
      const time = game.clock()
      if (!first && time - started + 1e-8 >= warmup) {
        first = compact(game.debug())
        sampleStart = time
        previous = now
      } else if (first) {
        const snapshot = game.debug()
        intervals.push(now - previous)
        draws.push(snapshot.draws)
        triangles.push(snapshot.triangles)
        previous = now
        if (intervals.length >= requested || (staged && time - sampleStart >= 1.65)) {
          clearTimeout(timeout)
          done({first, last: compact(snapshot), intervals, draws, triangles})
          return
        }
      }
      frame = requestAnimationFrame(record)
    }
    frame = requestAnimationFrame(record)
  }), {requested, staged})
}

function validateFrame(shot, fixture) {
  assert.equal(shot.screen, 'playing', `${fixture.id} is rendered in town gameplay`)
  assert.equal(shot.interior, fixture.room ?? '', `${fixture.id} shows the expected room or street`)
  assert.equal(shot.quality, 'performance')
  assert.equal(shot.autoResolution, false)
  if (mode === 'swiftshader') {
    assert.equal(shot.width, 512)
    assert.equal(shot.height, 288)
    assert.equal(shot.shadows, false)
  }
  if (fixture.wet) {
    assert.ok(shot.wet > .95 && shot.night > .95, `${fixture.id} preserves heavy rain at night`)
  }
  if (fixture.staged) {
    assert.ok(shot.vehicle && shot.stars >= 2 && shot.police >= 2 && shot.nearbyTraffic >= 8,
      `${fixture.id} includes a vehicle, pursuit and staged traffic: ${JSON.stringify(shot)}`)
  }
}

function compare(entry) {
  const before = baseline.scenes.find(scene => scene.id === entry.id)
  assert.ok(before, `Missing baseline scene ${entry.id}`)
  assert.deepEqual(entry.fixture, before.fixture, `Same scene setup for ${entry.id}`)
  for (const key of ['width', 'height', 'resolution', 'quality', 'shadows', 'drawDistance', 'interior', 'vehicle']) {
    assert.equal(entry.start[key], before.start[key], `Same ${key} for ${entry.id}`)
  }
  const motionTolerance = entry.fixture.staged ? 2 : .05
  assert.ok(Math.hypot(entry.start.x - before.start.x, entry.start.z - before.start.z) <= motionTolerance,
    `Matched actor positions for ${entry.id}`)
  const yawChange = entry.start.viewYaw - before.start.viewYaw
  assert.ok(Math.abs(Math.atan2(Math.sin(yawChange), Math.cos(yawChange))) < .05, `Matched camera yaw for ${entry.id}`)
  assert.ok(Math.abs(entry.start.hour - before.start.hour) < .2, `Matched time of day for ${entry.id}`)
  assert.ok(Math.abs(entry.start.wet - before.start.wet) < .09, `Matched road wetness for ${entry.id}`)
  const change = {
    draws: entry.draws.median - before.draws.median,
    triangles: entry.triangles.median - before.triangles.median,
    meanMs: entry.meanMs - before.meanMs,
    p95Ms: entry.p95Ms - before.p95Ms,
  }
  entry.change = change
  assert.ok(change.draws <= 4, `${entry.id} stays within four draw calls of its matched baseline`)
}

async function capture(page, fixture) {
  const batches = []
  let count = 0
  if (fixture.staged) await page.keyboard.down('w')
  try {
    do {
      const batch = await frameSeries(page, samples - count, fixture.staged)
      validateFrame(batch.first, fixture)
      validateFrame(batch.last, fixture)
      batches.push(batch)
      count += batch.intervals.length
    } while (count < samples)
    const intervals = batches.flatMap(batch => batch.intervals)
    const sorted = [...intervals].sort((a, b) => a - b)
    const scene = {
      id: fixture.id, fixture, samples: count,
      meanMs: intervals.reduce((total, value) => total + value, 0) / count,
      p95Ms: sorted[Math.ceil(.95 * count) - 1],
      draws: summary(batches.flatMap(batch => batch.draws)),
      triangles: summary(batches.flatMap(batch => batch.triangles)),
      start: batches[0].first, end: batches.at(-1).last,
      screenshot: `${fixture.id}.png`,
    }
    report.scenes.push(scene)
    await page.screenshot({path: resolve(output, scene.screenshot)})
    let status = 'PASS'
    try {
      if (fixture.budget) assert.ok(scene.draws.first <= fixture.budget,
        `${fixture.id} starts within ${fixture.budget} draw calls: ${JSON.stringify(scene.draws)}`)
      if (baseline) compare(scene)
    } catch (error) {
      status = 'FAIL'
      report.mismatches.push({id: fixture.id, message: error.message})
      console.error(error.message)
    }
    console.log(status, scene.id, JSON.stringify({draws: scene.draws.median, triangles: scene.triangles.median,
      meanMs: scene.meanMs, p95Ms: scene.p95Ms, change: scene.change}))
    return scene
  } finally {
    if (fixture.staged) await page.keyboard.up('w')
  }
}

async function place(page, fixture) {
  await page.evaluate(fixture => {
    const game = window.__game
    if (fixture.vantage) game.vantage(fixture.vantage)
    else game.look(fixture.x, fixture.z, fixture.yaw, fixture.pitch)
    game.setHour(fixture.hour)
    if (fixture.wet) game.rain()
    if (fixture.face) document.getElementById('world').dispatchEvent(new MouseEvent('mousemove', {
      bubbles: true, buttons: 2, movementX: Math.round(Math.PI / .0026),
    }))
  }, fixture)
  await frames(page, fixture.face ? 16 : 6)
}

await mkdir(output, {recursive: true})
const browser = await launch(mode)
try {
  const page = await browser.newPage({viewport, deviceScaleFactor: 1})
  page.setDefaultTimeout(90000)
  const observer = observe(page)
  const sockets = []
  page.on('websocket', socket => sockets.push(socket.url()))
  await start(page, '?verify&quality=performance')
  report.adapter = await adapter(page)
  if (baseline) {
    assert.equal(mode, baseline.mode)
    assert.equal(report.adapter, baseline.adapter)
    assert.deepEqual(viewport, baseline.viewport)
    assert.equal(samples, baseline.samples)
  }
  if (scope !== 'landmarks') {
    for (const fixture of exterior) {
      await page.evaluate(() => window.__game.reset())
      await place(page, fixture)
      await capture(page, fixture)
    }
  }
  for (const [room, name, x, z] of rooms) {
    await page.evaluate(([x, z]) => {
      window.__game.reset()
      window.__game.travel(x, z)
    }, [x, z])
    await frames(page, 2)
    await page.keyboard.press('f')
    await page.waitForFunction(room => window.__game.debug().interior === room, room)
    const entry = await page.evaluate(() => window.__game.debug())
    const fixture = {id: `inside-${room}`, room, name, door: [x, z], x: entry.x, z: entry.z - 1.2,
      yaw: Math.PI, pitch: .08, hour: 15.2}
    await place(page, fixture)
    const scene = await capture(page, fixture)
    if (room === 'shop') {
      const face = {id: 'face-close-up', room, x: entry.x, z: entry.z + 1.7, yaw: 0,
        pitch: -.12, hour: 15.2, face: true}
      await place(page, face)
      await page.waitForFunction(() => Math.abs(window.__game.debug().viewYaw) > 2.9)
      await capture(page, face)
    }
    // The indoor exit is 2.9 meters back from the actor's entry position.
    await page.evaluate(([x, z]) => window.__game.travel(x, z), [entry.x, entry.z + 2.6])
    await frames(page, 2)
    await page.keyboard.press('f')
    await page.waitForFunction(() => window.__game.debug().interior === '', null, {timeout: 5000})
    const street = await page.evaluate(() => {
      const {x, z} = window.__game.debug()
      return {x, z}
    })
    assert.ok(Math.hypot(street.x - x, street.z - z) < 4, `${name} returns to its outside door`)
    scene.doorway = {entry: {x: entry.x, z: entry.z}, street}
  }
  if (scope !== 'landmarks') {
    await page.evaluate(() => window.__game.reset())
    await place(page, rainy)
    await capture(page, rainy)
    await capture(page, heavy)
  }
  observer.assertClean()
  assert.deepEqual(sockets, [], 'Offline realism probes made no WebSocket connections')
  if (baseline) assert.equal(report.scenes.length, baseline.scenes.length)
  assert.equal(report.mismatches.length, 0, 'All matched scenes met their rendering budgets')
  console.log(`PASS ${report.scenes.length} realism scenes, including ${rooms.length} interiors entered and exited with F`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser.close()
  await writeFile(resolve(output, 'realism-metrics.json'), JSON.stringify(report, null, 2))
}
