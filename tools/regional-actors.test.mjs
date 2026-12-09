import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{contents:`
    export {Color, Scene, Vector3} from 'three';
    export {Models} from './src/entities/models';
    export {Ped} from './src/entities/ped';
    export {Player} from './src/entities/player';
    export {pedestrianStep} from './src/entities/pedestrianMotion';
    export {Vehicle} from './src/entities/vehicle';
    export {lookControls} from './src/core/lookControls';
  `,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {Color,Scene,Vector3,Models,Ped,Player,pedestrianStep,Vehicle,lookControls}=await import(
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
  lookControls.reflections.value=1;
  const near=makeFrame();
  const paint=near.find(mesh=>mesh.material.name==='Vehicle paint');
  const glass=near.find(mesh=>mesh.material.name==='Vehicle glazing');
  assert.ok(paint.geometry.instanceCount>=9);
  // Both follow the scene's PMREM sky probe instead of a private cubemap,
  // and both carry the clearcoat that makes the probe and the sun glint.
  assert.equal(paint.material.envMap,null);
  assert.equal(paint.material.envMap,glass.material.envMap);
  assert.equal(paint.material.clearcoat,1);
  assert.equal(glass.material.clearcoat,1);
  assert.ok(paint.material.envMapIntensity>0&&glass.material.envMapIntensity>0);
  lookControls.reflections.value=0;
  const muted=makeFrame();
  assert.equal(muted.find(mesh=>mesh.material.name==='Vehicle paint').material.envMapIntensity,0);
  lookControls.reflections.value=1;
  // Far cars keep the single stock enamel shell; only the regional coats use
  // the coachwork batch.
  const far=makeFrame({range:30,night:1});
  const farPaint=far.find(mesh=>mesh.material.name==='Vehicle enamel');
  assert.ok(farPaint&&farPaint.material.isMeshPhysicalMaterial);
  assert.ok(far.every(mesh=>mesh.material.name!=='Vehicle paint'));
  const compact=makeFrame({software:true,compact:true,night:1,reverseDrive:true});
  assert.ok(compact.every(mesh=>!mesh.material.isMeshPhysicalMaterial));
  assert.ok(compact.every(mesh=>mesh.material.name!=='Vehicle paint'));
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
  assert.ok(legacy.every(mesh=>mesh.material.name!=='Vehicle paint'));
  assert.ok(lampHas(legacy,0xd98755));
});

test('Ultra batches one joined shell per nearby car kind and reserves the driver car',()=>{
  const scene=new Scene(),models=new Models(scene),eye=new Vector3(0,2,0);
  const detail={eye,range:24,nearbyActors:6,regional:true};
  models.begin(eye,detail);
  const highChildren=scene.children.length;
  models.at(0,0,4,0);
  assert.equal(models.refinedVehicle('Courier',0x9a6250,true,0,0,4),false);
  models.begin(eye,{...detail,ultra:true});
  for(let i=0;i<3;i++){
    models.at(i,0,4,0);
    assert.equal(models.refinedVehicle('Courier',0x9a6250,false,i,0,4),true);
  }
  assert.equal(models.refinedVehicle('Wagon',0x9a6250,false,0,0,9),false);
  assert.equal(models.refinedVehicle('Courier',0x9a6250,true,0,0,55),false);
  models.at(1,0,8,0);
  assert.equal(models.refinedVehicle('Courier',0x9a6250,true,1,0,8),true);
  assert.equal(models.refinedVehicle('Wagon',0x9a6250,true,0,0,9),false);
  models.finish();

  const shells=scene.children.filter(mesh=>mesh.name.startsWith('Sculpted '));
  assert.equal(shells.length,1);
  assert.ok(shells[0].visible);
  const {geometry,material}=shells[0];
  assert.equal(geometry.instanceCount,4);
  assert.ok(geometry.getIndex());
  assert.ok(geometry.getAttribute('surfaceStyle'));
  assert.ok(material.isMeshStandardMaterial);
  const transform=geometry.getAttribute('actorTransform2');
  assert.deepEqual([transform.getY(3),transform.getZ(3),transform.getW(3)],[1,0,8]);

  models.begin(eye,detail);
  assert.equal(scene.children.length,highChildren);
  assert.equal(models.refinedVehicle('Courier',0x9a6250,true,1,0,8),false);
  models.begin(eye,{...detail,ultra:true});
  models.finish();
  assert.equal(geometry.instanceCount,0);
  assert.equal(shells[0].visible,false);
});

test('Ultra pedestrian detail is capped and never enters a software frame',()=>{
  const eye=new Vector3(0,2,0);
  const detail={eye,range:24,nearbyActors:6,regional:true,ultra:true};
  const software=new Models(new Scene(),true);
  software.begin(eye,detail);
  assert.equal(software.claimPedestrianDetail(0,2,2),false);
  const scene=new Scene(),models=new Models(scene);
  models.begin(eye,detail);
  assert.equal(models.claimPedestrianDetail(0,2,47),false);
  for(let i=0;i<10;i++){
    assert.equal(models.claimPedestrianDetail(0,2,4),true);
    models.part('pedHead',0,1.7,4,.23,.26,.21,0xb98360);
    models.part('pedTorso',0,1.2,4,.44,.46,.29,0xb69371);
  }
  assert.equal(models.claimPedestrianDetail(0,2,4),false);
  models.finish();
  assert.equal(scene.children.filter(mesh=>mesh.visible&&mesh.geometry.instanceCount===10).length,2);
  models.begin(eye,{...detail,compact:true});
  assert.equal(models.claimPedestrianDetail(0,2,4),false);
});

test('Ultra pedestrians leave enough round parts for the local character in a full frame',()=>{
  const scene=new Scene(),models=new Models(scene),eye=new Vector3(0,2,0);
  const detail={eye,range:24,nearbyActors:6,regional:true,ultra:true};
  function fill(shape,slotsLeft){
    const count=models.remaining(shape)-slotsLeft;
    models.at(0,0,4,0);
    for(let i=0;i<count;i++)models.part(shape,0,1,0,.1,.1,.1,0x384655);
  }

  models.begin(eye,detail);
  fill('round',61);
  assert.equal(models.claimPedestrianDetail(0,2,4),false);
  models.begin(eye,detail);
  fill('sleeve',7);
  assert.equal(models.claimPedestrianDetail(0,2,4),false);

  models.begin(eye,detail);
  fill('round',62);
  fill('sleeve',8);
  Object.assign(new Ped(4),{z:4,pace:.45}).draw(models);
  assert.equal(models.remaining('round'),36);
  assert.equal(models.remaining('sleeve'),0);
  const player=new Player();
  player.setLeadAppearance({...player.appearance,hairStyle:'curly'});
  assert.doesNotThrow(()=>player.draw(models));
  models.finish();
  assert.ok(scene.children.every(mesh=>mesh.geometry.instanceCount<=mesh.geometry.getAttribute('instanceColor').count));
});
