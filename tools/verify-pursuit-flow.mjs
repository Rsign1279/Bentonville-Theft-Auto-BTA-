import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { adapter, frames, launch, observe, start, state, url } from './browser.mjs'

const output = resolve(process.env.OUTPUT_DIR || 'artifacts/pursuit-flow')
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const only = process.env.PURSUIT_FLOW_ONLY
const query = '?verify&quality=performance'
const settingsKey = 'bta6ix.pursuit-difficulty'
const saveSlot = 'ozark-after-hours.slot.1'
const report = { url, mode, checks: [], screenshots: [], evidence: {} }

const browser = await launch(mode)
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
const observer = observe(page)
page.setDefaultTimeout(30_000)
await mkdir(output, { recursive: true })

const press = key => page.keyboard.press(key)
const until = (predicate, arg, timeout = 30_000) => page.waitForFunction(predicate, arg, { timeout })
const screen = name => until(name => window.__game.debug().screen === name, name)
const proof = () => page.evaluate(() => window.__game.pursuitProof())
const button = name => page.getByRole('button', { name, exact: true })
const hud = name => page.locator(`[data-ui=${name}]`)

function pass(name) {
  report.checks.push(name)
  console.log('PASS', name)
}

async function screenshot(name) {
  const path = resolve(output, `${name}.png`)
  await page.screenshot({ path })
  report.screenshots.push(path)
}

async function reset() {
  await page.evaluate(() => window.__game.reset())
  await screen('playing')
  await until(() => window.__game.debug().stars === 0)
}

async function look(x, z, yaw = Math.PI / 2) {
  await page.evaluate(({ x, z, yaw }) => window.__game.look(x, z, yaw, .23), { x, z, yaw })
  await frames(page, 3)
}

// Positioning only. Offenses and escape actions below still need actual input.
const drive = (x, z, yaw, speed = 0) => page.evaluate(({ x, z, yaw, speed }) => window.__game.drive(x, z, yaw, speed), { x, z, yaw, speed })

async function benchmark(level) {
  await page.evaluate(level => window.__game.pursuitBenchmark(level), level)
  await until(level => window.__game.debug().stars === level && !!window.__game.pursuitProof().pursuit, level)
}

async function settings() {
  await press('p')
  await screen('pause')
  await button('Settings').click()
  const select = page.getByLabel('Police pursuit difficulty')
  await select.waitFor()
  assert.deepEqual(await select.locator('option').allTextContents(), ['Relaxed', 'Standard', 'Challenging'])
  assert.equal(await select.inputValue(), 'standard')
  await select.selectOption('challenging')
  assert.equal(await page.evaluate(key => localStorage.getItem(key), settingsKey), 'challenging')
  await page.reload({ waitUntil: 'networkidle' })
  await button('Settings').click()
  assert.equal(await select.inputValue(), 'challenging', 'The selected difficulty should persist after a full reload')
  await select.selectOption('standard')
  await button('← Back').click()
  await button('Continue game').click()
  await screen('playing')
  pass('Pursuit difficulty offers three choices and persists across a full reload')
}

async function streetIncident() {
  await reset()
  const stock = await page.evaluate(() => window.__game.streetProof().props.find(prop => prop.id === 'west-paper-cart'))
  assert.ok(stock, 'The fictional paper cart still exists in town')
  await look(stock.x - Math.sin(stock.yaw) * 1.8, stock.z - Math.cos(stock.yaw) * 1.8, stock.yaw)
  const before = await state(page)
  await press('f')
  await until(({ cash, id }) => {
    const game = window.__game
    return game.debug().cash === cash && game.streetProof().used.includes(id)
  }, { cash: before.cash + stock.value, id: stock.id })
  await until(() => window.__game.debug().stars > 0 && !!window.__game.pursuitProof().pursuit)
  await until(() => window.__game.hudProof().radar.police > 0)
  const after = await state(page)
  assert.equal(after.cash, before.cash + stock.value)
  assert.equal(after.health, before.health)
  assert.equal(await hud('stars').getAttribute('aria-label'), `Wanted level: ${after.stars} of 6`)
  assert.match(await hud('pursuitLabel').innerText(), /Spotted|Pursuit active|Police searching/i)
  report.evidence.street = { cashIncrease: after.cash - before.cash, stars: after.stars }
  await screenshot('wanted-after-kiosk-incident')
  pass('A real kiosk interaction pays once and starts an active pursuit visible on the radar')
}

async function dispatch() {
  await reset()
  await drive(-708.25, -526, 0, 24)
  await page.evaluate(() => {
    window.__game.stageStreetWalker(-704.8, -490, Math.PI / 2, 0)
    window.__game.stageStreetWalker(-704.8, -470, Math.PI / 2, 1)
  })
  assert.equal((await state(page)).stars, 0)
  await page.keyboard.down('w')
  let queued
  try {
    queued = await (await until(() => {
      const game = window.__game
      const activity = game.pursuitProof()
      const state = game.debug()
      return activity.pendingReports > 0 && state.stars === 0 && state.odometer > 12 &&
        { time: state.simulationSeconds, x: state.x, z: state.z, odometer: state.odometer,
          witness: document.querySelector('[data-ui=toast]').textContent }
    })).jsonValue()
  } finally {
    await page.keyboard.up('w')
  }
  assert.match(queued.witness, /A witness is calling the patrol desk/)
  const received = await (await until(() => {
    const game = window.__game
    const activity = game.pursuitProof()
    const state = game.debug()
    return activity.pursuit?.lastKnown && state.stars > 0 &&
      { time: state.simulationSeconds, x: state.x, z: state.z, lastKnown: activity.pursuit.lastKnown, stars: state.stars }
  })).jsonValue()
  assert.ok(received.time - queued.time >= 1.9, 'A civilian report should take time to reach patrol')
  assert.ok(Math.hypot(received.lastKnown.x - queued.x, received.lastKnown.z - queued.z) < 10, 'The report should describe the incident site')
  assert.ok(Math.hypot(received.lastKnown.x - received.x, received.lastKnown.z - received.z) > 9, 'Dispatch should not know where the player drove after the report')
  await hud('scanner').waitFor()
  assert.ok((await hud('scannerText').textContent()).trim().length > 5, 'Dispatched radio chatter should be captioned in the HUD')
  report.evidence.dispatch = { queued, received, caption: await hud('scannerText').textContent() }
  await screenshot('scanner-and-active-dispatch')
  pass('Real driving queues a civilian report before stars, and dispatch uses the incident location and scanner HUD')
}

async function arrest() {
  await reset()
  const before = await state(page)
  // The established field fixture stages two officers nearby. Leave the real
  // sight checks, proximity timer, canvas updates, and outcome handler running.
  await page.evaluate(() => {
    window.__game.fieldFixture('capture')
    window.__game.pursuitBenchmark(2)
  })
  await until(() => window.__game.debug().policeUnits.filter(unit => unit.foot).length === 2)
  await hud('arrest').waitFor()
  await screenshot('arrest-risk')
  await page.getByRole('heading', { name: 'Stopped by Patrol', exact: true }).waitFor({ timeout: 40_000 })
  const recovery = page.locator('[data-incident-recovery]')
  assert.match(await recovery.textContent(), /Released at the patrol station.*In-game fine.*\$55/i)
  const caption = await page.locator('[data-incident-scanner]').textContent()
  assert.match(caption, /^Patrol · The pursuit has stopped\./)
  const after = await state(page)
  const { station } = await proof()
  assert.ok(Math.hypot(after.x - station.x, after.z - station.z) < 4.1, 'The player should be at the patrol station')
  assert.equal(after.cash, before.cash - 55)
  assert.equal(after.stars, 0)
  assert.equal(after.health, 100)
  report.evidence.arrest = { cashBefore: before.cash, cashAfter: after.cash, x: after.x, z: after.z, caption }
  await screenshot('patrol-station-fine')
  await button('Continue').click()
  await screen('playing')
  pass('Nearby officers fill the arrest meter and release the player at the station with the scaled two-star fine')
}

async function enterPaintBay(seen) {
  await page.keyboard.down('w')
  try {
    await until(expected => {
      const { paintBay } = window.__game.pursuitProof()
      return paintBay.inside && paintBay.seen === expected
    }, seen)
  } finally {
    await page.keyboard.up('w')
  }
  await page.keyboard.down('Space')
  try {
    await until(() => Math.abs(window.__game.debug().speed) <= 1.5)
  } finally {
    await page.keyboard.up('Space')
  }
}

async function respray() {
  await reset()
  const { paintBay } = await proof()
  const approach = () => drive(paintBay.x - paintBay.radius - 2, paintBay.z, Math.PI / 2)
  await approach()
  await benchmark(2)
  await until(() => {
    const activity = window.__game.pursuitProof()
    return !activity.paintBay.inside && activity.pursuit?.visible
  })
  await enterPaintBay(true)
  const cash = (await state(page)).cash
  const deniedToast = () => until(() => /Patrol saw this approach/.test(document.querySelector('[data-ui=toast]').textContent))
  await press('f')
  await deniedToast()
  assert.equal((await state(page)).cash, cash, 'A denied respray should not charge the driver')
  assert.equal((await state(page)).stars, 2)
  await screenshot('respray-denied')
  pass('A witnessed respray attempt leaves cash and wanted level unchanged')

  await press('p')
  await screen('pause')
  await button('Save & quit').click()
  await screen('main')
  const watchedEntry = await page.evaluate(slot => JSON.parse(localStorage.getItem(slot)).regional.paintBayWatched, saveSlot)
  assert.equal(watchedEntry, true, 'The save records that patrol witnessed the paint bay entry')
  await page.reload({ waitUntil: 'networkidle' })
  await button('Continue game').click()
  await screen('playing')
  const resumed = await state(page)
  const restoredBay = (await proof()).paintBay
  assert.ok(restoredBay.inside && restoredBay.seen, 'The watched bay entry stays flagged when the drive resumes')
  assert.equal(resumed.inVehicle, true)
  assert.equal(resumed.stars, 2)
  assert.equal(resumed.cash, cash)
  await press('f')
  await deniedToast()
  assert.equal((await state(page)).cash, cash, 'Continuing the save cannot waive the denial or charge for it')
  assert.equal((await state(page)).stars, 2)
  report.evidence.watchedEntry = { cash, watchedEntry, resumed: restoredBay, stars: resumed.stars }
  await screenshot('respray-denied-after-reload')
  pass('A watched paint bay entry persists through Save & quit and Continue, with no fee charged')

  await reset()
  await drive(-709, -466, 0, 0)
  await benchmark(2)
  await until(() => window.__game.debug().police > 0)
  // Leave the deployed patrols at the incident, then drive the final approach.
  await approach()
  await until(() => {
    const activity = window.__game.pursuitProof()
    return !activity.paintBay.inside && !activity.ambientWitness && activity.pursuit?.status === 'searching'
  })
  await enterPaintBay(false)
  await hud('searchMeter').waitFor()
  assert.match(await hud('pursuitLabel').innerText(), /Police searching/i)
  const before = await state(page)
  await press('f')
  await until(cash => {
    const state = window.__game.debug()
    return state.stars === 0 && state.cash === cash
  }, before.cash - 75)
  await until(() => document.querySelector('[data-ui=pursuitLabel]').textContent === 'Patrol lost')
  const after = await state(page)
  assert.ok(after.inVehicle, 'A respray should preserve the same occupied vehicle')
  assert.match(await hud('toast').textContent(), /Motor Works respray complete/)
  report.evidence.respray = { cashBefore: before.cash, cashAfter: after.cash, stars: after.stars }
  await screenshot('respray-cleared-pursuit')
  pass('Breaking sight opens a legal respray, clears the search HUD, and charges the listed fee once')
}

const scenarios = { settings, street: streetIncident, dispatch, arrest, respray }

try {
  assert.ok(!only || Object.hasOwn(scenarios, only), `Invalid PURSUIT_FLOW_ONLY: ${only}`)
  await start(page, query)
  await screen('playing')
  assert.equal(await page.evaluate(() => typeof window.__game.pursuitProof), 'function')
  report.adapter = await adapter(page)
  for (const [name, scenario] of Object.entries(scenarios)) {
    if (!only || only === name) await scenario()
  }
  observer.assertClean()
  pass('Pursuit flows emit no browser errors and make no external network requests')
} catch (error) {
  report.failure = error.stack || String(error)
  report.lastState = await state(page).catch(() => null)
  report.lastPursuit = await proof().catch(() => null)
  await screenshot('failure').catch(() => {})
  throw error
} finally {
  report.errors = observer.errors
  report.externalRequests = observer.externalRequests
  await writeFile(resolve(output, 'pursuit-flow.json'), `${JSON.stringify(report, null, 2)}\n`)
  await browser.close()
}
