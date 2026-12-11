// Round five: an upright walk on the primitive body, skinned street people whose planted feet
// stay put (foot lock), and a visual push-off on the jump that changes no physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export * as T from 'three';
  export {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
  export {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
  export {Rig} from './src/characters/pool';
  export {appearanceFor,seedFor} from './src/characters/appearance';
  export {contactAt} from './src/characters/footLock';
  export {Player} from './src/entities/player';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {T,GLTFLoader,MeshoptDecoder,Rig,appearanceFor,seedFor,contactAt,Player}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

const keyboard=keys=>({down:c=>keys.includes(c),pad:{scheme:'keyboard',walk:0,steer:0}});
const paces={stand:[],walk:['KeyW','AltLeft'],jog:['KeyW'],sprint:['KeyW','ShiftLeft'],crouch:['KeyW','ControlLeft']};
const step=(p,keys)=>{p.walk(1/60,keyboard(keys),0);p.finishWalk(1/60)};

/** Records the primitive body's parts and limb segments (body frame, z forward). */
function recorder(){const calls=[];return {calls,refinedActors:false,hasActorDetail:()=>false,remaining:()=>99,
  at(){calls.length=0},part(t,x,y,z,w,h,d,c,rx){calls.push({k:'part',t,x,y,z,rx,c})},
  segment(t,x,y,z,ex,ey,ez){calls.push({k:'seg',t,x,y,z,ex,ey,ez})}};}
/** Averages knee flex, torso pitch and where the feet are under the hips over a steady gait. */
function posture(keys){
  const p=new Player(),m=recorder(),rows=[];
  for(let i=0;i<360;i++){
    step(p,keys);if(i<200)continue;
    p.draw(m,1);
    const parts=m.calls.filter(c=>c.k==='part'),pelvis=parts[0],chest=parts[1],hip=pelvis.y-.055,legs=[];
    m.calls.forEach((c,j)=>{
      if(c.k!=='seg'||c.y-hip<=-.03||c.y-hip>=.08)return;
      const s=m.calls[j+2],a=[c.ex-c.x,c.ey-c.y,c.ez-c.z],b=[s.ex-s.x,s.ey-s.y,s.ez-s.z];
      const cos=(a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/Math.hypot(...a)/Math.hypot(...b);
      legs.push({flex:Math.acos(Math.min(1,cos))*180/Math.PI,ankle:s.ez,knee:c.ez});
    });
    assert.equal(legs.length,2,'two legs drawn');
    rows.push({flex:(legs[0].flex+legs[1].flex)/2,lean:chest.rx*180/Math.PI,feet:(legs[0].ankle+legs[1].ankle)/2,
      front:Math.max(legs[0].ankle,legs[1].ankle),knees:(legs[0].knee+legs[1].knee)/2,hip});
  }
  const avg=k=>rows.reduce((a,r)=>a+r[k],0)/rows.length;
  return {flex:avg('flex'),lean:avg('lean'),feet:avg('feet'),front:avg('front'),knees:avg('knees'),hip:avg('hip')};
}

test('the walk stands upright with a slight forward carriage, not sitting back on bent knees',()=>{
  // Before round five: 41° knee bend at a stand, 37° walking with the knees 11 cm ahead of the
  // hips, the torso dead upright and the front foot landing 24 cm ahead, which read as leaning back.
  const stand=posture(paces.stand),walk=posture(paces.walk);
  assert.ok(stand.flex<25,`standing knee bend ${stand.flex.toFixed(0)}°`);
  assert.ok(walk.flex<33,`walking knee bend ${walk.flex.toFixed(0)}°`);
  assert.ok(walk.knees<.08,`walking knees ${walk.knees.toFixed(3)} m ahead of the hips`);
  assert.ok(walk.lean>2&&walk.lean<5,`walking torso carried ${walk.lean.toFixed(1)}° forward`);
  assert.ok(walk.feet<-.06,`feet average ${walk.feet.toFixed(3)} m behind the hips (body ahead of its feet)`);
  assert.ok(walk.front<.2,`front foot lands ${walk.front.toFixed(3)} m ahead`);
  assert.ok(walk.hip>.88,`walking hips at ${walk.hip.toFixed(3)} m`);
});

test('the upright walk leaves jogging, sprinting and crouching where they were',()=>{
  const jog=posture(paces.jog),sprint=posture(paces.sprint),crouch=posture(paces.crouch);
  assert.ok(jog.hip>.865&&jog.hip<.89,`jog hips ${jog.hip.toFixed(3)}`);
  assert.ok(sprint.hip>.815&&sprint.hip<.84,`sprint hips ${sprint.hip.toFixed(3)}`);
  assert.ok(jog.flex>45&&sprint.flex>60,'running keeps its flexed knees');
  assert.ok(Math.abs(crouch.hip-.71)<.01,`crouch hips ${crouch.hip.toFixed(3)}`);
  assert.ok(crouch.flex>75,`crouch knee bend ${crouch.flex.toFixed(0)}°`);
  assert.ok(sprint.lean<18,`sprint torso ${sprint.lean.toFixed(1)}°`);
});

test('a jump pushes off visually: feet stay down and the pelvis dips on the first frames, physics unchanged',()=>{
  for(const [name,keys,planted] of [['stand',paces.stand,2],['jog',paces.jog,2],['sprint',paces.sprint,3]]){
    const p=new Player(),g=p.gait;
    for(let i=0;i<150;i++)step(p,keys);
    const standing=g.rig({x:p.x,y:p.y,z:p.z,yaw:p.yaw,ground:0},1,p.appearance).hip;
    p.jump();
    let peak=0,air=0,down=0,stillDown=true,dipped=false;
    for(let i=0;i<120;i++){
      step(p,keys);
      const r=g.rig({x:p.x,y:p.y,z:p.z,yaw:p.yaw,ground:0},1,p.appearance);
      if(i===0){
        assert.ok(r.launch>.03,`${name}: pelvis dips ${r.launch.toFixed(3)} m on take-off`);
        dipped=p.y+r.hip<standing-.02||name!=='stand';
      }
      const lowest=Math.min(...r.feet.map(f=>f.y)); // rig feet are world heights
      if(stillDown&&lowest<.005)down++;else stillDown=false;
      if(i>12)assert.equal(r.launch,0,'the dip is over in a few frames');
      peak=Math.max(peak,p.y);if(p.y>0)air++;
    }
    assert.ok(dipped,`${name}: the pelvis starts the jump below where it stood`);
    assert.ok(down>=planted,`${name}: a foot stays on the ground ${down} frames into the rise`);
    // Same jump as 07c8a90: 0.7992 m peak, 48 frames in the air.
    assert.ok(Math.abs(peak-.7992)<1e-4,`${name}: peak ${peak.toFixed(4)} m`);
    assert.equal(air,48,`${name}: frames in the air`);
  }
});

// Skinned street people (Medium and up).
await MeshoptDecoder.ready;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const file=name=>{const b=readFileSync(root+'public/characters/'+name);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const manifest=JSON.parse(readFileSync(root+'public/characters/manifest.json','utf8'));
const [body,anim]=await Promise.all([loader.parseAsync(file('bodies-lod1.glb'),''),loader.parseAsync(file('anim.glb'),'')]);
const meshes=new Map();body.scene.traverse(o=>{if(o.isSkinnedMesh)meshes.set(o.name,o)});
const first=[...meshes.values()][0];
const assets={manifest,rest:manifest.rig.joints.map(n=>first.skeleton.bones.find(b=>b.name===n).quaternion.clone()),
  clips:new Map(anim.animations.map(c=>[c.name,c])),
  lod1:manifest.variants.map(v=>{const mesh=meshes.get('variant_'+v.id),order=manifest.rig.joints.map(n=>mesh.skeleton.bones.findIndex(b=>b.name===n));
    return {geometry:mesh.geometry,inverses:order.map(i=>mesh.skeleton.boneInverses[i].clone())}}),atlas1k:new T.Texture()};
const drive=(x,f,lockFeet)=>({x,y:0,z:0,yaw:Math.PI/2,pitch:0,roll:0,dt:1/60,time:f/60,sample:true,down:0,downSide:1,fall:0,fallSide:1,
  ward:0,phone:false,lift:0,spinRoll:0,spinPitch:0,spin:0,lockFeet});

/** Walks a skinned person along +x; returns the planted-foot slide as a share of speed and the worst foot jump per frame. */
function walkRig(seed,speed,lockFeet,appearance){
  const rig=new Rig(assets,1);rig.bind(appearance??appearanceFor({seed:seedFor(seed,{variant:seed})},manifest.variants),1);
  const trail={l:[],r:[]};let x=0,jump=0;
  for(let f=0;f<300;f++){
    x+=speed/60;rig.drive(drive(x,f,lockFeet));rig.group.updateMatrixWorld(true);
    if(f>60)for(const s of ['l','r'])trail[s].push(rig.byName[`ball_${s}`].getWorldPosition(new T.Vector3()));
  }
  const slides=[];
  for(const s of ['l','r']){
    const low=Math.min(...trail[s].map(p=>p.y));
    for(let i=1;i<trail[s].length;i++){
      const a=trail[s][i-1],b=trail[s][i];
      jump=Math.max(jump,Math.min(Math.hypot(b.x-a.x,b.z-a.z),Math.hypot(b.x-a.x-speed/60,b.z-a.z)));
      if(a.y<low+.012&&b.y<low+.012)slides.push(Math.abs(b.x-a.x)*60/speed);
    }
  }
  slides.sort((a,b)=>a-b);
  return {median:slides[slides.length>>1],jump,phase:rig.loco.phase};
}

test('skinned street people keep planted feet still from a stroll to a run (foot lock)',()=>{
  // Before round five the planted ball slid 1.5-15% of walking speed (worst at 4.8 m/s).
  for(const seed of [7,31])for(const speed of [.6,1.05,1.69,2.7,4.8]){
    const {median,jump}=walkRig(seed,speed);
    assert.ok(median<.01,`seed ${seed} at ${speed} m/s: planted foot slides ${(median*100).toFixed(1)}% of speed`);
    // A swinging foot moves at most about twice the body's speed; no pops from pinning or release.
    assert.ok(jump<2.3*speed/60+.01,`seed ${seed} at ${speed} m/s: a foot jumped ${(jump*100).toFixed(1)} cm in a frame`);
  }
  const unlocked=walkRig(7,4.8,false);
  assert.ok(unlocked.median>.03,`without the lock the clip slides ${(unlocked.median*100).toFixed(1)}% at 4.8 m/s`);
});

test('a person\'s stride personality no longer stretches the clip stride (it made feet slide)',()=>{
  const base=appearanceFor({seed:seedFor(7,{variant:7})},manifest.variants);
  const a=walkRig(7,1.4,true,{...base,stride:.92}),b=walkRig(7,1.4,true,{...base,stride:1.08});
  assert.ok(Math.abs(a.phase-b.phase)<1e-9,'the gait phase depends on the body and speed only');
});

test('contact strings read as planted weights, blended between keys',()=>{
  assert.equal(contactAt('1100',0),1);
  assert.equal(contactAt('1100',2/3),0);
  assert.ok(Math.abs(contactAt('1100',.5)-.5)<1e-9);
  assert.equal(contactAt('1100',1),1,'the cycle wraps');
  assert.equal(contactAt(undefined,.3),0);
});
