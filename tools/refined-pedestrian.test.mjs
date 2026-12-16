import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Mesh,MeshBasicMaterial,Raycaster,Scene,SphereGeometry,Vector3} from 'three';

const {outputFiles}=await build({stdin:{contents:`
  export {pedTorsoGeometry,pedHeadGeometry,pedHairGeometry,pedLimbGeometry,pedShoeGeometry,pedGarmentGeometry} from './src/entities/pedestrianGeometry';
  export {drawRefinedPedestrian,drawStreetPedestrian,refinedPedestrianStride} from './src/entities/refinedPedestrian';
  export {pedestrianLook} from './src/characters/pose';
  export {Ped} from './src/entities/ped';
  export {Models} from './src/entities/models';
`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'esm',write:false});
const {drawRefinedPedestrian,drawStreetPedestrian,pedTorsoGeometry,pedHeadGeometry,pedHairGeometry,pedLimbGeometry,
  pedShoeGeometry,pedGarmentGeometry,refinedPedestrianStride,pedestrianLook,Ped,Models}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

test('pedestrian torso and head are closed, smoothly shaded, compact silhouettes',()=>{
  for(const geometry of [pedTorsoGeometry(),pedHeadGeometry()]){
    const normals=geometry.getAttribute('normal');
    const positions=geometry.getAttribute('position');
    const indices=geometry.getIndex();
    assert.ok(indices.count/3<=400);
    assert.ok(positions.count<210);
    assert.equal(normals.count,positions.count);
    assert.ok(geometry.boundingSphere.radius<.77);
    const edges=new Map();
    for(let i=0;i<indices.count;i+=3){
      const a=indices.getX(i),b=indices.getX(i+1),c=indices.getX(i+2);
      for(const [start,end] of [[a,b],[b,c],[c,a]]){
        const key=start<end?`${start}/${end}`:`${end}/${start}`;
        const entry=edges.get(key)??{count:0,direction:0};
        entry.count++;
        entry.direction+=start<end?1:-1;
        edges.set(key,entry);
      }
    }
    assert.ok([...edges.values()].every(({count,direction})=>count===2&&direction===0));
    assert.ok(Array.from(normals.array).every(Number.isFinite));
    assert.ok(normals.getZ(Math.floor(positions.count*.5))>.5);
  }
});

test('nearby stride keeps stance shoes at ground height and leg segments at fixed lengths',()=>{
  for(const pace of [0,.15,.45,1])for(const side of [-1,1]){
    let stance=0,swing=0;
    for(let frame=0;frame<120;frame++){
      const phase=frame*Math.PI/60;
      const stride=refinedPedestrianStride(phase,pace,side);
      const {kneeY,kneeZ,hipHeight,ankleY,ankleZ,bob,pitch}=stride;
      assert.ok(Math.abs(Math.hypot(kneeY-hipHeight,kneeZ)-.464)<1e-8);
      assert.ok(Math.abs(Math.hypot(ankleY-kneeY,ankleZ-kneeZ)-.451)<1e-8);
      assert.ok(ankleY+bob>=.103-1e-8);
      if(Math.abs(ankleY+bob-.103)<1e-8){
        assert.ok(Math.abs(pitch)<1e-8);
        stance++;
      }else swing++;
    }
    assert.ok(stance>=76);
    if(pace>0)assert.ok(swing>=42);
  }
});

test('only ordinary nearby standing and walking actors use the new body batches',()=>{
  const palette={jacket:0x527f49,trousers:0x5a4e2e,trim:0x7d9a64,skin:0xb19177,hair:0x342a25};
  function draw(variant,attributes={},eligible=true,phone=false){
    const recorded=[];
    const models={regionalActors:true,refinedActors:true,hasActorDetail:()=>true,claimPedestrianDetail:()=>eligible,
      remaining:()=>512,at(){},part(...args){recorded.push(args);},segment(...args){recorded.push(args);}};
    const pedestrian=Object.assign(new Ped(variant),{pace:.4},attributes);
    pedestrian.draw(models,{x:0,y:0,z:0,yaw:0,palette,phone});
    return recorded;
  }
  const parts=draw(1);
  assert.ok(parts.some(([shape,,,,,,,tint])=>shape==='pedTorso'&&tint===palette.jacket));
  assert.ok(parts.some(([shape,,,,,,,tint])=>shape==='pedHead'&&tint===palette.skin));
  assert.equal(parts.filter(([shape])=>shape==='sleeve').length,8);
  assert.ok(parts.length<40);
  for(const attributes of [{hero:true},{cop:true},{rider:true},{crouch:true},{stun:.2},{streetFall:.2},{streetDizzy:true}]){
    assert.ok(draw(1,attributes).every(([shape])=>shape!=='pedTorso'&&shape!=='pedHead'));
  }
  for(const excluded of [draw(1,{},false),draw(1,{},true,true)]){
    assert.ok(excluded.every(([shape])=>shape!=='pedTorso'&&shape!=='pedHead'));
  }
});

test('an idle walker straightens both legs while keeping their shoes planted',()=>{
  for(const side of [-1,1]){
    const idle=refinedPedestrianStride(0,0,side);
    const walking=refinedPedestrianStride(0,.4,side);
    assert.ok(idle.hipHeight>walking.hipHeight+.08);
    assert.ok(idle.kneeZ<.11);
    assert.equal(idle.ankleY,.103);
    assert.ok(Math.abs(idle.ankleZ)<1e-8);
  }
});

test('fringe and face cues remain visible on the sculpted head without extra parts',()=>{
  const parts=[];
  const model={at(){},part(...args){parts.push(args);},segment(){}};
  const skin=0xb19177,hair=0x342a25;
  for(const variant of [0,1,2,3,4]){
    parts.length=0;
    drawRefinedPedestrian(model,{x:0,y:0,z:0,yaw:0},{shirt:0x527f49,pants:0x5a4e2e,
      skin,hair,shoe:0x251813,trim:0x563127,height:1,width:1,variant,life:0,phase:0,pace:0,idleSway:0});
    const [,x,y,z,w,h,d]=parts.find(([shape])=>shape==='pedHead');
    const mesh=new Mesh(pedHeadGeometry(),new MeshBasicMaterial());
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    mesh.updateMatrixWorld();
    const round=parts.filter(([shape])=>shape==='round');
    assert.equal(round.length,variant===4?26:25);
    const marks=round.filter(([, ,markY,markZ])=>markY>y-.07&&markZ>z+.05);
    assert.equal(marks.length,6);
    const hairPieces=round.filter(([, ,markY])=>markY>y+.055).map(([,px,py,pz,pw,ph,pd,,rx,ry,rz])=>{
      const piece=new Mesh(new SphereGeometry(1,8,6),mesh.material);
      piece.position.set(px,py,pz);
      piece.scale.set(pw,ph,pd);
      piece.rotation.set(rx??0,ry??0,rz??0);
      piece.updateMatrixWorld();
      return piece;
    });
    assert.equal(hairPieces.length,2);
    for(const [,markX,markY,markZ, , ,depth] of marks){
      const ray=new Raycaster(new Vector3(markX,markY,1),new Vector3(0,0,-1));
      const headFront=ray.intersectObject(mesh)[0].point.z;
      assert.ok(markZ+depth>headFront);
      assert.ok(markZ-depth<headFront+.008);
      if(Math.abs(markY-y-.012)<1e-8){
        const hairFront=ray.intersectObjects(hairPieces)[0]?.point.z??-Infinity;
        assert.ok(markZ+depth>hairFront);
      }
    }
  }
});

test('the replica fallback sculpts the sockets without floating the eye accents',()=>{
  const geometry=pedHeadGeometry(true),material=new MeshBasicMaterial();
  try {
    const mesh=new Mesh(geometry,material);
    for(let variant=0;variant<6;variant++){
      const parts=[];
      const models={at(){},remaining:()=>180,part(...args){parts.push(args);},segment(){},
        streetPedestrianGeometry:true,jointedGarment:()=>true};
      drawRefinedPedestrian(models,{x:0,y:0,z:0,yaw:0},{shirt:0x527f49,pants:0x5a4e2e,skin:0xb19177,
        hair:0x342a25,shoe:0x251813,trim:0x563127,height:1,width:1,variant,life:0,phase:0,pace:0,
        idleSway:0,replicaDetail:true});
      const [,x,y,z,w,h,d]=parts.find(([shape])=>shape==='pedHead');
      mesh.position.set(x,y,z);
      mesh.scale.set(w,h,d);
      mesh.updateMatrixWorld();
      const eyes=parts.filter(([shape,,markY,,markWidth])=>shape==='round'&&markWidth===.018&&Math.abs(markY-y-.012)<1e-7);
      assert.equal(eyes.length,2);
      for(const [,markX,markY,markZ,,,depth] of eyes){
        const ray=new Raycaster(new Vector3(markX,markY,1),new Vector3(0,0,-1));
        const surface=ray.intersectObject(mesh)[0].point.z;
        assert.ok(Math.abs(markZ-surface)<depth,'eye stays within its socket without disappearing');
      }
    }
  }finally{geometry.dispose();material.dispose()}
});

test('replica pedestrians change outerwear silhouettes without exceeding the shared limb budget',()=>{
  const uniforms={shirt:0x527f49,pants:0x5a4e2e,skin:0xb19177,hair:0x342a25,shoe:0x4a4651,
    trim:0x6a6b57,height:1,width:1,life:0,phase:0,pace:0,idleSway:0};
  const at={x:0,y:0,z:0,yaw:0};
  const draw=(variant,life)=>{
    const parts=[];
    const model={at(){},remaining:()=>180,part(...args){parts.push(args);},segment(...args){parts.push(args);}};
    drawRefinedPedestrian(model,at,{...uniforms,variant,life,replicaDetail:true});
    return parts;
  };
  for(let i=0;i<30;i++){
    const parts=draw(i,0);
    assert.ok(parts.filter(([shape])=>shape==='round').length<=26);
    assert.equal(parts.filter(([shape])=>shape==='sleeve').length,8);
    assert.ok(parts.filter(([shape])=>shape==='box').length<=5);
    const soles=parts.filter(([shape,,y,,,h])=>shape==='round'&&y<.03&&h===.014);
    assert.equal(soles.length,2);
    assert.ok(soles.every(([, ,y])=>Math.abs(y-.014)<1e-8),'heel stays on the sidewalk');
  }
  const packs=draw(1,0).filter(([shape,,,z])=>shape==='round'&&z<-.16);
  assert.equal(packs.length,1);
  const shoulder=parts=>parts.find(([shape])=>shape==='pedTorso');
  assert.notEqual(shoulder(draw(1,0))[2],shoulder(draw(1,.5))[2],'the coat moves with idle breathing');
});

test('an interpolated replica pedestrian pose retains the distance-matched stride',()=>{
  const pedestrian=new Ped(2);
  for(let i=0;i<90;i++)pedestrian.animate(1/60,1.38);
  const pose={x:2,y:0,z:4,yaw:0,alpha:.5,stride:pedestrian.stride,pace:pedestrian.pace};
  function shoeDepth(pose,replicaActorDetail){
    const records=[];
    const models={regionalActors:true,refinedActors:true,replicaActorDetail,claimPedestrianDetail:()=>true,
      hasActorDetail:()=>true,remaining:()=>512,at(){},part(){},segment(...args){records.push(args);}};
    pedestrian.draw(models,pose);
    return records[1][6];
  }
  assert.equal(shoeDepth(pose,true),shoeDepth({...pose,stride:undefined},true));
  assert.notEqual(shoeDepth(pose,false),shoeDepth({...pose,stride:undefined},false));
});

test('middle-distance pedestrian silhouettes stay within their shared draw and part budgets',()=>{
  const eye=new Vector3();
  const scene=new Scene(),models=new Models(scene,true,true);
  const low={eye,range:8,nearbyActors:2,compact:true,regional:true};
  models.begin(eye,low);
  assert.equal(models.claimStreetPedestrian(0,0,50),false);
  assert.equal(scene.getObjectByName('Street pedestrian limb'),undefined);
  models.begin(eye,{...low,replicaDetail:true});
  for(let i=0;i<18;i++){
    const ped=new Ped(i);
    ped.animate(.1,1.15+i*.03);
    ped.draw(models,{x:i%3,y:0,z:60,yaw:.43});
  }
  assert.equal(scene.getObjectByName('Street pedestrian limb').geometry.instanceCount,12*8);
  assert.equal(scene.getObjectByName('Street pedestrian shoe').geometry.instanceCount,12*2);
  assert.equal(scene.getObjectByName('Street pedestrian hair').geometry.instanceCount,12);
  models.begin(eye,low);
  assert.equal(scene.getObjectByName('Street pedestrian limb'),undefined);
});

test('middle-distance shoes and hands follow the stride and geometry stays lightweight',()=>{
  const style={shirt:0x3d656e,pants:0x41414b,skin:0xa57b64,hair:0x4c352b,shoe:0x4c4c42,trim:0x6a5c52,
    height:1,width:1,variant:4,life:1,phase:.3,pace:.5,idleSway:0,speed:1.2};
  const record=phase=>{
    const parts=[];
    const m={at(){},part(...args){parts.push(args)},segment(...args){parts.push(args)}};
    drawStreetPedestrian(m,{x:1,y:2,z:3,yaw:.3},{...style,phase});
    return parts;
  };
  const strokes=record(.3),shifted=record(.3+Math.PI);
  assert.equal(strokes.filter(part=>part[0]==='pedLimb').length,8);
  assert.ok(strokes.every(part=>part[0]!=='box'));
  assert.notEqual(strokes.find(part=>part[0]==='pedShoe')[3],shifted.find(part=>part[0]==='pedShoe')[3]);
  for(const geometry of [pedHairGeometry(),pedLimbGeometry(),pedShoeGeometry()]){
    const extent=geometry.boundingSphere.radius;
    assert.ok(extent>.45&&extent<.80);
    assert.ok(geometry.getIndex().count/3<=200);
    assert.ok(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite));
  }
});

test('replica near garments connect animated joints in one batch and stay off Auto Low',()=>{
  const scene=new Scene(),models=new Models(scene,true,true),eye=new Vector3();
  const low={eye,range:8,nearbyActors:2,compact:true,regional:true};
  const detailed={...low,replicaDetail:true};
  const pedestrian=new Ped(1);
  const mesh=pedGarmentGeometry();
  assert.ok(mesh.getIndex().count/3<=200);
  const pose={x:0,y:0,z:9,yaw:.27};
  models.begin(eye,detailed);
  pedestrian.draw(models,pose);
  models.finish();
  const garments=scene.getObjectByName('Street pedestrian garment');
  const shoes=scene.getObjectByName('Street pedestrian shoe');
  assert.equal(garments.geometry.instanceCount,4);
  assert.equal(shoes.geometry.instanceCount,2);
  const joints=garments.geometry.getAttribute('garmentJoint');
  const idle=Array.from(joints.array.slice(0,12));
  for(let tick=0;tick<33;tick++)pedestrian.animate(.02,1.45);
  models.begin(eye,detailed);
  pedestrian.draw(models,pose);
  models.finish();
  assert.equal(garments.geometry.instanceCount,4);
  const walking=Array.from(joints.array.slice(0,12));
  assert.notDeepEqual(idle,walking);
  assert.ok(walking.every(Number.isFinite));
  assert.ok([2,5,8,11].every(index=>walking[index]>.12&&walking[index]<.88));
  models.begin(eye,low);
  assert.equal(scene.getObjectByName('Street pedestrian garment'),undefined);
  assert.equal(scene.getObjectByName('Street pedestrian shoe'),undefined);
});

test('street cloth and shoe contours carry crease, cuff and heel detail in existing batches',()=>{
  const baseTorso=pedTorsoGeometry(),streetTorso=pedTorsoGeometry(true);
  assert.deepEqual(streetTorso.getIndex().array,baseTorso.getIndex().array);
  assert.notDeepEqual(streetTorso.getAttribute('position').array,baseTorso.getAttribute('position').array);
  assert.equal(baseTorso.getAttribute('color'),undefined);
  for(const geometry of [streetTorso,pedLimbGeometry(),pedShoeGeometry(),pedGarmentGeometry(),pedHairGeometry()]){
    const color=geometry.getAttribute('color'),positions=geometry.getAttribute('position');
    assert.equal(color.count,positions.count);
    assert.ok(Math.max(...color.array)-Math.min(...color.array)>.20);
    assert.ok(geometry.getIndex().count/3<=260);
  }
  const shoes=pedShoeGeometry(),vertices=shoes.getAttribute('position'),color=shoes.getAttribute('color');
  const edges=[];
  for(let i=0;i<vertices.count;i++)if(vertices.getY(i)<-.26)edges.push(color.getX(i));
  assert.ok(Math.min(...edges)<.67 && Math.max(...edges)>1.38);
});

test('a passer-by leads a turn and eases in and out of a seeded look',()=>{
  assert.deepEqual(pedestrianLook(0,0,0,1),{yaw:0,pitch:0,roll:-0});
  assert.equal(pedestrianLook(0,.1,3,1).yaw,.21);
  assert.equal(pedestrianLook(0,.1,-3,1).yaw,-.21);
  assert.ok(Math.abs(pedestrianLook(0,.475,0,1).yaw)>.29);
  assert.ok(Math.abs(pedestrianLook(0,.475,0,0).yaw)<.15);
  for(const cycle of [.29,.66]){
    const before=pedestrianLook(0,cycle-1e-5,0,1).yaw;
    const after=pedestrianLook(0,cycle+1e-5,0,1).yaw;
    assert.ok(Math.abs(after-before)<1e-6);
  }
});
