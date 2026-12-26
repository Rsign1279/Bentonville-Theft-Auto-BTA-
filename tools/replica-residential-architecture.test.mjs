import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,PlaneGeometry,Raycaster,ShaderLib,Vector3} from 'three';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export {residentialRoofs} from './src/world/replicaResidentialRoofs';
    export {homeStyle,residentialGarage,setResidentialDetail} from './src/world/replicaResidentialFronts';
    export {ReplicaResidentialPaving} from './src/world/replicaResidentialPaving';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  }}],
});
const {residentialRoofs,homeStyle,residentialGarage,setResidentialDetail,ReplicaResidentialPaving}=await import(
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
  assert.match(shader.fragmentShader,/houseReliefWeight/);
  assert.match(shader.fragmentShader,/dFdx\(houseRelief\)/);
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

test('the casings project in front of glass and the opening has no cladding across it',()=>{
  const tile=new Group(),{shell,door}=home(tile,1265,0);
  residentialRoofs(tile,[shell],[door],new MeshStandardMaterial(),true);
  tile.updateMatrixWorld(true);
  const facade=tile.getObjectByName(facadeName);
  const windows=tile.getObjectByName('Recessed residential glass');
  const {position,normal}=windows.geometry.attributes;
  const middle=new Vector3(),sample=new Vector3();
  for(let i=0;i<4;i++)middle.addScaledVector(sample.fromBufferAttribute(position,i),.25);
  const outward=new Vector3().fromBufferAttribute(normal,0);
  const ray=new Raycaster(middle.clone().add(outward),outward.clone().negate());
  const frame=facade.geometry.attributes.position;
  const projection=(i,attribute)=>sample.fromBufferAttribute(attribute,i).sub(middle).dot(outward);
  assert.ok(Array.from({length:frame.count},(_,i)=>projection(i,frame)).some(depth=>depth>.13));
  const sill=Math.min(...Array.from({length:4},(_,i)=>position.getY(i)));
  assert.ok(Array.from({length:frame.count},(_,i)=>i).some(i=>
    Math.abs(frame.getY(i)-sill+.012)<1e-4&&projection(i,frame)>.20),'the new sill physically projects beyond the recessed glass');
  assert.ok(Math.abs(ray.intersectObject(windows)[0].distance-1)<1e-5,'glass is hit at the registered aperture');
  const across=sample.fromBufferAttribute(position,1).sub(new Vector3().fromBufferAttribute(position,0));
  ray.ray.origin.addScaledVector(across,.26).add(new Vector3(0,.14,0));
  assert.ok(ray.intersectObject(facade).every(hit=>hit.distance>=1),'the newly cut cladding leaves a clear view of the recessed pane');
});

test('the residential barn-roof profile adds a real slope break while retaining its registered frontage',()=>{
  const tile=new Group(),{shell,door}=home(tile,1268,0);
  const collision=residentialRoofs(tile,[shell],[door],new MeshStandardMaterial(),true);
  const roof=tile.getObjectByName(roofName);
  const facade=tile.getObjectByName(facadeName);
  const position=roof.geometry.attributes.position;
  const levels=new Set();
  for(let i=0;i<position.count;i++){
    if(position.getY(i)>6.24)levels.add(position.getY(i).toFixed(2));
  }
  assert.ok(levels.size>=2,'the roof includes an intermediate pitch break below the ridge');
  assert.deepEqual(Array.from(position.array),Array.from(collision.points));
  assert.ok(Array.from(facade.geometry.attributes.homeFinish.array).includes(3),'upper facade uses separate vertical cladding');
  assert.ok(residentialGarage(door));
});

test('rich architecture reaches verified homes beyond the compact tile cap',()=>{
  const tile=new Group();
  const homes=Array.from({length:151},(_,i)=>home(tile,4000+i,i*22));
  const doors=homes.map(({door})=>door);
  const roofs=homes.map(({shell})=>shell);
  const compact=new Group(),rich=new Group();
  residentialRoofs(compact,roofs,doors,new MeshStandardMaterial(),false);
  residentialRoofs(rich,roofs,doors,new MeshStandardMaterial(),true);
  const compactBounds=compact.getObjectByName(roofName).geometry;
  const richBounds=rich.getObjectByName(facadeName).geometry;
  compactBounds.computeBoundingBox();
  richBounds.computeBoundingBox();
  assert.ok(compactBounds.boundingBox.max.x<149*22);
  assert.ok(richBounds.boundingBox.max.x>150*22,'the added shells retain fitted cladding');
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
  const glazing=mockTile.getObjectByName('Recessed residential glass').geometry.attributes.position;
  const panes=Array.from({length:glazing.count/4},(_,i)=>i*4);
  const [x,y,z]=subject.point;
  assert.ok(panes.some(i=>Math.abs(glazing.getX(i)-x)<.23&&Math.abs(glazing.getX(i+1)-x)<.23&&
    Math.abs(glazing.getZ(i)-z)<4.35&&Math.abs(glazing.getZ(i+1)-z)<4.35&&glazing.getY(i)<y+1.5&&
    Math.abs(glazing.getZ(i)-glazing.getZ(i+1))>1.75),'the driveway frontage keeps its wide recessed picture window');
});

test('plain gable homes get a ridge cap and a dormer that stays under the ridge with upward roof faces',()=>{
  const tile=new Group(),{shell,door}=home(tile,1266,0);
  residentialRoofs(tile,[shell],[door],new MeshStandardMaterial({vertexColors:true}),true);
  const geometry=tile.getObjectByName(roofName).geometry;
  const {position,color}=geometry.attributes;
  let top=-Infinity;
  for(let i=0;i<position.count;i++){
    assert.ok(Number.isFinite(position.getX(i)+position.getY(i)+position.getZ(i)));
    top=Math.max(top,position.getY(i));
  }
  // Shell sits at y 6; main ridge < 6 + 4 m; the cap adds 7 cm and dormer ridge stays below the main one.
  assert.ok(top<10.2,'nothing pokes above the main ridge');
  const tones=new Set();
  for(let i=0;i<color.count;i++)tones.add(color.getX(i).toFixed(3));
  assert.ok(tones.size>=5,'slopes, cap and dormer carry distinct tones');
});

test('the fitted Northwest J street row has different roof volumes and frontage rhythms',()=>{
  const rows=[1262,1263,1264,1265,1266,1267,1268,1269,1270,1271];
  const looks=rows.map(id=>homeStyle({id}));
  assert.deepEqual(new Set(looks.map(style=>style.roofForm)),new Set(['hip','gable','gambrel','saltbox']));
  assert.equal(new Set(looks.map(style=>style.frontage)).size,4);
  const corner=homeStyle({id:1280});
  assert.equal(corner.finish,1,'the corner ranch retains warm brick at the street');
  assert.equal(corner.roofForm,'hip','the corner ranch retains its hipped silhouette');
  for(const id of [1264,1265]){
    const tile=new Group(),{shell,door}=home(tile,id,0);
    const saved=structuredClone(door);
    const collision=residentialRoofs(tile,[shell],[door],new MeshStandardMaterial(),true);
    const {position}=tile.getObjectByName(roofName).geometry.attributes;
    const ridge=Math.max(...Array.from({length:position.count},(_,i)=>position.getY(i)));
    const offset=Array.from({length:position.count},(_,i)=>i)
      .filter(i=>Math.abs(position.getY(i)-ridge)<.01)
      .map(i=>Math.abs(position.getZ(i)));
    assert.ok(id===1264?offset.every(z=>z>1):offset.every(z=>z<.25));
    assert.deepEqual(Array.from(position.array),Array.from(collision.points));
    assert.deepEqual(door,saved);
  }
});

test('the two prominent brick houses preserve their original ridge heights and set-back ends',()=>{
  for(const id of [1265,1280]){
    const tile=new Group(),{shell,door}=home(tile,id,0);
    const collision=residentialRoofs(tile,[shell],[door],new MeshStandardMaterial(),true);
    const {position}=tile.getObjectByName(roofName).geometry.attributes;
    const highest=Math.max(...Array.from({length:position.count},(_,i)=>position.getY(i)));
    assert.ok(Math.abs(highest-(6.02+.66*4+.07))<.01);
    const ridge=Array.from({length:position.count},(_,i)=>i).filter(i=>Math.abs(position.getY(i)-highest)<.01);
    assert.ok(ridge.every(i=>Math.abs(position.getX(i))<3.1));
    assert.ok(ridge.every(i=>Math.abs(position.getZ(i))<.25));
    assert.deepEqual(Array.from(position.array),Array.from(collision.points));
  }
});

test('the Northwest J cottage keeps its brick finish and daylight glazing in the existing two frontage draws',()=>{
  const tile=new Group(),cottage=home(tile,1265,0),other=home(tile,1266,22);
  residentialRoofs(tile,[cottage.shell,other.shell],[cottage.door,other.door],new MeshStandardMaterial(),true);
  const facade=tile.getObjectByName(facadeName),glazing=tile.getObjectByName('Recessed residential glass');
  assert.equal(glazing.parent,facade.parent);
  const {position,homeFinish}=facade.geometry.attributes;
  const detailedBrick=Array.from(homeFinish.array,(kind,i)=>kind===6?i:null).filter(i=>i!==null);
  assert.ok(detailedBrick.length>24);
  assert.ok(detailedBrick.every(i=>Math.abs(position.getX(i))<6.5));
  const {position:panePosition,homeGlazing}=glazing.geometry.attributes;
  assert.equal(homeGlazing.count,panePosition.count);
  for(let i=0;i<homeGlazing.count;i++)assert.equal(homeGlazing.getX(i),Math.abs(panePosition.getX(i))<6.5?1:0);
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
  glazing.material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/vRoomStyle/);
  assert.match(shader.fragmentShader,/daylight,linen/);
});
