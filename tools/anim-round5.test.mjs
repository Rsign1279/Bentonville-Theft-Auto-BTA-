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
  export {jumpTime,jumpArmTime,jumpArmDelay,jumpClip} from './src/characters/playerDriver';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {T,GLTFLoader,MeshoptDecoder,Rig,appearanceFor,seedFor,contactAt,Player,jumpTime,jumpArmTime,jumpArmDelay,jumpClip}=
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
  const p=new Player(),m=recorder(),rows=[],stance=[];
  for(let i=0;i<360;i++){
    step(p,keys);if(i<200)continue;
    p.draw(m,1);
    const parts=m.calls.filter(c=>c.k==='part'),pelvis=parts[0],chest=parts[1],hip=pelvis.y-.055,legs=[];
    m.calls.forEach((c,j)=>{
      if(c.k!=='seg'||c.y-hip<=-.03||c.y-hip>=.08)return;
      const s=m.calls[j+2],a=[c.ex-c.x,c.ey-c.y,c.ez-c.z],b=[s.ex-s.x,s.ey-s.y,s.ez-s.z];
      const cos=(a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/Math.hypot(...a)/Math.hypot(...b);
      legs.push({flex:Math.acos(Math.min(1,cos))*180/Math.PI,ankle:s.ez,knee:c.ez,low:s.ey});
    });
    assert.equal(legs.length,2,'two legs drawn');
    // Mid-stance: the lower (weight-bearing) foot passing under the hips.
    const support=legs[0].low<legs[1].low?legs[0]:legs[1];
    if(Math.abs(support.ankle)<.08)stance.push(support.flex);
    rows.push({flex:(legs[0].flex+legs[1].flex)/2,lean:chest.rx*180/Math.PI,feet:(legs[0].ankle+legs[1].ankle)/2,
      front:Math.max(legs[0].ankle,legs[1].ankle),knees:(legs[0].knee+legs[1].knee)/2,hip});
  }
  const avg=k=>rows.reduce((a,r)=>a+r[k],0)/rows.length;
  return {flex:avg('flex'),lean:avg('lean'),feet:avg('feet'),front:avg('front'),knees:avg('knees'),hip:avg('hip'),
    midStance:stance.reduce((a,b)=>a+b,0)/Math.max(1,stance.length)};
}

test('the walk stands upright with a slight forward carriage, not sitting back on bent knees',()=>{
  // Before round five: 41° knee bend at a stand, 37° walking with the knees 11 cm ahead of the
  // hips, the torso dead upright and the front foot landing 24 cm ahead, which read as leaning back.
  const stand=posture(paces.stand),walk=posture(paces.walk);
  assert.ok(stand.flex<25,`standing knee bend ${stand.flex.toFixed(0)}°`);
  // Round seven: the walk still read as bent-kneed (29° on average, 44° on the stance leg as it
  // passed under the hips). Now about 21° and 19°.
  assert.ok(walk.flex<=22,`walking knee bend ${walk.flex.toFixed(1)}°`);
  assert.ok(walk.midStance<=22,`mid-stance knee bend ${walk.midStance.toFixed(1)}°`);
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
      if(name==='stand'){
        // Round seven: a visible anticipation crouch, about 17 cm held over ~0.18 s (was 13 cm
        // falling away over 0.13 s, too quick to read).
        if(i===0){
          assert.ok(Math.abs(r.launch-.17)<.01,`stand: dip ${r.launch.toFixed(3)} m`);
          assert.ok(p.y+r.hip<standing-.08,`stand: pelvis ${(p.y+r.hip-standing).toFixed(3)} m below standing`);
        }
        if(i===3)assert.ok(r.launch>.12,`stand: still crouched ${r.launch.toFixed(3)} m at 50 ms`);
        if(i===8)assert.ok(r.launch>.01,`stand: the crouch springs out over ~0.18 s (${r.launch.toFixed(3)} m at 133 ms)`);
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

test('the push-off swings the arms back on takeoff, then up and forward through the rise (Low)',()=>{
  // Upper-arm angle from straight down, positive behind the body.
  const armAngle=m=>{
    const chest=m.calls.filter(c=>c.k==='part')[1],upper=m.calls.find(c=>c.k==='seg'&&c.y>chest.y+.05);
    return Math.atan2(-(upper.ez-upper.z),-(upper.ey-upper.y))*180/Math.PI;
  };
  const p=new Player(),m=recorder();
  for(let i=0;i<150;i++)step(p,paces.stand);
  p.draw(m,1);const rest=armAngle(m);
  p.jump();
  const angles=[];
  for(let i=0;i<40;i++){step(p,paces.stand);p.draw(m,1);angles.push(armAngle(m))}
  assert.ok(angles[0]>rest+15,`arms back on takeoff: ${angles[0].toFixed(0)}° (rest ${rest.toFixed(0)}°)`);
  assert.ok(angles[2]>rest+15,`arms still back 33 ms in: ${angles[2].toFixed(0)}°`);
  assert.ok(angles[12]<rest-45,`arms up and forward 200 ms in: ${angles[12].toFixed(0)}°`);
  assert.ok(Math.min(...angles.slice(0,6))>angles[12],'back first, then up');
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
const drive=(x,f,lockFeet,sample=true)=>({x,y:0,z:0,yaw:Math.PI/2,pitch:0,roll:0,dt:1/60,time:f/60,sample,down:0,downSide:1,fall:0,fallSide:1,
  ward:0,phone:false,lift:0,spinRoll:0,spinPitch:0,spin:0,lockFeet});

/** Walks a skinned person along +x; returns the planted-foot slide as a share of speed and the worst foot jump per frame. */
function walkRig(seed,speed,lockFeet,appearance,rate=1){
  const rig=new Rig(assets,1);rig.bind(appearance??appearanceFor({seed:seedFor(seed,{variant:seed})},manifest.variants),1);
  const trail={l:[],r:[]};let x=0,jump=0;
  for(let f=0;f<300;f++){
    // rate>1: posed every second or third frame, like people beyond the full-rate range.
    x+=speed/60;rig.drive(drive(x,f,lockFeet,f%rate===0));rig.drawnFrame=f;rig.group.updateMatrixWorld(true);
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

test('people posed every second or third frame keep planted feet still too (round seven)',()=>{
  // Before round seven, half-rate people walked without the lock and their bones rode along with
  // the root on skipped frames: the planted foot slid 100% of walking speed on those frames.
  for(const rate of [2,3])for(const seed of [7,31])for(const speed of [.6,1.05,1.69,2.7,4.8]){
    const {median,jump}=walkRig(seed,speed,true,undefined,rate);
    assert.ok(median<.02,`1/${rate} rate, seed ${seed} at ${speed} m/s: planted foot slides ${(median*100).toFixed(1)}% of speed`);
    assert.ok(jump<(rate*2.8+.5)*speed/60+.01,`1/${rate} rate, seed ${seed} at ${speed} m/s: a foot jumped ${(jump*100).toFixed(1)} cm`);
  }
});

test('a pinned foot is never held beyond the leg\'s reach',()=>{
  const rig=new Rig(assets,1);rig.bind(appearanceFor({seed:seedFor(7,{variant:7})},manifest.variants),1);
  const v=new T.Vector3(),hip=new T.Vector3();let x=0,worst=0,reach=0;
  for(let f=0;f<300;f++){
    x+=4.8/60;rig.drive(drive(x,f,true,f%3===0));rig.drawnFrame=f;rig.group.updateMatrixWorld(true);
    rig.footLock.pins.forEach((p,i)=>{
      if(!p.pinned||p.hold<1)return;
      const s=i?'r':'l';rig.byName['ball_'+s].getWorldPosition(v);
      worst=Math.max(worst,Math.hypot(v.x-p.x,v.z-p.z));
      rig.byName['thigh_'+s].getWorldPosition(hip);reach=Math.max(reach,hip.distanceTo(v));
    });
  }
  // Before: the foot fell up to 18 cm short of its pin at a third of the frame rate.
  assert.ok(worst<.01,`foot ${(worst*100).toFixed(1)} cm from its pin`);
  assert.ok(reach>0&&reach<1.2,`hip to ball ${reach.toFixed(2)} m`);
});

test('pinned feet follow the rendered sidewalk grade, including between sampled poses',()=>{
  const appearance=appearanceFor({seed:seedFor(7,{variant:7})},manifest.variants);
  const rig=new Rig(assets,1);
  rig.bind(appearance,1);
  const grade=x=>.09*x;
  const toe=new T.Vector3();
  const rest=manifest.variants[appearance.variant].footClearanceRest*appearance.scale;
  const errors=[[],[]];
  for(let frame=0;frame<290;frame++){
    const x=frame*1.4/60,sample=frame%3===0;
    rig.drive({...drive(x,frame,true,sample),y:grade(x),pavement:grade});
    rig.drawnFrame=frame;
    rig.footLock.pins.forEach((pin,index)=>{
      if(!pin.pinned||pin.hold<1)return;
      rig.byName[index?'ball_r':'ball_l'].getWorldPosition(toe);
      const samples=errors[sample?0:1];
      samples.push(Math.abs(toe.y-(grade(pin.x)+rest)));
    });
  }
  for(const samples of errors){
    samples.sort((a,b)=>a-b);
    assert.ok(samples.length>=20,'several supports were measured');
    assert.ok(samples[Math.floor(samples.length*.9)]<.018,
      `90% of planted shoes are within 18 mm of the grade (got ${samples[Math.floor(samples.length*.9)]})`);
  }
});

test('a stationary visitor sets left and right shoes on the visible slope',()=>{
  const appearance=appearanceFor({seed:seedFor(7,{variant:7})},manifest.variants);
  const rig=new Rig(assets,1);
  rig.bind(appearance,1);
  const grade=(x,z)=>.055+.08*z;
  const rest=manifest.variants[appearance.variant].footClearanceRest*appearance.scale;
  const toe=new T.Vector3();
  rig.drive({...drive(0,0,true),y:.055,pavement:grade});
  for(const side of ['l','r']){
    rig.byName[`ball_${side}`].getWorldPosition(toe);
    const error=toe.y-grade(toe.x,toe.z)-rest;
    assert.ok(Math.abs(error)<.018,`the ${side} sole meets the slope once the rig is placed, error ${error.toFixed(4)} m`);
  }
});

test('the High jump clip\'s arms run 80 ms behind the body: back at takeoff, up through the rise',()=>{
  assert.equal(jumpArmDelay,.08);
  for(const t of [.08,.15,.3,.5,.8])assert.ok(Math.abs(jumpArmTime(t)-jumpTime(t-.08))<1e-9,`arm time at ${t}s`);
  assert.ok(Math.abs(jumpArmTime(0)-(jumpClip.takeoff-.08))<1e-9,'takeoff shows the wind-up 80 ms before the clip\'s takeoff');
  for(let t=0;t<.8;t+=1/60)assert.ok(jumpArmTime(t+1/60)>jumpArmTime(t),'arm time never runs backwards');
  // On the clip itself: at takeoff the hand is still swinging up from beside the hip (the clip had
  // it already thrown out level in front), and it rises through the jump.
  const rig=new Rig(assets,0);rig.bind(appearanceFor({seed:seedFor(3,{variant:3})},manifest.variants),1);
  const jump=rig.action('jump');for(const a of rig.mixer._actions)a.setEffectiveWeight(0);jump.setEffectiveWeight(1);
  const hand=time=>{jump.time=time;rig.mixer.update(0);rig.group.updateMatrixWorld(true);
    return rig.byName.hand_l.getWorldPosition(new T.Vector3()).sub(rig.byName.upperarm_l.getWorldPosition(new T.Vector3()))};
  const delayed=hand(jumpArmTime(0)),undelayed=hand(jumpTime(0)),risen=hand(jumpArmTime(.25));
  assert.ok(delayed.y<undelayed.y-.2,`hand ${delayed.y.toFixed(2)} m vs ${undelayed.y.toFixed(2)} m below the shoulder at takeoff`);
  assert.ok(delayed.z<undelayed.z-.05,`hand ${delayed.z.toFixed(2)} m vs ${undelayed.z.toFixed(2)} m forward at takeoff`);
  assert.ok(risen.y>delayed.y+.2,`arms swing up through the rise (${risen.y.toFixed(2)} m)`);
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
