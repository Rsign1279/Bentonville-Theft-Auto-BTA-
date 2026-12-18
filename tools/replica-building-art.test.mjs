import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Raycaster, RepeatWrapping, ShaderLib, Texture, Vector3 } from 'three';
import { readArchiveModel } from './build-replica-architecture.mjs';

const { outputFiles:[bundle] }=await build({
  stdin:{contents:`export * from './src/world/replicaBuildingArt.ts';
    export { buildDowntownStorefronts } from './src/world/replicaDowntownStorefronts.ts';
    export { buildReplicaCorridorFacades } from './src/world/replicaCorridorFacades.ts';
    export { buildReplicaArchitecturalShells } from './src/world/replicaArchitecturalShells.ts';
    export { setReplicaCrystalDetail } from './src/world/replicaCrystalExteriors.ts';
    export { batchReplicaScenery } from './src/world/replicaSceneryBatches.ts';
    export { prepareReplicaSoftwareMaterials } from './src/world/replicaSoftwareMaterials.ts';`,
    resolveDir:fileURLToPath(new URL('../',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const { enhanceReplicaBuildings,enhanceReplicaCrystalCampus,showReplicaRoofDetail,setReplicaBuildingDetail,
  setReplicaFarBuildingDetail,setReplicaFacadeNight,prepareReplicaSoftwareMaterials,setReplicaCrystalDetail,batchReplicaScenery,
  buildReplicaArchitecturalShells,buildReplicaCorridorFacades,buildDowntownStorefronts }=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64')
);

function tileSurface(group, name, map, color=0xffffff, geometry=new PlaneGeometry(12,12)){
  const mesh=new Mesh(geometry,new MeshStandardMaterial({map,color}));
  mesh.userData.group=group;
  mesh.material.name=name;
  return mesh;
}

function repeatMap(){
  const texture=new Texture();
  texture.wrapS=texture.wrapT=RepeatWrapping;
  return texture;
}

test('rebuilds the ordinary building finish without altering its shell or its shared geographic terrain material',()=>{
  const tile=new Group(),ortho=new Texture(),stock=repeatMap();
  const terrain=tileSurface('terrain','Ortho 391168 E 4025344 N',ortho);
  const roof=tileSurface('buildings','Ortho 391168 E 4025344 N',ortho,0xffffff,terrain.geometry);
  roof.material=terrain.material;
  const lot=tileSurface('buildings','Facade and footing',stock,0xd29b7d);
  const siding=tileSurface('buildings','Facade and footing',stock,0xeee4d0);
  const artwork=tileSurface('landmarks','walmart_museum',repeatMap());
  tile.add(terrain,roof,lot,siding,artwork);
  const {geometry,material}=terrain;
  const illustratedMap=artwork.material.map;
  enhanceReplicaBuildings(tile,'near',true);
  assert.equal(tile.children.length,5,'Auto Low adds no draw');
  assert.equal(terrain.material,material);
  assert.equal(terrain.geometry,geometry);
  assert.equal(terrain.material.map,ortho);
  assert.equal(artwork.material.map,illustratedMap);
  assert.notEqual(roof.geometry,geometry);
  assert.equal(roof.geometry.index,geometry.index);
  assert.equal(roof.geometry.getAttribute('position'),geometry.getAttribute('position'));
  assert.notEqual(roof.geometry.getAttribute('uv'),geometry.getAttribute('uv'));
  assert.notEqual(roof.material.map,ortho);
  assert.notEqual(lot.material.map,stock);
  assert.equal(lot.material.map.image.width,128);
  assert.equal(lot.material.normalMap,null);
  assert.notDeepEqual(lot.material.map.image.data,siding.material.map.image.data);
});

test('retains hand-shaped roofs and enables original PBR materials and parallax windows on capable hardware',()=>{
  const tile=new Group(),roof=tileSurface('landmarks','roof_copper',null,0x939d9d);
  const wall=tileSurface('buildings','Facade and footing',repeatMap(),0xd29b7d);
  const stock=roof.geometry.getAttribute('position');
  const far=new Group(),skyline=tileSurface('skyline','Roof and wall tones',null);
  far.add(skyline);tile.add(roof,wall);
  const farSource=skyline.material;
  enhanceReplicaBuildings(far,'far',false);
  assert.equal(skyline.material,farSource);
  enhanceReplicaBuildings(tile,'near',false);
  assert.equal(roof.geometry.getAttribute('position'),stock,'Copper refinishes preserve landmark outlines');
  assert.equal(wall.material.map.image.width,256);
  assert.equal(wall.material.normalMap.image.width,256);
  assert.equal(wall.material.aoMap,wall.material.roughnessMap);
  assert.equal(wall.material.roughnessMap,wall.material.metalnessMap);
  assert.equal(wall.material.userData.replicaWindow,true);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  wall.material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/replicaRoom/);
  assert.match(shader.fragmentShader,/totalEmissiveRadiance \+=/);
  assert.equal(shader.uniforms.replicaAperture.value,wall.material.roughnessMap);
  setReplicaFacadeNight(.65);
  assert.equal(shader.uniforms.replicaWindowNight.value,.65);
  assert.ok(tile.children.length<=3,'detail meshes share one tile draw');
});

test('rich brick relief follows the surveyed wall and leaves its openings and Low profile intact',()=>{
  const tile=new Group(),wall=tileSurface('buildings','Facade and footing',repeatMap(),0xb16b4a);
  tile.add(wall);
  const {geometry}=wall;
  enhanceReplicaBuildings(tile,'near',true);
  const compact=wall.material;
  const make=()=>({uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader});
  const low=make();
  compact.onBeforeCompile(low,{});
  assert.doesNotMatch(low.fragmentShader,/masonryTangent|sillRunoff/);
  setReplicaBuildingDetail(tile,true);
  const rich=make();
  wall.material.onBeforeCompile(rich,{});
  assert.match(rich.fragmentShader,/brickRun=dot\(vReplicaBuilding.xz,masonryTangent\)/);
  assert.match(rich.fragmentShader,/wallOnly\*\(courseDetail/);
  assert.match(rich.fragmentShader,/sillRunoff/);
  assert.equal(wall.geometry,geometry);
  setReplicaBuildingDetail(tile,false);
  assert.equal(wall.material,compact);
});

test('surveyed shell skin creates physical window recesses and stays clear of an existing approach',()=>{
  const tile=new Group();
  const wall=tileSurface('buildings','Facade and footing',repeatMap(),0xae7658,new PlaneGeometry(18,9));
  wall.position.set(817,48.5,-1100);
  tile.add(wall);
  const door={id:121,kind:'shop',point:[817,44,-1099.9],normal:[0,1],width:1.6};
  const source=wall.geometry;
  enhanceReplicaBuildings(tile,'near',true,false,[door]);
  assert.equal(tile.getObjectByName('Replica architectural shells'),undefined);
  setReplicaBuildingDetail(tile,true);
  const architecture=tile.getObjectByName('Replica architectural shells');
  const replacement=architecture?.children[0];
  assert.ok(replacement?.geometry.index.count>300,'all sampled bays contribute fitted faces');
  const positions=replacement.geometry.attributes.position,surfaces=replacement.geometry.attributes.replicaShellSurface;
  const glass=[],stone=[];
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    assert.ok(Math.abs(x-817)>1.1||y>46.3,'the mapped doorway stays open');
    if(surfaces.getX(i)===4)glass.push(z);
    if(surfaces.getX(i)===1||surfaces.getX(i)===2||surfaces.getX(i)===3)stone.push(z);
  }
  assert.ok(glass.length>16);
  assert.ok(Math.max(...glass)+.07<Math.min(...stone),'glass lies behind the solid cladding');
  assert.ok(Math.min(...glass)>-1100,'the glass overlays its existing shell');
  assert.equal(wall.geometry,source);
  setReplicaBuildingDetail(tile,false);
  assert.equal(architecture.parent.visible,false);
  setReplicaBuildingDetail(tile,true);
  assert.equal(tile.getObjectByName('Replica architectural shells'),architecture);
  assert.equal(architecture.parent.visible,true);
});

test('the archive supplies fitted architectural faces across multiple downtown view cells',async t=>{
  const root=new URL('../public/replica/v1/',import.meta.url);
  let bytes,nav;
  try{
    bytes=await readFile(new URL('tiles/0_-1.glb',root));
    nav=JSON.parse(await readFile(new URL('navigation/0_-1.json',root),'utf8'));
  }catch(error){if(error.code==='ENOENT')return t.skip('Stage the replica archive for real surveyed charts');throw error;}
  const jsonLength=bytes.readUInt32LE(12);
  const asset=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
  const read=index=>{
    const a=asset.accessors[index],view=asset.bufferViews[a.bufferView];
    const start=28+jsonLength+(view.byteOffset??0)+(a.byteOffset??0);
    const size=a.type==='VEC3'?3:1;
    const stride=a.componentType===5123?2:4;
    const load=a.componentType===5123?'readUInt16LE':a.componentType===5125?'readUInt32LE':'readFloatLE';
    return Array.from({length:a.count*size},(_,i)=>bytes[load](start+i*stride));
  };
  const scene=new Group(),group=new Group(),sources=[];
  for(const node of asset.nodes){
    const layer=node.extras?.group;
    if((layer!=='buildings'&&layer!=='new_shells')||node.mesh===undefined)continue;
    for(const {attributes,indices,material} of asset.meshes[node.mesh].primitives){
      const name=asset.materials[material]?.name;
      if(name!==(layer==='buildings'?'Facade and footing':'Painted lap siding'))continue;
      const geometry=new BufferGeometry();
      geometry.setAttribute('position',new Float32BufferAttribute(read(attributes.POSITION),3));
      geometry.setIndex(read(indices));
      const mesh=tileSurface(layer,name,repeatMap(),0xcaa171,geometry);
      scene.add(mesh);
      if(layer==='buildings')sources.push({mesh,finish:'brick'});
    }
  }
  const covered=buildReplicaArchitecturalShells(scene,group,sources,nav.doors,{value:0});
  const walls=[...covered.values()].reduce((sum,wall)=>sum+wall.size,0);
  const faces=group.children.reduce((sum,part)=>sum+part.geometry.index.count/3,0);
  assert.ok(walls>=35,`expected broad surveyed wall coverage, found ${walls} charts in ${group.children.length} cells (${faces} faces)`);
  const masks=group.children.flatMap(mesh=>Array.from(mesh.geometry.attributes.replicaShellSurface.array));
  assert.ok(masks.includes(4),'recessed glazing is present in the authored wall bounds');
  assert.ok(group.children.length>=5&&group.children.length<=80,'spatial batches cover multiple cells without one draw per wall');
  assert.ok(group.children.every(child=>child.material===group.children[0].material),'tile batches share one surface program');
  const anchor=[4038,4044,4050,4056,4062,4068];
  const camera=new PerspectiveCamera(59,16/9,.07,2400);
  camera.position.set(553.48,46.45,-905.43);
  camera.lookAt(569,47,-950);
  camera.updateMatrixWorld(true);
  const frontage=[...covered].find(([mesh,indices])=>{
    if(!anchor.every(at=>indices.has(at)))return false;
    const index=mesh.geometry.index,position=mesh.geometry.attributes.position;
    return anchor.every(at=>{
      const center=new Vector3(),point=new Vector3();
      for(let i=0;i<6;i++)center.add(point.fromBufferAttribute(position,index.getX(at+i)));
      center.multiplyScalar(1/6).project(camera);
      return Math.abs(center.x)<.35&&Math.abs(center.y)<.25;
    });
  });
  assert.ok(frontage,'all six downtown backdrop charts are clad from the fixed Square camera');
  let segmentalHeads=0;
  for(const {geometry} of group.children){
    const {position,replicaShellSurface:surface}=geometry.attributes,{index}=geometry;
    for(let at=0;at<index.count;at+=3){
      const a=index.getX(at),b=index.getX(at+1),c=index.getX(at+2);
      const x=position.getX(a),y=position.getY(a),z=position.getZ(a);
      if(x<572.55||x>619||z<-1003.5||z>-1002.45||y<46.6||y>48.45||surface.getX(a)!==2)continue;
      const along=Math.abs(x-position.getX(b)),rise=Math.abs(y-position.getY(b));
      if(along>.32&&along<.69&&rise>.06&&rise<.24&&position.getY(c)>position.getY(b)+.12)segmentalHeads++;
    }
  }
  assert.ok(segmentalHeads>=20,'the Square has sloped cast-stone window heads rather than a repeated rectangle');
  const lap=[...covered].find(([mesh])=>mesh.material.name==='Painted lap siding');
  assert.ok(lap?.[1].has(480)&&lap[1].has(486)&&masks.includes(5),'lap-siding frontage uses its own fitted material');
  const entry=nav.doors.find(door=>door.key==='AGIO1577001');
  const [x,y,z]=entry.point,[nx,nz]=entry.normal;
  const outward=new Vector3(nx,0,nz);
  const approach=new Vector3(x,y+1,z).addScaledVector(outward,.9);
  const ray=new Raycaster(approach,outward.clone().negate(),0,1.4);
  assert.deepEqual(ray.intersectObjects(group.children),[],'the lap-siding shell leaves its surveyed doorway open');
});

test('explicit software Ultra keeps one rooftop equipment batch and adds packed roof materials',()=>{
  const tile=new Group();
  for(let n=0;n<24;n++){
    const roof=new PlaneGeometry(20,20).rotateX(-Math.PI/2);
    const surface=tileSurface('buildings','Roof seam sheet 1',null,0xffffff,roof);
    surface.position.set(n*29,9,n*13);
    tile.add(surface);
  }
  const [roof]=tile.children;
  enhanceReplicaBuildings(tile,'near',true,true);
  const extras=tile.children.filter(mesh=>mesh.isInstancedMesh);
  assert.equal(extras.length,1);
  assert.ok(extras[0].count>0&&extras[0].count<=16);
  assert.equal(roof.material.normalMap.image.width,256);
  assert.equal(roof.material.roughnessMap.image.width,256);
  assert.equal(roof.material.map.image.width,256);
  assert.ok(roof.material.customProgramCacheKey().includes('replica-exterior-p5'));
});

test('switching software Ultra on and off reuses the rooftop geometry and keeps the original texture handles',()=>{
  const tile=new Group();
  for(let n=0;n<24;n++){
    const roof=new PlaneGeometry(20,20).rotateX(-Math.PI/2);
    const surface=tileSurface('buildings','Roof seam sheet 1',null,0xffffff,roof);
    surface.position.set(n*29,9,n*13);
    tile.add(surface);
  }
  enhanceReplicaBuildings(tile,'near',true);
  const map=tile.children[0].material.map;
  showReplicaRoofDetail(tile,false);
  assert.equal(tile.children.filter(mesh=>mesh.isInstancedMesh).length,0);
  showReplicaRoofDetail(tile,true);
  const [detail]=tile.children.filter(mesh=>mesh.isInstancedMesh);
  assert.ok(detail.visible);
  showReplicaRoofDetail(tile,false);
  assert.equal(detail.visible,false);
  showReplicaRoofDetail(tile,true);
  assert.deepEqual(tile.children.filter(mesh=>mesh.isInstancedMesh),[detail]);
  assert.ok(detail.visible);
  assert.equal(tile.children[0].material.map,map);
});

test('shares procedural pixels across tile evictions while giving each tile its own disposable handles',()=>{
  const tileA=new Group(),tileB=new Group();
  const wallA=tileSurface('buildings','Facade and footing',repeatMap(),0xeee4d0);
  const wallB=tileSurface('buildings','Facade and footing',repeatMap(),0xeee4d0);
  tileA.add(wallA);tileB.add(wallB);
  enhanceReplicaBuildings(tileA,'near',true);enhanceReplicaBuildings(tileB,'near',true);
  const first=wallA.material.map,second=wallB.material.map;
  assert.notEqual(first,second);
  assert.equal(first.source,second.source);
  first.dispose();
  assert.equal(second.image.width,128);
  enhanceReplicaBuildings(tileB,'near',true);
  assert.equal(wallB.material.map,second);
});

test('Crystal Bridges keeps its glass and modeled profiles when masonry and copper are refinished',()=>{
  const scene=new Group();
  const base=tileSurface('campus','crystal · Gallery concrete',null,0xc2c5ba);
  const roof=tileSurface('campus','crystal · Copper standing seam',null,0x75625c);
  const glass=tileSurface('campus','crystal · Gallery glass 0',null,0x335481);
  const unrelated=tileSurface('building','crystal · Gallery concrete',null,0x9da48b);
  scene.add(base,roof,glass,unrelated);
  const concrete=base.material,glazing=glass.material;
  const wallPositions=base.geometry.getAttribute('position');
  const roofPositions=roof.geometry.getAttribute('position');
  enhanceReplicaCrystalCampus(scene,'near',true);
  assert.equal(base.material,concrete,'Auto Low keeps the original campus batch');
  enhanceReplicaCrystalCampus(scene,'near',true,true);
  assert.notEqual(base.material,concrete);
  assert.ok(base.material.map.isDataTexture);
  assert.notDeepEqual(base.material.map.image.data,roof.material.map.image.data);
  assert.equal(base.geometry.getAttribute('position'),wallPositions);
  assert.equal(roof.geometry.getAttribute('position'),roofPositions);
  assert.equal(glass.material,glazing);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  glass.material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/canopyReflection/);
  assert.equal(glass.material.roughness,.29);
  const copperShader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  roof.material.onBeforeCompile(copperShader,{});
  assert.match(copperShader.vertexShader,/replicaCopperPosition=\(modelMatrix\*vec4\(position,1\.\)\)\.xyz/);
  assert.match(copperShader.fragmentShader,/mix\(bronze,patina,rain\)/);
  assert.equal(roof.material.normalMap.isDataTexture,true,'the relief survives the new copper weathering');
  setReplicaCrystalDetail(scene,false);
  assert.equal(copperShader.uniforms.replicaCopperDetail.value,0);
  setReplicaCrystalDetail(scene,true);
  assert.equal(copperShader.uniforms.replicaCopperDetail.value,1);
  assert.equal(unrelated.material.map,null);
});

test('Crystal copper keeps its original Low material and remains available after switching quality',()=>{
  const scene=new Group();
  const roof=tileSurface('campus','crystal · Weathered copper',null,0x655b59);
  const original=roof.material;
  scene.add(roof,...Array.from({length:3},()=>tileSurface('campus','neutral stone',null)));
  enhanceReplicaCrystalCampus(scene,'near',true,false);
  batchReplicaScenery(scene);
  assert.equal(roof.material,original);
  assert.equal(roof.parent,scene);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  prepareReplicaSoftwareMaterials(scene,'near',true);
  roof.material.onBeforeCompile(shader,{});
  assert.match(shader.vertexShader,/vReplicaFastLight/);
  assert.equal(shader.uniforms.replicaCopperDetail.value,0);
  setReplicaCrystalDetail(scene,true);
  assert.equal(shader.uniforms.replicaCopperDetail.value,1);
  setReplicaCrystalDetail(scene,false);
  assert.equal(shader.uniforms.replicaCopperDetail.value,0);
});

test('rich façade joinery fits complete wall apertures behind raised sills and clears mapped doors',()=>{
  const tile=new Group(),chart=new PlaneGeometry(8,6);
  const uv=chart.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*2,(1-uv.getY(i))*2);
  const wall=tileSurface('buildings','Facade and footing',repeatMap(),0xcaa171,chart);
  wall.position.y=3;
  tile.add(wall);
  const original=wall.geometry.getAttribute('position');
  const doors=[{id:700,kind:'shop',point:[-2,0,.13],normal:[0,1],width:1.10}];
  enhanceReplicaBuildings(tile,'near',true,false,doors);
  assert.equal(tile.getObjectByName('Replica facade joinery'),undefined);
  setReplicaBuildingDetail(tile,true);
  const group=tile.getObjectByName('Replica facade joinery');
  const [frames,panes]=group.children;
  assert.equal(panes.count,3,'complete supported bays survive outside the mapped ground-floor door');
  assert.ok(frames.count>=panes.count*5&&frames.count<=panes.count*8);
  assert.equal(wall.geometry.getAttribute('position'),original);
  const mat=new Matrix4();
  for(let i=0;i<panes.count;i++){
    panes.getMatrixAt(i,mat);
    const [x,y,z]=mat.elements.slice(12,15);
    assert.ok(Math.abs(z-.027)<.001);
    assert.ok(Math.abs(x+2)>1||y>3,'pane stays off the ground-floor door');
  }
  frames.getMatrixAt(3,mat);
  assert.ok(mat.elements[14]>.075,'the sill projects beyond the pane');
  const shader={uniforms:{},vertexShader:ShaderLib.basic.vertexShader,fragmentShader:ShaderLib.basic.fragmentShader};
  panes.material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/reflect\(-view,replicaWindowNormal\)/);
  assert.match(shader.fragmentShader,/replicaPaneUV-clamp/);
  setReplicaBuildingDetail(tile,false);
  assert.equal(group.visible,false);
  setReplicaBuildingDetail(tile,true);
  assert.equal(tile.getObjectByName('Replica facade joinery'),group);
  assert.equal(group.visible,true);
});

test('downtown display furnishings sit behind the glass and remain outside the mapped doorway',()=>{
  const tile=new Group(),chart=new PlaneGeometry(8,8);
  const uv=chart.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*2,1.2-uv.getY(i)*2.4);
  const wall=tileSurface('buildings','Facade and footing',repeatMap(),0xcaa171,chart);
  wall.position.set(553,49,-920);
  tile.add(wall);
  const door={id:701,kind:'shop',point:[551,45,-919.87],normal:[0,1],width:1.10};
  enhanceReplicaBuildings(tile,'near',true,false,[door]);
  assert.equal(tile.getObjectByName('Dimensional downtown displays'),undefined);
  setReplicaBuildingDetail(tile,true);
  const displays=tile.getObjectByName('Dimensional downtown displays');
  const panes=displays.getObjectByName('Clear recessed storefront glazing');
  const fittings=displays.getObjectByName('Storefront joinery and display fittings');
  const canopies=displays.getObjectByName('Projected fabric awnings');
  assert.ok(panes.material.transparent&&panes.material.opacity<.4);
  assert.equal(panes.material.depthWrite,false);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  panes.material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/displayFresnel=pow\(clamp\(1\.0-face,0\.0,1\.0\),5\.0\)/);
  assert.match(shader.fragmentShader,/diffuseColor\.a=mix\(\.10,\.44,displayFresnel\)/,'the display stays clear head on');
  assert.match(shader.fragmentShader,/outgoingLight=mix\(mirror\*\.76,outgoingLight,\.15\)/);
  try{
    setReplicaFacadeNight(.8);
    assert.equal(shader.uniforms.replicaJoineryNight.value,.8,'existing glass follows the shared dusk without a new material');
  }finally{
    setReplicaFacadeNight(0);
  }
  const matrix=new Matrix4();
  const groundPanes=Array.from({length:panes.count},(_,i)=>{
    panes.getMatrixAt(i,matrix);
    return matrix.elements.slice(12,15);
  }).filter(([,y])=>y<49);
  assert.equal(groundPanes.length,1);
  const [[x,,z]]=groundPanes;
  assert.ok(x>554&&Math.abs(z+919.597)<.001);
  assert.ok(fittings.count>=20);
  assert.ok(canopies.count>=2);
  const depths=Array.from({length:fittings.count},(_,i)=>{
    fittings.getMatrixAt(i,matrix);
    return matrix.elements[14];
  });
  assert.ok(depths.some(depth=>depth<z-.2),'the display furniture is behind the glass');
  assert.ok(depths.some(depth=>depth>z),'the outer frame projects forward of the pane');
  const displayFill=fittings.geometry.getAttribute('storefrontFill');
  assert.equal(displayFill.count,fittings.count);
  for(const [i,depth] of depths.entries()){
    const fill=displayFill.getX(i);
    if(depth>=z)assert.equal(fill,0,'exterior joinery receives no interior lighting');
    else assert.ok(fill>=0&&fill<=.25,'display fill stays within its indoor light budget');
  }
  assert.ok(depths.some((depth,i)=>depth<z&&displayFill.getX(i)>0),'display surfaces receive warm bounced light');
  const displayShader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  fittings.material.onBeforeCompile(displayShader,{});
  assert.match(displayShader.fragmentShader,/totalEmissiveRadiance\+=diffuseColor\.rgb/);
  assert.equal(displayShader.uniforms.storefrontDisplayNight,shader.uniforms.replicaJoineryNight);
  setReplicaBuildingDetail(tile,false);
  assert.equal(displays.parent.visible,false);
  setReplicaBuildingDetail(tile,true);
  assert.equal(tile.getObjectByName('Dimensional downtown displays'),displays);
});

test('the Museum cafe uses existing bounced light for interior stock and keeps the glass and exterior trim unlit',()=>{
  const batch=buildDowntownStorefronts([{
    center:new Vector3(0,0,0),normal:new Vector3(0,0,1),width:1.05,height:2.4,ground:true,museum:true,
  }],new Matrix4());
  const pane=batch.getObjectByName('Clear recessed storefront glazing');
  const matrix=new Matrix4();
  pane.getMatrixAt(0,matrix);
  const glass=matrix.elements[14];
  assert.equal(pane.count,1);
  assert.equal(pane.material.depthWrite,false);
  assert.equal(pane.geometry.getAttribute('storefrontFill'),undefined);
  const fittings=batch.getObjectByName('Storefront joinery and display fittings');
  const trimFill=fittings.geometry.getAttribute('storefrontFill');
  let illuminated=0;
  for(let i=0;i<fittings.count;i++){
    fittings.getMatrixAt(i,matrix);
    const fill=trimFill.getX(i);
    if(matrix.elements[14]>=glass)assert.equal(fill,0);
    if(fill>0)illuminated++;
  }
  assert.ok(illuminated>20,'the stock, counters and shelves receive fill');
  const ceramics=batch.getObjectByName('Turned ceramic and lidded display containers');
  assert.ok(ceramics.geometry.getAttribute('storefrontFill').array.every(fill=>fill>.19&&fill<.23));
});

test('pinned Square tile contains the mapped roof, repeat wall and preserved authored fronts',async t=>{
  let file;
  try{file=await readFile(new URL('../public/replica/v1/tiles/0_-1.glb',import.meta.url));}
  catch(error){if(error.code==='ENOENT')return t.skip('Stage the replica archive for the source coverage check');throw error;}
  const asset=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
  const entries=new Set();
  for(const node of asset.nodes){
    if(node.mesh===undefined)continue;
    for(const {material:index} of asset.meshes[node.mesh].primitives){
      const material=asset.materials[index];
      if(!material)continue;
      const name=material.name.replace(/^Ortho .*/,'Ortho');
      entries.add(node.extras?.group+':'+name);
    }
  }
  for(const entry of ['buildings:Ortho','buildings:Roof seam sheet 1','buildings:Facade and footing',
    'landmarks:walmart_museum','landmarks:courthouse','landmarks:roof_white'])assert.ok(entries.has(entry),entry);
});


test('fits a collidable roof pitch over a verified detached home without moving the building or its entrance',()=>{
  const tile=new Group();
  const footprint=new PlaneGeometry(8,12).rotateX(-Math.PI/2);
  const roof=tileSurface('buildings','Ortho synthetic',new Texture(),0xffffff,footprint);
  roof.position.set(-10,6,23);
  tile.add(roof);
  const unmapped=tileSurface('buildings','Ortho civic',new Texture(),0xffffff,
    new PlaneGeometry(10,12).rotateX(-Math.PI/2));
  unmapped.position.set(30,6,23);
  tile.add(unmapped);
  const doors=[
    {id:34,kind:'home',point:[-6,2,23],normal:[1,0]},
    {id:35,kind:'school',point:[35,2,23],normal:[1,0]},
  ];
  const snapshot=structuredClone(doors);
  const collision=enhanceReplicaBuildings(tile,'near',true,false,doors);
  assert.ok(collision.points instanceof Float32Array);
  assert.ok(collision.faces instanceof Uint32Array);
  assert.deepEqual(doors,snapshot);
  assert.equal(roof.geometry.getAttribute('position'),footprint.getAttribute('position'));
  assert.equal(roof.position.y,6);
  const batch=tile.children.find(node=>node.name==='Residential roof pitches and gables');
  assert.ok(batch,'the visible addition belongs to the same near tile as its collider');
  const positions=batch.geometry.getAttribute('position');
  const renderVertices=[];
  for(let i=0;i<positions.count;i++)renderVertices.push(positions.getX(i),positions.getY(i),positions.getZ(i));
  assert.deepEqual(renderVertices,Array.from(collision.points));
  assert.ok(renderVertices.some((value,i)=>i%3===1&&value>7),'the cap has a silhouette above its flat eaves');
  for(let i=0;i<positions.count;i++){
    assert.ok(positions.getX(i)>=-14&&positions.getX(i)<=-6,'the roof never projects over the entrance');
    assert.ok(positions.getZ(i)>=17&&positions.getZ(i)<=29,'the roof preserves the mapped footprint');
  }
});

test('gives the distant skyline an independent roof palette while retaining its authored triangles',()=>{
  const tile=new Group();
  const skyline=tileSurface('skyline','Roof and wall tones',null);
  const group=skyline.geometry;
  group.setAttribute('color',new Float32BufferAttribute(new Float32Array(12).fill(.4),3));
  tile.add(skyline);
  const original=group.getAttribute('position');
  const mat=skyline.material;
  const compactKey=mat.customProgramCacheKey();
  enhanceReplicaBuildings(tile,'far',true);
  assert.equal(mat.customProgramCacheKey(),compactKey,'Auto Low keeps the archive skyline shader');
  const result=enhanceReplicaBuildings(tile,'far',true,true);
  assert.equal(result,undefined);
  assert.equal(group.getAttribute('position'),original);
  assert.equal(skyline.material,mat);
  assert.equal(tile.children.length,1);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  mat.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/roofColor/);
  assert.match(shader.fragmentShader,/cross\(dFdx\(vReplicaMassingPosition\),dFdy\(vReplicaMassingPosition\)\)/);
  assert.match(shader.fragmentShader,/roofPixel = fwidth\(roofMeters\)/);
  assert.match(shader.fragmentShader,/replicaRoofSeam\(lay,\.052,roofPixel\.y\*4\.8\)/);
  assert.match(shader.fragmentShader,/replicaRoofSeam\(roofMeters\.y\*\.39,\.015,roofPixel\.y\*\.39\)/);
  assert.match(shader.fragmentShader,/roughnessFactor = mix\(roughnessFactor,roofRoughness,roofMask\)/);
  assert.match(shader.fragmentShader,/metalnessFactor = mix\(metalnessFactor,step\(4\.5,roofFamily\)\*\.24,roofMask\)/);
  assert.match(shader.vertexShader,/vReplicaMassingPosition/);
});

test('reuses distinct far roof handles across the resident Auto Low and Ultra shader switch',()=>{
  const tile=new Group();
  const geometry=new PlaneGeometry(18,16).rotateX(-Math.PI/2);
  geometry.setAttribute('color',new Float32BufferAttribute(new Float32Array(12).fill(.44),3));
  const skyline=tileSurface('skyline','Roof and wall tones',null,0xffffff,geometry);
  tile.add(skyline);
  const compact=skyline.material;
  enhanceReplicaBuildings(tile,'far',true);
  prepareReplicaSoftwareMaterials(tile,'far',true);
  assert.match(compact.customProgramCacheKey(),/replica-vertex-lit/);
  assert.equal(geometry.hasAttribute('replicaRoofProfile'),false);

  setReplicaFarBuildingDetail(tile,true);
  prepareReplicaSoftwareMaterials(tile,'far',false);
  const detailed=skyline.material;
  assert.notEqual(compact,detailed);
  assert.match(detailed.customProgramCacheKey(),/p3-roof-forms/);
  assert.ok(geometry.hasAttribute('replicaRoofProfile'));

  setReplicaFarBuildingDetail(tile,false);
  prepareReplicaSoftwareMaterials(tile,'far',true);
  assert.equal(skyline.material,compact);
  assert.match(compact.customProgramCacheKey(),/replica-vertex-lit/);
  setReplicaFarBuildingDetail(tile,true);
  prepareReplicaSoftwareMaterials(tile,'far',false);
  assert.equal(skyline.material,detailed);
  assert.match(detailed.customProgramCacheKey(),/p3-roof-forms/);
  assert.equal(tile.children.filter(node=>node.visible).length,1);
});

test('only surveyed commercial wall bays get tall glazing and doorway trim stays outside the trigger',()=>{
  const tile=new Group();
  const wall=tileSurface('buildings','Facade and footing',repeatMap(),0xeee4d0,new PlaneGeometry(18,4));
  const home=tileSurface('buildings','Facade and footing',repeatMap(),0xeee4d0,new PlaneGeometry(18,4));
  wall.position.y=home.position.y=2;
  home.position.x=27;
  tile.add(wall,home);
  const doors=[{id:69,point:[0,0,.15],normal:[0,1],width:1.14,kind:'work'},
    {id:84,point:[27,0,.15],normal:[0,1],width:1.14,kind:'home'}];
  const saved=structuredClone(doors);
  enhanceReplicaBuildings(tile,'near',true,false,doors);
  assert.equal(wall.geometry.hasAttribute('replicaCommercial'),false);
  setReplicaBuildingDetail(tile,true);
  showReplicaRoofDetail(tile,true);
  assert.ok(wall.geometry.attributes.replicaCommercial.array.every(value=>value>.8));
  assert.ok(home.geometry.attributes.replicaCommercial.array.every(value=>value===0));
  assert.deepEqual(doors,saved);
  const trim=tile.children.find(child=>child.isInstancedMesh);
  assert.ok(trim?.count>=3);
  const vertices=trim.instanceMatrix.array;
  for(let i=0;i<vertices.length;i+=16){
    const [along,y]=[vertices[i+12],vertices[i+13]];
    assert.ok(Math.abs(along)>.75||y>2.4,'the doorway approach stays clear');
  }
  showReplicaRoofDetail(tile,false);
  assert.equal(trim.visible,false);
});

test('rich tiers refinish the surveyed West roof without resurfacing its shared ground raster',()=>{
  const tile=new Group(),ortho=new Texture();
  const label='West campus · USDA NAIP 2025';
  const ground=tileSurface('west_ground',label,ortho);
  const roof=tileSurface('west',label,ortho,0xffffff,new PlaneGeometry(32,32).rotateX(-Math.PI/2));
  const original=ground.material;
  roof.material=original;
  roof.position.y=9;
  tile.add(ground,roof);
  enhanceReplicaBuildings(tile,'near',true);
  assert.equal(roof.material,original);
  const positions=roof.geometry.getAttribute('position');
  enhanceReplicaBuildings(tile,'near',true,true);
  assert.equal(ground.material,original);
  assert.equal(ground.material.map,ortho);
  assert.equal(roof.geometry.getAttribute('position'),positions);
  assert.notEqual(roof.material.map,ortho);
  assert.equal(roof.material.normalMap.image.width,256);
});

test('survey brick and window inserts get a reversible rich finish on their original geometry',()=>{
  const tile=new Group();
  const brick=tileSurface('new_shells','Running bond brick',null);
  const glass=tileSurface('frontages','Window glass',null);
  const paintedDoor=tileSurface('frontages','Painted joinery',null);
  for(const mesh of [brick,glass,paintedDoor]){
    mesh.material.vertexColors=true;
    mesh.geometry.setAttribute('color',new Float32BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count*3).fill(.6),3));
  }
  tile.add(brick,glass,paintedDoor);
  const geometry=[brick.geometry,glass.geometry],paint=paintedDoor.material;
  const materials=[brick.material,glass.material];
  enhanceReplicaBuildings(tile,'near',true);
  const compact=[brick.material,glass.material];
  assert.ok(compact.every((mat,i)=>mat.customProgramCacheKey()===materials[i].customProgramCacheKey()));
  setReplicaBuildingDetail(tile,true);
  assert.deepEqual([brick.geometry,glass.geometry],geometry);
  assert.equal(paintedDoor.material,paint);
  const make=()=>({uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader});
  const brickShader=make(),glassShader=make();
  brick.material.onBeforeCompile(brickShader,{});
  glass.material.onBeforeCompile(glassShader,{});
  assert.match(brickShader.fragmentShader,/surveyMasonry/);
  assert.match(brickShader.fragmentShader,/surveyFootprint = fwidth\(surveyMasonry\)/);
  assert.match(glassShader.fragmentShader,/surveyEyeFace/);
  assert.match(glassShader.fragmentShader,/surveyReflection/);
  setReplicaBuildingDetail(tile,false);
  assert.deepEqual([brick.material,glass.material],compact);
});

test('pinned western neighborhood identifies a sizeable set of roofs and the homes on Northwest J Street',async t=>{
  let bytes,nav;
  try{
    const path=new URL('../public/replica/v1/',import.meta.url);
    bytes=await readFile(new URL('tiles/-1_-1.glb',path));
    nav=JSON.parse(await readFile(new URL('navigation/-1_-1.json',path),'utf8'));
  }catch(error){if(error.code==='ENOENT')return t.skip('Stage the replica archive for real neighborhood coverage');throw error;}
  const jsonLength=bytes.readUInt32LE(12);
  const asset=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
  const dataAt=28+jsonLength;
  const read=index=>{
    const accessor=asset.accessors[index], view=asset.bufferViews[accessor.bufferView];
    const start=dataAt+(view.byteOffset??0)+(accessor.byteOffset??0);
    const size=accessor.type==='VEC3'?3:1;
    const stride=accessor.componentType===5123?2:4;
    const load=accessor.componentType===5123?'readUInt16LE':accessor.componentType===5125?'readUInt32LE':'readFloatLE';
    return Array.from({length:accessor.count*size},(_,i)=>bytes[load](start+i*stride));
  };
  const tile=new Group();
  for(const node of asset.nodes){
    if(node.extras?.group!=='buildings'||node.mesh===undefined)continue;
    for(const {attributes,indices,material} of asset.meshes[node.mesh].primitives){
      const name=asset.materials[material]?.name;
      if(!/^(?:Ortho |Roof seam sheet)/.test(name??''))continue;
      const roof=new BufferGeometry();
      roof.setAttribute('position',new Float32BufferAttribute(read(attributes.POSITION),3));
      roof.setIndex(read(indices));
      tile.add(tileSurface('buildings',name,new Texture(),0xffffff,roof));
    }
  }
  const result=enhanceReplicaBuildings(tile,'near',true,true,nav.doors);
  assert.ok(result.faces.length>600&&result.faces.length<18000);
  let nearStreet=0;
  for(let i=0;i<result.points.length;i+=3){
    const [x,y,z]=result.points.slice(i,i+3);
    if(x>-850&&x<-775&&z>-1277&&z<-1130&&y>34)nearStreet++;
  }
  assert.ok(nearStreet>65,`pitches visibly cover the photographed street, found ${nearStreet} vertices`);
});

test('the named Market membrane keeps its surveyed vertices and uses its own steel finish',()=>{
  const tile=new Group();
  const roof=new PlaneGeometry(31,27).rotateX(-Math.PI/2).translate(0,15,0);
  const market=tileSurface('landmarks','roof_white',null,0xc7c7ba,roof);
  market.name='8th_Street_Market';
  const civic=tileSurface('landmarks','roof_white',null,0xc7c7ba,roof);
  civic.name='Nearby Civic Hall';
  civic.position.x=60;
  tile.add(market,civic);
  const original=Array.from(roof.attributes.position.array);
  enhanceReplicaBuildings(tile,'near',true,true);
  assert.deepEqual(Array.from(market.geometry.attributes.position.array),original);
  assert.equal(market.geometry.getAttribute('replicaRoofFinish').getW(0),2);
  assert.equal(civic.geometry.getAttribute('replicaRoofFinish').getW(0),1);
  const equipment=tile.getObjectByName('Replica roof parapets and mechanical equipment');
  assert.ok(equipment?.geometry.index.count>0);
});

test('the pinned Square retains its named reflective roofs alongside several generic rooftop finishes',async t=>{
  let bytes;
  try{bytes=await readFile(new URL('../public/replica/v1/tiles/0_-1.glb',import.meta.url));}
  catch(error){if(error.code==='ENOENT')return t.skip('Stage the replica archive for Square roof coverage');throw error;}
  const jsonLength=bytes.readUInt32LE(12);
  const asset=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
  const dataAt=28+jsonLength;
  const read=(index,components)=>{
    const accessor=asset.accessors[index],view=asset.bufferViews[accessor.bufferView];
    const start=dataAt+(view.byteOffset??0)+(accessor.byteOffset??0);
    const bytesPerValue=accessor.componentType===5123?2:4;
    const stride=view.byteStride??components*bytesPerValue;
    const load=accessor.componentType===5123?'readUInt16LE':accessor.componentType===5125?'readUInt32LE':'readFloatLE';
    return Array.from({length:accessor.count*components},(_,i)=>
      bytes[load](start+Math.floor(i/components)*stride+(i%components)*bytesPerValue));
  };
  const tile=new Group(),generic=[],civic=[];
  for(const node of asset.nodes){
    const group=node.extras?.group;
    if((group!=='buildings'&&group!=='landmarks')||node.mesh===undefined)continue;
    for(const {attributes,indices,material} of asset.meshes[node.mesh].primitives){
      const name=asset.materials[material]?.name;
      if(!(group==='landmarks'?name==='roof_white':name?.startsWith('Ortho ')))continue;
      const roof=new BufferGeometry();
      roof.setAttribute('position',new Float32BufferAttribute(read(attributes.POSITION,3),3));
      roof.setIndex(read(indices,1));
      const mesh=tileSurface(group,name,new Texture(),0xffffff,roof);
      (group==='landmarks'?civic:generic).push(mesh);
      tile.add(mesh);
    }
  }
  enhanceReplicaBuildings(tile,'near',true);
  assert.ok(tile.children.every(mesh=>!mesh.geometry.hasAttribute('replicaRoofFinish')));
  setReplicaBuildingDetail(tile,true);
  const visibleFinishes=new Set();
  for(const mesh of generic){
    const {position,replicaRoofFinish:finish}=mesh.geometry.attributes;
    for(let i=0;i<position.count;i++){
      if(position.getX(i)<410||position.getX(i)>840||position.getZ(i)<-1170||position.getZ(i)>-800)continue;
      if(finish.getZ(i)>0)visibleFinishes.add(finish.getZ(i));
    }
  }
  assert.ok(civic.length>=4);
  assert.ok(civic.every(mesh=>mesh.geometry.getAttribute('replicaRoofFinish').array.some((value,i)=>i%4===3&&value===1)));
  assert.ok(visibleFinishes.size>=4,`Square coverage contains ${[...visibleFinishes].join(', ')} finish families`);
});


test('resident software presets swap packed façade maps without moving geometry or losing disposal handles',()=>{
  const tile=new Group();
  const wall=tileSurface('buildings','Facade and footing',repeatMap(),0xd29b7d);
  tile.add(wall);
  enhanceReplicaBuildings(tile,'near',true);
  const geometry=wall.geometry,compact=wall.material,compactPixels=compact.map;
  assert.equal(compactPixels.image.width,128);
  assert.equal(compact.normalMap,null);
  setReplicaBuildingDetail(tile,true);
  const detail=wall.material;
  assert.equal(detail.map.image.width,256);
  assert.equal(detail.normalMap.image.width,256);
  assert.equal(wall.geometry,geometry);
  assert.equal(wall.geometry.getAttribute('replicaEaveUv').count,geometry.getAttribute('position').count);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  detail.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/replicaRoom/);
  const retained=tile.children.find(child=>child!==wall&&Array.isArray(child.material)&&child.material.includes(compact));
  assert.ok(retained&&!retained.visible&&retained.material.includes(compact),'inactive shader remains owned by the tile without a draw');
  setReplicaBuildingDetail(tile,false);
  assert.equal(wall.material,compact);
  assert.equal(wall.material.map,compactPixels);
  assert.deepEqual(retained.material,[detail]);
  setReplicaBuildingDetail(tile,true);
  assert.equal(wall.material,detail);
  assert.equal(wall.geometry,geometry);
});

test('8th Street frontage kits fit surveyed walls and keep lettering and coated panes in two batches',t=>{
  const tile=new Group();
  const wallAt=(x,z)=>{
    const wall=new BufferGeometry();
    wall.setAttribute('position',new Float32BufferAttribute([
      x-12,44,z,x+12,44,z,x+12,48,z,x-12,48,z,
    ],3));
    wall.setIndex([0,2,1,0,3,2]);
    const source=tileSurface('buildings','Facade and footing',null,0xffffff,wall);
    tile.add(source);
    return {mesh:source,finish:'metal'};
  };
  const walls=[wallAt(1410,24),wallAt(1450,49),wallAt(1490,44)];
  tile.updateMatrixWorld(true);
  const night={value:.39};
  const tenantText=[];
  const originalDocument=globalThis.document;
  globalThis.document={createElement(){
    return {width:0,height:0,getContext:()=>({
      fillRect(){},strokeRect(){},fillText(name){tenantText.push(name);},
    })};
  }};
  t.after(()=>{
    if(originalDocument===undefined)delete globalThis.document;
    else globalThis.document=originalDocument;
  });
  const fitted=buildReplicaCorridorFacades(tile,walls,[{point:[1410,44,24],width:1.4}],undefined,night);
  assert.equal(fitted.children.length,2,'existing trim and glass draw budget');
  const [trim,glass]=fitted.children;
  assert.equal(glass.material.transparent,true,'daylight glazing reveals the built display behind it');
  assert.equal(glass.material.depthWrite,false,'glazing leaves the fitted wall and displays in the depth buffer');
  assert.equal(trim.material.map.isCanvasTexture,true);
  assert.equal(tenantText.length,4);
  const signs=trim.geometry.getAttribute('tenantSign');
  assert.equal(signs.count,trim.count);
  assert.equal(Array.from(signs.array).filter(value=>value>=0).length,2,'the display signs stay on the mapped commercial frontages');
  const trimShader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  trim.material.onBeforeCompile(trimShader,{});
  assert.match(trimShader.vertexShader,/attribute float tenantSign/);
  assert.match(trimShader.fragmentShader,/vTenantSignFront > .5/);
  const matrix=new Matrix4(),center=new Vector3(),size=new Vector3();
  const batches=mesh=>Array.from({length:mesh.count},(_,i)=>{
    mesh.getMatrixAt(i,matrix);
    return {position:center.setFromMatrixPosition(matrix).toArray(),size:size.setFromMatrixScale(matrix).toArray(),
      tilt:matrix.elements[9]};
  });
  const frames=batches(trim),panes=batches(glass);
  const shops=panes.filter(({position:[x]})=>x<1423);
  const studios=panes.filter(({position:[x]})=>x>1437&&x<1463);
  const service=panes.filter(({position:[x]})=>x>1477);
  assert.ok(shops.length>2&&studios.length>shops.length&&service.length<studios.length);
  assert.ok(Math.max(...shops.map(({size:[w]})=>w))>4);
  assert.ok(studios.every(({size:[w]})=>w<2.25));
  const shopDisplay=frames.filter(({position:[x,,z]})=>x<1423&&24-z>.172&&24-z<.179);
  assert.ok(shopDisplay.length>4,'mapped shop windows have shelves and stock inside the reveal');
  assert.ok(shopDisplay.every(({position:[,,z],size:[,,depth]})=>24-z+depth/2<.241),
    'display stock stays behind the main glass surface');
  const rainCovers=frames.filter(({position:[x,y,z],size:[,,depth],tilt})=>
    x<1423&&y>47.15&&24-z>.5&&depth>1&&tilt<-.13);
  assert.equal(rainCovers.length,5,'five pitched metal covers span the surveyed front');
  assert.equal(glass.geometry.getAttribute('position').count,4,'one front-facing plane per pane');
  assert.ok(panes.every(({position:[x,,z]})=>{
    const wallFace=x<1423?24:x<1463?49:44;
    const offset=wallFace-z;
    return offset>.23&&offset<.26;
  }),'the plane sits in front of its backing and behind the frames');
  const shader={uniforms:{},vertexShader:ShaderLib.basic.vertexShader,fragmentShader:ShaderLib.basic.fragmentShader};
  glass.material.onBeforeCompile(shader,{});
  assert.equal(shader.uniforms.replicaJoineryNight,night);
  assert.match(shader.vertexShader,/paneWorld=modelMatrix\*instanceMatrix/);
  assert.match(shader.fragmentShader,/reflect\(-view,replicaWindowNormal\)/);
  assert.match(shader.fragmentShader,/vec2 room=replicaPaneUV/);
  assert.match(shader.fragmentShader,/roomGlass\*coating\*frameShadow/);
  assert.equal(glass.instanceColor.count,glass.count);
  assert.ok(new Set(Array.from(glass.instanceColor.array)).size>=12,'transoms and lower glass retain distinct linear colors');
  assert.ok(frames.filter(({position:[x,y]})=>x>1477&&y<47.5).length>service.length*4,'segmented loading panels vary the service frontage');
  for(const {position:[x,y],size:[width,height]} of [...shops,...frames.filter(({position:[x]})=>x<1423)]){
    assert.ok(Math.abs(x-1410)>width/2+.69||y-height/2>=46.45,'frontage details clear the approach volume');
  }
  assert.ok(walls.every(({mesh})=>mesh.geometry.index.count===6),'detail uses the original shells without reindexing');
});

test('the 8th Street garage and hipped workshop carry fitted facade and roof details only on detailed presets',async t=>{
  const directory=new URL('../public/replica/v1/',import.meta.url);
  let bytes,nav;
  try{
    bytes=await readFile(new URL('tiles/1_0.glb',directory));
    nav=JSON.parse(await readFile(new URL('navigation/1_0.json',directory),'utf8'));
  }catch(error){if(error.code==='ENOENT')return t.skip('Stage the pinned surveyed 8th Street workshop');throw error;}
  const {document:asset,accessor}=readArchiveModel(bytes);
  const tile=new Group();
  const members=[];
  for(const name of ['Roof shingles','Folded metal siding']){
    const node=asset.nodes.find(node=>node.extras?.group==='new_shells'&&node.name===name);
    const {attributes,indices}=asset.meshes[node.mesh].primitives[0];
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(accessor(attributes.POSITION),3));
    geometry.setIndex(Array.from(accessor(indices)));
    const mesh=tileSurface('new_shells',name,null,0x918979,geometry);
    tile.add(mesh);
    members.push(mesh);
  }
  const [roof]=members;
  const doors=nav.doors.filter(({key})=>['w912506766','w912506767'].includes(key));
  enhanceReplicaBuildings(tile,'near',true,false,doors);
  assert.equal(tile.getObjectByName('Survey frontage metal bays and brick street cornices'),undefined);
  assert.equal(tile.getObjectByName('Replica roof parapets and mechanical equipment'),undefined);
  setReplicaBuildingDetail(tile,true);
  showReplicaRoofDetail(tile,true);
  const frontage=tile.getObjectByName('Survey frontage metal bays and brick street cornices');
  const equipment=tile.getObjectByName('Replica roof parapets and mechanical equipment');
  assert.equal(frontage.children.length,1,'masonry and eaves use the shared opaque facade draw');
  const roofData=roof.geometry.getAttribute('replicaRoofFinish');
  assert.ok(Array.from({length:roofData.count},(_,i)=>roofData.getW(i)).includes(3),
    'the hipped workshop receives seamed metal in the existing roof program');
  const vertices=equipment.geometry.getAttribute('position');
  const count=(test)=>Array.from({length:vertices.count},(_,i)=>test(vertices.getX(i),vertices.getY(i),vertices.getZ(i)))
    .filter(Boolean).length;
  assert.ok(count((x,y,z)=>x>1394&&x<1398&&y>47.18&&y<47.28&&z>52&&z<66.1)>=12,
    'the ridge cap follows the actual hipped roof');
  assert.ok(count((x,y,z)=>x>1415&&x<1422&&y>47.70&&y<48.30&&z>32&&z<36)>100,
    'the garage service equipment sits above the surveyed flat roof');
  tile.updateMatrixWorld(true);
  const entry=doors.find(({key})=>key==='w912506766');
  const [x,y,z]=entry.point,[nx,nz]=entry.normal;
  const outward=new Vector3(nx,0,nz);
  const approach=new Vector3(x,y+.7,z).addScaledVector(outward,.92);
  assert.deepEqual(new Raycaster(approach,outward.negate(),0,1.4).intersectObjects(frontage.children),[],
    'the facade skirt and downspouts keep the surveyed entrance open');
  setReplicaBuildingDetail(tile,false);
  showReplicaRoofDetail(tile,false);
  assert.equal(frontage.parent.visible,false);
  assert.equal(equipment.visible,false);
});
