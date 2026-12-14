import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'
import {Scene} from 'three'
import {roadDistance, buildingNear} from '../src/world/mapData.ts'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/systems/regionalTraining'; export * from './src/world/regionalTrainingView';",
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const {RegionalTraining, regionalTrainingSite, RegionalTrainingView} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const at = (point = regionalTrainingSite, rest = {}) =>
  ({x: point.x, z: point.z, yaw: Math.PI, quiet: true, onFoot: true, aiming: false, ...rest})
const byName = (arena, name) => arena.targets.find(target => target.name === name)
const firstTap = (arena, name) => arena.interact(at(byName(arena, name)))
const advance = (arena, secs, actor, fps = 60) => {
  for (let frame = 0; frame < Math.round(secs * fps); frame++) arena.update(1 / fps, actor)
}

test('the Coler entry fits the existing map and never starts through traffic or an active contract', () => {
  const start = at()
  assert.ok(roadDistance(start.x, start.z) > 20)
  assert.equal(buildingNear(start.x, start.z, 24, 26), false)
  const arena = new RegionalTraining()
  assert.equal(arena.view(start).prompt, 'Start Coler Trail Skills')
  for (const actor of [at(start, {quiet: false}), at(start, {onFoot: false}), at({x: NaN, z: 982}), at({x: 3, z: 33})]) {
    assert.equal(arena.view(actor).prompt, '')
    assert.equal(arena.interact(actor).kind, 'idle')
  }
  assert.equal(arena.interact(start).kind, 'start')
  assert.equal(arena.view(start).secondsLeft, 50)
  assert.equal(arena.targets.length, 3)
  assert.equal(arena.tag(at({x: 3, z: 33}, {aiming: true})).kind, 'idle')
})

test('close-range accessibility route clears the arena with one cash payout and no duplicate scores', () => {
  const payments = []
  const arena = new RegionalTraining({reward: value => payments.push(value)})
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(arena.interact(at()).kind, 'start')
    for (const name of ['Fern', 'Juniper', 'Clover']) {
      assert.equal(firstTap(arena, name).kind, 'tag')
      assert.equal(firstTap(arena, name).kind, 'idle')
    }
    assert.equal(arena.view(at()).objective.startsWith('Coler Trail Skills · 3/4'), true)
    const circuit = byName(arena, 'Circuit')
    assert.equal(arena.tag(at(circuit, {aiming: true})).kind, 'idle')
    assert.equal(firstTap(arena, 'Circuit').kind, 'complete')
    assert.equal(arena.active, false)
  }
  assert.deepEqual(payments, [115, 0])
  assert.deepEqual(arena.save(), {version: 1, clears: 2, best: 4})
})

test('the marker needs aim, a correct facing direction, line of sight, and a cooldown', () => {
  const arena = new RegionalTraining()
  arena.interact(at())
  const fern = byName(arena, 'Fern')
  const line = at({x: fern.x, z: fern.z + 2.8})
  assert.equal(arena.tag(line).kind, 'idle')
  assert.equal(arena.tag({...line, aiming: true}).text, '')
  advance(arena, .5, line)
  assert.equal(arena.tag({...line, yaw: 0, aiming: true}).kind, 'idle')
  advance(arena, .5, line)
  const target = byName(arena, 'Fern')
  const yaw = Math.atan2(target.x - line.x, target.z - line.z)
  assert.equal(arena.tag({...line, yaw, aiming: true}).kind, 'tag')
  assert.equal(byName(arena, 'Fern').status, 'parked')

  const blocked = new RegionalTraining()
  blocked.interact(at())
  const cover = blocked.cover[0]
  const targetBehind = byName(blocked, 'Fern')
  const side = at({x: cover.x + 1.22, z: cover.z + 2.2}, {aiming: true})
  const facing = Math.atan2(targetBehind.x - side.x, targetBehind.z - side.z)
  assert.equal(blocked.tag({...side, yaw: facing}).kind, 'idle')
  const q = blocked.resolveMovement(cover.x, cover.z + 3, cover.x, cover.z)
  assert.ok(q.z > cover.z + cover.depth / 2 + .32)
})

test('only nearby rovers pause and time keeps running while the player aims', () => {
  const arena = new RegionalTraining()
  arena.interact(at())
  assert.equal(arena.pulse(at()).kind, 'idle')
  const fern = at(byName(arena, 'Fern'))
  assert.equal(arena.pulse(fern).kind, 'pulse')
  const before = byName(arena, 'Fern')
  advance(arena, 1, fern)
  assert.deepEqual(byName(arena, 'Fern'), before)
  assert.equal(arena.pulse(fern).kind, 'idle')
  advance(arena, 1.65, fern)
  assert.equal(byName(arena, 'Fern').status, 'ready')
  const cover = arena.cover[0]
  const close = at({x: cover.x, z: cover.z + 1}, {aiming: true})
  const expected = arena.view(close).secondsLeft - 1
  advance(arena, 1, close)
  assert.equal(arena.view(close).secondsLeft, expected)
  assert.equal(arena.view(close).focus, 76)
  assert.equal(arena.view(close).inCover, true)
})

test('moving props and slow focus agree across 30, 60 and 144 tick rates', () => {
  const observe = fps => {
    const arena = new RegionalTraining()
    const actor = at()
    arena.interact(actor)
    advance(arena, 1, {...actor, aiming: true}, fps)
    advance(arena, 1, actor, fps)
    return {targets: arena.targets, cover: arena.cover[2], focus: arena.view(actor).focus}
  }
  const reference = observe(60)
  for (const rate of [30, 144]) {
    const other = observe(rate)
    for (const [i, target] of reference.targets.entries()) {
      assert.ok(Math.abs(other.targets[i].x - target.x) < 1e-6)
      assert.ok(Math.abs(other.targets[i].z - target.z) < 1e-6)
    }
    assert.ok(Math.abs(other.cover.x - reference.cover.x) < 1e-6)
    assert.equal(other.focus, reference.focus)
  }
})

test('returning rovers leave gracefully, interrupted and expired sessions never pay', () => {
  let pay = 0
  const arena = new RegionalTraining({reward: amount => pay += amount})
  arena.interact(at())
  firstTap(arena, 'Juniper')
  assert.equal(byName(arena, 'Juniper').status, 'returning')
  advance(arena, 1.5, at())
  assert.equal(byName(arena, 'Juniper').status, 'returned')
  arena.update(.2, at({x: 700, z: 800}))
  assert.equal(arena.active, false)
  assert.equal(arena.best, 1)
  arena.interact(at())
  advance(arena, 50, at(), 30)
  assert.equal(arena.active, false)
  arena.interact(at())
  arena.update(.1, at(regionalTrainingSite, {quiet: false}))
  assert.equal(arena.active, false)
  assert.equal(pay, 0)
})

test('legacy and malformed saves keep defaults and snapshots do not retain or duplicate timed sessions', () => {
  const arena = new RegionalTraining()
  arena.interact(at())
  arena.load(undefined)
  assert.deepEqual(arena.save(), {version: 1, clears: 0, best: 0})
  arena.load({version: 1, best: Infinity, clears: -4})
  assert.deepEqual(arena.save(), {version: 1, clears: 0, best: 0})
  arena.load({version: 1, best: 328, clears: 1.4})
  assert.deepEqual(arena.save(), {version: 1, clears: 1, best: 4})
  arena.save().best = 0
  assert.equal(arena.best, 4)
  assert.equal(arena.active, false)
})

test('the renderer contributes two non-shadow instanced draws locally and zero in legacy views', () => {
  const scene = new Scene()
  const arena = new RegionalTraining()
  const view = new RegionalTrainingView(scene)
  for (const location of [{x: 16, z: 28.5}, {x: 201, z: -652}]) {
    view.update({position: location}, arena, true)
    assert.equal(view.root.visible, false)
  }
  const camera = {position: {...regionalTrainingSite}}
  view.update(camera, arena, false)
  assert.equal(view.root.visible, false)
  view.update(camera, arena, true)
  assert.equal(view.root.visible, true)
  assert.deepEqual(view.root.children.map(mesh => mesh.count), [2, 1])
  arena.interact(at())
  view.update(camera, arena, true)
  assert.deepEqual(view.root.children.map(mesh => mesh.count), [20, 7])
  for (const mesh of view.root.children) assert.equal(mesh.castShadow, false)
  firstTap(arena, 'Fern')
  firstTap(arena, 'Juniper')
  firstTap(arena, 'Clover')
  view.update(camera, arena, true)
  assert.deepEqual(view.root.children.map(mesh => mesh.count), [23, 9])
})

test('preparing the practice shader layout leaves the hidden site and its first visible frame intact', () => {
  const scene = new Scene(), arena = new RegionalTraining()
  const before = new RegionalTrainingView(scene), after = new RegionalTrainingView(scene)
  assert.equal(after.prepareShaderMeshes(), after.root)
  assert.equal(after.root.visible, false)
  assert.deepEqual(after.root.children.map(mesh => mesh.count), [0, 0])
  assert.ok(after.root.children.every(mesh => mesh.instanceColor !== null))

  const camera = {position: {...regionalTrainingSite}}
  before.update(camera, arena, true)
  after.update(camera, arena, true)
  assert.equal(after.root.visible, before.root.visible)
  for (const [index, mesh] of after.root.children.entries()) {
    const original = before.root.children[index]
    assert.equal(mesh.count, original.count)
    assert.deepEqual(mesh.instanceMatrix.array, original.instanceMatrix.array)
    assert.deepEqual(mesh.instanceColor.array, original.instanceColor.array)
  }
})
