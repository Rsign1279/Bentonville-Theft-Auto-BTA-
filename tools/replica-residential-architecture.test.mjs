import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,PlaneGeometry,ShaderLib} from 'three';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export {residentialRoofs} from './src/world/replicaResidentialRoofs';
    export {residentialGarage,setResidentialDetail} from './src/world/replicaResidentialFronts';
    export {ReplicaResidentialPaving} from './src/world/replicaResidentialPaving';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  }}],
});
const {residentialRoofs,residentialGarage,setResidentialDetail,ReplicaResidentialPaving}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const roofName='Residential roof pitches and gables';
const facadeName='Residential facade architecture';

function home(group,id,x){
  const shell=new Mesh(new PlaneGeometry(12,8).rotateX(-Math.PI/2),new MeshStandardMaterial());
  shell.position.set(x,6,0);
  group.add(shell);
  group.updateMatrixWorld(true);
  return {shell,door:{id,kind:'home',point:[x,2,4],normal:[0,1],width:1.14}};
}

test('different rich homes batch their original cladding and collidable eaves and porch roofs',()=>{
  const tile=new Group();
  const gable=home(tile,1266,0),hip=home(tile,1267,22);
  const doors=[gable.door,hip.door],snapshot=structuredClone(doors);
  const roofs=residentialRoofs(tile,[gable.shell,hip.shell],doors,new MeshStandardMaterial({vertexColors:true}),true);
  const roof=tile.getObjectByName(roofName),facade=tile.getObjectByName(facadeName);
  assert.deepEqual(doors,snapshot);
  assert.deepEqual(Array.from(roof.geometry.attributes.position.array),Array.from(roofs.points));
  assert.deepEqual(Array.from(roof.geometry.index.array),Array.from(roofs.faces));
  const bounds=roof.geometry.boundingSphere;
  assert.ok(bounds.radius>16);
  const positions=roof.geometry.attributes.position;
  assert.ok(Array.from({length:positions.count},(_,i)=>positions.getZ(i)).some(z=>z>4.75),'covered porch has a real projection');
  assert.ok(Array.from({length:positions.count},(_,i)=>positions.getX(i)).some(x=>x< -6.2),'wall eave extends past the footprint and is collidable');
  assert.ok(Array.from(facade.geometry.attributes.homeFinish.array).includes(3),'board-and-batten siding is assigned');
  assert.ok(Array.from(facade.geometry.attributes.homeFinish.array).includes(2),'lap siding is assigned');
  assert.ok(residentialGarage(gable.door),'the driveway can use the center of the modeled garage');
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  facade.material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/textureGrad\(map,houseTile/);
  setResidentialDetail(tile,false);
  assert.equal(facade.parent.visible,false);
  setResidentialDetail(tile,true);
  assert.equal(facade.parent.visible,true);
});

test('fresh Low retains the compact caps and leaves the detailed frontage disabled',()=>{
  const tile=new Group(),{shell,door}=home(tile,1266,0);
  residentialRoofs(tile,[shell],[door],new MeshStandardMaterial(),false);
  assert.equal(tile.getObjectByName(facadeName),undefined);
  const positions=tile.getObjectByName(roofName).geometry.attributes.position;
  for(let i=0;i<positions.count;i++)assert.ok(Math.abs(positions.getX(i))<=6&&Math.abs(positions.getZ(i))<=4);
});

test('driveway paving starts in line with the built garage and ends outside the road lanes',()=>{
  const tile=new Group(),{shell,door}=home(tile,1266,0);
  residentialRoofs(tile,[shell],[door],new MeshStandardMaterial(),true);
  const garage=residentialGarage(door);
  assert.ok(garage);
  const road={a:[-30,15],b:[30,15],width:5,kind:'residential'};
  const paving=new ReplicaResidentialPaving(()=>door.point[1]);
  paving.update(0,5,new Map([['tile',{data:{roads:[road],doors:[door],controls:[],sidewalks:[]}}]]),2,true);
  const {position}=paving.root.children[0].geometry.attributes;
  assert.ok(Math.abs(position.getX(1)-garage.x)<.01);
  assert.ok(Math.abs(position.getZ(1)-garage.z-1.25)<.01);
  assert.ok(position.getZ(position.count-2)<12.5);
  paving.dispose();
});

test('fits actual Northwest J Street façades and garages within the pinned archive',async t=>{
  const root=new URL('../public/replica/v1/',import.meta.url);
  let data,nav;
  try{
    data=await readFile(new URL('tiles/-1_-1.glb',root));
    nav=JSON.parse(await readFile(new URL('navigation/-1_-1.json',root),'utf8'));
  }catch(error){if(error.code==='ENOENT')return t.skip('Stage the pinned replica archive for actual façades');throw error;}
  const chunkLength=data.readUInt32LE(12), gltf=JSON.parse(data.subarray(20,20+chunkLength).toString());
  const at=28+chunkLength;
  const load=id=>{
    const a=gltf.accessors[id],v=gltf.bufferViews[a.bufferView];
    const base=at+(a.byteOffset??0)+(v.byteOffset??0), dims=a.type==='VEC3'?3:1;
    const width=a.componentType===5123?2:4, stride=v.byteStride??(width*dims);
    const get=a.componentType===5123?'readUInt16LE':a.componentType===5125?'readUInt32LE':'readFloatLE';
    return Array.from({length:a.count*dims},(_,i)=>data[get](base+Math.floor(i/dims)*stride+(i%dims)*width));
  };
  const mockTile=new Group();
  for(const node of gltf.nodes){
    if(node.extras?.group!=='buildings'||node.mesh===undefined)continue;
    for(const {attributes, indices, material} of gltf.meshes[node.mesh].primitives){
      if(!/^(?:Ortho |Roof seam sheet)/.test(gltf.materials[material]?.name??''))continue;
      const roof=new BufferGeometry();
      roof.setAttribute('position',new Float32BufferAttribute(load(attributes.POSITION),3));
      roof.setIndex(load(indices));
      mockTile.add(new Mesh(roof,new MeshStandardMaterial()));
    }
  }
  assert.ok(residentialRoofs(mockTile,[...mockTile.children],nav.doors,new MeshStandardMaterial(),true));
  const subject=nav.doors.find(door=>door.id===1265);
  const facade=mockTile.getObjectByName(facadeName);
  const positions=facade.geometry.attributes.position;
  let nearby=0, entryOverlay=0;
  for(let i=0;i<positions.count;i++){
    if(Math.abs(positions.getX(i)-subject.point[0])<1&&Math.abs(positions.getZ(i)-subject.point[2])<7)nearby++;
    if(positions.getX(i)<-791.34&&Math.abs(positions.getZ(i)-subject.point[2])<.65&&
      positions.getY(i)>subject.point[1]+.12&&positions.getY(i)<subject.point[1]+2.15)entryOverlay++;
  }
  assert.ok(nearby>=28,'the fixed driveway view sees remodeled frontage on the actual target building');
  assert.ok(entryOverlay>=12,'the paneled entrance sits ahead of the existing mapped blue leaf');
  assert.ok(residentialGarage(subject),'the featured house has its own registered modeled garage');
});
