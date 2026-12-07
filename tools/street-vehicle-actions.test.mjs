import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export {Vehicle, scooterDriveProfile} from './src/entities/vehicle'
      export {Traffic, streetBikeLocation, streetScooterLocation} from './src/systems/traffic'
      export {RoadGraph} from './src/world/roadGraph'
      export {buildingNear} from './src/world/mapData'
      export {readVehicleTelemetry} from './src/ui/vehicleTelemetry'
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {
  Vehicle, scooterDriveProfile, Traffic, streetBikeLocation, streetScooterLocation,
  RoadGraph, buildingNear, readVehicleTelemetry,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

function civilian() {
  const traffic = new Traffic(new RoadGraph())
  const car = traffic.cars[1].place('Courier', 220, 36, 0)
  car.traffic = true
  return {traffic, car}
}

test('civilian cars require a slow approach at the driver door and honor the world protection filter', () => {
  const {traffic, car} = civilian()
  assert.equal(traffic.approach(218.5, 36, v => v !== car), null)
  assert.equal(traffic.approach(221.5, 36), null, 'passenger side')
  assert.equal(traffic.approach(220, 38), null, 'hood')
  car.speed = 7
  assert.equal(traffic.takeSeat(car, 218.5, 36, 3), null, 'cannot mount a fast-moving car')
  car.speed = 1.2
  assert.deepEqual(traffic.approach(218.5, 36), {vehicle: car, taking: true, label: 'Open driver door'})
  const taking = traffic.takeSeat(car, 218.5, 36, 3)
  assert.ok(taking.stolenValue > 0)
  assert.equal(car.traffic, false, 'the vehicle is removed from the routed agent')
  assert.equal(car.speed, 0)
  assert.equal(taking.witness.name, 'Driver')
  assert.equal(traffic.takeSeat(car, 218.5, 36, 3).stolenValue, 0)
  car.yaw = Math.PI / 2
  car.takenFromStreet = false
  car.traffic = true
  assert.equal(traffic.approach(220, 37.5).taking, true, 'the driver side rotates with the car')
})

test('a routed driver visibly opens the door, stumbles away unhurt, and leaves the actor pool', () => {
  const {traffic, car} = civilian()
  const driverSteps = []
  traffic.setDriverStep((driver, x, z, from) => {
    assert.equal(from, car)
    assert.equal(driver.stun, 0)
    driverSteps.push(x)
    return {x, z, y: .13}
  })
  const {witness} = traffic.takeSeat(car, 218.5, 36, 4)
  assert.ok(Math.abs(witness.x - 218.66) < .01)
  const parts = []
  const models = {at() {}, part(...args) {parts.push(args)}, segment() {}, remaining() {return 600}}
  car.draw(models, 4.32, false)
  assert.ok(car.doorAngle(4.32) > .9)
  assert.ok(parts.some(([shape, x, , , , , , , , yaw]) => shape === 'shell' && x < -1.1 && yaw > .9))
  assert.equal(car.doorAngle(5.5), 0)
  traffic.update(.25, 220, 36, 4.25)
  assert.ok(driverSteps[0] < witness.x, 'the driver moves away from the open door')
  parts.length = 0
  traffic.drawDrivers(models, () => true)
  assert.ok(parts.some(([shape]) => shape === 'box'), 'there is an on-screen driver')
  traffic.update(5, 220, 36, 9.25)
  parts.length = 0
  traffic.drawDrivers(models, () => true)
  assert.equal(parts.length, 0, 'finished reactions return to the fixed-size pool')
})

test('lent, issued, and police vehicles remain outside the street reward loop', () => {
  const traffic = new Traffic(new RoadGraph())
  assert.equal(traffic.takeSeat(traffic.cars[12], 4, 33, 0).stolenValue, 0)
  assert.equal(traffic.takeSeat(traffic.cars[13], 11, 27, 0).stolenValue, 0)
  const fleet = traffic.offer('Courier', 500, 36, 0)
  assert.equal(traffic.takeSeat(fleet, 502, 36, 0).stolenValue, 0)
  const police = traffic.cars[20].place('Patrol', 530, 36, 0)
  police.police = true
  assert.equal(traffic.takeSeat(police, 528.5, 36, 0), null)
  const job = new Vehicle(traffic.cars.length).place('GT', 575, 36, 0)
  traffic.cars.push(job)
  traffic.setStreetJobVehicle(job)
  assert.equal(traffic.approach(575, 38).vehicle, job)
  assert.ok(traffic.takeSeat(job, 575, 38, 0).stolenValue > 0)
  assert.equal(traffic.takeSeat(job, 575, 38, 0).stolenValue, 0)
})

test('public bikes and scooters occupy different curbside spots and pay once each', () => {
  const traffic = new Traffic(new RoadGraph())
  for (const [point, scooter] of [[streetBikeLocation, false], [streetScooterLocation, true]]) {
    assert.equal(buildingNear(point.x, point.z, .7), false)
    const {vehicle, taking} = traffic.approach(point.x + .85, point.z)
    assert.equal(taking, true)
    assert.equal(vehicle.kind, 'Bike')
    assert.equal(vehicle.scooter, scooter)
    const first = traffic.takeSeat(vehicle, point.x + .85, point.z, 3)
    assert.ok(first.stolenValue > 0)
    assert.equal(first.witness, undefined, 'parked two-wheelers have no driver to displace')
    assert.equal(traffic.takeSeat(vehicle, point.x + .85, point.z, 4).stolenValue, 0)
  }
})

test('fixed-vehicle receipts survive reload without duplicating the restored ride or removing lent vehicles', () => {
  const traffic = new Traffic(new RoadGraph())
  const {x, z} = streetScooterLocation
  const scooter = traffic.approach(x + .8, z).vehicle
  assert.ok(traffic.takeSeat(scooter, x + .8, z, 0).stolenValue > 0)
  assert.equal(traffic.parkedStreetReceipts, 2)
  const receipt = JSON.parse(JSON.stringify(traffic.parkedStreetReceipts))

  const restored = new Traffic(new RoadGraph())
  for (const value of [null, '2', NaN, Infinity, -1, 2.5, 4]) restored.restoreParkedStreetReceipts(value)
  assert.equal(restored.parkedStreetReceipts, 0)
  assert.ok(restored.cars[scooter.id].active)

  restored.restoreParkedStreetReceipts(receipt)
  const ownRide = restored.offer('Scooter', 520, 36, 0)
  assert.deepEqual(restored.cars.filter(car => car.active && car.scooter), [ownRide])
  assert.equal(restored.takeSeat(ownRide, 521, 36, 0).stolenValue, 0)
  assert.equal(restored.takeSeat(restored.cars[scooter.id], x + .8, z, 0), null)
  assert.equal(restored.takeSeat(restored.cars[12], 4, 33, 0).stolenValue, 0)
  assert.equal(restored.takeSeat(restored.cars[13], 11, 27, 0).stolenValue, 0)

  const bike = restored.approach(streetBikeLocation.x + .8, streetBikeLocation.z).vehicle
  assert.ok(restored.takeSeat(bike, streetBikeLocation.x + .8, streetBikeLocation.z, 0).stolenValue > 0)
  assert.equal(restored.parkedStreetReceipts, 3)
  restored.reset(7, 33)
  assert.equal(restored.parkedStreetReceipts, 0)
  assert.ok(restored.cars[scooter.id].active && restored.cars[bike.id].active)
})

test('the electric scooter shows its original model and riding data without a fictional fuel tank', () => {
  const traffic = new Traffic(new RoadGraph())
  const scooter = traffic.offer('Scooter', 520, 36, 0)
  scooter.speed = 9
  const data = readVehicleTelemetry(scooter, {fuel: 7, tank: 37, engine: 93},
    {station: 'Hollow FM', track: 'Field notes', muted: false})
  assert.equal(data.name, 'Mossline Skipper')
  assert.equal(data.speedMph, 20)
  assert.equal(data.topSpeedMph, 29)
  assert.equal(data.acceleration, scooterDriveProfile.acceleration)
  assert.equal(data.fuelLitres, null)
  assert.equal(data.tankLitres, null)
  assert.equal(data.radioAvailable, false)
  assert.equal(scooter.radius, .48)
  assert.equal(scooter.place('Bike', 520, 36, 0).scooter, false)
})
