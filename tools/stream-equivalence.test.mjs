// Round seven, Package A (plan step 2a): Fabric.stream selects exactly the instances the
// previous code selected, in the same order, on the four camera-only paths of the bench
// (tools/bench/views.mjs invariantPaths), for the software build and three GPU presets
// (compact Low, Medium with premium surfaces and refined buildings, Ultra with shadows).
// The reference below is the selection part of Fabric.stream at 0ff5a4a, copied verbatim
// apart from `this` becoming the fabric argument and a local frustum and scratch vector.
// A knocked-over break-away piece (moved out of its chunk box) is posed first, so the
// "box wholly inside the view" shortcut is checked against items that leave their box.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorld} from './bench/world.mjs';
import {prepare,frameState} from './bench/run.mjs';
import {invariantPaths} from './bench/views.mjs';

/** Previous Fabric.stream selection (props.ts at 0ff5a4a), returning the per-bucket lists. */
function referenceSelect(T,f,x,z,reach,camera){
  const v=new T.Vector3(),frustum=new T.Frustum(),vp=new T.Matrix4();
  const r=Math.min(1500,reach);
  if(camera){
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    for(let i=0;i<4;i++)frustum.planes[i].constant+=3.5;
  }
  const selected=[];
  const compact=!f.shadowsOn&&r<=180;
  const radius=r+36,detailRadius=Math.min(r+24,f.software?54:compact?76:102),midRadius=Math.min(r+24,f.software?114:compact?154:210);
  const refined=f.refinedBuildings?f.refinedChunks:undefined;
  if(r>3)for(let i=Math.floor((x-radius-96)/32);i<=Math.floor((x+radius+96)/32);i++)for(let j=Math.floor((z-radius-96)/32);j<=Math.floor((z+radius+96)/32);j++){
    const id=`${i}:${j}`;
    const c=f.chunks.get(id),premium=f.physicalSurfaces?f.premiumChunks.get(id):undefined;
    if(!c&&!premium&&!refined)continue;
    const dx=i*32+16-x,dz=j*32+16-z,dist=dx*dx+dz*dz;
    const alternate=refined&&dist<midRadius*midRadius?refined.get(id):undefined;
    if(!c&&!premium&&!alternate)continue;
    if(c&&(dist<=radius*radius||c.bounds.distanceToPoint(v.set(x,5,z))<=r)&&(!camera||frustum.intersectsBox(c.bounds))){
      selected.push(c.items);
      if(dist<detailRadius*detailRadius)selected.push(c.detail);else selected.push(c.proxy);
      if(dist<midRadius*midRadius)selected.push(c.mid);
    }
    if(premium&&dist<midRadius*midRadius&&(!camera||frustum.intersectsBox(premium.bounds))){
      selected.push(premium.mid);
      if(dist<detailRadius*detailRadius)selected.push(premium.detail);
    }
    if(alternate&&(!camera||frustum.intersectsBox(alternate.bounds))){
      selected.push(alternate.items,alternate.mid);
      if(dist<(detailRadius+18)**2)selected.push(alternate.detail);
    }
  }
  const out=new Map([...f.buckets.values()].map(b=>[b,[]]));
  for(const arr of selected)for(const i of arr){
    if(f.refinedTrees||refined){
      const variant=i.variant;
      if(typeof variant==='number'){
        if(f.refinedTrees?.has(variant))continue;
      }else if(variant){
        const showRefined=!!refined&&(variant.x-x)**2+(variant.z-z)**2<variant.distanceSq;
        if(variant.refined!==showRefined)continue;
      }
    }
    const m=i.m,dist=Math.abs(m[12]-x)+Math.abs(m[14]-z);
    const detailThreshold=f.software?.0034+Math.min(.0042,Math.max(0,(dist-24)*.000075)):compact?.0034+Math.min(.0016,Math.max(0,(dist-36)*.00004)):.0034;
    if(i.radius<dist*detailThreshold)continue;
    if(camera){
      if(i.b.shape==='face'&&(i.b.surface==='facade'||i.b.surface==='envelope')){
        const facing=(camera.position.x-m[12])*m[8]+(camera.position.y-m[13])*m[9]+(camera.position.z-m[14])*m[10];
        if(facing < -7)continue;
      }
      if(f.software&&i.b.shape==='tile'&&Math.abs(m[5])<.001){
        const facing=(camera.position.x-m[12])*m[4]+(camera.position.z-m[14])*m[6];
        if(facing < -.15)continue;
      }
      v.set(m[12],m[13],m[14]);
      const radius=i.radius+dist*.036;
      let outside=false;
      for(let j=0;j<6;j++)if(frustum.planes[j].distanceToPoint(v)<-radius){outside=true;break}
      if(outside)continue;
    }
    out.get(i.b).push(i);
  }
  return out;
}

const state=f=>[f.cx,f.cz,f.lastReach,f.lastProjection,f.prevDir.x,f.prevDir.y,f.prevDir.z];

for(const preset of ['low-software','low','medium','ultra']){
  test(`${preset}: Fabric.stream selects the same instances as the previous code`,async()=>{
    const w=await buildWorld(preset,{realismModules:false});
    prepare(w);frameState(w);
    const T=w.m.T,f=w.city['f'];
    // Knock one break-away piece well out of its chunk box (if the preset has any).
    const [pieceId]=f.breakItems.keys();
    if(pieceId!==undefined){
      const first=f.breakItems.get(pieceId)[0].base;
      f.poseBreakable(pieceId,{x:first[12],y:first[13],z:first[14],dirX:1,dirZ:0,angle:1.4,slide:45,lift:6,spin:.4});
    }
    // Refined trees: hide every third tagged tree's stand-in, as the regional tree models do
    // near the camera (pinned: City.update would otherwise hand over its own set each frame).
    const tags=new Set();
    for(const map of [f.chunks,f.premiumChunks])for(const c of map.values())for(const list of [c.items,c.detail,c.mid,c.proxy])
      for(const item of list)if(typeof item.variant==='number'&&item.variant%3===0)tags.add(item.variant);
    if(!f.software)assert.ok(tags.size>100,`${preset}: ${tags.size} tree tags`);
    f.setRefinedTrees(tags);f.setRefinedTrees=()=>{};
    let reselects=0,items=0,mismatches=0,buffers=0;
    const detail=[];
    for(const path of invariantPaths()){
      for(let i=0;i<600;i++){
        const {eye,look}=path.at(i);
        w.camera.position.set(...eye);w.camera.lookAt(...look);w.camera.updateMatrixWorld(true);
        const before=state(f);
        w.city.update(eye[0],eye[2],w.s.distance,0,0,i/60,w.camera,undefined,i/60,w.realism.tier);
        if(state(f).every((x,k)=>Object.is(x,before[k])))continue;
        reselects++;
        const want=referenceSelect(T,f,f.cx,f.cz,f.lastReach,w.camera);
        for(const [b,list] of want){
          items+=list.length;
          const got=b.items;
          let same=got.length===list.length;
          for(let k=0;same&&k<list.length;k++)same=got[k]===list[k];
          if(!same){mismatches++;if(detail.length<5)detail.push(`${path.name} step ${i} ${b.shape}/${b.surface}: ${got.length} vs ${list.length}`)}
          // The upload skips slots that already hold their item: the instance buffers must
          // still read back each item's matrix (unless a facing box re-oriented it) and colour.
          const pool=b.pool;
          if(!pool||!list.length)continue;
          const matrices=pool.instanceMatrix.array,colors=pool.instanceColor.array,cells=pool.geometry.attributes.plaqueCell?.array;
          for(let k=0;k<got.length;k++){
            const item=got[k],m=item.m;
            let ok=!(b.faces&&b.faces[k]>0);
            for(let e=0;ok&&e<16;e++)ok=Object.is(matrices[k*16+e],m[e]);
            if(b.faces&&b.faces[k]>0)ok=true;
            ok&&=Math.fround(item.c.r)===colors[k*3]&&Math.fround(item.c.g)===colors[k*3+1]&&Math.fround(item.c.b)===colors[k*3+2];
            if(cells)ok&&=Math.fround(item.cell)===cells[k];
            if(!ok){buffers++;if(detail.length<5)detail.push(`${path.name} step ${i} ${b.shape}/${b.surface} slot ${k}: stale buffer`);break}
          }
        }
      }
    }
    assert.equal(buffers,0,`${preset}: instance buffers out of date: ${detail.join('; ')}`);
    assert.ok(reselects>50,`${preset}: ${reselects} reselects`);
    assert.ok(items>reselects*100,`${preset}: ${items} selected instances over ${reselects} reselects`);
    assert.equal(mismatches,0,`${preset}: bucket lists differ from the previous code: ${detail.join('; ')}`);
  });
}

test('a break-away piece thrown out of its chunk box is still culled like before',async()=>{
  const w=await buildWorld('low',{realismModules:false});
  prepare(w);frameState(w);
  const T=w.m.T,f=w.city['f'],cam=w.camera;
  let exercised=0,mismatches=0;
  for(const [id,list] of f.breakItems){
    if(exercised>=6)break;
    const b=list[0].base,x=b[12],y=b[13],z=b[14];
    // Lifted 300 m straight up: far outside the view, while its chunk box stays in view.
    f.poseBreakable(id,{x,y,z,dirX:1,dirZ:0,angle:0,slide:0,lift:300,spin:0});
    for(const back of [30,45,60]){
      cam.position.set(x-back,y+12,z-back*.4);cam.lookAt(x,y,z);cam.updateMatrixWorld(true);
      f.lastReach=-1;
      f.stream(cam.position.x,cam.position.z,w.s.distance,cam);
      const want=referenceSelect(T,f,f.cx,f.cz,f.lastReach,cam);
      for(const [bucket,items] of want){
        const got=bucket.items;
        if(got.length!==items.length||got.some((item,k)=>item!==items[k]))mismatches++;
      }
      // Exercised: the piece's chunk box is wholly in view (so the shortcut applies) and the piece is not drawn.
      const chunk=[...f.chunks.values()].find(c=>c.items.includes(list[0])||c.detail.includes(list[0])||c.mid.includes(list[0])||c.proxy.includes(list[0]));
      const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
      for(let i=0;i<4;i++)frustum.planes[i].constant+=3.5;
      const whole=chunk&&frustum.planes.every(p=>{const n=p.normal,lo=chunk.bounds.min,hi=chunk.bounds.max;
        return n.x*(n.x>0?lo.x:hi.x)+n.y*(n.y>0?lo.y:hi.y)+n.z*(n.z>0?lo.z:hi.z)+p.constant>.01});
      if(whole&&!list.some(item=>item.b.items.includes(item)))exercised++;
    }
    f.poseBreakable(id,null);
  }
  assert.ok(exercised>0,'some lifted piece sat in a chunk wholly in view');
  assert.equal(mismatches,0,'bucket lists differ from the previous code');
});
