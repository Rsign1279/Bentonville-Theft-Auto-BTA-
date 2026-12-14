import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,PlaneGeometry,ShaderLib,Vector3} from 'three';

const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export { describeReplicaRoofs, finishRoofProgram, showRoofEquipment } from './src/world/replicaRoofArt';
      export { planReplicaRoofStructures } from './src/world/replicaRoofStructures';`,
    resolveDir:fileURLToPath(new URL('../',import.meta.url)),
  },
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {describeReplicaRoofs,finishRoofProgram,showRoofEquipment,planReplicaRoofStructures}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'),
);

function flatRoof(size=35){
  const geometry=new PlaneGeometry(size,size).rotateX(-Math.PI/2).translate(0,18,0);
  const mesh=new Mesh(geometry,new MeshStandardMaterial());
  mesh.userData.group='buildings';
  return mesh;
}

test('fitted service rooms and monitor roofs stay within the shell and share a reusable render batch',()=>{
  const tile=new Group(),roof=flatRoof(66);
  tile.add(roof);
  tile.updateMatrixWorld(true);
  const pos=roof.geometry.getAttribute('position'),indices=roof.geometry.index;
  const [piece]=describeReplicaRoofs(roof);
  const assemblies=planReplicaRoofStructures(piece);
  assert.ok(assemblies.filter(item=>item.color===0x545a56).length===3,'three supported roof footprints fit');
  assert.ok(assemblies.some(item=>item.rise>.4),'clerestory has its own sloped top');
  assert.ok(assemblies.some(item=>item.height>1.15),'a service room breaks the flat silhouette');
  assert.ok(assemblies.some(item=>item.color===0x35424a),'top fan grilles differ from the glazing and trim');
  showRoofEquipment(tile,true,[piece]);
  const equipment=tile.getObjectByName('Replica roof parapets and mechanical equipment');
  assert.ok(equipment.geometry.index.count/3<=684*12,'tile equipment and skyline geometry share a hard triangle budget');
  assert.equal(roof.geometry.getAttribute('position'),pos);
  assert.equal(roof.geometry.index,indices);
  showRoofEquipment(tile,false);
  assert.equal(equipment.visible,false);
  showRoofEquipment(tile,true);
  assert.equal(tile.getObjectByName(equipment.name),equipment);
  assert.equal(equipment.visible,true);
});

test('middle-distance roofs use one compact silhouette instead of a full mechanical block',()=>{
  const roof=flatRoof(27);
  const [piece]=describeReplicaRoofs(roof);
  const boxes=planReplicaRoofStructures(piece,true);
  assert.equal(boxes.length,4);
  assert.ok(boxes.every(box=>box.y+box.height*.5+Math.abs(box.rise??0)*.5<19));
  assert.ok(boxes.slice(2).every(box=>box.rise!==0),'paired shells have a modeled ridge');
});

test('placement avoids a roof well on an irregular, rotated footprint',()=>{
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    -32,0,-23,32,0,-23,32,0,23,-32,0,23,
    -8,0,-7,8,0,-7,8,0,7,-8,0,7,
  ],3));
  geometry.setIndex([0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0]);
  const roof=new Mesh(geometry,new MeshStandardMaterial());
  roof.position.set(530,45,-874);
  roof.rotation.y=.37;
  roof.updateMatrixWorld(true);
  const [piece]=describeReplicaRoofs(roof);
  const boxes=planReplicaRoofStructures(piece);
  assert.ok(boxes.length>10);
  for(const box of boxes){
    const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>{
      const dx=u*box.width/2,dz=v*box.depth/2;
      return roof.worldToLocal(new Vector3(
        box.x+dx*Math.cos(box.angle)-dz*Math.sin(box.angle),box.y,
        box.z+dx*Math.sin(box.angle)+dz*Math.cos(box.angle),
      ));
    });
    assert.ok(corners.every(p=>Math.abs(p.x)<32&&Math.abs(p.z)<23),'outside roof edge is clear');
    assert.ok(corners.every(p=>p.x<=-8)||corners.every(p=>p.x>=8)||
      corners.every(p=>p.z<=-7)||corners.every(p=>p.z>=7),'well remains uncovered');
  }
});

test('new service-room shells avoid surveyed landmarks and homes',()=>{
  const tile=new Group(),roof=flatRoof(48),landmark=flatRoof(48);
  roof.position.x=154;
  landmark.position.x=286;
  landmark.userData.group='landmarks';
  tile.add(roof,landmark);
  tile.updateMatrixWorld(true);
  showRoofEquipment(tile,true,[
    ...describeReplicaRoofs(roof),...describeReplicaRoofs(landmark,true,'reflective'),
  ],[{kind:'home',point:[136,14,12]}]);
  const equipment=tile.getObjectByName('Replica roof parapets and mechanical equipment');
  assert.ok(equipment,'existing smaller landmark equipment stays');
  const positions=equipment.geometry.getAttribute('position');
  assert.ok(Array.from({length:positions.count},(_,i)=>positions.getX(i)).every(x=>x>260));
  assert.ok(Array.from({length:positions.count},(_,i)=>positions.getY(i)).every(y=>y<19.1));
});

test('the far skyline adds filtered window grids without redrawing the same facade geometry',()=>{
  const materialShader=()=>({vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader});
  const far=materialShader(),near=materialShader();
  finishRoofProgram(far,true);
  finishRoofProgram(near,false);
  assert.match(far.fragmentShader,/facadeFootprint = fwidth\(facadeAxis\)/);
  assert.match(far.fragmentShader,/mix\(diffuseColor.rgb,shadedGlass,pane/);
  assert.doesNotMatch(near.fragmentShader,/facadeFootprint/);
  assert.match(near.fragmentShader,/roofColor = mix\(roofColor,topCoat,repair/);
});

test('one facade keeps its parent roof origin and spacing across the whole width',()=>{
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    -5,30,-5,63,30,-5,63,30,12,-5,30,12,
    63,0,-5,-5,0,-5,
  ],3));
  geometry.setIndex([0,1,2,0,2,3,1,0,4,4,0,5]);
  const shell=new Mesh(geometry,new MeshStandardMaterial());
  describeReplicaRoofs(shell,false,undefined,true);
  const profile=geometry.getAttribute('replicaRoofProfile'),finish=geometry.getAttribute('replicaRoofFinish');
  for(const i of [1,4,5]){
    assert.equal(profile.getX(i),profile.getX(0),'window spacing matches across both wall triangles');
    assert.equal(finish.getX(i),finish.getX(0));
    assert.equal(finish.getY(i),finish.getY(0));
  }
});
