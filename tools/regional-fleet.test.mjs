import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {RegionalFleet, fleetBuyer, fleetCrewBay, fleetRequests, fleetStops} from '../src/systems/regionalFleet.ts'

const car = overrides => ({
  x:0,z:0,kind:'Courier',color:0x17694f,speed:0,odometer:0,damage:0,active:true,police:false,...overrides,
})
function fixture(start = 200) {
  let cash = start, saves = 0
  const fleet = new RegionalFleet({cash:()=>cash,changeCash:n=>{cash+=n},autosave:()=>{saves++}})
  return {fleet,cash:()=>cash,saves:()=>saves}
}

test('motor fuel follows the active odometer and is stable on remount', () => {
  const {fleet} = fixture()
  const courier = car(), bike = car({kind:'Bike'})
  fleet.mount(courier)
  for (let i=0;i<120;i++) {
    courier.odometer += .18
    fleet.update(1/60,courier)
  }
  const fuel = fleet.view(courier).fuel
  assert.ok(fuel>47.99 && fuel<48)
  fleet.mount(courier)
  assert.equal(fleet.view(courier).fuel,fuel)
  assert.equal(fleet.view(bike).fuel,null)
  assert.equal(fleet.engineEnabled(bike),true)
  const saved = fleet.save(courier)
  const next = fixture().fleet, resumed = car({odometer: courier.odometer})
  next.load(saved)
  next.mount(resumed,true)
  assert.equal(next.view(resumed).fuel,fuel)
  courier.odometer = 0
  assert.equal(fleet.view(courier).fuel,48,'reused traffic slot starts fresh when its odometer resets')
})

test('empty fuel and roadside service preserve damage and purchase only affordable fuel', () => {
  const {fleet,cash,saves} = fixture(11)
  const courier = car({damage:38})
  fleet.load({version:1,ride:{kind:courier.kind,color:courier.color,fuel:0}})
  fleet.mount(courier,true)
  assert.equal(fleet.engineEnabled(courier), false)
  assert.equal(fleet.service(courier,'refuel'),false)
  assert.equal(fleet.service(courier,'rescue'),true)
  assert.equal(fleet.service(courier,'rescue'),false)
  assert.equal(fleet.view(courier).engine,62)
  assert.equal(fleet.view(courier).fuel,2)
  assert.equal(fleet.engineEnabled(courier),true)
  Object.assign(courier,fleetStops.westWalton)
  assert.equal(fleet.service(courier,'repair'),false)
  assert.equal(fleet.service(courier,'refuel'),true)
  assert.equal(cash(),0)
  assert.ok(fleet.view(courier).fuel > 6.58)
  assert.equal(fleet.view(courier).engine,62)
  assert.equal(saves(),2)
})

test('service and trunk transfers require a parked car and atomic pocket changes', () => {
  const {fleet,cash} = fixture()
  const courier = car({...fleetStops.northWalton,damage:22})
  courier.speed = 9
  assert.equal(fleet.service(courier,'repair'),false)
  let pocket = 7
  const take = () => pocket > 0 && (--pocket,true)
  const add = () => {pocket++;return true}
  assert.equal(fleet.stow(courier,'medkit',take),false)
  courier.speed = 0
  assert.equal(fleet.service(courier,'repair'),true)
  assert.equal(fleet.view(courier).engine,100)
  assert.ok(cash()<200)
  for(let i=0;i<6;i++) assert.ok(fleet.stow(courier,'medkit',take))
  assert.equal(fleet.stow(courier,'medkit',take),false)
  assert.equal(pocket,1)
  assert.equal(fleet.retrieve(courier,'medkit',()=>false),false)
  assert.equal(fleet.view(courier).trunk.medkit,6)
  assert.equal(fleet.retrieve(courier,'medkit',add),true)
  assert.equal(pocket,2)
  assert.equal(fleet.view(courier).trunk.medkit,5)
})

test('crew bookings survive reload and the buyer pays only once per undamaged booked model', () => {
  const first = fixture()
  assert.equal(first.fleet.book('Courier'),true)
  assert.equal(first.fleet.book('GT'),false)
  assert.equal(first.cash(),175)
  const next = fixture(first.cash())
  next.fleet.load(first.fleet.save())
  const unbooked = car({...fleetBuyer})
  assert.equal(next.fleet.handoff(unbooked),false)
  const offer = (kind,x,z) => car({kind,x,z})
  assert.equal(next.fleet.claimDelivery(fleetCrewBay,offer),false)
  for(let i=0;i<125;i++) next.fleet.update(.1,null)
  assert.equal(next.fleet.claimDelivery({x:0,z:0},offer),false)
  const booked = next.fleet.claimDelivery(fleetCrewBay,offer)
  assert.ok(booked)
  assert.equal(next.fleet.view(booked).loan,'Courier')
  assert.equal(next.fleet.claimDelivery(fleetCrewBay,offer),false)
  const final = fixture(next.cash())
  const resumed = car({...fleetBuyer})
  final.fleet.load(next.fleet.save(booked))
  final.fleet.mount(resumed,true)
  assert.equal(final.fleet.handoff(resumed,1),false)
  resumed.damage = 42
  assert.equal(final.fleet.handoff(resumed),false)
  resumed.damage = 0
  assert.equal(final.fleet.handoff(resumed),true)
  assert.equal(final.cash(),175+fleetRequests[0].payout)
  assert.equal(final.fleet.handoff(resumed),false)
  assert.equal(final.fleet.view(null).buyer[0].complete,true)
})

test('legacy and malformed saves restore safe fleet state', () => {
  const {fleet} = fixture()
  fleet.load(undefined)
  assert.deepEqual(fleet.save(),{version:1,trunk:{tagger:0,pulse:0,medkit:0,repair:0},delivered:[],order:null,ride:null})
  fleet.load({version:1,trunk:{tagger:4,repair:Infinity,pulse:77},delivered:['Wrong','Sprint','Sprint'],order:{kind:'Wayward',left:-5}})
  assert.deepEqual(fleet.save().trunk,{tagger:4,pulse:2,medkit:0,repair:0})
  assert.deepEqual(fleet.save().delivered,['Sprint'])
  assert.equal(fleet.save().order,null)
})

test('Rapier fuel cutoff prevents propulsion and reverse while preserving service brakes', async () => {
  const {outputFiles:[bundle]} = await build({
    stdin:{contents:"export { RemasterVehiclePhysics } from './src/entities/remasterVehiclePhysics'; export { Vehicle } from './src/entities/vehicle';",
      resolveDir:fileURLToPath(new URL('../',import.meta.url))},
    bundle:true,format:'esm',platform:'node',write:false,
  })
  const {RemasterVehiclePhysics,Vehicle} = await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
  const rig = await RemasterVehiclePhysics.boot({obstacles:[]})
  const vehicle = new Vehicle(0).place('Courier',0,0,0)
  const neutral = {throttle:0,brake:0,steer:0,handbrake:false}
  const run = (count,controls) => {
    for(let i=0;i<count;i++) rig.step(1/60,{...neutral,...controls})
  }
  try {
    rig.mount(vehicle)
    run(120,{throttle:1,engineAllowed:false})
    assert.ok(Math.abs(vehicle.speed)<.3)
    run(120,{brake:1,engineAllowed:false})
    assert.ok(Math.abs(vehicle.speed)<.3)
    run(180,{throttle:1})
    assert.ok(vehicle.speed>10)
    run(240,{brake:1,engineAllowed:false})
    assert.ok(Math.abs(vehicle.speed)<.3)
    assert.equal(vehicle.damage,0)
  } finally { rig.dispose() }
})
