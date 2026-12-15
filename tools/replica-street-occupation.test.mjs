import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {build} from 'esbuild';

const archive=new URL('../public/replica/v1/',import.meta.url);
const read=async file=>JSON.parse(await readFile(new URL(file,archive),'utf8'));
const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export * from './src/world/replicaLotParking';export * from './src/world/replicaStreetDressing';
    export * from './src/world/replicaSidewalkWalkers';export {Traffic} from './src/systems/traffic';
    export {RoadGraph} from './src/world/roadGraph';export {replicaMarketFrontage} from './src/world/replicaMarketParking';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},bundle:true,platform:'node',format:'esm',write:false,
});
const {nearbyParkingPlans,placeLotVehicles,replicaStreetDressingSites,replicaWalkerRoutes,sidewalkWalkerPose,
  Traffic,RoadGraph,replicaMarketFrontage}=await import(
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

test('public routes get wayfinding and service fixtures on clear High and Ultra sites',async()=>{
  const manifest=await read('manifest.json');
  const types=new Set(['wayfinding','trailStation','bannerLamp']);
  const corridors=[
    ['0_-1',new Set([4829,12257,12261,12355,12383]),5],
    ['1_0',new Set([11156,11157,11158,11555]),6],
    ['0_-2',new Set([15475,15479,15484]),3],
  ];
  for(const [id,links,minimum] of corridors){
    const tile=manifest.tiles.find(tile=>tile.id===id),nav=await read(tile.data);
    const checked=replicaStreetDressingSites(nav,manifest.origin,tile,manifest.size)
      .filter(site=>types.has(site.kind)&&site.featured&&links.has(Number(site.key.split('/')[0].slice(1))));
    assert.ok(checked.length>=minimum,`${id} has ${checked.length} public links occupied`);
    assert.ok(checked.every(site=>site.tier>=2&&site.extended),id);
    assert.ok(checked.some(site=>site.kind==='wayfinding')&&checked.some(site=>site.kind==='trailStation'),id);
  }
});

test('surveyed Market and museum walks retain their activity behind the existing crowd budget',async()=>{
  for(const [id,required] of [['1_0',[11156,11157,11555]],['0_-2',[15475,15476,15479]]]){
    const nav=await read(`navigation/${id}.json`);
    const walks=[...replicaWalkerRoutes(nav).values()].flat();
    for(const pathId of required){
      const route=walks.find(route=>route.key===`survey-walk:${id}:${pathId}`);
      assert.ok(route?.preferred,`survey path ${pathId} receives priority`);
      const {a,b}=nav.sidewalks.find(path=>path.id===pathId);
      const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
      for(let t=0;t<=20;t+=2){
        const {x,z,speed}=sidewalkWalkerPose(route,t);
        const along=((x-a[0])*dx+(z-a[1])*dz)/length;
        assert.ok(along>=1.69&&along<length-1.69&&speed<=1.65);
        assert.ok(Math.abs((x-a[0])*dz-(z-a[1])*dx)/length<.001);
      }
    }
  }
});

test('detailed replica traffic uses nearer public approaches with the same fleet and collision checks',async()=>{
  const focus={x:1350,z:-20},data=await read('navigation/1_0.json');
  const graph=new RoadGraph({replica:true});
  graph.syncReplica(new Map([[data.id,{data}]]),focus);
  const traffic=new Traffic(graph);
  traffic.setReplicaSupport(()=>44,()=>true);
  const locations=()=>traffic.cars.filter(car=>car.active&&car.traffic)
    .map(car=>({id:car.id,x:car.x,z:car.z}));
  traffic.reset(focus.x,focus.z);
  const ordinary=locations();
  traffic.setReplicaStreetTraffic(true);
  traffic.reset(focus.x,focus.z);
  const detailed=locations();
  assert.equal(detailed.length,ordinary.length);
  const favored=detailed.filter(car=>car.id%3===0);
  assert.equal(favored.length,4);
  assert.ok(favored.every(car=>Math.hypot(car.x-focus.x,car.z-focus.z)>=35&&
    Math.hypot(car.x-focus.x,car.z-focus.z)<=96));
  assert.ok(favored.some(car=>car.x<focus.x-35)&&favored.some(car=>car.x>focus.x+35));
  traffic.setReplicaStreetTraffic(false);
  traffic.reset(focus.x,focus.z);
  assert.deepEqual(locations(),ordinary);
  traffic.setReplicaStreetTraffic(true);
  traffic.setReplicaSupport(()=>44,()=>false);
  traffic.reset(focus.x,focus.z);
  assert.deepEqual(locations(),[]);
});

test('Market frontage occupies existing marked bays and reserves clear space by the player',async()=>{
  const nav=await read('navigation/1_0.json'),ground=()=>43;
  const view=replicaMarketFrontage(nav,{x:1350,z:-20},ground,()=>true);
  assert.ok(view.cars.length>=6&&view.cars.length<=7);
  const lookAt=view.cars[0];
  const near=replicaMarketFrontage(nav,lookAt,ground,()=>true);
  assert.ok(near.cars.every(({x,z})=>Math.hypot(x-lookAt.x,z-lookAt.z)>=6));
  assert.equal(replicaMarketFrontage(nav,lookAt,ground,()=>false),undefined);
  view.geometry.dispose();
  near.geometry.dispose();
});
