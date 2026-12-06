import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Encounters, shopCatalog, outfitter, DAZE_SECONDS, KIT_MAX} from '../src/systems/encounters.ts';

const hooks = (cash = 500) => {
  const state = {cash, gear: [], witnessed: 0};
  return {state, api: {cash: () => state.cash, changeCash: n => { state.cash += n }, addGear: k => { state.gear.push(k); return true }, witness: () => state.witnessed++}};
};
const ped = (x, z) => ({x, z, yaw: 0, stun: 0, active: true});
const actor = (gearOut = false) => ({x: 0, z: 0, yaw: 0, onFoot: true, gearOut});

test('takedown only works on provoked people, who sit down dazed and recover', () => {
  const {api} = hooks(), e = new Encounters(api), peds = [ped(1, 0)];
  assert.equal(e.takedown(actor(), peds).kind, 'calm');
  e.provoke(0);
  const res = e.takedown(actor(), peds);
  assert.equal(res.kind, 'takedown');
  assert.match(res.text, /dizzy|sit/);
  assert.equal(e.moodOf(0), 'dazed');
  assert.ok(peds[0].stun >= DAZE_SECONDS - 0.01);
  for (let i = 0; i < 100; i++) e.update(0.1, actor(), peds);
  assert.equal(e.moodOf(0), 'calm');
});

test('open carry makes hostile people surrender and others flee and report', () => {
  const {api, state} = hooks(), e = new Encounters(api), peds = [ped(3, 0), ped(4, 4)];
  e.provoke(0); e.provoke(0);
  e.update(0.1, actor(true), peds);
  assert.equal(e.moodOf(0), 'surrender');
  assert.ok(['fleeing', 'stepping-back'].includes(e.moodOf(1)));
  assert.ok(state.witnessed >= 1);
  const before = Math.hypot(peds[1].x, peds[1].z);
  for (let i = 0; i < 10; i++) e.update(0.1, actor(true), peds);
  assert.ok(Math.hypot(peds[1].x, peds[1].z) > before);
});

test('shop sells non-lethal gear, feeds the gear system, and stows kit in the trunk', () => {
  const {api, state} = hooks(190), e = new Encounters(api);
  assert.equal(outfitter.name, 'Trailhead Outfitters');
  assert.ok(e.buy('stunCharges')); assert.deepEqual(state.gear, ['pulse']);
  assert.ok(e.buy('firstAid')); assert.deepEqual(state.gear, ['pulse', 'medkit']);
  assert.ok(e.buy('foamBlaster')); assert.equal(e.kit.foamBlaster, 1);
  assert.equal(state.cash, 190 - 45 - 35 - 60);
  assert.equal(e.buy('foamBlaster'), false, 'not enough cash');
  assert.equal(e.stow('foamBlaster', false), false);
  assert.ok(e.stow('foamBlaster', true)); assert.equal(e.locker.foamBlaster, 1);
  assert.ok(e.stow('foamBlaster', true, true)); assert.equal(e.kit.foamBlaster, 1);
  e.load({kit: {foamBlaster: 99}}); assert.equal(e.kit.foamBlaster, KIT_MAX);
});

test('mission reward hook grants gear', () => {
  const {api, state} = hooks(), e = new Encounters(api);
  assert.equal(e.reward('heist'), 'flashBeacon');
  assert.equal(e.reward('race'), 'stunCharges');
  assert.deepEqual(state.gear, ['pulse']);
});

test('content stays family safe and game.ts wires it in', () => {
  const src = readFileSync(new URL('../src/systems/encounters.ts', import.meta.url), 'utf8');
  const text = JSON.stringify(shopCatalog) + src.replace(/^\/\/.*$/gm, '');
  assert.doesNotMatch(text, /\b(blood|kill|dead|death|gun|knife|bullet|lethal)\b/i);
  const game = readFileSync(new URL('../src/game.ts', import.meta.url), 'utf8');
  assert.match(game, /new Encounters\(/);
  assert.match(game, /encounters\.reward\(job\)/);
  assert.match(game, /id:'outfitter'/);
});
