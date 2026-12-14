import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PropertyBinding, ShaderLib, SphereGeometry, Vector3} from 'three';

import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export * from './src/world/replicaFoliage';
    export * from './src/world/replicaNaturalFoliage';
    export * from './src/world/replicaTreeAtlas';`,resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,format:'esm',write:false,external:['three'],
});
const imports=bundle.text.replace(/from "three([^"]*)"/g,(_,sub)=>{
  const path=sub?`../node_modules/three/examples/jsm${sub.replace('/addons','')}`:'../node_modules/three/build/three.module.js';
  return `from "${new URL(path,import.meta.url)}"`;
});
const {clusterReplicaFoliage,updateReplicaFoliage,setReplicaFoliageDetail,replicaOpenTreeAtlas,replicaTreeAtlas,replicaTreeBarkNormal,treeSpecies,woodlandDetailedGeometry,woodlandMiddleGeometry}=await import(
  `data:text/javascript;base64,${Buffer.from(imports).toString('base64')}`,
);

function grove(name,locations){
  const scene=new Group();
  const stock=new InstancedMesh(new SphereGeometry(),new MeshStandardMaterial(),locations.length);
  scene.add(stock);stock.name=name;
  locations.forEach(([x,y,z],index)=>stock.setMatrixAt(index,new Matrix4().makeScale(5,9,5).setPosition(x,y,z)));
  return {scene,stock};
}
const triangleCount=(mesh)=>mesh.geometry.getIndex().count/3;
const unpackPosition=(mesh,index)=>{const world=new Matrix4();mesh.getMatrixAt(index,world);return new Vector3().setFromMatrixPosition(world).toArray();};
const visible=scene=>scene.children.filter(node=>node instanceof InstancedMesh&&node.visible&&node.count);

test('original native models share a masked atlas and keep full trees within the Low vertex budget',()=>{
  assert.deepEqual(treeSpecies,['white oak','red maple','flowering dogwood','eastern red cedar','shortleaf pine']);
  const atlas=replicaTreeAtlas(),second=replicaTreeAtlas();
  assert.ok(atlas.image.data.some((value,index)=>index%4===3&&value===0));
  assert.ok(atlas.image.data.some((value,index)=>index%4===3&&value===255));
  assert.equal(atlas,second);
  let released=0;
  const dispose=()=>released++;
  atlas.addEventListener('dispose',dispose);
  atlas.dispose();
  assert.equal(released,0,'evicting one tile keeps the atlas resident for the others');
  second.dispose();
  assert.equal(released,1,'the atlas releases GPU memory when the last tile leaves');
  atlas.removeEventListener('dispose',dispose);
  for(const species of treeSpecies.keys()){
    const low=woodlandDetailedGeometry(species,true),high=woodlandDetailedGeometry(species,false);
    assert.ok(low.getIndex().count/3<140,treeSpecies[species]);
    assert.ok(high.getIndex().count>low.getIndex().count);
    const flex=low.getAttribute('treeFlex').array;
    assert.ok(flex.includes(0)&&flex.includes(1),'trunk stays fixed and leaves move');
  }
});

test('near trees keep the source instance transforms and choose three budgets as the viewer approaches',()=>{
  const {scene,stock}=grove('Forest White oak',[[0,40,9],[58,40,0],[176,40,0]]);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,far:false});
  assert.equal(stock.parent,null);
  updateReplicaFoliage(trees,0,40,0,0,undefined,190,4);
  let active=visible(scene);
  assert.deepEqual(active.map(mesh=>mesh.name.split(' ').at(-1)).sort(),['crossed','detail','impostor']);
  assert.deepEqual(active.map(mesh=>unpackPosition(mesh,0)).sort((a,b)=>a[0]-b[0]),[[0,40,9],[58,40,0],[176,40,0]]);
  assert.deepEqual(active.filter(mesh=>mesh.name.endsWith('impostor')).map(triangleCount),[2]);
  updateReplicaFoliage(trees,176,43,0,0,undefined,190,5);
  active=visible(scene);
  assert.deepEqual(active.filter(mesh=>mesh.name.endsWith('detail')).map(mesh=>unpackPosition(mesh,0)),[[176,40,0]]);
});

test('distant woods use a single atlas draw and omit out-of-frustum tiles',()=>{
  const {scene}=grove('Distant crowns',[[100,20,1],[120,24,0],[140,25,0]]);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,far:true});
  updateReplicaFoliage(trees,0,95,0,0,undefined,450,1);
  const [batch]=visible(scene);
  assert.equal(visible(scene).length,1);
  assert.equal(batch.count,3);
  assert.equal(triangleCount(batch),2);
  const camera=new PerspectiveCamera(60,1,.1,600);
  camera.position.set(-25,30,0);camera.lookAt(-35,30,0);camera.updateMatrixWorld();
  const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  updateReplicaFoliage(trees,-25,30,0,0,frustum,450,3);
  assert.equal(visible(scene).length,0);
});

test('actual GLTF node names for distant crowns select the alpha-card LOD',()=>{
  const {scene,stock}=grove(PropertyBinding.sanitizeNodeName('Distant crowns'),[[100,20,1],[120,24,0]]);
  const plants=clusterReplicaFoliage(scene,{natural:true,software:true,far:true});
  updateReplicaFoliage(plants,0,60,0,0,undefined,450,1);
  assert.equal(stock.parent,null);
  const [mesh]=visible(scene);
  assert.equal(mesh.count,2);
  assert.equal(triangleCount(mesh),2);
  assert.deepEqual([unpackPosition(mesh,0),unpackPosition(mesh,1)],[[100,20,1],[120,24,0]]);
});

test('detailed software contact shades use one bounded batch at surveyed tree bases',()=>{
  const sites=Array.from({length:31},(_,i)=>[i*1.1,46,4]);
  for(const options of [
    {software:true}, {software:false,contactShadows:true}, {software:true,far:true,contactShadows:true},
  ]){
    const {scene}=grove(options.far?'Distant crowns':'Forest red maple',sites);
    const trees=clusterReplicaFoliage(scene,{natural:true,...options});
    updateReplicaFoliage(trees,0,46,0,3,undefined,250,2);
    assert.equal(scene.getObjectByName('Replica woodland contact shadows'),undefined);
  }
  const {scene}=grove('Forest red maple',sites);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,contactShadows:true});
  updateReplicaFoliage(trees,0,46,0,3,undefined,250,2);
  const shadow=scene.getObjectByName('Replica woodland contact shadows');
  assert.equal(shadow.count,24);
  const [x,y,z]=unpackPosition(shadow,0);
  assert.equal(x,0);
  assert.equal(z,4);
  assert.ok(y>46&&y<46.1);
  assert.equal(shadow.material.depthWrite,false);
  assert.equal(shadow.material.depthTest,true);
  updateReplicaFoliage(trees,1000,46,0,3,undefined,250,3);
  assert.equal(shadow.visible,false);
});

test('Crystal Bridges keeps path shrubs when the native trees replace oversized crown overlays',()=>{
  const {scene}=grove('Forest White oak',[[0,0,-16]]);
  const shrubs=new SphereGeometry(.5,8,6).translate(3,.5,-2);
  const polygonCrown=new SphereGeometry(2.3,8,6).translate(7,8,-9);
  const merged=mergeGeometries([shrubs,polygonCrown]);
  const m=new MeshStandardMaterial();
  m.name='crystal · Canopy 1';
  const overlay=new Mesh(merged,m);
  overlay.userData.group='campus';
  scene.add(overlay);
  const architecture=new Mesh(new SphereGeometry(2.7,8,6),new MeshStandardMaterial());
  architecture.material.name='crystal · Covered court';
  architecture.userData.group='campus';
  const oldGeometry=architecture.geometry;
  scene.add(architecture);
  clusterReplicaFoliage(scene,{natural:true,software:true});
  assert.equal(overlay.geometry.index.count,shrubs.index.count);
  assert.equal(architecture.geometry,oldGeometry);
});

test('folded volumetric cards and view-specific masks share the atlas without adding Low bark samples',()=>{
  const atlas=replicaTreeAtlas();
  const {width,height,data}=atlas.image;
  assert.equal(width/8,height/4);
  const size=width/8;
  const alphaMask=cell=>Array.from({length:size*size},(_,i)=>{
    const x=cell%8*size+i%size,y=Math.floor(cell/8)*size+Math.floor(i/size);
    return data[(y*width+x)*4+3] > 95;
  });
  const front=alphaMask(8), side=alphaMask(25), overhead=alphaMask(16);
  assert.ok(front.filter(Boolean).length > size*size*.25,'the side crown keeps continuous coverage');
  assert.ok(front.some((pixel,i)=>side[i]!==pixel));
  assert.ok(front.some((pixel,i)=>overhead[i]!==pixel));
  atlas.dispose();

  const bark=replicaTreeBarkNormal();
  const normalBytes=bark.image.data;
  assert.ok(normalBytes.some((value,index)=>index%4===0&&value<75));
  assert.ok(normalBytes.some((value,index)=>index%4===0&&value>180));
  assert.ok(normalBytes.every((value,index)=>index%4!==3||value===255));
  bark.dispose();

  const middle=woodlandMiddleGeometry(), sheets=middle.getAttribute('treeSheet').array;
  assert.ok(sheets.includes(0)&&sheets.includes(1),'the mid LOD has a 3D trunk and separate canopy planes');
  assert.ok(middle.index.count/3<=46);
  const {scene}=grove('Forest white oak',[[0,40,8]]);
  const low=clusterReplicaFoliage(scene,{natural:true,software:true});
  updateReplicaFoliage(low,0,40,0,0,undefined,120,4);
  const [detailed]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  assert.equal(detailed.material.normalMap,null);
});

test('changing software presets upgrades resident tree pools without moving archived anchors',()=>{
  const {scene}=grove('Forest red maple',[[0,40,8]]);
  const groups=clusterReplicaFoliage(scene,{natural:true,software:true});
  const render=()=>{
    updateReplicaFoliage(groups,0,40,0,2,undefined,190,4);
    return visible(scene).find(mesh=>mesh.name.endsWith('detail'));
  };
  const low=render(), sharedAtlas=low.material.map;
  const lowCount=triangleCount(low);
  setReplicaFoliageDetail(groups,true);
  const high=render();
  assert.ok(triangleCount(high)>lowCount);
  assert.equal(high.material.map,sharedAtlas);
  assert.deepEqual(unpackPosition(high,0),[0,40,8]);
  assert.equal(low.parent,null);
  assert.ok(scene.getObjectByName('Replica woodland contact shadows'));
  setReplicaFoliageDetail(groups,false);
  assert.equal(triangleCount(render()),lowCount);
  assert.equal(scene.getObjectByName('Replica woodland contact shadows'),undefined);
});

test('higher software quality replaces Crystal shrub proxies in place with one bounded batch',()=>{
  const {scene}=grove('Forest White oak',[[0,0,-16]]);
  const shrub=new SphereGeometry(.64,8,6).scale(.55,1,1).translate(3,.64,-2);
  const crown=new SphereGeometry(2.4,8,6).translate(9,10,-11);
  const material=new MeshStandardMaterial({color:0x748946});
  material.name='crystal · Canopy 1';
  const original=new Mesh(mergeGeometries([shrub,crown]),material);
  original.userData.group='campus';
  scene.add(original);
  const plants=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true});
  assert.equal(original.visible,false);
  const batch=scene.getObjectByName('Crystal Bridges path shrubs');
  assert.equal(batch.count,1);
  assert.ok(triangleCount(batch)<=32);
  const [x,y,z]=unpackPosition(batch,0);
  assert.equal(x,3);
  assert.ok(Math.abs(y)<.0001);
  assert.equal(z,-2);
  assert.equal(batch.geometry.getAttribute('plantSpecies').getX(0),14);
  setReplicaFoliageDetail(plants,false);
  const compact=scene.getObjectByName('Crystal Bridges path shrubs');
  assert.equal(compact.count,1);
  assert.deepEqual(unpackPosition(compact,0),[x,y,z]);
});

test('open native crowns use branching silhouettes, alpha openings and a matching shadow mask',()=>{
  const compact=replicaTreeAtlas(), open=replicaOpenTreeAtlas();
  const coverage=(atlas,cell)=>{
    const {width,data}=atlas.image, size=width/8;
    let leaves=0;
    for(let y=8;y<size-8;y++)for(let x=8;x<size-8;x++){
      const i=((Math.floor(cell/8)*size+y)*width+(cell%8)*size+x)*4;
      if(data[i+3]>90)leaves++;
    }
    return leaves/(size-16)**2;
  };
  for(let species=0;species<treeSpecies.length;species++){
    assert.ok(coverage(open,species)<coverage(compact,species)*.8,treeSpecies[species]);
    assert.ok(coverage(open,species)>.18,treeSpecies[species]);
    assert.ok(coverage(open,species+8)>.11,treeSpecies[species]);
    const geometry=woodlandDetailedGeometry(species,false);
    assert.ok(geometry.index.count/3<670,'near branch forks stay in the instance triangle budget');
    geometry.dispose();
  }
  const {scene}=grove('Forest red maple',[[0,0,8]]);
  const groups=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,contactShadows:true});
  updateReplicaFoliage(groups,0,0,0,3,undefined,120,4);
  const [full]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  assert.ok(full.castShadow);
  for(const [material,program] of [[full.material,ShaderLib.lambert],[full.customDepthMaterial,ShaderLib.depth]]){
    const shader={uniforms:{},vertexShader:program.vertexShader,fragmentShader:program.fragmentShader};
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.replicaOpenLeaves.value,open);
    assert.match(shader.fragmentShader,/texture2D\(replicaOpenLeaves, vMapUv\)/);
  }
  setReplicaFoliageDetail(groups,false);
  updateReplicaFoliage(groups,0,0,0,0,undefined,120,4);
  const [basic]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  const shader={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
  basic.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.replicaOpenLeaves,undefined);
  assert.equal(basic.castShadow,false);
  compact.dispose();
  open.dispose();
});
