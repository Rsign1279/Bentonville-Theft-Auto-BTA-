import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Scene} from 'three';

const entries = ['replicaStreetDressing','replicaStreetFurnitureArt'];
const {outputFiles:[bundle]} = await build({
  stdin:{contents:entries.map(path=>`export * from './src/world/${path}'`).join(';'),
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {replicaStreetDressingSites,ReplicaStreetDressing,replicaFurnitureGeometry,replicaDressingKinds}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const tile={id:'0_0',i:0,j:0};
const partial={id:'0_0',lanes:[],water:[],roads:[{id:110,way:110,name:'Fixture Road',a:[0,20],b:[242,20],
  kind:'residential',width:8,oneWay:false,limit:9}]};
const sidewalk={id:21,way:22,a:[6,27],b:[239,27],width:1.5,kind:'sidewalk'};
const crossing={id:22,way:23,a:[130,18],b:[130,31],width:1.3,kind:'crossing'};
const neighborhood={...partial,sidewalks:[sidewalk,crossing],doors:[{point:[27,5,28],width:1.7}],controls:[{at:[99,26]}]};
const dist=(p,x,z)=>Math.hypot(x-p.x,z-p.z);

test('original decorative fixtures are complete indexed geometries with finite height and bounded cost',()=>{
  for(const kind of replicaDressingKinds){
    const geometry=replicaFurnitureGeometry(kind);
    assert.ok(geometry.index.count>72&&geometry.index.count<6500,kind);
    for(const key of ['position','normal','color']){
      const attribute=geometry.getAttribute(key);
      assert.ok(attribute.array.every(Number.isFinite),`${kind} ${key}`);
    }
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox.min.y>-.025,kind);
    assert.ok(geometry.boundingBox.max.y>.38,kind);
    geometry.dispose();
  }
});

test('site layout deterministically avoids travel lanes, crosses, controls, doors and adjacent tile ownership',()=>{
  const sample=replicaStreetDressingSites(neighborhood,[0,0],tile,1024);
  assert.ok(sample.length>=12);
  assert.equal(new Set(sample.map(site=>site.key)).size,sample.length);
  assert.deepEqual(replicaStreetDressingSites(neighborhood,[0,0],tile,1024),sample);
  assert.equal(replicaStreetDressingSites(neighborhood,[0,0],{...tile,i:1},1024).length,0);
  for(const site of sample){
    assert.ok(Math.abs(site.z-20)>4.4,'fixture body is outside the motor lanes');
    assert.ok(dist(site,27,28)>=4.1,'front entrance is clear');
    assert.ok(dist(site,99,26)>=7.8,'traffic control is clear');
    if(site.z>=18&&site.z<=31)assert.ok(Math.abs(site.x-130)>4.1,'crosswalk is clear');
  }
});

test('quality budgets cap batches and colliders and remove them with the details',()=>{
  const scene=new Scene();
  const stream={manifest:{tiles:[tile],origin:[0,0],size:1024},tiles:new Map([['0_0',{data:neighborhood}]]),tileVersion:0};
  const installed=new Set();
  const physics={refreshes:0,addStreetFixture(size,p){
    assert.ok(size.x>0&&Number.isFinite(p.y));
    const collider={size,p};
    installed.add(collider);
    return collider;
  },removeStreetFixture(collider){assert.ok(installed.delete(collider));},refreshStreetFixtures(){this.refreshes++;}};
  const layout=new ReplicaStreetDressing(scene,stream,()=>5,()=>true), eye={x:65,z:24};
  layout.attachCollisions(physics);
  layout.update(eye,0,[]);
  assert.equal(scene.children.length,0);
  assert.equal(installed.size,0);
  assert.equal(physics.refreshes,0);
  const blocked=[{x:83,z:28}];
  layout.update(eye,1,blocked);
  assert.ok(layout.count>0&&layout.count<=14);
  assert.equal(installed.size,layout.count);
  assert.ok([...installed].every(({p})=>dist(p,83,28)>=3.3&&dist(p,65,24)>=3.9));
  const prior=physics.refreshes;
  layout.update(eye,1,blocked);
  assert.equal(physics.refreshes,prior);
  layout.update(eye,3,blocked);
  assert.ok(layout.count>0&&layout.count<=38);
  assert.equal(installed.size,layout.count);
  assert.equal(scene.getObjectByName('Streetscape soft contacts').count,layout.count);
  layout.update(eye,0,blocked);
  assert.equal(installed.size,0);
  assert.equal(scene.children.length,0);
  layout.update(eye,3,blocked);
  layout.dispose();
  assert.equal(installed.size,0);
  assert.equal(scene.children.length,0);
});

test('staged navigation yields plausible fixture variety at the Square, 8th Street, and a residential block',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  for(const [id,x,z] of [['0_-1',553,-905],['1_0',1350,-20],['-1_-1',-809,-1178]]){
    const data=manifest.tiles.find(tile=>tile.id===id);
    assert.ok(data);
    const nav=JSON.parse(await readFile(new URL(data.data,base),'utf8'));
    const visible=replicaStreetDressingSites(nav,manifest.origin,data,manifest.size).filter(p=>dist(p,x,z)<88);
    assert.ok(visible.length>=9,`${id}: ${visible.length} fixture sites within 88 m`);
    assert.ok(new Set(visible.map(p=>p.kind)).size>=4,`${id}: varied styles`);
  }
});
