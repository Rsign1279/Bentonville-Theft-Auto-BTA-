import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, ShaderLib, Texture } from 'three';

const { outputFiles:[bundle] }=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaBuildingArt.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const { enhanceReplicaBuildings,enhanceReplicaCrystalCampus,showReplicaRoofDetail,setReplicaFacadeNight }=await import(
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

test('explicit software Ultra adds one rooftop batch without enabling expensive shaders',()=>{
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
  assert.equal(roof.material.normalMap,null);
  assert.equal(roof.material.map.image.width,128);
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
  assert.equal(unrelated.material.map,null);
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
