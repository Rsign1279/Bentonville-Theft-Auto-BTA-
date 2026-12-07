// Browser check for the three civic landmarks and their safe zones.
import assert from 'node:assert/strict'
import {launch, observe, start, state} from './browser.mjs'

const browser = await launch()
const shots = process.env.LANDMARK_SHOTS === '1'
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}, deviceScaleFactor: shots ? 2 : 1})
  const observer = observe(page)
  const g = (fn, arg) => page.evaluate(fn, arg)
  const landmarks = () => g(() => window.__game.landmarks())
  const travel = (x, z, yaw = 0) => g(([x, z, yaw]) => window.__game.travel(x, z, yaw), [x, z, yaw])
  const prompt = text => page.waitForFunction(t => window.__game.debug().prompt.includes(t), text, {timeout: 15000})
  const room = r => page.waitForFunction(r => window.__game.debug().interior === r, r, {timeout: 15000})
  await start(page, '?verify&quality=performance')
  await page.waitForFunction(() => window.__game.debug().screen === 'playing')

  const campuses = [
    {id: 'commons', name: 'Bentonville Community Center', door: [-1270, 1660.6], room: 'commons', cx: 7050, station: [-7.5, -11], look: [-1270, 1625, 0]},
    {id: 'tigers', name: 'Bentonville High School', door: [896, 1324.6], room: 'tigerGym', cx: 7120, station: [0, -8.4], look: [840, 1462, Math.PI / 2], laps: [880, 1490]},
    {id: 'wolverines', name: 'Bentonville West High School', door: [-2020, -105.4], room: 'wolverineGym', cx: 7190, station: [0, -8.4], look: [-2010, -80, Math.PI]},
  ]
  for (const c of campuses) {
    await g(([x, z, y]) => window.__game.look(x, z, y, .3), c.look)
    await page.waitForFunction(n => window.__game.landmarks().district === `Safe zone · ${n}`, c.name)
    const l = await landmarks()
    assert.equal(l.district, `Safe zone · ${c.name}`)
    assert.equal(l.combat, false, 'combat gear disabled')
    // Minimap locator shows a Safe zone tag over the full campus name, never clipped.
    await page.waitForFunction(n => document.querySelector('[data-ui=district]')?.textContent === n, c.name)
    const locator = await page.locator('[data-ui=district]').evaluate(b => ({
      safe: b.classList.contains('oz-safe'), clipped: b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1, label: b.getAttribute('aria-label')}))
    assert.ok(locator.safe, 'locator uses the safe-zone layout')
    assert.equal(locator.clipped, false, `locator shows all of ${c.name}`)
    assert.equal(locator.label, `Safe zone · ${c.name}`)
    if (shots) { await page.waitForTimeout(2500); await page.screenshot({path: `artifacts/landmark-${c.id}-exterior.png`}) }
    // Gear and tackle keys do nothing; the gear stays stowed.
    for (const key of ['b', 't', 'n', 'o', 'g']) await page.keyboard.press(key)
    assert.equal((await landmarks()).gearVisible, false)
    // Stars freeze and then clear; they cannot rise.
    await g(() => window.__game.wanted(2))
    await page.waitForFunction(() => window.__game.debug().stars === 0, null, {timeout: 20000})
    console.log(`PASS ${c.name}: safe-zone HUD, gear/tackle blocked, police stand down`)
    if (c.laps) {
      await travel(...c.laps); await page.waitForFunction(() => window.__game.debug().hudPrompt.includes('Run a lap'))
      await page.keyboard.press('f'); await page.waitForFunction(() => window.__game.landmarks().laps > 0)
    }
    await travel(...c.door, 0); await prompt('Enter '); await page.keyboard.press('f'); await room(c.room)
    assert.match((await landmarks()).district, /^Safe zone · /)
    await travel(c.cx + c.station[0], 6200 + c.station[1], Math.PI); await prompt('Take free throws')
    const before = (await landmarks()).shots
    await page.keyboard.press('f')
    await page.waitForFunction(n => window.__game.landmarks().shots === n + 1, before)
    await travel(c.cx, 6200 + 10.2, Math.PI); await prompt('study'); await page.keyboard.press('f')
    await page.waitForFunction(() => window.__game.landmarks().study > 0)
    if (shots && c.id === 'commons') { await page.waitForTimeout(1500); await page.screenshot({path: 'artifacts/landmark-commons-interior.png'}) }
    if (c.id === 'commons') {
      await travel(c.cx + 7.5, 6200 + .4, Math.PI); await prompt('Swim laps'); await page.keyboard.press('f')
      await page.waitForFunction(() => window.__game.landmarks().swims > 0)
    }
    console.log(`PASS ${c.name}: entered ${c.room}, free throw + study activity`)
    await travel(c.cx, 6200 + (c.id === 'commons' ? 16.4 : 14.4) - .2, 0); await prompt('Return to the street'); await page.keyboard.press('f'); await room('')
  }
  const progress = await landmarks()
  await g(() => window.__game.save())
  await page.reload({waitUntil: 'networkidle'})
  await page.getByRole('button', {name: 'Continue game'}).click()
  await page.waitForFunction(() => window.__game.debug().screen === 'playing')
  const restored = await landmarks()
  for (const k of ['shots', 'study', 'swims', 'laps']) assert.equal(restored[k], progress[k], k)
  assert.equal((await state(page)).stars, 0)
  console.log('PASS landmark progress survives save/reload')
  observer.assertClean()
} finally { await browser.close() }
