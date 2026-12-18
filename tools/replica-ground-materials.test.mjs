import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderLib, Texture, Vector3 } from 'three';

const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/world/replicaGroundMaterials.ts',import.meta.url))],
  bundle:true, platform:'node', format:'esm', write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {ReplicaGroundMaterials,makeReplicaGroundDetail,replicaGroundKind}
  =await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function primitive(group,name,{color=0x697272,map}={}){
  const geometry=new PlaneGeometry(5,2,2,2);
  geometry.rotateX(-Math.PI/2);
  const material=new MeshStandardMaterial({color,map:map??null});
  material.name=name;
  const mesh=new Mesh(geometry,material);
  mesh.userData.group=group;
  return mesh;
}

function shaderFor(mesh){
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  mesh.material.onBeforeCompile(shader,{});
  return shader;
}

test('pavement classification distinguishes installed ground from cars, water and facade finishes',()=>{
  assert.equal(replicaGroundKind('paving','Street pavement'),'asphalt');
  assert.equal(replicaGroundKind('paving','Walk and sidewalk'),'concrete');
  assert.equal(replicaGroundKind('paving','Sidewalk curb face'),'curb');
  assert.equal(replicaGroundKind('paving','Natural trail'),'dirt');
  assert.equal(replicaGroundKind('paving','Pavement edge'),'gravel');
  assert.equal(replicaGroundKind('campus','west · turf'),'grass');
  assert.equal(replicaGroundKind('markings','Crossing • thermoplastic'),'paint');
  assert.equal(replicaGroundKind('markings','Crossing • pavers'),'concrete');
  assert.equal(replicaGroundKind('markings','Vehicle glazing'),undefined);
  assert.equal(replicaGroundKind('streetscape','Vehicle silver'),undefined);
  assert.equal(replicaGroundKind('buildings','Ortho 391168 E 4025344 N'),undefined);
  assert.equal(replicaGroundKind('terrain','Ortho 391168 E 4025344 N'),'terrain');
  assert.equal(replicaGroundKind('water','Water bank'),undefined);
});

test('packed maps are original, deterministic, filterable and contain useful variation in all channels',()=>{
  const a=makeReplicaGroundDetail('asphalt');
  const b=makeReplicaGroundDetail('asphalt');
  const concrete=makeReplicaGroundDetail('concrete');
  assert.equal(a.image.width,128);
  assert.equal(a.image.data.length,128*128*4);
  assert.ok(a.generateMipmaps);
  assert.deepEqual(a.image.data,b.image.data);
  assert.notDeepEqual(a.image.data,concrete.image.data);
  for(let component=0;component<4;component++){
    const unique=new Set(a.image.data.filter((_,i)=>i%4===component));
    assert.ok(unique.size>8,`non-flat channel ${component}`);
  }
  a.dispose();b.dispose();concrete.dispose();
});

test('compatible road meshes reduce draw count without moving a point or touching editable parking',()=>{
  const root=new Group(),tile=new Group();
  tile.position.set(8,36,-11);
  root.add(tile);
  const roads=[primitive('paving','Street pavement'),primitive('paving','Street pavement')];
  roads[1].position.set(10,.03,3);
  const pavement=primitive('paving','Walk and sidewalk');
  const paint=primitive('markings','Crossing • thermoplastic');
  const car=primitive('markings','Vehicle glazing');
  const ortho=new Texture();
  const terrain=primitive('terrain','Ortho 391168 E 4025344 N',{map:ortho});
  tile.add(...roads,pavement,car,paint,terrain);
  const attributes=roads.map(mesh=>mesh.geometry.getAttribute('position'));
  root.updateMatrixWorld(true);
  const original=roads.map((mesh,i)=>new Vector3().fromBufferAttribute(attributes[i],0).applyMatrix4(mesh.matrixWorld));
  const ground = new ReplicaGroundMaterials(true);
  ground.prepare(root,'near');
  const batch=root.children.find(node=>node.name==='Replica ground · asphalt');
  assert.ok(batch);
  const position=batch.geometry.getAttribute('position');
  assert.equal(position.count,attributes[0].count+attributes[1].count);
  const submitted=[0,attributes[0].count].map(index=>new Vector3().fromBufferAttribute(position,index));
  submitted.forEach((actual,i)=>assert.ok(actual.distanceTo(original[i])<1e-4));
  assert.deepEqual(tile.children,[pavement,car,paint,terrain]);
  assert.equal(car.material.name,'Vehicle glazing','original takeover registry node stays present');
  assert.equal(terrain.material.map,ortho,'the ground keeps its baked geographic colors');
  assert.doesNotMatch(shaderFor(batch).fragmentShader,/float grate/,'the software path omits distance decals');
  assert.match(shaderFor(pavement).fragmentShader,/float joint/,'concrete retains the paving joints');
  ground.dispose();
});

test('quality and rain adjust hardware ground uniforms without replacing materials or distant geometry',()=>{
  const root=new Group(),far=new Group();
  const asphalt=primitive('paving','Street pavement');
  const farGround=primitive('terrain','Ortho');
  root.add(asphalt);far.add(farGround);
  const material=farGround.material;
  const ground=new ReplicaGroundMaterials();
  ground.prepare(root,'near');
  ground.prepare(far,'far');
  const shader=shaderFor(asphalt);
  assert.equal(farGround.material,material);
  assert.match(shader.fragmentShader,/float grate/);
  assert.match(shader.fragmentShader,/float stain/);
  assert.match(shader.fragmentShader,/vec3 grainNormal/);
  assert.match(shader.fragmentShader,/reflectedLight.indirectDiffuse \*= mix/);
  ground.update(3,.65);
  assert.equal(shader.uniforms.replicaGroundTier.value,3);
  assert.equal(shader.uniforms.replicaGroundWet.value,.65);
  ground.dispose();
});

test('archived Square materials cover roads, curbs, sidewalks and painted crossings',async t=>{
  let file;
  try{file=await readFile(new URL('../public/replica/v1/tiles/0_-1.glb',import.meta.url));}
  catch(error){if(error.code==='ENOENT')return t.skip('Stage the hashed replica for the archived mapping check');throw error;}
  const json=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
  const kinds=new Set();
  for(const node of json.nodes){
    if(node.mesh===undefined)continue;
    for(const surface of json.meshes[node.mesh].primitives){
      const material=json.materials[surface.material];
      if(material)kinds.add(replicaGroundKind(node.extras?.group??'',material.name??''));
    }
  }
  for(const expected of ['terrain','asphalt','concrete','curb','gravel','dirt','paint'])assert.ok(kinds.has(expected),expected);
});

test('aerial ground grades the source map in place without new samplers or draw calls',()=>{
  const root=new Group();
  const photo=new Texture();
  const ground=primitive('terrain','Ortho 391168 E 4025344 N',{map:photo});
  const water=primitive('water','Lake water');
  const colors=ground.geometry.getAttribute('uv');
  root.add(ground,water);

  const materials=new ReplicaGroundMaterials();
  materials.prepare(root,'far');
  assert.deepEqual(root.children,[ground,water]);
  assert.equal(ground.geometry.getAttribute('uv'),colors);
  assert.equal(ground.material.map,photo);
  assert.match(shaderFor(ground).fragmentShader,/float liveGrass/);
  assert.doesNotMatch(shaderFor(ground).fragmentShader,/uniform sampler2D replicaGround/);
  assert.doesNotMatch(shaderFor(water).fragmentShader,/float liveGrass/);
  materials.dispose();
});

test('flight-height material preserves local photo contours and leaves Low shader keys intact',()=>{
  const app=new ReplicaGroundMaterials(true);
  const tiles=['near','far'].map(lod=>{
    const tile=new Group(),ground=primitive('terrain','Local NAIP map',{map:new Texture()});
    tile.add(ground);app.prepare(tile,lod);
    return {tile,ground};
  });
  const low=tiles.map(({ground})=>({key:ground.material.customProgramCacheKey(),source:shaderFor(ground).fragmentShader}));
  assert.ok(low.every(({source,key})=>!source.includes('fineSurvey')&&
    !source.includes('unchartedGround')&&!source.includes('parcelKey')&&!source.includes('openLand')&&
    key.startsWith('replica-ground-v4')));
  app.setSoftwareProfile(false,tiles.map(({tile})=>tile));
  for(const {ground,tile} of tiles){
    const shader=shaderFor(ground).fragmentShader;
    assert.match(shader,/classLight-softLight/);
    assert.match(shader,/diffuseColor\.rgb \*= 1\.0 \+ coverLift \* \(fineSurvey/);
    assert.match(shader,/mix\(diffuseColor\.rgb,unchartedGround,coverLift\*\.86\)/);
    assert.ok(shader.indexOf('unchartedGround')<shader.indexOf('float aerialInk'),'explicit surfaces override blended survey ground');
    assert.match(shader,/grainView/);
    assert.ok(shader.indexOf('if (coverLift > .04)')<shader.indexOf('vec3 openLand'));
    assert.match(shader,/gradeAmount = coverLift \* \(1\.-protectedWater\)/);
    assert.match(shader,/photoDetail\*coverLift/);
    assert.match(shader,/lotColor/);assert.match(shader,/aisleLane/);assert.match(shader,/wornYard/);
    assert.match(shader,/parcelKey=clamp\(surfaces\.r/);
    assert.match(shader,/aislePaint\*coverLift/);
    assert.deepEqual(tile.children,[ground]);
  }
  app.setSoftwareProfile(true,tiles.map(({tile})=>tile));
  assert.deepEqual(tiles.map(({ground})=>({key:ground.material.customProgramCacheKey(),source:shaderFor(ground).fragmentShader})),low);
  const proceduralTile=new Group(),procedural=primitive('terrain','Untextured terrain');
  proceduralTile.add(procedural);
  app.prepare(proceduralTile,'near');
  app.setSoftwareProfile(false,[proceduralTile]);
  assert.doesNotMatch(shaderFor(procedural).fragmentShader,/fineSurvey|vMapUv,1\.84/);
  app.dispose();
});

test('the richer asphalt material uses a larger atlas and distance-fades repairs and utility covers',()=>{
  const sample=software=>{
    const scene=new Group(),road=primitive('paving','Street pavement');
    scene.add(road);
    new ReplicaGroundMaterials(software).prepare(scene,'near');
    return shaderFor(road);
  };
  const low=sample(true),high=sample(false);
  assert.equal(low.uniforms.replicaGroundTexture.value.image.width,128);
  assert.equal(high.uniforms.replicaGroundTexture.value.image.width,256);
  assert.match(high.fragmentShader,/float repair/);
  assert.match(high.fragmentShader,/float tarLine/);
  assert.match(high.fragmentShader,/decalDistance/);
  assert.doesNotMatch(low.fragmentShader,/float repair|float tarLine|decalDistance/);
});

test('street-level concrete integrates its saw cuts in world metres and preserves compact pavement on a preset round trip',()=>{
  const app=new ReplicaGroundMaterials(true),tile=new Group();
  const walk=primitive('paving','Walk and sidewalk');
  tile.add(walk);
  app.prepare(tile,'near');
  const original=walk.geometry;
  const read=()=>({source:shaderFor(walk).fragmentShader,key:walk.material.customProgramCacheKey()});
  const low=read();
  assert.doesNotMatch(low.source,/jointDist|streetView|slabTint/);
  app.setSoftwareProfile(false,[tile]);
  const detailed=read();
  assert.match(detailed.source,/fwidth\(replicaGroundPoint\)/);
  assert.match(detailed.source,/min\(jointDist\+pixel,vec2\(\.027\)\)-max\(jointDist-pixel,vec2\(-\.027\)\)/);
  assert.match(detailed.source,/replicaMicro\*streetView/);
  assert.match(detailed.source,/float flight = smoothstep/,'the original flight treatment stays active beyond street height');
  assert.notEqual(detailed.key,low.key);
  app.setSoftwareProfile(true,[tile]);
  assert.deepEqual(read(),low);
  assert.equal(walk.geometry,original);
  app.dispose();
});

test('staggered commercial pours change only detailed Square and 8th Street concrete',()=>{
  const app=new ReplicaGroundMaterials(true);
  const tiles=['0_-1','1_0','-1_-1'].map(id=>{
    const walk=primitive('paving','Walk and sidewalk'),scene=new Group().add(walk);
    app.prepare(scene,'near',undefined,id);
    return {scene,walk};
  });
  const read=()=>tiles.map(({walk})=>{
    const {fragmentShader,uniforms}=shaderFor(walk);
    return {key:walk.material.customProgramCacheKey(),source:fragmentShader,commercial:uniforms.replicaCommercialSlabs?.value};
  });
  const compact=read();
  assert.deepEqual(compact[0],compact[1]);
  assert.deepEqual(compact[0],compact[2]);
  assert.equal(compact[0].commercial,undefined);
  assert.match(compact[0].source,/uniform float replicaGroundWet;\n +varying vec3 vReplicaGroundWorld;/);
  assert.doesNotMatch(compact[0].source,/float closeGrade|float sweep=/);
  app.setSoftwareProfile(false,tiles.map(({scene})=>scene));
  const [square,eighth,driveway]=read();
  assert.deepEqual(square,eighth);
  assert.equal(square.key,driveway.key,'detailed slab styles share one compiled program');
  assert.equal(square.source,driveway.source);
  assert.equal(square.commercial,true);
  assert.equal(driveway.commercial,false);
  assert.match(square.source,/float pour=coverHash\(vec2\(floor\(course\),23\.7\)\)/);
  assert.match(square.source,/aggregate\*closeGrade/);
  assert.match(driveway.source,/slabSize=vec2\(1\.88,1\.47\)/);
  app.setSoftwareProfile(true,tiles.map(({scene})=>scene));
  assert.deepEqual(read(),compact);
  app.dispose();
});

test('resident and future terrain follow repeated settings changes without rebuilding their meshes',()=>{
  const app=new ReplicaGroundMaterials(true),tile=new Group(),far=new Group();
  const road=primitive('paving','Street pavement');
  const ortho=primitive('terrain','Ortho 391168 E 4025344 N',{map:new Texture()});
  tile.add(road);far.add(ortho);
  app.prepare(tile,'near');
  app.prepare(far,'far');
  const submitted=[road.geometry,road.material,road.material.map];
  const shader=()=>shaderFor(road);
  assert.equal(shader().uniforms.replicaGroundTexture.value.image.width,128);
  assert.match(shaderFor(ortho).fragmentShader,/diffuseColor\.rgb \*= mix\(vec3\(\.79\)/);

  app.setSoftwareProfile(false,[tile,far]);
  app.update(3,0);
  assert.equal(shader().uniforms.replicaGroundTexture.value.image.width,256);
  assert.match(shader().fragmentShader,/float repair/);
  assert.match(shaderFor(ortho).fragmentShader,/float orthoLight/);
  const later=new Group(),soil=primitive('paving','Natural trail');
  later.add(soil);
  app.prepare(later,'near');
  assert.equal(shaderFor(soil).uniforms.replicaGroundTexture.value.image.width,256);

  app.setSoftwareProfile(true,[tile,later,far]);
  assert.equal(shader().uniforms.replicaGroundTexture.value.image.width,128);
  assert.doesNotMatch(shader().fragmentShader,/float repair/);
  assert.equal(shaderFor(soil).uniforms.replicaGroundTexture.value.image.width,128);
  assert.deepEqual([road.geometry,road.material,road.material.map],submitted);
  app.dispose();
});

test('survey lane wear stays aligned to pavement and does no rendering work on Auto Low',()=>{
  const app=new ReplicaGroundMaterials(true),tile=new Group();
  const road=primitive('paving','Street pavement');
  const walk=primitive('paving','Walk and sidewalk');
  tile.add(road,walk);
  app.prepare(tile,'near',{id:'0_0',roads:[
    {id:1,way:6,a:[-40,0],b:[40,0],width:8,kind:'street',name:'Fixture',oneWay:false,limit:10},
  ],sidewalks:[],lanes:[],doors:[],controls:[],water:[]});
  assert.equal(shaderFor(road).uniforms.replicaTrafficFinish,undefined);
  assert.equal(road.material.replicaTrafficTexture,undefined);

  app.setSoftwareProfile(false,[tile]);
  const shader=shaderFor(road),surface=shader.uniforms.replicaTrafficFinish.value;
  const domain=shader.uniforms.replicaTrafficProjection.value;
  assert.equal(surface,road.material.replicaTrafficTexture);
  assert.equal(shaderFor(walk).uniforms.replicaTrafficFinish,undefined);
  assert.equal(tile.children.length,2,'material update submits no new mesh');
  assert.match(shader.fragmentShader,/float tyreWear/);
  const {data,width}=surface.image;
  const texel=(x,z)=>4*(Math.floor((z-domain.y)*domain.w*width)*width+Math.floor((x-domain.x)*domain.z*width));
  assert.ok(data[texel(0,0)+3]>180,'mapped wear reaches the road');
  assert.equal(data[texel(0,6)+3],0,'wear stops at the road width');
  assert.notEqual(data[texel(0,-1.12)],data[texel(0,-2)],'wheel tracks vary across the lane');

  app.setSoftwareProfile(true,[tile]);
  assert.doesNotMatch(shaderFor(road).fragmentShader,/replicaTrafficFinish/);
  app.setSoftwareProfile(false,[tile]);
  assert.equal(shaderFor(road).uniforms.replicaTrafficFinish.value,surface,'repeated graphics changes reuse the baked atlas');
  app.dispose();
});

test('aerial atlas surfaces start only at rich presets and share the original draw',async()=>{
  const app=new ReplicaGroundMaterials(true),world=new Group(),tile=new Group(),photo=new Texture();
  const mesh=primitive('terrain','Local NAIP map',{map:photo});
  tile.add(mesh);world.add(tile);
  const hits=[];
  const canvas={getContext:()=>({setTransform(...args){hits.push(args);},beginPath(){},moveTo(){},lineTo(){},
    stroke(){hits.push('paint');},setLineDash(){}})};
  const priorDocument=globalThis.document;
  globalThis.document={createElement:()=>canvas};
  let requested=0;
  try{
    app.prepare(tile,'far');
    app.setOverview(async()=>{
      requested++;
      return [{a:{x:-2,z:0},b:{x:2,z:0},kind:'street'}];
    },[tile]);
    assert.equal(requested,0);
    assert.equal(shaderFor(mesh).uniforms.replicaSurfaceMask,undefined);
    app.setSoftwareProfile(false,[tile]);
    await new Promise(resolve=>setImmediate(resolve));
    const shader=shaderFor(mesh);
    assert.equal(requested,1);
    assert.equal(shader.uniforms.replicaSurfaceReady.value,1);
    assert.equal(shader.uniforms.replicaSurfaceMask.value.image.width,512);
    assert.equal(shader.uniforms.replicaSurfaceMask.value.flipY,false);
    assert.equal(hits.filter(hit=>hit==='paint').length,2);
    assert.deepEqual(tile.children,[mesh]);
    assert.equal(mesh.material.map,photo);
    assert.match(shader.fragmentShader,/waterInk/);
    app.setSoftwareProfile(true,[tile]);
    assert.equal(shaderFor(mesh).uniforms.replicaSurfaceMask,undefined);
    assert.deepEqual(tile.children,[mesh]);
  }finally{
    if(priorDocument===undefined)delete globalThis.document;
    else globalThis.document=priorDocument;
    app.dispose();
  }
});

test('paved Market aisles project on near terrain at rich presets without moving pavement or water',()=>{
  const app=new ReplicaGroundMaterials(true),tile=new Group(),photo=new Texture();
  const terrain=primitive('terrain','Local NAIP map',{map:photo});
  terrain.position.set(1415,40,-116);
  terrain.scale.set(24,1,80);
  const water=primitive('water','Natural creek');
  tile.add(terrain,water);
  const ink=[];
  const context={setTransform(){},beginPath(){},moveTo(){},lineTo(){},
    stroke(){ink.push(this.strokeStyle);}};
  const priorDocument=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>context})};
  try{
    app.prepare(tile,'near');
    assert.equal(ink.length,0);
    assert.equal(shaderFor(terrain).uniforms.replicaSurfaceMask,undefined);
    app.setSoftwareProfile(false,[tile]);
    const shader=shaderFor(terrain);
    assert.ok(ink.includes('#ff4400'),'verified asphalt centerlines are present');
    assert.ok(ink.includes('#ff99ff'),'illustrative stalls are narrower than the paved influence');
    assert.equal(shader.uniforms.replicaSurfaceReady.value,1);
    assert.match(shader.fragmentShader,/lawnLimit/);
    assert.equal(shaderFor(water).uniforms.replicaSurfaceMask,undefined);
    assert.deepEqual(tile.children,[terrain,water]);
    assert.equal(terrain.material.map,photo);
    app.setSoftwareProfile(true,[tile]);
    assert.equal(shaderFor(terrain).uniforms.replicaSurfaceMask,undefined);
  }finally{
    if(priorDocument===undefined)delete globalThis.document;
    else globalThis.document=priorDocument;
    app.dispose();
  }
});
