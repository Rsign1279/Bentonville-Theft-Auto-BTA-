import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import {build} from 'esbuild';
import {Group,InstancedMesh,Matrix4,Vector3} from 'three';

const {outputFiles:[bundle]} = await build({
  stdin:{contents:`export {BentonvilleStream} from './src/world/BentonvilleStream';
    export {ReplicaParkedFleet,parkedLockFor} from './src/world/replicaParked';
    export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics';
    export {Traffic} from './src/systems/traffic'; export {RoadGraph} from './src/world/roadGraph';`,
  resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,format:'esm',write:false,
  plugins:[{name:'shared-libraries',setup(bundler){
    bundler.onResolve({filter:/^(three(?:\/.*)?|@dimforge\/rapier3d-compat)$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {BentonvilleStream,ReplicaParkedFleet,RemasterVehiclePhysics,Traffic,RoadGraph,parkedLockFor} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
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

function artworkContains(car){
  const stamped=new Matrix4(),position=new Vector3();
  const candidates=car.slices.map(({tile})=>stream.tiles.get(tile)?.scene.getObjectByName('Parked car artwork'));
  return candidates.some(group=>group?.visible&&group.children.some(mesh=>{
    if(!(mesh instanceof InstancedMesh)||!mesh.visible)return false;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,stamped);
      position.setFromMatrixPosition(stamped);
      if(Math.hypot(position.x-car.x,position.z-car.z)<.005)return true;
    }
    return false;
  }));
}

try{
  for(const [id,kind] of [[0,'Courier'],[182,'Wagon'],[4,'Pickup'],[2,'Sprint'],[5,'GT']]){
    const car=catalog.cars[id];
    assert.ok(await stream.update(car.x,car.z));
    assert.ok(stream.parkedReady(car.slices),`Original mesh mapping for parked car ${id}`);
    const candidate=fleet.nearby(car.x,car.y,car.z);
    assert.equal(candidate?.id,id);
    let groundQueries=0;
    const readGround=()=>{groundQueries++;return car.y;};
    assert.equal(fleet.nearby(100_000,readGround,100_000),undefined);
    assert.equal(groundQueries,0,'A far-away lookup does not cast a support ray');
    assert.equal(fleet.nearby(car.x,readGround,car.z)?.id,id);
    assert.equal(groundQueries,1,'A candidate reads the floor at most once');
    assert.ok(roof(car),`Parked car ${id} initially blocks its roof ray`);
    const before=car.slices.map(({tile})=>stream.tiles.get(tile)?.colliders.get('fixtures'));
    assert.equal(artworkContains(car),false,'Auto Low keeps the archive draw ranges');
    stream.setParkedArtworkEnabled(true);
    assert.ok(artworkContains(car),'Detailed parked artwork uses the scanned parking location');
    assert.deepEqual(car.slices.map(({tile})=>stream.tiles.get(tile)?.colliders.get('fixtures')),before,
      'A quality switch leaves the original fixed physics handles in place');
    const vehicle=fleet.take(candidate);
    assert.equal(vehicle?.kind,kind);
    assert.equal(vehicle.color,car.color,'The stolen model keeps the exactly surveyed paint');
    assert.ok(RemasterVehiclePhysics.supports(kind),'All five models use full driving physics');
    assert.ok(traffic.takeSeat(vehicle,car.x+1.5,car.z,0)?.stolenValue>0);
    assert.equal(fleet.nearby(car.x,car.y,car.z)?.id===id,false);
    assert.equal(fleet.take(candidate),undefined,'A stale actor cannot mint a second car');
    assert.deepEqual(fleet.receipts(),[id]);
    assert.equal(roof(car),false,`Parked car ${id} no longer blocks its roof ray`);
    assert.equal(artworkContains(car),false,'The proxy disappears as the car becomes driveable');
    assert.ok(await stream.update(car.x+4000,car.z-4000));
    assert.ok(await stream.update(car.x,car.z));
    assert.equal(roof(car),false,`Parked car ${id} stays removed after tile eviction`);
    assert.equal(artworkContains(car),false,'Reloading the terrain does not duplicate the leased car');
    fleet.reset();
    assert.ok(roof(car),`Parked car ${id} returns with the fresh session`);
    assert.ok(artworkContains(car),'Reset restores the original parking placement and appearance');
    stream.setParkedArtworkEnabled(false);
    assert.equal(artworkContains(car),false,'Switching to Low removes the high-detail draw');
    assert.ok(roof(car),'The fixed roof remains collidable after switching off the artwork');
  }
  assert.equal(parkedLockFor(0),'unlocked','The original pickup-and-drive route remains unimpeded');
  assert.equal(parkedLockFor(4),'locked','A nearby Pickup exercises the locked path');
  const remote=catalog.cars[0];
  assert.ok(await stream.update(remote.x+4000,remote.z-4000));
  assert.ok(fleet.removeRemote(remote.id));
  assert.deepEqual(fleet.receipts(),[],'A co-op peer does not mark another player’s theft in their save');
  assert.equal(fleet.find(remote.id),undefined);
  assert.ok(await stream.update(remote.x,remote.z));
  assert.equal(roof(remote),false,'An offscreen receipt suppresses the original collider when the tile later loads');
  const local=catalog.cars[1];
  fleet.restore([local.id]);
  assert.equal(fleet.removeRemote(local.id),false,'Cached peer claims cannot override a local receipt');
  fleet.clearRemote();
  assert.ok(roof(remote));
  assert.equal(roof(local),false);
  assert.deepEqual(fleet.receipts(),[local.id]);
  fleet.reset();
  assert.ok(roof(remote));
  console.log('PASS 233 mapped parked vehicles · five models keep geometry, paint and take receipts across quality switches and tile eviction');
}finally{
  stream.dispose();physics.free();globalThis.fetch=network;
}
