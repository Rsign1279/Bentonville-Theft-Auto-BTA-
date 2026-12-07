import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { PerspectiveCamera, Scene, Vector3 } from 'three'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export { DetourCinematics } from './src/systems/detour/cinematics';
      export { Models } from './src/entities/models';
      export { buildingNear, views } from './src/world/mapData';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { DetourCinematics, Models, buildingNear, views } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const open = () => 1
const ground = () => .25
const sample = (view, {clearance = open, reduced = false, dt = .1, aspect = 16 / 9} = {}) => {
  let pose = null
  const used = view.frame(dt, (eye, aim) => { pose = {eye, aim} }, clearance, reduced, aspect)
  assert.equal(used, pose !== null)
  return pose
}

test('the idle director does no camera or actor work and the intro opens at the Square', () => {
  const view = new DetourCinematics(ground)
  assert.equal(view.active, false)
  assert.equal(view.intro, false)
  view.draw(null)
  assert.equal(sample(view, {clearance: () => assert.fail('an idle director should not sweep')}), null)

  view.beginIntro()
  assert.equal(view.intro, true)
  assert.deepEqual(sample(view), {eye: views.square.eye, aim: views.square.look})
  view.draw(null)
  view.end()
  assert.equal(view.active, false)
  assert.equal(sample(view), null)
})

test('a coincident dialogue target can frame the actor from behind when the building blocks both side shots', () => {
  const view = new DetourCinematics(ground)
  const actor = {x: 10, z: 20, yaw: 0, vehicle: null}
  assert.ok(view.beginDialogue({speaker: 'Volunteer', actor, target: actor}))
  const pose = sample(view, {clearance: (_x, _z, _toX, toZ) => toZ < actor.z - 2 ? 1 : .35})
  assert.ok(pose.eye[2] < actor.z - 2)
  assert.ok(pose.aim[1] < .25 + 1.30, 'the bottom caption leaves the face above the aim')
})

function stagedFaces(view, models, {eye, aim}, aspect) {
  const camera = new PerspectiveCamera(59, aspect, .07, 2400)
  camera.position.set(...eye)
  camera.lookAt(new Vector3(...aim))
  camera.updateMatrixWorld()
  const faces = []
  models.begin()
  view.draw(models, (x, y, z) => faces.push(new Vector3(x, y + 1.65, z).project(camera)))
  models.finish()
  return faces
}

test('portrait coverage keeps both lead faces and all three shop faces clear of the caption', () => {
  const aspect = 390 / 844, view = new DetourCinematics(ground), models = new Models(new Scene(), true)
  view.beginIntro()
  for (const [index, speaker, coverage, count] of [
    [1, 'Raul', 'couple', 2], [2, 'Samantha', 'couple', 2],
    [4, 'Maya Torres', 'shop', 3], [5, 'Raul', 'shop', 3],
  ]) {
    view.setBeat(index, speaker, coverage)
    for (let frame = 0; frame < 35; frame++) {
      const pose = sample(view, {aspect})
      const faces = stagedFaces(view, models, pose, aspect)
      assert.equal(faces.length, count)
      assert.ok(faces.every(face => Math.abs(face.x) < .94 && face.y > .11 && face.y < .88),
        'beat ' + index + ' keeps each face in the safe frame')
    }
  }
})

test('Maya and the lead use grounded shop marks outside the garage for the loan exchange', () => {
  const view = new DetourCinematics(ground), models = new Models(new Scene(), true)
  const actor = {x: 300, z: 177, yaw: 0, vehicle: null, lead: 'raul'}
  assert.ok(view.beginDialogue({speaker: 'Maya Torres', actor, target: actor, shop: true}))
  assert.equal(view.intro, false)
  assert.equal(view.stagesCast, true)
  for (const aspect of [16 / 9, 390 / 844]) {
    const pose = sample(view, {aspect})
    assert.ok(pose.eye[2] < 173 && pose.aim[2] < 176)
    const faces = stagedFaces(view, models, pose, aspect)
    assert.equal(faces.length, 2)
    assert.ok(faces.every(face => Math.abs(face.x) < .85 && face.y > .11))
  }
  assert.deepEqual(actor, {x: 300, z: 177, yaw: 0, vehicle: null, lead: 'raul'})
  view.end()
  assert.equal(view.stagesCast, false)
})

test('shop coverage drifts in open space, respects reduced motion, and clips the boom', () => {
  const view = new DetourCinematics(ground)
  view.beginIntro()
  view.setBeat(1, 'Raul')
  const first = sample(view)
  const second = sample(view)
  assert.notDeepEqual(first.eye, second.eye)

  const still = sample(view, {reduced: true})
  assert.deepEqual(sample(view, {reduced: true}), still)
  const near = sample(view, {clearance: () => .65, reduced: true})
  const distance = ({eye, aim}) => Math.hypot(...eye.map((axis, i) => axis - aim[i]))
  assert.ok(Math.abs(distance(near) / distance(still) - .65) < 1e-8)
  assert.equal(sample(view, {clearance: () => .2}), null, 'the normal camera can run if both shots are obstructed')
})

test('an exchange selects the clear side beside real actors and restores the ordinary camera on close', () => {
  const view = new DetourCinematics(ground)
  const actor = {x: 10, z: 20, yaw: 0, vehicle: null}, target = {x: 10, z: 23}

  assert.ok(view.beginDialogue({speaker: 'Maya Torres', actor, target}))
  assert.equal(view.intro, false)
  const pose = sample(view, {clearance: (_x, _z, toX) => toX > 10 ? .2 : .9})
  assert.ok(pose.eye[0] < 10)
  assert.ok(pose.aim[2] > actor.z && pose.aim[2] < target.z)
  assert.deepEqual(actor, {x: 10, z: 20, yaw: 0, vehicle: null})
  assert.equal(sample(view, {clearance: () => NaN}), null)
  assert.equal(view.beginDialogue({speaker: 'Maya Torres', actor: {...actor, vehicle: 'van'}, target}), false)
  assert.equal(view.active, false)
})

test('intro actors share the ordinary batches and each supplies a grounded shadow', () => {
  const view = new DetourCinematics(ground)
  const scene = new Scene(), models = new Models(scene, true)
  const initialMeshes = scene.children.length
  const shadows = []
  const shadow = (...values) => shadows.push(values)

  view.beginIntro()
  view.setBeat(1, 'Raul')
  models.begin(); view.draw(models, shadow); models.finish()
  assert.equal(shadows.length, 2)
  assert.ok(shadows.every(([x, y, z]) => y === .25 && !buildingNear(x, z, .6)))
  assert.equal(scene.children.length, initialMeshes)
  assert.ok(scene.children.some(mesh => mesh.geometry.instanceCount > 0))

  shadows.length = 0
  view.setBeat(4, 'Maya Torres')
  models.begin(); view.draw(models, shadow); models.finish()
  assert.equal(shadows.length, 3)

  shadows.length = 0
  view.setBeat(5, 'Raul', 'shop')
  models.begin(); view.draw(models, shadow); models.finish()
  assert.equal(shadows.length, 3, 'Maya stays in the scene when Raul replies from the shop')
  view.end()
  models.begin(); view.draw(models, shadow); models.finish()
  assert.ok(scene.children.every(mesh => mesh.geometry.instanceCount === 0))
})
