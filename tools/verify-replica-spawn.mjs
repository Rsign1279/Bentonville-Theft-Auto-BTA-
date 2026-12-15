#!/usr/bin/env node
/**
 * Browser verifier for replica spawn camera clearance (pass 10). For every way the player can be (re)placed in the
 * replica - new game, knockout respawn, arrest respawn, each alternate walking start, every detour mission start,
 * every activity start - it records the placed chase camera's clearance against building collision (near-plane /
 * frustum rays) and saves a screenshot. Each case is also run through the OLD unadjusted placement (`replicaTravel`)
 * so the report shows before/after. This also reloads an outdoor save and runs a real host and invite join
 * against the local Worker. ONLINE_WEB_URL can select an existing build made with
 * VITE_ONLINE_URL=http://127.0.0.1:$ONLINE_PORT. Otherwise the lobby uses the local Vite server.
 *
 *   VERCEL=1 npm run build && npx vite preview --port 4641 &
 *   VERIFY_URL=http://127.0.0.1:4641 node tools/verify-replica-spawn.mjs
 *   env: SPAWN_OUT (screenshots, default gallery/spawn-pass-10), SPAWN_JSON (results file), SPAWN_SKIP_ONLINE=1
 */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {launch, url} from './browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(process.env.SPAWN_OUT || 'gallery/spawn-pass-10');
await mkdir(out, {recursive: true});
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {REPLICA_DETOUR_MAP} from './src/world/replicaAnchors';
      export {DETOUR_MISSIONS,DETOUR_STORIES} from './src/systems/detour/missions';
      export {DETOUR_STORY_IDS} from './src/systems/detour/storyCatalog';
      export {replicaContracts} from './src/world/replicaContracts';`,
    resolveDir: root,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const M = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));
const {REPLICA_DETOUR_MAP: map, DETOUR_MISSIONS, DETOUR_STORIES, DETOUR_STORY_IDS} = M;
const missions = [...DETOUR_MISSIONS.map((mission, index) => ({id: mission.id, mission})),
  ...DETOUR_STORY_IDS.filter(id => id !== 'detour').map(story => ({id: DETOUR_STORIES[story][0].id, mission: DETOUR_STORIES[story][0]}))];
const dispatch = M.replicaContracts(() => 0).starts;

const results = [];
let checks = 0;
const ok = (cond, message) => { assert.ok(cond, message); checks++; console.log('PASS', message); };
const fmt = m => `eye wall ${m.eyeMargin.toFixed(1)} m, nearest ${m.nearest.toFixed(1)} m, median ${m.median.toFixed(0)} m, near-wall rays ${(m.wallFraction * 100).toFixed(0)}%, boom ${m.boom.toFixed(1)} m, supported ${m.supported}`;

async function settle(page, frames = 14) {
  const start = (await page.evaluate(() => window.__game.debug())).frames;
  await page.waitForFunction(f => window.__game.debug().frames >= f && !window.__game.replicaProof()?.streaming, start + frames, {timeout: 120_000});
}
async function measure(page, name, shot, label = 'after') {
  await settle(page);
  const m = await page.evaluate(() => window.__game.spawnProof.camera());
  if (shot) await page.screenshot({path: resolve(out, `${name}${label === 'before' ? '-before' : ''}.jpg`), type: 'jpeg', quality: 80});
  return m;
}

async function openSingle(browser, campaign = false) {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.setDefaultTimeout(120_000);
  const entry = new URL('/?map=replica&verify&quality=low', url);
  if (campaign) entry.searchParams.set('storyStart','');
  await page.goto(entry.href, {waitUntil: 'domcontentloaded'});
  return {page, errors};
}

const browser = await launch(process.env.VERIFY_RENDERER || 'swiftshader');
try {
  const {page, errors} = await openSingle(browser);
  await page.locator('[data-action=new]').click();
  await page.waitForFunction(() => window.__game?.debug().screen === 'playing');
  await page.addStyleTag({content: 'body :not(#world){visibility:hidden!important} #world{visibility:visible!important}'});
  await page.evaluate(() => window.__game.setHour(15.4));

  const record = (name, group, before, after, extra = {}) => {
    results.push({name, group, before, after, ...extra});
    console.log(`${name}: ${before ? `before ${fmt(before)} -> ` : ''}after ${fmt(after)}`);
  };
  const expectClear = (name, m) => ok(m.ok && m.boom >= 2.8 && !m.inRoom && m.supported,
    `${name}: camera is clear (${fmt(m)})`);

  // 1. New game (the spawn the player sees every time). Raw manifest pose through the old placement for the before row.
  const spawn = await page.evaluate(() => ({raw: window.__game.spawnProof.raw(), clear: window.__game.spawnProof.clear()}));
  ok(spawn.clear, 'The clearance search ran during the new game start');
  const newGame = await measure(page, 'new-game', true);
  await page.evaluate(({x, z, yaw}) => window.__game.replicaTravel(x, z, yaw), spawn.raw);
  const newBefore = await measure(page, 'new-game', true, 'before');
  record('new-game', 'spawn', newBefore, newGame, {spawn});
  expectClear('new game', newGame);
  ok(Math.hypot(spawn.clear.x - spawn.raw.x, spawn.clear.z - spawn.raw.z) <= 20, `The new-game spawn stays within 20 m of the manifest spawn (${Math.hypot(spawn.clear.x - spawn.raw.x, spawn.clear.z - spawn.raw.z).toFixed(1)} m)`);
  // The old placement against the same collision world, for the before/after comparison.
  console.log('manifest spawn through the old placement:', fmt(newBefore), 'ok=' + newBefore.ok);

  // A save from the old camera pose is valid for the walker but leaves the lens inside the wall.
  await page.evaluate(() => window.__game.save());
  const carriedSave = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.startsWith('ozark-after-hours.slot.1.replica.'));
    return {key, text: localStorage.getItem(key)};
  });
  const carriedData = JSON.parse(carriedSave.text);
  // Grade legacy fixtures only after pagehide has saved the actual outgoing session.
  await page.addInitScript(key => {
    const fixture = sessionStorage.getItem('replica-spawn-fixture');
    if (fixture) {
      localStorage.setItem(key,fixture);
      sessionStorage.removeItem('replica-spawn-fixture');
    }
  },carriedSave.key);
  ok(!newBefore.ok && carriedData.vehicle === null, 'The retained save starts on foot with a blocked camera');
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.locator('[data-action=continue]').click();
  await page.waitForFunction(() => window.__game.debug().screen === 'playing');
  await page.addStyleTag({content: 'body :not(#world){visibility:hidden!important} #world{visibility:visible!important}'});
  const restored = await measure(page, 'save-load', true);
  record('save-load', 'save-load', newBefore, restored);
  expectClear('saved outdoor position', restored);
  const besideSave = pose => Math.hypot(pose.player.x - carriedData.x,pose.player.z - carriedData.z) <= 6.1
    && Math.abs(pose.ground-carriedData.floor) <= .65;
  ok(besideSave(restored), 'Continue stays in the saved area and on the saved floor');
  const restoredState = await page.evaluate(() => window.__game.debug());
  ok(restoredState.cash === carriedData.cash && restoredState.health === carriedData.health, 'Continue retains saved cash and health');

  // 2/3. Respawns. Health is restored by respawn itself; dismissing the outcome returns to play.
  for (const [reason, name] of [['Wasted', 'respawn-knockout'], ['Busted', 'respawn-arrest']]) {
    await page.evaluate(() => window.__game.travel(1300, -40));
    await page.evaluate(r => window.__game.spawnProof.respawn(r), reason);
    await page.waitForFunction(() => { const d = window.__game.debug(); return d.modal === 'outcome' && Math.hypot(d.x - 1300, d.z + 40) > 200; });
    await page.evaluate(() => window.__game.spawnProof.dismiss());
    await page.waitForFunction(() => window.__game.debug().screen === 'playing');
    const after = await measure(page, name, true);
    const where = await page.evaluate(() => { const d = window.__game.debug(); return {x: d.x, z: d.z}; });
    record(name, 'respawn', null, after, {where});
    expectClear(name, after);
    ok(reason === 'Wasted' ? Math.hypot(where.x - spawn.clear.x, where.z - spawn.clear.z) < 2 : Math.hypot(where.x - 430.99, where.z + 670.03) < 25,
      `${name}: placed at ${reason === 'Wasted' ? 'the clear spawn' : 'the patrol station'} (${where.x.toFixed(1)}, ${where.z.toFixed(1)})`);
  }

  // 4. Alternate walking starts from the manifest (the spawn list the loader falls back through).
  const manifest = await page.evaluate(async () => (await fetch('/replica/v1/manifest.json')).json());
  for (const s of manifest.spawns.filter(s => s.kind === 'walk')) {
    const name = `walk-start-${s.id}`;
    await page.evaluate(({x, z, yaw}) => window.__game.replicaTravel(x, z, yaw), {x: s.at[0], z: s.at[1], yaw: s.yaw});
    const before = await measure(page, name, false, 'before');
    await page.evaluate(({x, z, yaw}) => window.__game.spawnProof.teleport(x, z, yaw), {x: s.at[0], z: s.at[1], yaw: s.yaw});
    await settle(page, 6);
    await page.waitForFunction(() => window.__game.replicaProof()?.resident.some(t => t.colliders));
    const after = await measure(page, name, true);
    record(name, 'walk-start', before, after);
    expectClear(name, after);
  }

  // Two surveyed starts have a valid floor but the Courier's chassis overlaps a slope. Check older raw saves
  // relocate locally on the same deck, then create and reload a real save from each settled vehicle.
  for (const s of manifest.spawns.filter(s => s.kind === 'drive')) {
    const name = `drive-start-${s.id}`;
    const pose = {x:s.at[0], z:s.at[1], yaw:s.yaw, floor:s.y};
    await page.evaluate(({x,z,yaw}) => window.__game.replicaTravel(x,z,yaw),pose);
    const rawParkable = await page.evaluate(({x,z,yaw,floor}) => window.__game.spawnProof.canPark(x,z,yaw,floor),pose);
    ok(rawParkable === (s.id === 'central'), `${name}: classified surveyed chassis clearance (${rawParkable ? 'clear' : 'overlaps slope'})`);
    const rawSave = {...carriedData,...pose,vehicle:{kind:'Courier',color:0x365563,damage:6,odometer:12}};
    await page.evaluate(save => sessionStorage.setItem('replica-spawn-fixture',JSON.stringify(save)),rawSave);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-action=continue]').click();
    await page.waitForFunction(() => window.__game.debug().screen === 'playing');
    const after = await measure(page,name,true);
    record(name,'drive-start',null,after,{pose,rawParkable});
    expectClear(name,after);
    const restored = await page.evaluate(() => window.__game.debug());
    const moved = Math.hypot(restored.x-pose.x,restored.z-pose.z);
    ok(restored.vehicle === 'Courier' && moved < (rawParkable ? .65 : 6.4) && Math.abs(after.ground-pose.floor) < .65
      && Math.cos(restored.yaw-pose.yaw) > .98,
    `${name}: Continue preserves the vehicle, heading and deck (${restored.vehicle || 'on foot'}, ${moved.toFixed(2)} m move, floor ${after.ground?.toFixed(2)})`);
    const settled = await page.evaluate(key => {
      window.__game.save();
      return JSON.parse(localStorage.getItem(key));
    },carriedSave.key);
    ok(settled.vehicle?.kind === 'Courier' && Math.abs(settled.floor-after.ground)<.12
      && Math.abs(after.bodyHeight-settled.floor)<.8, `${name}: live save records actual vehicle support`);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-action=continue]').click();
    await page.waitForFunction(() => window.__game.debug().screen === 'playing');
    const reloaded = await measure(page,`${name}-settled`,false);
    expectClear(`${name} settled save`,reloaded);
    ok(Math.hypot(reloaded.player.x-settled.x,reloaded.player.z-settled.z)<.65
      && Math.abs(reloaded.ground-settled.floor)<.12 && Math.cos(reloaded.player.yaw-settled.yaw)>.98,
    `${name}: a real legal save stays in place on the same deck`);
  }

  // 5. Detour missions: the lead is placed at the mission start (the campaign's teleport event goes through detourGame.place).
  for (const {id, mission} of missions) {
    const place = map.places[mission.startAt ?? mission.steps[0].place];
    const pose = {x: place.x, z: place.z, yaw: place.yaw ?? 0};
    await page.evaluate(({x, z, yaw}) => window.__game.replicaTravel(x, z, yaw), pose);
    const before = await measure(page, `mission-${id}`, false, 'before');
    await page.evaluate(p => window.__game.spawnProof.place(p), pose);
    await settle(page, 6);
    const after = await measure(page, `mission-${id}`, true);
    record(`mission-${id}`, 'mission-start', before, after, {pose});
    expectClear(`mission ${id}`, after);
  }

  // 6. Activity starts (delivery, race, heist) and retries go through api.teleport.
  for (const [kind, p] of Object.entries(dispatch)) {
    const yaw = kind === 'delivery' ? Math.PI / 2 : Math.PI;
    await page.evaluate(({x, z, yaw}) => window.__game.replicaTravel(x, z, yaw), {x: p.x, z: p.z, yaw});
    const before = await measure(page, `activity-${kind}`, false, 'before');
    await page.evaluate(({x, z, yaw}) => window.__game.spawnProof.teleport(x, z, yaw), {x: p.x, z: p.z, yaw});
    await settle(page, 6);
    const after = await measure(page, `activity-${kind}`, true);
    record(`activity-${kind}`, 'activity-start', before, after);
    expectClear(`activity ${kind}`, after);
  }
  // A cold save points into a resident lake tile, but the full local collision search is underwater.
  const oldLakeSave = {...carriedData,x:-266,z:1325,floor:35.2};
  await page.evaluate(save => sessionStorage.setItem('replica-spawn-fixture',JSON.stringify(save)),oldLakeSave);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('[data-action=continue]').click();
  await page.waitForFunction(() => window.__game.debug().screen === 'playing');
  const lakeRecovery = await measure(page,'save-load-lake-recovery',true);
  record('save-load-lake-recovery','save-load',null,lakeRecovery);
  expectClear('unstandable lake save recovery',lakeRecovery);
  ok(Math.hypot(lakeRecovery.player.x-spawn.clear.x,lakeRecovery.player.z-spawn.clear.z)<2,
    'The cold lake save recovers at the streamed clear Square spawn');
  ok(!errors.length, `No page errors (${errors.length})`);
  await page.close();

  // 7. Exercise the same opening flow as a normal new game, including the first playable campaign camera.
  const campaign = await openSingle(browser,true);
  await campaign.page.locator('[data-action=new]').click();
  await campaign.page.getByRole('button',{name:'Skip intro',exact:true}).click();
  await campaign.page.waitForFunction(() => window.__game.debug().screen === 'playing'
    && /Last Pickup|Borrow the van|Torres Repair/.test(document.querySelector('[data-ui=objective]')?.textContent ?? ''));
  const firstPlayable = await measure(campaign.page,'campaign-opening',true);
  record('campaign-opening','mission-start',null,firstPlayable);
  expectClear('first playable campaign camera',firstPlayable);
  ok(!campaign.errors.length,`No campaign page errors (${campaign.errors.length})`);
  await campaign.page.close();

  // 8. Online join: a fresh host and a guest with the wall-adjacent save start in the replica.
  if (process.env.SPAWN_SKIP_ONLINE !== '1') {
    const {openReplicaLobby} = await import('./replica-online-harness.mjs');
    const lobby = await openReplicaLobby({
      prepareGuest: guest => guest.evaluate(({key,text}) => localStorage.setItem(key,text), carriedSave),
    });
    try {
      for (const [who, p] of [['host', lobby.host], ['guest', lobby.guest]]) {
        await p.addStyleTag({content: 'body :not(#world){visibility:hidden!important} #world{visibility:visible!important}'});
        const after = await measure(p, `online-${who}`, true);
        record(`online-${who}`, 'online', who === 'guest' ? newBefore : null, after);
        expectClear(`online ${who}`, after);
        if (who === 'guest') ok(besideSave(after), 'The invited guest starts near their saved pose and on the same floor');
      }
      ok(!lobby.errors.length, `No host or guest page errors (${lobby.errors.length})`);
    } finally { await lobby.close(); }
  } else console.log('SKIP online join (SPAWN_SKIP_ONLINE=1)');
} finally {
  await browser.close();
  await writeFile(resolve(out,'results.json'),JSON.stringify({checks,results},null,2));
}

const worstBefore = results.filter(r => r.before && !r.before.ok).length;
console.log(`\n${checks} checks passed; ${results.length} cases; ${worstBefore} cases had an unclear camera under the old placement`);
