// Round seven, step 3a: skinned street people far from the camera are posed less often, and
// people whose claim is out of view keep their last pose (no mixer, no foot IK). The player's
// rig is posed every frame. Runs the real SkinnedActors on the baked assets in Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {install,settle} from './bench/stubs.mjs';

install();
const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export * as T from 'three';
  export {createSkinnedActors,rigRate,posesThisFrame,characterLimits,Rig} from './src/characters/index';
  export {realismBudget} from './src/core/graphics';
  export {Ped} from './src/entities/ped';
  export {Player} from './src/entities/player';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,
define:{'import.meta.env.BASE_URL':'"/"'}});
const {T,createSkinnedActors,rigRate,posesThisFrame,characterLimits,Rig,realismBudget,Ped,Player}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

test('rates: every frame near, every other frame out to twice the full-rate range, every third beyond',()=>{
  assert.equal(rigRate(5,20),1);assert.equal(rigRate(20,20),1);
  assert.equal(rigRate(20.1,20),2);assert.equal(rigRate(40,20),2);
  assert.equal(rigRate(40.1,20),3);assert.equal(rigRate(70,20),3);
  const count=(rate,slot,inView=true)=>{let n=0;for(let f=0;f<60;f++)n+=+posesThisFrame(rate,f,slot,true,inView,inView);return n};
  assert.equal(count(1,0),60);
  for(const slot of [0,1,5])assert.equal(count(2,slot),30);
  for(const slot of [0,1,2,7])assert.equal(count(3,slot),20);
  assert.equal(count(1,0,false),0,'out of view: never posed while it keeps being drawn');
  assert.equal(posesThisFrame(3,1,0,false,false,false),true,'a rig not drawn last frame is posed even out of view');
  assert.equal(posesThisFrame(3,1,0,true,true,false),true,'coming back into view poses at once');
  // Slots spread a rate's frames: three far rigs never pose on the same frame.
  for(let f=0;f<9;f++)assert.equal([0,1,2].filter(slot=>posesThisFrame(3,f,slot,true,true,true)).length,1);
});

test('the real skinned actors pose near people every frame, far ones every third, off-view ones not at all, the player always',async()=>{
  const budget=realismBudget('ultra',false,false);
  const full=characterLimits(budget).fullRateRange;
  const scene=new T.Scene();
  const actors=createSkinnedActors({scene,renderer:null,budget,baseUrl:'/',ground:()=>0,reducedMotion:()=>false});
  for(let i=0;i<200&&!actors.stats().ready;i++){await settle();await new Promise(r=>setTimeout(r,5))}
  assert.ok(actors.stats().ready,'assets loaded headless');
  const camera=new T.PerspectiveCamera(60,16/9,.1,500);
  camera.position.set(0,1.6,0);camera.lookAt(0,1.6,10);camera.updateMatrixWorld(true);
  // Facing +z: near, mid and far people ahead, one close behind the camera (out of view).
  const people=[['near',0,.5*full],['mid',2,1.5*full],['far',-2,2.5*full],['behind',1,-6]].map(([name,x,z],i)=>
    ({name,ped:Object.assign(new Ped(i+1),{x,z,yaw:0}),poses:0,draws:0}));
  const player=new Player();player.x=0;player.z=2;
  const drives=new Map();
  const drive=Rig.prototype.drive;
  Rig.prototype.drive=function(d){if(d.sample)drives.set(this,(drives.get(this)??0)+1);return drive.call(this,d)};
  let playerPoses=0,playerDraws=0;
  // The player driver runs the mixer and leg IK on every call.
  const driver=actors.playerDriver,draw=driver.draw.bind(driver);
  driver.draw=(...args)=>{const drawn=draw(...args);if(drawn)playerPoses++;return drawn};
  try{
    const frames=90,dt=1/60;
    for(let f=0;f<frames;f++){
      actors.begin(camera,dt,f);
      for(const p of people){
        p.ped.z+=.02;p.ped.stride+=.05;
        const pose={x:p.ped.x,y:0,z:p.ped.z,yaw:0,key:p.ped};
        if(actors.drawPed(p.ped,pose))p.draws++;
      }
      player.z+=.02;
      const rig=player.gait.rig({x:player.x,y:0,z:player.z,yaw:0,ground:0},1,player.appearance);
      if(actors.drawPlayer(player,rig))playerDraws++;
      actors.finish();
    }
    for(const p of people){
      const slot=actors.assigner.slotFor(p.ped);
      p.poses=drives.get(actors.rigs[slot])??0;
    }
    const by=Object.fromEntries(people.map(p=>[p.name,p]));
    for(const p of people)assert.ok(p.draws>80,`${p.name} drawn on a rig (${p.draws} frames)`);
    assert.equal(by.near.poses,by.near.draws,'near: posed every frame');
    assert.ok(Math.abs(by.mid.poses-by.mid.draws/2)<=2,`mid: every other frame (${by.mid.poses} of ${by.mid.draws})`);
    assert.ok(Math.abs(by.far.poses-by.far.draws/3)<=2,`far: every third frame (${by.far.poses} of ${by.far.draws})`);
    assert.ok(by.behind.poses<=1,`out of view: posed only when first drawn (${by.behind.poses})`);
    // The player's rig goes through the player driver, posed on every frame it is drawn.
    assert.ok(playerDraws>80,`player drawn on a rig (${playerDraws} frames)`);
    assert.equal(playerPoses,playerDraws,'player: posed every frame');
    const playerRig=actors.rigs[actors.assigner.slotFor(player)];
    assert.equal(drives.get(playerRig)??0,0,'the player never goes through the street people\'s rates');
  }finally{Rig.prototype.drive=drive;actors.dispose()}
});
