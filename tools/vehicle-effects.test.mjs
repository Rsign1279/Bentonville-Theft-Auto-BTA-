import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `export {VehicleEffects} from './src/systems/vehicleEffects';
      export {Color, Scene} from 'three';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', write: false,
});
const {VehicleEffects, Color, Scene} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

const car = over => ({kind: 'Courier', x: 0, z: 0, yaw: 0, vx: 0, vz: 0, bodyHeight: 0, damage: 0,
  occupied: true, traffic: false, scooter: false, airborne: false, reverseDrive: false, ...over});
const idle = {throttle: 0, brake: 0, handbrake: false};

test('low and software tiers create no particle system', () => {
  const scene = new Scene(), effects = new VehicleEffects(scene);
  effects.setTier(0);
  effects.vehicle(car({vx: 12}), 1 / 60, 0, idle);
  effects.crash(car(), 20);
  assert.equal(scene.children.length, 0);
  assert.equal(effects.active, false);
});

test('one bounded draw call that switches itself off once every particle has died', () => {
  const scene = new Scene(), effects = new VehicleEffects(scene), light = new Color(1, 1, 1);
  effects.setTier(1);
  effects.update(0, light);
  assert.equal(scene.children.length, 1);
  assert.equal(effects.mesh.visible, false);
  for (let i = 0; i < 40; i++) effects.crash(car(), 25 + i * 40);
  effects.update(.05, light);
  assert.equal(effects.mesh.visible, true);
  assert.equal(effects.mesh.geometry.instanceCount, 384);
  effects.update(30, light);
  assert.equal(effects.mesh.visible, false);
  effects.setTier(0);
  assert.equal(scene.children.length, 0);
});

test('tire smoke needs slip, and the simulation is only read', () => {
  const births = vehicle => {
    const effects = new VehicleEffects(new Scene());
    effects.setTier(2);
    for (let i = 0; i < 60; i++) effects.vehicle(vehicle, 1 / 60, 0);
    effects.update(1, new Color());
    return effects.mesh.geometry.instanceCount;
  };
  const straight = car({vz: 20, occupied: false}), sliding = car({vx: 9, vz: 14, occupied: false});
  const before = JSON.stringify(sliding);
  assert.equal(births(straight), 0);
  assert.ok(births(sliding) > 20);
  assert.equal(JSON.stringify(sliding), before);
});

test('wet roads throw spray and lifting off at speed backfires once', () => {
  const effects = new VehicleEffects(new Scene());
  effects.setTier(2);
  const count = () => { effects.update(1, new Color()); return effects.mesh.geometry.instanceCount; };
  const passing = car({vz: 22, occupied: false});
  for (let i = 0; i < 30; i++) effects.vehicle(passing, 1 / 60, 1);
  const sprayed = count();
  assert.ok(sprayed > 5);
  const fast = car({vz: 22});
  effects.vehicle(fast, 1 / 60, 0, {throttle: 1, brake: 0, handbrake: false});
  const before = count();
  effects.vehicle(fast, 1 / 60, 0, idle);
  assert.equal(count() - before, 15);
  effects.vehicle(fast, 1 / 60, 0, {throttle: 1, brake: 0, handbrake: false});
  effects.vehicle(fast, 1 / 60, 0, idle);
  assert.ok(count() - before < 20);
});
