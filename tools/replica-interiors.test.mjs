import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export {default as RAPIER} from '@dimforge/rapier3d-compat';
      export {Scene} from 'three';
      export {ReplicaInteriors, replicaRoomOrigin} from './src/world/replicaInteriors';
      export {replicaRoomTemplates, planReplicaRoom, poolDepth, poolHalfDepth, poolSurface, roomGround, stairLandingZ, stairRise} from './src/world/replicaRoomPlans';
      export {sampleWater} from './src/world/BentonvilleStream';
      export {replicaWaterBody} from './src/world/replicaWater';
      export {WorldMotion} from './src/world/worldMotion'`,
    resolveDir:fileURLToPath(new URL('../',import.meta.url)),
  },
  bundle:true,platform:'node',format:'esm',write:false,
});
const {RAPIER, Scene, ReplicaInteriors, replicaRoomOrigin: origin,
  replicaRoomTemplates, planReplicaRoom, poolDepth, poolHalfDepth,
  poolSurface, roomGround, stairLandingZ, stairRise, sampleWater, replicaWaterBody, WorldMotion} = await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
await RAPIER.init();

const navigationPath = new URL('../public/replica/v1/navigation/',import.meta.url);
const nav = readdirSync(navigationPath).filter(name=>name.endsWith('.json'))
  .map(name=>JSON.parse(readFileSync(new URL(name,navigationPath),'utf8')));
const entrances = new Map(nav.flatMap(tile=>tile.doors).map(door=>[door.id,door]));
const fixtures = new Map();
for (const door of entrances.values()) {
  for (const row of door.rooms) if (!fixtures.has(row[0])) fixtures.set(row[0],{door,row});
}
const outside = {x:8,z:-11,yaw:Math.PI/2};

test('all exported entrances resolve to original furnished room plans',()=>{
  assert.equal(entrances.size,19367);
  assert.deepEqual([...fixtures.keys()].sort(),Object.keys(replicaRoomTemplates).sort());
  for (const door of entrances.values()) {
    assert.ok(door.rooms.length>0);
    for (const pose of door.rooms) assert.ok(pose.slice(1).every(Number.isFinite));
  }
  for (const [kind,{door}] of fixtures) {
    const plan=planReplicaRoom(kind,door.id,door.id===17412);
    const furnishings=plan.boxes.filter(box=>box.solid&&box.y>0&&box.y<plan.height-.2);
    assert.ok(plan.boxes.length>18,kind);
    assert.ok(furnishings.length>4,kind);
    assert.ok(plan.signs.length>=1,kind);
    assert.ok(plan.boxes.some(box=>box.finish==='light'),kind);
  }
});

test('each room starts on safe footing and retires all previous scene objects on exit',()=>{
  const scene=new Scene(), interior=new ReplicaInteriors(scene);
  for (const [kind,{door,row}] of fixtures) {
    // Use the exported geometry and template, taken out of its building sequence.
    const pose=interior.open({...door,entry:row.slice(1,4),rooms:[row]},outside);
    assert.equal(interior.active.id,door.id);
    assert.equal(interior.label,replicaRoomTemplates[kind][3]);
    assert.ok(interior.canStand(pose.x,pose.z),kind);
    assert.equal(interior.interact(pose.x,pose.z)?.kind,'exit',kind);
    assert.equal(scene.children.length,1);
    const batches=scene.children[0].children.filter(node=>node.isInstancedMesh);
    assert.ok(batches.length<=6 && batches.length>=1,kind);
    assert.deepEqual(interior.close(),outside);
    assert.equal(interior.active,null);
    assert.equal(scene.children.length,0);
  }
});

test('ordinary schools have distinct palettes and every exported program can be reached',()=>{
  for (const [id,title] of [[10,'Bentonville High School'],[17412,'Bentonville West High School · Centerton']]) {
    const door=entrances.get(id), indoor=new ReplicaInteriors(new Scene());
    assert.equal(door.name,title);
    const expected=new Set(door.rooms.map((row,index)=>index));
    indoor.open(door,outside);
    for (let i=0;i<door.rooms.length;i++) {
      assert.ok(expected.delete(indoor.roomIndex),title+' repeated a previously visited room');
      if (i === door.rooms.length-1) break;
      const portal=indoor.portals.at(-1);
      assert.ok(indoor.canStand(portal.x,portal.z),indoor.label);
      assert.equal(indoor.prompt(portal.x,portal.z),portal.label);
      const transition=indoor.interact(portal.x,portal.z);
      assert.equal(transition?.kind,'room');
      assert.ok(indoor.canStand(transition.pose.x,transition.pose.z));
    }
    assert.equal(expected.size,0,title);
    indoor.close();
  }
  assert.notEqual(planReplicaRoom('classroom',10,false).accent,planReplicaRoom('classroom',17412,true).accent);
});

test('Rapier walls, furniture, ceilings and camera block movement',()=>{
  const interior=new ReplicaInteriors(new Scene()), {door,row}=fixtures.get('living');
  const pose=interior.open({...door,entry:row.slice(1,4),rooms:[row]},outside);
  assert.ok(interior.move(pose.x,pose.z,origin,origin-20).z>origin-2,'sofa blocks a long sweep');
  assert.ok(interior.move(pose.x,pose.z,origin+30,pose.z).x<origin+2.5,'room wall blocks a long sweep');
  assert.ok(interior.cameraFraction(origin,1.5,origin,origin,1.5,origin-30)<.12);
  const jump=interior.move(pose.x,pose.z,pose.x,pose.z,3,0);
  assert.ok(jump.hitHead);
  assert.ok(jump.jumpHeight<1.1);
  interior.close();
});

test('walkable stair hall gains a full floor and transitions from its upper landing',()=>{
  const interior=new ReplicaInteriors(new Scene()),{door,row}=fixtures.get('stairs');
  const floor=row[2];
  const pose=interior.open({...door,entry:row.slice(1,4),rooms:[row,['loft',row[1],floor+stairRise,row[3],row[4]]]},outside);
  assert.ok(roomGround('stairs',0,2.6)===0);
  assert.ok(roomGround('stairs',0,stairLandingZ())===stairRise);
  let point=pose;
  for(let i=0;i<80;i++) point=interior.move(point.x,point.z,origin,Math.max(origin+stairLandingZ(),point.z-.081));
  assert.ok(interior.groundAt(point.x,point.z)>3.02);
  const upper=interior.interact(point.x,point.z);
  assert.equal(upper?.kind,'room');
  assert.equal(interior.label,'Loft');
  assert.ok(interior.canStand(upper.pose.x,upper.pose.z));
  interior.close();
});

test('the community center pool maps to the exported indoor water with a physical deck and ladders',()=>{
  const indoor=new ReplicaInteriors(new Scene());
  const door=entrances.get(17339);
  indoor.open(door,outside);
  const aquatics=indoor.portals.at(-1);
  assert.equal(aquatics.label,'Aquatics');
  assert.equal(indoor.interact(aquatics.x,aquatics.z)?.kind,'room');
  const source=indoor.poolAt(origin,origin);
  assert.equal(source.buildingId,door.id);
  const surfaces=nav.flatMap(tile=>tile.water).filter(surface=>surface.interior===source.buildingId);
  const stream={waterAt:(x,z,id)=>surfaces.filter(surface=>surface.interior===id).map(surface=>sampleWater(surface,x,z)).find(Boolean)};
  const water=stream.waterAt(source.x,source.z,source.buildingId);
  assert.ok(water);
  const basinCorner=replicaWaterBody(stream,indoor,origin+8.15,origin+11.18,(x,z)=>indoor.canStand(x,z));
  assert.equal(basinCorner?.room,'replica');
  assert.equal(basinCorner.ladders.length,4);
  assert.equal(basinCorner.shape.kind,'rect');
  assert.ok(Math.abs(water.surface+source.offsetY-poolSurface)<.0004);
  assert.equal(indoor.groundAt(origin,origin),poolSurface-poolDepth);
  assert.equal(indoor.groundAt(origin,origin+poolHalfDepth+.7),0);
  assert.ok(indoor.swimFraction(origin,-1,origin,origin,-1,origin+30)<.42);
  for (const {exit,rungs} of indoor.poolBody.ladders) {
    assert.ok(indoor.canStand(exit.x,exit.z));
    assert.ok(indoor.poolAt(rungs.x,rungs.z));
    assert.equal(indoor.poolAt(exit.x,exit.z),undefined);
  }
  indoor.close();
});

test('every exported room-and-neighbor layout has unobstructed transition spots',()=>{
  const checked = new Set();
  const scene = new Scene(), interior = new ReplicaInteriors(scene);
  const failures = [];
  for (const door of entrances.values()) {
    for (let i=0;i<door.rooms.length;i++) {
      const row=door.rooms[i];
      const key=[row[0],i>0,i<door.rooms.length-1].join(':');
      if (checked.has(key)) continue;
      checked.add(key);
      const [kind,x,y,z,yaw]=row;
      const floor=kind==='stairs' ? y : door.entry[1];
      const below=['living',x,floor,z,yaw];
      const above=['loft',x,kind==='stairs'?floor+stairRise:y,z,yaw];
      interior.open({...door,entry:[x,floor,z],rooms:[...(i>0?[below]:[]),row,...(i<door.rooms.length-1?[above]:[])]},outside);
      if (i>0) {
        const {x,z}=interior.portals.at(-1);
        if (!interior.interact(x,z)) failures.push([key,'approach',interior.label]);
      }
      for(const portal of interior.portals) {
        if (!interior.canStand(portal.x,portal.z) || interior.prompt(portal.x,portal.z)!==portal.label)
          failures.push([key,portal.label]);
      }
      interior.close();
    }
  }
  assert.deepEqual(failures,[]);
});

test('sports, classrooms, the aquatics deck and exhibitions expose positive activity stations only',()=>{
  const indoor=new ReplicaInteriors(new Scene());
  for(const [kind,id] of [['gym','hoops'],['court','hoops'],['classroom','study'],['reading','read'],
    ['pool','board'],['welcome','board'],['gallery','read'],['discovery','tinker']]){
    const {door,row}=fixtures.get(kind);
    const entry=indoor.open({...door,entry:row.slice(1,4),rooms:[row]},outside);
    assert.equal(indoor.activityAt(entry.x,entry.z),undefined);
    const marker=indoor.activity;
    assert.ok(indoor.canStand(marker.x,marker.z),kind);
    assert.equal(indoor.activityAt(marker.x,marker.z)?.id,id);
    assert.ok(indoor.activityAt(marker.x,marker.z)?.prompt);
    assert.equal(indoor.activityAt(marker.x+2,marker.z+2),undefined);
    indoor.close();
    assert.equal(indoor.activityAt(marker.x,marker.z),undefined);
  }
});


test('a swimmer-only terrain filter retains bridge, pier and walking collisions',()=>{
  const world=new RAPIER.World({x:0,y:0,z:0});
  try {
    const film=world.createCollider(RAPIER.ColliderDesc.cuboid(5,.10,5).setTranslation(0,-.12,0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(.25,1.5,.40).setTranslation(1.3,-.9,0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(2,.16,1.5).setTranslation(0,1.4,-2.4));
    world.step();
    const motion=new WorldMotion(world), keepSolid=collider=>collider.handle!==film.handle;
    assert.ok(motion.swimFraction(0,.3,0,0,-1,0,[])<.3);
    assert.equal(motion.swimFraction(0,.3,0,0,-1,0,[],keepSolid),1);
    assert.ok(motion.swimFraction(0,-.7,0,3,-.7,0,[],keepSolid)<.5,'pier remains solid');
    assert.ok(motion.cameraFraction(0,1.4,0,0,1.4,-4,[],null,undefined,keepSolid)<.5,'bridge stays solid');
    assert.ok(motion.moveActor(0,.3,0,0,-2,0).y>-.04,'walker still collides with the terrain');
  } finally {world.free();}
});
