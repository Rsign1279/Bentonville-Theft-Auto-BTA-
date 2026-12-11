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

// Round three (plan section 3.1): world budget, world modules and runtime solids.
const {realismBudget: budgetFor, noWorld} =
  await import('data:text/javascript;base64,' + Buffer.from(graphicsModule.contents).toString('base64'))

test('the world budget is zero on Low, software and legacy, and matches the plan table above', () => {
  for (const [preset, software, legacy] of [['low', false, false], ['high', true, false], ['ultra', false, true]]) {
    const world = budgetFor(preset, software, legacy).world
    assert.equal(world, noWorld)
    for (const [key, value] of Object.entries(world)) assert.ok(value === 0 || value === false, `${key} on ${preset}`)
  }
  const expect = {
    medium: {cardTrees: 24, cardRange: 60, impostorRange: 250, standTrees: 600, lightPoles: 24, lightPools: 12, headlightSpills: 0,
      places: 1, placesAtlas: 1024, parkedCars: 6, parkedRange: 60, riders: 3, crowd: 7, roadDecalRange: 45, ambience: true},
    high: {cardTrees: 90, cardRange: 110, impostorRange: 265, standTrees: 1500, lightPoles: 48, lightPools: 24, headlightSpills: 4,
      places: 2, placesAtlas: 2048, parkedCars: 12, parkedRange: 90, riders: 6, crowd: 10, roadDecalRange: 90, ambience: true},
    ultra: {cardTrees: 160, cardRange: 150, impostorRange: 385, standTrees: 2500, lightPoles: 80, lightPools: 40, headlightSpills: 8,
      places: 3, placesAtlas: 2048, parkedCars: 20, parkedRange: 120, riders: 9, crowd: 14, roadDecalRange: 120, ambience: true},
  }
  for (const [preset, world] of Object.entries(expect)) {
    const budget = budgetFor(preset, false, false)
    assert.deepEqual({...budget.world}, world, preset)
    assert.ok(Object.isFrozen(budget.world), `${preset} world budget is frozen`)
    assert.ok(budget.world.impostorRange >= budget.world.cardRange)
  }
})

const worldModules = [
  ['canopy', 'canopy', 'createCanopy'], ['nightLights', 'nightlights', 'createNightLights'], ['places', 'places', 'createPlaces'],
  ['streetLife', 'streetlife', 'createStreetLife'], ['ambience', 'ambience', 'createAmbience'],
]

test('world modules load lazily at tier 1 and up, and the verify API exposes them', () => {
  const game = source('src/game.ts')
  for (const [name, dir, factory] of worldModules) {
    assert.ok(game.includes(`worldSystem('${name}',()=>import('./${dir}').then(m=>m.${factory}))`), `${name} is imported lazily`)
    assert.doesNotMatch(game, new RegExp(`from '\\./${dir}'`), `${dir} is not imported statically`)
  }
  assert.match(game, /needed:b=>b\.tier>0/)
  assert.match(game, /now-system\.idleSince>30000/, 'unused systems are disposed after 30 s')
  assert.ok(game.indexOf('updateWorldModules(dt,renderTime,outdoor)') < game.indexOf('models.begin('), 'world modules update before the actor batches')
  assert.match(game, /if\(realism\.tier===0\|\|!worldModules\.size\)return;/, 'nothing runs on Low')
  assert.match(game, /worldStats,worldModule:\(name:WorldModuleName\)=>worldModules\.get\(name\)/)
  assert.match(game, /city\.update\([^)]*,realism\.tier\);/, 'the city takes the tree tier')
})

test('each world module exports its factory with the WorldModule signature', () => {
  // Packages A-D fill these files in; the signature is the seam game.ts relies on.
  for (const [name, dir, factory] of worldModules) {
    assert.match(source(`src/${dir}/index.ts`), new RegExp(`export function ${factory}\\(context:WorldContext\\):WorldModule`), name)
  }
})

test('runtime solids join the walker and vehicle worlds and leave both on remove', async t => {
  const {outputFiles: [bundle]} = await build({
    stdin: {
      contents: `export {RemasterVehiclePhysics} from './src/entities/remasterVehiclePhysics'
        export {Vehicle} from './src/entities/vehicle'
        export {WorldMotion} from './src/world/worldMotion'
        export {SolidWorld} from './src/world/solidWorld'`,
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false,
  })
  const {RemasterVehiclePhysics, Vehicle, WorldMotion, SolidWorld} =
    await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
  const solids = new SolidWorld()
  // Added before the physics boots: replayed on attach.
  const early = solids.addRuntime('box', 0, 1.5, 22, 8, 3, .4, 0)
  assert.equal(solids.addRuntime('box', 0, 1, 0, 0, 2, 1).remove(), undefined, 'a zero-size solid is ignored')
  assert.equal(solids.runtimeCount, 1)
  const rig = await RemasterVehiclePhysics.boot({obstacles: [], solidWorld: solids})
  t.after(() => rig.dispose())
  const motion = new WorldMotion(rig.queryWorld)
  const car = new Vehicle(0).place('Patrol', 0, 0, 0)
  assert.ok(rig.mount(car))
  const step = 1 / 60, idle = {throttle: 0, brake: 0, steer: 0, handbrake: false}, drive = {...idle, throttle: 1}
  rig.step(step, idle)
  assert.ok(motion.sightBlocked(0, 1.4, 15, 0, 1.4, 25), 'the early solid blocks sight')
  const walker = motion.moveActor(0, 0, 18, 0, 0, 26)
  assert.ok(walker.z < 21.9, `a walker stops at the early solid, reached ${walker.z}`)
  const post = solids.addRuntime('cylinder', 0, 2, 9, .3, 4, .3, 0)
  rig.step(step, idle)
  assert.ok(motion.sightBlocked(-.5, 1.4, 9, .5, 1.4, 9), 'a solid added after boot blocks sight')
  post.remove(); post.remove()
  rig.step(step, idle)
  assert.equal(motion.sightBlocked(-.5, 1.4, 9, .5, 1.4, 9), false, 'removed from the query world')
  let impact = 0
  for (let frame = 0; frame < 360 && impact === 0; frame++) impact = rig.step(step, drive).wall
  assert.ok(car.z > 14 && car.z < 21 && impact > 3, `the car stops at the early solid: z ${car.z}, impact ${impact}`)
  early.remove()
  assert.equal(solids.runtimeCount, 0)
  rig.step(step, idle)
  for (let frame = 0; frame < 240 && car.z < 30; frame++) rig.step(step, drive)
  assert.ok(car.z >= 30, `the removed solid no longer stops the car, reached ${car.z}`)
})

test('city tree sites, the rider hook and the audio output are exposed read-only', () => {
  const city = source('src/world/city.ts')
  assert.match(city, /treeSites\(\):readonly TreeSite\[\]\{return this\.trees\}/)
  assert.match(city, /update\([^)]*treeTier:0\|1\|2\|3=0\)\{\s*const refineExterior=treeTier>=3&&reach>1/)
  assert.equal((city.match(/this\.treeSite\(/g) ?? []).length, 7, 'every tree call site records a tree')
  const hooks = source('src/core/realismHooks.ts')
  assert.match(hooks, /drawRider\?\(key:ActorKey,pose:RiderPose,anchors:RiderAnchors\):boolean;/)
  assert.match(hooks, /export interface WorldModule \{/)
  assert.match(hooks, /addSolid\(spec:SolidSpec\):SolidHandle;/)
  assert.match(source('src/systems/audio.ts'), /output\(\): \{ context: AudioContext; master: GainNode \} \| null/)
})
