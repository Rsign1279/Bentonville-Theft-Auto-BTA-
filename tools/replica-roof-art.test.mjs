import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderLib } from 'three';

const {outputFiles:[module]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaRoofArt.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(bundle){
    bundle.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  }}],
});
const {describeReplicaRoofs,finishRoofProgram,showRoofEquipment,roofProfileAttribute,roofFinishAttribute}=await import(
  `data:text/javascript;base64,${Buffer.from(module.contents).toString('base64')}`
);

test('welds seam vertices into an independent finish per roof without moving survey triangles',()=>{
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    0,8,0, 0,8,21, 16,8,0, 16,8,0, 0,8,21, 16,8,21,
    32,6,0, 32,6,7, 42,6,0, 42,6,0, 32,6,7, 42,6,7,
    0,8,0, 0,3,0, 16,3,0,
  ],3));
  const mesh=new Mesh(geometry,new MeshStandardMaterial());
  mesh.position.set(-201,5,170);
  mesh.updateMatrixWorld();
  const raw=geometry.attributes.position;
  const roofs=describeReplicaRoofs(mesh);
  const attributes=mesh.geometry.getAttribute(roofProfileAttribute);
  assert.equal(roofs.length,2);
  assert.equal(geometry.attributes.position,raw);
  assert.equal(geometry.index,null);
  const commercial=attributes.getX(0),house=attributes.getX(6);
  assert.notEqual(commercial,house);
  for(let i=0;i<6;i++)assert.equal(attributes.getX(i),commercial);
  for(let i=6;i<12;i++)assert.equal(attributes.getX(i),house);
  assert.equal(attributes.getZ(0),1,'the flat commercial footprint uses membrane');
  assert.equal(attributes.getZ(6),0,'the neighboring small building uses its own house finish');
  assert.equal(attributes.getX(13),0,'wall triangles do not get their own roof profile');
});

test('roof finish uses footprint alignment and anti-aliased seams at both aerial detail levels',()=>{
  for(const far of [false,true]){
    const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    finishRoofProgram(shader,far);
    assert.match(shader.vertexShader,/vReplicaRoofProfile = replicaRoofProfile/);
    assert.match(shader.fragmentShader,/dot\(roofPoint,roofAxis\)/);
    assert.match(shader.fragmentShader,/roofPixel = fwidth\(roofMeters\)/);
    assert.match(shader.fragmentShader,/replicaRoofSeam\(lay,\.052,roofPixel\.y\*4\.8\)/);
    assert.match(shader.fragmentShader,/colorAge/);
    assert.match(shader.fragmentShader,far?/roofMask\*1\.0/:/roofMask\*\.93/);
  }
});

test('flat roofs gain bounded solar rows, skylights and stains that fade by pixel size',()=>{
  for(const far of [false,true]){
    const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    finishRoofProgram(shader,far);
    for(const token of [/solarOn/,/skyGlass/,/pond/,/plantInner/,/plantRes/])assert.match(shader.fragmentShader,token);
    assert.ok(shader.fragmentShader.indexOf('solarOn')<shader.fragmentShader.indexOf('diffuseColor.rgb = mix(diffuseColor.rgb,roofColor'));
  }
});

test('large flat and compact roof pieces cover different finish families while a labeled civic roof keeps its intended finish',()=>{
  const geometry=new BufferGeometry();
  const positions=[];
  for(let i=0;i<40;i++){
    const x=47*i,y=20,z=-570-i*9,w=i<20?27:9,d=i<20?26:8;
    positions.push(x,y,z,x,y,z+d,x+w,y,z,x+w,y,z,x,y,z+d,x+w,y,z+d);
  }
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  const survey=new Mesh(geometry,new MeshStandardMaterial());
  const roofs=describeReplicaRoofs(survey);
  const finish=geometry.getAttribute(roofFinishAttribute);
  assert.equal(roofs.length,40);
  assert.equal(finish.count,240);
  assert.deepEqual(new Set(roofs.map(roof=>roof.finish)),new Set([1,2,3,4,5]));
  assert.ok(roofs.slice(0,20).every(roof=>roof.finish!==1));
  assert.equal(new Set(Array.from({length:6},(_,i)=>finish.getZ(i))).size,1);
  const landmark=new Mesh(new PlaneGeometry(32,27).rotateX(-Math.PI/2),new MeshStandardMaterial());
  assert.equal(describeReplicaRoofs(landmark,true,'reflective')[0].finish,3);
  assert.equal(landmark.geometry.getAttribute(roofFinishAttribute).getW(0),1);
});

test('capped equipment and coping stay inside the surveyed rooftop and disappear on Low',()=>{
  const scene=new Group();
  const roof=new Mesh(new PlaneGeometry(26,28).rotateX(-Math.PI/2),new MeshStandardMaterial());
  roof.position.set(20,10,-16);
  scene.add(roof);
  scene.updateMatrixWorld();
  const pieces=describeReplicaRoofs(roof);
  showRoofEquipment(scene,false,pieces);
  assert.equal(scene.children.length,1);
  showRoofEquipment(scene,true,pieces);
  const batch=scene.children.find(child=>child.name==='Replica roof parapets and mechanical equipment');
  assert.ok(batch?.isMesh&&batch.castShadow);
  assert.ok(batch.geometry.index.count>200);
  const position=batch.geometry.attributes.position;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
    assert.ok(x>=6.8&&x<=33.2&&y>=9.98&&y<11.2&&z>=-30.2&&z<=-1.8,`roof equipment ${x}, ${y}, ${z}`);
  }
  showRoofEquipment(scene,false);
  assert.equal(batch.visible,false);
  showRoofEquipment(scene,true);
  assert.equal(batch.visible,true);
  assert.equal(scene.children.length,2);
});
