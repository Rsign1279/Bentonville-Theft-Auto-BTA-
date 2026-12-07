import assert from 'node:assert/strict'
import {frames, launch, observe, state, url} from './browser.mjs'

const target = new URL(url)
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname), 'Use a local preview for save fixtures')

const key = 'ozark-after-hours.slot.1'
const outdoor = {version: 1, yaw: 0, cash: 824, health: 92, hour: 14, stars: 0, activities: {}, vehicle: null}
const courier = {kind: 'Courier', color: 0x587861, damage: 9, odometer: 43}
const fixtures = [
  {name: 'west of the widened map', x: -2230, z: 193},
  {name: 'east of the map in a saved Courier', x: 2080, z: 145, vehicle: courier},
  {name: 'north of the map', x: -364, z: -2040},
  {name: 'south of the map', x: 311, z: 2060},
  {name: 'an existing West High save west of the regional square', x: -2020, z: -105.4, keep: true},
  {name: 'a legitimate off-map Commons room', x: 7050, z: 6210.2, interior: 'commons', keep: true},
]

const browser = await launch(process.env.VERIFY_RENDERER || 'swiftshader')
try {
  const page = await browser.newPage({viewport: {width: 640, height: 400}})
  const observer = observe(page)
  await page.goto(`${target.origin}/?verify&quality=performance`, {waitUntil: 'networkidle'})
  for (const fixture of fixtures) {
    const {x, z, vehicle = null, interior = ''} = fixture
    const save = {...outdoor, x, z, vehicle, activities: {interior}}
    await page.evaluate(({key, save}) => localStorage.setItem(key, JSON.stringify(save)), {key, save})
    await page.reload({waitUntil: 'networkidle'})
    await page.getByRole('button', {name: 'Continue game', exact: true}).click()
    await page.waitForFunction(() => window.__game.debug().screen === 'playing')
    await frames(page, 3)

    const pose = await state(page)
    assert.equal(pose.interior, interior, fixture.name)
    assert.equal(pose.cash, outdoor.cash, 'save recovery preserves existing progress')
    if (vehicle) assert.equal(pose.vehicle, vehicle.kind, 'save recovery preserves the vehicle')
    if (fixture.keep) {
      assert.ok(Math.hypot(pose.x - x, pose.z - z) < .8, `${fixture.name} keeps its legal position`)
    } else {
      assert.ok(Math.hypot(pose.x - 7, pose.z - 33) < 5, `${fixture.name} resumes safely in town`)
      assert.ok(pose.x > -2200 && pose.x < 1980 && Math.abs(pose.z) < 1980, 'recovery clears the world boundary')
    }
    console.log(`PASS ${fixture.name}`)
  }
  observer.assertClean()
  console.log(`${fixtures.length} world-edge save checks passed`)
} finally {
  await browser.close()
}
