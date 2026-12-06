import assert from 'node:assert/strict'
import {launch, observe, start, state} from './browser.mjs'

const browser = await launch()
const slot = 'ozark-after-hours.slot.1'

try {
  const page = await browser.newPage({viewport: {width: 800, height: 480}})
  const observer = observe(page)
  const travel = (x, z) => page.evaluate(([x, z]) => window.__game.travel(x, z), [x, z])
  const save = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot)
  const button = name => page.getByRole('button', {name})
  const readPrompt = text => page.waitForFunction(text => window.__game.debug().prompt.includes(text), text)
  const waitForRoom = room => page.waitForFunction(room => window.__game.debug().interior === room, room)

  async function enter(room, x, z) {
    await travel(x, z)
    await readPrompt('Enter ')
    await page.keyboard.press('f')
    await waitForRoom(room)
  }

  async function leave(x, z) {
    await travel(x, z)
    await readPrompt('Return to the street')
    await page.keyboard.press('f')
    await waitForRoom('')
  }

  async function counter(name, x, z, prompt) {
    await travel(x, z)
    await readPrompt(prompt)
    await page.keyboard.press('f')
    await page.getByRole('dialog', {name}).waitFor()
  }

  async function continueGame() {
    await page.reload({waitUntil: 'networkidle'})
    await button('Continue game').click()
    await page.waitForFunction(() => window.__game.debug().screen === 'playing')
  }

  await start(page, '?verify&quality=performance')
  // Lower the saved health once to exercise a paid refreshment without a damage fixture.
  await page.addInitScript(key => {
    if (sessionStorage.getItem('recreation-fixture')) return
    const data = JSON.parse(localStorage.getItem(key))
    data.health = 45
    localStorage.setItem(key, JSON.stringify(data))
    sessionStorage.setItem('recreation-fixture', '1')
  }, slot)
  await continueGame()
  assert.equal((await state(page)).health, 45)

  await enter('diner', 5, 45.4)
  await counter('Ozark Coffee', 6500, 6195.4, 'Browse the snack counter')
  await button(/Ozark Berry Smoothie/).click()
  assert.equal((await state(page)).health, 77)
  assert.equal((await save()).activities.interior, 'diner')
  await page.keyboard.press('Escape')
  await leave(6500, 6207.4)
  console.log('PASS Ozark Coffee opens from the street and a refreshment heals then autosaves')

  await enter('gym', 145, -38)
  await counter('Stride House', 6550, 6194.6, 'Start a workout')
  await button('Guided reps').click()
  for (let i = 0; i < 5; i++) await button('Do a rep').click()
  assert.equal((await save()).regional.recreation.fitness, 4)
  await page.keyboard.press('Escape')
  await leave(6550, 6208.4)
  console.log('PASS Stride House guided circuit raises fitness and returns control in the room')

  await enter('pool', -57, 45.4)
  await counter('Ozark Hotel Game Room', 6600, 6194.4, 'Play a round of pool')
  await button('Rack the balls').click()
  async function setRange(name, value) {
    await page.getByRole('slider', {name, exact: true}).evaluate((input, value) => {
      input.value = String(value)
      input.dispatchEvent(new Event('input', {bubbles: true}))
    }, value)
  }
  await setRange('Power', 100)
  await setRange('Aim', 26)
  await button('Shoot').click()
  await button('Shoot').waitFor()
  await setRange('Aim', 73)
  await button('Shoot').click()
  await button('Rack again').waitFor()
  assert.equal((await save()).regional.recreation.bestPool, 2)
  await button('Close activity').click()
  await leave(6600, 6207.9)
  console.log('PASS Ozark Hotel billiards completes a real two-shot rack and persists the best score')

  const shop = await page.evaluate(() => window.__game.doors.shop)
  await enter('shop', shop.x + 1.5, shop.z)
  await page.keyboard.press('h')
  await button('Start a shift').click()
  for (const shelf of ['Pantry shelf', 'Fresh shelf', 'Chilled shelf', 'Pantry shelf', 'Chilled shelf']) {
    await button(shelf).click()
  }
  assert.equal((await save()).regional.recreation.shifts, 1)
  assert.equal((await state(page)).cash, 255)
  await page.keyboard.press('Escape')
  await continueGame()
  await waitForRoom('shop')
  await page.keyboard.press('h')
  await page.getByText(/Stock is sorted/).waitFor()
  assert.equal((await save()).regional.recreation.fitness, 4)
  assert.equal((await save()).regional.recreation.bestPool, 2)
  assert.equal((await state(page)).cash, 255)
  assert.equal((await state(page)).health, 77)
  console.log('PASS Five & Dime pays for a completed shift and restores the cooldown, cash and progress on reload')
  observer.assertClean()
} finally {
  await browser.close()
}
