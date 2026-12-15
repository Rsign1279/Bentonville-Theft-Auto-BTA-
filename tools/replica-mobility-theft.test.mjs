import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import RAPIER from '@dimforge/rapier3d-compat'
import { Scene } from 'three'
import { build } from 'esbuild'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export { decodeCollision, sampleWater } from './src/world/BentonvilleStream';
      export { RegionalLife } from './src/world/regionalLife';
      export { ReplicaShuttleFleet, ReplicaTwoWheelFleet, replicaWheelStops } from './src/world/replicaStreetMobility';
      export { WorldMotion } from './src/world/worldMotion';
      export { ReplicaSafeAreas } from './src/world/replicaSafeAreas';
      export { RoadGraph } from './src/world/roadGraph';
      export { Traffic } from './src/systems/traffic';
      export { RemasterVehiclePhysics, nominalDriveProfile } from './src/entities/remasterVehiclePhysics';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  plugins: [{
    name: 'shared-rapier',
    setup(bundler) {
      bundler.onResolve({ filter: /^@dimforge\/rapier3d-compat$/ }, ({ path }) => ({ path: import.meta.resolve(path), external: true }))
    },
  }],
})

const { decodeCollision, sampleWater, RegionalLife, ReplicaShuttleFleet, ReplicaTwoWheelFleet, replicaWheelStops,
  WorldMotion, ReplicaSafeAreas, RoadGraph, Traffic, RemasterVehiclePhysics, nominalDriveProfile } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const archive = new URL('../public/replica/v1/', import.meta.url)
const read = path => readFileSync(new URL(path, archive))
const manifest = JSON.parse(read('manifest.json'))
const turf = (x,z) => manifest.tiles.find(({id}) => id === `${Math.floor((x-manifest.origin[0])/manifest.size)}_${Math.floor((z-manifest.origin[1])/manifest.size)}`)

function trackedGround(world, tiles) {
  const floors = new Set()
  for (const tile of new Set(tiles)) {
    assert.ok(tile, 'fixture lies in the staged atlas')
    const bytes = read(tile.collision)
    const shapes = decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),tile.ranges)
    for (const [kind, { points, faces }] of shapes) {
      const collider = world.createCollider(RAPIER.ColliderDesc.trimesh(points,faces,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES))
      if (kind === 'terrain' || kind === 'roads') floors.add(collider.handle)
    }
  }
  world.step()
  return (x,z) => {
    const hit = world.castRay(new RAPIER.Ray({x,y:100,z},{x:0,y:-1,z:0}),120,false,
      undefined,undefined,undefined,undefined,collider=>floors.has(collider.handle))
    return hit ? 100-hit.timeOfImpact : undefined
  }
}

test('a slow replica shuttle switches into a single Bus and retires only its stolen departure', async () => {
  await RAPIER.init()
  const world = new RAPIER.World({x:0,y:0,z:0})
  try {
    const tile = manifest.tiles.find(item => item.id === '0_-1')
    const navigation = JSON.parse(read(tile.data))
    const motion = new WorldMotion(world)
    const groundAt = trackedGround(world,[tile])
    const life = new RegionalLife(new Scene(),{navigation:()=>navigation,ground:groundAt})
    const fleet = new ReplicaShuttleFleet()
    const stop = life.stops[0]
    const departure = life.departure(5,stop.id)
    const hour = (departure.leavesAt-2)/60
    const originalRide = life.board(hour,stop.x,stop.z)
    assert.equal(originalRide.runStart,departure.runStart)
    life.update(hour,0,stop.x,stop.z,true)
    assert.equal(life.stats.buses,1)

    fleet.refresh(life,hour,stop.x,stop.z,1/60)
    const bus = fleet.vehicles.find(ride=>ride.active)
    assert.ok(bus)
    assert.equal(bus.kind,'Bus')
    assert.equal(bus.streetOccupants,3)
    assert.ok(bus.speed < .15)
    assert.ok(motion.canPark('Bus',bus.x,bus.bodyHeight,bus.z,bus.yaw))
    assert.equal(life.board(hour,stop.x,stop.z).runStart,originalRide.runStart,'F remains eligible before theft')
    life.update(hour,0,stop.x,stop.z,true)
    assert.equal(life.stats.buses,0,'mask the route mesh while its physical copy is visible')
    assert.equal(fleet.consume(life,bus.id),true)
    assert.equal(life.board(hour,stop.x,stop.z),undefined,'a remote theft suspends the source service')
    assert.equal(fleet.release(life,bus.id),true)
    assert.equal(life.board(hour,stop.x,stop.z).runStart,originalRide.runStart,'leaving the lobby restores the source service')
    fleet.refresh(life,hour,stop.x,stop.z,1/60)
    assert.ok(bus.active)

    const traffic = new Traffic(new RoadGraph({replica:true}))
    traffic.cars.push(bus)
    traffic.registerReplicaParked(bus)
    const sin = Math.sin(bus.yaw), cos = Math.cos(bus.yaw)
    const stand = (x,z)=>{
      const ground = groundAt(x,z)
      return ground!==undefined&&Math.abs(ground-bus.bodyHeight)<.7&&motion.canStand(x,ground,z)?ground:undefined
    }
    const plan = [-1,1].map(side=>traffic.planStreetTake(bus,bus.x+side*cos*2.62+sin*2.8,bus.z-side*sin*2.62+cos*2.8,stand,
      (from,to)=> {
        const move=motion.moveActor(from.x,from.y,from.z,to.x,to.y,to.z,[bus])
        return Math.hypot(move.x-to.x,move.z-to.z)<.12
      })).find(Boolean)
    assert.ok(plan,'the surveyed bus stop clears an approach and all three exits')
    assert.ok(traffic.reserveStreetTake(plan))
    const parked = [bus.x,bus.z]
    fleet.refresh(life,hour+.1,stop.x+80,stop.z,1/60)
    assert.deepEqual([bus.x,bus.z],parked,'the door sequence freezes the same parked bus')
    assert.ok(traffic.openStreetTake(plan,1))
    assert.equal(traffic.commitStreetTake(plan,plan.door.x,plan.door.z,1.6)?.ejected,3)
    fleet.consume(life,bus.id,true)
    assert.equal(fleet.release(life,bus.id),false,'the locally taken shuttle stays out of service')
    assert.equal(life.board(hour,stop.x,stop.z),undefined)
    assert.ok(life.departure(hour,stop.id).leavesAt>departure.leavesAt,'the next shuttle still appears in the timetable')
    assert.ok(bus.active,'the stolen Bus remains in the physical fleet')
    fleet.reset(life)
    assert.equal(life.board(hour,stop.x,stop.z).runStart,originalRide.runStart)
  } finally {
    world.free()
  }
})

test('trade a takeable bike and scooter for matching models on the surveyed ground, with two real riders', async () => {
  await RAPIER.init()
  const world = new RAPIER.World({x:0,y:0,z:0})
  try {
    const groundAt = trackedGround(world,replicaWheelStops.map(({x,z})=>turf(x,z)))
    const motion = new WorldMotion(world)
    const waterTiles = new Map(replicaWheelStops.map(({x,z})=>{
      const tile = turf(x,z)
      return [tile.id,JSON.parse(read(tile.data)).water ?? []]
    }))
    const waterAt = (x,z) => (waterTiles.get(turf(x,z)?.id) ?? []).map(water=>sampleWater(water,x,z)).find(Boolean)?.surface
    const support = {collisionReady:()=>true,groundAt,waterAt,canPark:motion.canPark.bind(motion)}
    const safe = new ReplicaSafeAreas({manifest,waterAt})
    const fleet = new ReplicaTwoWheelFleet()
    for (const stop of replicaWheelStops) {
      fleet.refresh(support,stop.x,stop.z)
      const ride = fleet.vehicles.find(ride=>ride.id===stop.id)
      assert.ok(ride.active,`no supported parking pose for ${stop.kind} at ${stop.x}, ${stop.z}`)
      assert.ok(safe.streetAllowed(ride.x,ride.z),'bike parking stays outside protected locations and water')
      assert.equal(ride.kind,'Bike')
      assert.equal(ride.scooter,stop.kind==='Scooter')
      assert.equal(ride.color,stop.color)
      assert.equal(ride.streetOccupants,stop.rider ? 1 : 0)
      assert.equal(ride.traffic,stop.rider)
      assert.ok(Math.abs(ride.bodyHeight-groundAt(ride.x,ride.z))<.01)
      assert.equal(fleet.consume(ride.id),true)
      fleet.refresh(support,stop.x,stop.z)
      assert.equal(ride.active,false,'a replica peer taking the source suppresses the local parked vehicle')
      assert.equal(fleet.release(ride.id),true)
      fleet.refresh(support,stop.x,stop.z)
      assert.ok(ride.active,'the unowned ride returns after leaving the lobby')
      if (stop.rider) {
        const traffic = new Traffic(new RoadGraph({replica:true}))
        traffic.cars.push(ride)
        traffic.registerReplicaParked(ride)
        const plan = traffic.planStreetTake(ride,ride.x+Math.cos(ride.yaw)*2.1,ride.z-Math.sin(ride.yaw)*2.1)
        assert.ok(plan?.occupied&&traffic.reserveStreetTake(plan))
        assert.equal(traffic.commitStreetTake(plan,plan.door.x,plan.door.z,1)?.ejected,1)
        assert.equal(fleet.consume(ride.id,true),true)
        assert.equal(fleet.release(ride.id),false,'a locally taken ride stays out of the parking spot')
      }
    }
  } finally {
    world.free()
  }
})

test('the Walton Link mounts its road profile and drives with a real long-wheelbase chassis', async () => {
  const shuttle = new ReplicaShuttleFleet().vehicles[0].place('Bus',20,0,0)
  const physics = await RemasterVehiclePhysics.boot({obstacles:[],traffic:[shuttle]})
  try {
    assert.ok(physics.mount(shuttle))
    assert.equal(physics.kind,'Bus')
    assert.ok(nominalDriveProfile('Bus').top<nominalDriveProfile('Courier').top)
    for (let step=0;step<180;step++) {
      physics.step(1/60,{throttle:step>40 ? 1 : 0,brake:0,steer:0,handbrake:false},0)
    }
    assert.ok(shuttle.z>4&&shuttle.speed>3)
    assert.ok(physics.grounded>=3)
  } finally {
    physics.dispose()
  }
})
