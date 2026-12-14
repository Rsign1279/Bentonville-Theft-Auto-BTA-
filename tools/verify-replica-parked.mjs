import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import {build} from 'esbuild';
import {Group} from 'three';

const {outputFiles:[bundle]} = await build({
  stdin:{contents:`export {BentonvilleStream} from './src/world/BentonvilleStream';
    export {ReplicaParkedFleet} from './src/world/replicaParked';
    export {Traffic} from './src/systems/traffic'; export {RoadGraph} from './src/world/roadGraph';`,
  resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,format:'esm',write:false,
  plugins:[{name:'shared-libraries',setup(bundler){
    bundler.onResolve({filter:/^(three(?:\/.*)?|@dimforge\/rapier3d-compat)$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {BentonvilleStream,ReplicaParkedFleet,Traffic,RoadGraph} = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const root=new URL('../public/replica/v1/',import.meta.url);
const catalog=JSON.parse(await readFile(new URL('parked-actors.json',root)));
assert.equal(catalog.cars.length,233);

const network=globalThis.fetch;
const base='https://replica.test/';
globalThis.fetch=async(url,options)=>String(url).startsWith(base)
  ?new Response(await readFile(new URL(String(url).slice(base.length),root)))
  :network(url,options);
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});

await RAPIER.init();
const physics=new RAPIER.World({x:0,y:-9.81,z:0});
const stream=await BentonvilleStream.open(new URL('manifest.json',base),{root:new Group(),world:physics,near:40,far:55,
  margin:12,onCollidersChanged(){
    // Keep Rapier's resident fixed-tree topology in sync with the live game adapter.
    physics.broadPhase.free();physics.broadPhase=new RAPIER.BroadPhase();
    physics.forEachCollider(collider=>collider.setTranslation(collider.translation()));physics.step();
  },
});
const traffic=new Traffic(new RoadGraph({replica:true}));
const fleet=new ReplicaParkedFleet(traffic);
assert.ok(await fleet.load(stream,new URL('parked-actors.json',base)));

function roof(car){
  const results=car.slices.map(({tile})=>{
    const fixture=stream.tiles.get(tile)?.colliders.get('fixtures');
    const ray=new RAPIER.Ray({x:car.x,y:car.y+3,z:car.z},{x:0,y:-1,z:0});
    return fixture?.castRay(ray,3,true)??-1;
  });
  return results.some(height=>height>=0&&height<2.45);
}

try{
  for(const id of [0,182]){
    const car=catalog.cars[id];
    assert.ok(await stream.update(car.x,car.z));
    assert.ok(stream.parkedReady(car.slices),`Original mesh mapping for parked car ${id}`);
    const candidate=fleet.nearby(car.x,car.y,car.z);
    assert.equal(candidate?.id,id);
    assert.ok(roof(car),`Parked car ${id} initially blocks its roof ray`);
    const vehicle=fleet.take(candidate);
    assert.equal(vehicle?.kind,'Courier');
    assert.ok(traffic.takeSeat(vehicle,car.x+1.5,car.z,0)?.stolenValue>0);
    assert.equal(fleet.nearby(car.x,car.y,car.z)?.id===id,false);
    assert.equal(roof(car),false,`Parked car ${id} no longer blocks its roof ray`);
    assert.ok(await stream.update(car.x+4000,car.z-4000));
    assert.ok(await stream.update(car.x,car.z));
    assert.equal(roof(car),false,`Parked car ${id} stays removed after tile eviction`);
    fleet.reset();
    assert.ok(roof(car),`Parked car ${id} returns with the fresh session`);
  }
  console.log('PASS 233 matched parked vehicles · both sources support taking, tile eviction and reset');
}finally{
  stream.dispose();physics.free();globalThis.fetch=network;
}
