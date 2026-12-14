// Round seven, Package A (plan step 2): renders from other cameras than the streaming
// one (the High and Ultra local reflection probe's cube faces) skip City pools none of
// whose instances can be in that camera's view. The image must stay the same, so every
// pool hidden for such a render is checked here, instance by instance: the geometry's own
// bounding box through the instance's matrix as it sits in the pool's buffer (so a
// re-oriented facing box counts as drawn) must lie wholly outside the view.
// The main camera keeps the previous behaviour, and Low and Medium (no such renders) do
// not change at all (tools/fixtures/low-invariants.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorld} from './bench/world.mjs';
import {prepare,frameState,runPath,benchViews,runView} from './bench/run.mjs';
import {benchPaths} from './bench/views.mjs';

async function check(preset,paths){
  const log=console.log;console.log=()=>{};
  let w;try{w=await buildWorld(preset)}finally{console.log=log}
  prepare(w);const f=frameState(w);
  const T=w.T,fabric=w.city['f'],real=w.renderer.render.bind(w.renderer);
  const frustum=new T.Frustum(),vp=new T.Matrix4(),local=new T.Matrix4(),bounds=new T.Box3();
  let renders=0,hidden=0,wrong=0;const detail=[];
  // Called by the Fabric's own scene hook after it has hidden pools for this render.
  const inspect=(camera)=>{
    renders++;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp,T.WebGLCoordinateSystem,camera.reversedDepth);
    for(const pool of fabric.passHidden){
      hidden++;
      const geometry=pool.geometry;if(!geometry.boundingBox)geometry.computeBoundingBox();
      for(let k=0;k<pool.count;k++){
        pool.getMatrixAt(k,local);
        bounds.copy(geometry.boundingBox).applyMatrix4(local);
        if(frustum.intersectsBox(bounds)){wrong++;if(detail.length<4)detail.push(`${pool.name} instance ${k}`);break}
      }
    }
  };
  const before=w.scene.onBeforeRender;
  w.scene.onBeforeRender=function(renderer,scene,camera,target){before.call(this,renderer,scene,camera,target);if(camera!==w.camera)inspect(camera)};
  console.log=()=>{};
  try{
    for(const name of paths.paths??[])runPath(w,f,benchPaths().find(p=>p.name===name),{steps:240,warm:0});
    for(const name of paths.views??[])runView(w,f,benchViews(w.m).find(v=>v.name===name),{warm:12,timed:0});
  }finally{console.log=log;w.renderer.render=real}
  return {renders,hidden,wrong,detail};
}

test('High: pools hidden for probe faces have no instance in that face',async()=>{
  const r=await check('high',{paths:['turn-square','drive-straight'],views:['r1-squarenight','street-square']});
  assert.ok(r.renders>100,`probe renders seen: ${r.renders}`);
  assert.ok(r.hidden>r.renders*3,`pools hidden: ${r.hidden} over ${r.renders} renders`);
  assert.equal(r.wrong,0,`hidden pools with an instance in view: ${r.detail.join('; ')}`);
});

test('Medium has no other renders, so nothing is ever hidden',async()=>{
  const r=await check('medium',{paths:['turn-square']});
  assert.equal(r.hidden,0);
});
