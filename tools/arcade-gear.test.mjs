import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ArcadeGear, createGearModel, createPracticeBoard, gearCatalog, gearSaveKey, gearSite, gearStations, practiceStation, practiceTargets, sanitizeGearSave} from '../src/systems/arcadeGear.ts';
import {buildingNear, roadDistance} from '../src/world/mapData.ts';

const memory = () => {
  const data = new Map();
  return {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), data};
};

test('save data is clamped and unknown fields are ignored', () => {
  const empty = sanitizeGearSave(null);
  assert.deepEqual(empty, {version: 1, counts: {tagger: 0, pulse: 0, medkit: 0, repair: 0}, cleared: false, best: 0});
  const dirty = sanitizeGearSave({version: 1, counts: {tagger: 99, pulse: -4, medkit: 'two', repair: 1.8}, cleared: 'yes', best: 99, extra: 'ignored'});
  assert.equal(dirty.counts.tagger, gearCatalog.tagger.max);
  assert.equal(dirty.counts.pulse, 0);
  assert.equal(dirty.counts.medkit, 0);
  assert.equal(dirty.counts.repair, 1);
  assert.equal(dirty.cleared, false);
  assert.equal(dirty.best, practiceTargets.length);
  const malformed = sanitizeGearSave('not a save');
  assert.equal(malformed.counts.tagger, 0);
});

test('pickups refill an empty inventory and survive a reload', () => {
  const storage = memory();
  const toasts = [];
  const gear = new ArcadeGear(null, {storage, toast: text => toasts.push(text)});
  assert.equal(gear.countsView.tagger, 0);
  assert.match(gear.prompt(gearStations.tagger), /Take paint tagger/);
  const picked = gear.interact(gearStations.tagger);
  assert.equal(picked.kind, 'pickup');
  assert.equal(picked.item, 'tagger');
  assert.equal(gear.countsView.tagger, gearCatalog.tagger.max);
  assert.ok(toasts.some(text => text.includes('Paint Tagger')));
  assert.equal(gear.interact(gearStations.tagger).kind, 'idle');

  const reloaded = new ArcadeGear(null, {storage});
  assert.equal(reloaded.countsView.tagger, gearCatalog.tagger.max);
  assert.ok(storage.getItem(gearSaveKey).includes('tagger'));
});

test('health and repair supplies only spend when they help', () => {
  let health = 30;
  let damage = 70;
  const storage = memory();
  const gear = new ArcadeGear(null, {storage, health: () => health, heal: amount => { health = Math.min(100, health + amount); }, vehicleDamage: () => damage, repair: amount => { damage = Math.max(0, damage - amount); }});
  gear.interact(gearStations.medkit);
  gear.interact(gearStations.repair);
  assert.equal(gear.countsView.medkit, gearCatalog.medkit.max);
  assert.equal(gear.useSupply('medkit'), true);
  assert.equal(health, 70);
  assert.equal(gear.countsView.medkit, gearCatalog.medkit.max - 1);
  assert.equal(gear.useSupply('repair'), true);
  assert.equal(damage, 25);
  assert.equal(gear.countsView.repair, gearCatalog.repair.max - 1);
  health = 100;
  damage = 0;
  assert.equal(gear.useSupply('medkit'), false);
  assert.equal(gear.useSupply('repair'), false);
  assert.equal(gear.countsView.medkit, gearCatalog.medkit.max - 1);
  assert.equal(gear.countsView.repair, gearCatalog.repair.max - 1);
});

test('the Fresh Paint circuit consumes props, pays out, and grants a first-clear kit', () => {
  let cash = 0;
  const results = [];
  const gear = new ArcadeGear(null, {storage: memory(), cash: delta => { cash += delta; }, result: (title, body, success) => results.push({title, body, success})});
  gear.interact(gearStations.tagger);
  gear.interact(gearStations.pulse);
  const start = gear.interact(practiceStation);
  assert.equal(start.kind, 'start');
  assert.equal(gear.snapshot().practice.active, true);

  for (let i = 0; i < practiceTargets.length; i++) {
    const action = gear.interact(practiceTargets[i]);
    assert.equal(action.kind, 'tag', `board ${i} should be tagged`);
    if (i < practiceTargets.length - 1) assert.equal(gear.snapshot().practice.tagged, i + 1);
  }

  assert.equal(cash, 4 * 15 + 20 + 45);
  assert.equal(gear.snapshot().practice.active, false);
  assert.equal(gear.snapshot().practice.cleared, true);
  assert.equal(gear.snapshot().practice.best, 5);
  assert.equal(gear.countsView.tagger, 0);
  assert.equal(gear.countsView.pulse, 2);
  assert.equal(gear.countsView.repair, 1);
  assert.equal(results.length, 1);
  assert.equal(results[0].success, true);
});

test('the signal pulse pings only practice boards and can clear the course', () => {
  const gear = new ArcadeGear(null, {storage: memory()});
  gear.interact(gearStations.pulse);
  assert.equal(gear.usePulse().kind, 'idle');
  assert.equal(gear.countsView.pulse, gearCatalog.pulse.max);
  assert.equal(gear.interact(practiceStation).kind, 'start');
  const first = gear.usePulse();
  assert.equal(first.kind, 'pulse');
  assert.equal(first.scored, 2);
  assert.equal(gear.countsView.pulse, gearCatalog.pulse.max - 1);
  gear.usePulse();
  const last = gear.usePulse();
  assert.equal(last.kind, 'pulse');
  assert.equal(last.scored, 1);
  assert.equal(gear.snapshot().practice.cleared, true);
  assert.equal(gear.countsView.pulse, 0);
});

test('the practice clock ends a stalled run without a clear bonus', () => {
  let cash = 0;
  const results = [];
  const gear = new ArcadeGear(null, {storage: memory(), cash: delta => { cash += delta; }, result: (title, body, success) => results.push({success})});
  gear.interact(gearStations.tagger);
  gear.startPractice();
  gear.interact(practiceTargets[0]);
  gear.update(46);
  assert.equal(gear.snapshot().practice.active, false);
  assert.equal(gear.snapshot().practice.cleared, false);
  assert.equal(cash, 0);
  assert.equal(results[0].success, false);
  assert.match(gear.practiceCue(), /best 1\/5/);
});

test('aborting or leaving a run never pays out', () => {
  let cash = 0;
  const gear = new ArcadeGear(null, {storage: memory(), cash: delta => { cash += delta; }});
  gear.interact(gearStations.tagger);
  gear.interact(practiceStation);
  gear.interact(practiceTargets[0]);
  gear.interact(practiceTargets[1]);
  const abandoned = gear.abandonPractice();
  assert.equal(abandoned.kind, 'leave');
  assert.equal(cash, 0);
  assert.equal(gear.countsView.repair, 0);
  assert.equal(gear.snapshot().practice.best, 2);
  assert.equal(gear.snapshot().practice.cleared, false);
  assert.equal(gear.interact(practiceStation).kind, 'start');
  gear.interact(practiceTargets[0]);
  assert.equal(gear.leavePractice().kind, 'leave');
  assert.equal(cash, 0);
});

test('resetForNewGame returns arcade gear to a clean optional state', () => {
  const storage = memory();
  const gear = new ArcadeGear(null, {storage});
  gear.interact(gearStations.tagger);
  gear.interact(gearStations.medkit);
  gear.interact(practiceStation);
  gear.interact(practiceTargets[0]);
  gear.abandonPractice();
  assert.equal(gear.snapshot().practice.best, 1);
  gear.resetForNewGame();
  assert.deepEqual(gear.countsView, {tagger: 0, pulse: 0, medkit: 0, repair: 0});
  assert.equal(gear.snapshot().practice.best, 0);
  assert.equal(gear.snapshot().practice.cleared, false);
  assert.equal(gear.snapshot().practice.active, false);
  const reloaded = new ArcadeGear(null, {storage});
  assert.deepEqual(reloaded.countsView, {tagger: 0, pulse: 0, medkit: 0, repair: 0});
  assert.equal(reloaded.snapshot().practice.best, 0);
});

test('fixtures sit on a measured clear corner outside the central plaza', () => {
  const points = [...Object.values(gearStations), practiceStation, ...practiceTargets];
  assert.equal(gearSite.x, -78);
  assert.equal(gearSite.z, 6);
  for (const point of points) {
    assert.equal(buildingNear(point.x, point.z, 1.2), false, `fixture at ${point.x},${point.z} overlaps a building`);
    assert.ok(roadDistance(point.x, point.z) > 3.5, `fixture at ${point.x},${point.z} sits in a traffic lane`);
    assert.ok(Math.abs(point.x) > 42 || Math.abs(point.z) > 42, `fixture at ${point.x},${point.z} is inside the formal plaza`);
  }
  assert.equal(new Set(points.map(point => `${point.x}:${point.z}`)).size, points.length);
});

test('gear models are original primitive assemblies with finite bounds', () => {
  for (const kind of Object.keys(gearCatalog)) {
    const model = createGearModel(kind);
    const meshes = [];
    model.traverse(object => { if (object.isMesh) meshes.push(object); });
    assert.ok(meshes.length >= 3, `${kind} should be assembled from several parts`);
    const bounds = new THREE.Box3().setFromObject(model);
    assert.ok(Number.isFinite(bounds.min.x) && Number.isFinite(bounds.max.y) && bounds.max.y > 0.2, `${kind} has usable bounds`);
  }
  const board = createPracticeBoard(2);
  assert.ok(board.userData.board && board.userData.splat);
  let boardMeshes = 0;
  board.traverse(object => { if (object.isMesh) boardMeshes++; });
  assert.ok(boardMeshes >= 6);
});
