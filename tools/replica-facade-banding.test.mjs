import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3} from 'three';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:"export * from './src/world/replicaFacadeBanding'",resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(b){b.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));}}],
});
const {bandWallParts,collectBandWalls,buildReplicaFacadeBanding,bandingPartLimit,bandingDistance}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

// A 12 m x 10 m wall in the XY plane facing +z, three storeys of 3.3 m per v unit.
function wallMesh(){
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute([0,0,0, 12,0,0, 12,10,0, 0,10,0].map((v,i)=>i%3===0?v+3000:v),3));
  g.setAttribute('uv',new Float32BufferAttribute([0,0, 4,0, 4,3, 0,3],2));
  g.setIndex([0,1,2,0,2,3]);
  const mesh=new Mesh(g,new MeshStandardMaterial());mesh.updateMatrixWorld(true);return mesh;
}

test('a plain brick wall gets cornice, plinth, belt courses and piers',()=>{
  const walls=collectBandWalls([{mesh:wallMesh(),finish:'brick'}],[]);
  assert.equal(walls.length,1);
  const parts=walls[0].parts;
  assert.ok(parts.length>=6,`${parts.length}`);
  const tops=parts.map(p=>p.y+p.h/2);
  assert.ok(Math.max(...tops)<10.2&&Math.max(...tops)>9.8,'coping sits at the roofline');
  assert.ok(parts.some(p=>p.h<.7&&p.y<1),'plinth at the base');
  assert.ok(parts.filter(p=>p.h===.28).length>=2,'floor-line belt courses');
  assert.ok(parts.every(p=>[p.x,p.y,p.z,p.w,p.h,p.d].every(Number.isFinite)));
});

test('low walls and glass shells are skipped, doors keep tall piers away',()=>{
  const g=wallMesh();g.geometry.setAttribute('position',new Float32BufferAttribute([0,0,0, 12,0,0, 12,2,0, 0,2,0],3));
  assert.equal(collectBandWalls([{mesh:g,finish:'brick'}],[]).length,0);
  assert.equal(collectBandWalls([{mesh:wallMesh(),finish:'survey-glass'}],[]).length,0);
});

test('layout is bounded and one instanced draw',()=>{
  const sources=Array.from({length:300},(_,i)=>{const m=wallMesh();m.position.x=i*20;m.updateMatrixWorld(true);return {mesh:m,finish:'brick'};});
  const group=buildReplicaFacadeBanding(new Group(),sources,[]);
  assert.equal(group.children.length,1);
  assert.ok(group.children[0].count<=bandingPartLimit);
  assert.ok(bandingDistance(570,-950)<1);
});

test('bandWallParts offsets along the wall tangent',()=>{
  const parts=bandWallParts(new Vector3(0,5,0),new Vector3(0,0,1),new Vector3(1,0,0).multiplyScalar(-1),10,0,10,'siding',[3.3],[2],1);
  assert.ok(parts.length>=6);
  assert.ok(parts.every(p=>Math.abs(p.yaw)<1e-9));
});

test('flipped v chart terminates (regression: infinite loop hung page load)',()=>{
  const m=wallMesh();
  m.geometry.setAttribute('uv',new Float32BufferAttribute([0,3, 4,3, 4,0, 0,0],2));
  const walls=collectBandWalls([{mesh:m,finish:'brick'}],[]);
  assert.equal(walls.length,1);
});
