import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { adapter, frames, launch, observe, sample, start, state, url } from './browser.mjs'

const output = resolve(process.env.OUTPUT_DIR || 'artifacts')
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const slot = 'ozark-after-hours.slot.1'
const report = { url, mode, checks: [], scenes: {} }
const ok = label => { report.checks.push(label); console.log('PASS', label) }

await mkdir(output, { recursive: true })
const browser = await launch(mode)
const story = page => page.evaluate(() => window.__detour.state())
const press = (page, key) => page.keyboard.press(key)
// Menu rows get a decorative CSS arrow appended to their accessible name ("Start new game →"), so match the exact text with an optional arrow.
const button = (page, name) => page.getByRole('button', { name: typeof name === 'string' ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*→)?$`, 'i') : name })
const fixture = (page, mission, step, values) => page.evaluate(
  ({ mission, step, values }) => window.__detour.fixture(mission, step, values),
  { mission, step, values },
)
const shot = (page, name) => page.screenshot({ path: resolve(output, `detour-${name}.png`) })

async function openStory(page, action) {
  await button(page, 'The Bentonville Detour').click()
  await button(page, action).click()
  await page.waitForFunction(() => window.__detour?.state()?.mode === 'on')
  await page.waitForFunction(() => ['playing', 'modal'].includes(window.__game.debug().screen))
}

async function place(page, point, vehicle) {
  await page.evaluate(({ x, z, vehicle }) => {
    if (vehicle === 'van' || vehicle === 'loaner' || vehicle === 'vehicle') window.__detour.drive(x, z)
    else window.__game.travel(x, z)
  }, { ...point, vehicle })
}

async function walkTowardBarrier(page, x, z, yaw) {
  await page.evaluate(([x, z, yaw]) => window.__game.look(x, z, yaw), [x, z, yaw])
  const start = (await state(page)).simulationSeconds
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(start => window.__game.debug().simulationSeconds >= start + 1.75, start)
  } finally {
    await page.keyboard.up('w')
  }
  return state(page)
}

async function switchWithPad(page) {
  const { active } = await story(page)
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false }))
    buttons[15] = { value: 1, pressed: true, touched: true }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{
      id: 'Test standard controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons,
    }] })
    window.__releaseStoryPad = () => { buttons[15] = { value: 0, pressed: false, touched: false } }
  })
  await button(page, /^Switch/).waitFor()
  await page.evaluate(() => window.__releaseStoryPad())
  await page.waitForFunction(active => window.__detour.state().active !== active, active)
  await page.evaluate(() => { delete navigator.getGamepads; delete window.__releaseStoryPad })
}

// Fixtures arrange distant poses. The same keyboard bindings and dialogue buttons used by
// a player advance objectives, switch roles, make choices and pay mission rewards.
async function stepThrough(page, stop, { choice } = {}) {
  const visited = [], leads = new Set(), dialogue = []
  let tookChoice = false
  for (let count = 0; count < 90; count++) {
    const current = await story(page)
    const { view } = current
    if (stop(current)) return { visited, leads, dialogue, tookChoice, current }
    if (!visited.includes(view.stepId)) visited.push(view.stepId)
    leads.add(current.active)
    const playing = (await state(page)).screen
    if (playing === 'modal') {
      const card = page.getByRole('dialog')
      await card.waitFor()
      dialogue.push(await card.innerText())
      const preferred = choice ? card.getByRole('button', { name: choice }) : null
      if (preferred && await preferred.count()) {
        await preferred.click()
        tookChoice = true
      } else {
        const advance = card.getByRole('button', { name: /^(Continue|Return to town|Back to town|Done)$/ })
        assert.equal(await advance.count(), 1, `Unexpected story dialogue at ${view.stepId}: ${await card.innerText()}`)
        await advance.click()
      }
      await page.waitForFunction(code => window.__game.debug().screen !== 'modal' ||
        window.__detour.state().view.stepCode !== code, view.stepCode)
      continue
    }
    assert.equal(playing, 'playing', `Story left gameplay at ${view.stepId}`)
    if (view.kind === 'switch' || (view.canSwitch && view.lead !== 'either' && view.lead !== current.active)) {
      await press(page, 'j')
      await page.waitForFunction(lead => window.__detour.state().active !== lead, current.active)
      continue
    }
    if (view.target) await place(page, view.target, view.vehicle)
    if (view.kind === 'start' || view.kind === 'talk' || view.kind === 'beat') await press(page, 'f')
    await page.waitForFunction(({ mission, step, target, kind, active, running }) => {
      const d = window.__detour.state(), v = d.view
      return window.__game.debug().screen === 'modal' || d.mission !== mission || d.active !== active ||
        d.running !== running || v.kind !== kind || v.stepId !== step || v.target?.id !== target
    }, { mission: current.mission, step: view.stepId, target: view.target?.id, kind: view.kind, active: current.active, running: current.running })
  }
  assert.fail(`Story exceeded the maximum number of actions: ${JSON.stringify(await story(page))}`)
}

async function playMissions() {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
  page.setDefaultTimeout(60000)
  const observer = observe(page)
  const sockets = []
  page.on('websocket', ws => sockets.push(ws.url()))

  try {
    await page.goto(`${url}/?verify`, { waitUntil: 'networkidle' })
    await page.waitForFunction(() => window.__game?.debug().frames > 2)
    assert.equal(await page.evaluate(() => typeof window.__detour), 'undefined', 'Story runtime loads on demand')
    await openStory(page, 'Start story')
    ok('Title menu starts the Bentonville Detour')
    const storyPanel = page.locator('[data-detour-dialog]')
    assert.equal(await storyPanel.evaluate(panel => getComputedStyle(panel).display), 'none')

    const lastPickup = await stepThrough(page, s => s.view.missionName === 'Last Pickup' && s.running)
    assert.equal(lastPickup.current.active, 'raul')
    const startingCash = (await state(page)).cash
    await press(page, 'j')
    assert.equal((await story(page)).active, 'raul', 'Switching stays story-locked in mission 1')
    const loan = await stepThrough(page, s => s.view.stepId === 'reach-the-square')
    await place(page, { x: loan.current.van.x, z: loan.current.van.z + 1.8 }, 'foot')
    await press(page, 'e')
    await page.waitForFunction(() => window.__game.debug().vehicle === 'Wagon')
    await stepThrough(page, s => s.completed.includes(0))
    assert.equal((await state(page)).cash, startingCash + 400)
    ok('Last Pickup runs with Raul through the reroute and chase and pays once')

    const call = await stepThrough(page, s => s.view.missionName === 'The Other End of the Call' && s.running)
    assert.equal(call.current.active, 'samantha')
    assert.ok(Math.abs(call.current.hour - (20 + 40 / 60)) < .02, 'Samantha’s chapter rewinds to Friday at 8:40 p.m.')
    await stepThrough(page, s => s.completed.includes(1))
    ok('The Other End of the Call plays as Samantha')

    const shop = await stepThrough(page, s => s.completed.includes(2))
    assert.deepEqual([...shop.leads].sort(), ['raul', 'samantha'])
    assert.equal(shop.current.view.switchUnlocked, true)
    assert.equal(await storyPanel.evaluate(panel => getComputedStyle(panel).display), 'none')
    ok('The story panel leaves the world view unobstructed before and after dialogue')
    const beforeSwitch = shop.current.active
    await press(page, 'j')
    await page.waitForFunction(lead => window.__detour.state().active !== lead, beforeSwitch)
    const afterSwitch = await story(page)
    assert.notEqual(afterSwitch.active, beforeSwitch)
    await shot(page, `lead-${afterSwitch.active}`)
    await press(page, 'j')
    await page.waitForFunction(lead => window.__detour.state().active === lead, beforeSwitch)
    const garage = shop.current.closures.find(box => box.kind === 'garage')
    const returned = await state(page)
    assert.ok(garage && Math.abs(returned.x - garage.x) <= garage.w / 2 && returned.z <= garage.z - garage.d / 2 - .5,
      `Samantha returns to the exterior of the garage with room for the follow camera: ${returned.x}, ${returned.z}`)
    await shot(page, `lead-${beforeSwitch}`)
    ok('Meet at the Shop uses both leads and unlocks free-roam switching')
    ok('Switching back to Samantha leaves clearance at the garage wall')
    await switchWithPad(page)
    ok('Holding and releasing D-pad Right selects Switch')
    await press(page, 'i')
    assert.equal((await story(page)).companion, 'follow')
    await press(page, 'i')
    assert.equal((await story(page)).companion, 'stay')
    ok('Meet Up brings the other lead along and lets the pair split again')

    for (const [choice, step, gain] of [
      [/Wait for Maya/i, 'wait-for-maya', 15],
      [/service exit/i, 'service-exit', -25],
    ]) {
      await fixture(page, 4, 'lot-choice', { trust: 50, flags: [] })
      const wrongVan = await stepThrough(page, s => s.view.stepId === step, { choice })
      assert.equal(wrongVan.tookChoice, true)
      assert.equal(wrongVan.current.trust, 50 + gain)
    }
    ok('Wrong Van decisions change Maya’s trust by the intended amounts')

    await fixture(page, 5)
    const trail = await stepThrough(page, s => s.view.stepId === 'closed-trail')
    assert.equal(trail.current.active, 'samantha')
    const fence = await walkTowardBarrier(page, 72.5, 175, Math.PI)
    assert.ok(fence.z >= 172.4 && fence.z <= 173.6 && Math.abs(fence.x - 72.5) < 1,
      `Samantha moved toward the fence and stopped on its approach side: ${fence.x}, ${fence.z}`)
    ok('The Cedar Street trail fence physically blocks Samantha’s approach')
    const saveBeforeSwitch = await stepThrough(page, s => s.view.stepId === 'take-raul')
    assert.equal(saveBeforeSwitch.current.active, 'samantha')
    await page.evaluate(() => window.__game.save())
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).regional.detour, slot)
    assert.equal(saved.mission, saveBeforeSwitch.current.mission)
    await page.reload({ waitUntil: 'networkidle' })
    await button(page, 'Continue game').click()
    await page.waitForFunction(() => window.__detour?.state()?.view.stepId === 'take-raul')
    const restored = await story(page)
    assert.equal(restored.active, saveBeforeSwitch.current.active)
    assert.equal(restored.trust, saveBeforeSwitch.current.trust)
    ok('Continue game restores the Detour mission, checkpoint, lead and trust')

    const longWay = await stepThrough(page, s => s.completed.includes(5))
    assert.deepEqual([...longWay.leads].sort(), ['raul', 'samantha'])
    assert.ok(longWay.visited.includes('drive-around') || longWay.visited.includes('scouted-drive'))
    assert.ok(longWay.visited.includes('escort-jules'))
    ok('The Long Way Around switches Samantha → Raul → Samantha and completes the new pickup')

    await fixture(page, 3)
    const street = await walkTowardBarrier(page, 36, 24, 0)
    assert.ok(street.z >= 25.3 && street.z <= 26.9 && Math.abs(street.x - 36) < 1,
      `The Saturday street barrier blocks the carriageway: ${street.x}, ${street.z}`)
    ok('The Saturday Main Street closure is solid in the game world')

    for (const [expected, trust, condition] of [['keys', 85, 90], ['bill', 30, 39]]) {
      const van = { x: 300, z: 172, yaw: 0, kind: 'van', lost: false, condition }
      const flags = expected === 'keys' ? ['wrongVanWaited', 'loanVerified'] : ['wrongVanService']
      await fixture(page, 8, 'board-correction', { trust, van, flags })
      const choice = expected === 'keys' ? /Walk Maya through the van check/ : /Let Maya check the van/
      const ending = await stepThrough(page, s => s.completed.includes(8), { choice })
      assert.equal(ending.tookChoice, true)
      assert.equal(ending.current.ending, expected)
      assert.ok(ending.dialogue.some(text => /Walking distance\./.test(text)), 'Ending reaches Samantha’s breakfast exchange')
      ok(`After the Lights reaches the ${expected === 'keys' ? 'keys' : 'repair bill'} ending`)
    }

    observer.assertClean()
    assert.deepEqual(sockets, [], 'Solo play has no WebSocket traffic')
    ok('Solo Detour made no external requests and produced no browser errors')
  } finally {
    await page.close()
  }
}

async function measureScenes() {
  for (const scene of ['quiet', 'rain']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.setDefaultTimeout(90000)
    const observer = observe(page)
    try {
      await start(page, '?verify&quality=performance')
      report.adapter = await adapter(page)
      async function capture(festival) {
        await page.evaluate(heavy => {
          const game = window.__game
          if (heavy) { game.vantage('chase'); game.rain() }
          else game.look(7, 33, -Math.PI / 2, .19)
        }, scene === 'rain')
        await frames(page, 4)
        const draw = await state(page)
        assert.equal(draw.quality, 'performance')
        assert.ok(draw.draws > 0 && draw.triangles > 0, 'Recorded a rendered scene')
        if (scene === 'rain') assert.ok(draw.night > .9 && draw.wet > .9, 'Chase camera renders heavy rain at night')
        const timing = await sample(page, 16)
        await shot(page, `${scene}-${festival ? 'festival' : 'baseline'}`)
        return { draws: draw.draws, triangles: draw.triangles, width: draw.width, height: draw.height, ...timing }
      }
      const baseline = await capture(false)
      if (scene === 'rain') {
        // The chase is live during capture. Recover through the normal outcome
        // dialog if the staged pursuit finished before the screenshot returned.
        await page.evaluate(() => window.__game.wanted(0))
        const afterChase = await state(page)
        if (afterChase.screen === 'modal' && afterChase.modal === 'outcome') {
          await button(page, 'Continue').click()
          await page.waitForFunction(() => window.__game.debug().screen === 'playing')
        }
      }
      await press(page, 'p')
      await button(page, 'Save & quit').click()
      await openStory(page, 'Start story')
      await fixture(page, 3)
      const result = report.scenes[scene] = { baseline, festival: await capture(true) }
      assert.equal(result.festival.width, result.baseline.width)
      assert.equal(result.festival.height, result.baseline.height)
      const callBudget = scene === 'quiet' ? 49 : 58
      assert.ok(result.festival.draws <= Math.min(result.baseline.draws, callBudget),
        `${scene} festival stays within the matched baseline and draw-call budget: ${JSON.stringify(result)}`)
      console.log(scene, JSON.stringify(result))
      observer.assertClean()
    } finally {
      await page.close()
    }
  }
  ok('Matched Square and rainy chase scenes stay within both draw-call budgets')
}

try {
  await playMissions()
  await measureScenes()
  console.log(`PASS ${report.checks.length} Detour checks`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser.close()
  await writeFile(resolve(output, 'detour-verification.json'), JSON.stringify(report, null, 2))
}
