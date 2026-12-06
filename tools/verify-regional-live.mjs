import assert from 'node:assert/strict'
import {launch, observe, start, state} from './browser.mjs'

// Live playthrough of the regional systems through real key presses and the phone UI.
const browser = await launch()
const slot = 'ozark-after-hours.slot.1'
const page = await browser.newPage({viewport: {width: 640, height: 400}})

try {
  const observer = observe(page)
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot)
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
  async function closePhone() {
    await press('u')
    await screen('playing')
  }
  async function resume(edit) {
    const journal = await saved()
    edit(journal)
    const token = `fixture-${Date.now()}-${Math.random()}`
    await page.addInitScript(({key, journal, token}) => {
      if (sessionStorage.getItem(token)) return
      sessionStorage.setItem(token, '1')
      localStorage.setItem(key, JSON.stringify(journal))
    }, {key: slot, journal, token})
    await page.reload({waitUntil: 'networkidle'})
    await page.getByRole('button', {name: 'Continue game'}).click()
    await screen('playing')
  }
  async function switchTo(lead) {
    if ((await regional()).lead !== lead) await press('j')
    await until(lead => window.__game.regional().lead === lead, lead)
  }

  await start(page, '?verify')
  await screen('playing')

  // 1. Start the Lantern Relay, then switch leads mid-contract.
  await travel(14, 19)
  await until(() => window.__game.regional().plan.prompt !== '')
  await press('f')
  await until(() => window.__game.regional().plan.stage === 'panel')
  await page.evaluate(() => window.__game.save())
  await resume(data => { data.health = 55 })
  assert.equal((await state(page)).health, 55)
  const before = await regional()
  assert.equal(before.lead, 'rowan')
  await press('j')
  await until(() => window.__game.regional().lead === 'drew')
  const drew = await regional()
  assert.equal(drew.plan.stage, 'panel', 'relay progress is shared by both leads')
  assert.equal((await state(page)).health, 100, 'Drew keeps a separate health record')
  assert.equal(drew.story.crew.rowan.health, 55)
  await press('j')
  await until(() => window.__game.regional().lead === 'rowan')
  assert.equal((await state(page)).health, 55, 'Rowan keeps the earlier health')
  assert.equal((await regional()).plan.stage, 'panel')
  await press('j')
  await until(() => window.__game.regional().lead === 'drew')
  await page.evaluate(() => window.__game.save())
  await resume(() => {})
  assert.equal((await regional()).lead, 'drew')
  assert.equal((await state(page)).health, 100)
  assert.equal((await regional()).story.crew.rowan.health, 55)
  console.log('PASS J switches leads mid-relay with shared progress and separate, saved health')

  // 2. Lantern Relay: casing done, cue board with an alarm, pickup, escape and exchange.
  await travel(119, -313)
  await press('f')
  await until(() => window.__game.regional().plan.board !== null)
  await app('lantern')
  const cue = id => page.locator(`[data-phone="app-action:${id}"]`).click()
  await cue('sun'); await cue('sun')
  await until(() => window.__game.regional().plan.alarm === true)
  for (const id of ['leaf', 'wave', 'star', 'sun']) await cue(id)
  await until(() => window.__game.regional().plan.stage === 'pickup')
  await closePhone()
  await travel(444, -641)
  await press('f')
  assert.equal((await regional()).plan.stage, 'pickup', 'Drew cannot carry the case')
  await switchTo('rowan')
  await press('f')
  await until(() => window.__game.regional().plan.stage === 'exchange')
  const carrying = await regional()
  assert.equal(carrying.plan.marked, 195)
  assert(carrying.plan.seconds > 400)
  // The alarm sends the relay booth camera footage to patrol a moment later.
  await until(() => window.__game.debug().stars > 0, undefined, 15000)
  const alarmed = (await state(page)).stars
  assert(alarmed > 0, 'the alarm reports the handoff to patrol')
  // Escape on foot: keep stepping well away from every patrol unit until the lookout clears.
  const spots = [[157, 174], [-12, 20], [444, 555], [-371, 318], [600, -300], [-600, 600]]
  const deadline = Date.now() + 240000
  while ((await state(page)).stars > 0) {
    assert(Date.now() < deadline, 'patrol never cleared')
    const now = await state(page)
    assert.equal(now.screen, 'playing', 'escape must not end in a patrol stop')
    const far = spots.map(([x, z]) => ({x, z, d: Math.min(...now.policeUnits.map(u => Math.hypot(u.x - x, u.z - z)), 1e9)}))
      .sort((a, b) => b.d - a.d)[0]
    if (Math.min(...now.policeUnits.map(u => Math.hypot(u.x - now.x, u.z - now.z)), 1e9) < 140) await travel(far.x, far.z)
    await page.waitForTimeout(700)
  }
  console.log(`  escaped a ${alarmed}-star lookout`)
  const cashBefore = (await state(page)).cash
  await travel(157, 174)
  await press('f')
  await until(() => window.__game.regional().plan.complete)
  assert.equal((await state(page)).cash, cashBefore + 195)
  await page.evaluate(() => window.__game.save())
  assert.equal((await saved()).regional.planning.stage, 'finished')
  console.log('PASS Lantern Relay cases, alarms, escapes and exchanges the marked play cash once')

  // 3. Coler Trail Skills: tap three rovers then Circuit.
  await travel(-895, 982)
  await until(() => window.__game.regional().training.prompt === 'Start Coler Trail Skills')
  const trainingCash = (await state(page)).cash
  await press('f')
  await until(() => window.__game.regional().training.active)
  for (const name of ['Fern', 'Juniper', 'Clover', 'Circuit']) {
    await until(name => window.__game.regional().training.targets.some(t => t.name === name && (t.status === 'ready' || t.status === 'paused')), name)
    // Step beside the moving rover and tap it in the same task so it cannot drift away.
    await page.evaluate(name => {
      const t = window.__game.regional().training.targets.find(t => t.name === name)
      window.__game.travel(t.x, t.z + .4)
      document.getElementById('world').dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyF', key: 'f', bubbles: true}))
      document.getElementById('world').dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyF', key: 'f', bubbles: true}))
    }, name)
    await until(name => window.__game.regional().training.targets.every(t => t.name !== name || (t.status !== 'ready' && t.status !== 'paused')) || !window.__game.regional().training.active, name)
  }
  await until(() => window.__game.regional().training.clears === 1)
  assert.equal((await state(page)).cash, trainingCash + 115)
  console.log('PASS Coler Trail Skills completes once with its payout')

  // 4. Lake and air outings start and return the player safely.
  for (const mode of ['swim', 'kayak']) {
    await travel(-416, -1314)
    await app('trailclub')
    await page.locator(`[data-phone="app-action:${mode}"]`).click()
    await until(mode => window.__game.regional().water === mode, mode)
    await screen('playing')
    await page.keyboard.down('KeyW'); await page.waitForTimeout(800); await page.keyboard.up('KeyW')
    await page.evaluate(() => window.__game.save())
    const afloat = await saved()
    assert(Math.hypot(afloat.x + 416, afloat.z + 1314) < 8, `${mode} saves the safe lake launch`)
    await press('f')
    await until(() => window.__game.regional().water === null)
    const back = await state(page)
    assert(Math.hypot(back.x + 416, back.z + 1314) < 8 && !back.inVehicle, `${mode} returns to the launch on foot`)
  }
  await travel(1118, 977)
  await app('trailclub')
  await page.locator('[data-phone="app-action:skydive"]').click()
  await until(() => window.__game.regional().air === 'skydive')
  await screen('playing')
  assert.equal((await regional()).airStage, 'freefall')
  await press('Space')
  await until(() => window.__game.regional().airStage === 'canopy')
  await until(() => window.__game.regional().air === null, undefined, 120000)
  const landed = await state(page)
  assert(Number.isFinite(landed.x) && Math.hypot(landed.x - 1118, landed.z - 977) < 260, 'skydive ends near the air club')
  assert.equal(landed.health > 0, true)
  // A second jump can be cancelled straight back to the club.
  await travel(1118, 977)
  await press('f')
  await until(() => window.__game.regional().air === 'skydive')
  await press('f')
  await until(() => window.__game.regional().air === null)
  const club = await state(page)
  assert(Math.hypot(club.x - 1118, club.z - 977) < 3, 'cancelled jump returns to the air club')
  console.log('PASS Swim, kayak and skydive start from their launches and return the player safely')

  observer.assertClean()
} catch (error) {
  console.error('Regional live check stopped at', await page.locator('.oz-modal, [role=dialog]').allInnerTexts().catch(() => null), await state(page).catch(() => null), await page.evaluate(() => window.__game.regional()).catch(() => null))
  throw error
} finally {
  await browser.close()
}
