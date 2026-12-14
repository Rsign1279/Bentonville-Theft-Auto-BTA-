import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import {build} from 'esbuild';
import {Scene} from 'three';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export * from './src/systems/arcadeGear';
    export * from './src/systems/regionalTraining';
    export * from './src/world/replicaPractice';
    export * from './src/world/regionalTrainingView';
    export {decodeCollision,sampleWater} from './src/world/BentonvilleStream';
    export {ReplicaSafeAreas} from './src/world/replicaSafeAreas';
    export {WorldMotion} from './src/world/worldMotion';`,resolveDir:new URL('..',import.meta.url).pathname},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'shared-dependencies',setup(bundler){
    bundler.onResolve({filter:/^(?:three|@dimforge\/rapier3d-compat)$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {ArcadeGear,gearSite,gearStations,gearSaveKey,practiceStation,practiceTargets,RegionalTraining,
  regionalTrainingSite,RegionalTrainingView,REPLICA_GEAR_SITE,REPLICA_TRAINING_SITE,
  decodeCollision,sampleWater,ReplicaSafeAreas,WorldMotion}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const replicaPoint=point=>({x:point.x+REPLICA_GEAR_SITE.x-gearSite.x,z:point.z+REPLICA_GEAR_SITE.z-gearSite.z});
const actor=point=>({...point,yaw:0,onFoot:true,quiet:true,aiming:false});

test('replica Fresh Paint uses native boards, effects and a separate inventory slot',()=>{
  const data=new Map();
  const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  const credits=[];
  const scene=new Scene();
  const gear=new ArcadeGear(scene,{site:REPLICA_GEAR_SITE,saveKey:'replica-practice',storage,cash:amount=>credits.push(amount)});
  assert.equal(gear.prompt(gearStations.tagger),'');
  assert.equal(gear.interact(replicaPoint(gearStations.tagger)).item,'tagger');
  assert.equal(gear.interact(replicaPoint(gearStations.pulse)).item,'pulse');
  assert.equal(gear.interact(replicaPoint(practiceStation)).kind,'start');
  for(const point of practiceTargets)assert.equal(gear.interact(replicaPoint(point)).kind,'tag');
  assert.equal(gear.snapshot().practice.cleared,true);
  assert.equal(credits.length,1);
  assert.ok(data.has('replica-practice'));
  assert.equal(data.has(gearSaveKey),false);
  assert.equal(gear.root.position.y,REPLICA_GEAR_SITE.y);
});

test('replica training rovers move and remain playable around the native site',()=>{
  const payments=[];
  const training=new RegionalTraining({reward:amount=>payments.push(amount)},REPLICA_TRAINING_SITE);
  assert.equal(training.view(actor(regionalTrainingSite)).prompt,'');
  assert.equal(training.interact(actor(REPLICA_TRAINING_SITE)).kind,'start');
  const view=new RegionalTrainingView(new Scene(),()=>46);
  view.update({position:regionalTrainingSite},training,true);
  assert.equal(view.root.visible,false);
  view.update({position:REPLICA_TRAINING_SITE},training,true);
  assert.equal(view.root.visible,true);
  for(const name of ['Fern','Juniper','Clover','Circuit']){
    const target=training.targets.find(item=>item.name===name);
    assert.ok(Math.hypot(target.x-REPLICA_TRAINING_SITE.x,target.z-REPLICA_TRAINING_SITE.z)<25);
    assert.equal(training.interact(actor(target)).kind,name==='Circuit'?'complete':'tag');
  }
  assert.deepEqual(payments,[115]);
});

const archive=new URL('../public/replica/v1/',import.meta.url);
const manifestURL=new URL('manifest.json',archive);

test('both practice clearings provide safe ground and clear player approaches in the pinned collision tile',
  {skip:!existsSync(manifestURL)&&'stage the pinned replica package for collision checks'},async()=>{
    const manifest=JSON.parse(await readFile(manifestURL,'utf8'));
    const tile=manifest.tiles.find(tile=>tile.id==='0_-1');
    const nav=JSON.parse(await readFile(new URL(tile.data,archive),'utf8'));
    const bytes=await readFile(new URL(tile.collision,archive));
    const meshes=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),tile.ranges);
    await RAPIER.init();
    const world=new RAPIER.World({x:0,y:-9.81,z:0});
    try{
      const supports=new Set();
      for(const [kind,{points,faces}] of meshes){
        const collider=world.createCollider(RAPIER.ColliderDesc.trimesh(points,faces));
        if(kind==='terrain'||kind==='roads')supports.add(collider.handle);
      }
      world.step();
      const motion=new WorldMotion(world);
      const safe=new ReplicaSafeAreas({manifest,waterAt:(x,z)=>nav.water.some(shape=>sampleWater(shape,x,z))});
      function available({x,z}){
        assert.ok(safe.streetAllowed(x,z),`Practice coordinates ${x}, ${z} overlap a protected area`);
        const ray=new RAPIER.Ray({x,y:85,z},{x:0,y:-1,z:0});
        const hit=world.castRay(ray,100,false,undefined,undefined,undefined,undefined,c=>supports.has(c.handle));
        assert.ok(hit,`Missing support at ${x}, ${z}`);
        const y=85-hit.timeOfImpact;
        assert.ok(motion.canStand(x,y,z),`Obstructed practice coordinates ${x}, ${z}`);
        return y;
      }
      const points=[...Object.values(gearStations),practiceStation,...practiceTargets].map(replicaPoint);
      for(const point of points)assert.ok(Math.abs(available(point)-REPLICA_GEAR_SITE.y)<.14);
      const training=new RegionalTraining({},REPLICA_TRAINING_SITE);
      assert.equal(training.interact(actor(REPLICA_TRAINING_SITE)).kind,'start');
      available(REPLICA_TRAINING_SITE);
      for(let time=0;time<20;time+=.16){
        training.update(.16,actor(REPLICA_TRAINING_SITE));
        training.targets.forEach(available);
        training.cover.forEach(available);
      }
      for(const [walk,along,site] of [[4821,.8,REPLICA_GEAR_SITE],[12180,.8,REPLICA_TRAINING_SITE]]){
        const {a,b}=nav.sidewalks.find(item=>item.id===walk);
        const x=a[0]+(b[0]-a[0])*along,z=a[1]+(b[1]-a[1])*along;
        const steps=Math.ceil(Math.hypot(site.x-x,site.z-z)*2);
        let lastFloor;
        for(let step=0;step<=steps;step++){
          const offset=step/steps;
          const floor=available({x:x+(site.x-x)*offset,z:z+(site.z-z)*offset});
          if(lastFloor!==undefined)assert.ok(Math.abs(floor-lastFloor)<.28,'walkable rise along approach');
          lastFloor=floor;
        }
      }
    }finally{world.free()}
  });
