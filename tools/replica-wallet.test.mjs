import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export {Peds} from './src/systems/peds';
    export {RoadGraph} from './src/world/roadGraph';`,resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {Peds,RoadGraph}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
const allowed=()=>true,clear=()=>false;
const west={x:-240,z:65},east={x:240,z:65};

function replicaWalkers(){
  const walk=({x,z})=>({x,z,dx:0,dz:1,len:35,width:2,end:[],through:[],
    replica:{resident:true,crossing:false}});
  const westWalk=walk(west),eastWalk=walk(east);
  // Keep the route seed fixed while the walkers exercise their actual spawn and recycle paths.
  const graph={replica:true,lanes:[],nearest:x=>({lane:x<0?westWalk:eastWalk,s:4})};
  const peds=new Peds(graph);
  peds.setReplicaSupport(()=>0);
  return peds;
}
function target(peds){
  peds.list.slice(1).forEach(ped=>{ped.active=false});
  const ped=peds.list[0];
  assert.ok(ped.active,'first walker is active on a resident replica sidewalk');
  return {x:ped.x,z:ped.z-.7,yaw:0};
}
function respawn(peds,{x,z}){
  for(let frame=0;frame<60;frame++)peds.update(1/60,x,z,12);
  return target(peds);
}

test('the same ambient walker slot pays once per region and the receipts survive restore',()=>{
  const peds=replicaWalkers();
  peds.reset(west.x,west.z);
  const westActor=target(peds);
  assert.equal(peds.wallet(westActor,allowed,clear)?.value,8);
  assert.equal(peds.wallet(westActor,allowed,clear),null);
  const eastActor=respawn(peds,east);
  assert.equal(peds.wallet(eastActor,allowed,clear)?.value,8);
  assert.equal(peds.wallet(eastActor,allowed,clear),null);
  assert.equal(peds.walletMask,0);
  assert.deepEqual(peds.walletAreas,[['-2:0',1],['1:0',1]]);

  const loaded=replicaWalkers();
  loaded.reset(west.x,west.z);
  loaded.restoreWallets(peds.walletMask,JSON.parse(JSON.stringify(peds.walletAreas)));
  assert.equal(loaded.wallet(target(loaded),allowed,clear),null);
  assert.equal(loaded.wallet(respawn(loaded,east),allowed,clear),null);
});

test('protection and solid sightlines block wallet credit before the receipt changes',()=>{
  const peds=replicaWalkers();
  peds.reset(west.x,west.z);
  const actor=target(peds);
  assert.equal(peds.wallet(actor,()=>false,clear),null);
  assert.equal(peds.wallet(actor,allowed,()=>true),null);
  assert.deepEqual(peds.walletAreas,[]);
  assert.equal(peds.wallet(actor,allowed,clear)?.value,8);
});

test('invalid wallet area inputs and legacy region data cannot populate replica receipts',()=>{
  const peds=replicaWalkers();
  peds.reset(west.x,west.z);
  peds.restoreWallets(0,[['-2:0',1<<14],['-2:0',-1],['1:0','1'],['invalid',1],null,'1:0']);
  assert.deepEqual(peds.walletAreas,[]);
  assert.equal(peds.wallet(target(peds),allowed,clear)?.value,8);
  const legacy=new Peds(new RoadGraph());
  legacy.restoreWallets(4,[['-2:0',1]]);
  assert.deepEqual(legacy.walletAreas,[]);
  assert.equal(legacy.walletMask,4);
});

test('a pre-region replica receipt migrates to the saved district and leaves new districts playable',()=>{
  const peds=replicaWalkers();
  peds.reset(west.x,west.z);
  peds.restoreWallets(1,undefined,west);
  assert.deepEqual(peds.walletAreas,[['-2:0',1]]);
  assert.equal(peds.wallet(target(peds),allowed,clear),null);
  assert.equal(peds.wallet(respawn(peds,east),allowed,clear)?.value,8);
});
