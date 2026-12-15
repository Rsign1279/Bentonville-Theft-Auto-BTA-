import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {build} from 'esbuild';

const archive=new URL('../public/replica/v1/',import.meta.url);
const read=async file=>JSON.parse(await readFile(new URL(file,archive),'utf8'));
const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export * from './src/world/replicaLotParking';export * from './src/world/replicaStreetDressing';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},bundle:true,platform:'node',format:'esm',write:false,
});
const {nearbyParkingPlans,placeLotVehicles,replicaStreetDressingSites}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

test('surveyed public approaches get furniture at High and Ultra while Low keeps its original street path',async t=>{
  let manifest;
  try{manifest=await read('manifest.json');}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const market=manifest.tiles.find(tile=>tile.id==='1_0');
  const nav=await read(market.data);
  const sites=replicaStreetDressingSites(nav,manifest.origin,market,manifest.size);
  const gathering=sites.filter(site=>['cafeSet','marketStall','cycleShelter','patioPlanter','yardScreen'].includes(site.kind));
  assert.ok(gathering.every(site=>site.tier>=2));
  const stalls=gathering.filter(site=>site.kind==='marketStall');
  assert.equal(stalls.length,2);
  assert.ok(stalls.every(({x,z})=>x>1368&&x<1394&&z<-15&&z>-25));
  assert.ok(gathering.some(site=>site.kind==='cafeSet')&&gathering.some(site=>site.kind==='cycleShelter'));
});

test('additional parked cars occupy only flat clear space around the surveyed Market aisles',async t=>{
  let nav;
  try{nav=await read('navigation/1_0.json');}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const focus={x:1385,z:-22};
  const plans=nearbyParkingPlans(focus,180).slice(0,7);
  const ground=()=>43,clear=()=>true;
  const cars=[];
  for(const plan of plans)cars.push(...placeLotVehicles(plan,focus,nav,cars,ground,clear));
  assert.ok(cars.length>=18);
  assert.equal(new Set(cars.map(car=>car.id)).size,cars.length);
  assert.ok(cars.every(({x,y,z})=>y===43&&Math.hypot(x-focus.x,z-focus.z)>=6));
  const [blocked]=cars;
  assert.ok(plans.every(plan=>placeLotVehicles(plan,focus,nav,[],ground,()=>false).length===0));
  assert.ok(plans.every(plan=>placeLotVehicles(plan,focus,nav,[],()=>NaN,clear).length===0));
  assert.ok(plans.every(plan=>placeLotVehicles(plan,focus,nav,[blocked],ground,clear).every(car=>car.id!==blocked.id)));
});
