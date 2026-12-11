// Package G: the player's skinned body driven by the walking gait. Runs the real
// Player and PlayerGait at the game's fixed step, renders at another rate (so
// interpolation is exercised) and poses a real rig built from the baked assets.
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
  export {Player} from './src/entities/player';
  export {Models} from './src/entities/models';
  export {SkinnedPlayerDriver,leadFoot,locomotionWeights,jumpTime,jumpClip,ankleTarget} from './src/characters/playerDriver';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const mod=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const {T,GLTFLoader,MeshoptDecoder,Rig,appearanceFor,seedFor,Player,Models,SkinnedPlayerDriver,leadFoot,locomotionWeights,jumpTime,jumpClip,ankleTarget}=mod;

await MeshoptDecoder.ready;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const file=name=>{const b=readFileSync(root+'public/characters/'+name);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const manifest=JSON.parse(readFileSync(root+'public/characters/manifest.json','utf8'));
const [body,anim]=await Promise.all([loader.parseAsync(file('bodies-lod1.glb'),''),loader.parseAsync(file('anim.glb'),'')]);
const meshes=new Map();body.scene.traverse(o=>{if(o.isSkinnedMesh)meshes.set(o.name,o)});
const first=[...meshes.values()][0];
const assets={manifest,
  rest:manifest.rig.joints.map(n=>first.skeleton.bones.find(b=>b.name===n).quaternion.clone()),
  clips:new Map(anim.animations.map(c=>[c.name,c])),
  lod1:manifest.variants.map(v=>{const mesh=meshes.get('variant_'+v.id),order=manifest.rig.joints.map(n=>mesh.skeleton.bones.findIndex(b=>b.name===n));
    return {geometry:mesh.geometry,inverses:order.map(i=>mesh.skeleton.boneInverses[i].clone())}}),
  atlas1k:new T.Texture()};

const lead={variant:1,jacket:0xc57236,trousers:0x333f42,trim:0xa95a34,cap:0x31565a,pack:0x31494b};
function setup(look=lead,ground){
  const player=new Player();player.setLeadAppearance(look);
  if(ground)player.setGroundSampler(ground);
  const rig=new Rig(assets,0);
  rig.bind(appearanceFor({seed:seedFor(player,player),lead:look},manifest.variants),1);
  return {player,rig,driver:new SkinnedPlayerDriver(()=>manifest.variants)};
}
const keyboard=keys=>({down:c=>keys.includes(c),pad:{scheme:'keyboard',walk:0,steer:0}});
const q=new T.Quaternion(),restInverse=new T.Quaternion(),p=new T.Vector3();
/** The point of the sole the foot rolls on (ball when the heel is up, heel otherwise), world. */
function contact(rig,driver,i,pitch){
  const side=driver.sides[i],k=rig.hip/leadFoot.hip;
  const local=new T.Vector3(0,-leadFoot.ankle*k,(pitch>=0?leadFoot.ball:-leadFoot.heel)*k);
  side.foot.getWorldQuaternion(q).multiply(restInverse.copy(side.restFoot).invert());
  return local.applyQuaternion(q).add(side.foot.getWorldPosition(p));
}

/** Simulates [seconds, keys, action] segments; renders at 72 Hz over the 60 Hz simulation. */
function simulate(ctx,script,render=1/72){
  const {player,rig,driver}=ctx;
  let acc=0,time=0,frame=0,last=null;
  const rows=[];
  for(const [seconds,keys,action] of script){
    const input=keyboard(keys);
    if(action==='jump')player.jump();
    for(let t=0;t<seconds-1e-9;t+=render){
      acc+=render;time+=render;
      while(acc>=1/60){player.walk(1/60,input,0);player.finishWalk(1/60);acc-=1/60}
      const alpha=acc*60,pose=player.renderPose(alpha);
      const gait=player.gait.rig(pose,alpha,player.appearance);
      assert.equal(driver.draw(rig,player,gait,frame?render:0,time),true);
      rig.group.updateMatrixWorld(true);
      const feet=[0,1].map(i=>({planted:gait.feet[i].planted,pitch:gait.feet[i].pitch,at:contact(rig,driver,i,gait.feet[i].pitch).clone(),
        ankle:driver.sides[i].foot.getWorldPosition(new T.Vector3()),
        target:ankleTarget(gait.feet[i],0,rig.hip/leadFoot.hip,new T.Vector3())}));
      const drift=[0,0];
      if(last)for(let i=0;i<2;i++)if(feet[i].planted&&last[i].planted&&(feet[i].pitch>=0)===(last[i].pitch>=0))drift[i]=feet[i].at.distanceTo(last[i].at);
      const reach=gait.hands.left?[['l',gait.hands.left],['r',gait.hands.right]].map(([s,h])=>rig.byName[`hand_${s}`].getWorldPosition(new T.Vector3()).distanceTo(h)):null;
      rows.push({time,gait:{...gait,feet:gait.feet.map(f=>({...f})),hands:{...gait.hands}},clip:driver.debug.clip,drift,feet,reach,
        pelvis:rig.byName.pelvis.getWorldPosition(new T.Vector3()).y-gait.ground,
        arms:{amount:driver.debug.runArms,hand:rig.byName.hand_l.scale.y,elbow:Math.min(...['l','r'].map(s=>{
          const a=rig.byName[`upperarm_${s}`].getWorldPosition(new T.Vector3()),b=rig.byName[`lowerarm_${s}`].getWorldPosition(new T.Vector3()),c=rig.byName[`hand_${s}`].getWorldPosition(new T.Vector3());
          return b.clone().sub(a).angleTo(c.sub(b));}))},
        finite:rig.bones.every(b=>[...b.matrixWorld.elements].every(Number.isFinite))});
      last=feet;frame++;
    }
  }
  return rows;
}
const segments=[['stand',1.5,[]],['walk',2.5,['KeyW','AltLeft']],['jog',2.5,['KeyW']],['sprint',2.5,['KeyW','ShiftLeft']],
  ['crouch',2.5,['KeyW','ControlLeft']],['turn',2,['KeyW','KeyA']],['stop',1.5,[]]];

test('planted feet stay put: under 1 cm per frame walking, jogging, sprinting, crouching, turning and stopping', () => {
  const rows=simulate(setup(),segments.map(([,s,k])=>[s,k]));
  let i=0;
  for(const [name,seconds] of segments){
    const n=Math.round(seconds*72),part=rows.slice(i,i+n);i+=n;
    const drift=Math.max(...part.flatMap(r=>r.drift));
    assert.ok(drift<.01,`${name}: planted foot moved ${(drift*100).toFixed(2)} cm in one frame`);
    assert.ok(part.every(r=>r.finite),`${name}: non-finite bone`);
  }
});

test('each planted ankle sits on the gait plant (leg IK reaches it)', () => {
  const rows=simulate(setup(),segments.map(([,s,k])=>[s,k]));
  let worst=0;
  for(const r of rows)for(const f of r.feet)if(f.planted&&f.pitch===0)worst=Math.max(worst,f.ankle.distanceTo(f.target));
  for(const r of rows)for(let i=0;i<2;i++){
    const f=r.feet[i],plant=r.gait.feet[i];
    if(!f.planted)continue;
    // Planted soles are on the plant's ground point (within 1.5 cm, allowing the heel-toe roll).
    const ground=new T.Vector2(plant.x,plant.z);
    assert.ok(new T.Vector2(f.at.x,f.at.z).distanceTo(ground)<.2,'contact near its plant');
    worst=Math.max(worst,Math.abs(f.at.y-plant.y));
  }
  assert.ok(worst<.015,`planted ankle/sole off its plant by ${(worst*100).toFixed(2)} cm`);
});

test('clips follow the gait: idle standing, walk at walking pace, run when jogging and sprinting', () => {
  const rows=simulate(setup(),segments.map(([,s,k])=>[s,k]));
  let i=0;const clips={};
  for(const [name,seconds] of segments){const n=Math.round(seconds*72);clips[name]=rows[i+n-1].clip;i+=n}
  assert.match(clips.stand,/^idle/);assert.equal(clips.walk,'walk');assert.equal(clips.jog,'run');
  assert.equal(clips.sprint,'run');assert.equal(clips.crouch,'walk');assert.match(clips.stop,/^idle/);
  const w={};
  for(const speed of [0,.4,1.3,1.78,3,4.15,7.2]){
    locomotionWeights(speed,0,0,w);
    assert.ok(Math.abs(w.idle+w.walk+w.run+w.air+w.land-1)<1e-9);
  }
  assert.equal(locomotionWeights(0,0,0,w).idle,1);
  assert.ok(locomotionWeights(1.78,0,0,w).walk>.99);
  assert.ok(locomotionWeights(4.15,0,0,w).run>.99);
  assert.equal(locomotionWeights(3,1,0,w).air,1);
});

test('jogging and sprinting bend the elbows and curl the hands; walking and standing do not', () => {
  const rows=simulate(setup(),segments.map(([,s,k])=>[s,k]));
  let i=0;const parts={};
  for(const [name,seconds] of segments){const n=Math.round(seconds*72);parts[name]=rows.slice(i+Math.round(n*.4),i+n);i+=n}
  for(const name of ['jog','sprint']){
    const part=parts[name];
    assert.ok(part.every(r=>r.arms.amount>.9),`${name}: running arms on`);
    const elbow=Math.min(...part.map(r=>r.arms.elbow))*180/Math.PI;
    assert.ok(elbow>75,`${name}: elbows bent at least 75 degrees (${elbow.toFixed(0)})`);
    assert.ok(part.every(r=>r.arms.hand<.75),`${name}: hands squashed into a fist`);
  }
  for(const name of ['stand','walk','stop'])
    assert.ok(parts[name].every(r=>r.arms.amount===0&&r.arms.hand===1),`${name}: plain arms and open hands`);
});

test('street people share the running arms: bent elbows and fists at run speed, plain when walking or tumbling', () => {
  const rig=new Rig(assets,1);
  rig.bind(appearanceFor({seed:seedFor(7,{variant:7})},manifest.variants),1);
  const elbow=()=>Math.min(...['l','r'].map(s=>{
    const a=rig.byName[`upperarm_${s}`].getWorldPosition(new T.Vector3()),b=rig.byName[`lowerarm_${s}`].getWorldPosition(new T.Vector3()),c=rig.byName[`hand_${s}`].getWorldPosition(new T.Vector3());
    return b.clone().sub(a).angleTo(c.sub(b))*180/Math.PI;}));
  const run=speed=>{
    let x=0,worst=180,hand=0;
    for(let f=0;f<120;f++){
      x+=speed/60;
      rig.drive({x,y:0,z:0,yaw:Math.PI/2,pitch:0,roll:0,dt:1/60,time:f/60,sample:true,down:0,downSide:1,fall:0,fallSide:1,ward:0,phone:false,lift:0,spinRoll:0,spinPitch:0,spin:0});
      rig.group.updateMatrixWorld(true);
      if(f>60){worst=Math.min(worst,elbow());hand=Math.max(hand,rig.byName.hand_r.scale.y)}
    }
    return {worst,hand};
  };
  const fast=run(4.4);
  assert.ok(fast.worst>75,`running elbows bent (${fast.worst.toFixed(0)})`);
  assert.ok(fast.hand<.75,'running fists');
  assert.equal(run(1.3).hand,1,'walking hands stay open');
  run(4.4);rig.ragdoll=true;
  rig.drive({x:0,y:0,z:0,yaw:0,pitch:0,roll:0,dt:1/60,time:0,sample:true,down:0,downSide:1,fall:0,fallSide:1,ward:0,phone:false,lift:0,spinRoll:0,spinPitch:0,spin:0});
  assert.equal(rig.byName.hand_l.scale.y,1,'a ragdoll gets open hands back');
});

test('the gait phase reports left-foot contact at 0, and feet[0] is the left (+x) foot', () => {
  const rows=simulate(setup(),[[1,[]],[4,["KeyW","AltLeft"]]]);
  let checked=0;
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1].gait,b=rows[i].gait;
    if(b.speed<1||b.phase>a.phase)continue;
    // The cycle wrapped: the left foot is landing (planted within a few frames) and is ahead of the right.
    const ahead=(f)=>f.x*Math.sin(b.yaw)+f.z*Math.cos(b.yaw);
    assert.ok(ahead(b.feet[0])>ahead(b.feet[1]),'left foot leads at its contact');
    checked++;
  }
  assert.ok(checked>=3,`${checked} contacts`);
  // Body frame: +x is the body's left.
  const r=rows.at(-1).gait,lateral=f=>(f.x-r.x)*Math.cos(r.yaw)-(f.z-r.z)*Math.sin(r.yaw);
  assert.ok(lateral(r.feet[0])>lateral(r.feet[1]));
});

test('jumping plays the jump clip with leg IK off, then lands on the gait plants', () => {
  const ctx=setup();
  const rows=simulate(ctx,[[1,[]],[1.6,[],'jump']]);
  const air=rows.filter(r=>r.gait.airborne);
  assert.ok(air.length>40,'airborne for most of a second');
  assert.ok(air.slice(5).every(r=>r.clip==='jump'||r.clip==='fall'));
  assert.ok(air.some(r=>r.clip==='jump'));
  const after=rows.slice(rows.indexOf(air.at(-1))+1);
  assert.ok(after.slice(0,20).some(r=>r.clip==='land'),'landing clip after touchdown');
  const settled=after.at(-1);
  for(const f of settled.feet)assert.ok(f.ankle.distanceTo(f.target)<.01);
  assert.ok(rows.every(r=>r.finite));
  for(let t=0;t<1;t+=.05){assert.ok(jumpTime(t)<=jumpTime(t+.05)+1e-9);assert.ok(jumpTime(t)<jumpClip.touchdown)}
});

test('steps and kerbs: feet land at their own heights and the pelvis comes down only as needed', () => {
  // A 15 cm kerb at x < 6 (walking west from x 7).
  const ground=(x)=>x<6?.15:0;
  const ctx=setup(lead,ground);
  const rows=simulate(ctx,[[.5,[]],[3,['KeyD','AltLeft']]]);
  let up=0;
  for(const r of rows)for(let i=0;i<2;i++){
    const f=r.feet[i],plant=r.gait.feet[i];
    if(!f.planted)continue;
    assert.ok(Math.abs(f.at.y-plant.y)<.015);
    if(plant.y>.14)up++;
  }
  assert.ok(up>20,'planted on the kerb');
  assert.ok(Math.max(...rows.flatMap(r=>r.drift))<.01);
  assert.ok(rows.every(r=>r.pelvis>.6&&r.finite));
});

test('the player wears the lead body that matches their look and changes with it', () => {
  const ctx=setup();
  const id=()=>manifest.variants[ctx.rig.variant].id;
  simulate(ctx,[[.2,[]]]);
  assert.equal(id(),'m_casual_lead');
  ctx.player.setLeadAppearance({...lead,hairStyle:'long',hair:0x2a1d14});
  simulate(ctx,[[.2,[]]]);
  assert.equal(id(),'f_casual_lead');
  assert.equal(manifest.variants[ctx.rig.variant].roles.includes('lead'),true);
});

test('street gestures reach the hands toward the gait targets', () => {
  const ctx=setup();
  simulate(ctx,[[.6,[]]]);
  for(const kind of ['punch','shove']){
    ctx.player.streetGesture(kind);
    const rows=simulate(ctx,[[.6,[]]]);
    const peak=rows.reduce((a,b)=>b.gait.gestureAmount>a.gait.gestureAmount?b:a);
    assert.ok(peak.gait.gestureAmount>.6,kind);
    assert.ok(Math.max(...peak.reach)<.12,`${kind}: hand ${peak.reach.map(d=>(d*100).toFixed(1))} cm from its target`);
    assert.equal(rows.at(-1).gait.hands.left,null,'targets clear after the gesture');
  }
});

test('the primitive player is unchanged without a skinned hook, and the driver only loads with the character chunk', () => {
  const game=readFileSync(root+'src/game.ts','utf8');
  assert.doesNotMatch(game,/playerDriver/);
  const index=readFileSync(root+'src/characters/index.ts','utf8');
  assert.match(index,/import \{createPlayerDriver\} from '\.\/playerDriver'/);
  const models=new Models(new T.Scene()),player=new Player();
  player.setLeadAppearance(lead);
  models.begin();player.draw(models,1);models.finish();
  const parts=models.batches?Object.values(models.batches).reduce((n,b)=>n+b.mesh.geometry.instanceCount,0):1;
  assert.ok(parts>20,'primitive body drawn');
});

test('a running jump leaps: stride clips and leg IK on the gait air plants, and the landing rolls on into the stride', () => {
  for(const keys of [['KeyW'],['KeyW','ShiftLeft']]){
    const ctx=setup();
    const rows=simulate(ctx,[[2.5,keys],[.05,keys,'jump'],[1.6,keys]]);
    const air=rows.filter(r=>r.gait.airborne);
    const high=air.filter(r=>r.gait.leap>.9);
    assert.ok(high.length>30,`${high.length} frames in a full leap`);
    assert.ok(high.every(r=>r.clip==='leap'),'leap clip label');
    // Legs follow the gait's air plants (lead foot forward, trailing heel up) rather than the standing-jump clip.
    const reach=Math.max(...high.map(r=>Math.max(...r.feet.map((f,i)=>{
      const target=ankleTarget(r.gait.feet[i],1,ctx.rig.hip/leadFoot.hip,new T.Vector3());
      return f.ankle.distanceTo(target)}))));
    assert.ok(reach<.12,`air ankles within ${(reach*100).toFixed(1)} cm of the leap plants (80% IK)`);
    const mid=high[Math.floor(high.length/2)],ahead=f=>(f.x-mid.gait.x)*Math.sin(mid.gait.yaw)+(f.z-mid.gait.z)*Math.cos(mid.gait.yaw);
    assert.ok(Math.abs(ahead(mid.gait.feet[0])-ahead(mid.gait.feet[1]))>.4,'legs split in the air');
    const after=rows.slice(rows.indexOf(air.at(-1))+1);
    assert.ok(after.slice(0,40).every(r=>r.clip==='run'),'no stand-still landing clip on the move: '+[...new Set(after.slice(0,40).map(r=>r.clip))]);
    assert.ok(Math.max(...after.map(r=>r.gait.landing))<.6,'a running landing gives less than a standing one');
    assert.ok(Math.max(...after.slice(20).flatMap(r=>r.drift))<.01,'planted feet stay put after the landing');
    assert.ok(rows.every(r=>r.finite));
  }
  const w={};
  locomotionWeights(4,1,0,w,1);
  assert.ok(Math.abs(w.idle+w.walk+w.run+w.air+w.land-1)<1e-9);
  assert.ok(w.run>.8&&w.air<.2,'a leap keeps the stride clip in the air');
  assert.ok(locomotionWeights(4,0,1,w).land<.11,'landing clip only a trace when moving');
});
