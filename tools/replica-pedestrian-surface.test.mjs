import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export {ReplicaPedestrianSurface} from './src/world/replicaPedestrianSurface';
    export {BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial} from 'three';`,
    resolveDir:new URL('..',import.meta.url).pathname},
  bundle:true,write:false,format:'esm',platform:'node',
});
const {ReplicaPedestrianSurface,BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function slab(y,{name='Walk and sidewalk',group='paving',slope=.08,bottom=false}={}){
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    0,0,0, 0,0,4, 4,slope,4, 4,slope,0,
  ],3));
  geometry.setIndex(bottom?[0,2,1,0,3,2]:[0,1,2,0,2,3]);
  const material=new MeshStandardMaterial();
  material.name=name;
  const mesh=new Mesh(geometry,material);
  mesh.userData.group=group;
  mesh.position.y=y;
  return mesh;
}

test('detailed footsteps sample visible sidewalk geometry with tile transforms and facet interpolation',()=>{
  const root=new Group(),scene=new Group();
  root.add(scene);
  scene.position.set(16,30,28);
  scene.add(slab(.12),slab(.27,{bottom:true}),slab(.28,{group:'buildings'}),slab(.35),slab(.26,{slope:6}));
  const hidden=slab(.30);
  hidden.visible=false;
  scene.add(hidden);
  const stream={manifest:{origin:[-8,-4],size:20},tiles:new Map([['1_1',{lod:'near',scene}]])};
  const surface=new ReplicaPedestrianSurface();
  const point=(x,z)=>surface.height(stream,undefined,x,z,30);
  assert.ok(Math.abs(point(17,29)-30.14)<1e-8);
  assert.ok(Math.abs(point(18,30)-30.16)<1e-8,'the shared triangle edge stays on the same slab');
  assert.equal(point(21,29),undefined,'the curb does not extend into the street');
  assert.equal(surface.height(stream,undefined,17,29,29),undefined,'no pull up from the lower deck');
  assert.equal(surface.height(stream,undefined,17,29,31),undefined,'no pull down from the higher deck');
  stream.tiles.get('1_1').lod='far';
  assert.equal(point(17,29),undefined,'far artwork cannot ground a street actor');
});

test('the current authored apron can cover a sidewalk and is released when dismissed',()=>{
  const scene=new Group();
  scene.add(slab(.1,{name:'Replica concrete'}));
  const stream={manifest:{origin:[0,0],size:20},tiles:new Map([['0_0',{lod:'near',scene}]])};
  const surface=new ReplicaPedestrianSurface();
  const apron=slab(.205,{name:'Independent apron'});
  assert.ok(Math.abs(surface.height(stream,apron,2,2,0)-.245)<1e-8);
  apron.visible=false;
  assert.ok(Math.abs(surface.height(stream,apron,2,2,0)-.14)<1e-8);
  const replacement=slab(.23,{name:'Independent apron'});
  assert.ok(Math.abs(surface.height(stream,replacement,2,2,0)-.27)<1e-8);
});

test('the visible museum limestone finish is sampled above its archival path',()=>{
  const scene=new Group();
  const finish=slab(.149,{name:'Detailed limestone',group:'campus'});
  finish.name='Limestone finish on mapped Crystal Bridges paths';
  scene.add(slab(.1),finish);
  const stream={manifest:{origin:[0,0],size:20},tiles:new Map([['0_0',{lod:'near',scene}]])};
  const surface=new ReplicaPedestrianSurface();
  assert.ok(Math.abs(surface.height(stream,undefined,2,2,.14)-.189)<1e-8);
});
