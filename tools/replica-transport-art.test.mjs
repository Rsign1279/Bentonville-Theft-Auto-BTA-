import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `
      export { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three';
      export { createAircraftGeometry } from './src/entities/aircraftGeometry';
      export { Models } from './src/entities/models';
      export { createCompactVehicleShell, createVehicleShell, vehicleShellKinds } from './src/entities/vehicleShells';
      export { applyReplicaParkedFinishes } from './src/world/replicaVehicleAppearance';
      export { parkedCarGeometry, parkedGroundPose, ReplicaParkedArtwork, parkedPaintFor, parkedPaintPalette } from './src/world/replicaParkedArtwork';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const {
  BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Scene, Vector3, Models,
  createAircraftGeometry, createCompactVehicleShell, createVehicleShell, vehicleShellKinds, applyReplicaParkedFinishes,
  parkedCarGeometry, parkedGroundPose, ReplicaParkedArtwork, parkedPaintFor, parkedPaintPalette,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);

test('parked street cars follow the support at all four wheel points and keep their authored position',()=>{
  const actor={id:21,x:50,y:4.2,z:-14,yaw:.68,color:0x234567};
  const floor=(x,z)=>actor.y-.28+(x-actor.x)*.017+(z-actor.z)*.032;
  const width=1.78,length=4.19;
  const pose=parkedGroundPose(actor,width,length,floor);
  assert.ok(pose);
  assert.equal(pose.elements[12],actor.x);
  assert.equal(pose.elements[14],actor.z);
  for(const side of [-1,1])for(const end of [-1,1]){
    const world=new Vector3(side*.47*width,.004,end*.306*length).applyMatrix4(pose);
    assert.ok(Math.abs(world.y-floor(world.x,world.z))<.003);
  }
  assert.equal(parkedGroundPose(actor,width,length,()=>undefined),undefined);
  assert.equal(parkedGroundPose(actor,width,length,()=>actor.y+.35),undefined);
  assert.equal(parkedGroundPose(actor,width,length,()=>actor.y-.41),undefined);
});

test('airframe LODs preserve the wing, nose and tail envelope within their triangle budgets', () => {
  const counts = new Map();
  for (const [level, budget] of [['near', 1250], ['medium', 670], ['far', 220], ['cockpit', 1250]]) {
    const geometry = createAircraftGeometry(level);
    const { position, surfaceStyle, normal } = geometry.attributes;
    const { min, max } = geometry.boundingBox;
    const triangleCount = geometry.index.count / 3;
    assert.ok(triangleCount <= budget, `${level}: ${triangleCount} triangles`);
    assert.ok(min.x >= -5.40 && min.x <= -5.3 && max.x >= 5.3 && max.x <= 5.40, level);
    assert.ok(min.z >= -4.10 && min.z <= -3.90 && max.z >= 3.74 && max.z <= 4.10, level);
    assert.ok(max.y <= 2.38 && max.y >= 2.29 && min.y >= -1e-5, level);
    assert.equal(position.count, surfaceStyle.count);
    assert.equal(position.count, normal.count);
    assert.ok(normal.array.every(Number.isFinite));
    assert.equal(surfaceStyle.array.includes(1), level !== 'cockpit', 'only outside views get opaque glazing');
    counts.set(level, triangleCount);
    geometry.dispose();
  }
  assert.ok(counts.get('near') > counts.get('medium') && counts.get('medium') > counts.get('far'));
});

test('replica road shells retain each vehicle profile and trim in one bounded draw', () => {
  const silhouettes = new Set();
  for (const kind of vehicleShellKinds) {
    const compact = createCompactVehicleShell(kind), full = createVehicleShell(kind);
    const { normal, surfaceStyle } = compact.attributes;
    compact.computeBoundingBox();
    full.computeBoundingBox();
    const { min, max } = compact.boundingBox;
    for (const [actual, original] of [[min, full.boundingBox.min], [max, full.boundingBox.max]]) {
      assert.ok(actual.distanceTo(original) < .065, kind);
    }
    assert.ok(compact.index.count < full.index.count * .55, kind);
    assert.deepEqual(new Set(surfaceStyle.array), new Set([0, 1, 2]), kind);
    assert.ok(normal.array.every(Number.isFinite));
    silhouettes.add([max.x, max.y, max.z].join(','));
    compact.dispose();
    full.dispose();
  }
  assert.equal(silhouettes.size, vehicleShellKinds.length);
});

test('two planes at the same distance share one batch and compact road models stay local', () => {
  const scene = new Scene(), models = new Models(scene, true, true);
  const eye = new Vector3();
  const detail = { eye, range: 12, nearbyActors: 2, compact: true };
  models.begin(eye, detail);
  for (const x of [15, 20]) {
    models.at(x, 0, 0, 0);
    assert.equal(models.airframe(0x12648d, false, false), 'medium');
  }
  models.at(120, 0, 0, 0);
  assert.equal(models.airframe(0x12648d, true, false), 'far');
  assert.equal(models.compactRoadBody('GT', 0x481c12, false), false);
  models.at(10, 0, 0, 0);
  assert.equal(models.compactRoadBody('GT', 0x481c12, true), true);
  models.finish();
  assert.equal(scene.getObjectByName('Airframe medium').geometry.instanceCount, 2);
  assert.equal(scene.getObjectByName('Airframe far').geometry.instanceCount, 1);
  assert.equal(scene.getObjectByName('Street body GT').geometry.instanceCount, 1);
  models.begin(eye, detail);
  models.finish();
  assert.equal(scene.getObjectByName('Street body GT').visible, false);
  assert.equal(scene.getObjectByName('Airframe medium').visible, false);
  assert.equal(new Models(new Scene(), true).compactRoadBody('GT', 0x481c12, true), false);
});

test('prewarmed software road shells keep their existing positions, style and hidden state',async()=>{
  const scene=new Scene(),models=new Models(scene,true,true),camera={};
  let checked=0,polls=0;
  const previous={getUniforms(){assert.fail('only the new program needs its first-use checks');}};
  const program={getUniforms(){checked++;}};
  const renderer={
    info:{programs:[previous]},
    getContext:()=>({isContextLost:()=>false,getExtension:()=>({COMPLETION_STATUS_KHR:0x91B1}),
      getProgramParameter:()=>++polls>=2}),
    compile(mesh,eye,targetScene){
      assert.equal(eye,camera);
      assert.equal(targetScene,scene);
      assert.equal(mesh.visible,false);
      if(mesh===scene.getObjectByName('Street body Courier'))this.info.programs.push(program);
    },
  };
  await models.prewarmReplicaLowShaders(renderer,camera);
  assert.equal(checked,1);
  assert.equal(polls,2);
  const representative=scene.getObjectByName('Street body Courier');
  for(const kind of vehicleShellKinds){
    const mesh=scene.getObjectByName(`Street body ${kind}`), source=createCompactVehicleShell(kind);
    assert.equal(mesh.material,representative.material);
    assert.deepEqual(Object.keys(mesh.geometry.attributes),Object.keys(representative.geometry.attributes));
    assert.equal(mesh.visible,false);
    assert.equal(mesh.geometry.instanceCount,0);
    assert.deepEqual(mesh.geometry.attributes.position.array,source.attributes.position.array);
    assert.deepEqual(mesh.geometry.attributes.surfaceStyle.array,source.attributes.surfaceStyle.array);
    assert.deepEqual(mesh.geometry.index.array,source.index.array);
    source.dispose();
  }
  models.begin();models.at(10,0,0,0);
  assert.equal(models.compactRoadBody('GT',0x481c12,true),true);
  models.finish();
  assert.equal(scene.getObjectByName('Street body GT').geometry.instanceCount,1);
});

test('vehicle warm-up releases the startup path when the graphics context is lost',async()=>{
  const models=new Models(new Scene(),true,true);
  let contextLost=false;
  const renderer={
    info:{programs:[]},
    getContext:()=>({isContextLost:()=>contextLost,getExtension:()=>({COMPLETION_STATUS_KHR:0x91B1}),
      getProgramParameter:()=>{contextLost=true;return false;}}),
    compile(){this.info.programs.push({getUniforms(){assert.fail('a lost shader is never queried');}});},
  };
  await models.prewarmReplicaLowShaders(renderer,{});
  assert.equal(contextLost,true);
});

test('startup also checks both new programs on renderers without parallel compilation',async()=>{
  const models=new Models(new Scene(),true,true),training=new Group(),primed=[];
  const renderer={
    info:{programs:[]},
    getContext:()=>({isContextLost:()=>false,getExtension:()=>null}),
    compile(object){this.info.programs.push({getUniforms(){primed.push(object.name);}});},
  };
  training.name='Training props';
  await models.prewarmReplicaLowShaders(renderer,{},training);
  assert.deepEqual(primed,['Street body Courier','Training props']);
});

test('parked vehicle finish updates keep stream suppression indices and unrelated finishes intact', () => {
  const shared = new BoxGeometry();
  const paint = new MeshStandardMaterial({ name: 'Vehicle cranberry', roughness: .84 });
  const lamp = new MeshStandardMaterial({ name: 'Galvanized posts' });
  const unrelatedPaint = paint.clone();
  const scene = new Group(), parked = new Mesh(shared, [paint, lamp]);
  parked.userData.group = 'parked';
  const unrelated = new Mesh(shared, unrelatedPaint);
  unrelated.userData.group = 'landmarks';
  scene.add(parked, unrelated);
  const faces = shared.index.array;
  applyReplicaParkedFinishes(scene);
  assert.equal(paint.roughness, .34);
  assert.equal(paint.metalness, .29);
  assert.equal(lamp.roughness, 1);
  assert.equal(unrelatedPaint.roughness, .84);
  assert.equal(shared.index.array, faces);
  assert.equal(parked.geometry, shared);
});


test('curved parked models have turned rims, textured-finish channels and compact flyover silhouettes',()=>{
  for(const kind of ['Courier','Wagon','Sprint']){
    const near=parkedCarGeometry(kind);
    const medium=parkedCarGeometry(kind,false);
    assert.ok(near.index.count/3<=2400&&medium.index.count<near.index.count*.56,kind);
    assert.deepEqual(new Set(near.attributes.surfaceStyle.array),new Set([0,1,2,3,4,5,6,7,8,9]),kind);
    for(const geometry of [near,medium]){
      const {position,normal,surfaceStyle}=geometry.attributes;
      assert.equal(normal.count,position.count,kind);
      assert.equal(surfaceStyle.count,position.count,kind);
      assert.ok(normal.array.every(Number.isFinite),kind);
      assert.ok(geometry.boundingBox.min.y>=0&&geometry.boundingBox.max.y<1.8,kind);
    }
    near.dispose();
    medium.dispose();
  }
});

test('a compact parked pickup has a short cab and a distinct open dark bed',()=>{
  const pickup=parkedCarGeometry('Pickup',false),wagon=parkedCarGeometry('Wagon',false);
  const roofAtRear=geometry=>{
    const positions=geometry.getAttribute('position');
    let max=-Infinity;
    for(let i=0;i<positions.count;i++)if(positions.getZ(i)<-1.25&&Math.abs(positions.getX(i))<.65)
      max=Math.max(max,positions.getY(i));
    return max;
  };
  try {
    assert.ok(roofAtRear(wagon)-roofAtRear(pickup)>.40);
    assert.ok(pickup.getAttribute('surfaceStyle').array.includes(8),'the bed has its own dark material band');
    assert.ok(pickup.index.count<wagon.index.count+144,'compact bed hardware stays bounded');
    assert.ok(pickup.boundingBox.min.y>=0);
  } finally {
    pickup.dispose();
    wagon.dispose();
  }
});

test('parked artwork keeps a surveyed position through LOD swaps and leases',()=>{
  const car={id:19,x:210,y:44,z:-180,yaw:Math.PI/2,color:0x99abaa};
  const art=new ReplicaParkedArtwork([car]);
  art.update(new Map(),true);
  const mesh=art.root.children[0],medium=mesh.geometry;
  const shade=art.root.getObjectByName('Parked vehicle underbody shade');
  assert.equal(shade.count,1);
  const matrix=new Matrix4();
  mesh.getMatrixAt(0,matrix);
  assert.ok(new Vector3().setFromMatrixPosition(matrix).distanceTo(new Vector3(car.x,car.y-.014,car.z))<1e-4);
  art.view(car.x,car.y+120,car.z);
  assert.equal(mesh.geometry,medium,'height suppresses near detail on aerial views');
  assert.equal(shade.visible,false,'underbody contact is a street-level detail');
  art.view(car.x,car.y+2,car.z);
  assert.ok(mesh.geometry.index.count>medium.index.count);
  art.update(new Map([[car.id,car]]),true);
  assert.equal(mesh.count,0);
  assert.equal(mesh.visible,false);
  assert.equal(shade.count,0,'leasing the car also removes its contact shadow');
  art.update(new Map(),true);
  assert.equal(mesh.count,1);
  assert.equal(mesh.visible,true);
  art.update(new Map(),false);
  assert.equal(art.root.visible,false);
  art.dispose();
});

test('sculpted cars and people unlock only for explicitly detailed replica software views',()=>{
  const eye=new Vector3();
  const models=new Models(new Scene(),true,true);
  const compact={eye,range:8,nearbyActors:2,compact:true,regional:true};
  models.begin(eye,compact);
  assert.equal(models.refinedActors,false);
  const rich={...compact,replicaDetail:true};
  models.begin(eye,rich);
  assert.equal(models.refinedActors,true);
  assert.equal(models.claimPedestrianDetail(0,1,14),true);
  models.at(15,0,0,0);
  assert.equal(models.refinedVehicle('GT',0xa93238,false,15,0,0),true);
  assert.equal(models.claimFaceDetail(0,1,15),true);
  models.begin(eye,compact);
  assert.equal(models.refinedActors,false);
  const legacy=new Models(new Scene(),true);
  legacy.begin(eye,rich);
  assert.equal(legacy.refinedActors,false);
});

test('parked paint is deterministic, varied across a street, and mostly everyday neutrals',()=>{
  const survey=[0xeeeddf,0xa8adaa,0x3b3f42,0x335988,0x902f32];
  const seen=new Map();
  for(let id=0;id<400;id++){
    const color=parkedPaintFor(id,survey[id%5]);
    assert.equal(color,parkedPaintFor(id,survey[id%5]));
    seen.set(color,(seen.get(color)??0)+1);
  }
  assert.ok(seen.size>=14,`${seen.size} distinct paints`);
  assert.ok(Math.max(...seen.values())<400*.2);
  assert.ok(parkedPaintPalette.every(([,w])=>w>0));
});

test('resident blocks share parked shells while leasing and disposing independently',()=>{
  const car={id:19,x:210,y:44,z:-180,yaw:0,color:0x99abaa};
  const a=new ReplicaParkedArtwork([car]),b=new ReplicaParkedArtwork([{...car,x:211}]);
  const first=a.root.children[0],second=b.root.children[0];
  const medium=first.geometry;
  assert.equal(second.geometry,medium);
  for(const art of [a,b]){
    art.update(new Set(),true);
    art.view(car.x,car.y+2,car.z);
  }
  assert.notEqual(first.geometry,medium);
  assert.equal(first.geometry,second.geometry);
  assert.notEqual(first.instanceMatrix,second.instanceMatrix);
  let disposed=0;
  for(const geometry of [medium,first.geometry])geometry.addEventListener('dispose',()=>disposed++);
  a.update(new Set([car.id]),true);
  assert.equal(second.count,1);
  a.dispose();
  assert.equal(disposed,0);
  b.dispose();
  assert.equal(disposed,2);
});
