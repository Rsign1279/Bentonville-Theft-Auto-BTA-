import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { launch, observe, state, url } from './browser.mjs'

const output = resolve(process.env.OUTPUT_DIR || 'artifacts/detour-opening')
const mode = process.env.VERIFY_RENDERER || 'swiftshader'
const slot = 'ozark-after-hours.slot.1'
const report = { url, mode, checks: [], screenshots: [] }

await mkdir(output, { recursive: true })
const browser = await launch(mode)
const panel = page => page.locator('[data-detour-dialog]')
// Menu rows get a decorative CSS arrow appended to their accessible name ("Start new game →"), so match the exact text with an optional arrow.
const button = (scope, name) => scope.getByRole('button', { name: typeof name === 'string' ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*→)?$`, 'i') : name })
const waitForScreen = (page, screen) => page.waitForFunction(screen => window.__game.debug().screen === screen, screen)
// The replica world saves under '<slot>.replica.<release>'; the original map (?map=original) under the bare slot.
const readJournal = page => page.evaluate(key => {
  const name = localStorage.getItem(key) !== null ? key : Object.keys(localStorage).find(k => k.startsWith(`${key}.replica.`))
  return JSON.parse(localStorage.getItem(name))
}, slot)
const story = page => page.evaluate(() => window.__detour.state())
const fixture = (page, mission, step, values) => page.evaluate(
  ({ mission, step, values }) => window.__detour.fixture(mission, step, values),
  { mission, step, values },
)

function pass(message) {
  report.checks.push(message)
  console.log('PASS', message)
}

async function shot(page, name) {
  await page.screenshot({ path: resolve(output, `detour-opening-${name}.png`), timeout: 30_000 })
  report.screenshots.push(name)
}

async function visit(path = '/', { blockRecordings = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  if (blockRecordings) await page.route('**/voices/*.mp3', route => route.abort())
  // The production build stages the verified replica, so the bare address plays the replica; ?map=original plays the original.
  page.setDefaultTimeout(45_000)
  const observer = observe(page)
  const webSockets = []
  page.on('websocket', socket => webSockets.push(socket.url()))
  // Offer an English remote voice first to catch an accidental network-voice
  // selection. A local non-English voice also precedes the usable voices.
  await page.addInitScript(() => {
    const voices = [
      { name: 'Remote English', lang: 'en-US', localService: false },
      { name: 'Local French', lang: 'fr-FR', localService: true },
      { name: 'Local English One', lang: 'en-US', localService: true },
      { name: 'Local English Two', lang: 'en-GB', localService: true },
    ]
    const trace = { calls: [], cancelled: 0, clips: [], paused: 0 }
    Object.defineProperty(window, '__storyVoiceTrace', { value: trace })
    // Recorded clips stream through media elements; record which ones were asked to play.
    const play = HTMLMediaElement.prototype.play, pause = HTMLMediaElement.prototype.pause
    HTMLMediaElement.prototype.play = function () {
      if (/\/voices\/[^/]+\.mp3$/.test(this.src)) trace.clips.push(this.src.replace(/^.*\/voices\//, ''))
      return play.call(this)
    }
    HTMLMediaElement.prototype.pause = function () {
      if (this.src) trace.paused++
      return pause.call(this)
    }
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => voices,
      speak(utterance) {
        trace.calls.push({ text: utterance.text, voice: utterance.voice?.name, local: utterance.voice?.localService,
          lang: utterance.lang, pitch: utterance.pitch, rate: utterance.rate })
      },
      cancel() { trace.cancelled++ },
    } })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {
      constructor(text) { this.text = text }
    } })
  })
  await page.goto(url + path, { waitUntil: 'networkidle' })
  return {
    page,
    clean() {
      observer.assertClean()
      assert.deepEqual(webSockets, [], 'Offline story opened no WebSockets')
    },
  }
}

async function openIntro(page) {
  try { await button(page, 'Start new game').click({ timeout: 30_000 }) }
  catch (error) { console.log('MENU TEXT', (await page.locator('body').innerText()).slice(0, 800)); throw error }
  await panel(page).waitFor()
  assert.equal(await panel(page).getAttribute('data-detour-kind'), 'intro')
  assert.match(await panel(page).innerText(), /Samantha[\s\S]*Look at the Square/)
}

async function skipIntro(page) {
  await button(panel(page), 'Skip intro').click()
  await panel(page).waitFor({ state: 'hidden' })
  await waitForScreen(page, 'playing')
  await page.waitForFunction(() => /Last Pickup|Borrow the van|Torres Repair/.test(
    document.querySelector('[data-ui=objective]')?.textContent ?? '',
  ))
}

async function showPhone(page) {
  await page.keyboard.press('u')
  await waitForScreen(page, 'phone')
  const decline = page.locator('[data-phone="decline"]:visible')
  if (await decline.count()) await decline.first().click()
  await page.locator('[data-phone="app:detour"]').click()
  const inbox = page.getByRole('region', { name: 'Story inbox' })
  if (!await inbox.isVisible()) await button(page, 'Calls & texts').click()
  await inbox.waitFor()
  return inbox
}

async function storyVoiceSetting(page, value) {
  await button(page, 'Settings').click()
  const setting = page.getByLabel('Story voices', { exact: true })
  await setting.waitFor()
  if (value !== undefined) {
    const radio = page.getByLabel('Vehicle radio', { exact: true })
    const radioBefore = await radio.inputValue()
    await setting.selectOption(value)
    assert.equal(await radio.inputValue(), radioBefore, 'Story voice changes leave the vehicle radio setting alone')
  }
  const chosen = await setting.inputValue()
  await button(page, /Back/).click()
  return chosen
}

async function defaultCampaign() {
  const visited = await visit()
  const { page } = visited
  try {
    assert.equal(new URL(page.url()).search, '', 'The primary case must use the normal production address')
    await openIntro(page)
    assert.equal(await page.evaluate(() => typeof window.__detour), 'undefined', 'No story fixture is present on the production address')
    await page.waitForFunction(() => window.__storyVoiceTrace.clips.length >= 1)
    await shot(page, 'intro-square')
    await button(panel(page), 'Continue').press('Enter')
    assert.match(await panel(page).innerText(), /Raul[\s\S]*One case from the Square/)
    await page.waitForFunction(() => window.__storyVoiceTrace.clips.length >= 2)
    const portrait = await page.evaluate(() => window.__storyVoiceTrace)
    assert.notEqual(portrait.clips[0], portrait.clips[1], 'Each intro line plays its own recording')
    assert.equal(portrait.calls.length, 0, 'Recorded lines do not also use browser speech')
    assert.ok(portrait.paused > 0, 'Advancing a caption stops its previous recording')
    await button(panel(page), 'Replay voice').click()
    await page.waitForFunction(() => window.__storyVoiceTrace.clips.length >= 3)
    assert.equal((await page.evaluate(() => window.__storyVoiceTrace)).clips[2], portrait.clips[1])
    assert.match(await panel(page).innerText(), /Raul[\s\S]*One case from the Square/)
    await shot(page, 'intro-outside-the-shop')
    pass('At the normal production address, Start new game opens the captioned intro with recorded voices')

    await skipIntro(page)
    const { hudPrompt } = await state(page)
    if (/Start Last Pickup/i.test(hudPrompt)) await page.keyboard.press('f')
    await page.waitForFunction(() => /Maya|Borrow the van/i.test(window.__game.debug().hudPrompt))
    await page.keyboard.press('f')
    await panel(page).waitFor()
    assert.equal(await panel(page).getAttribute('data-detour-kind'), 'scene')
    assert.match(await panel(page).innerText(), /Maya Torres[\s\S]*Take my van.*signed loan slip/s)
    await shot(page, 'maya-loans-the-van')
    const mayaLines = []
    for (let index = 0; index < 3; index++) {
      await panel(page).waitFor()
      mayaLines.push(await panel(page).innerText())
      await button(panel(page), 'Continue').click()
    }
    assert.ok(mayaLines.some(line => /Springdale/.test(line)))
    await panel(page).waitFor({ state: 'hidden' })
    await page.waitForFunction(() => /Drive Maya.s van to the pickup/.test(document.querySelector('[data-ui=objective]')?.textContent ?? ''))
    assert.equal((await readJournal(page)).regional.detour.van.kind, 'van')
    await page.keyboard.press('e')
    await page.waitForFunction(() => window.__game.debug().vehicle === 'Wagon')
    await shot(page, 'last-pickup-driving')
    pass('Skip intro reaches Last Pickup, where normal controls speak to Maya, board her van, and update the mission HUD')

    await page.keyboard.press('p')
    await waitForScreen(page, 'pause')
    await button(page, 'Characters').click()
    const roster = page.getByRole('group', { name: 'Available characters' })
    await roster.waitFor()
    assert.equal(await roster.getByRole('button').count(), 3)
    assert.equal(await roster.getByRole('button', { name: /Eli Mercer|Nora Whitfield/ }).count(), 0)
    await button(roster, /Maya Torres/).click()
    const details = page.locator('[data-profile-details=maya]')
    assert.match(await details.innerText(), /Owner of Torres Repair/i)
    assert.doesNotMatch(await details.innerText(), /An open workbench|The loan slip/)
    await shot(page, 'characters')
    await button(page, /Back/).click()
    pass('Early Characters shows Raul, Samantha, and Maya, with later profiles and notes gated by the saved mission')

    assert.equal(await storyVoiceSetting(page, '0'), '0')
    await button(page, 'Resume game').click()
    await waitForScreen(page, 'playing')
    const inbox = await showPhone(page)
    assert.match(await inbox.innerText(), /Samantha[\s\S]*Willa has the case at the Square/)
    assert.doesNotMatch(await inbox.innerText(), /Nora has the records|I made it back to Maya/)
    await shot(page, 'calls-and-texts')
    await button(page, 'Put phone away').click()
    await waitForScreen(page, 'playing')
    pass('The in-world Detour phone opens Calls & texts with the currently unlocked story messages')

    await page.keyboard.press('p')
    await waitForScreen(page, 'pause')
    await button(page, 'Save & quit').click()
    await waitForScreen(page, 'main')
    const before = await readJournal(page)
    await page.reload({ waitUntil: 'networkidle' })
    await button(page, 'Continue game').click()
    await page.waitForFunction(() => /Drive Maya.s van to the pickup/.test(document.querySelector('[data-ui=objective]')?.textContent ?? ''))
    assert.equal(await panel(page).isVisible(), false, 'Continue skips the already completed introduction')
    const resumed = await readJournal(page)
    assert.equal(resumed.cash, before.cash)
    assert.equal(resumed.regional.detour.step, before.regional.detour.step)
    assert.equal(resumed.regional.detour.active, 'raul')
    assert.equal(resumed.regional.detour.van.kind, 'van')
    assert.equal((await state(page)).vehicle, 'Wagon')
    await page.keyboard.press('p')
    await waitForScreen(page, 'pause')
    assert.equal(await storyVoiceSetting(page), '0')
    pass('Continue game restores Raul, Maya’s van, the exact pickup checkpoint, and the independent muted Story voices setting')
    visited.clean()
  } finally {
    await page.close()
  }
}

async function playUnskippedIntro() {
  // The legacy shop-exit coordinates below belong to the original map, so this case plays it explicitly.
  const visited = await visit('/?map=original')
  const { page } = visited
  try {
    await storyVoiceSetting(page, '0')
    await openIntro(page)
    await button(panel(page), 'Continue').click()
    const journal = await readJournal(page)
    assert.equal(journal.regional.detour.introPending, true)
    // Migrate a real unfinished journal to the known exit of a legacy shop save.
    await page.addInitScript(({ slot, journal }) => {
      if (sessionStorage.getItem('detour-venue-fixture')) return
      sessionStorage.setItem('detour-venue-fixture', '1')
      localStorage.setItem(slot, JSON.stringify({ ...journal, x: 6200, z: 6207.4, vehicle: null,
        activities: { ...journal.activities, interior: 'shop' } }))
    }, { slot, journal })
    await page.reload({ waitUntil: 'networkidle' })
    await button(page, 'Continue game').click()
    await page.waitForFunction(() => {
      const game = window.__game.debug()
      return game.screen === 'playing' && game.interior === 'shop' && game.prompt === 'Return to the street'
    })
    assert.equal(await panel(page).isVisible(), false)
    assert.equal((await readJournal(page)).regional.detour.introPending, true)
    await page.keyboard.press('f')
    await page.waitForFunction(() => !window.__game.debug().interior)
    pass('An indoor save restores the room first and opens the pending story when the player leaves')
    await panel(page).waitFor()
    assert.match(await panel(page).innerText(), /Samantha[\s\S]*Look at the Square/)
    const captions = []
    for (let index = 0; index < 7; index++) {
      captions.push(await panel(page).innerText())
      await button(panel(page), index === 6 ? 'Play Last Pickup' : 'Continue').click()
    }
    assert.ok(captions.some(text => /parking lot/.test(text)))
    assert.ok(captions.some(text => /borrow the van/.test(text)))
    assert.equal((await page.evaluate(() => window.__storyVoiceTrace.calls)).length, 0,
      'Story voices Off leaves the full captioned intro playable without calling speech synthesis')
    assert.equal((await page.evaluate(() => window.__storyVoiceTrace.clips)).length, 0,
      'Story voices Off plays no recordings')
    await panel(page).waitFor({ state: 'hidden' })
    await waitForScreen(page, 'playing')
    assert.equal((await readJournal(page)).regional.detour.mission, 0)
    assert.equal((await readJournal(page)).regional.detour.introPending, undefined)
    visited.clean()
    pass('Continue restores an interrupted muted intro, then all seven captions lead into Last Pickup')
  } finally {
    await page.close()
  }
}

async function waitForResult(page, choose) {
  const dialog = panel(page)
  const visited = []
  let selected = false
  for (let index = 0; index < 30; index++) {
    const current = await story(page)
    if (await dialog.isVisible()) {
      const kind = await dialog.getAttribute('data-detour-kind')
      if (kind === 'result') return { visited, selected, current: await story(page) }
      visited.push(await dialog.innerText())
      const option = choose && !selected ? button(dialog, choose) : null
      if (option && await option.count()) {
        await option.click()
        selected = true
      } else {
        await button(dialog, 'Continue').click()
      }
      continue
    }
    const { view } = current
    if (view.kind === 'switch' || (view.canSwitch && view.lead !== 'either' && view.lead !== current.active)) {
      await page.keyboard.press('j')
      await page.waitForFunction(active => window.__detour.state().active !== active, current.active)
      continue
    }
    assert.ok(['start', 'talk', 'beat'].includes(view.kind), `Unexpected staged step: ${view.stepId}`)
    if (view.target) {
      await page.evaluate(({ x, z }) => window.__game.travel(x, z), view.target)
    }
    await page.keyboard.press('f')
    await page.waitForFunction(({ mission, code }) => window.__game.debug().screen === 'modal' ||
      window.__detour.state().mission !== mission || window.__detour.state().view.stepCode !== code,
    { mission: current.mission, code: view.stepCode })
  }
  assert.fail('The staged story did not reach its result card')
}

async function checkpointsAndEndings() {
  const visited = await visit('/?verify&storyStart')
  const { page } = visited
  try {
    await openIntro(page)
    await skipIntro(page)
    await page.keyboard.press('h')
    assert.equal(await panel(page).isVisible(), false, 'Crew wheel stays locked before Meet at the Shop')
    await fixture(page, 0, 'borrow-van')
    await page.evaluate(() => window.__game.fieldFixture('health'))
    const retry = button(page, 'Retry checkpoint')
    await retry.waitFor()
    await shot(page, 'retry-checkpoint')
    await retry.click()
    await page.waitForFunction(() => window.__detour.state().view.stepId === 'borrow-van' &&
      window.__game.debug().screen === 'playing')
    assert.equal((await state(page)).health, 100)
    pass('The actual clinic outcome offers Retry checkpoint and returns the lead to the current mission')

    await fixture(page, 0, 'answer-organizer')
    const { target } = (await story(page)).view
    await page.evaluate(({ x, z }) => window.__game.travel(x, z), target)
    await page.keyboard.press('f')
    await panel(page).waitFor()
    assert.match(await panel(page).innerText(), /Nora Whitfield[\s\S]*never booked that pickup/)
    for (let index = 0; index < 3; index++) await button(panel(page), 'Continue').click()
    await panel(page).waitFor({ state: 'hidden' })
    const calls = await showPhone(page)
    const nora = calls.locator('[data-kind=call]').filter({ hasText: 'Nora Whitfield' })
    assert.equal(await nora.count(), 1)
    assert.match(await nora.innerText(), /Call|Answered/i)
    await shot(page, 'answered-call')
    await button(page, 'Put phone away').click()
    await waitForScreen(page, 'playing')
    pass('Answering Nora through the live interaction records the call alongside the campaign texts')

    const before = (await state(page)).cash
    await fixture(page, 0, 'case-secure')
    const result = await waitForResult(page)
    assert.ok(result.current.completed.includes(0))
    assert.match(await panel(page).innerText(), /Mission complete/i)
    assert.match(await panel(page).innerText(), /Last Pickup[\s\S]*\$400/)
    assert.equal((await state(page)).cash, before + 400)
    await shot(page, 'mission-receipt')
    await button(panel(page), 'Continue').click()
    await waitForScreen(page, 'playing')
    const inbox = await showPhone(page)
    assert.match(await inbox.innerText(), /I made it back to Maya/)
    await button(page, 'Put phone away').click()
    await waitForScreen(page, 'playing')
    await page.reload({ waitUntil: 'networkidle' })
    await button(page, 'Continue game').click()
    await page.waitForFunction(() => window.__detour?.state()?.completed.includes(0))
    assert.equal((await state(page)).cash, before + 400, 'The mission receipt never reapplies the payout on reload')
    assert.equal(await panel(page).isVisible(), false)
    pass('The mission receipt shows the real $400 award once, opens the next story text, and stays paid after Continue')

    await fixture(page, 2, 'two-leads')
    await waitForResult(page)
    await button(panel(page), 'Continue').click()
    const beforeSwitch = (await story(page)).active
    await page.keyboard.press('h')
    await panel(page).waitFor()
    assert.equal(await panel(page).getAttribute('data-detour-crew'), '')
    await shot(page, 'crew-wheel')
    const switchButton = button(panel(page), 'Switch')
    await switchButton.waitFor()
    await page.keyboard.press('ArrowRight')
    assert.equal(await button(panel(page), 'Back').evaluate(el => el === document.activeElement), true)
    await page.keyboard.press('ArrowUp')
    assert.equal(await switchButton.evaluate(el => el === document.activeElement), true)
    await page.keyboard.press('Enter')
    await page.waitForFunction(active => window.__detour.state().active !== active, beforeSwitch)
    pass('The crew wheel becomes available after Meet at the Shop and switches control to the other lead')

    for (const { ending, trust, condition, flags, choice, line } of [
      { ending: 'keys', trust: 85, condition: 90, flags: ['wrongVanWaited', 'loanVerified'],
        choice: /Walk Maya through the van check/, line: /here are the keys/ },
      { ending: 'bill', trust: 30, condition: 39, flags: ['wrongVanService'],
        choice: /Let Maya check the van/, line: /repair bill/ },
    ]) {
      await fixture(page, 8, 'van-check', {
        trust, flags, van: { x: 300, z: 172, yaw: 0, kind: 'van', lost: false, condition },
      })
      const final = await waitForResult(page, choice)
      assert.ok(final.selected, 'The staged inspection needs the actual trust choice')
      assert.equal(final.current.ending, ending)
      assert.ok(final.current.completed.includes(8))
      assert.ok(final.visited.some(text => line.test(text)), 'The ending was shown in Maya’s authored dialogue')
      assert.ok(final.visited.some(text => /Walking distance\./.test(text)), 'The bakery breakfast exchange plays in both endings')
      assert.match(await panel(page).innerText(), /After the Lights/)
      await shot(page, `ending-${ending}`)
      await button(panel(page), 'Continue').click()
      await waitForScreen(page, 'playing')
      pass(`The staged finale plays Maya’s ${ending === 'keys' ? 'keys' : 'repair bill'} decision, breakfast scene, and mission result`)
    }
    visited.clean()
  } finally {
    await page.close()
  }
}

async function speechFallback() {
  const { page } = await visit('/', { blockRecordings: true })
  try {
    await openIntro(page)
    await page.waitForFunction(() => window.__storyVoiceTrace.calls.length >= 1)
    await button(panel(page), 'Continue').press('Enter')
    await page.waitForFunction(() => window.__storyVoiceTrace.calls.length >= 2)
    const trace = await page.evaluate(() => window.__storyVoiceTrace)
    assert.match(trace.calls[0].text, /Look at the Square/)
    assert.match(trace.calls[1].text, /One case from the Square/)
    assert.ok(trace.calls.every(call => call.local && /^en-/i.test(call.lang)))
    assert.notEqual(trace.calls[0].pitch, trace.calls[1].pitch)
    pass('When recordings cannot load, the intro falls back to local browser voices')
  } finally {
    await page.close()
  }
}

try {
  await defaultCampaign()
  await speechFallback()
  await playUnskippedIntro()
  await checkpointsAndEndings()
  pass('All story sessions completed offline without browser errors, unexpected requests, or WebSockets')
  console.log(`PASS ${report.checks.length} Detour opening and presentation checks`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await writeFile(resolve(output, 'runtime.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
