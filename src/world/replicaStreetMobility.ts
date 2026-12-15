import { transitBusPaint } from '../entities/transitBus'
import { Vehicle } from '../entities/vehicle'
import { Ped } from '../entities/ped'
import type { Models } from '../entities/models'
import { shuttleRunStarts, type RegionalLife } from './regionalLife'

const firstShuttleId = 3200

/** Preserve the original route and stop rides until an individual run is actually taken. */
export class ReplicaShuttleFleet {
  readonly vehicles = shuttleRunStarts.map((_, index) => new Vehicle(firstShuttleId + index))
  private readonly consumed = new Set<number>()
  private previousHour: number | undefined
  private quietTime = 0
  private probeElapsed = 0
  private lastProbeX = Infinity
  private lastProbeZ = Infinity
  private liveService = false

  owns(vehicle: Vehicle) {
    return this.vehicles[vehicle.id - firstShuttleId] === vehicle
  }

  refresh(life: RegionalLife, hour: number, x: number, z: number, dt: number) {
    this.probeElapsed += dt
    this.quietTime -= dt
    if (!this.liveService && dt > 0 && this.quietTime > 0 &&
        (x - this.lastProbeX) ** 2 + (z - this.lastProbeZ) ** 2 < 5 ** 2) return
    const hoursPerSecond = this.probeElapsed > 0 && this.previousHour !== undefined ?
      Math.min(1 / 33, Math.max(0, (hour - this.previousHour + 24) % 24 / this.probeElapsed)) : undefined
    this.previousHour = hour
    this.probeElapsed = 0
    this.lastProbeX = x
    this.lastProbeZ = z
    this.quietTime = .25
    const nearby = life.activeShuttlesNear(hour, x, z, hoursPerSecond)
    this.vehicles.forEach((vehicle, index) => {
      const start = shuttleRunStarts[index]
      if (vehicle.takenFromStreet) {
        if (!this.consumed.has(start)) this.consume(life, vehicle.id, vehicle.occupied || vehicle.active)
        return
      }
      if (vehicle.stealReserved || vehicle.occupied) return
      const wasActive = vehicle.active
      const run = nearby.find(run => run.runStart === start)
      const close = run && (run.x - x) ** 2 + (run.z - z) ** 2 < 22 ** 2 && run.speed <= 3.4
      if (close && !this.consumed.has(start)) {
        if (!vehicle.active) vehicle.place('Bus', run.x, run.z, run.yaw)
        vehicle.x = run.x
        vehicle.z = run.z
        vehicle.yaw = run.yaw
        vehicle.bodyHeight = run.y
        vehicle.color = transitBusPaint
        vehicle.speed = run.speed
        vehicle.vx = Math.sin(run.yaw) * run.speed
        vehicle.vz = Math.cos(run.yaw) * run.speed
        vehicle.traffic = true
        vehicle.streetOccupants = 3
      } else {
        vehicle.active = false
        vehicle.traffic = false
      }
      if (vehicle.active !== wasActive) life.markShuttlePhysical(start, vehicle.active)
    })
    this.liveService = this.vehicles.some(vehicle => vehicle.active && !vehicle.takenFromStreet)
  }

  consume(life: RegionalLife, vehicleId: number, keepVehicle = false) {
    const index = vehicleId - firstShuttleId
    const vehicle = this.vehicles[index]
    if (!vehicle) return false
    const runStart = shuttleRunStarts[index]
    this.consumed.add(runStart)
    life.removeShuttle(runStart, true)
    life.markShuttlePhysical(runStart, false)
    if (!keepVehicle && !vehicle.occupied) {
      vehicle.active = false
      vehicle.traffic = false
    }
    return true
  }

  /** Leave a crew member's claim in the lobby and return an unowned shuttle to the timetable. */
  release(life: RegionalLife, vehicleId: number) {
    const index = vehicleId - firstShuttleId, vehicle = this.vehicles[index]
    if (!vehicle || vehicle.takenFromStreet || vehicle.occupied) return false
    const runStart = shuttleRunStarts[index]
    if (!this.consumed.delete(runStart)) return false
    life.removeShuttle(runStart, false)
    return true
  }

  reset(life: RegionalLife) {
    this.previousHour = undefined
    this.quietTime = this.probeElapsed = 0
    this.liveService = false
    this.consumed.clear()
    this.vehicles.forEach((vehicle, index) => {
      const runStart = shuttleRunStarts[index]
      life.markShuttlePhysical(runStart, false)
      life.removeShuttle(runStart, false)
      vehicle.place('Bus', 0, 0, 0)
      vehicle.active = false
    })
  }
}

type WheelStop = {
  id: number
  kind: 'Bike' | 'Scooter'
  x: number
  z: number
  yaw: number
  color: number
  rider: boolean
}

/** Takeable parked and occupied rides on the dry side of the lake path and beside the Market plaza. */
export const replicaWheelStops = [
  { id: 3270, kind: 'Bike', x: -264.1, z: 1306.8, yaw: 0, color: 0x607766, rider: false },
  { id: 3271, kind: 'Scooter', x: 1320.8, z: -171.1, yaw: Math.PI / 2, color: 0x67afa3, rider: false },
  { id: 3272, kind: 'Bike', x: -279.3, z: 1304.6, yaw: .35, color: 0xe1dac3, rider: true },
  { id: 3273, kind: 'Scooter', x: 1314.8, z: -171.4, yaw: Math.PI / 2, color: 0x6f8581, rider: true },
] as const satisfies readonly WheelStop[]

type TwoWheelWorld = {
  collisionReady(x: number, z: number): boolean
  groundAt(x: number, z: number): number | undefined
  waterAt?(x: number, z: number): number | undefined
  canPark(kind: WheelStop['kind'], x: number, y: number, z: number, yaw: number): boolean
}

const vergeOffsets = [[0, 0], [-1.55, 0], [0, -1.55], [1.55, 0], [0, 1.55]] as const
const wheelRange = 80
const wheelFocusTravel = 32

export class ReplicaTwoWheelFleet {
  readonly vehicles = replicaWheelStops.map(stop => new Vehicle(stop.id))
  private readonly suppressed = new Set<number>()
  private quietX = Infinity
  private quietZ = Infinity
  private readonly riders = replicaWheelStops.map(stop => {
    if (!stop.rider) return undefined
    const rider = new Ped(stop.id % 7)
    rider.rider = true
    return rider
  })

  owns(vehicle: Vehicle) {
    return this.vehicles[vehicle.id - replicaWheelStops[0].id] === vehicle
  }

  refresh(world: TwoWheelWorld, x: number, z: number) {
    if ((x - this.quietX) ** 2 + (z - this.quietZ) ** 2 < wheelFocusTravel ** 2) return
    let stopInReach = false
    for (let index = 0; index < replicaWheelStops.length; index++) {
      const stop = replicaWheelStops[index]
      const vehicle = this.vehicles[index]
      const range = (stop.x - x) ** 2 + (stop.z - z) ** 2
      stopInReach ||= range <= (wheelRange + wheelFocusTravel) ** 2
      if (this.suppressed.has(stop.id) || vehicle.takenFromStreet || vehicle.stealReserved || vehicle.occupied) continue
      if (range > wheelRange ** 2 || !world.collisionReady(stop.x, stop.z)) {
        vehicle.active = false
        continue
      }
      if (vehicle.active) continue
      for (const [offsetX, offsetZ] of vergeOffsets) {
        const x = stop.x + offsetX, z = stop.z + offsetZ
        const y = world.groundAt(x, z)
        if (y === undefined || !world.canPark(stop.kind, x, y, z, stop.yaw)) continue
        if (world.waterAt && [-.91, 0, .91].some(distance => {
          const surface = world.waterAt?.(x + Math.sin(stop.yaw) * distance, z + Math.cos(stop.yaw) * distance)
          return surface !== undefined && surface >= y - .07
        })) continue
        vehicle.place(stop.kind, x, z, stop.yaw).color = stop.color
        vehicle.bodyHeight = y
        vehicle.streetOccupants = stop.rider ? 1 : 0
        vehicle.traffic = stop.rider
        break
      }
    }
    if (!stopInReach) {
      this.quietX = x
      this.quietZ = z
    }
  }

  drawRiders(models: Models, visible: (x: number, z: number) => boolean) {
    this.vehicles.forEach((vehicle, index) => {
      const rider = this.riders[index]
      if (!rider || !vehicle.active || !vehicle.streetOccupants || vehicle.takenFromStreet ||
          !visible(vehicle.x, vehicle.z) || models.remaining('box') < 30 || models.remaining('round') < 15) return
      rider.draw(models, {x:vehicle.x,y:vehicle.bodyHeight+.24,z:vehicle.z,yaw:vehicle.yaw})
    })
  }

  consume(vehicleId: number, keepVehicle = false) {
    const vehicle = this.vehicles[vehicleId - replicaWheelStops[0].id]
    if (!vehicle) return false
    this.suppressed.add(vehicleId)
    if (!keepVehicle && !vehicle.occupied) vehicle.active = false
    return true
  }

  /** A local acquisition stays removed. An unowned peer claim can leave with the lobby. */
  release(vehicleId: number) {
    const vehicle = this.vehicles[vehicleId - replicaWheelStops[0].id]
    if (!vehicle || vehicle.takenFromStreet || vehicle.occupied) return false
    return this.suppressed.delete(vehicleId)
  }

  reset() {
    this.suppressed.clear()
    this.vehicles.forEach((vehicle, index) => {
      vehicle.place(replicaWheelStops[index].kind, 0, 0, 0)
      vehicle.active = false
    })
  }
}
