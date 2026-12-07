import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics';
      export {Vehicle} from './src/entities/vehicle';
      export {SolidWorld} from './src/world/solidWorld';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {RemasterVehiclePhysics, Vehicle, SolidWorld} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'),
)

const beamZ = 12
const timestep = 1 / 60

async function approachBeam({lowerEdge, speed, startZ = 0, throttle = 0, frames = 24}) {
  const solidWorld = new SolidWorld()
  // A 5 cm beam sits over the hood. Only the cabin can touch it.
  solidWorld.boxAt(0, lowerEdge + .5, beamZ, 8, 1, .05)
  const rig = await RemasterVehiclePhysics.boot({obstacles: [], solidWorld})
  const car = new Vehicle(0).place('GT', 0, startZ, 0)
  car.vz = speed
  rig.mount(car)
  const controls = {throttle, brake: 0, steer: 0, handbrake: false}
  let furthestZ = startZ, lowestBody = car.bodyHeight, peakImpact = 0, damageTicks = 0
  try {
    for (let frame = 0; frame < frames; frame++) {
      const previousDamage = car.damage
      const state = rig.step(timestep, controls)
      furthestZ = Math.max(furthestZ, car.z)
      lowestBody = Math.min(lowestBody, car.bodyHeight)
      peakImpact = Math.max(peakImpact, state.wall)
      if (car.damage > previousDamage) damageTicks++
    }
    return {furthestZ, lowestBody, peakImpact, damageTicks}
  } finally {
    rig.dispose()
  }
}

test('a 55 m/s GT hits the thin beam with its roof and takes damage once', async () => {
  const result = await approachBeam({lowerEdge: 1.24, speed: 55})
  assert.ok(result.furthestZ < beamZ, `GT reached z=${result.furthestZ} at the beam`)
  assert.ok(result.peakImpact > 3, 'the roof contact reports a crash')
  assert.equal(result.damageTicks, 1)
})

test('sustained throttle cannot force the cabin under a low beam or the chassis through the road', async () => {
  for (const lowerEdge of [1.15, 1.24, 1.31, 1.40]) {
    for (const speed of [4, 10, 18, 24, 55]) {
      const result = await approachBeam({lowerEdge, speed, startZ: 10, throttle: 1, frames: 180})
      const fixture = `${speed} m/s with ${lowerEdge} m clearance`
      assert.ok(result.furthestZ < beamZ, `${fixture}: GT reached z=${result.furthestZ}`)
      assert.ok(result.lowestBody > -.20, `${fixture}: chassis sank ${-result.lowestBody} m through its ride height`)
    }
  }
})

test('the faster GT drives freely under a beam with roof clearance', async () => {
  const result = await approachBeam({lowerEdge: 1.55, speed: 55})
  assert.ok(result.furthestZ > beamZ + 8, `GT only reached z=${result.furthestZ}`)
  assert.equal(result.peakImpact, 0)
  assert.equal(result.damageTicks, 0)
})
