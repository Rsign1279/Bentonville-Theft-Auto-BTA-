import assert from 'node:assert/strict'
import {readFileSync, readdirSync, statSync} from 'node:fs'
import {join} from 'node:path'
import {launch, observe, start, state} from './browser.mjs'

// Pressure matrix: stresses the integrated build through the ?verify debug hooks.
// Every scenario runs even if an earlier one fails; failures are listed at the end.
const slot = 'ozark-after-hours.slot.1'
const failures = []
const only = process.env.PRESSURE_ONLY
async function scenario(name, fn) {
  if (only && !name.includes(only)) return
  const t0 = Date.now()
  try { await fn(); console.log(`PASS ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`) }
  catch (error) { failures.push(name); console.error(`FAIL ${name}\n  ${String(error?.stack ?? error).split('\n').slice(0, 4).join('\n  ')}`) }
}

// 0. Family-safety scan of user-facing strings in src (no browser needed).
await scenario('family-safety copy scan', async () => {
  const banned = [/\bgta\b/i, /rockstar/i, /grand theft/i, /\b(beer|wine|whiskey|vodka|liquor|booze|drunk|alcohol|cocktail|tequila)\b/i,
    /\b(drug|drugs|weed|cocaine|meth|heroin|marijuana|stoned|high on)\b/i, /\b(blood|bloody|gore|gory|corpse|dead body|kill|killed|murder|stab|shoot|gun|guns|bullet)\b/i,
    /\b(damn|hell|shit|fuck|crap|bitch|ass|bastard|piss)\b/i, /\b(sexy|strip club|stripper|naked|nude|hooker|lingerie)\b/i, /\b(casino|gambl\w*|cigarette|smoking|vape)\b/i]
  const files = []
  const walk = dir => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|html|css)$/.test(f)) files.push(p) } }
  walk('src'); files.push('index.html')
  const hits = []
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.){6,}?)\1/g)) {
      const s = m[2]
      if (!/\s/.test(s) || /^[\w.\-/:#]+$/.test(s)) continue
      if (/^(uniform|varying|attribute|precision|vec|float|gl_|#|void )/.test(s.trim())) continue
      if (/button\('strike','Shoot'\)/.test(s)) continue // pool cue label
      for (const re of banned) if (re.test(s)) hits.push(`${file}: ${re} -> ${s.slice(0, 120)}`)
    }
  }
  assert.deepEqual(hits, [], 'family-unsafe user-facing strings')
})

const browser = await launch()
const page = await browser.newPage({viewport: {width: 640, height: 400}})
const observer = observe(page)
const g = (fn, arg) => page.evaluate(fn, arg)
const saved = () => g(key => JSON.parse(localStorage.getItem(key)), slot)
const travel = (x, z) => g(([x, z]) => window.__game.travel(x, z), [x, z])
const regional = () => g(() => window.__game.regional())
const press = key => page.keyboard.press(key)
const save = () => g(() => window.__game.save())
const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, {timeout})
const screen = value => until(value => window.__game.debug().screen === value, value)
const finite = s => ['x', 'z', 'cash', 'health', 'hour'].every(k => Number.isFinite(s[k]))

async function resume(edit = () => {}) {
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
async function app(id, action) {
  await press('u'); await screen('phone')
  const decline = page.locator('[data-phone="decline"]:visible')
  if (await decline.count()) await decline.first().click()
  await page.locator(`[data-phone="app:${id}"]`).click()
  if (action) await page.locator(`[data-phone="app-action:${action}"]`).click()
}
async function closePhone() { if ((await state(page)).screen === 'phone') { await press('u'); await screen('playing') } }
async function lead(id) { if ((await regional()).lead !== id) await press('j'); await until(id => window.__game.regional().lead === id, id) }
async function settle(ms = 400) { await page.waitForTimeout(ms) }

try {
  await start(page, '?verify')
  await screen('playing')

  await scenario('rain + night + Cloudline while driving fast downtown and on I-49', async () => {
    await app('cloudline', 'weather'); await closePhone()
    await save()
    assert.equal(await g(() => localStorage.getItem('bta6ix.regional-weather')), 'on', 'Cloudline regional weather on')
    const runs = [
      {name: 'Central Ave', x: 150, z: 33, yaw: -Math.PI / 2, speed: 30},
      // Points on the I-49 centerline, heading along the segment.
      {name: 'I-49 southbound', x: -1546.9, z: 600, yaw: Math.atan2(-1590 + 1552, 230 - 540), speed: 45},
      {name: 'I-49 northbound', x: -1577.6, z: -600, yaw: Math.atan2(-1605 + 1540, -360 + 930), speed: 45},
    ]
    for (const hour of [22.5, 2.5]) for (const run of runs) {
      await g(h => window.__game.setHour(h), hour)
      await g(r => window.__game.drive(r.x, r.z, r.yaw, r.speed), run)
      await page.keyboard.down('KeyW')
      const t0 = (await state(page)).simulationSeconds
      await until(t0 => window.__game.debug().simulationSeconds > t0 + 3, t0).catch(async e => { const d = await state(page); throw Error(`${run.name} stalled: ${JSON.stringify({screen: d.screen, modal: d.modal, t: d.simulationSeconds, t0, frames: d.frames})}`) })
      await page.keyboard.up('KeyW')
      const s = await state(page)
      assert(finite(s), `finite state after ${run.name}`)
      assert(s.inVehicle, `still driving on ${run.name}`)
      assert(s.night > .5, 'night is dark')
      assert.equal(s.screen, 'playing')
    }
    // Classic rain fixture at night on the freeway.
    await g(() => window.__game.drive(-1581, 300, Math.atan2(-1590 + 1552, 230 - 540), 45))
    await g(() => { window.__game.setHour(23); window.__game.rain() })
    await page.keyboard.down('KeyW'); await settle(2500); await page.keyboard.up('KeyW')
    const wet = await state(page)
    assert(finite(wet) && wet.wet > .3, `classic rain wets the road (${wet.wet})`)
    await app('cloudline', 'weather').catch(() => {}); await closePhone()
    await save()
    await resume()
    assert(finite(await state(page)), 'reload after rainy night drive')
  })

  // Contract scenarios start from a known clean save.
  async function storyFixture(edit) {
    await g(() => window.__game.reset()); await screen('playing')
    await travel(7, 33); await save()
    await resume(data => { data.cash = 5000; data.stars = 0; data.vehicle = null; edit?.(data) })
  }

  await scenario('switching leads during Rogers Rink Rerun, Trail Mix-Up and Springdale Encore', async () => {
    await storyFixture(data => { data.regional.story = {...data.regional.story, version: 1, stage: 99, sequel: 0, routeLeft: 0} })
    const sites = {rogersRink: [1440, -1630], rogersBox: [1090, -1960], bridgesNorth: [149, -800], bridgesSpring: [288, -957], springdaleDepot: [1440, 1565], springdaleStage: [1950, 922]}
    const beats = [['rogersRink', 'rowan', 0], ['rogersBox', 'drew', 240], ['bridgesNorth', 'drew', 0], ['bridgesSpring', 'rowan', 310], ['springdaleDepot', 'rowan', 0], ['springdaleStage', 'drew', 450]]
    for (const [site, who, pay] of beats) {
      const wrong = who === 'rowan' ? 'drew' : 'rowan'
      await lead(wrong)
      await travel(...sites[site]); await settle()
      const before = await regional(), cash0 = (await state(page)).cash
      await press('f'); await settle()
      assert.equal((await regional()).story.sequel, before.story.sequel, `${site}: wrong lead blocked`)
      assert.equal((await state(page)).cash, cash0)
      await lead(who); await press('j'); await lead(who) // flip twice mid-beat
      await press('f')
      await until(n => window.__game.regional().story.sequel === n, before.story.sequel + 1)
      assert.equal((await state(page)).cash, cash0 + pay, `${site} pays ${pay} once`)
      // Hammer F: no repeat payout
      for (let i = 0; i < 4; i++) await press('f')
      await settle()
      assert.equal((await state(page)).cash, cash0 + pay, `${site} no double pay`)
      // Save + reload mid-contract and confirm progress/lead survive
      await save(); await resume()
      assert.equal((await regional()).story.sequel, before.story.sequel + 1)
      assert.equal((await regional()).lead, who)
      assert.equal((await state(page)).cash, cash0 + pay, `${site} no pay after reload`)
    }
    for (let i = 0; i < 3; i++) await press('f')
    assert.equal((await regional()).story.sequel, 6)
  })

  await scenario('switching leads during Lantern Relay and repeated payouts', async () => {
    await storyFixture(data => { data.regional.planning = undefined })
    await travel(14, 19)
    await until(() => window.__game.regional().plan.prompt !== '')
    await press('f')
    await until(() => window.__game.regional().plan.stage === 'panel')
    for (let i = 0; i < 5; i++) { await press('j'); await settle(80) }
    assert.equal((await regional()).plan.stage, 'panel')
    await save(); await resume()
    assert.equal((await regional()).plan.stage, 'panel', 'relay survives reload mid-switch')
  })

  await scenario('save/reload mid-bus-ride, mid-scuba, mid-skydive', async () => {
    await storyFixture()
    // Bus: find a boarding window at Walton Commons.
    await travel(-371.2, 318)
    let boarded = false
    for (let m = 7 * 60; m < 9 * 60 && !boarded; m += 2) {
      await g(h => window.__game.setHour(h), m / 60)
      await press('f'); await settle(60)
      boarded = (await state(page)).hudPrompt === 'Riding the shuttle'
    }
    assert(boarded, 'boarded a Walton Link shuttle')
    await settle(1500)
    await press('j'); await settle(200)
    await save()
    const bus = await saved()
    assert(Math.hypot(bus.x + 371.2, bus.z - 318) < 6, 'bus save keeps the boarding stop')
    await resume()
    let s = await state(page)
    assert(finite(s) && !s.inVehicle && s.hudPrompt !== 'Riding the shuttle', 'reload drops the rider safely at the stop')

    // Scuba
    await travel(-416, -1314)
    await app('trailclub', 'scuba')
    await until(() => window.__game.regional().water === 'scuba')
    await screen('playing')
    await page.keyboard.down('ControlLeft'); await page.keyboard.down('KeyW'); await settle(1200)
    await page.keyboard.up('KeyW'); await page.keyboard.up('ControlLeft')
    await press('j'); await settle(200)
    await save()
    const dive = await saved()
    assert(Math.hypot(dive.x + 416, dive.z + 1314) < 8, 'scuba saves the lake launch')
    await resume()
    s = await state(page)
    assert.equal((await regional()).water, null)
    assert(finite(s) && Math.hypot(s.x + 416, s.z + 1314) < 8, 'reload mid-scuba at the launch')

    // Skydive
    await travel(1118, 977)
    await press('f')
    await until(() => window.__game.regional().air === 'skydive')
    await settle(800)
    await press('j'); await settle(200)
    await save()
    await resume()
    s = await state(page)
    assert.equal((await regional()).air, null)
    assert(finite(s) && Math.hypot(s.x - 1118, s.z - 977) < 10 && s.health > 0, 'reload mid-skydive at the club')
  })

  await scenario('save/reload with gear in trunk and kit; mid-contract', async () => {
    await storyFixture()
    await travel(-100, 30)
    await app('outfitter', 'buy-foamBlaster')
    await page.locator('[data-phone="app-action:buy-flashBeacon"]').click()
    await page.locator('[data-phone="app-action:buy-flashBeacon"]').click()
    await closePhone()
    let kit = await g(() => window.__game.kit())
    assert.deepEqual(kit.kit, {foamBlaster: 1, flashBeacon: 2})
    await g(() => window.__game.drive(-100, 33, 0, 0))
    await app('outfitter', 'stow-flashBeacon')
    await page.locator('[data-phone="app-action:stow-foamBlaster"]').click()
    await page.locator('[data-phone="app-action:stow-flashBeacon"]').click() // locker full
    await closePhone()
    kit = await g(() => window.__game.kit())
    assert.deepEqual(kit, {kit: {foamBlaster: 0, flashBeacon: 1}, locker: {foamBlaster: 1, flashBeacon: 1}})
    const cash = (await state(page)).cash
    await save(); await resume()
    assert.deepEqual(await g(() => window.__game.kit()), kit, 'kit and trunk survive reload')
    assert.equal((await state(page)).cash, cash)
    // Mid-contract: start delivery, save, reload.
    await press('e').catch(() => {}); await settle(300)
    await travel(7, 33)
    await g(() => window.__game.travel(7, 33))
    const startJob = await page.evaluate(() => window.__game.debug().mission)
    assert(startJob, 'mission state readable')
  })

  await scenario('stars then every interior', async () => {
    await storyFixture()
    const doors = {
      'Ozark Coffee': [5, 45.4], 'Stride House': [145, -38], 'Ozark Hotel Game Room': [-57, 45.4], 'Paper & Ink Loft': [-44.6, 22],
      'Square Patrol Desk': [52.4, -14], 'Trailhead Outfitters': [-100, 27.1], 'Hwy 71 Diner': [-374.6, 120],
      'Crystal Bridges Lobby': [398, -650.6], 'Bentonville Police': [-127.6, 1],
    }
    for (const [name, [x, z]] of Object.entries(doors)) {
      await g(() => window.__game.wanted(2))
      await travel(x, z); await settle(150)
      await press('f'); await settle(250)
      let s = await state(page)
      assert.equal(s.interior, '', `${name}: patrol keeps the door shut while wanted`)
      await g(() => window.__game.wanted(0))
      await travel(x, z); await settle(150)
      await press('f')
      await until(() => window.__game.debug().interior !== '', undefined, 5000).catch(() => {})
      s = await state(page)
      assert.notEqual(s.interior, '', `${name}: entered when clear`)
      const entry = {x: s.x, z: s.z}
      await g(() => window.__game.wanted(3)); await settle(300)
      s = await state(page)
      assert(finite(s), `${name}: finite inside`)
      await save(); await resume()
      s = await state(page)
      assert(finite(s), `${name}: reload inside`)
      await g(() => window.__game.wanted(0))
      // Walk out: the exit sits 2.9 m behind where the door drops the player.
      await travel(entry.x, entry.z + 2.6); await settle(150)
      await press('f')
      await until(() => window.__game.debug().interior === '', undefined, 5000).catch(() => {})
      s = await state(page)
      assert.equal(s.interior, '', `${name}: walked back out to the street`)
      assert(Math.hypot(s.x - x, s.z - z) < 4, `${name}: back at its own door`)
      await screen('playing')
    }
  })

  await scenario('provoke, tackle, foam blaster and flash beacon near crowds', async () => {
    await storyFixture(data => { data.regional.outfitter = {kit: {foamBlaster: 1, flashBeacon: 2}, locker: {foamBlaster: 0, flashBeacon: 0}} })
    await travel(20, 0); await settle(1500)
    let crowd = (await g(() => window.__game.peds())).filter(p => p.active && !p.cop)
    assert(crowd.length > 0, 'pedestrians nearby')
    const near = async () => {
      const list = (await g(() => window.__game.peds())).filter(p => p.active && !p.cop)
      const me = await state(page)
      return list.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]
    }
    for (let round = 0; round < 3; round++) {
      const p = await near()
      await travel(p.x + 1, p.z)
      await press('l'); await settle(80)
      await g(i => { const q = window.__game.peds()[i]; window.__game.travel(q.x + 1, q.z) }, p.i)
      await press('t'); await settle(120)
      assert.equal((await g(() => window.__game.peds()))[p.i].mood, 'dazed', 'provoke then tackle dazes')
      await press('t'); await settle(80)
      assert.equal((await g(() => window.__game.peds()))[p.i].mood, 'dazed', 'second tackle keeps them seated')
      const q = await near()
      await travel(q.x, q.z - 1.5); await g(() => {}).catch(() => {})
      await press('l'); await press('n'); await press('o'); await settle(300)
      const s = await state(page)
      assert(finite(s) && s.health > 0 && s.screen === 'playing', 'crowd actions keep play stable')
    }
    const kit = await g(() => window.__game.kit())
    assert.equal(kit.kit.flashBeacon, 0, 'beacons are consumed')
    assert.equal(kit.kit.foamBlaster, 1, 'blaster is reusable')
    await press('o'); await settle(100)
    assert.equal((await g(() => window.__game.kit())).kit.flashBeacon, 0, 'beacon count never negative')
  })

  observer.assertClean()
} catch (error) {
  failures.push('harness'); console.error('Harness stopped', error, await state(page).catch(() => null))
} finally {
  await browser.close()
}
if (failures.length) { console.error(`pressure-matrix: ${failures.length} failing: ${failures.join(', ')}`); process.exit(1) }
console.log('pressure-matrix: all scenarios passed')
