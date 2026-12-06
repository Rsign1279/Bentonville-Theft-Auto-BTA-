import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'
import {PerspectiveCamera,Scene} from 'three'

const {outputFiles:[module]}=await build({
  stdin:{contents:`export * from './src/systems/regionalAir';
    export {RegionalAirView} from './src/world/regionalAirView';
    export {buildingNear,roadDistance} from './src/world/mapData';`,resolveDir:new URL('..',import.meta.url).pathname},
  bundle:true,write:false,format:'esm',platform:'node',
})
const {RegionalAir,RegionalAirView,airfield,airTarget,buildingNear,roadDistance}=await import(
  'data:text/javascript;base64,'+Buffer.from(module.contents).toString('base64'))

const quiet={x:0,z:0}
const neutral={steer:0,trim:0}
const step=1/60

function fly(air,controls=neutral,wind=quiet,clear,openAt=Infinity,dt=step){
  let result,opened=false
  for(let elapsed=0;elapsed<81&&air.mode;elapsed+=dt){
    if(!opened&&elapsed>=openAt){air.deploy();opened=true}
    result=air.step(dt,controls,wind,clear)
  }
  assert.equal(air.mode,null)
  assert.ok(result)
  return result
}

test('Orchard Air Club is next to a connected street and both markers clear its lane and building footprint',()=>{
  assert.ok(roadDistance(airfield.x,airfield.z)<35)
  assert.ok(roadDistance(airTarget.x,airTarget.z)>airTarget.radius)
  assert.equal(buildingNear(airTarget.x,airTarget.z,airTarget.radius*2),false)
  const air=new RegionalAir()
  assert.equal(air.launch('skydive',airfield.x+12,airfield.z),false)
  assert.equal(air.launch('wrong-mode',airfield.x,airfield.z),false)
  assert.equal(air.launch('skydive',airfield.x,airfield.z),true)
  assert.equal(air.launch('glider',airfield.x,airfield.z),false)
})

test('freefall, manual canopy, assisted deployment, and successful payouts are reachable',()=>{
  const air=new RegionalAir()
  assert.equal(air.launch('skydive',airfield.x,airfield.z),true)
  assert.equal(air.stage,'freefall')
  for(let i=0;i<239;i++) air.step(step,neutral,quiet)
  assert.equal(air.deploy(),true)
  assert.equal(air.stage,'canopy')
  assert.equal(air.deploy(),false)
  const manual=fly(air)
  assert.equal(manual.reason,'landed')
  assert.ok(manual.score>=55)
  assert.equal(manual.cash,62)
  assert.equal(air.launch('skydive',airfield.x,airfield.z),true)
  const assisted=fly(air)
  assert.equal(assisted.reason,'landed')
  assert.ok(assisted.score>=80)
  assert.equal(assisted.cash,0)
})

test('gliding responds to trim, steering and weather, and the first target landing awards cash',()=>{
  const quietFlight=new RegionalAir(),windyFlight=new RegionalAir()
  quietFlight.launch('glider',airfield.x,airfield.z)
  windyFlight.launch('glider',airfield.x,airfield.z)
  for(let i=0;i<120;i++){
    quietFlight.step(step,neutral,quiet)
    windyFlight.step(step,neutral,{x:7,z:0})
  }
  assert.ok(windyFlight.pose.x-quietFlight.pose.x>6)
  const yaw=windyFlight.pose.yaw
  windyFlight.step(step,{steer:.8,trim:-1},quiet)
  assert.ok(windyFlight.pose.yaw>yaw)
  assert.ok(windyFlight.pose.pitch<0)
  quietFlight.abort()
  quietFlight.launch('glider',airfield.x,airfield.z)
  assert.equal(quietFlight.deploy(),false)
  const result=fly(quietFlight,{steer:0,trim:-1})
  assert.equal(result.reason,'landed')
  assert.ok(result.score>=90)
  assert.equal(result.cash,76)
})

test('air poses interpolate across fixed steps and handle different frame scheduling',()=>{
  const run=hz=>{
    const air=new RegionalAir();air.launch('skydive',airfield.x,airfield.z)
    let accumulator=0,result
    for(let frame=0;frame<20*hz&&air.mode;frame++){
      accumulator+=1/hz
      while(accumulator+1e-9>=step&&air.mode){
        const previous={...air.pose}
        result=air.step(step,neutral,quiet)
        accumulator-=step
        if(!result){
          const halfway=air.sample(.5)
          assert.ok(Math.abs(halfway.z-(air.pose.z+previous.z)/2)<1e-8)
        }
      }
    }
    return result
  }
  assert.deepEqual(run(30),run(144))
})

test('obstructed landings, abort, corrupted controls and saves return a valid practice state',()=>{
  const air=new RegionalAir();air.launch('skydive',airfield.x,airfield.z)
  const safe=fly(air,{steer:NaN,trim:Infinity},{x:Infinity,z:NaN},()=>false)
  assert.deepEqual(safe,{...air.safeExit,reason:'assisted',cash:0,score:0})
  air.launch('glider',airfield.x,airfield.z)
  assert.deepEqual(air.abort(),{...air.safeExit,reason:'cancelled',cash:0,score:0})
  assert.equal(air.abort(),null)
  air.load({version:1,best:{skydive:999,glider:'ffff'},paid:{skydive:true,glider:1}})
  assert.deepEqual(air.save(),{version:1,best:{skydive:100,glider:0},paid:{skydive:true,glider:false}})
  air.launch('skydive',airfield.x,airfield.z)
  air.load(air.save())
  assert.equal(air.mode,null)
  assert.equal(air.launch('skydive',airfield.x,airfield.z),true)
  assert.equal(fly(air).cash,0)
})

test('flight draws stay outside matched downtown scenes and use at most two unshadowed meshes',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera()
  const air=new RegionalAir(),view=new RegionalAirView(scene)
  const visible=()=>scene.children.filter(child=>child.visible)
  view.update(camera,air,1,true)
  assert.equal(visible().length,0)
  camera.position.set(airfield.x,2,airfield.z)
  view.update(camera,air,1,true)
  assert.equal(visible().length,1)
  air.launch('skydive',airfield.x,airfield.z)
  view.camera(camera,air,1)
  view.update(camera,air,1,true,true)
  assert.equal(visible().length,2)
  assert.ok(visible().some(child=>child.name.includes('Drew')))
  assert.ok(visible().every(child=>!child.castShadow))
  assert.ok(visible().reduce((count,child)=>count+child.geometry.attributes.position.count/3,0)<1500)
  view.update(camera,air,1,false)
  assert.equal(visible().length,0)
})
