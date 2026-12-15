/**
 * Replica parity browser verifier. One SwiftShader Chromium, real keyboard/mouse input plus
 * window.__game debug hooks, against VERIFY_URL (default http://127.0.0.1:4634, a production-style
 * build). Stage A uses the BARE url so the DEFAULT world is what is exercised; stage B uses
 * `?verify` plus an explicit `?map=replica` because the debug hooks need `verify`, and a verify link
 * without a map falls back to the original map by design (src/world/worldChoice). Stage S (Town Shop)
 * starts a throwaway local server and dev server, and is skipped (reported) when the server
 * dependencies are not installed.
 *
 *   VERIFY_URL=http://127.0.0.1:4634 node tools/verify-replica-parity-browser.mjs
 *   PARITY_STAGES=A,B,S (default all)
 */
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {launch} from './browser.mjs';

const origin = process.env.VERIFY_URL || 'http://127.0.0.1:4634';
const stages = new Set((process.env.PARITY_STAGES || 'A,B,S').split(','));
const root = resolve(import.meta.dirname, '..');
const LONG = Number(process.env.PARITY_TIMEOUT || 240_000);
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; console.log('PASS', message); };
const note = message => console.log('....', message);

const audioHook = () => {
  window.__ac = [];
  const Base = window.AudioContext || window.webkitAudioContext;
  if (!Base) return;
  window.AudioContext = class extends Base { constructor(...a) { super(...a); window.__ac.push(this); } };
};
const attach = (page, label) => {
  const errors = [];
  page.setDefaultTimeout(LONG);
  page.on('pageerror', e => { errors.push(String(e)); console.error(label, 'UNCAUGHT', String(e)); });
  return errors;
};
const dbg = page => page.evaluate(() => window.__game.debug());
const clock = page => page.evaluate(() => window.__game.debug().simulationSeconds);
async function until(page, source, arg, timeout = LONG) {
  await page.waitForFunction(source, arg, {timeout});
}
async function startNew(page, target) {
  await page.goto(target, {waitUntil: 'domcontentloaded'});
  await until(page, () => window.__game && window.__btaWorld);
  await page.locator('[data-action=new]').click();
  // A new game opens the Detour opening cutscene; skip it with the real button.
  await Promise.race([
    page.getByRole('button', {name: /skip intro/i}).click({timeout: LONG}).catch(() => {}),
    page.waitForFunction(() => window.__game.debug().screen === 'playing', null, {timeout: LONG}),
  ]);
  await until(page, () => window.__game.debug().screen === 'playing');
}
async function simWait(page, seconds) {
  const at = await clock(page);
  await until(page, t => { const d = window.__game.debug(); return d.simulationSeconds >= t || (d.screen === 'modal' && d.modal === 'outcome'); }, at + seconds);
}
async function hold(page, keys, seconds) {
  for (const key of keys) await page.keyboard.down(key);
  try { await simWait(page, seconds); } finally { for (const key of keys.reverse()) await page.keyboard.up(key); }
  return dbg(page);
}
const travel = (page, x, z, yaw = 0) => page.evaluate(([x, z, yaw]) => window.__game.replicaTravel(x, z, yaw), [x, z, yaw]);
const peds = page => page.evaluate(() => window.__game.peds());
const proof = page => page.evaluate(() => window.__game.replicaProof());
async function openPhoneApp(page, app) {
  if (!await page.locator('.oz-phone-shell').isVisible()) await page.keyboard.press('u');
  await page.locator('.oz-phone-shell').waitFor({state: 'visible'});
  const home = page.locator('[data-phone="screen:messages"]').first();
  if (app) {
    if (!await page.locator(`[data-phone="app:${app}"]`).isVisible()) await page.locator('[data-phone="back"]').first().click().catch(() => {});
    await page.locator(`[data-phone="app:${app}"]`).click();
  }
  return home;
}
async function closePhone(page) {
  if (await page.locator('.oz-phone-shell').isVisible()) await page.locator('.oz-phone-close').click();
  await until(page, () => window.__game.debug().screen === 'playing');
}

const browser = await launch(process.env.VERIFY_RENDERER || 'swiftshader');
const tiles = {count: 0};
try {
  // ------------------------------------------------------------------ Stage A: bare URL, default world
  if (stages.has('A')) {
    const ctx = await browser.newContext({viewport: {width: 1100, height: 620}});
    await ctx.addInitScript(audioHook);
    const page = await ctx.newPage();
    const errors = attach(page, 'A');
    page.on('response', r => { if (/\/replica\/v1\/tiles\/.*\.(glb|col)$/.test(r.url()) && r.ok()) tiles.count++; });
    await startNew(page, origin + '/');
    const choice = await page.evaluate(() => window.__btaWorld);
    ok(choice.map === 'replica' && choice.explicit === false, `bare URL new game starts in the replica (${choice.reason})`);
    await until(page, () => window.__game.debug().frames > 30);
    ok(tiles.count > 0, `replica tiles streamed over the network (${tiles.count} tile files)`);
    const first = await dbg(page);
    ok(first.screen === 'playing' && Number.isFinite(first.x) && Math.abs(first.z) < 12_000, 'new replica game reaches the playing screen');

    // HUD and radar
    const hud = await page.evaluate(() => {
      const mini = document.querySelector('[data-ui=mini]');
      const px = mini.getContext('2d').getImageData(0, 0, mini.width, mini.height).data;
      const colours = new Set();
      for (let i = 0; i < px.length; i += 4 * 17) colours.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
      return {radar: colours.size, w: mini.width, district: document.querySelector('[data-ui=district]')?.textContent?.trim(),
        mapKey: !!document.querySelector('[data-action=hudMap]')?.offsetParent, phone: !!document.querySelector('[data-action=phone]')?.offsetParent};
    });
    ok(hud.radar > 3 && hud.w > 0, `radar canvas is drawn in the replica (${hud.radar} distinct colours)`);
    ok(hud.district && hud.mapKey && hud.phone, `HUD shows district "${hud.district}", map key and phone shortcut`);

    // Phone: open, contacts listed
    await page.keyboard.press('u');
    await page.locator('.oz-phone-shell').waitFor({state: 'visible'});
    ok((await dbg(page)).screen === 'phone', 'U opens the field phone in the replica');
    await page.locator('[data-phone="screen:contacts"]').first().click();
    await page.locator('.oz-phone-contactrow').first().waitFor();
    const contacts = await page.locator('.oz-phone-contactrow').allInnerTexts();
    ok(contacts.length >= 1, `phone Contacts lists ${contacts.length} contacts (${contacts.map(c => c.split('\n')[0]).join(', ')})`);
    await page.locator('.oz-phone-contactrow').first().click();
    await page.locator('[data-phone^="call:"]').first().waitFor();
    ok(true, 'a contact opens with Call/Messages actions');
    await page.locator('.oz-phone-close').click();
    await until(page, () => window.__game.debug().screen === 'playing');
    ok(true, 'closing the phone resumes play');

    // Pedestrians and traffic observed through the bare-build hook (trafficAround is not verify-gated)
    const seen = async () => page.evaluate(() => window.__game.trafficAround());
    let a0;
    for (let i = 0; i < 60; i++) { a0 = await seen(); if (a0.pedestrians.length || a0.vehicles.length) break; await page.waitForTimeout(1000); }
    const t0 = (await dbg(page)).simulationSeconds;
    await until(page, t => window.__game.debug().simulationSeconds > t + 5, t0);
    const a1 = await seen();
    const moved = (before, after) => before.filter(b => after.some(c => {
      const d = Math.hypot(b.x - c.x, b.z - c.z); return d > .4 && d < 40;
    })).length;
    ok(a0.pedestrians.length + a1.pedestrians.length > 0, `pedestrians are present near the spawn on the bare build (${a0.pedestrians.length} then ${a1.pedestrians.length})`);
    note(`ambient near spawn: peds ${a0.pedestrians.length}->${a1.pedestrians.length}, cars ${a0.vehicles.length}->${a1.vehicles.length}, ped movers ${moved(a0.pedestrians, a1.pedestrians)}`);

    // Radio UI and audio
    const audio = await page.evaluate(() => ({n: window.__ac.length, states: window.__ac.map(c => c.state)}));
    ok(audio.n >= 1, `an AudioContext exists (${audio.states.join(',')})`);
    const radioNodes = await page.evaluate(() => ({station: !!document.querySelector('[data-ui=station]'), controls: !!document.querySelector('[data-ui=radioControls]'),
      stations: [...document.querySelectorAll('.oz-radio-credits section h3')].map(h => h.textContent)}));
    ok(radioNodes.station && radioNodes.controls, 'radio HUD (station label and previous/next controls) is in the replica HUD');

    // Save and reload
    await hold(page, ['w'], 1.2);
    const at = await dbg(page);
    await page.keyboard.press('p');
    await page.locator('[data-action=resume]').waitFor();
    const saved = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /slot/.test(k)).map(k => [k, JSON.parse(localStorage.getItem(k))])));
    const keys = Object.keys(saved);
    ok(keys.some(k => /\.replica\./.test(k)), `the replica game wrote its own save slot (${keys.join(', ')})`);
    ok(!keys.some(k => /slot\.1$/.test(k)), 'no original-map slot was written by the replica game');
    const slot = saved[keys.find(k => /\.replica\./.test(k))];
    ok(Math.hypot(slot.x - at.x, slot.z - at.z) < 25 && slot.cash === at.cash, `saved pose and cash match the game (${slot.x.toFixed(1)}, ${slot.z.toFixed(1)}, $${slot.cash})`);
    await page.reload({waitUntil: 'domcontentloaded'});
    await until(page, () => window.__game && window.__btaWorld);
    const cont = page.locator('[data-action=continue]');
    await cont.waitFor();
    await cont.click();
    await until(page, () => window.__game.debug().screen === 'playing');
    const back = await dbg(page);
    ok((await page.evaluate(() => window.__btaWorld.map)) === 'replica' && Math.hypot(back.x - slot.x, back.z - slot.z) < 25 && back.cash === slot.cash,
      `reload plus Continue restores the replica save (${back.x.toFixed(1)}, ${back.z.toFixed(1)}, $${back.cash})`);
    ok(errors.length === 0, 'stage A: no uncaught page errors' + (errors.length ? ': ' + errors[0] : ''));
    await ctx.close();
  }

  // ------------------------------------------------------------------ Stage B: hooks on the replica
  if (stages.has('B')) {
    const ctx = await browser.newContext({viewport: {width: 1100, height: 620}});
    await ctx.addInitScript(audioHook);
    const page = await ctx.newPage();
    const errors = attach(page, 'B');
    await startNew(page, `${origin}/?map=replica&verify&quality=high`);
    const world = await page.evaluate(() => window.__btaWorld);
    ok(world.map === 'replica' && !!(await proof(page))?.id, `hook stage runs on the replica release ${(await proof(page)).id}`);

    // Street spot used by verify-replica-street-input: dry sidewalk beside the pickup
    const spot = {x: 844.5, z: -620.6, yaw: Math.PI / 2};
    ok(await travel(page, spot.x, spot.z, spot.yaw), 'travel to the verified sidewalk spot');
    await until(page, () => window.__game.replicaProof().resident.some(t => t.colliders > 0));

    // Pedestrians present, moving, with routines
    await until(page, () => window.__game.peds().filter(p => p.active).length >= 1);
    let p0 = await peds(page);
    for (let i = 0; i < 20 && !p0.some(p => p.active); i++) { await simWait(page, 1); p0 = await peds(page); }
    await simWait(page, 6);
    const p1 = await peds(page);
    const movers = p0.filter((p, i) => p.active && p1[i].active && Math.hypot(p.x - p1[i].x, p.z - p1[i].z) > .5);
    const turned = p0.filter((p, i) => p.active && p1[i].active && Math.abs(Math.atan2(Math.sin(p.yaw - p1[i].yaw), Math.cos(p.yaw - p1[i].yaw))) > .02);
    ok(p0.filter(p => p.active).length >= 1, `${p0.filter(p => p.active).length} active NPC pedestrians in the replica`);
    ok(movers.length >= 1, `${movers.length} pedestrians changed position over 6 simulated seconds (routine walking)`);
    ok(new Set(p1.filter(p => p.active).map(p => p.mood)).size >= 1 && p1.length === p0.length, `pedestrians carry routine/mood state (${[...new Set(p1.map(p => p.mood))].join(',')})`);

    // Regional crowd group on the 8th Street sidewalk (visual activity, midday)
    await page.evaluate(() => window.__game.setHour(12.5));
    ok(await travel(page, 1372, -17, Math.PI / 2), 'travel to the 8th Street crowd sidewalk');
    await page.waitForFunction(() => (window.__game.realism().crowds?.visible ?? 0) > 0, null, {timeout: 120_000}).catch(() => {});
    const crowd = await page.evaluate(() => window.__game.realism().crowds);
    if (crowd) ok(crowd.visible > 0, `regional crowd walkers and chatters are drawn on a replica sidewalk (${crowd.visible} visible, ${crowd.detailed} detailed)`);
    else note('build predates realism().crowds: crowd row cannot be asserted on this build');
    await travel(page, spot.x, spot.z, spot.yaw);
    await simWait(page, 2);

    // Traffic
    await until(page, () => window.__game.replicaProof().vehicles.some(v => v.kind !== 'Plane'), null, 120_000).catch(() => {});
    const trafficNow = async () => (await proof(page)).vehicles.filter(v => v.kind !== 'Plane');
    let v0 = await trafficNow();
    if (!v0.length) { await travel(page, 1000, -250, 0); await simWait(page, 4); v0 = await trafficNow(); }
    await simWait(page, 5);
    const v1 = await trafficNow();
    const carMoved = v0.filter(a => v1.some(b => b.id === a.id && Math.hypot(a.x - b.x, a.z - b.z) > 1));
    ok(v0.length > 0, `${v0.length} traffic vehicles around the replica street`);
    ok(carMoved.length >= 1, `${carMoved.length} traffic cars moved more than 1 m in 5 simulated seconds`);
    await travel(page, spot.x, spot.z, spot.yaw);

    // Police and wanted
    await page.evaluate(() => window.__game.wanted(2));
    await until(page, () => window.__game.debug().stars >= 2);
    for (let i = 0; i < 2; i++) { await simWait(page, 4); const d = await dbg(page); note(`police wait: stars ${d.stars} cars ${d.police} units ${d.policeUnits.length} clear ${d.clearTime.toFixed(1)} ${d.policeUnits.map(u => `[${u.x.toFixed(1)},${u.z.toFixed(1)}]`).join('')}`); }
    await until(page, () => window.__game.debug().police > 0 || window.__game.debug().policeUnits.length > 0, null, LONG);
    const cops = await dbg(page);
    ok(cops.stars >= 2 && (cops.police > 0 || cops.policeUnits.length > 0), `2 stars spawns police (${cops.police} patrol cars, ${cops.policeUnits.length} units)`);
    ok(cops.policeUnits.every(u => Math.abs(u.x) < 12_000 && Math.abs(u.z) < 12_000), 'police spawn inside the replica pursuit extent');
    const near = Math.min(...cops.policeUnits.map(u => Math.hypot(u.x - cops.x, u.z - cops.z)));
    ok(near < 120, `nearest police unit is ${near.toFixed(0)} m from the player (dispatched around the player, not across the map)`);
    await page.evaluate(() => window.__game.wanted(0));
    await until(page, () => window.__game.debug().stars === 0);
    ok(true, 'wanted level clears back to zero');

    // Side job from the phone (before any crime so streets are ordinary)
    await page.keyboard.press('u');
    await page.locator('.oz-phone-shell').waitFor({state: 'visible'});
    await page.locator('[data-phone="app:streetjobs"]').click();
    const startButton = page.locator('[data-phone^="app-action:start:"]').first();
    await startButton.waitFor();
    const jobName = await startButton.getAttribute('aria-label');
    await startButton.click();
    await until(page, () => window.__game.streetProof().jobs.active);
    const active = await page.evaluate(() => window.__game.streetProof().jobs.active);
    ok(active && active.id, `side job started from the phone: ${jobName} (${active.id})`);
    await openPhoneApp(page, 'streetjobs');
    await page.locator('[data-phone="app-action:leave"]').click();
    await until(page, () => !window.__game.streetProof().jobs.active);
    ok(true, 'reopening Side Jobs lets the player leave the active job');
    await closePhone(page);

    // Outfitter: in-game cash purchase
    const cashBefore = (await dbg(page)).cash;
    await page.keyboard.press('u');
    await page.locator('.oz-phone-shell').waitFor({state: 'visible'});
    await page.locator('[data-phone="app:outfitter"]').click();
    await page.locator('[data-phone="app-action:buy-firstAid"]').click();
    await until(page, c => window.__game.debug().cash < c, cashBefore);
    const cashAfter = (await dbg(page)).cash;
    const kit = await page.evaluate(() => window.__game.gear().counts ?? window.__game.gear());
    ok(cashBefore - cashAfter === 35, `phone Outfitter buy debits in-game cash only ($${cashBefore} to $${cashAfter}, First Aid Pouch $35)`);
    await closePhone(page);
    const paymentFrames = await page.evaluate(() => [...document.querySelectorAll('iframe')].filter(f => /stripe|paypal|pay/i.test(f.src)).length);
    ok(paymentFrames === 0, 'no payment frames exist in the replica game page');

    // Blaster: pick up, glow pulse knocks an NPC out
    await page.keyboard.press('f');
    await until(page, () => window.__game.streetProof().hasBlaster);
    ok(true, 'F picks up the fictional pickup (glow blaster) in the replica');
    const impact0 = await page.evaluate(() => window.__game.realism().impact);
    const cash0 = (await dbg(page)).cash;
    await simWait(page, 1);
    let target = -1, struck;
    for (let attempt = 0; attempt < 6 && target < 0; attempt++) {
      await page.evaluate(({x, z}) => window.__game.stageStreetWalker(x + 2.5, z, 0, 0), await dbg(page));
      await page.keyboard.press('n');
      await simWait(page, .3);
      const list = await peds(page);
      if (list[0].stun > 0 || list[0].ragdoll || (await page.evaluate(() => window.__game.realism().impact.strikes)) > impact0.strikes) target = 0;
      else await simWait(page, 1);
    }
    ok(target === 0, 'glow pulse (N) hit the staged NPC');
    struck = (await peds(page))[0];
    const impact1 = await page.evaluate(() => window.__game.realism().impact);
    const afterPulse = await dbg(page);
    ok(impact1.strikes > impact0.strikes && impact1.tumbling > 0, `NPC goes ragdoll (impact strikes ${impact0.strikes} to ${impact1.strikes}, ${impact1.tumbling} tumbling body)`);
    if (struck.stun !== undefined) ok(struck.stun > 0 && struck.ragdoll === true, `NPC is knocked out: stun ${struck.stun.toFixed(2)}s, ragdoll body attached`);
    ok(afterPulse.cash === cash0 && afterPulse.health >= 100, 'knockout is bloodless: no cash change, player health unaffected, no damage state');
    const gore = await page.evaluate(() => [...document.querySelectorAll('*')].filter(e => /blood|gore/i.test(e.className?.toString?.() ?? '')).length);
    ok(gore === 0, 'no blood or gore elements in the DOM');
    ok(afterPulse.stars >= 1, `non-injuring street action raises wanted to ${afterPulse.stars} star`);
    const recoverStart = await clock(page);
    await until(page, () => window.__game.peds()[0].stun <= 0 || window.__game.peds()[0].stun === undefined, null, 120_000);
    await simWait(page, 3);
    const rest = (await peds(page))[0];
    ok(rest.active !== false && Number.isFinite(rest.x) && (rest.ragdoll === undefined || rest.ragdoll === false), `knocked-out NPC recovers (${((await clock(page)) - recoverStart).toFixed(1)} simulated seconds), ragdoll released`);

    // Tackle (shove): down, dazed, then standing unhurt
    await page.evaluate(() => window.__game.wanted(0));
    await simWait(page, 1.5);
    let down = false, dizzyMax = 0, fallMax = 0, hit = false, y0;
    const full = (await peds(page))[1].fall !== undefined;
    for (let attempt = 0; attempt < 8 && !hit; attempt++) {
      const here = await dbg(page);
      await page.evaluate(({x, z}) => window.__game.stageStreetWalker(x + 1.2, z, 0, 1), here);
      y0 = (await peds(page))[1].y;
      await page.keyboard.press('x');
      for (let i = 0; i < 10; i++) {
        await simWait(page, .15);
        const p = (await peds(page))[1];
        if (full) { fallMax = Math.max(fallMax, p.fall); dizzyMax = Math.max(dizzyMax, p.dizzy ? 1 : 0); hit ||= p.stun > 0; }
      }
      if (!full) hit = true;
      if (!hit) await simWait(page, 1);
    }
    if (full) {
      ok(hit && fallMax > .9, `tackle knocks the NPC fully down (fall ${fallMax.toFixed(2)})`);
      ok(dizzyMax === 1, 'tackled NPC is dazed on the ground');
      await until(page, () => { const p = window.__game.peds()[1]; return p.fall === 0 && !p.dizzy && p.stun === 0; }, null, 120_000);
      const up = (await peds(page))[1];
      ok(up.active && Math.abs(up.y - y0) < .6 && (await dbg(page)).health >= 99, `tackled NPC stands up unhurt (fall 0, not dazed, stun 0, height ${up.y.toFixed(2)} vs ${y0.toFixed(2)})`);
    } else {
      note('debug build predates ped state fields: tackle checked through impact counters only');
      ok((await page.evaluate(() => window.__game.realism().impact.strikes)) > impact1.strikes, 'tackle (X) registers an impact strike on the NPC');
    }

    // Robbery: wallet
    await simWait(page, 1.5);
    const walletBefore = (await dbg(page)).cash;
    let taken = false;
    for (let attempt = 0; attempt < 8 && !taken; attempt++) {
      const here = await dbg(page);
      await page.evaluate(({x, z}) => window.__game.stageStreetWalker(x + .9, z, 0, 2), here);
      await page.keyboard.press('i');
      await simWait(page, .3);
      taken = (await dbg(page)).cash > walletBefore;
      if (!taken) await simWait(page, 1);
    }
    ok(taken, `robbery: wallet taken from an NPC raises cash ($${walletBefore} to $${(await dbg(page)).cash})`);
    ok((await dbg(page)).stars >= 1, 'robbery raises the wanted level');
    await page.evaluate(() => window.__game.wanted(0));

    // Steal a car from the street and drive it, radio. The staged Courier sits on a surveyed traffic lane.
    const roadCars = (await proof(page)).vehicles.filter(v => v.kind !== 'Plane');
    assert.ok(roadCars.length, 'a traffic lane position exists');
    let attemptNo = 0;
    let lane;
    const pickLane = () => { const c = roadCars[attemptNo++ % roadCars.length]; lane = {x: c.x, z: c.z, yaw: c.yaw}; };
    pickLane();
    const stage = async () => {
      await travel(page, lane.x - Math.sin(lane.yaw) * 8, lane.z - Math.cos(lane.yaw) * 8, lane.yaw);
      await page.waitForFunction(([x, z]) => window.__game.replicaProof().resident.some(t => t.colliders > 0) && window.__game.debug().frames > 0, [lane.x, lane.z]);
      await simWait(page, 1.5);
      return page.evaluate(l => window.__game.stageStreetDriver(l.x, l.z, l.yaw), lane);
    };
    // A passing traffic car can hit the player while staging and open the incident report; continue it and restage.
    const dismissOutcome = async () => {
      const d = await dbg(page);
      if (d.screen === 'modal' && d.modal === 'outcome') {
        note(`incident report (${d.lastOffense?.kind ?? 'unknown'}) opened while staging a steal: continuing and restaging on a fresh lane`);
        await page.locator('[data-action=continueOutcome]').click();
        await until(page, () => window.__game.debug().screen === 'playing');
        return true;
      }
      return false;
    };
    const driver = await stage();
    await simWait(page, 1.2);
    let drove = false;
    for (let i = 0; i < 12 && !drove; i++) {
      if (await dismissOutcome()) { await page.evaluate(() => window.__game.wanted(0)); pickLane(); await stage(); await simWait(page, 1); }
      await page.keyboard.press('e');
      await simWait(page, 1.2);
      // The staged approach and ejection can still be playing after 1.2 seconds.
      // Finish the real sequence before a new fixture teleports the player away.
      await until(page, () => !window.__game.theftProof?.().phase);
      drove = (await dbg(page)).inVehicle;
      if (!drove) note(`steal attempt ${i}: prompt "${(await dbg(page)).hudPrompt}" toast "${await page.evaluate(() => document.querySelector('[data-ui=toast]')?.textContent ?? '')}" cars ${JSON.stringify((await proof(page)).vehicles.filter(v => Math.hypot(v.x - lane.x, v.z - lane.z) < 12).map(v => [v.x.toFixed(1), v.z.toFixed(1)]))} player ${JSON.stringify(await page.evaluate(() => [window.__game.debug().x, window.__game.debug().z]))}`);
      if (!drove) { await dismissOutcome(); await page.evaluate(() => window.__game.wanted(0)); pickLane(); await stage(); await simWait(page, 1); }
    }
    const car = await dbg(page);
    ok(drove && car.vehicle === 'Courier', `stole a street Courier with E (driver id ${driver.id}, now driving ${car.vehicle})`);
    const theft = await page.evaluate(() => window.__game.theftProof ? {last:window.__game.theftProof().last} : null);
    if(theft) {
      assert.equal(theft.last?.id, driver.id, 'the staged Courier is the one boarded');
      assert.ok(theft.last?.driverEjected, 'the staged driver exits before the player boards');
    }
    ok(car.stars >= 1, `car theft raises the wanted level (${car.stars} star)`);
    const driving = await hold(page, ['w'], 1.6);
    ok(driving.speed > 2 && driving.odometer > 0, `stolen car drives (speed ${driving.speed.toFixed(1)}, odometer ${driving.odometer.toFixed(1)})`);
    const station0 = await page.evaluate(() => document.querySelector('[data-ui=station]')?.textContent?.trim());
    await page.keyboard.press('r');
    await simWait(page, .5);
    const station1 = await page.evaluate(() => document.querySelector('[data-ui=station]')?.textContent?.trim());
    ok(station0 && station1 && station0 !== station1, `R tunes the radio in the replica car ("${station0}" to "${station1}")`);
    const acs = await page.evaluate(() => window.__ac.map(c => c.state));
    ok(acs.length >= 1 && acs.includes('running'), `audio context running with the radio on (${acs.join(',')})`);
    await hold(page, ['s'], 1.5);
    await page.evaluate(() => window.__game.wanted(0));

    // Hud radar inside the car
    const radar = await page.evaluate(() => window.__game.hudProof());
    ok(radar.radar != null, 'HUD radar frame is produced in the replica (hudProof)');
    await until(page, () => Math.abs(window.__game.debug().speed) < 7);
    assert.ok((await dbg(page)).inVehicle, 'The stolen car is still occupied before dismounting');
    await page.keyboard.press('e');
    await until(page, () => !window.__game.debug().inVehicle, null, 30_000);
    assert.equal((await dbg(page)).inVehicle, false, 'E dismounts the stopped car');

    // Enter building and interior
    const nav = JSON.parse(await readFile(resolve(root, 'public/replica/v1/navigation/1_1.json'), 'utf8'));
    const door = nav.doors.find(d => d.id === 10);
    const [dx, , dz] = door.point, [nx, nz] = door.normal;
    let placed = null;
    for (const [offset, across] of [[.95, 0], [1.45, 0], [1.95, 0], [1.45, .6], [1.45, -.6]]) {
      const pose = {x: dx + nx * offset - nz * across, z: dz + nz * offset + nx * across, yaw: Math.atan2(-nx, -nz)};
      const landed = await travel(page, pose.x, pose.z, pose.yaw);
      await page.waitForFunction(name => (window.__game.debug().hudPrompt ?? '').includes(name), door.name, {timeout: 40_000}).catch(() => {});
      if (landed && ((await dbg(page)).hudPrompt ?? '').includes(door.name)) { placed = pose; break; }
    }
    assert.ok(placed, 'door approach found');
    ok(true, `door prompt shown at ${door.name}`);
    await page.keyboard.press('f');
    await until(page, () => window.__game.replicaProof()?.room === 10);
    await until(page, () => /Return to the street/.test(window.__game.debug().hudPrompt ?? ''));
    ok(true, 'F enters the building interior (room 10) and offers the way back to the street');
    await page.keyboard.press('f');
    await until(page, p => Math.hypot(window.__game.debug().x - p.x, window.__game.debug().z - p.z) < .6 && window.__game.replicaProof().room === null, placed);
    ok(true, 'F returns to the dry street at the door');

    // Swim and scuba at the lake
    const lake = {x: -266, z: 1310};
    ok(await travel(page, lake.x, lake.z, 0), 'travel to the archived lake launch');
    await simWait(page, 1);
    await page.keyboard.press('f');
    await until(page, () => window.__game.waterProof().mode === 'swim');
    ok((await page.evaluate(() => window.__game.waterProof())).body === 'replicaWater', 'F at the shore starts swimming in the replica lake body');
    await travel(page, lake.x, lake.z, 0);
    await simWait(page, 1);
    await page.keyboard.press('u');
    await page.locator('.oz-phone-shell').waitFor({state: 'visible'});
    await page.locator('[data-phone="app:trailclub"]').click();
    const scubaButton = page.locator('[data-phone="app-action:scuba"]');
    ok(await scubaButton.isEnabled(), 'Trail Club offers Start scuba at the replica lake launch');
    await scubaButton.click();
    await until(page, () => window.__game.waterProof().mode === 'scuba');
    await closePhone(page).catch(() => {});
    await hold(page, ['w'], 1);
    await page.keyboard.down('c');
    try { await until(page, () => { const p = window.__game.waterProof(); return p.submerged && p.y < p.surface - 1; }); }
    finally { await page.keyboard.up('c'); }
    const dive = await page.evaluate(() => window.__game.waterProof());
    ok(dive.mode === 'scuba' && dive.submerged && dive.body === 'replicaWater', `scuba diving in the replica lake (depth ${(dive.surface - dive.y).toFixed(1)} m, breath ${dive.breath.toFixed(1)})`);
    await travel(page, spot.x, spot.z, spot.yaw);

    // Plane: Courier Wing, take off, fly
    ok(await travel(page, -8297.5, 9218, -.83), 'travel to the replica airfield');
    await until(page, () => window.__game.replicaProof().planes.some(p => Math.hypot(p.x + 8297.5, p.z - 9218) < 5));
    await page.keyboard.press('e');
    await until(page, () => window.__game.debug().vehicle === 'Plane');
    await page.waitForFunction(() => JSON.stringify(window.__game.hudProof().dashboard ?? {}).includes('Courier Wing') || document.body.textContent.includes('Courier Wing'), null, {timeout: 60_000}).catch(() => {});
    const hudName = await page.evaluate(() => JSON.stringify(window.__game.hudProof().dashboard ?? {}).includes('Courier Wing') || document.body.textContent.includes('Courier Wing'));
    ok(hudName, 'boarding a plane shows the Courier Wing in the HUD');
    const parked = await proof(page);
    const taxi = await hold(page, ['w'], .6);
    ok(taxi.speed > 4, `the plane taxis (speed ${taxi.speed.toFixed(1)})`);
    await hold(page, ['w', 'Space'], 2.2);
    const flying = await proof(page);
    ok(flying.airborne && flying.height > parked.height + 9, `Courier Wing takes off and flies (${(flying.height - parked.height).toFixed(1)} m above the stand)`);
    ok(errors.length === 0, 'stage B: no uncaught page errors' + (errors.length ? ': ' + errors[0] : ''));
    await ctx.close();
  }

  // ------------------------------------------------------------------ Stage S: Town Shop (online profile and wallet)
  if (stages.has('S')) {
    const wrangler = resolve(root, 'server/node_modules/.bin/wrangler');
    if (!existsSync(wrangler)) {
      note('stage S skipped: server dependencies missing (npm ci --prefix server)');
    } else {
      const {startServer} = await import('./online-server.mjs');
      const {createServer} = await import('vite');
      const server = await startServer({port: Number(process.env.PARITY_SERVER_PORT || 8797)});
      const vite = await createServer({root, logLevel: 'error', define: {'import.meta.env.VITE_ONLINE_URL': JSON.stringify(server.url)},
        server: {host: '127.0.0.1', port: Number(process.env.PARITY_WEB_PORT || 4673), strictPort: true, hmr: false}});
      try {
        await vite.listen();
        const web = `http://127.0.0.1:${vite.config.server.port}`;
        const ctx = await browser.newContext({viewport: {width: 1100, height: 700}});
        const page = await ctx.newPage();
        const errors = attach(page, 'S');
        page.on('response', r => { if (/payment|stripe|paypal|checkout/i.test(r.url())) errors.push('payment request ' + r.url()); });
        await page.goto(web + '/', {waitUntil: 'domcontentloaded'});
        await until(page, () => window.__btaWorld);
        ok((await page.evaluate(() => window.__btaWorld.map)) === 'replica', 'Town Shop stage runs in the default replica world');
        await page.getByRole('button', {name: 'Play online'}).click();
        await page.getByRole('button', {name: 'Shop', exact: true}).click();
        const shop = page.locator('[data-shop]');
        await shop.getByRole('heading', {name: 'Town Shop'}).waitFor();
        ok(await shop.locator('[data-shop-signin]').isVisible(), 'signed out, the Town Shop asks for an anonymous online profile first');
        const money = shop.getByRole('button', {name: 'Real-money store', exact: true});
        ok(await money.isDisabled() && (await shop.getByText('Disabled', {exact: true}).isVisible()), 'real-money store is a disabled stub ("Disabled")');
        await page.getByRole('button', {name: 'Back to online', exact: true}).click();
        await page.getByRole('button', {name: 'Make an online profile'}).click();
        await page.getByRole('button', {name: 'Done, I saved it'}).click();
        const token = await page.evaluate(() => localStorage.getItem('bta6ix.online.profile'));
        const id = token?.split('.')[1];
        assert.ok(id && /^[A-Za-z0-9_-]{22}$/.test(id));
        const sql = `INSERT INTO profile_wallets (profile_id,tickets,stamps) VALUES ('${id}',200,20) ON CONFLICT(profile_id) DO UPDATE SET tickets=excluded.tickets, stamps=excluded.stamps`;
        const seeded = spawnSync(wrangler, ['d1', 'execute', 'DB', '--local', '--persist-to', server.state, '--command', sql],
          {cwd: resolve(root, 'server'), encoding: 'utf8', env: {...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false'}});
        assert.equal(seeded.status, 0, seeded.stderr);
        await page.getByRole('button', {name: 'Shop', exact: true}).click();
        await shop.getByRole('heading', {name: 'Town Shop'}).waitFor();
        const balance = (currency, amount) => page.waitForFunction(([c, n]) => document.querySelector(`[data-shop-balance="${c}"]`)?.textContent.trim() === String(n), [currency, amount]);
        await balance('tickets', 200);
        ok(true, 'earned currency balances (Town Tickets 200, Trail Stamps 20) are shown');
        const outfit = shop.locator('.bta-shop-group', {has: page.getByRole('heading', {name: /outfit/i})}).locator('[data-shop-buy]:not([disabled])').first();
        const sku = await outfit.getAttribute('data-shop-buy');
        await outfit.click();
        let wallet;
        for (let i = 0; i < 60; i++) {
          wallet = await (await fetch(`${server.url}/profiles/wallet`, {headers: {Authorization: `Bearer ${token}`}})).json();
          if (wallet.owned.includes(Number(sku))) break;
          await page.waitForTimeout(500);
        }
        ok(wallet.owned.includes(Number(sku)) && (wallet.tickets < 200 || wallet.stamps < 20), `outfit purchase (sku ${sku}) spends earned tickets only (wallet ${JSON.stringify(wallet)})`);
        const outfitName = (await outfit.getAttribute('aria-label')).replace(/^Buy /, '');
        await page.getByRole('button', {name: 'Back to online', exact: true}).click();
        await page.getByRole('button', {name: 'Customize avatar', exact: true}).click();
        const editor = page.locator('[data-avatar-editor]');
        await editor.waitFor();
        const choice = editor.locator('#bta-avatar-outfit option', {hasText: outfitName});
        ok(await choice.count() === 1 && !(await choice.isDisabled()), `the purchased outfit "${outfitName}" is unlocked in the avatar editor`);
        await editor.locator('#bta-avatar-outfit').selectOption(await choice.getAttribute('value'));
        await editor.getByRole('button', {name: 'Apply avatar', exact: true}).click();
        await editor.waitFor({state: 'hidden'});
        const avatar = await page.evaluate(() => localStorage.getItem('bta6ix.online.avatar'));
        ok(avatar && Number(avatar) > 0, `the purchased outfit "${outfitName}" is equipped in the avatar editor (saved avatar id ${avatar})`);
        ok(errors.length === 0, 'stage S: no payment requests or page errors' + (errors.length ? ': ' + errors[0] : ''));
        await ctx.close();
      } finally { await vite.close(); server.stop(); }
    }
  }
  console.log(`${checks} checks passed`);
} catch (error) {
  for (const context of browser.contexts()) for (const page of context.pages()) {
    console.error('FAILURE STATE', await page.evaluate(() => JSON.stringify({d: window.__game?.debug?.(), ph: document.querySelector('.oz-phone-shell')?.innerText?.slice(0, 300)})).catch(() => '(page unavailable)'));
    await page.screenshot({path: process.env.PARITY_FAIL_SHOT || '/tmp/parity-failure.png', timeout: 20_000}).catch(() => {});
  }
  throw error;
} finally { await browser.close(); }
