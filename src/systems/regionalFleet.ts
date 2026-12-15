import type {GearKind} from './arcadeGear'

/** Journal entry written to BOTH the pocket record and the fleet record for a
 * trunk transfer. The two records live in separate storage writes, so on load
 * whichever side carries the newer sequence number rolls the other forward. An interrupted write leaves the
 * sides exactly one transfer apart; any larger gap is stale and left alone. */
export type CargoTransfer = {seq: number; kind: GearKind; toTrunk: boolean}
export interface CargoSide {
  readonly cargoJournal: CargoTransfer | null
  healCargo(entry: CargoTransfer): boolean
}
const cargoKinds: readonly string[] = ['tagger', 'pulse', 'medkit', 'repair']
export function sanitizeCargoTransfer(value: unknown): CargoTransfer | null {
  const raw = value as Partial<CargoTransfer> | null
  if (!raw || typeof raw !== 'object' || typeof raw.kind !== 'string' || !cargoKinds.includes(raw.kind) ||
      typeof raw.seq !== 'number' || !Number.isSafeInteger(raw.seq) || raw.seq < 1) return null
  return {seq: raw.seq, kind: raw.kind as GearKind, toTrunk: raw.toTrunk === true}
}
/** Self-heal an interrupted trunk/pocket transfer. Idempotent: running it again
 * (or reloading before the healed state is saved) produces the same counts. */
export function reconcileCargo(pocket: CargoSide, trunk: CargoSide): 'pocket' | 'trunk' | null {
  const p = pocket.cargoJournal, t = trunk.cargoJournal
  const ps = p?.seq ?? 0, ts = t?.seq ?? 0
  if (p && ps === ts + 1) return trunk.healCargo(p) ? 'trunk' : null
  if (t && ts === ps + 1) return pocket.healCargo(t) ? 'pocket' : null
  return null
}

type Place = Readonly<{x: number; z: number}>

export const fleetStops = {
  northWalton: {name: 'North Walton Fuel', x: -378, z: -1006},
  westWalton: {name: 'Walton Fuel & Service', x: -343, z: 454.7},
  eighthStreet: {name: '8th Street Fuel', x: -516.5, z: 663},
} as const
export const fleetCrewBay = {name: 'Motor Works Crew Bay', x: 156, z: 159, yaw: Math.PI / 2} as const
export const fleetBuyer = {name: 'Market Trade Desk', x: 440, z: 547} as const

type FleetStop = Place & Readonly<{name: string}>
export interface FleetLocations {
  readonly stops: Readonly<Record<keyof typeof fleetStops, FleetStop>>
  readonly crewBay: FleetStop & Readonly<{yaw: number}>
  readonly buyer: FleetStop
}
const originalFleetLocations: FleetLocations = {stops: fleetStops, crewBay: fleetCrewBay, buyer: fleetBuyer}

const vehicleCatalog = {
  Courier: {tank: 48, perMetre: .00009, booking: 25, payout: 90},
  Wagon: {tank: 58, perMetre: .000116, booking: 35, payout: 120},
  Sprint: {tank: 45, perMetre: .000104, booking: 45, payout: 155},
  GT: {tank: 53, perMetre: .000132, booking: 60, payout: 205},
} as const
export type FleetModel = keyof typeof vehicleCatalog

export const fleetRequests = (Object.keys(vehicleCatalog) as FleetModel[]).map(kind => ({
  kind, booking: vehicleCatalog[kind].booking, payout: vehicleCatalog[kind].payout,
}))

export interface FleetVehicle extends Place {
  readonly kind: string
  readonly color: number
  readonly odometer: number
  readonly speed: number
  readonly active: boolean
  readonly police: boolean
  readonly airborne?: boolean
  damage: number
}

export interface FleetTelemetry {
  fuel: number | null
  tank: number | null
  engine: number | null
}

interface FleetAPI {
  cash(): number
  changeCash(amount: number): void
  autosave(): void
}

const gearKinds: readonly GearKind[] = ['tagger', 'pulse', 'medkit', 'repair']
const trunkSlots = 6
const handoffRadius = 7
const bookingSeconds = 12
const fuelPrice = 2.4
const patrolFuel = {tank: 55, perMetre: .000115}
const busFuel = {tank: 132, perMetre: .00029}
const emptyTrunk = (): Record<GearKind, number> => ({tagger: 0, pulse: 0, medkit: 0, repair: 0})

type Order = {kind: FleetModel; left: number}
type Ride = {kind: string; color: number; fuel: number; odometer: number; loan: FleetModel | null}
type FleetSave = {
  version: 1
  trunk: Record<GearKind, number>
  delivered: FleetModel[]
  order: Order | null
  ride: Omit<Ride, 'odometer'> | null
  transfer?: CargoTransfer | null
}

const isModel = (kind: unknown): kind is FleetModel => typeof kind === 'string' && Object.hasOwn(vehicleCatalog, kind)
const fuelSpec = (kind: string) => isModel(kind) ? vehicleCatalog[kind] :
  kind === 'Pickup' ? vehicleCatalog.Wagon : kind === 'Patrol' ? patrolFuel : kind === 'Bus' ? busFuel : null
const near = (a: Place, b: Place, radius: number) => (a.x-b.x)**2 + (a.z-b.z)**2 <= radius*radius
const numberWithin = (value: unknown, min: number, max: number, fallback = min) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : fallback
const stopped = (vehicle: FleetVehicle) => vehicle.active && !vehicle.airborne && Math.abs(vehicle.speed) <= 1.15
export const vehicleConditionPercent = (damage: unknown) => Math.round(100 - numberWithin(damage, 0, 100))

export class RegionalFleet {
  private rides = new WeakMap<FleetVehicle, Ride>()
  private restored: FleetSave['ride'] = null
  private trunk = emptyTrunk()
  private journal: CargoTransfer | null = null
  private completed = new Set<FleetModel>()
  private order: Order | null = null
  private readonly api: FleetAPI
  readonly locations: FleetLocations
  notice = ''

  constructor(api: FleetAPI, locations: FleetLocations = originalFleetLocations) {
    this.api = api
    this.locations = locations
  }

  private report(text: string): false {
    this.notice = text
    return false
  }

  private currentRide(vehicle: FleetVehicle, odometer: number) {
    const ride = this.rides.get(vehicle)
    return ride?.kind === vehicle.kind && ride.color === vehicle.color && ride.odometer <= odometer + .001 ? ride : null
  }

  private storedRide(vehicle: FleetVehicle) {
    const ride = this.restored
    return ride?.kind === vehicle.kind && ride.color === vehicle.color ? ride : null
  }

  private vehicleRide(vehicle: FleetVehicle, restore = false) {
    const spec = fuelSpec(vehicle.kind)
    if (!spec || !vehicle.active) return null
    const odometer = numberWithin(vehicle.odometer, 0, 1e9)
    const previous = this.currentRide(vehicle, odometer)
    if (previous) return previous
    const saved = restore ? this.storedRide(vehicle) : null
    const ride = {kind: vehicle.kind, color: vehicle.color, odometer, fuel: saved?.fuel ?? spec.tank, loan: saved?.loan ?? null}
    this.rides.set(vehicle, ride)
    if (restore) this.restored = null
    return ride
  }

  mount(vehicle: FleetVehicle, restored = false) { this.vehicleRide(vehicle, restored) }

  engineEnabled(vehicle: FleetVehicle) {
    const spec = fuelSpec(vehicle.kind)
    return !spec || (this.vehicleRide(vehicle)?.fuel ?? 0) > .001
  }

  update(dt: number, vehicle: FleetVehicle | null) {
    if (!Number.isFinite(dt) || dt <= 0 || dt > .25) return
    if (this.order) this.order.left = Math.max(0,this.order.left-dt)
    if (!vehicle) return
    const spec = fuelSpec(vehicle.kind), ride = this.vehicleRide(vehicle)
    if (!spec || !ride) return
    const odometer = numberWithin(vehicle.odometer,0,1e9,ride.odometer)
    const travelled = numberWithin(odometer-ride.odometer,0,dt*95)
    ride.odometer = odometer
    if (vehicle.damage >= 100 || ride.fuel <= .001) return
    ride.fuel = Math.max(0,ride.fuel - travelled*spec.perMetre - dt*.00026)
  }

  private instrumentReadings(vehicle: FleetVehicle | null, fuel: number | null): FleetTelemetry {
    const spec = vehicle && fuelSpec(vehicle.kind)
    return {
      fuel, tank: spec ? spec.tank : null,
      engine: spec ? vehicleConditionPercent(vehicle?.damage) : null,
    }
  }

  telemetry(vehicle: FleetVehicle): FleetTelemetry {
    const spec = fuelSpec(vehicle.kind)
    if (!spec || !vehicle.active) return this.instrumentReadings(null, null)
    const current = this.currentRide(vehicle, numberWithin(vehicle.odometer, 0, 1e9))
    const fuel = current?.fuel ?? this.storedRide(vehicle)?.fuel ?? spec.tank
    return this.instrumentReadings(vehicle, fuel)
  }

  view(vehicle: FleetVehicle | null) {
    const ride = vehicle && this.vehicleRide(vehicle)
    return {
      ...this.instrumentReadings(vehicle, ride?.fuel ?? null),
      trunk: {...this.trunk}, trunkSlots, loan: ride?.loan ?? null,
      buyer: fleetRequests.map(request => ({...request, complete: this.completed.has(request.kind)})),
      order: this.order && {...this.order},
    }
  }

  serviceAt(x: number, z: number) {
    return Object.values(this.locations.stops).find(stop => near({x,z},stop,7)) ?? null
  }

  service(vehicle: FleetVehicle, type: 'refuel' | 'repair' | 'rescue') {
    const spec = fuelSpec(vehicle.kind), ride = this.vehicleRide(vehicle)
    if (!spec || !ride || !stopped(vehicle)) return this.report('Park a motor vehicle before using roadside service.')
    if (type === 'rescue') {
      if (ride.fuel > .001) return this.report('Emergency reserve is available when the tank is empty.')
      ride.fuel = 2
      this.notice = 'Roadside support added 2 L to reach a station.'
      this.api.autosave()
      return true
    }
    const repair = type === 'repair'
    if (!this.serviceAt(vehicle.x,vehicle.z) && !(repair && near(vehicle,this.locations.crewBay,8)))
      return this.report('Visit a fuel stop or the Motor Works crew bay.')
    const available = Math.floor(numberWithin(this.api.cash(),0,1e9))
    if (repair) {
      const damage = numberWithin(vehicle.damage,0,100)
      if (damage < .5) return this.report('Engine condition is already good.')
      const cost = Math.max(5,Math.ceil(damage*.85))
      if (available < cost) return this.report(`Engine service costs $${cost}.`)
      this.api.changeCash(-cost)
      vehicle.damage = 0
      this.notice = `Engine serviced for $${cost}.`
    } else {
      const amount = Math.min(spec.tank-ride.fuel,available/fuelPrice)
      if (spec.tank-ride.fuel < .05) return this.report('The tank is already full.')
      if (amount < .05) return this.report('You need at least $1 to add fuel.')
      const cost = Math.ceil(amount*fuelPrice-1e-8)
      this.api.changeCash(-cost)
      ride.fuel += amount
      this.notice = `Added ${amount.toFixed(1)} L for $${cost}.`
    }
    this.api.autosave()
    return true
  }

  private transfer(vehicle: FleetVehicle, item: GearKind, out: boolean, move: (item: GearKind, entry: CargoTransfer) => boolean) {
    if (!gearKinds.includes(item) || !stopped(vehicle) || vehicle.police || !fuelSpec(vehicle.kind))
      return this.report('Park beside the crew trunk to transfer supplies.')
    if (out ? !this.trunk[item] : Object.values(this.trunk).reduce((a,b)=>a+b,0) >= trunkSlots)
      return this.report(out ? 'That supply is not in the trunk.' : 'The crew trunk is full.')
    const entry: CargoTransfer = {seq: (this.journal?.seq ?? 0) + 1, kind: item, toTrunk: !out}
    if (!move(item,entry)) return this.report(out ? 'Your pocket has no room for that supply.' : 'You do not have that supply.')
    this.trunk[item] += out ? -1 : 1
    this.journal = entry
    this.notice = out ? 'Supply moved to your pocket.' : 'Supply stowed in the crew trunk.'
    this.api.autosave()
    return true
  }

  stow(vehicle: FleetVehicle, item: GearKind, takeFromPocket: (item: GearKind, entry: CargoTransfer) => boolean) {
    return this.transfer(vehicle,item,false,takeFromPocket)
  }

  retrieve(vehicle: FleetVehicle, item: GearKind, addToPocket: (item: GearKind, entry: CargoTransfer) => boolean) {
    return this.transfer(vehicle,item,true,addToPocket)
  }

  book(kind: FleetModel) {
    if (!isModel(kind)) return this.report('Choose a crew vehicle.')
    if (this.order) return this.report('There is already a crew vehicle on the way.')
    const fee = vehicleCatalog[kind].booking
    if (numberWithin(this.api.cash(),0,1e9)<fee) return this.report(`The ${kind} booking costs $${fee}.`)
    this.api.changeCash(-fee)
    this.order = {kind,left:bookingSeconds}
    this.notice = `${kind} booked. Pick it up at ${this.locations.crewBay.name}.`
    this.api.autosave()
    return true
  }

  claimDelivery<T extends FleetVehicle>(at: Place, offer: (kind: FleetModel, x: number, z: number, yaw: number) => T | null): T | false {
    const order = this.order, bay = this.locations.crewBay
    if (!order || !near(at,bay,5)) return this.report(`Visit the ${bay.name} to collect a booking.`)
    if (order.left > .001) return this.report(`The crew vehicle arrives in ${Math.ceil(order.left)} seconds.`)
    const vehicle = offer(order.kind,bay.x,bay.z,bay.yaw)
    if (!vehicle || vehicle.kind !== order.kind || !vehicle.active) return this.report('The crew bay is busy. Try again.')
    const spec = vehicleCatalog[order.kind]
    this.rides.set(vehicle,{kind:order.kind,color:vehicle.color,fuel:spec.tank,odometer:numberWithin(vehicle.odometer,0,1e9),loan:order.kind})
    this.order = null
    this.notice = `${order.kind} is ready. Your crew supplies are in the trunk.`
    this.api.autosave()
    return vehicle
  }

  handoff(vehicle: FleetVehicle, wanted = 0) {
    if (!stopped(vehicle) || !near(vehicle,this.locations.buyer,handoffRadius) || wanted > 0)
      return this.report(`Park at the ${this.locations.buyer.name} while clear of pursuit.`)
    const ride = this.vehicleRide(vehicle), kind = ride?.loan
    if (!kind) return this.report('The trade desk only accepts booked crew cars.')
    if (this.completed.has(kind)) return this.report(`The ${kind} request is already complete.`)
    if (numberWithin(vehicle.damage,0,100)>35) return this.report('Service the vehicle before the handoff.')
    this.completed.add(kind)
    ride.loan = null
    this.api.changeCash(vehicleCatalog[kind].payout)
    this.notice = `${kind} delivered. +$${vehicleCatalog[kind].payout}`
    this.api.autosave()
    return true
  }

  get cargoJournal() { return this.journal && {...this.journal} }

  /** Roll the trunk forward to a transfer the pocket record already holds. */
  healCargo(entry: CargoTransfer) {
    if ((this.journal?.seq ?? 0) >= entry.seq) return false
    const used = Object.values(this.trunk).reduce((a,b)=>a+b,0)
    if (entry.toTrunk ? used < trunkSlots : this.trunk[entry.kind] > 0) this.trunk[entry.kind] += entry.toTrunk ? 1 : -1
    this.journal = {...entry}
    return true
  }

  save(vehicle: FleetVehicle | null = null): FleetSave {
    const ride = vehicle && this.vehicleRide(vehicle)
    const snapshot = ride ? {kind:ride.kind,color:ride.color,fuel:ride.fuel,loan:ride.loan} : null
    return {version:1,trunk:{...this.trunk},delivered:[...this.completed],order:this.order && {...this.order},ride:snapshot,
      ...(this.journal ? {transfer:{...this.journal}} : {})}
  }

  load(value: unknown) {
    this.rides = new WeakMap()
    this.completed.clear()
    this.trunk = emptyTrunk()
    this.order = this.restored = null
    this.journal = null
    this.notice = ''
    const input = value as Partial<FleetSave> | null
    if (input?.version !== 1) return
    let slots = trunkSlots
    for (const kind of gearKinds) {
      const count = Math.trunc(numberWithin(input.trunk?.[kind],0,slots))
      this.trunk[kind] = count
      slots -= count
    }
    this.journal = sanitizeCargoTransfer(input.transfer)
    for (const kind of Array.isArray(input.delivered) ? input.delivered : [])
      if (isModel(kind)) this.completed.add(kind)
    if (input.order && isModel(input.order.kind))
      this.order = {kind:input.order.kind,left:numberWithin(input.order.left,0,bookingSeconds,bookingSeconds)}
    const ride = input.ride, spec = typeof ride?.kind === 'string' && fuelSpec(ride.kind)
    if (spec && ride && Number.isFinite(ride.color)) this.restored = {
      kind:ride.kind,color:ride.color,fuel:numberWithin(ride.fuel,0,spec.tank,spec.tank),
      loan:isModel(ride.loan) && ride.loan === ride.kind && !this.completed.has(ride.loan) ? ride.loan : null,
    }
  }
}
