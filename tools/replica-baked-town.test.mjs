import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export {Group, Mesh, MeshStandardMaterial} from 'three'; export * from './src/world/replicaBakedTown';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {Group,Mesh,MeshStandardMaterial,readBakedTownIndex,bakedTownPath,mountBakedArchitecture,mountBakedParcels,withBakedArtworkDeadline}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const mesh=group=>Object.assign(new Mesh(),{userData:{group}});

test('optional artwork times out through the response body even when the read ignores abort',async()=>{
  let actual;
  await assert.rejects(withBakedArtworkDeadline(5,async signal=>{
    actual=signal;
    const response={json:()=>new Promise(()=>{})};
    return response.json();
  }),{name:'TimeoutError'});
  assert.equal(actual.aborted,true);
  assert.equal(await withBakedArtworkDeadline(100,async()=>42),42);
});

test('optional artwork honours caller cancellation and abandons a previously cancelled read',async()=>{
  const caller=new AbortController(),reason=new Error('This tile is no longer requested.');
  let actual;
  const pending=withBakedArtworkDeadline(1000,signal=>{
    actual=signal;
    return new Promise(()=>{});
  },caller.signal);
  await Promise.resolve();
  caller.abort(reason);
  await assert.rejects(pending,error=>error===reason);
  assert.equal(actual.reason,reason);
  let started=false;
  await assert.rejects(withBakedArtworkDeadline(1000,async()=>{started=true;},caller.signal),error=>error===reason);
  assert.equal(started,false);
});

test('baked indexes constrain asset paths, LOD, tile identities and byte receipts',()=>{
  const tileIds=new Set(['0_-1','1_0']);
  const file={bytes:512,sha256:'a'.repeat(64)};
  const index=readBakedTownIndex({version:1,tiles:{'0_-1':{near:file,far:file}}},tileIds);
  assert.deepEqual(index.get('0_-1'),{near:file,far:file});
  assert.equal(bakedTownPath('architecture','0_-1','near'),'architecture/0_-1.glb');
  assert.equal(bakedTownPath('parcels','0_-1','far'),'parcels/0_-1.far.glb');
  for(const tiles of [
    {'../escape':{near:file}}, {'0_-1':{lod2:file}}, {'0_-1':{near:{...file,bytes:19}}},
    {'0_-1':{far:{...file,bytes:12000001}}}, {'1_0':{far:{...file,sha256:'aZ'.repeat(32)}}},
  ])assert.throws(()=>readBakedTownIndex({version:1,tiles},tileIds));
});

test('baked architecture replaces exact source nodes and retains archived roof inputs in world space',()=>{
  const original=new Group();
  original.position.set(80,2,30);
  const first=mesh('buildings'), roof=mesh('infill'), landmark=mesh('landmarks');
  first.name=landmark.name='Repeated glTF node name';
  roof.position.set(4,6,7);
  original.add(first,roof,landmark);
  const materialGroup=new Group().add(new Mesh(),new Mesh());
  materialGroup.userData.group='replica_architecture';
  const replacement=new Group().add(materialGroup);
  replacement.userData={architectureVersion:1,sourceNodes:[12,6]};
  const ids=new Map([[first,6],[roof,12],[landmark,7]]);
  const retired=mountBakedArchitecture(original,replacement,node=>ids.get(node));
  assert.deepEqual(original.children,[landmark,replacement]);
  assert.deepEqual(retired.retired,[first,roof]);
  assert.deepEqual(retired.roofSurvey,[first,roof]);
  assert.deepEqual(roof.matrixWorld.elements.slice(12,15),[84,8,37]);
  assert.ok(materialGroup.children.every(child=>child.userData.group==='replica_architecture'));
});

test('baked storefront panes use a softer coating and preserve the displays in the depth buffer',()=>{
  const wall=mesh('buildings');
  const original=new Group().add(wall);
  const pane=new MeshStandardMaterial({name:'Clear coated market display glass',transparent:true,depthWrite:false,
    opacity:.28,roughness:.24,metalness:.17});
  const other=new MeshStandardMaterial({name:'Clear skylight',transparent:true,depthWrite:false,opacity:.28});
  const first=mesh('replica_architecture'),second=mesh('replica_architecture');
  first.material=pane;
  second.material=other;
  const replacement=new Group().add(first,second);
  replacement.userData={architectureVersion:1,sourceNodes:[4]};
  mountBakedArchitecture(original,replacement,node=>node===wall?4:undefined);
  assert.ok(pane.transparent);
  assert.equal(pane.depthWrite,false);
  assert.ok(pane.opacity>0&&pane.opacity<.28);
  assert.ok(pane.roughness>.24&&pane.metalness<.17);
  assert.equal(other.depthWrite,false);
  assert.equal(other.opacity,.28);
});

test('a corrupt source list or wrong baked layer cannot partially replace or erase archive artwork',()=>{
  const original=new Group();
  const wall=mesh('buildings'), pavement=mesh('paving');
  original.add(wall,pavement);
  const ids=new Map([[wall,1],[pavement,2]]);
  for(const sourceNodes of [[1,2],[1,9],[1,1],[1.5]]){
    const replacement=new Group().add(mesh('replica_architecture'));
    replacement.userData={architectureVersion:1,sourceNodes};
    assert.throws(()=>mountBakedArchitecture(original,replacement,node=>ids.get(node)));
    assert.deepEqual(original.children,[wall,pavement]);
    assert.equal(replacement.parent,null);
  }
  const parcels=new Group().add(mesh('replica_parcels'));
  parcels.userData={parcelVersion:1};
  mountBakedParcels(original,parcels);
  assert.deepEqual(original.children,[wall,pavement,parcels]);
});

test('preserves only the exact authored facade faces and supplies the uncut original for the roof query',()=>{
  const source=mesh('buildings');
  source.geometry.setIndex([0,1,2,2,3,0,4,5,6]);
  const original=new Group().add(source);
  const baked=new Group().add(mesh('replica_architecture'));
  for(const sourceCuts of [{'01':[1]},{1:[2,1]},{1:[1,1]},{1:[3]},{1:[0,1,2]}]){
    baked.userData={architectureVersion:1,sourceNodes:[1],sourceCuts};
    assert.throws(()=>mountBakedArchitecture(original,baked,()=>1));
    assert.deepEqual(Array.from(source.geometry.index.array),[0,1,2,2,3,0,4,5,6]);
    assert.deepEqual(original.children,[source]);
  }
  baked.userData={architectureVersion:1,sourceNodes:[1],sourceCuts:{1:[0,2]}};
  const {retired,roofSurvey}=mountBakedArchitecture(original,baked,()=>1);
  assert.deepEqual(original.children,[source,baked]);
  assert.deepEqual(Array.from(source.geometry.index.array),[0,1,2,4,5,6]);
  assert.equal(retired.length,1);
  assert.deepEqual(roofSurvey,retired);
  assert.deepEqual(Array.from(roofSurvey[0].geometry.index.array),[0,1,2,2,3,0,4,5,6]);
});
