import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`
    export {default as RAPIER} from '@dimforge/rapier3d-compat';
    export {SolidWorld} from './src/world/solidWorld';
    export {buildReplicaAirfieldDetail,airsideBuildings} from './src/world/replicaAirfieldDetail';
    export {xnaApron,replicaAirfields,ReplicaAircraftFleet,buildXnaApron} from './src/world/replicaAirfields';
    export {AircraftCollision} from './src/systems/vehicleFlight';`,resolveDir:fileURLToPath(new URL('../',import.meta.url))},
  bundle:true,format:'esm',platform:'node',write:false,
});
const {RAPIER,SolidWorld,buildReplicaAirfieldDetail,airsideBuildings,xnaApron,replicaAirfields,ReplicaAircraftFleet,AircraftCollision,buildXnaApron}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
await RAPIER.init();

test('fictional XNA buildings and canopy are solid while the existing runway and stands remain clear',()=>{
  const solids=new SolidWorld();
  const {x,z,surfaceY}=xnaApron;
  const group=buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  assert.equal(group.children.length,5,'the original terminal and markings share five material batches');
  assert.ok(group.children.reduce((total,mesh)=>total+mesh.count,0)<950,'airport detail stays in the instanced triangle budget');
  assert.ok(group.getObjectByName('Airfield tinted glazing').count>60,'airside and landside glass are both represented');
  const layeredSurfaces=[...group.children,...buildXnaApron().children].map(mesh=>mesh.material).filter(material=>material.polygonOffset);
  assert.ok(layeredSurfaces.length>0);
  assert.ok(layeredSurfaces.every(material=>material.depthTest&&material.polygonOffsetFactor===0&&material.polygonOffsetUnits<0),
    'layered apron materials order surfaces without a slope bias that can mask aircraft');
  assert.ok(solids.counts.boxes>=12);
  assert.equal(solids.counts.driveable,0);
  const physics=new RAPIER.World({x:0,y:-9.81,z:0});
  try {
    solids.install(physics,()=>{});
    physics.step();
    const above=(px,pz)=>physics.castRay(new RAPIER.Ray({x:px,y:82,z:pz},{x:0,y:-1,z:0}),50,true);
    for(const bay of airsideBuildings)assert.ok(above(x+bay.x,z+bay.z));
    const pavilion=above(x+airsideBuildings[0].x,z+airsideBuildings[0].z);
    assert.ok(pavilion&&82-pavilion.timeOfImpact>surfaceY+9.9,'the raised terminal roof follows the solid pavilion');
    for(const [sx,sz] of replicaAirfields.find(field=>field.id==='xna').stands)assert.equal(above(sx,sz),null);
    for(const offset of [-185,-90,0,90,185])assert.equal(above(x+offset,z-39),null);
    assert.ok(above(x+43,z+68),'parked service vehicles have body contact');
    assert.ok(above(x+91,z+104),'the landside canopy has roof contact');
    for(const [tx,tz] of [[-132,-18],[-120,15],[-88,27],[-29,32],[6,37]])
      assert.equal(above(x+tx,z+tz),null,'the route from runway to stands remains clear');
  }finally {physics.free()}
});

test('the playable aircraft still spawn and can taxi clear of airport detail',()=>{
  const solids=new SolidWorld(),{x,z,surfaceY,bounds}=xnaApron;
  solids.boxAt(x,surfaceY-3,z,bounds.maxX-bounds.minX,6,bounds.maxZ-bounds.minZ,0,true);
  buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  const world=new RAPIER.World({x:0,y:-9.81,z:0}),support=new Set();
  try{
    solids.install(world,(collider,driveable)=>{if(driveable)support.add(collider.handle);});
    world.step();
    const planes=[],fleet=new ReplicaAircraftFleet(planes);
    const sweep=new AircraftCollision(world,collider=>support.has(collider.handle),()=>planes).sweep;
    fleet.refresh({loaded:(px,pz)=>px>=bounds.minX&&px<=bounds.maxX&&pz>=bounds.minZ&&pz<=bounds.maxZ,
      groundAt:()=>surfaceY,sweep});
    const ready=planes.filter(vehicle=>vehicle.active);
    assert.equal(ready.length,replicaAirfields.find(field=>field.id==='xna').stands.length);
    assert.ok(ready.every(vehicle=>vehicle.kind==='Plane'&&vehicle.bodyHeight<surfaceY+.1));
    for(const plane of ready){
      const {x,yaw,z,bodyHeight:y}=plane;
      const from={x,y,z,yaw,pitch:0,roll:0},to={...from,x:x+Math.sin(yaw)*6,z:z+Math.cos(yaw)*6};
      assert.equal(sweep(plane,from,to),null);
    }
  }finally{world.free();}
});
