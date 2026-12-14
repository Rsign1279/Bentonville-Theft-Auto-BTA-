// Round seven, Package A (plan step 3): turning the view on foot no longer swaps parked-car
// solids in and out. Each runtime solid added or removed on foot re-steps the vehicle
// physics' town-wide query world (about 3 ms here), and the view-first parked cap used to
// drop and re-pick cars 28-67 m away as the view swung, 68 changes on 34 of the 600 frames
// of the bench's turn-square path on High. Far changes are now paced and a car the cap
// drops keeps its solid while out of reach; within 24 m of the player it is exact.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorld} from './bench/world.mjs';
import {prepare,frameState,runPath} from './bench/run.mjs';
import {benchPaths} from './bench/views.mjs';

test('turning on foot at the square makes few runtime solid changes, none in bursts', async()=>{
  const log=console.log;console.log=()=>{};
  let w;
  try{w=await buildWorld('high')}finally{console.log=log}
  prepare(w);const f=frameState(w);
  const path=benchPaths().find(p=>p.name==='turn-square');
  const solids=w.city.solidWorld,add=solids.addRuntime.bind(solids);
  let pass=0,frame=-1;const changes=[];
  const note=(kind,s)=>changes.push({pass,frame,kind,distance:Math.hypot(s.x-w.player.x,s.z-w.player.z)});
  solids.addRuntime=(shape,x,y,z,...rest)=>{
    const handle=add(shape,x,y,z,...rest);note('add',{x,z});
    return {remove:()=>{note('remove',{x,z});handle.remove()}};
  };
  // Frames are counted through the path's control hook (called once per step before the
  // tick). The first pass settles the street after the jump to the square; the second
  // starts where it ended, and its first frame (the setup's own jump back) is left out.
  const counted={...path,control:(w2,f2,i,h)=>{frame=i;path.control(w2,f2,i,h)}};
  console.log=()=>{};
  try{runPath(w,f,counted);pass=1;frame=-1;runPath(w,f,counted)}finally{console.log=log}
  const turning=changes.filter(c=>c.pass===1&&c.frame>0);
  const frames=new Map();for(const c of turning)frames.set(c.frame,(frames.get(c.frame)??0)+1);
  const farFrames=[...new Set(turning.filter(c=>c.distance>=24).map(c=>c.frame))].sort((a,b)=>a-b);
  assert.ok(turning.length<=8,`runtime solid changes while turning: ${turning.length}`);
  assert.ok(frames.size<=12,`frames with a solid change: ${frames.size} of 599`);
  for(let k=1;k<farFrames.length;k++)
    assert.ok(farFrames[k]-farFrames[k-1]>=30,`far solid changes on frames ${farFrames[k-1]} and ${farFrames[k]}`);
});
