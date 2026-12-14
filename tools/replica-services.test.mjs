import {strict as assert} from 'node:assert'
import {existsSync,readFileSync} from 'node:fs'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {build} from 'esbuild'

const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export {decodeCollision,sampleWater} from './src/world/BentonvilleStream';
      export {RegionalLife} from './src/world/regionalLife';
      export {replicaTransit} from './src/world/replicaTransit';
      export {replicaAirClub,replicaLakeLaunch} from './src/world/replicaOutdoors';
      export {RegionalAir} from './src/systems/regionalAir';
      export {RegionalWater} from './src/systems/regionalWater';
      export {WorldMotion} from './src/world/worldMotion';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url)),
  },
  bundle:true,write:false,format:'esm',platform:'node',
  plugins:[{name:'shared-rapier',setup(bundler){
    bundler.onResolve({filter:/^@dimforge\/rapier3d-compat$/},({path})=>({path:import.meta.resolve(path),external:true}))
  }}],
})
const {RegionalLife,replicaTransit,replicaAirClub,replicaLakeLaunch,RegionalAir,RegionalWater,
  decodeCollision,sampleWater,WorldMotion}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
const archive=new URL('../public/replica/v1/',import.meta.url)
const manifestFile=new URL('manifest.json',archive)
const staged=existsSync(manifestFile)
const read=path=>readFileSync(new URL(path,archive))

test('replica transit uses archived directed lanes, clear sidewalk stops and a supported bus', {skip:!staged},async()=>{
  const manifest=JSON.parse(read('manifest.json'))
  const tile=manifest.tiles.find(tile=>tile.id==='0_-1')
  const navigation=JSON.parse(read(tile.data))
  const registered=replicaTransit(navigation)
  assert.equal(registered.stops.length,4)
  const broken={...navigation,lanes:navigation.lanes.map(lane=>lane.id===25866?{...lane,next:[]}:lane)}
  assert.equal(replicaTransit(broken),undefined,'missing successor must fail closed')
  await RAPIER.init()
  const world=new RAPIER.World({x:0,y:0,z:0})
  try{
    const surface=new Set()
    const bytes=read(tile.collision)
    const shapes=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),tile.ranges)
    for(const [kind,{points,faces}] of shapes){
      const collider=world.createCollider(RAPIER.ColliderDesc.trimesh(points,faces,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES))
      if(kind==='terrain'||kind==='roads')surface.add(collider.handle)
    }
    world.step()
    const ground=(x,z)=>{
      const hit=world.castRay(new RAPIER.Ray({x,y:150,z},{x:0,y:-1,z:0}),300,false,
        undefined,undefined,undefined,undefined,collider=>surface.has(collider.handle))
      return hit?150-hit.timeOfImpact:undefined
    }
    const meshScene=new Scene()
    let ready=false
    const life=new RegionalLife(meshScene,{navigation:()=>ready?navigation:undefined,ground})
    assert.deepEqual(life.stops,[])
    ready=true
    const motion=new WorldMotion(world)
    const bus=new RAPIER.Cuboid(1.29,1.34,4.08)
    const stops=life.stops
    for(const [index,stop] of stops.entries()){
      const y=ground(stop.x,stop.z)
      assert.ok(Number.isFinite(y)&&motion.canStand(stop.x,y,stop.z),`standable sidewalk at ${stop.name}`)
      const departure=life.departure(5,stop.id)
      const hour=(departure.leavesAt-2)/60
      const ride=life.board(hour,stop.x,stop.z)
      assert.ok(ride)
      assert.equal(ride.destination.id,stops[(index+1)%stops.length].id)
      const start=life.passenger(hour,ride)
      assert.ok(Math.hypot(start.x-stop.x,start.z-stop.z)<=10)
      life.update(hour,10,stop.x,stop.z,true)
      assert.equal(life.stats.buses,1)
      for(let minute=ride.leavesAt;minute<ride.arrivalAt;minute+=.13){
        const {x,z,yaw}=life.passenger(minute/60,ride)
        const floor=ground(x,z)
        assert.ok(Number.isFinite(floor))
        const pose={x,y:floor+1.64,z}
        const angle={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
        const obstruction=world.intersectionWithShape(pose,angle,bus,undefined,undefined,undefined,undefined,
          collider=>!surface.has(collider.handle))
        assert.equal(obstruction,null,`bus fit at ${x.toFixed(2)},${z.toFixed(2)}`)
      }
      assert.equal(life.passenger(ride.arrivalAt/60,ride).arrived,true)
    }
  }finally{world.free()}
})

test('native lake equipment stays on surveyed water and exits at the dry launch',()=>{
  const launch=replicaLakeLaunch
  const body={id:'replicaWater',surface:39.03,minDepth:3.84,maxDepth:3.84,
    shape:{kind:'sampled',margin:(x,z)=>z-1310.5,bottom:()=>35.19}}
  for(const mode of ['swim','scuba','kayak']){
    const water=new RegionalWater()
    assert.equal(water.launchAt(mode,body,launch,launch),false)
    assert.ok(water.launchAt(mode,body,launch.water,launch))
    for(let count=0;count<100;count++)water.step(1/60,{forward:1,side:0,vertical:-1},launch.yaw)
    assert.ok(water.pose.x>launch.x-1&&water.pose.z>launch.water.z)
    if(mode==='kayak')assert.equal(water.pose.y,body.surface)
    if(mode==='scuba')assert.ok(water.depth>1)
    assert.deepEqual(water.leave(),launch)
  }
})

test('replica lake launch starts in an exported lake prism', {skip:!staged},()=>{
  const manifest=JSON.parse(read('manifest.json'))
  const {x,z}=replicaLakeLaunch.water
  const tile=manifest.tiles.find(({bounds:[minX,,minZ,maxX,,maxZ]})=>x>=minX&&x<=maxX&&z>=minZ&&z<=maxZ)
  const navigation=JSON.parse(read(tile.data))
  const lake=navigation.water.find(body=>body.kind==='lake'&&sampleWater(body,x,z))
  assert.ok(lake&&lake.depth>=3.5)
})

test('arcade air outings use the practice heading and height-relative canopy deployment',()=>{
  const {field,height,target}=replicaAirClub
  const air=new RegionalAir(replicaAirClub)
  assert.equal(air.near(1118,977),false)
  assert.ok(air.launch('glider',field.x,field.z))
  assert.equal(air.pose.y,height+59)
  assert.ok(air.pose.x<target.x-140&&Math.abs(air.pose.z-target.z)<.1)
  assert.equal(air.abort().x,field.x)
  assert.ok(air.launch('skydive',field.x,field.z))
  for(let steps=0;steps<500&&air.stage==='freefall';steps++)air.step(1/60,{steer:0,trim:0},{x:0,z:0})
  assert.equal(air.stage,'canopy')
  assert.ok(air.pose.y<=height+29&&air.pose.y>height+26)
})
