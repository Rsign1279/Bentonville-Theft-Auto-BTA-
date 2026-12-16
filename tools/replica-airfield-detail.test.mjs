import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`
    export {default as RAPIER} from '@dimforge/rapier3d-compat';
    export {SolidWorld} from './src/world/solidWorld';
    export {buildReplicaAirfieldDetail,airsideBuildings,xnaServiceVehicles} from './src/world/replicaAirfieldDetail';
    export {ReplicaApronParking} from './src/world/replicaApronParking';
    export {Group,Matrix4} from 'three';
    export {xnaApron,replicaAirfields,ReplicaAircraftFleet,buildXnaApron} from './src/world/replicaAirfields';
    export {setReplicaNightLighting} from './src/world/replicaLighting';
    export {xnaReserveStands} from './src/entities/aircraftIdentity';
    export {AircraftCollision,VehicleFlight} from './src/systems/vehicleFlight';`,resolveDir:fileURLToPath(new URL('../',import.meta.url))},
  bundle:true,format:'esm',platform:'node',write:false,
});
const {RAPIER,Group,Matrix4,SolidWorld,buildReplicaAirfieldDetail,airsideBuildings,xnaServiceVehicles,ReplicaApronParking,
  xnaApron,replicaAirfields,ReplicaAircraftFleet,AircraftCollision,VehicleFlight,buildXnaApron,xnaReserveStands,setReplicaNightLighting}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
await RAPIER.init();

test('the eight original road-service trucks become claimable Pickups with one collider each',()=>{
  const {x,z,surfaceY:y}=xnaApron,solids=new SolidWorld();
  buildReplicaAirfieldDetail(solids,x,y,z,true);
  const world=new RAPIER.World({x:0,y:0,z:0});
  try{
    solids.install(world,()=>{});
    world.step();
    const hits=(a,b)=>world.castRay(new RAPIER.Ray({x:a,y:y+4,z:b},{x:0,y:-1,z:0}),4,true);
    const stands=xnaServiceVehicles(x,y,z);
    assert.equal(stands.length,8);
    assert.equal(new Set(stands.map(stand=>stand.id)).size,8);
    assert.ok(stands.every(stand=>stand.model==='Pickup'&&!hits(stand.x,stand.z)),'promoted stands have no baked road hull');
    assert.ok(hits(x+29,z+68),'fixed support equipment still has its original collider');
    const root=new Group(),colliders=new Set();
    const parking=new ReplicaApronParking(root,{
      addStreetFixture(size,position){const fixed={size,position};colliders.add(fixed);return fixed;},
      removeStreetFixture(fixed){assert.ok(colliders.delete(fixed));},
      refreshStreetFixtures(){},
    });
    parking.setParkedRemoved(new Set());
    assert.equal(colliders.size,0,'The distant apron adds no fixtures to downtown physics');
    parking.focus(x,z);
    assert.equal(colliders.size,8);
    const truck=stands[0];
    assert.deepEqual(parking.nearbyParked(truck.x,truck.y,truck.z,9),truck);
    assert.equal(truck.color,0xe2d8b0);
    parking.setParkedRemoved(new Set([truck.id]));
    assert.equal(colliders.size,7);
    assert.equal(parking.findParked(truck.id),undefined);
    parking.focus(400,-700);
    assert.equal(colliders.size,0,'Leaving the airfield releases its collision fixtures');
    parking.focus(x,z);
    assert.equal(colliders.size,7,'Approaching again keeps the stolen stand empty');
    parking.setParkedRemoved(new Set());
    assert.deepEqual(parking.findParked(truck.id),truck);
    assert.equal(colliders.size,8);
  }finally{world.free();}
});

test('fictional XNA buildings and canopy are solid while the existing runway and stands remain clear',()=>{
  const solids=new SolidWorld();
  const {x,z,surfaceY}=xnaApron;
  const group=buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  assert.equal(group.children.length,5,'the original terminal and markings share five material batches');
  const instances=group.children.reduce((total,mesh)=>total+mesh.count,0);
  assert.ok(instances<950,`airport detail stays in the instanced triangle budget (${instances} parts)`);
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

test('hangar doors are recessed with one or two bays inside the original collision footprint',()=>{
  const {x,z,surfaceY}=xnaApron,solids=new SolidWorld();
  const group=buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  const metal=group.getObjectByName('Airfield metal and roof equipment');
  const glazing=group.getObjectByName('Airfield tinted glazing');
  const matrix=new Matrix4();
  const instances=(mesh)=>Array.from({length:mesh.count},(_,index)=>{
    mesh.getMatrixAt(index,matrix);
    const m=matrix.elements;
    return {width:m[0],height:m[5],thickness:m[10],px:m[12],py:m[13],pz:m[14]};
  });
  const panels=instances(metal), panes=instances(glazing);
  const world=new RAPIER.World({x:0,y:0,z:0});
  try{
    solids.install(world,()=>{});
    world.step();
    for(const [offset,centerZ,width,depth,height,doorCount] of [
      [154,68,31,25,8.3,1],[194,72,28,24,7.3,2],[165,-83,32,22,5.5,1],
      [116,-102,31,22,7.28,1],[202,-98,36,29,7.28,2],
    ]){
      const px=x+offset, face=z+centerZ+depth*.5;
      const doors=panels.filter(part=>Math.abs(part.px-px)<width*.5&&
        face-part.pz>.40&&face-part.pz<.56&&part.height>height*.65&&part.thickness<.21&&part.width>5);
      assert.equal(doors.length,doorCount,`hangar ${offset} has the intended sectional door layout`);
      assert.ok(panes.some(part=>Math.abs(part.px-px)<width*.5&&Math.abs(part.pz-z-centerZ)<depth*.5&&
        part.py>surfaceY+height+.4),'each roof has separate daylight glazing');
      const wall=world.castRay(new RAPIER.Ray({x:px,y:surfaceY+2,z:face+3},{x:0,y:0,z:-1}),4,true);
      assert.ok(wall&&Math.abs(wall.timeOfImpact-3)<.01,'closed hangar retains its outward collision face');
    }
  }finally{world.free();}
});

test('XNA roof profiles are distinct and close their full hangar volumes to aircraft',()=>{
  const {x,z,surfaceY}=xnaApron,solids=new SolidWorld();
  buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  assert.equal(solids.counts.meshes,1,'roof closures are batched into one collider');
  const world=new RAPIER.World({x:0,y:0,z:0});
  try{
    solids.install(world,()=>{});
    world.step();
    const roof=(offset,center,depth,fraction)=>{
      const hit=world.castRay(new RAPIER.Ray({x:x+offset,y:surfaceY+20,z:z+center+depth*fraction},
        {x:0,y:-1,z:0}),19,true);
      assert.ok(hit,'each roof panel retains aircraft collision');
      return 20-hit.timeOfImpact;
    };
    const monitor=roof(154,68,25,0);
    assert.ok(Math.abs(monitor-roof(154,68,25,.10))<.02,'daylight monitor has a raised flat roof');
    assert.ok(monitor-roof(154,68,25,.18)>1.8,'the roof steps down beside the clerestory');
    assert.ok(roof(194,72,24,-.05)-roof(194,72,24,.05)>2,'the twin shed has a real roof break');
    const arch=[-.45,-.30,-.15,0,.20,.40].map(p=>roof(116,-102,22,p));
    assert.ok(arch[1]-arch[0]>arch[3]-arch[2]&&arch[3]>arch[4]&&arch[4]>arch[5],
      'the barrel gains height more slowly near its crown and slopes toward both eaves');
    assert.ok(roof(202,-98,29,.07)-roof(202,-98,29,-.20)>1.7,'the gable has a taller offset ridge');
    const gable=world.castRay(new RAPIER.Ray({x:x+154-15.5-3,y:surfaceY+10.4,z:z+68},
      {x:1,y:0,z:0}),4,true);
    assert.ok(gable&&Math.abs(gable.timeOfImpact-3)<.015,'the raised monitor has a closed side above the old shell');
  }finally{world.free();}
});

test('XNA filters distant edge paint and uses the shared night signal for the original fixtures',()=>{
  const apron=buildXnaApron();
  assert.equal(apron.children.length,6);
  const edgeLights=apron.children.find(({material})=>material.name==='XNA runway edge lights');
  assert.equal(edgeLights.count,38);
  const runway=apron.children.find(({material})=>material.customProgramCacheKey().endsWith(':runway asphalt'));
  const makeShader=({material})=>{
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <project_vertex>',
      fragmentShader:'#include <common>\n#include <color_fragment>\n#include <map_fragment>\n#include <emissivemap_fragment>'};
    material.onBeforeCompile(shader);
    return shader;
  };
  assert.match(makeShader(runway).fragmentShader,/paintWidth\/\(2\.0\*halfPixel\)/);
  const lampShader=makeShader(edgeLights);
  assert.match(lampShader.fragmentShader,/mix\(\.036,1\.0,xnaRunwayNight\)/);
  try{
    setReplicaNightLighting(0);
    assert.equal(lampShader.uniforms.xnaRunwayNight.value,0);
    setReplicaNightLighting(1);
    assert.equal(lampShader.uniforms.xnaRunwayNight.value,1);
  }finally{setReplicaNightLighting(0);}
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

test('XNA reserve airframes keep stand, paint and identity through theft and takeoff',()=>{
  const solids=new SolidWorld(),{x,z,surfaceY,bounds}=xnaApron;
  solids.boxAt(x,surfaceY-3,z,bounds.maxX-bounds.minX,6,bounds.maxZ-bounds.minZ,0,true);
  buildReplicaAirfieldDetail(solids,x,surfaceY,z);
  const world=new RAPIER.World({x:0,y:-9.81,z:0}),support=new Set();
  try{
    solids.install(world,(collider,driveable)=>{if(driveable)support.add(collider.handle);});
    world.step();
    const planes=[],fleet=new ReplicaAircraftFleet(planes);
    const sweep=new AircraftCollision(world,collider=>support.has(collider.handle),()=>planes).sweep;
    const field={loaded:(px,pz)=>px>=bounds.minX&&px<=bounds.maxX&&pz>=bounds.minZ&&pz<=bounds.maxZ,
      groundAt:()=>surfaceY,sweep};
    assert.ok(fleet.suppress(2012),'a replica claim can suppress an unloaded stand');
    fleet.refresh(field);
    for(const {id,x:px,z:pz,yaw,color} of xnaReserveStands.slice(0,2)){
      const vehicle=fleet.find(id);
      assert.equal(vehicle.active,true);
      assert.deepEqual([vehicle.x,vehicle.z,vehicle.yaw,vehicle.color],[x+px,z+pz,yaw,color]);
    }
    assert.equal(fleet.find(2012).active,false,'a remote aircraft does not respawn at its original stand');
    const pilot=fleet.find(2011),start=pilot.z;
    assert.ok(pilot.traffic&&pilot.streetOccupants===1);
    for(let i=0;i<110;i++)fleet.taxi(1/60,field,pilot);
    assert.ok(pilot.z<start-.7&&pilot.speed>1,'the resident pilot can taxi at a stealable pace');
    const reserved=pilot.z;
    for(let i=0;i<30;i++)fleet.taxi(1/60,field,pilot,v=>v===pilot);
    assert.equal(pilot.z,reserved,'boarding choreography halts the pilot taxi');
    const plane=fleet.find(2010),flight=new VehicleFlight();
    plane.occupied=plane.takenFromStreet=true;
    for(let i=0;i<125;i++)flight.step(1/60,plane,{throttle:1,brake:0,steer:0,climb:true,descend:false},field);
    assert.ok(plane.airborne&&plane.bodyHeight>surfaceY+8,'the converted twin leaves its own stand under flight controls');
    const moved=[plane.x,plane.z];
    fleet.refresh(field);
    assert.deepEqual([plane.x,plane.z],moved);
    assert.equal(planes.filter(vehicle=>vehicle.id===plane.id).length,1);
    assert.equal(plane.color,xnaReserveStands[0].color);
  }finally{world.free();}
});
