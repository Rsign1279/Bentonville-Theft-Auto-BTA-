import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({stdin:{contents:`
  export {pedTorsoGeometry,pedHeadGeometry} from './src/entities/pedestrianGeometry';
  export {refinedPedestrianStride} from './src/entities/refinedPedestrian';
  export {Ped} from './src/entities/ped';
`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'esm',write:false});
const {pedTorsoGeometry,pedHeadGeometry,refinedPedestrianStride,Ped}=await import(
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
