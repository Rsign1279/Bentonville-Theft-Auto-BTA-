import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ARREST_LIMIT,BREAK_SECONDS,DRAIN_RATE,FLEE_DRAIN_RATE,FLEE_SPEED,HOLD_SPEED,SIREN_RANGE,arrestPhase,fillRate,patrolSpeed,sirenLevel,stepArrest} from '../src/systems/wantedPressure.ts';

const DT=1/60;
const advance=(meter,seconds,{units=0,speed=0}={})=>{
  let m={...meter},last=m;
  const steps=Math.round(seconds/DT);
  for(let i=0;i<steps;i++){const s=stepArrest(m,units,speed,DT);m={arrest:s.arrest,free:s.free};last=s}
  return {meter:m,step:last};
};
const timeToCapture=(units,speed=0)=>{
  let m={arrest:0,free:0};
  for(let i=1;i<=3600;i++){
    const s=stepArrest(m,units,speed,DT);
    if(s.captured)return i*DT;
    m={arrest:s.arrest,free:s.free};
  }
  return null;
};

test('a lone unit cannot bust a stationary player before an escape window opens',()=>{
  const seconds=timeToCapture(1);
  assert.ok(seconds!==null,'a held player is eventually captured');
  assert.ok(seconds>5.4&&seconds<6.1,`one unit needs a readable build-up, got ${seconds}`);
  assert.equal(advance({arrest:0,free:0},5,{units:1}).step.captured,false);
});

test('the arrest build-up is faster when surrounded and still leaves time to react',()=>{
  const solo=timeToCapture(1),pair=timeToCapture(2),boxed=timeToCapture(3);
  assert.ok(pair<solo&&boxed<pair,`${solo} > ${pair} > ${boxed}`);
  assert.ok(boxed>2.4,`three units still leave a reaction window, got ${boxed}`);
  assert.equal(fillRate(0),0);
  assert.ok(fillRate(4)<=1.6,'fill rate stays bounded for crowds');
});

test('capture needs contact: standing still with no unit holding you never fills',()=>{
  const {meter,step}=advance({arrest:0,free:0},30,{units:0,speed:0});
  assert.equal(meter.arrest,0);
  assert.equal(step.captured,false);
});

test('the meter does not fill while you are moving faster than the hold speed',()=>{
  const {meter}=advance({arrest:0,free:0},3,{units:3,speed:HOLD_SPEED+0.1});
  assert.equal(meter.arrest,0);
  const pressed=advance({arrest:2,free:0},1,{units:2,speed:HOLD_SPEED+0.1});
  assert.ok(pressed.meter.arrest<2,'pressure drains instead of holding while moving');
});

test('breaking contact for a moment clears the meter completely',()=>{
  const {meter}=advance({arrest:3.2,free:0},BREAK_SECONDS+DT,{units:0,speed:0});
  assert.equal(meter.arrest,0);
  const partial=advance({arrest:3.2,free:0},BREAK_SECONDS/2,{units:0,speed:0});
  assert.ok(partial.meter.arrest>0,'a brief stumble does not erase the build-up');
});

test('outrunning the police drains pressure faster than standing clear',()=>{
  const fled=advance({arrest:3.2,free:0},0.4,{units:0,speed:FLEE_SPEED});
  const coasted=advance({arrest:3.2,free:0},0.4,{units:0,speed:0});
  assert.ok(fled.meter.arrest<coasted.meter.arrest);
  assert.equal(fled.step.escaping,true);
  assert.equal(coasted.step.escaping,false);
  assert.ok(Math.abs(fled.meter.arrest-(3.2-FLEE_DRAIN_RATE*Math.round(0.4/DT)*DT))<1e-9);
  assert.ok(Math.abs(coasted.meter.arrest-(3.2-DRAIN_RATE*Math.round(0.4/DT)*DT))<1e-9);
});

test('a full meter is capped at the limit instead of overfilling',()=>{
  const {meter,step}=advance({arrest:ARREST_LIMIT-0.01,free:0},1,{units:3});
  assert.equal(meter.arrest,ARREST_LIMIT);
  assert.equal(step.captured,true);
});

test('phases describe the build-up and the escape',()=>{
  assert.equal(arrestPhase(0,0,0),'calm');
  assert.equal(arrestPhase(0,0,2),'watching');
  assert.equal(arrestPhase(0.8,1,2),'closing');
  assert.equal(arrestPhase(0.8,3,2),'boxed');
  assert.equal(arrestPhase(0.8,0,2),'slipping');
  assert.equal(arrestPhase(ARREST_LIMIT,1,2),'capture');
});

test('siren level is a bounded proximity cue',()=>{
  assert.equal(sirenLevel(SIREN_RANGE),0);
  assert.equal(sirenLevel(SIREN_RANGE+40),0);
  assert.equal(sirenLevel(0),1);
  assert.ok(sirenLevel(20)>sirenLevel(70));
  assert.equal(sirenLevel(Infinity),0);
});

test('a first-star cruiser closes from range but matches pace or slows at following distance',()=>{
  assert.ok(patrolSpeed(25,13,true)>13);
  assert.ok(patrolSpeed(5,13,true)<13);
  assert.ok(patrolSpeed(4.1,0,true)>0);
  assert.equal(patrolSpeed(3.5,0,true),0);
  assert.ok(patrolSpeed(5,13,false)>13);
});

test('the same inputs replay to the same meter',()=>{
  const a=advance({arrest:0.4,free:0},1.5,{units:2,speed:2});
  const b=advance({arrest:0.4,free:0},1.5,{units:2,speed:2});
  assert.deepEqual(a.meter,b.meter);
});

test('Wanted wires the helper and keeps its capture/cue reads',async()=>{
  const source=await readFile(new URL('../src/systems/wanted.ts',import.meta.url),'utf8');
  assert.match(source,/from '\.\/wantedPressure'/);
  assert.match(source,/stepArrest\(/);
  assert.match(source,/return step\.captured/);
  assert.match(source,/get captureProgress\(\)/);
  assert.match(source,/get nearestSiren\(\)/);
  // Legacy routes still clamp at three stars; regional witness pursuit unlocks six.
  assert.match(source,/Math\.min\(this\.regional\?6:3,Math\.max\(0,n\)\)/);
});
