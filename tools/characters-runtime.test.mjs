// Package B: the pure parts of the skinned character runtime (slot assignment,
// locomotion phase and weights, appearance) and the Low invariance seams.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SlotAssigner,hysteresis} from '../src/characters/assign.ts';
import {Locomotion,strideLength,advancePhase,idleToWalk,walkToRun} from '../src/characters/locomotion.ts';
import {appearanceFor,seedFor,hashString,regionOrder,eyeColors} from '../src/characters/appearance.ts';

const manifest=JSON.parse(readFileSync(new URL('../public/characters/manifest.json',import.meta.url),'utf8'));
const variants=manifest.variants;
const limits={slots:3,lod0:1,lod0Range:10,lod1Range:30};

function frame(assigner,people){
  assigner.begin();
  const slots=people.map(p=>assigner.claim(p.key,p.d,p.cls??2,p.view??true,p));
  const changes=assigner.finish();
  return {slots,changes};
}

test('a key draws on its rig only from the frame after it wins a slot', () => {
  const a=new SlotAssigner(limits);
  const people=[{key:'a',d:5},{key:'b',d:8},{key:'c',d:12}];
  const first=frame(a,people);
  assert.deepEqual(first.slots,[-1,-1,-1]);
  assert.equal(first.changes.length,3);
  assert.ok(first.changes.every(c=>c.fresh));
  const second=frame(a,people);
  assert.ok(second.slots.every(s=>s>=0));
  assert.equal(new Set(second.slots).size,3);
  assert.equal(second.changes.length,0);
});

test('a second claim of one key in one frame falls back to primitives', () => {
  const a=new SlotAssigner(limits);
  frame(a,[{key:'a',d:5}]);
  a.begin();
  assert.ok(a.claim('a',5,2,true)>=0);
  assert.equal(a.claim('a',5,2,true),-1);
});

test('nearest people win, the player and named people first, beyond range never', () => {
  const a=new SlotAssigner(limits);
  const crowd=[{key:'far',d:31},{key:'x',d:8},{key:'y',d:4},{key:'z',d:6},{key:'cop',d:9,cls:1},{key:'player',d:40,cls:0}];
  frame(a,crowd);
  const owners=new Set([0,1,2].map(s=>a.ownerOf(s)));
  assert.deepEqual([...owners].sort(),['cop','player','y'].sort());
  assert.equal(a.slotFor('far'),undefined);
});

test('the player shares one of eight replica slots with the nearest ambient actors', () => {
  const a=new SlotAssigner({...limits,slots:8,lod0:4});
  const crowd=Array.from({length:10},(_,i)=>({key:`person-${i}`,d:i+3}));
  frame(a,[...crowd,{key:'player',d:3,cls:0}]);
  assert.equal(a.lodOf(a.slotFor('player')),0);
  assert.equal(crowd.filter(p=>a.slotFor(p.key)!==undefined).length,7);
  frame(a,crowd);
  assert.equal(a.slotFor('player'),undefined);
  assert.equal(crowd.filter(p=>a.slotFor(p.key)!==undefined).length,8);
});

test('hysteresis keeps an owner against a slightly closer newcomer', () => {
  const a=new SlotAssigner({...limits,slots:1});
  frame(a,[{key:'old',d:10}]);
  frame(a,[{key:'old',d:10},{key:'new',d:10*(1-hysteresis*.5)}]);
  assert.equal(a.ownerOf(0),'old');
  frame(a,[{key:'old',d:10},{key:'new',d:5}]);
  assert.equal(a.ownerOf(0),'new');
});

test('people not drawn this frame give their rig back', () => {
  const a=new SlotAssigner(limits);
  frame(a,[{key:'a',d:5},{key:'b',d:6}]);
  frame(a,[{key:'b',d:6}]);
  assert.equal(a.slotFor('a'),undefined);
  assert.notEqual(a.slotFor('b'),undefined);
});

test('LOD0 goes to the nearest owners within range, capped', () => {
  const a=new SlotAssigner({slots:4,lod0:2,lod0Range:10,lod1Range:40});
  const people=[{key:'a',d:3},{key:'b',d:6},{key:'c',d:9},{key:'d',d:20}];
  frame(a,people);
  const lod=k=>a.lodOf(a.slotFor(k));
  assert.equal(lod('a'),0);assert.equal(lod('b'),0);assert.equal(lod('c'),1);assert.equal(lod('d'),1);
  // c moves a little closer than b: b keeps LOD0 inside the margin.
  frame(a,[{key:'a',d:3},{key:'b',d:6},{key:'c',d:5.6},{key:'d',d:20}]);
  assert.equal(lod('b'),0);assert.equal(lod('c'),1);
  // Clear win switches, with a change record for both.
  const {changes}=frame(a,[{key:'a',d:3},{key:'b',d:9.5},{key:'c',d:2},{key:'d',d:20}]);
  assert.equal(lod('c'),0);assert.equal(lod('b'),1);
  assert.ok(changes.some(c=>c.key==='c'&&c.lod===0&&!c.fresh));
});

test('shrinking the budget drops the extra slots', () => {
  const a=new SlotAssigner(limits);
  frame(a,[{key:'a',d:5},{key:'b',d:6},{key:'c',d:7}]);
  a.setLimits({...limits,slots:1});
  assert.equal(a.slots,1);
  frame(a,[{key:'a',d:5},{key:'b',d:6},{key:'c',d:7}]);
  assert.equal(a.ownerOf(0),'a');
});

const gait={walkSpeed:1.3032,walkStride:1.2985,runSpeed:2.9141,runStride:2.0809,backSpeed:.8669,backStride:.9089};

test('weights: idle at rest, walk at 1.3 m/s, run at 4.2 m/s; they always sum to 1', () => {
  for(const [speed,expect] of [[0,'idle'],[1.3,'walk'],[4.5,'run']]){
    const l=new Locomotion();
    l.reset(0,0,0);
    for(let i=0;i<120;i++)l.update(0,(i+1)*speed/60,0,1/60,gait);
    const w=l.weights;
    assert.ok(Math.abs(w.idle+w.walk+w.run+w.back-1)<1e-9);
    assert.ok(w[expect]>.95,`${expect} at ${speed}: ${JSON.stringify(w)}`);
  }
  assert.ok(idleToWalk[1]<walkToRun[0]);
});

test('walking backwards picks walk_back', () => {
  const l=new Locomotion();
  l.reset(0,0,0);
  for(let i=0;i<60;i++)l.update(0,-(i+1)*.9/60,0,1/60,gait);
  assert.ok(l.weights.back>.8,JSON.stringify(l.weights));
});

test('phase advances by distance over stride: one cycle per clip stride at the clip speed', () => {
  const l=new Locomotion();
  l.reset(0,0,0);
  const v=gait.walkSpeed;
  for(let i=0;i<120;i++)l.update(0,(i+1)*v/60,0,1/60,gait);
  const p0=l.phase;
  for(let i=120;i<120+60;i++)l.update(0,(i+1)*v/60,0,1/60,gait);
  const cycles=(l.phase-p0+1)%1;
  const expected=(v/gait.walkStride)%1;
  assert.ok(Math.abs(cycles-expected)<.02,`${cycles} vs ${expected}`);
});

test('planted foot drifts under 2 cm per frame at walking speed', () => {
  // A foot in stance moves backwards relative to the body at stride/cycle per cycle;
  // with phase locked to distance, its world speed is the body speed minus that.
  const l=new Locomotion();
  l.reset(0,0,0);
  const v=1.3,dt=1/60;
  let worst=0;
  for(let i=0;i<240;i++){
    const before=l.phase,moved=l.update(0,(i+1)*v*dt,0,dt,gait);
    const stride=strideLength(l.speed,l.weights,gait,1);
    const footBack=((l.phase-before+1)%1)*stride;
    if(i>30)worst=Math.max(worst,Math.abs(moved-footBack));
  }
  assert.ok(worst<.02,`drift ${worst}`);
});

test('teleports neither advance the phase nor spike the speed', () => {
  const l=new Locomotion();
  l.reset(0,0,0,.3);
  l.update(0,50,0,1/60,gait);
  assert.equal(l.phase,.3);
  assert.equal(l.speed,0);
  assert.ok(Math.abs(advancePhase(.9,.5,1)-.4)<1e-12);
});

test('turning while moving leans into the turn, clamped', () => {
  const l=new Locomotion();
  l.reset(0,0,0);
  let x=0,z=0,yaw=0;
  for(let i=0;i<120;i++){yaw+=2/60;x+=Math.sin(yaw)*3/60;z+=Math.cos(yaw)*3/60;l.update(x,z,yaw,1/60,gait)}
  assert.ok(l.lean<-.05,`lean ${l.lean}`);
  assert.ok(l.lean>=-.14);
});

test('appearance is deterministic, police wear the officer, leads wear a lead body', () => {
  const officer=variants.findIndex(v=>v.roles.includes('police'));
  assert.equal(variants[officer].id,'m_officer');
  for(let seed=0;seed<40;seed++){
    const a=appearanceFor({seed},variants),b=appearanceFor({seed},variants);
    assert.deepEqual(a,b);
    assert.ok(variants[a.variant].roles.includes('civilian'));
    assert.equal(a.tints.length,regionOrder.length);
    // the fixed region's tint is the iris colour (the atlas tints only the grey iris texels)
    assert.ok(eyeColors.some(([c])=>c===a.tints[regionOrder.indexOf('fixed')]));
    const h=variants[a.variant].height*a.scale;
    assert.ok(h>1.5&&h<1.96,`height ${h}`);
    assert.equal(appearanceFor({seed,cop:true},variants).variant,officer);
  }
  const lead=appearanceFor({seed:3,lead:{jacket:0x3f5a78,trousers:0x6b6250,hairStyle:'long',height:.93}},variants);
  assert.equal(variants[lead.variant].id,'f_casual_lead');
  const raul=appearanceFor({seed:3,lead:{jacket:0x3f5a78,trousers:0x6b6250,hairStyle:'short'}},variants);
  assert.equal(variants[raul.variant].id,'m_casual_lead');
});

test('street crowds use many bodies', () => {
  const used=new Set();
  for(let i=0;i<60;i++)used.add(appearanceFor({seed:seedFor(i,{variant:i})},variants).variant);
  assert.ok(used.size>=8,`${used.size} bodies`);
  let coats=0;
  for(let i=0;i<2000;i++)if(/coat/.test(variants[appearanceFor({seed:seedFor(i,{variant:i})},variants).variant].id))coats++;
  assert.ok(coats<2000*.1,`${coats} of 2000 in ankle-length coats`);
  assert.notEqual(seedFor('crowd:a:1',{variant:0}),seedFor('crowd:a:2',{variant:0}));
  assert.equal(seedFor('x',{variant:0}),hashString('x'));
});

test('crowds and the festival key every visitor', () => {
  const crowds=readFileSync(new URL('../src/world/regionalCrowds.ts',import.meta.url),'utf8');
  assert.match(crowds,/pose\.key=this\.keys\[place\]\[index\]/);
  const festival=readFileSync(new URL('../src/world/detourFestival.ts',import.meta.url),'utf8');
  assert.match(festival,/visitorKeys\[index\]/);
  assert.match(festival,/detail:this\.free\.round>=refinedPedestrianRoundParts,key\}/);
});

test('the runtime is only reached through the lazy import (Low never loads it)', () => {
  const game=readFileSync(new URL('../src/game.ts',import.meta.url),'utf8');
  assert.match(game,/import\('\.\/characters'\)/);
  assert.doesNotMatch(game,/from '\.\/characters/);
  for(const file of ['ped.ts','models.ts','player.ts']){
    const source=readFileSync(new URL(`../src/entities/${file}`,import.meta.url),'utf8');
    assert.doesNotMatch(source,/from '\.\.\/characters/,file);
  }
  const index=readFileSync(new URL('../src/characters/index.ts',import.meta.url),'utf8');
  assert.match(index,/setRagdoll/);assert.match(index,/setPlayerDriver/);
});
