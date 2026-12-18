import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {PerspectiveCamera,Scene} from 'three';
import {readFileSync} from 'node:fs';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export * from './src/world/regionalCrowds';
    export * from './src/world/replicaSidewalkWalkers';
    export {Models} from './src/entities/models';
    export {buildingNear,roadDistance,views} from './src/world/mapData';`,
    resolveDir:new URL('..',import.meta.url).pathname},
  bundle:true,write:false,format:'esm',platform:'node',
});
const {RegionalCrowds,crowdLocations,Models,buildingNear,roadDistance,views,replicaWalkerRoutes,sidewalkWalkerPose}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function camera(eye,aim){
  const cam=new PerspectiveCamera(59,16/9,.07,2400);
  cam.position.set(...eye);
  cam.lookAt(...aim);
  cam.updateMatrixWorld(true);
  return cam;
}

function sample(crowd,cam,time,hour=14,wet=0,outdoor=true){
  const roots=[];
  const body=[];
  const models={
    at(...part){roots.push(part);},
    part(...part){body.push(part);},
    segment(...part){body.push(part);},
  };
  crowd.draw(models,cam,time,hour,wet,outdoor);
  return {roots,body,stats:{...crowd.stats}};
}

test('crowds avoid downtown, museum, active pursuit and indoor reference frames',()=>{
  const crowd=new RegionalCrowds(()=>0);
  const far=Object.values(views).concat([
    {eye:[-113,4.3,-156.5],look:[-147,9.5,-142]},
    {eye:[-148,3.5,39],look:[-172,4.65,30]},
    {eye:[14,3,33],look:[0,1,33]},
    {eye:[6380,2.25,6199],look:[6380,2.6,6184.1]},
  ]);
  for(const {eye,look} of far){
    assert.deepEqual(sample(crowd,camera(eye,look),14),{roots:[],body:[],stats:{visible:0,detailed:0}});
  }
  assert.equal(sample(crowd,camera([103,5,-294],[103,1,-315]),8,14,0,false).stats.visible,0);
});

test('regional groups are scheduled, frustum-culled and deterministic after a camera cut',()=>{
  const crowd=new RegionalCrowds(()=>0);
  const [camp]=crowdLocations;
  const forward=camera([camp.x,6,camp.z-43],[camp.x,1,camp.z]);
  const away=camera([camp.x,6,camp.z-43],[camp.x,4,camp.z-130]);
  const first=sample(crowd,forward,18,14,.77);
  assert.ok(first.stats.visible>2);
  assert.equal(sample(crowd,away,18).stats.visible,0);
  assert.equal(sample(crowd,forward,18,3).stats.visible,0);
  assert.deepEqual(sample(crowd,forward,18,14,.77),first);
  assert.notDeepEqual(sample(crowd,forward,19,14,.77).body,first.body);
});

test('visitors remain outside building footprints and motor traffic across whole routes',()=>{
  const crowd=new RegionalCrowds(()=>0);
  for(const spot of crowdLocations){
    let sampleCount=0;
    for (const approach of [-1,1]){
      const cam=camera([spot.x,8,spot.z+approach*37],[spot.x,1,spot.z]);
      for(let time=0;time<220;time+=1.25){
        const {roots}=sample(crowd,cam,time);
        for(const [x,,z] of roots){
          sampleCount++;
          assert.equal(buildingNear(x,z,.42),false,`${spot.name} visitor inside a building at ${x}, ${z}`);
          if(spot.name!=='Coler trailhead')assert.ok(roadDistance(x,z)>.12,`${spot.name} visitor in a lane`);
        }
      }
    }
    assert.ok(sampleCount>1000);
  }
});

test('existing instancing handles regional crowds within two actor batches',()=>{
  const scene=new Scene();
  const models=new Models(scene,true);
  const crowd=new RegionalCrowds(()=>0);
  const count=scene.children.length;
  const cam=camera([434,2.5,544],[437,1.2,532]);
  models.begin(cam.position);
  crowd.draw(models,cam,17,15,0,true);
  models.finish();
  const active=scene.children.filter(mesh=>mesh.visible);
  assert.ok(crowd.stats.visible>=3&&crowd.stats.detailed>=3);
  assert.equal(scene.children.length,count);
  assert.equal(active.length,2);
  assert.ok(active.reduce((n,mesh)=>n+mesh.geometry.instanceCount,0)<=100);
  assert.ok(active.every(mesh=>!mesh.castShadow));
});

test('near replica visitors keep fitted limbs, hair and shoes when skinned rigs are unavailable',()=>{
  const scene=new Scene(),models=new Models(scene,true,true);
  const crowd=new RegionalCrowds(()=>0,true);
  const cam=camera([104,2.1,-279],[97,1.15,-286]);
  models.begin(cam.position,{eye:cam.position,range:8,nearbyActors:2,compact:true,regional:true,replicaDetail:true});
  crowd.draw(models,cam,17,15,0,true);
  models.finish();
  assert.ok(crowd.stats.detailed>=2);
  for(const shape of ['hair','limb','shoe'])
    assert.ok(scene.getObjectByName(`Street pedestrian ${shape}`).geometry.instanceCount>0,shape);
});

test('the detailed museum garden walker follows the exported pedestrian path',()=>{
  const path=JSON.parse(readFileSync(new URL('../public/replica/v1/navigation/0_-2.json',import.meta.url),'utf8'))
    .sidewalks.find(path=>path.id===15484);
  const crowd=new RegionalCrowds(()=>7.5,true);
  const cam=camera([1032.4,8.98,-2161],[1052,15,-2120]);
  const samples=[];
  const models={replicaActorDetail:true,skinned:{drawPed(_person,pose){
    if(pose.key==='replica-crowd:Museum garden path:0')samples.push({...pose});
    return true;
  }}};
  for(let second=0;second<25;second++)crowd.draw(models,cam,second,16.7,0,true);
  assert.equal(samples.length,25);
  const [x,z]=path.a,dx=path.b[0]-x,dz=path.b[1]-z;
  for(const pose of samples){
    const u=((pose.x-x)*dx+(pose.z-z)*dz)/(dx*dx+dz*dz);
    assert.ok(u>0&&u<1&&Math.hypot(pose.x-(x+dx*u),pose.z-(z+dz*u))<.015);
    assert.equal(pose.y,7.5);
  }
  models.replicaActorDetail=false;
  crowd.draw(models,cam,0,16.7,0,true);
  assert.equal(samples.length,25,'the same path on Low creates no crowd instances');
});

test('the museum garden walker keeps a body when the skinned slots are occupied',()=>{
  const crowd=new RegionalCrowds(()=>7.5,true);
  const cam=camera([1032.4,8.98,-2161],[1052,15,-2120]);
  const scene=new Scene(),models=new Models(scene,true,true);
  models.skinned={drawPed:()=>false};
  models.begin(cam.position,{eye:cam.position,range:8,nearbyActors:2,compact:true,regional:true,replicaDetail:true});
  crowd.draw(models,cam,9,16.7,0,true);
  models.finish();
  assert.equal(crowd.stats.visible,1);
  assert.equal(scene.getObjectByName('Street pedestrian hair').geometry.instanceCount,1);
});

test('the Northwest J resident uses the approach to the surveyed porch at detailed presets',()=>{
  const nav=JSON.parse(readFileSync(new URL('../public/replica/v1/navigation/-1_-1.json',import.meta.url),'utf8'));
  const porch=nav.doors.find(door=>door.id===1265);
  const lane=nav.roads.find(road=>road.id===5823);
  const crowd=new RegionalCrowds(()=>33.42,true);
  const cam=camera([-803,35.25,-1225.4],[-789,35.75,-1232]);
  const samples=[];
  const models={replicaActorDetail:true,skinned:{drawPed(_person,pose){
    if(pose.key==='replica-crowd:Northwest J sidewalks:3')samples.push({...pose});
    return true;
  }}};
  for(let second=0;second<25;second++)crowd.draw(models,cam,second,15.35,0,true);
  assert.equal(samples.length,25);
  assert.ok(Math.max(...samples.map(pose=>pose.x))-Math.min(...samples.map(pose=>pose.x))>4.8);
  const dx=lane.b[0]-lane.a[0],dz=lane.b[1]-lane.a[1];
  for(const pose of samples){
    const clearance=((pose.x-lane.a[0])*(-dz)+(pose.z-lane.a[1])*dx)/Math.hypot(dx,dz);
    assert.ok(clearance>lane.width*.5+.75,'the walk stays beyond the curb');
    assert.ok(porch.point[0]-pose.x>3);
    assert.ok(Math.abs(porch.point[2]-pose.z)<.45);
    assert.equal(pose.y,33.42);
  }
  models.replicaActorDetail=false;
  crowd.draw(models,cam,0,15.35,0,true);
  assert.equal(samples.length,25,'Auto Low skips the detailed resident');
});

test('Terry Block visitors keep to the mapped sidewalk and the detailed replica crowd budget',()=>{
  const path=JSON.parse(readFileSync(new URL('../public/replica/v1/navigation/0_-1.json',import.meta.url),'utf8'))
    .sidewalks.find(path=>path.id===12353);
  const crowd=new RegionalCrowds(()=>45,true);
  const cam=camera([579,47.35,-939.8],[553,49.4,-944.9]);
  const visitors=[];
  const models={replicaActorDetail:true,skinned:{drawPed(_person,pose){
    if(pose.key?.startsWith('replica-crowd:Terry Block corner:'))visitors.push({...pose});
    return true;
  }}};
  crowd.draw(models,cam,5,17.3,0,true);
  assert.equal(visitors.length,2);
  const [x,z]=path.a,dx=path.b[0]-x,dz=path.b[1]-z;
  for(const visitor of visitors){
    const u=((visitor.x-x)*dx+(visitor.z-z)*dz)/(dx*dx+dz*dz);
    assert.ok(u>0&&u<1&&Math.hypot(visitor.x-x-dx*u,visitor.z-z-dz*u)<.015);
  }
  assert.ok(Math.hypot(visitors[0].x-visitors[1].x,visitors[0].z-visitors[1].z)>1.4);
  models.replicaActorDetail=false;
  crowd.draw(models,cam,5,17.3,0,true);
  assert.equal(visitors.length,2);
  models.replicaActorDetail=true;
  const speakers=new Set();
  for(let time=0;time<12;time+=.17){
    visitors.length=0;
    crowd.draw(models,cam,time,17.3,0,true);
    assert.equal(visitors.length,2);
    assert.ok(visitors.every(visitor=>visitor.pace===0&&visitor.authoredWalkSpeed===undefined));
    const gesturing=visitors.filter(visitor=>Math.abs(visitor.conversation)>.015);
    assert.ok(gesturing.length<=1,'two speakers never gesture simultaneously');
    for(const {key} of gesturing)speakers.add(key);
  }
  assert.equal(speakers.size,2,'each visitor gets a turn as the other listens');
});

test('survey walking uses interior sections of eligible sidewalks and stays continuous through turns',()=>{
  const path=(id,kind,z)=>({id,way:id,a:[0,z],b:[60,z],width:1.25,kind});
  const nav={id:'fake',sidewalks:[path(2,'sidewalk',0),path(3,'crossing',55),path(4,'access_aisle',120)]};
  const routes=[...replicaWalkerRoutes(nav).values()].flat();
  assert.equal(routes.length,1);
  assert.deepEqual([...replicaWalkerRoutes(nav).values()].flat(),routes);
  for(let time=0;time<120;time+=.3){
    const pose=sidewalkWalkerPose(routes[0],time);
    const next=sidewalkWalkerPose(routes[0],time+.08);
    assert.equal(pose.z,0);
    assert.ok(pose.x>=3.2&&pose.x<=56.8);
    assert.ok(Math.abs(Math.sin((next.yaw-pose.yaw)*.5))<.11,'turn smoothly without a mid-step heading flip');
    assert.ok(Math.hypot(pose.x-next.x,pose.z-next.z)<.16,'walking speed remains pedestrian scale');
  }
});

test('survey pedestrians fill a visible district and leave Low and blocked ground unchanged',()=>{
  const data=JSON.parse(readFileSync(new URL('../public/replica/v1/navigation/0_-1.json',import.meta.url),'utf8'));
  const eye=camera([553.48,46.45,-905.43],[569,47,-950]);
  let eligible=true,probes=0,pavementProbes=0;
  const region=new RegionalCrowds(()=>44,true,{tiles:()=>[{lod:'near',data}],dryGround:()=>{
    probes++;
    return eligible?44:undefined;
  },pavement:(_x,_z,floor)=>{
    pavementProbes++;
    return floor+.14;
  }});
  const staged=[];
  const models={replicaActorDetail:true,skinned:{drawPed(_ped,pose){staged.push({...pose});return true;}}};
  const hour=8.1; // Survey routes are active before the authored downtown groups arrive.
  region.draw(models,eye,17,hour,0,true);
  assert.ok(staged.length>=3&&staged.length<=10,`bounded sidewalk walkers in the district: ${staged.length}`);
  assert.ok(staged.every(p=>p.key.startsWith('survey-walk:0_-1:')&&p.y===44.14));
  const prior=probes;
  const previousPavement=pavementProbes;
  staged.length=0;
  models.replicaActorDetail=false;
  region.draw(models,eye,17,hour,0,true);
  assert.equal(probes,prior,'the low branch never queries the surveyed crowd');
  assert.equal(pavementProbes,previousPavement,'the low branch never indexes drawn pavement');
  assert.equal(staged.length,0);
  models.replicaActorDetail=true;
  eligible=false;
  region.draw(models,eye,17,hour,0,true);
  assert.equal(staged.length,0,'blocked routes do not draw pedestrians');
  assert.equal(pavementProbes,previousPavement,'a pavement sample cannot rescue an unsupported walker');
});

test('storefront visitors reserve their narrow surveyed sidewalk link across the walking cycle',()=>{
  const data=JSON.parse(readFileSync(new URL('../public/replica/v1/navigation/0_-1.json',import.meta.url),'utf8'));
  const eye=camera([558.2,46.7,-976.1],[549,47.4,-947]);
  const region=new RegionalCrowds(()=>44,true,{tiles:()=>[{lod:'near',data}],dryGround:()=>44});
  const active=new Set();
  const models={replicaActorDetail:true,skinned:{drawPed(_ped,pose){active.add(pose.key);return true;}}};
  const storefront='survey-walk:0_-1:4829';
  for(let time=0;time<120;time+=.5)region.draw(models,eye,time,15.85,0,true);
  assert.ok(active.has('replica-crowd:Downtown storefront sidewalk:0'));
  assert.ok(active.has('replica-crowd:Downtown storefront sidewalk:1'));
  assert.ok([...active].some(key=>key.startsWith('survey-walk:0_-1:')&&key!==storefront));
  assert.ok(!active.has(storefront),'the mapped walker stays off the shared path throughout the visit');
  active.clear();
  for(let time=0;time<60;time++)region.draw(models,eye,time,8.1,0,true);
  assert.ok(active.has(storefront),'the surveyed route opens before the authored visits');
});

test('authored storefront visitors advance their stride in proportion to distance traveled',()=>{
  const region=new RegionalCrowds(()=>44,true);
  const eye=camera([558.2,46.7,-976.1],[549,47.4,-947]);
  const poses=new Map();
  const models={replicaActorDetail:true,skinned:{drawPed(_ped,pose){poses.set(pose.key,{...pose});return true;}}};
  let previous,samples=0;
  for(let time=0;time<30;time+=.05){
    poses.clear();
    region.draw(models,eye,time,15.85,0,true);
    const next=poses.get('replica-crowd:Downtown storefront sidewalk:0');
    if(previous&&next){
      const ground=Math.hypot(next.x-previous.x,next.z-previous.z);
      const walked=(next.stride-previous.stride)*(1.3+.11*1.125)/(2*Math.PI);
      assert.ok(Math.abs(ground-walked)<.002,'phase and translation remain attached');
      assert.ok(next.authoredWalkSpeed>=0&&next.authoredWalkSpeed<=1.125);
      samples++;
    }
    previous=next;
  }
  assert.ok(samples>150,'enough of the moving sidewalk walker is visible');
});
