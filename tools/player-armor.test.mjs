import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { Player } from './src/entities/player';
      export { readSave, saveGame } from './src/systems/save';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { Player, readSave, saveGame } = await import(
  'data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64')
);

test('armor absorbs damage before health without absorbing more than it contains', () => {
  const player = new Player();
  assert.equal(player.armor, 0);
  player.setArmor(25);
  player.applyDamage(9.5);
  assert.equal(player.armor, 15.5);
  assert.equal(player.health, 100);
  player.applyDamage(20);
  assert.equal(player.armor, 0);
  assert.equal(player.health, 95.5);
  player.applyDamage(110);
  assert.equal(player.health, 0);
});

test('new sessions clear armor and invalid damage cannot change either meter', () => {
  const player = new Player();
  player.setArmor(150);
  assert.equal(player.armor, 100);
  for (const amount of [-1, 0, NaN, Infinity]) player.applyDamage(amount);
  assert.equal(player.armor, 100);
  assert.equal(player.health, 100);
  player.setArmor(-10);
  assert.equal(player.armor, 0);
  player.setArmor(70);
  player.reset();
  assert.equal(player.armor, 0);
  assert.equal(player.health, 100);
});

test('armor round-trips in v1 saves while older saves start with an empty meter', t => {
  const contents = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => contents.get(key) ?? null, setItem: (key, value) => contents.set(key, value) },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const fixture = {
    version: 1, x: 7, z: 33, yaw: 0, cash: 225, health: 60, hour: 14,
    stars: 0, activities: {}, vehicle: null,
  };
  assert.equal(saveGame({ ...fixture, armor: 42.5 }), true);
  assert.deepEqual(readSave(), { ...fixture, armor: 42.5 });
  assert.equal(saveGame({ ...fixture, armor: 170 }), true);
  assert.equal(readSave().armor, 100);
  assert.equal(saveGame({ ...fixture, armor: -5 }), true);
  assert.equal(readSave().armor, 0);
  assert.equal(saveGame({ ...fixture, armor: '99' }), true);
  assert.deepEqual(readSave(), fixture);
  assert.equal(saveGame(fixture), true);
  const legacy = readSave();
  assert.deepEqual(legacy, fixture);
  const player = new Player();
  player.setArmor(50);
  player.setArmor(legacy.armor);
  assert.equal(player.armor, 0);
});
