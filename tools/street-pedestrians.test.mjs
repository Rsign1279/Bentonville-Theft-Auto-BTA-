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

test('a walker at the kerb waits for a car creeping toward the crossing, and only for that (round seven)', () => {
  // Before round seven a walker stepped out in front of a slow car turning into the corner; the
  // brush started a road incident (the heist drive's flake at the receiver corner).
  const graph = new RoadGraph();
  const lane = graph.lanes.find(l => l.len > 30 && l.width > 5);
  const at = 15, cx = lane.x + lane.dx * at, cz = lane.z + lane.dz * at;
  const go = Math.abs(lane.dz) > Math.abs(lane.dx) ? 8 : 0; // the crossing's walk phase
  function crossing(vehicle) {
    const peds = new Peds(graph);
    for (const ped of peds.list) ped.active = false;
    const ped = peds.list[0], route = peds.routes[0], w = lane.width * .5 + 1.45;
    Object.assign(route, { l: lane, s: at, cross: -1, side: 1, street: undefined });
    Object.assign(ped, { active: true, x: cx - lane.dz * w, z: cz + lane.dx * w, stun: 0 });
    const options = { canMove: () => true, vehicles: vehicle ? [vehicle] : undefined };
    for (let i = 0; i < 60; i++) {
      if (vehicle) { vehicle.x += vehicle.vx / 60; vehicle.z += vehicle.vz / 60; }
      // Hold a creeping car where it is, still rolling toward the line (it is braking for the walker).
      if (vehicle?.hold) { vehicle.x -= vehicle.vx / 60; vehicle.z -= vehicle.vz / 60; }
      peds.update(1 / 60, cx, cz, go, options);
    }
    return route.side;
  }
  const car = (back, speed, toward = true, hold = true) => ({
    x: cx - lane.dx * back, z: cz - lane.dz * back, active: true, hold,
    vx: lane.dx * speed * (toward ? 1 : -1), vz: lane.dz * speed * (toward ? 1 : -1),
  });
  assert.ok(crossing() < 1, 'with no car the walker crosses on the walk phase');
  assert.equal(crossing(car(5, 3)), 1, 'a car 5 m back creeping in at 3 m/s holds the walker at the kerb');
  assert.equal(crossing(car(-5, 3, false)), 1, 'from the other side too');
  assert.ok(crossing(car(5, 8, true, false)) < 1, 'faster traffic: unchanged, the walker goes');
  assert.ok(crossing(car(5, 3, false)) < 1, 'a car moving away does not hold them');
  assert.ok(crossing(car(9, 3)) < 1, 'nor one further than 6 m');
  assert.ok(crossing({ ...car(5, 3), active: false }) < 1, 'nor a parked-away (inactive) car');
  assert.ok(crossing({ ...car(5, 0) }) < 1, 'nor a stopped car');
});

test('a walker already in the road keeps crossing when a slow car approaches', () => {
  const graph = new RoadGraph();
  const lane = graph.lanes.find(l => l.len > 30 && l.width > 5);
  const at = 15, cx = lane.x + lane.dx * at, cz = lane.z + lane.dz * at;
  const go = Math.abs(lane.dz) > Math.abs(lane.dx) ? 8 : 0;
  const peds = new Peds(graph);
  for (const ped of peds.list) ped.active = false;
  const route = peds.routes[0];
  Object.assign(route, { l: lane, s: at, cross: -1, side: .4, street: undefined });
  Object.assign(peds.list[0], { active: true, x: cx, z: cz, stun: 0 });
  const vehicle = { x: cx - lane.dx * 5, z: cz - lane.dz * 5, vx: lane.dx * 3, vz: lane.dz * 3, active: true };
  peds.update(1 / 60, cx, cz, go, { canMove: () => true, vehicles: [vehicle] });
  assert.ok(route.side < .4, 'no freezing mid-road');
});
