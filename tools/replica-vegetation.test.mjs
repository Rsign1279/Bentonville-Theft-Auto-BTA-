import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Plane, PropertyBinding, ShaderLib, SphereGeometry, Vector3} from 'three';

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
const {clusterReplicaFoliage,updateReplicaFoliage,setReplicaFoliageDetail,replicaOpenTreeAtlas,replicaTreeAtlas,replicaTreeBarkNormal,treeSpecies,woodlandDetailedGeometry,woodlandCloseGeometry,woodlandMiddleGeometry}=await import(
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

test('compact foliage keeps the original LOD of visible trees while dropping fully offscreen plants in the same cell',()=>{
  const {scene}=grove('Forest White oak',[[0,40,20],[40,40,20]]);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true});
  const camera=new PerspectiveCamera(48,1,.1,450), projection=new Matrix4(), frustum=new Frustum();
  camera.position.set(0,40,0);
  const turn=(x,z)=>{
    camera.lookAt(x,40,z);camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  };
  turn(0,20);
  updateReplicaFoliage(trees,0,40,0,0,frustum,190,0);
  const [native]=visible(scene);
  assert.equal(native.count,1);
  assert.ok(native.name.endsWith('detail'));
  assert.deepEqual(unpackPosition(native,0),[0,40,20]);
  updateReplicaFoliage(trees,0,40,0,0,frustum,190,1);
  assert.equal(visible(scene)[0],native);
  turn(40,20);
  updateReplicaFoliage(trees,0,40,0,0,frustum,190,2);
  assert.ok(visible(scene).some(pool=>Array.from({length:pool.count},(_,id)=>unpackPosition(pool,id)).some(p=>p[0]===40)));
  updateReplicaFoliage(trees,0,40,0,0,undefined,190,3);
  assert.equal(visible(scene).reduce((sum,pool)=>sum+pool.count,0),2);
});

test('Low foliage preserves both LOD hysteresis boundaries when a cell crosses the view radius',()=>{
  const {scene}=grove('Forest White oak',[[70,40,100],[71,40,100],[148,40,100],[149,40,100]]);
  const foliage=clusterReplicaFoliage(scene,{natural:true,software:true});
  const lods=x=>{
    updateReplicaFoliage(foliage,x,40,100,0,undefined,250,0);
    return Object.fromEntries(visible(scene).map(mesh=>[mesh.name.split(' ').at(-1),
      Array.from({length:mesh.count},(_,i)=>unpackPosition(mesh,i)[0])]));
  };
  assert.deepEqual(lods(0),{crossed:[70,71],impostor:[148,149]});
  assert.deepEqual(lods(-10),{crossed:[70,71],impostor:[148,149]});
  assert.deepEqual(lods(-16),{impostor:[70,71,148,149]});
  assert.deepEqual(lods(-4),{impostor:[70,71,148,149]});
  assert.deepEqual(lods(-3),{crossed:[70],impostor:[71,148,149]});
  assert.deepEqual(lods(46),{detail:[70],crossed:[71],impostor:[148,149]});
  assert.deepEqual(lods(44),{detail:[70],crossed:[71],impostor:[148,149]});
  assert.deepEqual(lods(39),{crossed:[70,71],impostor:[148,149]});
});

test('stationary Low foliage reuses a stable view while wind advances and turns still cull',()=>{
  const {scene}=grove('Forest White oak',[[0,40,32],[40,40,32]]);
  const foliage=clusterReplicaFoliage(scene,{natural:true,software:true});
  const camera=new PerspectiveCamera(48,1,.1,450),projection=new Matrix4(),frustum=new Frustum();
  camera.position.set(0,40,0);
  const turn=(x,z)=>{
    camera.lookAt(x,40,z);camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  };
  turn(0,20);
  let checks=0;
  // Count the plane work shared by cell rejection and child culling. Both
  // Three's sphere test and the compact path use these signed distances.
  for(const plane of frustum.planes){
    const distance=plane.distanceToPoint.bind(plane);
    plane.distanceToPoint=point=>{checks++;return distance(point);};
  }
  for(let t=0;t<2;t++)updateReplicaFoliage(foliage,0,40,0,0,frustum,190,t);
  assert.ok(checks>0);
  const [pool]=visible(scene);
  const shader={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
  pool.material.onBeforeCompile(shader);
  checks=0;
  updateReplicaFoliage(foliage,0,40,0,0,frustum,190,2);
  assert.equal(checks,0);
  assert.equal(shader.uniforms.replicaWindTime.value,2);
  assert.ok(visible(scene)[0]===pool);
  turn(0,-32);
  updateReplicaFoliage(foliage,0,40,0,0,frustum,190,3);
  assert.ok(checks>0);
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

test('compact trees retain their visibility and draw order through interior, edge, and outside views',()=>{
  const {scene}=grove('Distant crowns',[[0,40,20],[40,40,20]]);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,far:true});
  const camera=new PerspectiveCamera(48,1,.1,450), matrix=new Matrix4(), frustum=new Frustum();
  const view=(x,z,lookX,lookZ,frame)=>{
    camera.position.set(x,40,z);
    camera.lookAt(lookX,40,lookZ);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    updateReplicaFoliage(trees,x,40,z,0,frustum,210,frame);
    return visible(scene).flatMap(pool=>Array.from({length:pool.count},(_,i)=>unpackPosition(pool,i)[0]));
  };
  assert.deepEqual(view(20,-100,20,20,0),[0,40]);
  const mesh=visible(scene)[0], firstUpload=mesh.instanceMatrix.version;
  assert.deepEqual(view(20,-100,19,20,1),[0,40]);
  assert.equal(mesh.instanceMatrix.version,firstUpload);
  assert.deepEqual(view(0,0,0,20,2),[0]);
  assert.deepEqual(view(0,-100,0,-120,3),[]);
  assert.deepEqual(view(0,0,0,20,4),[0]);
  assert.deepEqual(view(20,-100,20,20,5),[0,40]);
});

test('compact edge cells check each crown only against intersecting frustum planes',()=>{
  const positions=[16,39,60,89];
  const {scene}=grove('Distant crowns',positions.map(x=>[x,40,120]));
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,far:true});
  const frustum=new Frustum(
    new Plane(new Vector3(1,0,0),90),new Plane(new Vector3(-1,0,0),61),
    new Plane(new Vector3(0,1,0),300),new Plane(new Vector3(0,-1,0),300),
    new Plane(new Vector3(0,0,1),300),new Plane(new Vector3(0,0,-1),300));
  const checks=frustum.planes.map(()=>0);
  for(const [index,plane] of frustum.planes.entries()){
    const distance=plane.distanceToPoint.bind(plane);
    plane.distanceToPoint=point=>{
      if(positions.includes(point.x))checks[index]++;
      return distance(point);
    };
  }
  updateReplicaFoliage(trees,30,40,50,0,frustum,210,0);
  const [pool]=visible(scene);
  assert.deepEqual(Array.from({length:pool.count},(_,i)=>unpackPosition(pool,i)[0]),[16,39,60]);
  assert.deepEqual(checks,[0,4,0,0,0,0]);
});

test('compact foliage keeps stable slots on frustum changes and preserves unconsumed uploads',()=>{
  const {scene}=grove('Distant crowns',[[32,40,120],[85,40,120],[140,40,120],[210,40,120]]);
  const foliage=clusterReplicaFoliage(scene,{natural:true,software:true,far:true});
  const view=(left,right)=>{
    const frustum=new Frustum(
      new Plane(new Vector3(1,0,0),-left),new Plane(new Vector3(-1,0,0),right),
      new Plane(new Vector3(0,1,0),300),new Plane(new Vector3(0,-1,0),300),
      new Plane(new Vector3(0,0,1),300),new Plane(new Vector3(0,0,-1),300));
    updateReplicaFoliage(foliage,100,40,10,0,frustum,260,1);
    const [mesh]=visible(scene);
    return mesh;
  };
  const first=view(0,110);
  assert.equal(first.count,2);
  const attrs=[first.instanceMatrix,first.instanceColor,first.geometry.getAttribute('plantSpecies')];
  for(const attr of attrs)attr.onUploadCallback();
  const third=view(0,170);
  assert.equal(third.count,3);
  for(const attr of attrs)assert.deepEqual(attr.updateRanges,[{start:2*attr.itemSize,count:attr.itemSize}]);
  const fourth=view(0,245);
  assert.equal(fourth.count,4);
  for(const attr of attrs)assert.deepEqual(attr.updateRanges,[{start:2*attr.itemSize,count:2*attr.itemSize}]);
  const versions=attrs.map(attr=>attr.version);
  assert.equal(view(0,170).count,3);
  assert.deepEqual(attrs.map(attr=>attr.version),versions,'dropping a tail instance needs no upload');
  for(const attr of attrs){
    assert.deepEqual(attr.updateRanges,[{start:2*attr.itemSize,count:2*attr.itemSize}]);
    attr.onUploadCallback();
  }
  assert.equal(view(0,245).count,4);
  assert.deepEqual(attrs.map(attr=>attr.version),versions,'a returning tree reuses its GPU slot');
  const shifted=view(56,245);
  assert.equal(shifted.count,3);
  assert.deepEqual([0,1,2].map(index=>unpackPosition(shifted,index)[0]),[85,140,210]);
  for(const attr of attrs)assert.deepEqual(attr.updateRanges,[{start:0,count:3*attr.itemSize}]);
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
  assert.equal(sharedAtlas.image.width/8,128,'compact Low base atlas is 1x');
  assert.equal(high.material.map.image.width/8,256,'detailed tier swaps to the 2x base atlas');
  assert.deepEqual(unpackPosition(high,0),[0,40,8]);
  assert.equal(low.parent,null);
  assert.ok(scene.getObjectByName('Replica woodland contact shadows'));
  setReplicaFoliageDetail(groups,false);
  const back=render();
  assert.equal(back.material.map.image.width/8,128,'dropping back to compact returns to the 1x atlas');
  assert.equal(triangleCount(back),lowCount);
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

test('detailed tree and ground sprays share bounded pools and leave surveyed trunks in place',()=>{
  const locations=Array.from({length:19},(_,i)=>[i*2.1,40,6]);
  locations.push([115,40,2]);
  const {scene}=grove('Forest white oak',locations);
  const foliage=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true});
  updateReplicaFoliage(foliage,0,40,0,3,undefined,240,2);
  const crossed=visible(scene).filter(mesh=>mesh.name.endsWith('crossed'));
  const ground=crossed.find(mesh=>triangleCount(mesh)===4), middle=crossed.find(mesh=>mesh!==ground);
  assert.ok(middle && triangleCount(middle)<=160,'one branched middle-distance canopy draw');
  assert.ok(Array.from({length:middle.count},(_,i)=>unpackPosition(middle,i)).some(p=>p[0]===115&&p[2]===2));
  const styles=ground.geometry.getAttribute('plantSpecies');
  assert.ok(ground.count<=96);
  assert.deepEqual([...new Set(Array.from({length:ground.count},(_,i)=>styles.getX(i)))].sort(),[5,6,7]);
  const shader={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
  ground.material.onBeforeCompile(shader);
  const {width,data}=shader.uniforms.replicaOpenLeaves.value.image;
  const cell=width/8;
  assert.ok(Array.from({length:cell},(_,y)=>data.subarray(((cell+y)*width+cell*7)*4,((cell+y)*width+cell*8)*4))
    .some(row=>row.some((value,index)=>index%4===3&&value>90)), 'fern stamps sample a painted atlas cell');
  for(let i=0;i<ground.count;i++){
    const [x,y,z]=unpackPosition(ground,i);
    assert.equal(y,40);
    assert.ok(locations.some(([trunkX,,trunkZ])=>Math.hypot(trunkX-x,trunkZ-z)<1.4));
  }
  setReplicaFoliageDetail(foliage,false);
  updateReplicaFoliage(foliage,0,40,0,0,undefined,240,2);
  assert.equal(visible(scene).filter(mesh=>mesh.name.endsWith('crossed')).length,1);
});

test('full native crowns retain actual alpha openings and a matching shadow mask',()=>{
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
    assert.ok(coverage(open,species)>=coverage(compact,species),treeSpecies[species]);
    assert.ok(coverage(open,species)<.85,'card interiors keep visible alpha openings');
    const directions = [8+species,25+species,species<2?30+species:19+species,16+species];
    for(const cell of directions){
      assert.ok(coverage(open,cell)>=coverage(compact,cell),`${treeSpecies[species]}, atlas cell ${cell}`);
    }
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

function projectedLeafPixels(geometry,{width,height,data},azimuth,elevation,alpha){
  const {position,uv,treeSheet}=geometry.attributes, index=geometry.index;
  const resolution=160, scale=resolution/2.8, half=resolution*.5;
  const cx=Math.cos(azimuth),cz=Math.sin(azimuth),sin=Math.sin(elevation),cos=Math.cos(elevation);
  const points=Array.from({length:position.count},(_,i)=>{
    const x=position.getX(i), y=position.getY(i)-.55, z=position.getZ(i);
    return [half+(x*cx-z*cz)*scale,half+(y*cos-(x*cz+z*cx)*sin)*scale,uv.getX(i),uv.getY(i)];
  });
  const mask=new Uint8Array(resolution*resolution);
  for(let i=0;i<index.count;i+=3){
    const sheet=treeSheet.getX(index.getX(i));
    if(!sheet)continue;
    const [a,b,c]=[points[index.getX(i)],points[index.getX(i+1)],points[index.getX(i+2)]];
    const abx=b[0]-a[0],aby=b[1]-a[1],acx=c[0]-a[0],acy=c[1]-a[1];
    const cross=abx*acy-aby*acx;
    if(Math.abs(cross)<1e-5)continue;
    const minX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));
    const maxX=Math.min(resolution-1,Math.floor(Math.max(a[0],b[0],c[0])));
    const minY=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));
    const maxY=Math.min(resolution-1,Math.floor(Math.max(a[1],b[1],c[1])));
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const dx=x+.5-a[0],dy=y+.5-a[1],u=(dx*acy-dy*acx)/cross,v=(abx*dy-aby*dx)/cross;
      if(u<0||v<0||u+v>1)continue;
      if(sheet===4){mask[y*resolution+x]=1;continue;}
      const s=Math.floor((a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]))*width);
      const t=Math.floor((a[3]+u*(b[3]-a[3])+v*(c[3]-a[3]))*height);
      if(data[(t*width+s)*4+3]>=alpha*255)mask[y*resolution+x]=1;
    }
  }
  return mask.reduce((sum,selected)=>sum+selected,0);
}

test('mid-distance foliage stays full with curved shoulders and irregular folded sprays',()=>{
  // Pass 15's mid-distance canopy projected through the same species cells and alpha cut.
  const reference=[
    [4502,4930,4715,4940,4957,10789], [4481,5006,4711,4947,4982,10840],
    [4596,5074,4832,5011,5079,11030], [4431,4940,4635,4884,4944,10658],
    [4372,4819,4582,4789,4840,10490],
  ];
  const views=[[0,0],[Math.PI/6,.18],[Math.PI/3,0],[Math.PI*2/3,0],[Math.PI*5/6,.23],[Math.PI/5,Math.PI/2]];
  const source=woodlandMiddleGeometry(true),atlas=replicaOpenTreeAtlas();
  assert.ok(source.index.count/3<=160,'the mid-distance draw retains its existing triangle budget');
  const {treeSheet,uv}=source.attributes;
  assert.deepEqual([...new Set(treeSheet.array)],[0,3]);
  for(const [species,label] of treeSpecies.entries()){
    const canopy=source.clone(),materialUv=canopy.attributes.uv;
    // Map each unbaked spray to its species cell, as the crossed-canopy vertex shader does.
    for(let i=0;i<uv.count;i++)if(treeSheet.getX(i)>0)materialUv.setXY(i,(uv.getX(i)+species)/8,uv.getY(i)/4);
    for(const [view,[azimuth,elevation]] of views.entries()){
      const pixels=projectedLeafPixels(canopy,atlas.image,azimuth,elevation,.31);
      assert.ok(pixels>=reference[species][view],`${label}, view ${view}: ${pixels} leaf pixels`);
    }
    canopy.dispose();
  }
  atlas.dispose();
  source.dispose();
});

test('all five native crowns meet the Pass 2 projected leaf-coverage floor',()=>{
  // Leaf-only pixel counts from de4f9f2's rich geometry and .37 alpha test.
  // Orthographic projections use the same world extent for both revisions.
  const reference=[
    [3613,3880,3580,7337],
    [3235,3271,3278,5176],
    [3832,3536,3622,7628],
    [2809,2693,2748,4180],
    [2821,2796,2650,4746],
  ];
  const angles=[[0,0],[Math.PI/3,0],[Math.PI*2/3,0],[Math.PI/5,Math.PI/2]];
  const {scene}=grove('Forest white oak',[[0,0,8]]);
  const groups=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true});
  updateReplicaFoliage(groups,0,0,0,3,undefined,120,4);
  const [near]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  const atlas=replicaOpenTreeAtlas();
  for(const [species,label] of treeSpecies.entries()){
    const geometry=woodlandDetailedGeometry(species,false);
    for(const [view,[azimuth,elevation]] of angles.entries()){
      const coverage=projectedLeafPixels(geometry,atlas.image,azimuth,elevation,near.material.alphaTest);
      assert.ok(coverage>=reference[species][view],`${label}, view ${view}: ${coverage} leaf pixels`);
    }
    geometry.dispose();
  }
  atlas.dispose();
  setReplicaFoliageDetail(groups,false);
});

test('finer terminal twigs keep the dense Pass 11 crown silhouettes within the near triangle budget',()=>{
  // Pass 11 artwork at 28e7fce, projected through the same alpha cut and views.
  const pass11=[
    [5564,5301,5518,14492], [4696,4597,4869,11279], [4818,4754,4761,13150],
    [3457,3188,3218,6332], [3411,3479,3584,9006],
  ];
  const views=[[0,0],[Math.PI/3,0],[Math.PI*2/3,0],[Math.PI/5,Math.PI/2]];
  const atlas=replicaOpenTreeAtlas();
  for(const [species,label] of treeSpecies.entries()){
    const crown=woodlandDetailedGeometry(species,false);
    for(const [view,[azimuth,elevation]] of views.entries()){
      const pixels=projectedLeafPixels(crown,atlas.image,azimuth,elevation,.31);
      assert.ok(pixels>=pass11[species][view],`${label} view ${view} keeps Pass 11's ${pass11[species][view]} pixels (${pixels})`);
    }
    assert.ok(crown.index.count/3<=666,'the new silhouettes stay within the existing instance budget');
    crown.dispose();
  }
  atlas.dispose();
});

test('near dogwood fans use shallow folds while the other broadleaf cultivars retain their volume',()=>{
  function firstFold(species){
    const geometry=woodlandDetailedGeometry(species,false);
    const {position,treeSheet}=geometry.attributes;
    const first=treeSheet.array.findIndex(sheet=>sheet===1);
    const left=new Vector3().fromBufferAttribute(position,first);
    const middle=new Vector3().fromBufferAttribute(position,first+2);
    const right=new Vector3().fromBufferAttribute(position,first+4);
    const offset=middle.sub(left.clone().lerp(right,.5));
    const bend=Math.hypot(offset.x,offset.z)/left.distanceTo(right);
    const triangles=geometry.index.count/3;
    geometry.dispose();
    return {bend,triangles};
  }
  const dogwood=firstFold(2);
  assert.ok(Math.abs(dogwood.bend-.0924)<.001,'dogwood leaves avoid a steep central crease');
  assert.ok(firstFold(0).bend>.20,'oak leaves still use their deeper fold');
  assert.ok(firstFold(1).bend>.20,'maple leaves still use their deeper fold');
  assert.equal(dogwood.triangles,664,'dogwood uses the same draw geometry budget');
});

test('rich near branches layer six independently placed leaf sprays through each crown',()=>{
  for(const [species,label] of treeSpecies.entries()){
    const crown=woodlandDetailedGeometry(species,false);
    const {treeSheet,position,uv}=crown.attributes;
    const vertices=[];
    for(let i=0;i<treeSheet.count;i++)if(treeSheet.getX(i)===3)vertices.push(i);
    assert.ok(vertices.length>=24*20&&vertices.length%24===0,`${label} has six sprays on each scaffold branch`);
    for(let cluster=0;cluster<vertices.length;cluster+=24){
      const centers=[];
      for(let i=cluster;i<cluster+24;i+=4){
        const card=vertices.slice(i,i+4);
        const corners=card.map(index=>new Vector3().fromBufferAttribute(position,index));
        centers.push(corners[0].clone().lerp(corners[3],.5));
        assert.ok(corners[0].distanceTo(corners[3])<1.05,'each textured area fits one twig group');
        assert.ok(card.every(index=>Math.floor(uv.getX(index)*8)===species));
      }
      const depths=centers.map(c=>c.y);
      assert.ok(Math.max(...depths)-Math.min(...depths)>.060,'sprays cross separate height layers');
      assert.ok(centers.some(a=>centers.some(b=>Math.hypot(a.x-b.x,a.z-b.z)>.15)),'sprays occupy different positions around the branch');
    }
    const tips=[];
    for(let i=0;i<treeSheet.count;i++)if(treeSheet.getX(i)===1)tips.push(i);
    assert.equal(tips.length,vertices.length/24*6,'each cluster has one small folded terminal');
    for(let i=0;i<tips.length;i+=6){
      const tipStart=new Vector3().fromBufferAttribute(position,tips[i]);
      const tipEnd=new Vector3().fromBufferAttribute(position,tips[i+5]);
      assert.ok(tipStart.distanceTo(tipEnd)<.43,'no large card spans an entire lobe');
    }
    crown.dispose();
  }
});

test('rich twig groups have folded leaf depth and a stable crown light on both faces',()=>{
  for(const [species,label] of treeSpecies.entries()){
    const crown=woodlandDetailedGeometry(species,false);
    const {treeSheet,position,normal}=crown.attributes;
    let packets=0, bent=0, outward=0;
    for(let i=0;i<treeSheet.count;i++){
      if(treeSheet.getX(i)!==3)continue;
      const [a,b,c,d]=Array.from({length:4},(_,offset)=>new Vector3().fromBufferAttribute(position,i+offset));
      const face=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if(Math.abs(face.dot(d.clone().sub(a)))>.012)bent++;
      const center=a.clone().lerp(d,.5);
      const direction=new Vector3().fromBufferAttribute(normal,i).lerp(new Vector3().fromBufferAttribute(normal,i+3),.5);
      if(direction.x*center.x+direction.z*center.z>0)outward++;
      packets++;
      i+=3;
    }
    assert.ok(bent>packets*.67,`${label} forms layered packets with nonplanar depth`);
    assert.ok(outward>packets*.90,`${label} shades in the direction of the bough`);
    crown.dispose();
  }
  const {scene}=grove('Forest red maple',[[0,0,8]]);
  const groups=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true});
  const shade=()=>{
    updateReplicaFoliage(groups,0,0,0,3,undefined,120,4);
    const [batch]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
    const shader={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
    batch.material.onBeforeCompile(shader);
    return shader.fragmentShader;
  };
  assert.match(shade(),/normal \*= mix\(1.0, faceDirection, woodlandLeaf\)/);
  setReplicaFoliageDetail(groups,false);
  assert.doesNotMatch(shade(),/woodlandLeaf|replicaOpenLeaves/);
});

test('only rich street trees raise their lower crown by surveyed sidewalks and residential verges',()=>{
  const locations=[[0,0,8],[0,0,30],[0,0,55]];
  const {scene}=grove('Forest flowering dogwood',locations);
  const streetEdges={sidewalks:[
    {kind:'sidewalk',width:1.2,a:[-12,5],b:[12,5]},
    {kind:'walk',width:1.2,a:[-12,29],b:[12,29]},
  ],roads:[{kind:'residential',width:8,a:[-12,64],b:[12,64]}]};
  const groups=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,contactShadows:true,streetEdges});
  updateReplicaFoliage(groups,0,0,0,3,undefined,120,4);
  const [canopy]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  const buffer=canopy.geometry.getAttribute('plantHeadroom');
  const clearance=new Map(Array.from({length:canopy.count},(_,i)=>[unpackPosition(canopy,i)[2],buffer.getX(i)]));
  assert.ok(clearance.get(8)>2.8,'the surveyed sidewalk reserves pedestrian headroom');
  assert.equal(clearance.get(30),0,'a garden walk leaves the woodland form unchanged');
  assert.ok(clearance.get(55)>2.6&&clearance.get(55)<clearance.get(8),'residential verges get gentler clearance');
  assert.equal(triangleCount(canopy),664);
  const shader=material=>{
    const program={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
    material.onBeforeCompile(program);
    return program.vertexShader;
  };
  for(const material of [canopy.material,canopy.customDepthMaterial]){
    assert.match(shader(material),/attribute float plantHeadroom/);
    assert.match(shader(material),/transformed\.y \+= lift \* crownTrim/);
  }
  setReplicaFoliageDetail(groups,false);
  updateReplicaFoliage(groups,0,0,0,0,undefined,120,4);
  const [compact]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  assert.equal(compact.geometry.getAttribute('plantHeadroom'),undefined);
  assert.doesNotMatch(shader(compact.material),/plantHeadroom|crownTrim/);
});

test('Northwest J foliage lifts its lower leaves while keeping the modeled crown and branch geometry',()=>{
  const {scene}=grove('Forest flowering dogwood',[[0,0,8]]);
  const streetEdges={sidewalks:[],roads:[
    {name:'Northwest J Street',kind:'residential',width:8,a:[-12,5],b:[12,5]},
  ]};
  const groups=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,contactShadows:true,modeledClose:true,streetEdges});
  updateReplicaFoliage(groups,0,0,0,3,undefined,120,4);
  const canopy=scene.getObjectByName('Replica trees foreground crown');
  assert.ok(canopy?.visible);
  assert.ok(Math.abs(canopy.geometry.getAttribute('plantHeadroom').getX(0)-4.25)<.001);
  for(const material of [canopy.material,canopy.customDepthMaterial]){
    const program={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
    material.onBeforeCompile(program);
    assert.match(program.vertexShader,/smoothstep\(3\.0,4\.15,plantHeadroom\) \* foliage/);
    assert.match(program.vertexShader,/\.13 \* raisedFork \* \(1\.0 - \.95 \* outerCrown\)/);
    assert.match(program.vertexShader,/clearEave = smoothstep\(headroom,headroom\+\.10,position\.y\)/);
    assert.match(program.vertexShader,/clearEave \* wideCrown \* vergeCrown \* outerCrown \* foliage/);
  }
  const detailed=woodlandCloseGeometry(2,true);
  assert.equal(canopy.geometry.index.count,detailed.index.count);
  detailed.dispose();
  setReplicaFoliageDetail(groups,false);
  updateReplicaFoliage(groups,0,0,0,0,undefined,120,4);
  const [compact]=visible(scene).filter(mesh=>mesh.name.endsWith('detail'));
  const program={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
  compact.material.onBeforeCompile(program);
  assert.doesNotMatch(program.vertexShader,/raisedFork|clearEave|vergeCrown/);
});

test('close crowns use modeled curved blades and forked wood at a bounded street budget',()=>{
  const atlas=replicaOpenTreeAtlas();
  for(const [species,label] of treeSpecies.entries()){
    const model=woodlandCloseGeometry(species);
    const {position,treeSheet,color,treeFlex}=model.attributes;
    const sheets=Array.from(treeSheet.array);
    assert.deepEqual([...new Set(sheets)].sort(),[0,3,4],label);
    assert.ok(sheets.filter(sheet=>sheet===4).length>sheets.filter(sheet=>sheet===3).length*10,
      'modeled exterior blades surround a much smaller set of curled inner packets');
    assert.ok(sheets.filter(sheet=>sheet===4).length>7*700,label);
    assert.ok(model.index.count/3<7200,label);
    assert.equal(color.count,position.count,label);
    const first=sheets.indexOf(4);
    const a=new Vector3().fromBufferAttribute(position,first);
    const b=new Vector3().fromBufferAttribute(position,first+1);
    const c=new Vector3().fromBufferAttribute(position,first+2);
    const d=new Vector3().fromBufferAttribute(position,first+3);
    const localPlane=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    assert.ok(Math.abs(localPlane.dot(d.sub(a)))>.001,'separate faces form a bent leaf blade');
    assert.ok(treeFlex.getX(first)>0&&treeFlex.getX(0)===0);
    const tones=new Set(Array.from(sheets,(sheet,i)=>sheet===4?Math.round(color.getY(i)*255):null));
    assert.ok(tones.size>20,'individual leaves have different diffuse tones');
    const detail=woodlandDetailedGeometry(species,false);
    for(const [azimuth,elevation] of [[.32,.15],[Math.PI/3,0],[Math.PI*2/3,-.2]]){
      const pixels=projectedLeafPixels(model,atlas.image,azimuth,elevation,.31);
      const reference=projectedLeafPixels(detail,atlas.image,azimuth,elevation,.31);
      assert.ok(pixels>=reference*.90,`${label} retains a full canopy from ${azimuth} (${pixels} vs ${reference})`);
    }
    detail.dispose();
    model.dispose();
  }
  atlas.dispose();
});

test('small modeled blades preserve the Pass 16 street crown and its triangle count',()=>{
  const previous=[
    [[7112,.1655,[6526,6422,6641,7205,7800,13336]],[35888,.0819,[6849,7105,7274,7338,8106,14935]]],
    [[7084,.1488,[5706,5792,5812,5834,6067,10231]],[35860,.0750,[6029,6182,6078,6264,6418,11238]]],
    [[7112,.1489,[5137,5471,5661,6220,6122,11396]],[35888,.0781,[5375,5656,5679,6564,6013,12494]]],
    [[7088,.1049,[4224,4458,4023,4097,4050,6348]],[35288,.0517,[4526,4827,4344,4367,4509,7015]]],
    [[6552,.1184,[4004,4039,4073,4610,4622,8487]],[32496,.0583,[4157,4462,4330,4664,4666,9506]]],
  ];
  const views=[[0,0],[.32,.15],[Math.PI/3,0],[Math.PI*2/3,-.2],[Math.PI*5/6,.23],[Math.PI/5,Math.PI/2]];
  const atlas=replicaOpenTreeAtlas(), from=new Vector3(),to=new Vector3();
  for(const [species,label] of treeSpecies.entries())for(const level of [0,1]){
    const [triangles,span,coverage]=previous[species][level];
    const model=woodlandCloseGeometry(species,Boolean(level));
    assert.equal(model.index.count/3,triangles,label);
    const {position,treeSheet}=model.attributes, diameters=[];
    for(let i=0;i<position.count;i++){
      if(treeSheet.getX(i)!==4)continue;
      let widest=0;
      for(let a=i;a<i+4;a++){
        assert.equal(treeSheet.getX(a),4,'a folded blade has four vertices');
        from.fromBufferAttribute(position,a);
        for(let b=a+1;b<i+4;b++)widest=Math.max(widest,from.distanceTo(to.fromBufferAttribute(position,b)));
      }
      diameters.push(widest);
      i+=3;
    }
    diameters.sort((a,b)=>a-b);
    assert.ok(diameters[Math.floor(diameters.length*.95)]<=span*.74,`${label} has smaller individual leaves`);
    for(const [view,[azimuth,elevation]] of views.entries()){
      const pixels=projectedLeafPixels(model,atlas.image,azimuth,elevation,.31);
      assert.ok(pixels>=coverage[view]*.97,`${label} retains the street crown (${pixels} vs ${coverage[view]})`);
    }
    model.dispose();
  }
  atlas.dispose();
});

test('software tree profiles allocate close geometry on a surveyed street and release it on Low',()=>{
  const locations=Array.from({length:10},(_,i)=>[i*2,40,8]);
  const {scene}=grove('Forest white oak',locations);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,modeledClose:true});
  const draw=(y,tier)=>updateReplicaFoliage(trees,0,y,0,tier,undefined,200,0);
  draw(42,3);
  const models=visible(scene).filter(batch=>['Replica trees modeled crown','Replica trees foreground crown'].includes(batch.name));
  const anchors=models.flatMap(batch=>Array.from({length:batch.count},(_,i)=>unpackPosition(batch,i)));
  assert.deepEqual(anchors.sort((a,b)=>a[0]-b[0]),locations.slice(0,6));
  const [modeled]=models;
  const shader={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};
  modeled.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/if \(woodlandBlade < 0\.5\) diffuseColor \*= texture2D/);
  draw(76,3);
  assert.ok(models.every(batch=>!batch.visible),'raised cameras retain the card-based aerial canopy');
  setReplicaFoliageDetail(trees,false);
  draw(42,0);
  assert.ok(models.every(batch=>batch.parent===null));
  assert.ok(visible(scene).every(batch=>triangleCount(batch)<140));
});

test('modeled coverage reaches across two streets without extending to aerial views',()=>{
  const {scene}=grove('Forest white oak',[[0,40,44],[0,40,55],[0,40,70]]);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,modeledClose:true});
  const draw=(y,z)=>updateReplicaFoliage(trees,0,y,z,3,undefined,200,0);
  const crowns=()=>visible(scene).filter(batch=>batch.name==='Replica trees modeled crown');
  draw(42,0);
  assert.deepEqual(crowns().flatMap(batch=>Array.from({length:batch.count},(_,i)=>unpackPosition(batch,i)[2])),[44,55]);
  draw(42,-10);
  assert.equal(crowns().reduce((count,batch)=>count+batch.count,0),2,'small camera shifts keep the established profiles');
  draw(58,0);
  assert.equal(crowns().length,0);
});

test('prominent surveyed crowns get finer leaf tufts while retaining canopy coverage',()=>{
  const {scene,stock}=grove('Forest Flowering dogwood',[[0,40,17],[0,40,22],[3,40,23]]);
  stock.setMatrixAt(0,new Matrix4().makeScale(2.5,5.5,2.5).setPosition(0,40,17));
  stock.setMatrixAt(1,new Matrix4().makeScale(4.5,12.8,4.5).setPosition(0,40,22));
  stock.setMatrixAt(2,new Matrix4().makeScale(4,12,4).setPosition(3,40,23));
  const woods=clusterReplicaFoliage(scene,{natural:true,software:true,detailed:true,modeledClose:true});
  updateReplicaFoliage(woods,0,42,0,3,undefined,200,0);
  const [feature]=visible(scene).filter(batch=>batch.name==='Replica trees foreground crown');
  assert.equal(feature.count,1);
  assert.deepEqual(unpackPosition(feature,0),[0,40,22]);
  assert.ok(triangleCount(feature)<41000);
  const normal=woodlandCloseGeometry(2), fine=feature.geometry;
  const blades=geometry=>Array.from(geometry.attributes.treeSheet.array).filter(sheet=>sheet===4).length;
  assert.equal(blades(fine),5*blades(normal));
  const atlas=replicaOpenTreeAtlas();
  for(const [azimuth,elevation] of [[.32,.15],[Math.PI/3,0],[Math.PI*2/3,-.2]]){
    const reference=projectedLeafPixels(normal,atlas.image,azimuth,elevation,.31);
    const pixels=projectedLeafPixels(fine,atlas.image,azimuth,elevation,.31);
    assert.ok(pixels>=reference,`tighter packets keep the original crown density (${pixels} vs ${reference})`);
  }
  atlas.dispose();
  normal.dispose();
  setReplicaFoliageDetail(woods,false);
  assert.equal(feature.parent,null);
});

test('canopy atlas is rasterised at 256px cells with mipmaps and anisotropy',()=>{
  const atlas=replicaTreeAtlas();
  assert.equal(atlas.image.width/8,256);
  assert.equal(atlas.generateMipmaps,true);
  assert.ok(atlas.anisotropy>=4);
  atlas.dispose();
});

test('Auto Low (compact software) keeps the cheap 128px atlas; detailed tiers get 256px',()=>{
  const low=replicaTreeAtlas(1),high=replicaTreeAtlas(2);
  assert.equal(low.image.width/8,128);
  assert.equal(high.image.width/8,256);
  assert.notEqual(low,high);
  low.dispose();high.dispose();
});

test('stationary rich foliage responds to changes in tier, reach and viewing direction',()=>{
  const {scene}=grove('Forest White oak',[[0,40,60]]);
  const trees=clusterReplicaFoliage(scene,{natural:true,software:false});
  const camera=new PerspectiveCamera(55,1,.1,500),frustum=new Frustum();
  camera.position.set(0,40,0);
  const aim=z=>{
    camera.lookAt(0,40,z);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  };
  const update=(tier,reach,time)=>updateReplicaFoliage(trees,0,40,0,tier,frustum,reach,time);
  const detailed=()=>visible(scene).some(mesh=>mesh.name.endsWith('detail'));
  aim(60);
  update(0,200,0);
  assert.equal(detailed(),false);
  update(3,200,1);
  assert.ok(detailed());
  const version=visible(scene)[0].instanceMatrix.version;
  update(3,200,2);
  assert.equal(visible(scene)[0].instanceMatrix.version,version);
  update(3,1,3);
  assert.equal(visible(scene).length,0);
  update(3,200,4);
  assert.ok(detailed());
  aim(-60);
  update(3,200,5);
  assert.equal(visible(scene).length,0);
  aim(60);
  update(3,200,6);
  assert.ok(detailed());
});
