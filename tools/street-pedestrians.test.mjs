import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { Peds } from './src/systems/peds';
      export { Player } from './src/entities/player';
      export { RoadGraph } from './src/world/roadGraph';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { Peds, Player, RoadGraph } = await import(
  'data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64')
);

const actor = { x: 7, z: 33, yaw: 0 };
const allowed = () => true;
const clear = () => false;

function walkers() {
  const peds = new Peds(new RoadGraph());
  for (const ped of peds.list) ped.active = false;
  return peds;
}

function place(peds, index, dx, dz, cop = false) {
  const ped = peds.list[index];
  Object.assign(ped, { active: true, x: actor.x + dx, z: actor.z + dz, cop });
  return ped;
}

function advance(peds, seconds, options) {
  for (let i = 0; i < Math.round(seconds * 60); i++) peds.update(1 / 60, actor.x, actor.z, 16, options);
}

test('wallets credit a bounded amount only once per walker slot across a reload', () => {
  const peds = walkers(), ped = place(peds, 2, 0, 1);
  const wallet = peds.wallet(actor, allowed, clear);
  assert.deepEqual(wallet, { index: 2, ped, value: 16 });
  assert.equal(peds.wallet(actor, allowed, clear), null);
  assert.equal(peds.walletMask, 4);
  const loaded = walkers();
  place(loaded, 2, 0, 1);
  loaded.restoreWallets(peds.walletMask);
  assert.equal(loaded.wallet(actor, allowed, clear), null);
  for (const malformed of [-1, 1.1, 1 << 14, 1 << 29, '4', NaN, Infinity]) {
    loaded.restoreWallets(malformed);
    assert.equal(loaded.walletMask, 0);
  }
  assert.equal(loaded.wallet(actor, allowed, clear)?.value, 16);
});

test('street targets exclude police, people behind the player, obstructed targets, and either end of a protected boundary', () => {
  const peds = walkers();
  place(peds, 0, 0, .4, true);
  place(peds, 1, 0, -.5);
  place(peds, 2, 0, .8);
  assert.equal(peds.wallet(actor, (x, z) => z !== actor.z, clear), null);
  assert.equal(peds.strike(actor, 'punch', (x, z) => z <= actor.z, clear), null);
  assert.equal(peds.wallet(actor, allowed, () => true), null);
  assert.equal(peds.strike(actor, 'shove', allowed, clear)?.index, 2);
  assert.equal(peds.walletMask, 0);
  assert.equal(peds.list[0].stun, 0);
  assert.equal(peds.list[1].stun, 0);
});

test('cartoon pulse knocks a walker down, animates recovery, and then they run off without injury', () => {
  const peds = walkers(), ped = place(peds, 0, 0, 6);
  assert.equal(peds.strike(actor, 'punch', allowed, clear), null);
  assert.equal(peds.strike(actor, 'pulse', allowed, clear)?.ped, ped);
  assert.equal(peds.strike(actor, 'pulse', allowed, clear), null, 'dazed walkers are unavailable as another target');
  advance(peds, .5);
  assert.equal(peds.streetMood(0), 'dazed');
  assert.ok(ped.streetFall > .98 && ped.streetDizzy && ped.stun > 0);
  const downZ = ped.z;
  advance(peds, 2.2);
  assert.equal(peds.streetMood(0), 'rising');
  assert.ok(ped.streetFall > 0 && ped.streetFall < 1);
  advance(peds, 1);
  assert.equal(peds.streetMood(0), 'fleeing');
  assert.equal(ped.streetFall, 0);
  assert.equal(ped.stun, 0);
  assert.ok(ped.z > downZ);
  advance(peds, 3);
  assert.equal(peds.streetMood(0), 'calm');
  assert.ok(ped.active);
});

test('a close ward-off is animation-only and protected paths block reaction movement', () => {
  const peds = walkers(), ped = place(peds, 1, 0, 1);
  const contacts = [];
  const options = { canMove: () => false, pushback: index => contacts.push(index) };
  assert.ok(peds.strike(actor, 'shove', allowed, clear));
  advance(peds, 2.36, options);
  assert.equal(peds.streetMood(1), 'pushback');
  assert.deepEqual(contacts, [1]);
  assert.equal(ped.z, actor.z + 1);
  assert.ok(ped.streetWard > 0);
  advance(peds, 2.72, options);
  assert.deepEqual(contacts, [1]);
  assert.equal(ped.z, actor.z + 1);
  assert.equal(peds.streetMood(1), 'fleeing');
  advance(peds, .25, options);
  assert.equal(peds.streetMood(1), 'calm');
  assert.ok(ped.active);
});

test('the player gesture uses a bright fictional pulse prop and leaves health and armor unchanged', () => {
  const player = new Player();
  const parts = [];
  const model = {
    part: (...args) => { parts.push(args); },
    segment: () => {},
    at: () => {},
    claimFaceDetail: () => false,
  };
  player.setArmor(37);
  player.streetGesture('pulse');
  for (let i = 0; i < 8; i++) player.finishWalk(1 / 60);
  player.draw(model);
  assert.ok(parts.some(part => part[0] === 'lamp' && part[7] === 0xfbd275));
  assert.equal(player.health, 100);
  assert.equal(player.armor, 37);
  parts.length = 0;
  for (let i = 0; i < 35; i++) player.finishWalk(1 / 60);
  player.draw(model);
  assert.ok(!parts.some(part => part[0] === 'lamp' && part[7] === 0xfbd275));
});
