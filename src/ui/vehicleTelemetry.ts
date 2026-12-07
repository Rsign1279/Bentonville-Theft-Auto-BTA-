import {forwardGearIndex} from '../core/drivetrain'
import {nominalDriveProfile} from '../entities/remasterVehiclePhysics'
import {bikeDriveProfile, type Vehicle} from '../entities/vehicle'
import {vehicleConditionPercent, type FleetTelemetry} from '../systems/regionalFleet'

const makes = {
  Courier: 'Prairie Forge',
  Wagon: 'Prairie Forge',
  Sprint: 'Switchgrass',
  GT: 'Switchgrass',
  Patrol: 'Prairie Forge',
  Bike: 'Briarwheel',
} as const

const mphPerMetrePerSecond = 2.23694
const forwardGears = ['1', '2', '3', '4', '5'] as const
export type DisplayGear = 'R' | typeof forwardGears[number]

export interface VehicleTelemetry {
  make: string
  model: string
  name: string
  speedMph: number
  gear: DisplayGear
  fuelLitres: number | null
  tankLitres: number | null
  engineCondition: number | null
  bodyCondition: number
  damagePercent: number
  topSpeedMph: number
  /** Nominal simulator acceleration in m/s². */
  acceleration: number
  /** Nominal dry grip coefficient. */
  handling: number
  /** Nominal simulator braking deceleration in m/s². */
  braking: number
  station: string
  track: string
  radioAvailable: boolean
  muted: boolean
}

interface RadioTelemetry {
  station: string
  track: string
  muted: boolean
}

export function readVehicleTelemetry(vehicle: Pick<Vehicle, 'kind' | 'speed' | 'damage' | 'reverseDrive'>,
  service: FleetTelemetry, radio: RadioTelemetry): VehicleTelemetry {
  const kind = Object.hasOwn(makes, vehicle.kind) ? vehicle.kind as keyof typeof makes : 'Courier'
  const bike = kind === 'Bike'
  const make = makes[kind]
  const speed = Number.isFinite(vehicle.speed) ? vehicle.speed : 0
  const bodyCondition = vehicleConditionPercent(vehicle.damage)
  const profile = bike ? bikeDriveProfile : nominalDriveProfile(kind)
  const reversing = speed < -.35 || (vehicle.reverseDrive && (!bike || speed < 0))
  const gear = reversing ? 'R' : bike ? '1' : forwardGears[forwardGearIndex(speed)]
  const track = radio.track === 'Press R to tune' || radio.track === 'Station unavailable' ? '' : radio.track

  return {
    make, model: kind, name: `${make} ${kind}`,
    speedMph: Math.round(Math.abs(speed) * mphPerMetrePerSecond), gear,
    fuelLitres: bike ? null : service.fuel, tankLitres: bike ? null : service.tank,
    engineCondition: bike ? null : service.engine, bodyCondition, damagePercent: 100 - bodyCondition,
    topSpeedMph: Math.round(profile.top * mphPerMetrePerSecond),
    acceleration: profile.acceleration, handling: profile.grip, braking: profile.braking,
    station: bike ? '' : radio.station, track: bike ? '' : track,
    radioAvailable: !bike, muted: !bike && radio.muted,
  }
}
