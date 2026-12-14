import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BoxGeometry, Group, Mesh, MeshStandardMaterial} from 'three';

const {outputFiles:[bundle]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaMappedProps.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {prepareReplicaMappedProps,replicaMappedFurniture,replicaMappedFurnitureSource}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'),
);

const positionKinds=node=>[node.tags?.amenity,node.tags?.highway,node.tags?.emergency,node.tags?.power].find(
  kind=>['bench','street_lamp','waste_basket','fire_hydrant','pole'].includes(kind),
);

function glbScene(buffer){
  const jsonLength=buffer.readUInt32LE(12);
  return {document:JSON.parse(buffer.subarray(20,20+jsonLength)), buffer, dataOffset:28+jsonLength};
}

function closestMaterials({document,buffer,dataOffset},x,z){
  const distances=new Map();
  for(const node of document.nodes){
    if(node.extras?.group!=='furniture')continue;
    assert.equal(node.translation,undefined,'Archive furniture positions are already in world coordinates');
    assert.equal(node.rotation,undefined,'Archive furniture geometry is already oriented');
    for(const primitive of document.meshes[node.mesh].primitives){
      const accessor=document.accessors[primitive.attributes.POSITION];
      const view=document.bufferViews[accessor.bufferView];
      assert.equal(accessor.componentType,5126);
      const name=document.materials[primitive.material].name;
      let closest=distances.get(name)??Infinity;
      for(let i=0;i<accessor.count;i++){
        const offset=dataOffset+view.byteOffset+(accessor.byteOffset??0)+i*(view.byteStride??12);
        closest=Math.min(closest,Math.hypot(buffer.readFloatLE(offset)-x,buffer.readFloatLE(offset+8)-z));
      }
      distances.set(name,closest);
    }
  }
  return distances;
}

function closestFixture(buffer,[start,count],x,z){
  const vertexCount=buffer.readUInt32LE(0),offset=8+vertexCount*12;
  let closest=Infinity;
  for(let i=3*start;i<3*(start+count);i++){
    const point=8+12*buffer.readUInt32LE(offset+4*i);
    closest=Math.min(closest,Math.hypot(buffer.readFloatLE(point)-x,buffer.readFloatLE(point+8)-z));
  }
  return closest;
}

test('mapped benches, bins and lamps match the verified source tags, which contain no hydrants or poles',async()=>{
  const source=await readFile(new URL('../data/osm/square.json',import.meta.url));
  assert.equal(createHash('sha256').update(source).digest('hex'),replicaMappedFurnitureSource.sourceSha256);
  const nodes=JSON.parse(source).elements.filter(node=>node.type==='node');
  const mapped=nodes.map(node=>[node.id,positionKinds(node)]).filter(([,kind])=>kind);
  assert.deepEqual(mapped,replicaMappedFurniture.map(({node,kind})=>[node,kind]));
  const signs=nodes.filter(node=>node.tags?.traffic_sign);
  assert.equal(signs.length,4);
  assert.ok(signs.every(({tags})=>tags.highway==='stop'&&tags.traffic_sign==='stop'));
});

test('staged archive already carries visible and collision geometry for every independently mapped fixture',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const data=new Map();
  for(const prop of replicaMappedFurniture){
    const {x,z,node,kind}=prop;
    const id=[x,z].map((coord,axis)=>Math.floor((coord-manifest.origin[axis])/manifest.size)).join('_');
    if(!data.has(id)){
      const tile=manifest.tiles.find(item=>item.id===id);
      const [model,collision]=await Promise.all([readFile(new URL(tile.near,base)),readFile(new URL(tile.collision,base))]);
      data.set(id,{model:glbScene(model),collision,fixtures:tile.ranges.fixtures});
    }
    const {model,collision,fixtures}=data.get(id);
    const surfaces=closestMaterials(model,x,z);
    if(kind==='bench'){
      assert.ok(Math.abs(surfaces.get('Powder coat')-.592)<.002,`${node} bench feet`);
      assert.ok(Math.abs(surfaces.get('Timber')-.9)<.002,`${node} bench seat`);
    }else{
      assert.ok(surfaces.get('Powder coat')<.002,`${node} fixture base`);
      assert.ok(surfaces.get(kind==='street_lamp'?'Lamp glass':'Black housing')<.15,`${node} fixture finish`);
    }
    assert.ok(closestFixture(collision,fixtures,x,z)<(kind==='bench'?.6:.002),`${node} collision mesh`);
  }
});

test('mapped finish updates native surfaces only, adds no draw or collider, and skips software and far tiles',()=>{
  const scene=new Group();
  const source=replicaMappedFurniture.find(item=>item.kind==='bench');
  const mesh=new Mesh(new BoxGeometry(1,.2,1),new MeshStandardMaterial());
  mesh.material.name='Timber';
  mesh.userData.group='furniture';
  mesh.position.set(source.x,32,source.z);
  const unrelated=mesh.clone();
  unrelated.geometry=mesh.geometry.clone();
  unrelated.position.x+=20;
  scene.add(mesh,unrelated);
  const attribute=mesh.geometry.getAttribute('position'),material=mesh.material;
  prepareReplicaMappedProps(scene,'near',false);
  prepareReplicaMappedProps(scene,'far',true);
  assert.equal(mesh.geometry.getAttribute('color'),undefined);
  prepareReplicaMappedProps(scene,'near',true);
  assert.equal(scene.children.length,2);
  assert.equal(mesh.geometry.getAttribute('position'),attribute);
  assert.equal(mesh.material,material);
  assert.ok(mesh.geometry.getAttribute('color'));
  assert.equal(unrelated.geometry.getAttribute('color'),undefined);
  const color=mesh.geometry.getAttribute('color');
  prepareReplicaMappedProps(scene,'near',true);
  assert.equal(mesh.geometry.getAttribute('color'),color);
});
