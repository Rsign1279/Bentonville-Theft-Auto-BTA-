import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderLib} from 'three';

const {outputFiles:[bundle]} = await build({
  stdin:{contents:"export * from './src/world/replicaCrystalExteriors';export {pathEdgeStrips} from './src/world/replicaCrystalGrounds';",
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  }}],
});
const {prepareReplicaCrystalExteriors,setReplicaCrystalDetail,pathEdgeStrips} = await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function site() {
  const scene=new Group();
  const lawn=new Mesh(new PlaneGeometry(60,60,30,30).rotateX(-Math.PI/2).translate(1050,6.4,-2160),
    new MeshStandardMaterial({name:'crystal · Planted embankment'}));
  const path=new Mesh(new PlaneGeometry(2.4,16).rotateX(-Math.PI/2).translate(1035,6.5,-2160),
    new MeshStandardMaterial({name:'crystal · Ozark limestone'}));
  const corners=[[1074.37,-2118],[1074.835,-2125.92],[1079.49,-2161.875],[1084.152,-2182.509]];
  const positions=[],indices=[];
  for(let i=0;i+1<corners.length;i++){
    const [x,z]=corners[i],[u,w]=corners[i+1],o=positions.length/3;
    positions.push(x,2.715,z,x,21.444,z,u,21.444,w,u,2.715,w);
    indices.push(o,o+1,o+2,o,o+2,o+3);
  }
  const shell=new Mesh(new BufferGeometry(),new MeshStandardMaterial({name:'Running bond brick'}));
  shell.geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  shell.geometry.setIndex(indices);
  for(const m of [lawn,path,shell]) m.userData.group=m===shell?'new_shells':'campus';
  scene.add(lawn,path,shell);
  return {scene,lawn};
}

test('lawn shader has multi-scale sun, shade, clover and two-direction mow bands',()=>{
  const {scene,lawn}=site();
  prepareReplicaCrystalExteriors(scene,false);
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
  lawn.material.onBeforeCompile(shader);
  for(const token of ['float broad=','float shade=','float clover=','float thin=','bandA','bandB','mix(bandA.x,bandB.x,panel)'])
    assert.ok(shader.fragmentShader.includes(token),token);
});

test('path edge strips follow boundary edges only and lie outside the path',()=>{
  const v=(x,y,z)=>({x,y,z});
  // Two triangles forming a 2x4 rectangle; the shared diagonal must not get a strip.
  const A=v(0,0,0),B=v(2,0,0),C=v(2,0,4),D=v(0,0,4);
  const {positions,colors}=pathEdgeStrips([[A,B,C],[A,C,D]],.2);
  assert.equal(positions.length,4*6*3);
  assert.equal(colors.length,positions.length);
  for(let i=0;i<positions.length;i+=3) {
    const x=positions[i],z=positions[i+2];
    assert.ok(x<=2.2+1e-9&&x>=-.2-1e-9&&z<=4.2+1e-9&&z>=-.2-1e-9);
  }
});

test('detailed grounds add boulders, clumps, curb lines and stay hidden on Low',()=>{
  const {scene}=site();
  prepareReplicaCrystalExteriors(scene,true);
  const names=['Limestone boulders scattered on the museum lawn','Ornamental grass clumps on the museum lawn',
    'Limestone curb lines along the museum walks'];
  for(const name of names) assert.ok(scene.getObjectByName(name),name);
  assert.ok(scene.getObjectByName(names[0]).count>5);
  const boulders=scene.getObjectByName(names[0]);
  assert.equal(boulders.parent.parent.visible,true);
});

test('museum planting detail is built only on demand with layered limestone and separate native plants',()=>{
  const {scene}=site();
  const boulderName='Limestone boulders scattered on the museum lawn';
  const flowerName='Purple coneflower in mapped lawn planting beds';
  const fernName='Christmas fern along the museum planting beds';
  prepareReplicaCrystalExteriors(scene,false);
  for(const name of [boulderName,flowerName,fernName]) assert.equal(scene.getObjectByName(name),undefined);
  setReplicaCrystalDetail(scene,true);
  const rocks=scene.getObjectByName(boulderName);
  const flowers=scene.getObjectByName(flowerName);
  const ferns=scene.getObjectByName(fernName);
  for(const mesh of [rocks,flowers,ferns]) {
    assert.ok(mesh.isInstancedMesh && mesh.count>5);
    assert.ok(mesh.material.vertexColors);
    assert.equal(mesh.geometry.getAttribute('position').count,mesh.geometry.getAttribute('color').count);
  }
  const limestone=rocks.geometry.getAttribute('color');
  // Weathered seams grade from sandy highlights to a darker sheltered band.
  assert.ok(limestone.getX(16)<limestone.getX(24)*.85);
  assert.ok(rocks.geometry.index.count/3<=80);
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
  rocks.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/instanceMatrix\*stoneInstance/);
  assert.match(shader.fragmentShader,/weatheredSeam/);
  setReplicaCrystalDetail(scene,false);
  for(const mesh of [rocks,flowers,ferns]) assert.equal(mesh.parent.parent.visible,false);
  setReplicaCrystalDetail(scene,true);
  assert.equal(scene.getObjectByName(fernName),ferns);
});

test('rich meadow relief uses one packed sample while the compact lawn keeps its material and geometry',()=>{
  const {scene,lawn}=site(), geometry=lawn.geometry;
  prepareReplicaCrystalExteriors(scene,false);
  const material=lawn.material;
  const compile=mesh=>{
    const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    return shader;
  };
  const low=compile(lawn);
  assert.doesNotMatch(low.fragmentShader,/museumBladeMap|meadowSlope/);
  setReplicaCrystalDetail(scene,true);
  const rich=compile(lawn);
  const bladeMap=rich.uniforms.museumBladeMap.value;
  assert.equal(bladeMap.image.width,256);
  assert.equal((rich.fragmentShader.match(/texture2D\(museumBladeMap/g)??[]).length,1);
  assert.match(rich.fragmentShader,/packedBlades\.gb/);
  assert.match(rich.fragmentShader,/reflectedLight\.indirectDiffuse\*=meadowCavity/);
  const path=scene.getObjectByName('Limestone finish on mapped Crystal Bridges paths');
  const paving=compile(path).fragmentShader;
  assert.match(paving,/limestoneSlope/);
  assert.match(paving,/float breakA=/);
  assert.match(paving,/float breakB=/);
  assert.match(paving,/fwidth\(local\)/);
  assert.equal(path.material.map.image.width,128);
  assert.equal(lawn.material,material);
  assert.equal(lawn.geometry,geometry);
  setReplicaCrystalDetail(scene,false);
  assert.equal(compile(lawn).fragmentShader,low.fragmentShader);
});

test('garden glazing retains the compact material and uses actual pane transforms in the detailed finish',()=>{
  const {scene}=site();
  prepareReplicaCrystalExteriors(scene,false);
  const panes=scene.getObjectByName('Museum recessed exterior glazing');
  const compact=panes.material;
  const transforms=panes.instanceMatrix;
  setReplicaCrystalDetail(scene,true);
  const shader={vertexShader:ShaderLib.physical.vertexShader,fragmentShader:ShaderLib.physical.fragmentShader,uniforms:{}};
  panes.material.onBeforeCompile(shader);
  assert.notEqual(panes.material,compact);
  assert.equal(panes.instanceMatrix,transforms);
  assert.match(shader.vertexShader,/instanceMatrix \* panePoint/);
  assert.match(shader.fragmentShader,/reflect\(-eye, paneNormal\)/);
  assert.match(shader.fragmentShader,/float treeline=smoothstep/);
  assert.match(shader.fragmentShader,/glazingGasket/);
  assert.match(shader.fragmentShader,/outgoingLight=mix\(outgoingLight,reflection\*sheet/);
  setReplicaCrystalDetail(scene,false);
  assert.equal(panes.material,compact);
  assert.equal(panes.instanceMatrix,transforms);
});

test('weathered facade retains the repaired wall geometry and keeps the rich material out of Low',()=>{
  const {scene}=site();
  prepareReplicaCrystalExteriors(scene,false);
  const wall=scene.getObjectByName('Museum recessed garden façade').children.find(node=>node.material.name==='Museum fired-clay masonry');
  const originalGeometry=wall.geometry, compact=wall.material;
  setReplicaCrystalDetail(scene,true);
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
  wall.material.onBeforeCompile(shader);
  assert.equal(wall.geometry,originalGeometry);
  assert.notEqual(wall.material,compact);
  for(const term of ['rainRun','risingDamp','salts']) assert.ok(shader.fragmentShader.includes(term));
  setReplicaCrystalDetail(scene,false);
  assert.equal(wall.material,compact);
  assert.equal(wall.geometry,originalGeometry);
});
