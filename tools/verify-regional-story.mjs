import assert from 'node:assert/strict'
import {launch, observe, start, state} from './browser.mjs'

// Live check: a regional follow-up contract plays through with both leads, and phone apps mark exact map waypoints.
const browser = await launch()
const slot = 'ozark-after-hours.slot.1'
const page = await browser.newPage({viewport: {width: 960, height: 600}})

try {
  const observer = observe(page)
  const travel = (x, z) => page.evaluate(([x, z]) => window.__game.travel(x, z), [x, z])
  const regional = () => page.evaluate(() => window.__game.regional())
  const press = key => page.keyboard.press(key)
  const screen = value => page.waitForFunction(value => window.__game.debug().screen === value, value)
  const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, {timeout})
  async function app(id) {
    await press('u')
    await screen('phone')
    const decline = page.locator('[data-phone="decline"]:visible')
    if (await decline.count()) await decline.first().click()
    await page.locator(`[data-phone="app:${id}"]`).click()
  }

  await start(page, '?verify')
  await screen('playing')
  await page.evaluate(() => window.__game.save())
  const journal = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot)
  journal.regional.story = {...journal.regional.story, stage: 6, sequel: 0, active: 'rowan'}
  await page.addInitScript(({key, journal}) => {
    if (sessionStorage.getItem('story-fixture')) return
    sessionStorage.setItem('story-fixture', '1')
    localStorage.setItem(key, JSON.stringify(journal))
  }, {key: slot, journal})
  await page.reload({waitUntil: 'networkidle'})
  await page.getByRole('button', {name: 'Continue game'}).click()
  await screen('playing')
  assert.equal((await regional()).story.stage, 6)

  // Crewline points the map at the first follow-up contract.
  await app('crewline')
  await page.locator('[data-phone="app-action:map"]').click()
  await screen('map')
  assert.deepEqual(await page.evaluate(() => window.__game.waypoint()), {x: 1440, z: -1630})
  await press('m')
  await screen('playing')
  console.log('PASS Crewline marks the Rogers Rink Lot waypoint')

  // Rogers Rink Rerun: Rowan picks up, Drew delivers.
  await travel(1440, -1630)
  await until(() => /Pick up the rink trophy case/.test(window.__game.debug().hudPrompt))
  await press('f')
  await until(() => window.__game.regional().story.sequel === 1)
  if ((await regional()).lead !== 'drew') await press('j')
  await until(() => window.__game.regional().lead === 'drew')
  const cash = (await state(page)).cash
  await travel(1090, -1960)
  await until(() => /Match the ticket stubs/.test(window.__game.debug().hudPrompt))
  await press('f')
  await until(() => window.__game.regional().story.sequel === 2)
  assert.equal((await state(page)).cash, cash + 240)
  console.log('PASS Rogers Rink Rerun plays through with Rowan and Drew and pays $240 once')

  // Motor Desk: the wanted-cars buyer and a fuel stop get exact waypoints.
  await app('motordesk')
  await until(() => /Wanted cars/.test(document.body.innerText))
  await page.locator('[data-phone="app-action:map-buyer"]').click()
  await screen('map')
  assert.deepEqual(await page.evaluate(() => window.__game.waypoint()), {x: 440, z: 547})
  await press('m')
  await screen('playing')
  await app('motordesk')
  await page.locator('[data-phone="app-action:map-northWalton"]').click()
  await screen('map')
  assert.deepEqual(await page.evaluate(() => window.__game.waypoint()), {x: -378, z: -1006})
  await press('m')
  await screen('playing')
  console.log('PASS Motor Desk marks the Market Trade Desk and fuel stop waypoints')
  observer.assertClean()
} finally {
  await browser.close()
}
