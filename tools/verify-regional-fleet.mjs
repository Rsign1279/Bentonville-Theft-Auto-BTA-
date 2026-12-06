import assert from 'node:assert/strict'
import {launch, observe, start, state} from './browser.mjs'

const browser = await launch()
const slot = 'ozark-after-hours.slot.1'
const page = await browser.newPage({viewport: {width: 640, height: 400}})

try {
  const observer = observe(page)
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot)
  const travel = (x, z) => page.evaluate(([x, z]) => window.__game.travel(x, z), [x, z])
  const action = id => page.locator(`[data-phone="app-action:${id}"]`)
  const press = key => page.keyboard.press(key)
  const screen = value => page.waitForFunction(value => window.__game.debug().screen === value, value)

  async function app(id) {
    await press('u')
    await screen('phone')
    const decline = page.locator('[data-phone="decline"]:visible')
    if (await decline.count()) await decline.first().click()
    await page.locator(`[data-phone="app:${id}"]`).click()
  }

  async function closePhone() {
    await press('u')
    await screen('playing')
  }

  async function resume(edit) {
    if (edit) {
      const journal = await saved()
      edit(journal)
      // pagehide autosaves the live session; write the fixture after unload, before the game reads it.
      const token = `fixture-${Date.now()}-${Math.random()}`
      await page.addInitScript(({key, journal, token}) => {
        if (sessionStorage.getItem(token)) return
        sessionStorage.setItem(token, '1')
        localStorage.setItem(key, JSON.stringify(journal))
      }, {key: slot, journal, token})
    }
    await page.reload({waitUntil: 'networkidle'})
    await page.getByRole('button', {name: 'Continue game'}).click()
    await screen('playing')
  }

  await start(page, '?verify')
  await screen('playing')
  assert.equal((await state(page)).cash, 225)
  await travel(-81, 13)
  await press('f')
  assert.equal(await page.evaluate(() => window.__game.gear().counts.medkit), 2)
  await app('motordesk')
  await action('book-Courier').click()
  assert.equal((await saved()).cash, 200)
  assert.equal((await saved()).regional.fleet.order.kind, 'Courier')
  assert(await action('claim').isDisabled())
  await closePhone()
  await travel(156, 159)
  await app('motordesk')
  assert(await action('claim').isDisabled(), 'claim must wait for the booked vehicle')
  await closePhone()
  const soon = (await state(page)).simulationSeconds + 12.25
  await page.waitForFunction(soon => window.__game.debug().simulationSeconds >= soon, soon, {timeout: 70000})
  await app('motordesk')
  await action('claim').click()
  const claimant = await saved()
  assert.equal(claimant.vehicle.kind, 'Courier')
  assert.equal(claimant.regional.fleet.order, null)
  assert.equal(claimant.regional.fleet.ride.loan, 'Courier')
  await action('stow-medkit').click()
  assert.equal((await saved()).regional.fleet.trunk.medkit, 1)
  assert.equal(await page.evaluate(() => window.__game.gear().counts.medkit), 1)
  await closePhone()
  await resume()
  assert.equal((await state(page)).vehicle, 'Courier')
  await app('motordesk')
  assert.equal((await saved()).regional.fleet.trunk.medkit, 1)
  await action('get-medkit').click()
  assert.equal((await saved()).regional.fleet.trunk.medkit, 0)
  assert.equal(await page.evaluate(() => window.__game.gear().counts.medkit), 2)
  await closePhone()
  console.log('PASS Motor Desk delays booking collection, charges once and restores the loan and trunk after reload')

  // Resume a parked loan at the service stop with controlled starting fuel and wear.
  await resume(data => {
    data.x = -343
    data.z = 454.7
    data.vehicle.damage = 25
    data.regional.fleet.ride.fuel = 0
  })
  await app('motordesk')
  await action('rescue').click()
  assert.equal((await saved()).regional.fleet.ride.fuel, 2)
  assert(await action('rescue').isDisabled())
  await action('repair').click()
  assert.equal((await saved()).vehicle.damage, 0)
  assert.equal((await saved()).cash, 178)
  await action('refuel').click()
  assert.equal((await saved()).regional.fleet.ride.fuel, 48)
  assert.equal((await saved()).cash, 67)
  await closePhone()
  await resume(data => {data.x = 440; data.z = 547})
  await app('motordesk')
  await action('trade').click()
  assert.equal((await saved()).cash, 157)
  assert.deepEqual((await saved()).regional.fleet.delivered, ['Courier'])
  await action('trade').click()
  assert.equal((await saved()).cash, 157)
  await closePhone()
  console.log('PASS Service reserves, repair, refuel charges and one-time buyer delivery work through the phone')

  const origin = [-371.2, 318]
  const destination = [-279, 569.1]
  await travel(...origin)
  await page.evaluate(() => window.__game.setHour(6.04))
  await app('waltonlink')
  await page.getByText(/Walton Commons · boarding → Eighth Street West/).waitFor()
  await closePhone()
  await page.waitForFunction(() => window.__game.debug().hudPrompt.includes('Board Walton Link'))
  await press('f')
  await page.waitForFunction(() => window.__game.debug().hudPrompt === 'Riding the shuttle')
  await page.evaluate(() => window.__game.save())
  const aboard = await saved()
  assert(Math.hypot(aboard.x - origin[0], aboard.z - origin[1]) < .05, 'shuttle save uses its safe origin')
  assert.equal(aboard.vehicle, null)
  await page.evaluate(() => window.__game.setHour(7.4))
  await page.waitForFunction(([x, z]) => {
    const arrival = window.__game.debug()
    return Math.hypot(arrival.x - x, arrival.z - z) < .2 && arrival.hudPrompt !== 'Riding the shuttle'
  }, destination)
  const landed = await saved()
  assert(Math.hypot(landed.x - destination[0], landed.z - destination[1]) < .05, 'arrival saves its destination')
  await resume()
  const restored = await state(page)
  assert(Math.hypot(restored.x - destination[0], restored.z - destination[1]) < .3)
  console.log('PASS Walton Link exposes the departure, boards, saves a safe stop and resumes after arrival')

  observer.assertClean()
} catch (error) {
  console.error('Regional fleet check stopped at', await state(page).catch(() => null))
  throw error
} finally {
  await browser.close()
}
