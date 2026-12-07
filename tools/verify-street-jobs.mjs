import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { frames, launch, observe, start, state, url } from './browser.mjs'

const output = resolve(process.env.OUTPUT_DIR || 'artifacts/street-jobs')
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const slot = 'ozark-after-hours.slot.1'
const query = '?verify&quality=performance'
const report = { url, mode, checks: [], screenshots: [] }
const browser = await launch(mode)
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
const observer = observe(page)
page.setDefaultTimeout(30_000)
await mkdir(output, { recursive: true })

const press = key => page.keyboard.press(key)
const until = (fn, arg, timeout = 20_000) => page.waitForFunction(fn, arg, { timeout })
const screen = name => until(name => window.__game.debug().screen === name, name)
const proof = () => page.evaluate(() => window.__game.streetProof())
const phoneAction = id => page.locator(`[data-phone="app-action:${id}"]`)
const toast = page.locator('[data-ui=toast]')

function pass(name) {
  report.checks.push(name)
  console.log('PASS', name)
}

async function screenshot(name) {
  await page.screenshot({ path: resolve(output, `${name}.png`), timeout: 30_000 })
  report.screenshots.push(name)
}

async function look(x, z, yaw = Math.PI / 2) {
  await page.evaluate(({ x, z, yaw }) => window.__game.look(x, z, yaw, .23), { x, z, yaw })
  await frames(page, 3)
}

async function reset() {
  if ((await state(page)).screen === 'phone') {
    await press('u')
    await screen('playing')
  }
  await page.evaluate(() => window.__game.reset())
  await screen('playing')
  await until(() => window.__game.debug().stars === 0)
}

async function saved() {
  return page.evaluate(key => {
    window.__game.save()
    return JSON.parse(localStorage.getItem(key))
  }, slot)
}

async function reopenSave() {
  await saved()
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Continue game', exact: true }).click()
  await screen('playing')
}

async function board() {
  await press('u')
  await screen('phone')
  const decline = page.locator('[data-phone="decline"]:visible')
  if (await decline.count()) await decline.first().click()
  await page.locator('[data-phone="app:streetjobs"]').click()
  await page.getByRole('heading', { name: 'Bentonville side jobs' }).waitFor()
}

async function startJob(id) {
  await board()
  await phoneAction(`start:${id}`).click()
  await screen('playing')
  await until(id => window.__game.streetProof().jobs.active?.id === id, id)
}

async function stageWalker(index, x, z, yaw) {
  await page.evaluate(({ index, x, z, yaw }) => window.__game.stageStreetWalker(x, z, yaw, index), { index, x, z, yaw })
}

function currentProp(snapshot, id) {
  const prop = snapshot.props.find(prop => prop.id === id)
  assert.ok(prop, `Missing world placement for ${id}`)
  return prop
}

async function interactAt(prop) {
  const x = prop.x - Math.sin(prop.yaw) * 1.8
  const z = prop.z - Math.cos(prop.yaw) * 1.8
  await look(x, z, prop.yaw)
  await press('f')
}

try {
  await start(page, query)
  await screen('playing')
  await board()
  const cards = page.locator('.oz-phone-job')
  assert.ok(await cards.count() >= 7)
  const categories = await cards.locator('.oz-phone-job-heading small').allTextContents()
  for (const category of ['Car theft contract', 'Bike run', 'Getaway driving', 'Escape challenge', 'Collectibles', 'Time trial', 'Odd job']) {
    assert.ok(categories.includes(category), `Missing organizer category: ${category}`)
  }
  const courier = cards.filter({ has: page.getByRole('heading', { name: 'Juniper Dispatch', exact: true }) })
  assert.match(await courier.innerText(), /Vehicle value \$1,250/)
  assert.match(await courier.innerText(), /Payout \$160/)
  await screenshot('street-jobs-phone')
  await phoneAction('map:juniper-courier').click()
  await screen('map')
  const mapIndex = page.locator('[data-ui=streetJobs]')
  await mapIndex.waitFor()
  if (!await mapIndex.evaluate(node => node.open)) await mapIndex.locator('summary').click()
  const mapCourier = mapIndex.getByRole('button', { name: /Juniper Dispatch/ })
  assert.match(await mapCourier.innerText(), /Payout \$160.*Vehicle value \$1,250/)
  await mapCourier.click()
  assert.deepEqual(await page.evaluate(() => window.__game.waypoint()), { x: -211.8, z: 194 })
  await screenshot('street-jobs-atlas')
  await press('m')
  await screen('playing')
  pass('The phone and atlas show seven job categories, with matching pins, payouts and separate vehicle values')

  await startJob('juniper-courier')
  const assignment = (await proof()).jobs.active.assignment
  await look(assignment.point.x - 2.1, assignment.point.z, Math.PI / 2)
  await press('e')
  await until(() => window.__game.streetProof().jobs.active?.stageIndex === 1)
  const retrieval = await state(page)
  assert.equal(retrieval.vehicle, 'Courier')
  assert.ok(retrieval.stars >= 1)
  await reopenSave()
  await until(() => window.__game.streetProof().jobs.active?.stageIndex === 1)
  assert.ok((await state(page)).inVehicle)
  assert.equal((await saved()).vehicle.streetJobId, 'juniper-courier')
  pass('The correct assigned theft vehicle advances the real retrieval job and remounts after reload')

  await reset()
  const liveDriver = await page.evaluate(() => window.__game.stageStreetDriver(-702.5, -445, Math.PI))
  await until(() => window.__game.debug().hudPrompt.includes('driver door'))
  await press('e')
  await until(() => window.__game.debug().inVehicle && window.__game.debug().stars > 0)
  const exit = await proof()
  assert.equal(exit.vehicle.id, liveDriver.id)
  assert.ok(exit.driverExitCount > 0, 'The removed driver has a live, separate actor')
  assert.ok(exit.vehicle.doorOpen > 0, 'The driver door opens during the cartoon exit')
  assert.equal((await state(page)).health, 100)
  await screenshot('street-driver-exit')
  await page.keyboard.down('w')
  try {
    await until(() => window.__game.debug().odometer > .55)
  } finally {
    await page.keyboard.up('w')
  }
  await until(() => window.__game.hudProof().radar.police > 0)
  await screenshot('street-pursuit-radar')
  pass('The real enter key opens the door, leaves an unharmed driver behind and drives into a radar-tracked pursuit')

  const parked = (await proof()).parked
  for (const { x, z, scooter } of [
    { x: parked.bike.x, z: parked.bike.z + 1.6, scooter: false },
    { x: parked.scooter.x, z: parked.scooter.z - 1.6, scooter: true },
  ]) {
    await reset()
    await look(x, z, scooter ? 0 : Math.PI)
    await press('e')
    await until(() => window.__game.debug().vehicle === 'Bike' && window.__game.debug().stars > 0)
    const ride = await proof()
    assert.equal(ride.vehicle.scooter, scooter)
    if (scooter) {
      await until(() => window.__game.hudProof().dashboard?.name === 'Mossline Skipper')
      await screenshot('street-scooter')
    }
  }
  assert.equal((await saved()).vehicle.scooter, true)
  pass('Unattended bicycles and scooters can be taken, and the scooter keeps its own dashboard and save identity')

  await reset()
  const stock = currentProp(await proof(), 'west-paper-cart')
  const cash = (await state(page)).cash
  await interactAt(stock)
  await until(value => window.__game.debug().cash === value, cash + stock.value)
  assert.match(await toast.textContent(), /Thimblefern Paper Cart.*\+\$4/)
  assert.ok((await state(page)).stars > 0)
  await screenshot('street-kiosk')
  await reopenSave()
  assert.ok((await proof()).used.includes(stock.id))
  await interactAt(stock)
  assert.equal((await state(page)).cash, cash + stock.value)
  pass('Only the authored kiosk item pays its amount into cash once, with a visible receipt that survives reload')

  await reset()
  await look(-705, -470)
  await stageWalker(0, -703.95, -470, 0)
  const walletBefore = (await state(page)).cash
  await press('i')
  await until(cash => window.__game.debug().cash > cash, walletBefore)
  assert.match(await toast.textContent(), /Wallet taken.*\+\$8/)
  assert.equal((await state(page)).cash, walletBefore + 8)
  assert.ok((await state(page)).stars > 0)
  await reopenSave()
  assert.ok((await saved()).regional.street.walletMask & 1)
  pass('Snatching the staged wallet credits its dollar value and saves the individual receipt')

  await reset()
  const roam = await proof()
  for (const id of ['west-bench', 'west-bin']) {
    if (id === 'west-bin') {
      await until(time => window.__game.clock() >= time + .7, await page.evaluate(() => window.__game.clock()))
    }
    await interactAt(currentProp(roam, id))
    await until(id => window.__game.streetProof().used.includes(id), id)
  }
  assert.ok((await state(page)).stars > 0)
  await screenshot('street-mischief')
  pass('Benches and bins topple through their public action and add wanted pressure')

  for (const { key, index, x, z, norm } of [
    { key: 'z', index: 0, x: -705, z: -460, norm: true },
    { key: 'x', index: 1, x: -705, z: -460, norm: true },
    { key: 'n', index: 2, x: -710, z: -470, norm: false },
  ]) {
    await reset()
    if (!norm) {
      await interactAt(currentProp(await proof(), 'west-blaster'))
      await until(() => window.__game.streetProof().hasBlaster)
      // Picking up gear starts the same short interaction cooldown as other
      // street actions. Wait for the normal game clock before aiming it.
      await until(time => window.__game.clock() >= time + .7, await page.evaluate(() => window.__game.clock()))
    }
    await look(x, z)
    await stageWalker(index, x + (norm ? 1.3 : 2.7), z, 0)
    const beforeHealth = (await state(page)).health
    await press(key)
    await until(index => window.__game.streetProof().street[index] === 'dazed', index)
    assert.equal((await state(page)).health, beforeHealth)
    assert.ok((await state(page)).stars > 0)
    if (!norm) await screenshot('street-glow-pulse')
    await until(index => ['rising', 'fleeing', 'pushback', 'calm'].includes(window.__game.streetProof().street[index]), index)
  }
  pass('Punch, shove and a picked-up sci-fi glow pulse cause temporary daze, followed by recovery')

  await look(925, 1408, Math.PI / 2)
  await until(() => window.__game.landmarks().campus === 'tigers')
  await until(() => window.__game.debug().stars === 0)
  await stageWalker(3, 926.2, 1408, 0)
  const campusCash = (await state(page)).cash
  for (const key of ['i', 'z', 'x', 'n']) await press(key)
  await frames(page, 4)
  assert.equal((await state(page)).cash, campusCash)
  assert.equal((await state(page)).stars, 0)
  assert.equal((await proof()).street[3], 'calm')
  await look(0, 31.7, Math.PI)
  await stageWalker(4, 0, 30.4, 0)
  await press('z')
  await frames(page, 4)
  assert.equal((await proof()).street[4], 'calm', 'Standing just outside the Square does not allow reaching across its boundary')
  assert.equal((await state(page)).stars, 0)
  const museumDriver = await page.evaluate(() => window.__game.stageStreetDriver(442, -646, Math.PI))
  await press('e')
  await frames(page, 4)
  assert.notEqual((await proof()).vehicle?.id, museumDriver.id)
  assert.equal((await state(page)).stars, 0)
  pass('The school is crime-free, a Square boundary blocks reach and the real museum has no theft interaction')

  await reset()
  await startJob('tin-trail')
  const funds = (await state(page)).cash
  for (let index = 0; index < 3; index++) {
    const job = (await proof()).jobs.active
    assert.equal(job.stageIndex, index)
    await look(job.target.x, job.target.z, 0)
    await press('f')
    if (index === 0) {
      await until(() => window.__game.streetProof().jobs.active?.stageIndex === 1)
      await reopenSave()
    }
  }
  await until(cash => window.__game.debug().cash === cash + 85, funds)
  await board()
  assert.equal(await phoneAction('start:tin-trail').count(), 0)
  assert.match(await cards.filter({ hasText: 'Tin Trail Tokens' }).innerText(), /Completed.*Earned \$85/s)
  assert.ok((await saved()).regional.streetJobs.completed.includes('tin-trail'))
  pass('A collectible checkpoint resumes after reload, the final payout is once only and the phone shows completion')

  await reset()
  await startJob('blue-light-break')
  const challenge = (await proof()).jobs.active
  const initialCash = (await state(page)).cash
  await look(challenge.target.x, challenge.target.z, 0)
  await press('f')
  await until(() => window.__game.streetProof().jobs.active?.stageIndex === 1 && window.__game.debug().stars === 2)
  await until(() => window.__game.hudProof().radar.police > 0)
  // Move the actor far from the live units and let normal simulation clear
  // both stars. No fixture mutates wanted state or pays the challenge.
  await look(-1280, -574, 0)
  await until(() => window.__game.debug().stars === 0, null, 65_000)
  await until(cash => window.__game.debug().cash === cash + 175, initialCash)
  assert.ok((await saved()).regional.streetJobs.completed.includes('blue-light-break'))
  pass('An escape challenge pays only after real patrol units appear and the pursuit clears through normal simulation')

  observer.assertClean()
  pass('The offline browser made no external requests and reported no browser errors')
  console.log(`${report.checks.length} street gameplay and organizer browser checks passed`)
} catch (error) {
  report.failure = String(error)
  report.state = await state(page).catch(() => null)
  report.street = await proof().catch(() => null)
  await screenshot('street-verification-failure').catch(() => {})
  throw error
} finally {
  await writeFile(resolve(output, 'runtime.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
