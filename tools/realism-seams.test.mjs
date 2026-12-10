import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const {outputFiles: [graphicsModule]} = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/graphics.ts', import.meta.url))],
  format: 'esm', write: false,
});
const {realismBudget, noRealism} =
  await import('data:text/javascript;base64,' + Buffer.from(graphicsModule.contents).toString('base64'));

test('Low, software and the legacy quality query get no realism budget', () => {
  for (const preset of ['low', 'medium', 'high', 'ultra']) {
    assert.equal(realismBudget(preset, true, false), noRealism, `${preset} on software`);
    assert.equal(realismBudget(preset, false, true), noRealism, `${preset} from ?quality=`);
  }
  assert.equal(realismBudget('low', false, false), noRealism);
  assert.equal(noRealism.tier, 0);
  assert.equal(noRealism.characters.slots + noRealism.vehicles.lod0 + noRealism.vehicles.lod1 + noRealism.probe.size, 0);
  assert.equal(noRealism.water, 0);
  assert.equal(noRealism.downloadBytes, 0);
});

test('Medium, High and Ultra budgets meet the plan floors', () => {
  const medium = realismBudget('medium', false, false), high = realismBudget('high', false, false), ultra = realismBudget('ultra', false, false);
  assert.deepEqual([medium.tier, high.tier, ultra.tier], [1, 2, 3]);
  assert.ok(medium.characters.slots >= 6 && high.characters.slots >= 12 && ultra.characters.slots >= 18);
  assert.equal(medium.characters.lod0, 0);
  assert.ok(high.characters.lod0 >= 3 && ultra.characters.lod0 >= 5);
  for (const budget of [medium, high, ultra]) assert.equal(budget.characters.bones, 23);
  assert.deepEqual([medium.characters.ragdolls, high.characters.ragdolls, ultra.characters.ragdolls], [1, 2, 3]);
  assert.equal(medium.vehicles.lod0, 0);
  assert.ok(medium.vehicles.lod1 >= 8 && high.vehicles.lod1 >= 14 && ultra.vehicles.lod1 >= 20);
  assert.equal(medium.probe.size, 0);
  assert.ok(high.probe.size >= 96 && ultra.probe.size >= 128);
  assert.deepEqual([medium.water, high.water, ultra.water], [1, 2, 3]);
  assert.ok(medium.downloadBytes <= 1.3e6);
  assert.equal(ultra.characters.castShadows, true);
  assert.equal(high.characters.castShadows, false);
});

test('realism modules load lazily and the hooks wrap the actor batches', () => {
  const game = source('src/game.ts');
  for (const module of ['./characters', './vehicles', './core/localProbe']) {
    assert.match(game, new RegExp(`import\\('${module.replace(/[./]/g, c => `\\${c}`)}'\\)`), `${module} is imported lazily`);
    assert.doesNotMatch(game, new RegExp(`from '${module.replace(/[./]/g, c => `\\${c}`)}'`), `${module} is not imported statically`);
  }
  assert.match(game, /p\.stun=3;roadIncident\('disturbance'\);impactCues\.pedHit\(p,v\);/);
  assert.match(game, /impactCues\.playerHit\(v\)/);
  assert.match(game, /input\.pad\.impact\(strength,reason\);impactCues\.crash\(strength,reason\);/);
  const begin = game.indexOf('models.begin('), skinnedBegin = game.indexOf('models.skinned?.begin(');
  const skinnedFinish = game.indexOf('models.skinned?.finish()'), finish = game.indexOf('models.finish()');
  assert.ok(begin > 0 && skinnedBegin > begin, 'skinned characters begin after the batches');
  assert.ok(skinnedFinish > skinnedBegin && finish > skinnedFinish, 'skinned characters finish before the batches');
  assert.ok(game.indexOf('localProbe.update(') > finish, 'the probe renders after the actor batches are final');
  for (const hook of ['setWet', 'realism:realismProof', 'hit:stageVehicleHit']) assert.ok(game.includes(hook), hook);
});

test('stubs export the factories later packages fill in', () => {
  assert.match(source('src/characters/index.ts'), /export function createSkinnedActors\(context:SkinnedActorsContext\):SkinnedActorsHook/);
  assert.match(source('src/vehicles/index.ts'), /export function createVehicleBodies\(context:VehicleBodiesContext\):VehicleBodiesHook/);
  assert.match(source('src/core/localProbe.ts'), /export function createLocalProbe\(context:LocalProbeContext\):LocalProbeHook/);
  assert.match(source('src/systems/impactCues.ts'), /export class ImpactCues implements ImpactCuesHook/);
  const ped = source('src/entities/ped.ts');
  assert.match(ped, /if\(m\.skinned\?\.drawPed\(this,pose\)\)\{/);
  assert.match(ped, /key\?:number\|string/);
});
