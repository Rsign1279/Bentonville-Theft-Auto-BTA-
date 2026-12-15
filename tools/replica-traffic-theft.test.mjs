import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles:[bundle]} = await build({
  stdin:{contents:`
    export {Vehicle} from './src/entities/vehicle'
    export {Traffic,trafficOccupants} from './src/systems/traffic'
    export {Wanted} from './src/systems/wanted'
    export {SpatialHash} from './src/core/spatial'
    export {RoadGraph} from './src/world/roadGraph'
  `,resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
})
const {Vehicle,Traffic,trafficOccupants,Wanted,SpatialHash,RoadGraph}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))

function replica(kind='Courier',id=1){
  const traffic=new Traffic(new RoadGraph({replica:true}))
  const vehicle=new Vehicle(id).place(kind,40,80,0)
  vehicle.bodyHeight=5
  vehicle.traffic=true
  traffic.cars.push(vehicle)
  return {traffic,vehicle}
}

test('a guest reconstructs the same passengers as the matching local traffic slot',()=>{
  const {traffic,vehicle}=replica('Wagon',2)
  const local=traffic.planStreetTake(vehicle,37.5,80)
  const remote=new Vehicle(-8).place('Wagon',40,80,0)
  remote.bodyHeight=5
  remote.traffic=true
  remote.streetOccupants=trafficOccupants(remote.kind,2)
  traffic.registerReplicaParked(remote)
  const adoption=traffic.planStreetTake(remote,37.5,80)
  assert.equal(local?.passengers.length,1)
  assert.deepEqual(adoption?.passengers,local?.passengers)
  assert.equal(trafficOccupants('Scooter',2),1)
})

test('ground patrol keeps a landing site clear while staying on an airborne suspect',()=>{
  const cars=Array.from({length:24},(_,id)=>new Vehicle(id))
  const wanted=new Wanted(cars,new SpatialHash([]))
  wanted.restorePursuit(2,{x:0,z:0,yaw:0,speed:0,riding:true})
  for(let frame=0;frame<480;frame++){
    wanted.update(1/60,0,0,0,0,true,false,{illuminated:false,pinned:false,groundSight:true,airborne:true})
  }
  const patrols=wanted.units.filter(unit=>unit.car.active).map(unit=>unit.car)
  assert.equal(wanted.stars,2)
  assert.equal(patrols.length,2)
  assert.ok(patrols.every(car=>Math.hypot(car.x,car.z)>19))
  for(let frame=0;frame<180;frame++){
    wanted.update(1/60,0,0,0,0,true,false,{illuminated:false,pinned:false,groundSight:true})
  }
  assert.ok(patrols.some(car=>Math.hypot(car.x,car.z)<19),'normal road pursuit resumes after the aircraft lands')
})

test('an occupied slow car stays in its lane until reserved, and ejects only at the animated commit',()=>{
  const {traffic,vehicle}=replica()
  Object.assign(vehicle,{speed:2.8,vz:2.8,streetOccupants:2})
  const right=traffic.planStreetTake(vehicle,42.2,80)
  assert.equal(right.side,1)
  assert.equal(right.motion,2.8)
  assert.equal(right.passengers.length,1)
  assert.equal(right.occupied,true)
  assert.equal(vehicle.speed,2.8)
  assert.equal(traffic.reserveStreetTake(right),true)
  assert.equal(traffic.reserveStreetTake(right),false)
  assert.equal(vehicle.traffic,true)
  assert.equal(vehicle.speed,0)
  assert.equal(traffic.takeSeat(vehicle,right.door.x,right.door.z,1),null)
  assert.equal(traffic.openStreetTake(right,1),true)
  assert.equal(vehicle.doorSide,1)
  assert.ok(vehicle.doorAngle(1.2)>.9)
  const parts=[]
  vehicle.draw({at(){},part(...part){parts.push(part)},segment(){},remaining(){return 100}},1.2,false)
  assert.ok(parts.some(part=>part[0]==='shell'&&part[1]>1.1&&part[9]<-.9))
  assert.equal(traffic.activeDriverExits,0)
  const result=traffic.commitStreetTake(right,right.door.x,right.door.z,1.3)
  assert.equal(result.ejected,2)
  assert.equal(result.stolenValue,65)
  assert.equal(result.witness.name,'Driver')
  assert.equal(vehicle.takenFromStreet,true)
  assert.equal(vehicle.traffic,false)
  assert.equal(vehicle.streetOccupants,0)
  assert.equal(traffic.commitStreetTake(right,right.door.x,right.door.z,1.4),null)
  assert.equal(traffic.activeDriverExits,2)
})

test('the exterior route can walk around one bumper but rejects two blocked routes and fast vehicles',()=>{
  const {traffic,vehicle}=replica()
  const stand=(x,z)=>x>41.8&&z>78&&z<82?undefined:5
  const move=(from,to)=>from.z>=77.5&&to.z>=77.5
  const approach=traffic.planStreetTake(vehicle,44,80,(x,z)=>x===44&&z===80?5:stand(x,z),move)
  assert.ok(approach)
  assert.equal(approach.side,-1)
  assert.ok(approach.route.length>1)
  assert.ok(approach.route.some(point=>point.z>82.6))
  assert.ok(approach.route.every(point=>point.y===5))
  assert.equal(traffic.planStreetTake(vehicle,44,80,stand,()=>false),null)
  vehicle.vz=3.5
  assert.equal(traffic.planStreetTake(vehicle,42,80),null)
  vehicle.vz=0
  vehicle.airborne=true
  assert.equal(traffic.planStreetTake(vehicle,42,80),null)
})

test('a failed reach restores velocity, and replacing a reserved slot cannot grant its new driver',()=>{
  const {traffic,vehicle}=replica()
  vehicle.speed=vehicle.vz=2
  const left=traffic.planStreetTake(vehicle,38,80)
  assert.equal(traffic.reserveStreetTake(left),true)
  traffic.openStreetTake(left,1)
  assert.equal(traffic.commitStreetTake(left,34,80,1.2),null)
  assert.equal(vehicle.stealReserved,false)
  assert.equal(vehicle.speed,2)
  assert.equal(vehicle.doorAngle(1.3),0)
  const second=traffic.planStreetTake(vehicle,38,80)
  assert.equal(traffic.reserveStreetTake(second),true)
  vehicle.place('Wagon',40,80,0)
  vehicle.traffic=true
  assert.equal(traffic.commitStreetTake(second,second.door.x,second.door.z,2),null)
  assert.equal(vehicle.kind,'Wagon')
  assert.equal(vehicle.takenFromStreet,false)
  assert.equal(traffic.activeDriverExits,0)
})

test('active ejected riders run the shared impact motion, recover, and are released from the actor pool',()=>{
  const {traffic,vehicle}=replica('Scooter',1)
  traffic.setDriverImpact((driver,dx,dz,source)=>{
    assert.equal(source,vehicle)
    assert.equal(dx,-1)
    assert.equal(dz,0)
    driver.stun=.4
    driver.impact={advance(actor,dt){actor.x-=dt;if(actor.stun<=0)actor.impact=undefined}}
  })
  const take=traffic.planStreetTake(vehicle,38.9,80)
  assert.equal(traffic.reserveStreetTake(take),true)
  const result=traffic.commitStreetTake(take,take.door.x,take.door.z,4)
  assert.equal(result.witness.name,'Rider')
  assert.equal(result.stolenValue,29)
  const {driver}=traffic.driverReactions()[0]
  traffic.update(.2,60,100,4.2)
  assert.ok(driver.impact)
  assert.ok(driver.x<result.witness.x)
  traffic.update(.25,60,100,4.45)
  assert.equal(driver.impact,undefined)
  traffic.update(9,60,100,13.45)
  assert.equal(traffic.activeDriverExits,0)
})

test('a lobby ghost plans without live physics and only the adopted actor can commit it',()=>{
  const {traffic}=replica()
  const pilot=new Vehicle(-2).place('Plane',55,179,0)
  pilot.traffic=true
  const plan=traffic.planStreetTake(pilot,57,180.95)
  assert.ok(plan)
  assert.equal(traffic.reserveStreetTake(plan),false)
  const adopted=new Vehicle(2011).place('Plane',55,179,0)
  traffic.cars.push(adopted)
  const result=traffic.commitAdoptedStreetTake(plan,adopted,5)
  assert.equal(result.witness.name,'Pilot')
  assert.equal(result.stolenValue,160)
  assert.equal(result.vehicle,adopted)
  assert.equal(traffic.commitAdoptedStreetTake(plan,adopted,6),null)
})

test('the existing XNA approach reaches the aft cabin without walking through the wing',()=>{
  const {traffic,vehicle}=replica('Plane',2000)
  vehicle.x=-8300
  vehicle.z=9220
  vehicle.yaw=-Math.PI/2
  vehicle.traffic=false
  const take=traffic.planStreetTake(vehicle,-8297.5,9218)
  assert.ok(take)
  assert.equal(take.side,-1)
  assert.ok(take.door.x>vehicle.x+1.2)
  assert.equal(take.route.length,1)
  assert.equal(take.occupied,false)
})

test('reserved police stay seated until removal, while a patrol already on foot has no phantom driver',()=>{
  const {traffic}=replica()
  const wanted=new Wanted(traffic.cars,new SpatialHash([]))
  wanted.set(1)
  const unit=wanted.units[0]
  const vehicle=unit.car.place('Patrol',125,197,0)
  vehicle.police=true
  const plan=traffic.planStreetTake(vehicle,122.9,197)
  assert.equal(plan.occupied,true)
  assert.equal(traffic.reserveStreetTake(plan),true)
  wanted.update(.05,122.9,197,0,0,false,false)
  assert.equal(unit.foot,false)
  assert.equal(vehicle.x,125)
  traffic.cancelStreetTake(plan)
  wanted.update(.05,122.9,197,0,0,false,false)
  assert.equal(unit.foot,true)
  assert.equal(traffic.planStreetTake(vehicle,122.9,197).occupied,false)
})
