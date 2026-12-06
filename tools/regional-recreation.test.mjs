import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export {RegionalRecreation} from './src/systems/regionalRecreation'; export {RegionalPool} from './src/systems/regionalPool';",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {RegionalRecreation, RegionalPool} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

function fixture(cash = 25, health = 45) {
  const state = {cash, health, saves: 0, events: []}
  const recreation = new RegionalRecreation({
    cash: () => state.cash,
    changeCash: amount => state.cash += amount,
    health: () => state.health,
    heal: amount => state.health += amount,
    autosave: () => state.saves++,
    completed: activity => state.events.push(activity),
  })
  return {state, recreation}
}

test('refreshments check balance and cap healing before spending', () => {
  const {state, recreation} = fixture()
  assert.equal(recreation.buy('unknown'), false)
  assert.equal(recreation.buy('smoothie'), true)
  assert.deepEqual(state, {cash: 7, health: 77, saves: 1, events: []})
  assert.equal(recreation.buy('soda'), false)
  state.cash = 20; state.health = 97
  assert.equal(recreation.buy('snack'), true)
  assert.equal(state.health, 100)
  assert.equal(recreation.buy('soda'), false)
  assert.equal(state.cash, 8)
  assert.equal(state.saves, 2)
})

test('timed workouts count one rep per cue and only reward a finished circuit', () => {
  const {state, recreation} = fixture()
  assert.equal(recreation.startWorkout(10), true)
  assert.equal(recreation.rep(10.05), false)
  for (let i = 0; i < 5; i++) {
    const t = 10 + i * 1.25 + .65
    assert.equal(recreation.rep(t), true)
    assert.equal(recreation.rep(t + .02), false)
  }
  assert.equal(recreation.fitness, 6)
  assert.equal(recreation.workouts, 1)
  assert.deepEqual(state.events, ['workout'])
  assert.equal(state.saves, 1)
  recreation.startWorkout(40)
  recreation.rep(40.65)
  assert.equal(recreation.workoutView(50), null)
  assert.equal(recreation.fitness, 6)
  assert.equal(state.saves, 1)
})

test('guided reps and walking build bounded fitness that improves refreshment recovery', () => {
  const {state, recreation} = fixture()
  assert.equal(recreation.startWorkout(4, true), true)
  for (let i = 0; i < 5; i++) assert.equal(recreation.rep(4.1 + i), true)
  assert.equal(recreation.fitness, 4)
  for (let i = 0; i < 480; i++) recreation.observeActivity(.25, 1)
  assert.equal(recreation.fitness, 8)
  recreation.load({...recreation.save(), fitness: 1000, walkingMetres: 2000})
  assert.equal(recreation.fitness, 100)
  assert.equal(recreation.buy('soda'), true)
  assert.equal(state.health, 61)
})

test('stock sorting pays once and resumes its rest period through a save', () => {
  const {state, recreation} = fixture()
  assert.equal(recreation.startShift(), true)
  assert.equal(recreation.sort(0), false)
  assert.equal(recreation.order.packed, 0)
  for (const shelf of [2, 0, 1, 2, 1]) assert.equal(recreation.sort(shelf), true)
  assert.equal(recreation.sort(1), false)
  assert.equal(recreation.startShift(), false)
  assert.equal(state.cash, 73)
  const resumed = fixture(73).recreation
  resumed.load(recreation.save())
  assert.equal(resumed.shiftRest, 75)
  assert.equal(resumed.shifts, 1)
  assert.equal(resumed.startShift(), false)
  for (let i = 0; i < 300; i++) resumed.observeActivity(.25, 0)
  assert.equal(resumed.startShift(), true)
  resumed.sort(2)
  const saved = resumed.save()
  resumed.load(saved)
  assert.equal(resumed.order, null)
  assert.equal(resumed.cash, 73)
  assert.equal(state.saves, 1)
})

function settle(advance, rack, dt) {
  for (let i = 0; i < 1600 && rack.rolling; i++) advance(dt)
  assert.equal(rack.rolling, false)
}

test('pool shots clear a real rack with identical results at different frame rates', () => {
  function play(dt) {
    const rack = new RegionalPool()
    assert.equal(rack.strike(NaN, .5), false)
    for (const angle of [26, 73]) {
      assert.equal(rack.strike(angle * Math.PI / 180, 1), true)
      assert.equal(rack.strike(0, 1), false)
      settle(dt => rack.advance(dt), rack, dt)
    }
    assert.equal(rack.complete, true)
    assert.equal(rack.scratches, 0)
    assert.equal(rack.shots, 2)
    return rack.balls
  }
  assert.deepEqual(play(1 / 30), play(1 / 144))
})

test('pool records and saves a completed rack only once', () => {
  const {state, recreation} = fixture()
  recreation.startPool()
  const rack = recreation.pool
  for (const angle of [26, 73]) {
    rack.strike(angle * Math.PI / 180, 1)
    settle(dt => recreation.updatePool(dt), rack, 1 / 60)
  }
  recreation.updatePool(1 / 60)
  assert.equal(recreation.bestPool, 2)
  assert.equal(state.saves, 1)
  assert.deepEqual(state.events, ['pool'])
  recreation.load(recreation.save())
  assert.equal(recreation.pool, null)
  assert.equal(recreation.bestPool, 2)
})

test('a scratched cue is restored without resetting the colored balls', () => {
  const rack = new RegionalPool()
  const before = rack.balls.slice(1).map(ball => ({...ball}))
  const cue = rack.balls[0]
  assert.equal(rack.strike(Math.atan2(-cue.y, -cue.x), 1), true)
  settle(dt => rack.advance(dt), rack, 1 / 60)
  assert.equal(rack.scratches, 1)
  assert.equal(cue.sunk, false)
  assert.equal(cue.x, .48)
  assert.deepEqual(rack.balls.slice(1), before)
})
