import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`
    export {default as RAPIER} from '@dimforge/rapier3d-compat';
    export {SolidWorld} from './src/world/solidWorld';
    export {buildReplicaAirfieldDetail,airsideBuildings} from './src/world/replicaAirfieldDetail';
    export {xnaApron,replicaAirfields} from './src/world/replicaAirfields';`,resolveDir:fileURLToPath(new URL('../',import.meta.url))},
  bundle:true,format:'esm',platform:'node',write:false,
});
const {RAPIER,SolidWorld,buildReplicaAirfieldDetail,airsideBuildings,xnaApron,replicaAirfields}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
await RAPIER.init();

test('fictional XNA buildings and canopy are solid while the existing runway and stands remain clear',()=>{
  const solids=new SolidWorld();
  const {x,z,surfaceY}=xnaApron;
  const group=buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  assert.equal(group.children.length,5,'the original terminal and markings share five material batches');
  assert.ok(solids.counts.boxes>=12);
  assert.equal(solids.counts.driveable,0);
  const physics=new RAPIER.World({x:0,y:-9.81,z:0});
  try {
    solids.install(physics,()=>{});
    physics.step();
    const above=(px,pz)=>physics.castRay(new RAPIER.Ray({x:px,y:82,z:pz},{x:0,y:-1,z:0}),50,true);
    for(const bay of airsideBuildings)assert.ok(above(x+bay.x,z+bay.z));
    for(const [sx,sz] of replicaAirfields.find(field=>field.id==='xna').stands)assert.equal(above(sx,sz),null);
    for(const offset of [-185,-90,0,90,185])assert.equal(above(x+offset,z-39),null);
  }finally {physics.free()}
});
