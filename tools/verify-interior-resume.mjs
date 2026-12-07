import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {frames, launch, observe, state, url} from './browser.mjs'

const slot = 'ozark-after-hours.slot.1'
const room = 'tigerGym'
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {interiorSolids} from './src/world/interiorPlan'
      export {regionalVenues} from './src/world/regionalVenues'`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {interiorSolids, regionalVenues} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const {x, z, w, d} = regionalVenues[room]
const fixture = {
  version: 1, x: x + 12.58, z: z - 11.82, yaw: 1.2345, cash: 3427,
  health: 87.5, hour: 16.15, stars: 0, activities: {interior: room}, vehicle: null,
}
const solids = interiorSolids(room)
const tolerance = .00001

function clear(worldX, worldZ) {
  const localX = worldX - x, localZ = worldZ - z
  // Keep the navigation clearance while allowing floating-point round trips.
  const inset = .08 - tolerance
  return solids.every(([x0, x1, z0, z1]) =>
    localX <= x0 - inset || localX >= x1 + inset ||
    localZ <= z0 - inset || localZ >= z1 + inset)
}

assert.equal(clear(fixture.x, fixture.z), false, 'the legacy fixture now overlaps furniture')
const browser = await launch(process.env.VERIFY_RENDERER || 'swiftshader')
try {
  const context = await browser.newContext({viewport: {width: 1280, height: 720}})
  assert.deepEqual((await context.storageState()).origins, [], 'browser context starts without a save')
  await context.addInitScript(({slot, fixture}) => {
    if (localStorage.getItem(slot) === null) localStorage.setItem(slot, JSON.stringify(fixture))
  }, {slot, fixture})
  const page = await context.newPage()
  const observer = observe(page)

  async function resume() {
    await page.getByRole('button', {name: 'Continue game', exact: true}).click()
    await page.waitForFunction(() => window.__game?.debug().screen === 'playing')
    await frames(page, 3)
    const player = await state(page)
    assert.equal(player.interior, room)
    assert.equal(player.cash, fixture.cash)
    assert.ok(Math.abs(player.yaw - fixture.yaw) < tolerance, 'heading survives the save')
    assert.equal(player.inVehicle, false)
    assert.ok(Math.abs(player.x - x) <= w / 2 - .48 + tolerance, 'within room width')
    assert.ok(Math.abs(player.z - z) <= d / 2 - .48 + tolerance, 'within room depth')
    assert.ok(clear(player.x, player.z), 'resumed position is clear of furniture')
    assert.ok(Math.hypot(player.x - fixture.x, player.z - fixture.z) < 1.5, 'recovery remains close to the saved position')
    const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), slot)
    assert.equal(stored.version, fixture.version)
    assert.equal(stored.activities.interior, room)
    assert.equal(stored.cash, fixture.cash)
    assert.ok(Math.abs(stored.yaw - fixture.yaw) < tolerance, 're-persisted heading matches')
    assert.ok(Math.hypot(stored.x - player.x, stored.z - player.z) < tolerance, 'recovered position persisted')
    return player
  }

  await page.goto(new URL('/?verify', url).href, {waitUntil: 'networkidle'})
  const first = await resume()
  await page.reload({waitUntil: 'networkidle'})
  const second = await resume()
  assert.ok(Math.hypot(second.x - first.x, second.z - first.z) < tolerance, 'reload retains the recovered point')
  observer.assertClean()
  console.log(`PASS legacy Tiger Gym save recovered at (${first.x.toFixed(3)}, ${first.z.toFixed(3)}) and continued again`)
} finally {
  await browser.close()
}
