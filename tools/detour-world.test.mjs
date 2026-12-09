import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('..',import.meta.url));
const {outputFiles:[bundle]}=await build({
  stdin:{contents:`
    export {PerspectiveCamera, Scene} from 'three';
    export {Models,localActorRoundReserve} from './src/entities/models';
    export {Companion} from './src/entities/companion';
    export {campaignLeadLooks} from './src/entities/leadLooks';
    export {Player} from './src/entities/player';
    export {Vehicle} from './src/entities/vehicle';
    export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics';
    export {DetourBarriers} from './src/world/detourBarriers';
    export {FestivalDressing} from './src/world/detourFestival';
    export {RoadGraph} from './src/world/roadGraph';
    export {buildingNear, roadDistance, routeDistance} from './src/world/mapData';
    export {closuresByDay, DETOUR_PLACES, trailCrossings} from './src/systems/detour/places';
    export {Traffic} from './src/systems/traffic';
    export {Rng} from './src/core/rng';`,resolveDir:root},
  bundle:true,format:'esm',platform:'node',write:false,
});
const {PerspectiveCamera,Scene,Models,localActorRoundReserve,Companion,campaignLeadLooks,Player,Vehicle,RemasterVehiclePhysics,DetourBarriers,FestivalDressing,
  RoadGraph,buildingNear,roadDistance,routeDistance,closuresByDay,DETOUR_PLACES,trailCrossings,Traffic,Rng}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));

function route(graph,from,to){
  const distance=new Map([[from,0]]),queue=[from],allowed=new Map();
  for(const lane of graph.lanes)if(lane.routable&&!lane.closed){
    const options=allowed.get(lane.from)??[];
    options.push(lane.to);
    allowed.set(lane.from,options);
  }
  for(const node of queue){
    if(node===to)return distance.get(node);
    for(const next of allowed.get(node)??[])if(!distance.has(next)){
      distance.set(next,distance.get(node)+1);
      queue.push(next);
    }
  }
  return Infinity;
}

test('the six signed roads are real, closures detour direct routes, and story districts stay linked',()=>{
  const graph=new RoadGraph(),barriers=new DetourBarriers(graph,{setExtraObstacles(){}});
  for(const key of closuresByDay.sun)assert.ok(graph.lanes.some(lane=>`${lane.from}>${lane.to}`===key&&lane.routable),key);
  const links=[['258:166','-36:36'],['-36:36','587:559'],['-460:388','-710:388'],['36:166','36:103'],['587:559','175:-153'],['175:-153','258:166']];
  for(const [day,count] of [['fri',1],['sat',4],['sun',6]]){
    barriers.sync(day);
    assert.equal(graph.lanes.filter(lane=>lane.closed).length,count*2);
    assert.equal(barriers.boxes.filter(box=>box.kind==='road').length,count*2);
    for(const [from,to] of links)assert.ok(Number.isFinite(route(graph,from,to)),`${day}: ${from} to ${to}`);
    assert.equal(route(graph,'-36:36','36:36'),day==='fri'?1:3);
    assert.equal(route(graph,'36:36','175:36'),day==='sun'?3:1);
  }
  barriers.sync('sun',{suspended:true});
  assert.equal(graph.lanes.some(lane=>lane.closed),false);
  assert.equal(barriers.boxes.some(box=>box.kind==='road'),false);
  assert.equal(route(graph,'36:36','175:36'),1);
  for(const fixture of barriers.boxes)assert.ok(routeDistance(fixture.x,fixture.z)>33,'the retained props stay off contract routes');
  barriers.sync(null);
  assert.deepEqual(barriers.boxes,[]);
});

test('a closed lane is excluded from motor traffic, including cars already staged on it',()=>{
  const graph=new RoadGraph(),traffic=new Traffic(graph),random=new Rng(8);
  const lane=graph.lanes.find(lane=>lane.from==='-36:36'&&lane.to==='36:36');
  traffic.stage(0,lane,36);
  const car=traffic.cars[0],before={x:car.x,z:car.z};
  graph.setClosed(closuresByDay.sat);
  assert.equal(lane.reverse.closed,true);
  assert.equal(graph.nearest(0,36,random).lane.closed,false);
  assert.equal(graph.nearest(0,36,random,true).lane.closed,true,'walking routes keep the sidewalk');
  for(const incoming of graph.lanes.filter(candidate=>!candidate.closed&&candidate.through.some(next=>next.closed))){
    for(let turn=0;turn<20;turn++)assert.equal(graph.next(incoming,random,true).closed,false);
  }
  traffic.update(1/60,0,36,0);
  assert.ok(Math.hypot(car.x-before.x,car.z-before.z)>10);
  assert.equal(car.active,true);
});

test('Cedar fencing blocks the direct approach and leaves the documented shoulder clear',()=>{
  const graph=new RoadGraph(),physicsCalls=[];
  const barriers=new DetourBarriers(graph,{setExtraObstacles:boxes=>physicsCalls.push(boxes)});
  assert.equal(barriers.sync('sat',{trailClosed:true,cartClosed:true}),true);
  assert.equal(barriers.sync('sat',{trailClosed:true,cartClosed:true}),false);
  assert.equal(physicsCalls.length,1);
  const trail=barriers.boxes.find(b=>b.kind==='trail');
  assert.equal(trail.z,172);
  const direct=barriers.moveCircle(trail.x,175,trail.x,167,.31);
  assert.equal(direct.hit,true);
  assert.ok(direct.z>trail.z+.55);
  assert.equal(barriers.moveCircle(80,176,80,163,.31).hit,false);
  const cart=DETOUR_PLACES.lotCart;
  assert.equal(barriers.moveCircle(cart.x-4,cart.z,cart.x+4,cart.z,.31).hit,true);
  assert.equal(barriers.moveCircle(-619,374,-629,374,.31).hit,false);
  const exit=barriers.exitPoint(2,33);
  assert.ok(exit,'the parked starter car can move out of the Square closure');
  assert.equal(barriers.exitPoint(exit.x,exit.z),null);
  const road=barriers.boxes.find(b=>b.kind==='road'&&b.x===36&&b.z>0);
  assert.equal(barriers.castCircle(road.x,road.z-3,road.x,road.z+3,.31)<1,true);
  assert.equal(barriers.castCircle(road.x+6.7,road.z-3,road.x+6.7,road.z+3,.31),1,'the sidewalk stays walkable');
  barriers.sync('sat');
  assert.equal(barriers.castCircle(trail.x,175,trail.x,167,.31),1);
  assert.equal(barriers.castCircle(cart.x-4,cart.z,cart.x+4,cart.z,.31),1);
});

test('detour sites are walkable, and Cedar and Birch agree with the street and greenway',()=>{
  for(const [key,site] of Object.entries(DETOUR_PLACES))assert.equal(buildingNear(site.x,site.z),false,key);
  for(const key of ['cedar','birch']){
    const point=trailCrossings[key];
    assert.ok(Math.abs(point.x-72-.02777777778*(184-point.z))<.05,`${key} greenway alignment`);
    assert.ok(roadDistance(point.x,point.z)<0,`${key} street alignment`);
  }
});

test('festival rendering reuses actor batches and remains bounded when the town filled them first',()=>{
  const scene=new Scene(),models=new Models(scene,true),festival=new FestivalDressing(true);
  const barriers=new DetourBarriers(new RoadGraph(),{setExtraObstacles(){}});
  barriers.sync('sat',{trailClosed:true});
  const camera=new PerspectiveCamera(65,1.6,.1,300);
  const view=(x,z,tx,tz)=>{camera.position.set(x,8,z);camera.lookAt(tx,1,tz);camera.updateMatrixWorld(true);};
  const count=()=>scene.children.reduce((n,mesh)=>n+mesh.geometry.instanceCount,0);
  const frame={elapsed:14,barriers:barriers.boxes,objective:{x:6,z:18,yaw:0,variant:2}};
  const meshes=scene.children.slice();
  view(10,31,0,-1);
  models.begin();festival.draw(models,camera,null,frame);models.finish();
  assert.equal(count(),0);
  models.begin();festival.draw(models,camera,'sat',frame);models.finish();
  assert.ok(count()>100&&count()<=550);
  assert.deepEqual(scene.children,meshes);
  assert.equal(festival.nearFood(120,-109),true);
  assert.equal(festival.nearFood(0,50),false);
  view(900,900,940,920);
  models.begin();festival.draw(models,camera,'sat',frame);models.finish();
  assert.equal(count(),0);
  view(10,31,0,-1);
  models.begin();models.at(0,0,0,0);
  for(const shape of ['box','round','lamp']){
    for(let i=models.remaining(shape)-1;i>0;i--)models.part(shape,0,0,0,1,1,1,0xd9ceac);
  }
  assert.doesNotThrow(()=>festival.draw(models,camera,'sat',frame));
  models.finish();
});

test('Ultra festival actors and ornaments leave room for the companion and refined local lead',()=>{
  const scene=new Scene(),models=new Models(scene),festival=new FestivalDressing(false);
  const camera=new PerspectiveCamera(65,1.6,.1,300);
  camera.position.set(8,8,29);
  camera.lookAt(6,1,14);
  camera.updateMatrixWorld(true);
  const eye=camera.position;
  models.begin(eye,{eye,range:24,nearbyActors:6,regional:true,ultra:true});
  const heads=models.remaining('pedHead');
  const reserve=localActorRoundReserve+8;
  models.at(0,0,0,0);
  for(let i=models.remaining('round')-reserve-27;i>0;i--)models.part('round',0,0,0,1,1,1,0xd9ceac);
  festival.draw(models,camera,'fri',{
    elapsed:14,barriers:[],objective:{x:6,z:18,variant:4},escort:{x:6,z:15,variant:3},
  });
  assert.equal(models.remaining('pedHead'),heads-1,'only the objective has enough room for a sculpted head');
  assert.equal(models.remaining('round'),reserve,'the lower-cost escort consumes the last available round part');
  const companion=new Companion(campaignLeadLooks.samantha);
  companion.place({x:3,y:0,z:17,yaw:0});
  companion.draw(models);
  assert.ok(models.remaining('round')<reserve&&models.remaining('round')>=localActorRoundReserve);
  const player=new Player();
  player.x=6;player.z=18;player.clearLocomotion();
  player.draw(models);
  assert.equal(models.remaining('pedHead'),heads-2,'the local lead still draws its sculpted head');
  models.finish();
});

test('Rapier can remove a festival blocker without touching permanent walls',async()=>{
  const rig=await RemasterVehiclePhysics.boot({obstacles:[{x:20,z:10,w:8,d:.8}]});
  const controls={throttle:1,brake:0,steer:0,handbrake:false};
  function drive(x){
    const car=new Vehicle(0).place('Wagon',x,0,0);
    rig.mount(car);
    let impact=0;
    for(let tick=0;tick<215;tick++)impact=Math.max(impact,rig.step(1/60,controls).wall);
    rig.detach();
    return {z:car.z,impact};
  }
  try{
    rig.setExtraObstacles([{x:0,z:10,w:8,d:.8,height:1.15}]);
    const blocked=drive(0);
    assert.ok(blocked.z<10&&blocked.impact>1,JSON.stringify(blocked));
    rig.setExtraObstacles([]);
    assert.ok(drive(0).z>12,'opening the barricade restores the original drive');
    const permanent=drive(20);
    assert.ok(permanent.z<10&&permanent.impact>1,JSON.stringify(permanent));
  }finally{rig.dispose();}
});
