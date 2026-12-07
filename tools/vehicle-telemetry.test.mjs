import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export {forwardGearIndex} from './src/core/drivetrain'
      export {RegionalFleet} from './src/systems/regionalFleet'
      export {Vehicle} from './src/entities/vehicle'
      export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics'
      export {readVehicleTelemetry} from './src/ui/vehicleTelemetry'
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {forwardGearIndex, RegionalFleet, Vehicle, RemasterVehiclePhysics, readVehicleTelemetry} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const radio = {station: 'Hollow FM', track: 'Field Notes · Ridge Trio', muted: false}
const noService = {fuel: null, tank: null, engine: null}
const input = {throttle: 0, brake: 1, steer: 0, handbrake: false}

test('factory data matches each motor model and displays real speed and automatic stages', () => {
  const models = [
    ['Courier', 'Prairie Forge Courier', 69, 7.1, 1.08, 9.4],
    ['Wagon', 'Prairie Forge Wagon', 81, 6, 1.03, 8.9],
    ['Sprint', 'Switchgrass Sprint', 101, 9.6, 1.19, 10.1],
    ['GT', 'Switchgrass GT', 125, 10.8, 1.25, 10.6],
    ['Patrol', 'Prairie Forge Patrol', 101, 9.4, 1.12, 9.7],
  ]
  for (const [kind, name, top, acceleration, handling, braking] of models) {
    const vehicle = new Vehicle(1).place(kind, 0, 0, 0)
    vehicle.speed = 18
    const data = readVehicleTelemetry(vehicle, noService, radio)
    assert.deepEqual([data.name, data.topSpeedMph, data.acceleration, data.handling, data.braking],
      [name, top, acceleration, handling, braking])
    assert.equal(data.speedMph, 40)
    assert.equal(data.gear, String(forwardGearIndex(vehicle.speed) + 1))
    assert.deepEqual([data.station, data.track, data.radioAvailable], [radio.station, radio.track, true])
  }
})

test('the live transmission indicates reverse on engagement and resets on reuse', async () => {
  const physics = await RemasterVehiclePhysics.boot({obstacles: []})
  try {
    const vehicle = new Vehicle(5).place('Courier', 0, 0, 0)
    assert.ok(physics.mount(vehicle))
    assert.equal(readVehicleTelemetry(vehicle, noService, radio).gear, '1')
    physics.step(1/60, input)
    assert.equal(readVehicleTelemetry(vehicle, noService, radio).gear, 'R')
    physics.detach()
    vehicle.place('Courier', 0, 0, 0)
    assert.equal(readVehicleTelemetry(vehicle, noService, radio).gear, '1')
  } finally {
    physics.dispose()
  }
})

test('tank and engine readings come from saved fuel and real vehicle service', () => {
  const fleet = new RegionalFleet({cash: () => 100, changeCash() {}, autosave() {}})
  const vehicle = new Vehicle(2).place('GT', -378, -1006, 0)
  vehicle.damage = 26
  fleet.load({version: 1, ride: {kind: 'GT', color: vehicle.color, fuel: 6, loan: null}})
  fleet.mount(vehicle, true)
  const before = readVehicleTelemetry(vehicle, fleet.telemetry(vehicle), {...radio, muted: true})
  assert.deepEqual([before.fuelLitres, before.tankLitres, before.engineCondition, before.bodyCondition, before.damagePercent],
    [6, 53, 74, 74, 26])
  assert.equal(before.muted, true)
  vehicle.odometer += 5
  fleet.update(.1, vehicle)
  assert.ok(fleet.telemetry(vehicle).fuel < before.fuelLitres)
  assert.equal(fleet.service(vehicle, 'repair'), true)
  assert.equal(fleet.telemetry(vehicle).engine, 100)
  assert.equal(fleet.service(vehicle, 'refuel'), true)
  assert.ok(fleet.telemetry(vehicle).fuel > before.fuelLitres)
})

test('dashboard fuel reads preserve ownership and use a nominal full tank for an untracked ride', () => {
  const fleet = new RegionalFleet({cash: () => 100, changeCash() {}, autosave() {}})
  const preview = new Vehicle(22).place('Wagon', 0, 0, 0)
  const saved = new Vehicle(23).place('Courier', 0, 0, 0)
  const matchingUntracked = new Vehicle(24).place('Courier', 0, 0, 0)
  fleet.load({version: 1, ride: {kind: 'Courier', color: saved.color, fuel: 13, loan: null}})

  assert.deepEqual(fleet.telemetry(preview), {fuel: 58, tank: 58, engine: 100})
  assert.equal(fleet.telemetry(matchingUntracked).fuel, 13)
  fleet.mount(saved, true)
  assert.equal(fleet.telemetry(saved).fuel, 13)
  assert.equal(fleet.telemetry(matchingUntracked).fuel, 48)

  saved.odometer += 5
  fleet.update(.1, saved)
  assert.ok(fleet.telemetry(saved).fuel < 13)
  saved.place('Courier', 0, 0, 0)
  assert.equal(fleet.telemetry(saved).fuel, 48)
})

test('engine and body condition remain complementary to displayed damage at half points', () => {
  const fleet = new RegionalFleet({cash: () => 0, changeCash() {}, autosave() {}})
  const vehicle = new Vehicle(6).place('Wagon', 0, 0, 0)
  vehicle.damage = 26.5
  const data = readVehicleTelemetry(vehicle, fleet.telemetry(vehicle), radio)
  assert.deepEqual([data.engineCondition, data.bodyCondition, data.damagePercent], [74, 74, 26])
  assert.equal(fleet.view(vehicle).engine, data.engineCondition)
})

test('pedal power and radio status do not appear as motor data or track names', () => {
  const bike = new Vehicle(3).place('Bike', 0, 0, 0)
  const fakeMotorService = {fuel: 12, tank: 48, engine: 97}
  const pedal = readVehicleTelemetry(bike, fakeMotorService, radio)
  assert.deepEqual([pedal.name, pedal.gear, pedal.fuelLitres, pedal.tankLitres, pedal.engineCondition],
    ['Briarwheel Bike', '1', null, null, null])
  assert.deepEqual([pedal.radioAvailable, pedal.station, pedal.track], [false, '', ''])
  assert.deepEqual([pedal.topSpeedMph, pedal.acceleration, pedal.handling, pedal.braking], [34, 6, .86, 8.8])
  bike.drive(1/60, {driving: input}, 0)
  assert.ok(bike.speed < 0 && bike.speed > -.35)
  assert.equal(readVehicleTelemetry(bike, noService, radio).gear, 'R')
  bike.place('Bike', 0, 0, 0)
  bike.speed = -.38
  assert.equal(readVehicleTelemetry(bike, noService, radio).gear, 'R')
  const car = new Vehicle(4).place('Courier', 0, 0, 0)
  for (const track of ['', 'Press R to tune', 'Station unavailable']) {
    assert.equal(readVehicleTelemetry(car, fakeMotorService, {...radio, track}).track, '')
  }
})
