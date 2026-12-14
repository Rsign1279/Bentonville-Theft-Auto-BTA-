import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Frustum, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PerspectiveCamera, SphereGeometry, Vector3} from 'three';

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
const {clusterReplicaFoliage,updateReplicaFoliage,replicaTreeAtlas,treeSpecies,woodlandDetailedGeometry}=await import(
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
