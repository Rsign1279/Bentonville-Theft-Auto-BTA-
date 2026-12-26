import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export {ReplicaSafeAreas} from './src/world/replicaSafeAreas';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url)),
  },
  bundle:true,platform:'node',format:'esm',write:false,
});
const {ReplicaSafeAreas}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const manifest=JSON.parse(await readFile(new URL('../public/replica/v1/manifest.json',import.meta.url),'utf8'));
const parked=JSON.parse(await readFile(new URL('../public/replica/v1/parked-actors.json',import.meta.url),'utf8')).cars;
const safe=new ReplicaSafeAreas({manifest,waterAt:()=>undefined});
const spawn=manifest.spawns.find(item=>item.id==='square');
const museum=manifest.landmarks.find(item=>item.id===1);
const courthouse=manifest.landmarks.find(item=>item.id===3);

test('Square spawn and nearby parked cars stay outside landmark safe zones',()=>{
  assert.ok(spawn,'square walk spawn is published');
  assert.ok(museum&&courthouse,'Square landmarks are published');
  assert.equal(safe.streetAllowed(spawn.at[0],spawn.at[1]),true,'Square spawn is on a public street');
  assert.equal(safe.placeAt(museum.point[0],museum.point[2])?.name,'Walmart Museum');
  assert.equal(safe.placeAt(courthouse.point[0],courthouse.point[2])?.name,'Benton County Courthouse');
  assert.equal(safe.streetAllowed(museum.point[0],museum.point[2]),false,'museum entrance stays protected');
  assert.equal(safe.streetAllowed(courthouse.point[0],courthouse.point[2]),false,'courthouse plaza stays protected');

  const nearby=parked.filter(car=>Math.hypot(car.x-spawn.at[0],car.z-spawn.at[1])<80);
  assert.ok(nearby.length>=8,'Square spawn has parked cars within walking distance');
  for(const car of nearby){
    assert.equal(safe.streetAllowed(car.x,car.z),true,`parked car ${car.id} at ${car.x.toFixed(1)},${car.z.toFixed(1)} is outside protected plazas`);
  }
});
