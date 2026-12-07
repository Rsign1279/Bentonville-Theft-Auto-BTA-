/** Landmark doorway, persistence, screenshot and matched draw-budget checks. */
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {adapter, frames, launch, observe, settings, start, state, url} from './browser.mjs'

const viewport = {width: 1280, height: 720}
const query = '?verify&padverify&quality=performance'
const renderer = process.env.VERIFY_RENDERER || 'swiftshader'
const lane = process.env.REFERENCE_LANDMARK_LANE || 'all'
const label = process.env.REFERENCE_LANDMARK_LABEL || 'candidate'
const revision = process.env.REFERENCE_LANDMARK_REVISION || null
const output = resolve(process.env.OUTPUT_DIR || `artifacts/reference-landmarks-${label}`)
const rounds = Number(process.env.REFERENCE_LANDMARK_ROUNDS || 3)
const count = Number(process.env.REFERENCE_LANDMARK_FRAMES || 60)
const baseline = process.env.REFERENCE_LANDMARK_BASELINE
  ? JSON.parse(await readFile(resolve(process.env.REFERENCE_LANDMARK_BASELINE), 'utf8')) : null
assert.ok(['all', 'runtime', 'perf', 'capture'].includes(lane), 'REFERENCE_LANDMARK_LANE must be all, runtime, perf or capture')
assert.ok(Number.isInteger(rounds) && rounds >= 3 && rounds <= 10, 'Three to ten timing rounds are supported')
assert.ok(Number.isInteger(count) && count >= 48 && count <= 240, '48 to 240 rendered frame intervals per round')

const runtime = [
  {room: 'lobby', name: 'Crystal Bridges Lobby', door: [398, -650.6], yaw: Math.PI,
    service: {point: [6800, 6194.4], prompt: 'Pick up a gallery map', text: /Admission is free/}},
  {room: 'museum', name: 'Crystal Bridges', door: [429, -651], exit: [429, -649.5], yaw: Math.PI,
    service: {point: [6380, 6185.5], prompt: 'Read the exhibit label', text: /Pond at Dusk/}},
  {room: 'commons', campus: 'commons', name: 'Bentonville Community Center', door: [-1270, 1660.6], yaw: 0,
    service: {point: [7042.5, 6189], prompt: 'Take free throws', field: 'shots'}},
  {room: 'tigerGym', campus: 'tigers', name: 'Bentonville High · Tiger Gym', title: 'Bentonville High School',
    door: [896, 1324.6], yaw: Math.PI, service: {point: [7120, 6191.6], prompt: 'Take free throws', field: 'shots'}},
  {room: 'wolverineGym', campus: 'wolverines', name: 'West High · Wolverine Gym', title: 'Bentonville West High School',
    door: [-2020, -105.4], yaw: Math.PI, service: {point: [7190, 6191.6], prompt: 'Take free throws', field: 'shots'}},
]

const referenceViews = [
  {id: 'cb-1', eye: [352, 94, -615], aim: [332, 3, -751], hour: 18.58, timed: true},
  {id: 'cb-2', eye: [450, 126, -903], aim: [335, 5, -746], hour: 14.8},
  {id: 'commons-3', eye: [-1323, 2.9, 1625], aim: [-1268, 3.7, 1657], hour: 15.2, timed: true},
  {id: 'commons-4', eye: [-1222, 2.8, 1793], aim: [-1268, 5.2, 1735], hour: 15.2},
  {id: 'tiger-5', eye: [1020, 230, 1388], aim: [912, 0, 1388], hour: 15.2},
  {id: 'tiger-6', eye: [840, 2.1, 1341], aim: [890, 5.3, 1319], hour: 15.2, timed: true},
  {id: 'west-7', eye: [-2124, 38, -40], aim: [-2053, 5, -126], hour: 15.2, timed: true},
]
const selection = process.env.REFERENCE_LANDMARK_ONLY?.split(',') ?? referenceViews.map(view => view.id)
assert.ok(selection.length && new Set(selection).size === selection.length &&
  selection.every(id => referenceViews.some(view => view.id === id)), 'Unknown or repeated reference view ID')

const report = {label, revision, url, renderer, viewport, lane, rounds, count, runtime: [], scenes: [], captures: [], failures: []}
const slot = 'ozark-after-hours.slot.1'
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

async function hold(page, key, action) {
  await page.keyboard.down(key)
  try { return await action() }
  finally { await page.keyboard.up(key) }
}

async function openRoom(page, fixture) {
  const [x, z] = fixture.door
  const {yaw} = fixture
  await page.evaluate(({x, z, yaw}) => {
    window.__game.reset()
    window.__game.travel(x, z, yaw)
  }, {x: x - Math.sin(yaw) * 4.35, z: z - Math.cos(yaw) * 4.35, yaw})
  await frames(page, 5)
  const outside = await state(page)
  assert.equal(outside.interior, '', `${fixture.name} starts outside`)
  assert.notEqual(outside.prompt, `Enter ${fixture.name}`, `${fixture.name} starts beyond door range`)
  if (fixture.campus) await safeZone(page, fixture)
  const exterior = await capture(page, `runtime-${fixture.room}-entrance`)

  await hold(page, 'KeyW', () => prompt(page, `Enter ${fixture.name}`))
  const approach = await state(page)
  assert.ok(distance(approach, outside) > .65 && distance(approach, {x, z}) < 3.45,
    `${fixture.name} has a walkable public approach`)
  await page.keyboard.press('f')
  await inRoom(page, fixture.room)
  const entry = await state(page)

  await hold(page, 'KeyW', () => page.waitForFunction(t => window.__game.clock() - t >= .42,
    entry.simulationSeconds, {timeout: 15000}))
  const walked = await state(page)
  assert.equal(walked.interior, fixture.room)
  assert.ok(entry.z - walked.z > .45, `${fixture.name} has a walkable route from the indoor spawn`)
  if (fixture.campus) await safeZone(page, fixture)
  return {exterior, approach, walked}
}

function prompt(page, value) {
  return page.waitForFunction(text => window.__game.debug().prompt === text, value, {timeout: 18000})
}

function inRoom(page, room) {
  return page.waitForFunction(room => window.__game.debug().interior === room, room, {timeout: 18000})
}

async function safeZone(page, fixture) {
  const label = `Safe zone · ${fixture.title || fixture.name}`
  await page.waitForFunction(({campus, label}) => {
    const zone = window.__game.landmarks()
    return zone.campus === campus && zone.district === label && !zone.combat
  }, {campus: fixture.campus, label})
  const health = (await state(page)).health
  for (const key of ['b', 't', 'n', 'o', 'g']) await page.keyboard.press(key)
  const zone = await page.evaluate(() => window.__game.landmarks())
  assert.equal(zone.gearVisible, false, `${fixture.name} keeps practice gear stowed`)
  const player = await state(page)
  assert.equal(player.stars, 0, `${fixture.name} stays free of patrol pressure`)
  assert.equal(player.health, health, `${fixture.name} keeps the player safe`)
}

async function resume(page, fixture) {
  await page.keyboard.press('p')
  await page.waitForFunction(() => window.__game.debug().screen === 'pause')
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot)
  assert.equal(saved.activities.interior, fixture.room, 'Pausing persists the actual room')
  assert.equal(saved.vehicle, null, 'Room save remains on foot')
  await page.reload({waitUntil: 'networkidle'})
  await page.getByRole('button', {name: 'Continue game', exact: true}).click()
  await page.waitForFunction(room => {
    const game = window.__game.debug()
    return game.screen === 'playing' && game.interior === room
  }, fixture.room)
  await frames(page, 10)
  const restored = await state(page)
  assert.ok(distance(saved, restored) < .15, `${fixture.name} resumes at the saved position`)
  assert.equal(restored.yaw, saved.yaw, `${fixture.name} resumes facing the saved direction`)
  assert.equal(restored.cash, saved.cash, `${fixture.name} preserves save progress`)
  assert.equal(restored.health, saved.health, `${fixture.name} preserves health`)
  if (fixture.campus) await safeZone(page, fixture)
  return restored
}

async function visitService(page, fixture, restored) {
  const {service} = fixture
  await page.evaluate(([x, z]) => window.__game.travel(x, z, Math.PI), service.point)
  await prompt(page, service.prompt)
  const before = service.field && await page.evaluate(field => window.__game.landmarks()[field], service.field)
  await page.keyboard.press('f')
  if (service.field) {
    await page.waitForFunction(({field, before}) => window.__game.landmarks()[field] > before,
      {field: service.field, before})
  } else {
    await page.getByText(service.text).first().waitFor({state: 'visible'})
  }
  await page.evaluate(({x, z, yaw}) => window.__game.travel(x, z, yaw), restored)
}

async function capture(page, id) {
  const filename = `${id}.png`
  const png = await page.screenshot({path: resolve(output, filename)})
  const palette = await page.evaluate(async png => {
    const bitmap = await createImageBitmap(await (await fetch(png)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = 32; canvas.height = 18
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0, 32, 18)
    bitmap.close()
    const {data} = context.getImageData(0, 0, 32, 18)
    const colors = new Set()
    for (let y = 3; y < 15; y++) for (let x = 5; x < 27; x++) {
      const i = (y * 32 + x) * 4
      colors.add((data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4))
    }
    return colors.size
  }, `data:image/png;base64,${png.toString('base64')}`)
  assert.ok(palette > 10, `${id} screenshot shows rendered scene detail (${palette} center colors)`)
  return {filename, palette}
}

async function runtimeChecks(browser) {
  const context = await browser.newContext({viewport})
  try {
    const page = await context.newPage()
    const clean = observe(page)
    await start(page, query)
    await page.waitForFunction(() => window.__game?.debug().screen === 'playing')
    report.runtimeAdapter = await checkAdapter(page)
    for (const fixture of runtime) {
      const {exterior, approach, walked} = await openRoom(page, fixture)
      const restored = await resume(page, fixture)
      const interior = await capture(page, `runtime-${fixture.room}-interior`)
      await visitService(page, fixture, restored)
      await hold(page, 'KeyS', () => prompt(page, 'Return to the street'))
      await page.keyboard.press('f')
      await inRoom(page, '')
      const street = await state(page)
      const [exitX, exitZ] = fixture.exit ?? fixture.door
      assert.ok(distance(street, {x: exitX, z: exitZ}) < .85,
        `${fixture.name} exits through its original public door`)
      report.runtime.push({room: fixture.room, campus: fixture.campus, exterior, interior,
        approach: {x: approach.x, z: approach.z}, walked: {x: walked.x, z: walked.z},
        restored: {x: restored.x, z: restored.z}, street: {x: street.x, z: street.z}, service: fixture.service.prompt})
      console.log(`PASS ${fixture.name} exterior, entry, indoor walk, save/continue, public activity and exit${fixture.campus ? ' in the safe zone' : ''}`)
    }
    clean.assertClean()
  } finally { await context.close() }
}

async function checkAdapter(page) {
  const name = await adapter(page)
  assert.ok(name, 'A real WebGL adapter is active')
  assert.equal(/swiftshader|llvmpipe|software/i.test(name), renderer === 'swiftshader', `Unexpected adapter: ${name}`)
  return name
}

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = fraction => sorted[Math.ceil(sorted.length * fraction) - 1]
  return {median: at(.5), p95: at(.95), max: sorted.at(-1),
    mean: values.reduce((total, value) => total + value, 0) / values.length}
}

function sample(page, fixture, count) {
  return page.evaluate(({fixture, count}) => new Promise((done, reject) => {
    const game = window.__game
    game.landmarkView({eye: fixture.eye, aim: fixture.aim, hour: fixture.hour})
    const firstFrame = game.debug().renderTiming.frames
    const intervals = [], draws = [], triangles = []
    let previous, frame, first, current
    const timeout = setTimeout(() => {
      cancelAnimationFrame(frame)
      reject(new Error(`Timed out waiting for actual render frames in ${fixture.id}`))
    }, 90000)
    function tick(timestamp) {
      const shot = game.debug()
      const rendered = shot.renderTiming.frames
      if (rendered > firstFrame + 24 && (previous === undefined || rendered > current.rendered)) {
        const {screen, interior, vehicle, width, height, quality, resolution, autoResolution,
          drawDistance, shadows, hour, wet, night, renderTiming} = shot
        current = {screen, interior, vehicle, width, height, quality, resolution, autoResolution,
          drawDistance, shadows, hour, wet, night, camera: window.__padProof().camera, rendered,
          prepareMs: renderTiming.prepareMs, submitMs: renderTiming.submitMs}
        first ??= current
        if (previous !== undefined) {
          intervals.push(timestamp - previous)
          draws.push(shot.draws)
          triangles.push(shot.triangles)
        }
        previous = timestamp
        if (intervals.length >= count) {
          clearTimeout(timeout)
          done({first, last: current, intervals, draws, triangles})
          return
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }), {fixture, count})
}

function validate(fixture, scene) {
  for (const block of scene.blocks) {
    for (const frame of [block.first, block.last]) {
      assert.equal(frame.screen, 'playing')
      assert.equal(frame.interior, '')
      assert.equal(frame.vehicle, '')
      assert.equal(frame.quality, 'performance')
      assert.equal(frame.drawDistance, 180)
      assert.equal(frame.shadows, false)
      assert.equal(frame.autoResolution, false)
      assert.equal(frame.width, Math.floor(viewport.width * frame.resolution))
      assert.equal(frame.height, Math.floor(viewport.height * frame.resolution))
      const {x, y, z} = frame.camera
      assert.ok(Math.hypot(x - fixture.eye[0], y - fixture.eye[1], z - fixture.eye[2]) < .02,
        `${fixture.id} holds the designated reference camera`)
    }
    assert.equal(block.last.rendered - block.first.rendered, block.intervals.length,
      `${fixture.id} timed every submitted frame`)
    assert.ok(block.draws.every(value => value > 0) && block.triangles.every(value => value > 0),
      `${fixture.id} has actual WebGL scene draws`)
  }
}

function compare(scene) {
  if (!baseline) return
  const before = baseline.scenes.find(previous => previous.fixture.id === scene.fixture.id)
  assert.ok(before, `Missing matched baseline for ${scene.fixture.id}`)
  assert.deepEqual(before.fixture, scene.fixture, `${scene.fixture.id} viewpoint and light are identical`)
  assert.equal(scene.adapter, before.adapter, `${scene.fixture.id} uses the same WebGL adapter`)
  assert.equal(scene.blocks.length, before.blocks.length, `${scene.fixture.id} uses the same warm-up and sample count`)
  for (const [i, block] of scene.blocks.entries()) {
    assert.equal(block.intervals.length, before.blocks[i].intervals.length)
    const old = before.blocks[i].first, current = block.first
    for (const setting of ['quality', 'resolution', 'width', 'height', 'drawDistance', 'shadows', 'autoResolution']) {
      assert.equal(current[setting], old[setting], `${scene.fixture.id} matched ${setting}`)
    }
    for (const setting of ['hour', 'night', 'wet']) {
      assert.ok(Math.abs(current[setting] - old[setting]) < .13, `${scene.fixture.id} matched ${setting}`)
    }
  }
  scene.change = {drawP95: scene.draws.p95 - before.draws.p95, triangles: scene.triangles.median - before.triangles.median,
    meanMs: scene.timing.mean - before.timing.mean, medianMs: scene.timing.median - before.timing.median,
    p95Ms: scene.timing.p95 - before.timing.p95}
  assert.ok(scene.change.drawP95 <= 0,
    `${scene.fixture.id} exceeds the matched baseline draw budget (${scene.draws.p95} > ${before.draws.p95})`)
}

async function exteriorBudget(browser) {
  for (const fixture of referenceViews.filter(view => selection.includes(view.id))) {
    const context = await browser.newContext({viewport})
    try {
      const page = await context.newPage()
      const clean = observe(page)
      await start(page, query)
      await page.waitForFunction(() => window.__game?.debug().screen === 'playing')
      const gl = await checkAdapter(page)
      const blocks = []
      for (let round = 0; round < (fixture.timed ? rounds : 1); round++) {
        blocks.push(await sample(page, fixture, fixture.timed ? count : 16))
      }
      const scene = {fixture, adapter: gl, blocks, draws: summary(blocks.flatMap(block => block.draws)),
        triangles: summary(blocks.flatMap(block => block.triangles)), timing: summary(blocks.flatMap(block => block.intervals)),
        screenshot: await capture(page, fixture.id)}
      report.scenes.push(scene)
      validate(fixture, scene)
      try { compare(scene) }
      catch (error) { report.failures.push({id: fixture.id, message: error.message}) }
      clean.assertClean()
      console.log(`${fixture.id} ${scene.draws.p95} p95 draws, ${scene.triangles.median} median triangles, `+
        `${scene.timing.median.toFixed(2)}/${scene.timing.p95.toFixed(2)} ms p50/p95`)
    } finally { await context.close() }
  }
  assert.deepEqual(report.failures, [], 'All matched exterior draw budgets passed')
}

async function comparisonScreenshots(browser) {
  const context = await browser.newContext({viewport, deviceScaleFactor: 1})
  try {
    const page = await context.newPage()
    const clean = observe(page)
    await start(page, query)
    await settings(page, {resolution: 1, distance: 500})
    await page.waitForFunction(() => window.__game.debug().screen === 'playing')
    report.captureAdapter = await checkAdapter(page)
    await page.addStyleTag({content: '.oz-ui, .oz-phone { visibility: hidden !important }'})
    for (const reference of referenceViews.filter(view => selection.includes(view.id))) {
      const fixture = reference.id === 'commons-3' ? {...reference, eye: [-1324, 2.7, 1648]} : reference
      const takes = [fixture]
      if (fixture.timed && process.env.REFERENCE_LANDMARK_LIGHTS === '1') {
        for (const [light, hour] of [['day', 15.2], ['dusk', 18.58], ['night', 21.15]]) {
          takes.push({...fixture, id: `${fixture.id}-${light}`, hour})
        }
      }
      for (const {id, ...view} of takes) {
        const before = await page.evaluate(view => {
          window.__game.reset()
          window.__game.landmarkView(view)
          return window.__game.debug().renderTiming.frames
        }, view)
        await frames(page, 8)
        const debug = await state(page)
        assert.equal(debug.screen, 'playing')
        assert.equal(debug.quality, 'performance')
        assert.equal(debug.resolution, 1)
        assert.equal(debug.drawDistance, 500)
        assert.equal(debug.width, viewport.width)
        assert.equal(debug.height, viewport.height)
        assert.equal(debug.shadows, false)
        assert.equal(debug.autoResolution, false)
        assert.ok(debug.renderTiming.frames > before)
        const {x, y, z} = await page.evaluate(() => window.__padProof().camera)
        assert.ok(Math.hypot(x - view.eye[0], y - view.eye[1], z - view.eye[2]) < .02)
        report.captures.push({fixture: {id, ...view}, ...(await capture(page, id))})
      }
    }
    clean.assertClean()
  } finally { await context.close() }
}

await mkdir(output, {recursive: true})
const browser = await launch(renderer)
try {
  if (lane === 'all' || lane === 'runtime') await runtimeChecks(browser)
  if (lane === 'all' || lane === 'perf') await exteriorBudget(browser)
  if (lane === 'capture') await comparisonScreenshots(browser)
} catch (error) {
  report.error = String(error)
  throw error
} finally {
  await writeFile(resolve(output, 'reference-landmarks.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
