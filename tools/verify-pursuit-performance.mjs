/** Measure the same playable chase setups against immutable production builds. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {adapter, frames, launch, observe, start, url} from './browser.mjs'

const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const viewport = {width: 1280, height: 720}
const rounds = Number(process.env.PURSUIT_ROUNDS || 3)
const frameCount = Number(process.env.PURSUIT_FRAMES || 72)
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/pursuit-performance')
const baseline = process.env.PURSUIT_BASELINE
  ? JSON.parse(await readFile(resolve(process.env.PURSUIT_BASELINE), 'utf8')) : null
const requireAdvanced = baseline !== null || process.env.PURSUIT_REQUIRE_ADVANCED === '1'
const fixtures = [
  // Re-stage before sustained flight can earn another star.
  {id: 'two-star-central-avenue', stars: 2, warmup: .25, window: .72},
  {id: 'six-star-central-avenue', stars: 6, warmup: 1.05, window: 1.65},
]
const selected = process.env.PURSUIT_ONLY
  ? process.env.PURSUIT_ONLY.split(',') : fixtures.map(fixture => fixture.id)
const sixStarSave = {
  version: 1, x: 14, z: 33, yaw: -Math.PI / 2, cash: 225, health: 100, armor: 0,
  hour: 22.1, stars: 6, activities: {},
  vehicle: {kind: 'Courier', color: 0x306365, damage: 0, odometer: 0},
  regional: {regionalPursuit: true},
}
assert.ok(Number.isInteger(rounds) && rounds >= 3 && rounds <= 9, 'PURSUIT_ROUNDS must be 3–9')
assert.ok(Number.isInteger(frameCount) && frameCount >= 48 && frameCount <= 240, 'PURSUIT_FRAMES must be 48–240')
assert.ok(new Set(selected).size === selected.length &&
  selected.every(id => fixtures.some(fixture => fixture.id === id)), 'PURSUIT_ONLY must contain known, unique scene IDs')

const report = {samplerVersion: 2, revision: process.env.PURSUIT_REVISION || null, url, mode, viewport, rounds, frameCount, requireAdvanced, timings: []}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = ratio => sorted[Math.ceil(sorted.length * ratio) - 1]
  return {mean: values.reduce((sum, value) => sum + value, 0) / values.length, median: at(.5), p95: at(.95)}
}

function inspectBatch(page, fixture, count) {
  return page.evaluate(({fixture, count, sixStarSave, requireAdvanced}) => new Promise((done, fail) => {
    const game = window.__game
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, {code}))
    if (fixture.stars === 2) {
      // The stock stress fixture stages the same twelve vehicles on both builds.
      game.stress()
    } else {
      // Load an existing-style regional save through Continue on both builds.
      // This seeds six stars on the baseline without using any candidate hook.
      key('keydown', 'KeyP')
      key('keyup', 'KeyP')
      const quit = document.querySelector('button[data-action="quit"]')
      if (!quit || game.debug().screen !== 'pause') throw new Error('Save & quit was unavailable')
      quit.click()
      localStorage.setItem('ozark-after-hours.slot.1', JSON.stringify(sixStarSave))
      const resume = document.querySelector('button[data-action="continue"]')
      if (!resume || game.debug().screen !== 'main') throw new Error('Continue game was unavailable')
      resume.click()
      game.rain()
    }
    const advanced = Boolean(game.pursuitBenchmark?.(fixture.stars))
    if (requireAdvanced && !advanced) throw new Error('Candidate did not enter the advanced pursuit engine')
    key('keydown', 'KeyW')
    const started = game.clock()
    const intervals = [], draws = [], triangles = []
    let first, sampledAt, previous, previousFrame = game.debug().frames, raf
    const timeout = setTimeout(() => {
      key('keyup', 'KeyW')
      cancelAnimationFrame(raf)
      fail(new Error(`Frame timeout: ${fixture.id}`))
    }, 90000)

    function snapshot(shot) {
      const {frames, screen, interior, x, z, viewYaw, vehicle, odometer, hour, night, wet, stars, police, nearbyTraffic,
        quality, resolution, width, height, shadows, drawDistance, autoResolution, draws, triangles} = shot
      return {frames, screen, interior, x, z, viewYaw, vehicle, odometer, hour, night, wet, stars, police, nearbyTraffic, advanced,
        quality, resolution, width, height, shadows, drawDistance, autoResolution, draws, triangles,
        camera: window.__padProof().camera}
    }

    function sample(timestamp) {
      const shot = game.debug()
      if (shot.frames === previousFrame) {
        raf = requestAnimationFrame(sample)
        return
      }
      if (first && (shot.frames !== previousFrame + 1 || shot.screen !== 'playing' || shot.draws <= 0 || shot.stars !== fixture.stars)) {
        key('keyup', 'KeyW')
        clearTimeout(timeout)
        fail(new Error(`Expected a consecutive gameplay render: ${fixture.id}, ${previousFrame} to ${shot.frames}, ${shot.screen}, ${shot.draws} draws, ${shot.stars} stars`))
        return
      }
      previousFrame = shot.frames
      const time = game.clock()
      if (!first && time - started + 1e-8 >= fixture.warmup) {
        first = snapshot(shot)
        sampledAt = time
        previous = timestamp
      } else if (first) {
        intervals.push(timestamp - previous)
        draws.push(shot.draws)
        triangles.push(shot.triangles)
        previous = timestamp
        if (intervals.length >= count || time - sampledAt >= fixture.window) {
          key('keyup', 'KeyW')
          clearTimeout(timeout)
          done({first, last: snapshot(shot), intervals, draws, triangles})
          return
        }
      }
      raf = requestAnimationFrame(sample)
    }
    raf = requestAnimationFrame(sample)
  }), {fixture, count, sixStarSave, requireAdvanced})
}

function validate(fixture, batch) {
  for (const shot of [batch.first, batch.last]) {
    const resolution = mode === 'swiftshader' ? .4 : .7
    const context = `${fixture.id}: ${JSON.stringify(shot)}`
    assert.equal(shot.screen, 'playing', context)
    assert.equal(shot.interior, '', context)
    assert.equal(shot.vehicle, 'Courier', context)
    assert.equal(shot.stars, fixture.stars, context)
    if (requireAdvanced) assert.equal(shot.advanced, true, context)
    assert.equal(shot.quality, 'performance', context)
    assert.equal(shot.resolution, resolution, context)
    assert.equal(shot.width, Math.floor(viewport.width * resolution), context)
    assert.equal(shot.height, Math.floor(viewport.height * resolution), context)
    assert.equal(shot.shadows, false, context)
    assert.equal(shot.drawDistance, 180, context)
    assert.equal(shot.autoResolution, false, context)
    assert.ok(shot.wet > .95 && shot.night > .95 && shot.police >= 2 && shot.nearbyTraffic >= 8, context)
    assert.ok(shot.draws > 0 && shot.triangles > 0 && Object.values(shot.camera).every(Number.isFinite), context)
  }
  assert.equal(batch.last.frames - batch.first.frames, batch.intervals.length, `${fixture.id} measures consecutive rendered frames`)
  assert.ok(batch.intervals.every(duration => Number.isFinite(duration) && duration > 0), `${fixture.id} samples positive frame intervals`)
  if (batch.intervals.length > 2) {
    assert.ok(batch.last.odometer > batch.first.odometer, `${fixture.id} drives while being measured`)
  }
}

function compare(scene) {
  const before = baseline.timings.find(previous => previous.fixture.id === scene.fixture.id)
  assert.ok(before, `Missing baseline for ${scene.fixture.id}`)
  assert.deepEqual(scene.fixture, before.fixture)
  for (const [i, block] of scene.blocks.entries()) {
    const now = block.windows[0].first, reference = before.blocks[i].windows[0].first
    const {camera: a} = now, {camera: b} = reference
    const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    const turn = now.viewYaw - reference.viewYaw
    assert.ok(distance < 2, `${scene.fixture.id} round ${i + 1}: camera shifted ${distance.toFixed(3)} m`)
    assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < .05, `${scene.fixture.id} camera direction`)
    assert.ok(Math.abs(now.hour - reference.hour) < .1 && Math.abs(now.wet - reference.wet) < .05,
      `${scene.fixture.id} matches light and weather`)
  }
  scene.change = {
    meanMs: scene.timing.mean - before.timing.mean,
    medianMs: scene.timing.median - before.timing.median,
    p95Ms: scene.timing.p95 - before.timing.p95,
    draws: scene.draws.median - before.draws.median,
    triangles: scene.triangles.median - before.triangles.median,
  }
}

async function measure(browser, fixture) {
  const page = await browser.newPage({viewport, deviceScaleFactor: 1})
  const observer = observe(page)
  const blocks = []
  try {
    await start(page, '?verify&padverify&quality=performance')
    report.adapter ??= await adapter(page)
    report.userAgent ??= await page.evaluate(() => navigator.userAgent)
    await frames(page, 15)
    for (let round = 0; round < rounds; round++) {
      const windows = [], intervals = []
      while (intervals.length < frameCount) {
        const batch = await inspectBatch(page, fixture, frameCount - intervals.length)
        validate(fixture, batch)
        windows.push(batch)
        intervals.push(...batch.intervals)
      }
      assert.equal(intervals.length, frameCount, `${fixture.id} round ${round + 1} measures exactly ${frameCount} frames`)
      blocks.push({windows, timing: distribution(intervals)})
    }
    const windows = blocks.flatMap(block => block.windows)
    const intervals = windows.flatMap(batch => batch.intervals)
    const scene = {
      fixture, blocks, first: windows[0].first, last: windows.at(-1).last, frames: intervals.length,
      timing: {mean: distribution(intervals).mean,
        median: distribution(blocks.map(block => block.timing.median)).median,
        p95: distribution(blocks.map(block => block.timing.p95)).median,
        pooledP95: distribution(intervals).p95},
      draws: distribution(windows.flatMap(batch => batch.draws)),
      triangles: distribution(windows.flatMap(batch => batch.triangles)),
      screenshot: `${fixture.id}.png`,
    }
    report.timings.push(scene)
    await page.screenshot({path: resolve(output, scene.screenshot)})
    observer.assertClean()
    if (baseline) compare(scene)
    console.log(fixture.id, JSON.stringify({firstDraws: scene.first.draws, draws: scene.draws.median,
      triangles: scene.triangles.median, police: scene.first.police, engine: scene.first.advanced ? 'advanced' : 'legacy',
      ...scene.timing, change: scene.change}))
  } finally {
    await page.close()
  }
}

await mkdir(output, {recursive: true})
const browser = await launch(mode)
try {
  if (baseline) for (const field of ['samplerVersion', 'mode', 'viewport', 'rounds', 'frameCount']) {
    assert.deepEqual(report[field], baseline[field], `Matched setting: ${field}`)
  }
  for (const fixture of fixtures) if (selected.includes(fixture.id)) await measure(browser, fixture)
  if (baseline) for (const field of ['adapter', 'userAgent']) {
    assert.equal(report[field], baseline[field], `Matched renderer: ${field}`)
  }
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser.close()
  await writeFile(resolve(output, 'pursuit-metrics.json'), JSON.stringify(report, null, 2) + '\n')
}
