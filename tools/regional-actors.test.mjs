import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{contents:`
    export {Color, Scene, Vector3} from 'three';
    export {Models} from './src/entities/models';
    export {Ped} from './src/entities/ped';
    export {pedestrianStep} from './src/entities/pedestrianMotion';
    export {Vehicle} from './src/entities/vehicle';
  `,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {Color,Scene,Vector3,Models,Ped,pedestrianStep,Vehicle}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

test('pedestrian gait has alternating grounded stance and stable leg lengths',()=>{
  for(const pace of [0,.4,1]){
    const phase=Math.PI*1.57,bob=.022;
    const left=pedestrianStep(phase,pace,bob,-1),right=pedestrianStep(phase,pace,bob,1);
    assert.ok(Math.abs(right.ankleY+bob-.1025)<1e-8);
    assert.ok(left.ankleY+.00001>=right.ankleY+.175*pace);
    for(let i=0;i<60;i++){
      const step=pedestrianStep(i*Math.PI/30,pace,bob,-1);
      assert.ok(Math.abs(Math.hypot(step.kneeZ,step.kneeY-step.hipHeight)-.456)<1e-8);
      assert.ok(Math.abs(Math.hypot(step.ankleZ-step.kneeZ,step.ankleY-step.kneeY)-.449)<1e-8);
    }
  }
});

test('regional paint, glass and lamps opt into hardware rendering',()=>{
  const makeFrame=({software=false,range=5,night=0,reverseDrive=false,regional=true,compact=false}={})=>{
    const scene=new Scene(),models=new Models(scene,software),eye=new Vector3(0,2,-range);
    models.begin(eye,{eye,range:24,nearbyActors:6,compact,regional,night});
    const car=new Vehicle(0).place('Courier',0,0,0);
    car.reverseDrive=reverseDrive;
    car.draw(models,0,false);
    Object.assign(new Ped(2),{pace:.45}).draw(models);
    models.finish();
    return scene.children.filter(mesh=>mesh.visible);
  };
  const near=makeFrame();
  const paint=near.find(mesh=>mesh.material.isMeshPhysicalMaterial);
  const glass=near.find(mesh=>mesh.material.isMeshStandardMaterial&&!mesh.material.isMeshPhysicalMaterial);
  assert.ok(paint.geometry.instanceCount>=9);
  assert.equal(paint.material.envMap,glass.material.envMap);
  assert.equal(paint.material.envMap.isDataTexture,true);
  const far=makeFrame({range:30,night:1});
  assert.ok(far.every(mesh=>!mesh.material.envMap));
  const compact=makeFrame({software:true,compact:true,night:1,reverseDrive:true});
  assert.ok(compact.every(mesh=>!mesh.material.envMap));
  assert.ok(compact.every(mesh=>mesh.geometry.instanceCount<=mesh.geometry.getAttribute('instanceColor').count));
  const lampHas=(meshes,tint)=>{
    const lamps=meshes.find(mesh=>mesh.material.isMeshBasicMaterial).geometry;
    const color=new Color(tint),attribute=lamps.getAttribute('instanceColor');
    return Array.from({length:lamps.instanceCount},(_,i)=>i).some(i=>
      Math.abs(attribute.getX(i)-color.r)<1e-7&&Math.abs(attribute.getY(i)-color.g)<1e-7&&
      Math.abs(attribute.getZ(i)-color.b)<1e-7);
  };
  const reversing=makeFrame({night:1,reverseDrive:true});
  for(const tint of [0xffecd3,0xffefcf])assert.ok(lampHas(reversing,tint));
  assert.ok(lampHas(compact,0xd98755));
  assert.ok(!lampHas(compact,0xffefcf));
  const legacy=makeFrame({regional:false,reverseDrive:true});
  assert.ok(legacy.every(mesh=>!mesh.material.envMap));
  assert.ok(lampHas(legacy,0xd98755));
});
