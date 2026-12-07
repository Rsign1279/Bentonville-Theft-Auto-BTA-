import assert from 'node:assert/strict'
import test from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import {build} from 'esbuild'

const {outputFiles:[module]} = await build({
  entryPoints: [new URL('../src/systems/regionalAir.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const {RegionalAir, airfield} = await import(`data:text/javascript;base64,${Buffer.from(module.contents).toString('base64')}`)
await RAPIER.init()

const orientation = {x:0,y:0,z:0,w:1}
const radius = .33
const hull = new RAPIER.Ball(radius)
const controls = {steer:0,trim:0}
const quiet = {x:0,z:0}

function flyInto({collider, walkable, canLand}) {
  const world = new RAPIER.World({x:0,y:0,z:0})
  try {
    world.createCollider(collider)
    world.step()
    const air = new RegionalAir()
    air.launch('glider', airfield.x, airfield.z)
    const cast = (from, to, stage) => {
      assert.equal(stage, 'glide')
      const displacement = {x:to.x-from.x,y:to.y-from.y,z:to.z-from.z}
      const contact = world.castShape(from, orientation, displacement, hull, 0, 1, false)
      return contact ? {fraction:contact.time_of_impact,landable:walkable && contact.normal1.y > .65} : null
    }
    for (let i = 0; i < 720 && air.mode; i++) {
      const contact = air.step(1/60, controls, quiet, canLand, cast)
      if (contact) return {contact, pose:{...air.pose}, safeExit:air.safeExit}
    }
    assert.fail('Flight must reach this collider during its approach')
  } finally {
    world.free()
  }
}

test('a 4 cm vertical obstruction stops an airborne glider and safely returns the player', () => {
  const wallZ = 849
  const {contact,pose,safeExit} = flyInto({
    collider:RAPIER.ColliderDesc.cuboid(30,35,.02).setTranslation(1124,45,wallZ),
    walkable:true, canLand:() => assert.fail('A wall must never be proposed as landing ground'),
  })
  assert.deepEqual(contact, {...safeExit,reason:'assisted',cash:0,score:0})
  const clearance = wallZ - .02 - radius - pose.z
  assert.ok(clearance >= 0 && clearance < .01, `Wall contact clearance=${clearance}`)
  assert.ok(pose.y > 40)
})

test('actual elevated terrain contact lands exactly on the surface and rechecks the dry destination', () => {
  const top = 26
  const {contact,pose} = flyInto({
    collider:RAPIER.ColliderDesc.cuboid(32,1,80).setTranslation(1124,top-1,970),
    walkable:true, canLand:(x,z,y) => x === 1124 && z > 935 && y >= top + radius && y < top + radius + .01,
  })
  assert.equal(contact.reason, 'landed', `Ground contact x=${pose.x}, y=${pose.y}, z=${pose.z}`)
  assert.equal(contact.z, pose.z)
  assert.ok(pose.y >= top + radius && pose.y < top + radius + .01)
})

test('an elevated solid that lacks a safe walking destination receives an assisted landing', () => {
  const {contact,pose,safeExit} = flyInto({
    collider:RAPIER.ColliderDesc.cuboid(32,1,80).setTranslation(1124,25,970),
    walkable:true, canLand:() => false,
  })
  assert.deepEqual(contact, {...safeExit,reason:'assisted',cash:0,score:0})
  assert.ok(pose.y > 26)
})
