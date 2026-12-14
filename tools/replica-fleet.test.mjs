import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import RAPIER from '@dimforge/rapier3d-compat'

const {outputFiles:[bundle]} = await build({
  stdin: {
    contents: `export {RegionalFleet} from './src/systems/regionalFleet';
      export {REPLICA_FLEET_LOCATIONS} from './src/world/replicaFleet';
      export {decodeCollision,sampleWater} from './src/world/BentonvilleStream';
      export {ReplicaSafeAreas} from './src/world/replicaSafeAreas';
      export {WorldMotion} from './src/world/worldMotion';`,
    resolveDir: fileURLToPath(new URL('..',import.meta.url)),
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{name:'shared-rapier',setup(bundler){
    bundler.onResolve({filter:/^@dimforge\/rapier3d-compat$/},({path})=>({path:import.meta.resolve(path),external:true}))
  }}],
})
const { RegionalFleet,REPLICA_FLEET_LOCATIONS,decodeCollision,sampleWater,ReplicaSafeAreas,WorldMotion } =
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
const locations = REPLICA_FLEET_LOCATIONS

test('native Motor Desk supports a booked ride, repair, refuel and paid handoff through restore',()=>{
  let cash=225
  const api={cash:()=>cash,changeCash:n=>{cash+=n},autosave:()=>{}}
  const fleet=new RegionalFleet(api,locations)
  assert.equal(fleet.book('Wagon'),true)
  for(let elapsed=0;elapsed<13;elapsed+=.2)fleet.update(.2,null)
  assert.equal(fleet.claimDelivery(new RegionalFleet(api).locations.crewBay,()=>assert.fail('legacy address offered a vehicle')),false)
  assert.equal(fleet.claimDelivery(locations.crewBay,()=>null),false,'blocked bay leaves the booking intact')
  const ride=fleet.claimDelivery(locations.crewBay,(kind,x,z,yaw)=>({
    kind,x,z,yaw,damage:25,odometer:0,speed:0,active:true,police:false,color:0x238423,
  }))
  assert.ok(ride)
  assert.deepEqual([ride.x,ride.z,ride.yaw],[locations.crewBay.x,locations.crewBay.z,locations.crewBay.yaw])
  assert.equal(fleet.service(ride,'repair'),true)
  assert.equal(ride.damage,0)
  Object.assign(ride,locations.stops.westWalton)
  for(let count=0;count<110;count++){
    ride.odometer+=12
    fleet.update(.2,ride)
  }
  assert.ok(fleet.telemetry(ride).fuel<58-.05)
  ride.airborne=true
  assert.equal(fleet.service(ride,'refuel'),false)
  ride.airborne=false
  assert.equal(fleet.service(ride,'refuel'),true)
  assert.equal(fleet.telemetry(ride).fuel,58)
  const loaded=new RegionalFleet(api,locations)
  loaded.load(fleet.save(ride))
  loaded.mount(ride,true)
  Object.assign(ride,locations.buyer)
  assert.equal(loaded.handoff(ride,1),false)
  assert.equal(loaded.handoff(ride),true)
  assert.equal(cash,287)
  assert.equal(loaded.handoff(ride),false)
})

test('native Motor Desk stops have dry standing access and valid parked vehicles in the pinned export',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url)
  let manifest
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base)))}
  catch(error){if(error.code==='ENOENT'){t.skip('Stage the pinned replica package to check its surveyed service pads');return}throw error}
  assert.equal(manifest.id,'bta6-1c53c2cf925054341eb0')
  const sites=[locations.crewBay,locations.buyer,...Object.values(locations.stops)]
  const supports=new Set(), waters=[]
  await RAPIER.init()
  const world=new RAPIER.World({x:0,y:0,z:0})
  try{
    for(const tile of manifest.tiles){
      const [x0,,z0,x1,,z1]=tile.bounds
      if(!sites.some(({x,z})=>x>=x0-7&&x<=x1+7&&z>=z0-7&&z<=z1+7))continue
      const data=JSON.parse(await readFile(new URL(tile.data,base))), bytes=await readFile(new URL(tile.collision,base))
      waters.push(...data.water.filter(body=>!body.interior))
      for(const [kind,{points,faces}] of decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),tile.ranges)){
        const collider=world.createCollider(RAPIER.ColliderDesc.trimesh(points,faces,
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES|RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES))
        if(kind==='terrain'||kind==='roads')supports.add(collider.handle)
      }
    }
    world.step()
    const waterAt=(x,z)=>waters.find(body=>sampleWater(body,x,z))
    const safe=new ReplicaSafeAreas({manifest,waterAt}), motion=new WorldMotion(world)
    const ground=(x,z)=>{
      const ray=new RAPIER.Ray({x,y:200,z},{x:0,y:-1,z:0})
      const hit=world.castRay(ray,500,false,undefined,undefined,undefined,undefined,c=>supports.has(c.handle))
      return hit?200-hit.timeOfImpact:undefined
    }
    for(const site of sites){
      const {name,x,z}=site, y=ground(x,z)
      assert.ok(safe.streetAllowed(x,z),`${name} is on dry, unprotected ground`)
      assert.ok(y!==undefined,`${name} has a surveyed floor`)
      const yaw=site.yaw===undefined?[0,Math.PI/4,Math.PI/2,Math.PI*.75]:[site.yaw]
      assert.ok(yaw.some(angle=>motion.canPark('Wagon',x,y,z,angle)),`${name} can take a fully sized parked Wagon`)
      const entry=yaw.flatMap(angle=>[-1,1].map(side=>({x:x+side*Math.cos(angle)*3,z:z-side*Math.sin(angle)*3})))
      assert.ok(entry.some(({x,z})=>{const y=ground(x,z);return y!==undefined&&safe.streetAllowed(x,z)&&motion.canStand(x,y,z)}),
        `${name} has room to stand within the interaction radius`)
    }
  }finally{world.free()}
})
