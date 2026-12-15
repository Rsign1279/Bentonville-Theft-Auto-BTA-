import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {
  BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, Raycaster, ShaderLib, Vector3,
} from 'three';

const {outputFiles:[bundle]} = await build({
  stdin:{contents:"export * from './src/world/replicaCrystalExteriors';",resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  }}],
});
const {prepareReplicaCrystalExteriors,setReplicaCrystalDetail} = await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function museum() {
  const corners = [[1074.37,-2118],[1074.835,-2125.92],[1079.49,-2161.875],[1084.152,-2182.509]];
  const positions = [], indices = [];
  for (let i=0;i+1<corners.length;i++) {
    const [x,z] = corners[i], [u,v] = corners[i+1], offset = positions.length / 3;
    positions.push(x,2.715,z,x,21.444,z,u,21.444,v,u,2.715,v);
    indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
  }
  const shell = new Mesh(new BufferGeometry(), new MeshStandardMaterial({name:'Running bond brick'}));
  shell.geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  shell.geometry.setIndex(indices);
  shell.userData.group = 'new_shells';
  const lawn = new Mesh(new PlaneGeometry(),new MeshStandardMaterial({name:'crystal · Planted embankment'}));
  lawn.userData.group = 'campus';
  const bank = new Mesh(new PlaneGeometry(7,5).rotateX(-Math.PI/2).translate(1044,6,-2140),
    new MeshStandardMaterial({name:'Water tone 6'}));
  bank.userData.group = 'water';
  const scene = new Group();
  scene.add(shell,lawn,bank);
  return {scene,shell,lawn,bank};
}

test('the museum wall becomes open around registered inset glass and gains a separate grass finish',()=>{
  const {scene,shell,lawn,bank}=museum();
  const originalWater=bank.geometry;
  prepareReplicaCrystalExteriors(scene,true);
  scene.updateMatrixWorld(true);
  assert.equal(shell.geometry.index.count,0,'the surveyed brick wall triangles were replaced');
  assert.equal(lawn.material.name,'Museum garden fescue');
  assert.equal(bank.geometry,originalWater,'water geometry remains archive-owned');
  const art=scene.getObjectByName('Museum recessed garden façade');
  const glazing=art.getObjectByName('Museum recessed exterior glazing');
  const masonry=art.children.find(mesh=>mesh.material?.name==='Museum fired-clay masonry');
  assert.equal(glazing.count,66);
  const position=new Vector3(),normal=new Vector3(0,0,1),matrix=new Matrix4();
  glazing.getMatrixAt(0,matrix);
  position.setFromMatrixPosition(matrix).add(new Vector3(0,.19,0));
  normal.transformDirection(matrix);
  const ray=new Raycaster(position.clone().add(normal),normal.clone().negate());
  assert.equal(ray.intersectObject(masonry).length,0,'brickwork does not cross the aperture');
  assert.ok(Math.abs(ray.intersectObject(glazing)[0].distance-1)<.001,'the light path reaches real glazing');
  const stones=art.getObjectByName('Limestone and river gravel at the museum waterline');
  assert.ok(stones.count>0);
  const reeds=art.getObjectByName('Short sedge pockets at the museum waterline');
  assert.ok(reeds.count>0);
  const shoreline=stones.parent.parent;
  assert.equal(reeds.parent.parent,shoreline);
  setReplicaCrystalDetail(scene,false);
  assert.equal(shoreline.visible,false);
  assert.equal(glazing.visible,true);
});

test('a different wall topology preserves the archive meshes',()=>{
  const {scene,shell,lawn}=museum();
  const position=[0,0,0,0,1,0,1,1,0];
  shell.geometry.setAttribute('position',new Float32BufferAttribute(position,3));
  shell.geometry.setIndex([0,1,2]);
  prepareReplicaCrystalExteriors(scene,true);
  assert.equal(shell.geometry.index.count,3);
  assert.equal(lawn.material.name,'crystal · Planted embankment');
  assert.equal(scene.getObjectByName('Museum recessed garden façade'),undefined);
});

test('rich grounds follow the site geometry and remain lazy and reversible on Low',()=>{
  const {scene,lawn,bank}=museum();
  lawn.geometry = new PlaneGeometry(23,34).rotateX(-Math.PI/2).translate(1041,6.4,-2154);
  const path = new Mesh(new PlaneGeometry(2.4,5).rotateX(-Math.PI/2).translate(1035,6.5,-2154),
    new MeshStandardMaterial({name:'crystal · Ozark limestone'}));
  path.userData.group='campus';
  const north = new Mesh(new PlaneGeometry(21,28).rotateX(-Math.PI/2).translate(1032,13,-1953),
    new MeshStandardMaterial({name:'Water tone 4'}));
  north.userData.group='water';
  scene.add(path,north);
  const before=[path.geometry,bank.geometry,north.geometry];
  prepareReplicaCrystalExteriors(scene,false);
  assert.equal(scene.getObjectByName('Native tufted lawn edge groundcover'),undefined);
  assert.equal(scene.getObjectByName('Limestone finish on mapped Crystal Bridges paths'),undefined);
  const shader = {vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
  lawn.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.museumGardenDetail.value,0);
  assert.match(shader.fragmentShader,/museumGardenDetail > \.5/);
  assert.match(shader.fragmentShader,/float museumBed/);
  setReplicaCrystalDetail(scene,true);
  assert.equal(shader.uniforms.museumGardenDetail.value,1);
  const paving=scene.getObjectByName('Limestone finish on mapped Crystal Bridges paths');
  const flowers=scene.getObjectByName('Gold coreopsis in mapped lawn planting beds');
  const sedges=scene.getObjectByName('Short sedge pockets at the museum waterline');
  assert.ok(flowers.count>0&&sedges.count>0);
  const position=paving.geometry.getAttribute('position');
  for(let i=0;i<position.count;i++) assert.ok(Math.abs(position.getY(i)-6.527)<.001);
  let stoneGroups=0;
  scene.traverse(mesh=>{
    if(mesh.name==='Limestone and river gravel at the museum waterline' && mesh.count>0) stoneGroups++;
  });
  assert.equal(stoneGroups,2);
  assert.deepEqual([path.geometry,bank.geometry,north.geometry],before);
  setReplicaCrystalDetail(scene,false);
  assert.equal(shader.uniforms.museumGardenDetail.value,0);
  assert.equal(paving.parent.visible,false);
  setReplicaCrystalDetail(scene,true);
  assert.equal(scene.getObjectByName(paving.name),paving);
  assert.equal(paving.parent.visible,true);
});
