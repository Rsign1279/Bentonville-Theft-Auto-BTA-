/** Two-browser online check. Starts the local server (wrangler dev), builds the game twice
 * (with and without VITE_ONLINE_URL) into dist-online/ and dist-offline/, and drives two
 * isolated browser contexts: make an anonymous profile (recovery code shown once), host a lobby
 * (the server recognises the profile), join by code (share link), see each other move, send-rate
 * pacing, quick chat, mute, one Lantern Relay co-op step through the server, a kick, and finally
 * "Delete my online profile".
 * The offline build must show "Online play is not set up yet" and make no requests.
 *
 *   npm ci --prefix server   (once)
 *   BTA_VERIFY_HARDLINK_PUBLIC=1 shares the identical public files on a local disk.
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium VERIFY_RENDERER=swiftshader node tools/verify-online.mjs */
import {spawn, spawnSync} from 'node:child_process';
import {dirname, relative, resolve} from 'node:path';
import {linkSync, lstatSync, mkdirSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {launch} from './browser.mjs';
import {startServer} from './online-server.mjs';

const root = resolve(import.meta.dirname, '..');
const SERVER_PORT = Number(process.env.ONLINE_PORT || 8792), WEB_PORT = Number(process.env.ONLINE_WEB_PORT || 4291);
const hardlinkPublic = process.env.BTA_VERIFY_HARDLINK_PUBLIC === '1';
const mode = process.env.VERIFY_RENDERER || 'swiftshader';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = [];
const shots = resolve(root, process.env.OUTPUT_DIR || 'artifacts');
mkdirSync(shots, {recursive: true});
const shot = (page, name) => page.screenshot({path: resolve(shots, `online-${name}.png`), timeout: 60000});
const ok = (v, msg) => { assert.ok(v, msg); checks.push(msg); console.log('PASS', msg); };

function linkPublic(outDir) {
  const publicDir = resolve(root, 'public');
  let linked = 0;
  for (const asset of readdirSync(publicDir, {recursive: true, withFileTypes: true})) {
    const source = resolve(asset.parentPath, asset.name);
    const target = resolve(root, outDir, relative(publicDir, source));
    if (asset.isDirectory()) {
      mkdirSync(target, {recursive: true});
      continue;
    }
    assert.ok(asset.isFile(), `Cannot share the public asset ${relative(publicDir, source)} as a regular file`);
    mkdirSync(dirname(target), {recursive: true});
    linkSync(source, target);
    const original = lstatSync(source, {bigint: true}), staged = lstatSync(target, {bigint: true});
    assert.deepEqual([staged.dev, staged.ino], [original.dev, original.ino], `Shared bytes for ${relative(publicDir, source)}`);
    linked++;
  }
  console.log(`Linked and verified ${linked} public files in ${outDir}`);
}

function buildInto(outDir, onlineUrl) {
  const args = hardlinkPublic ? ['--input-type=module', '-e', `
    import {build} from 'vite';
    await build({logLevel: 'warn', build: {outDir: process.argv[1], emptyOutDir: true, copyPublicDir: false}});
  `, '--', outDir] : ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'];
  const r = spawnSync(process.execPath, args, {
    cwd: root, stdio: 'inherit', env: {...process.env, VITE_ONLINE_URL: onlineUrl},
  });
  assert.equal(r.status, 0, `build ${outDir}`);
  if (hardlinkPublic) linkPublic(outDir);
}
async function preview(outDir, port) {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', outDir, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  let out = '';
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  const url = `http://127.0.0.1:${port}`;
  let last = '';
  for (let i = 0; i < 80; i++) { try { const r = await fetch(url); if (r.ok) return {url, child}; last = `HTTP ${r.status}`; } catch (e) { last = String(e.cause?.message ?? e.cause ?? e); } await sleep(250); }
  child.kill(); throw new Error(`preview ${outDir} did not start (${last}):\n${out}`);
}

let server, web, offline, browser;
try {
  server = await startServer({port: SERVER_PORT, vars: {JOIN_LIMIT: 1000}});
  const serverOrigin = server.url;
  buildInto('dist-online', serverOrigin);
  buildInto('dist-offline', '');
  web = await preview('dist-online', WEB_PORT);
  offline = await preview('dist-offline', WEB_PORT + 1);
  browser = await launch(mode);

  const watch = (page, label, allowed) => {
    const errors = [], external = [];
    page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.error(label, 'BROWSER', m.text()); } });
    page.on('pageerror', e => { errors.push(String(e)); console.error(label, 'UNCAUGHT', String(e)); });
    page.on('request', r => { if (/^(https?|wss?):/.test(r.url())) { const o = new URL(r.url()).origin; if (!allowed.includes(o)) external.push(r.url()); } });
    page.on('websocket', ws => { const o = new URL(ws.url()).origin.replace(/^ws/, 'http'); if (!allowed.includes(o)) external.push(ws.url()); });
    return {errors, external};
  };
  const newPage = async (label, base, allowed) => {
    const context = await browser.newContext({viewport: {width: 1280, height: 720}, deviceScaleFactor: 1});
    const page = await context.newPage();
    page.setDefaultTimeout(mode === 'swiftshader' ? 90000 : 30000);
    return {page, log: watch(page, label, allowed)};
  };

  // ---------------------------------------------------------------- offline build (no server configured)
  {
    const {page, log} = await newPage('OFFLINE', offline.url, [offline.url]);
    const scripts = [];
    page.on('request', r => { if (r.url().includes('/assets/runtime-')) scripts.push(r.url()); });
    await page.goto(`${offline.url}/?join=BCDF23`, {waitUntil: 'networkidle', timeout: 90000});
    await page.getByRole('button', {name: 'Play online'}).click();
    ok(await page.getByRole('heading', {name: 'Online play is not set up yet'}).isVisible(), 'Without VITE_ONLINE_URL the Online menu says "Online play is not set up yet"');
    await page.getByRole('button', {name: /Back/}).click();
    await page.waitForTimeout(500);
    ok(scripts.length === 0, 'Offline build never downloads the online module (even with a ?join link)');
    ok(log.external.length === 0 && log.errors.length === 0, 'Offline build: no external requests, no errors');
    await page.context().close();
  }

  // ---------------------------------------------------------------- two players online
  const allowed = [web.url, serverOrigin];
  const A = await newPage('HOST', web.url, allowed), B = await newPage('GUEST', web.url, allowed);
  const online = p => p.evaluate(() => window.__online.state());
  const game = p => p.evaluate(() => window.__game.debug());
  const titleReady = page => page.waitForFunction(() => window.__game?.debug().frames > 2, null, {timeout: 90000});
  let lastDelta, lastVehicleDelta;
  A.page.on('websocket', socket => socket.on('framereceived', ({payload}) => {
    if (typeof payload !== 'string' || !payload.startsWith('{"t":"d",')) return;
    lastDelta = JSON.parse(payload);
    if (lastDelta.k !== undefined) lastVehicleDelta = lastDelta;
  }));
  const avatarKey = 'bta6ix.online.avatar';
  const avatarOptions = {Body: '2', Face: '1', Hair: '1', 'Skin tone': '1', Outfit: '1'};
  const savedAvatar = page => page.evaluate(key => localStorage.getItem(key), avatarKey);
  async function avatarEditor(page) {
    await page.getByRole('button', {name: 'Customize avatar', exact: true}).click();
    const editor = page.locator('[data-avatar-editor]');
    await editor.waitFor();
    return editor;
  }
  async function applyAvatar(editor, options) {
    for (const [label, value] of Object.entries(options)) {
      await editor.getByRole('combobox', {name: label, exact: true}).selectOption(value);
    }
    await editor.getByRole('button', {name: 'Apply avatar', exact: true}).click();
    await editor.waitFor({state: 'hidden'});
  }
  async function expectPeerAvatar(page, pid, avatar, lead) {
    await page.waitForFunction(({pid, avatar, lead}) => window.__online.state().players.some(
      p => p.p === pid && p.av === avatar && (!lead || p.lead === lead),
    ), {pid, avatar, lead}, {timeout: 20000});
  }
  async function openShop(page) {
    await page.getByRole('button', {name: 'Shop', exact: true}).click();
    const shop = page.locator('[data-shop]');
    await shop.getByRole('heading', {name: 'Town Shop'}).waitFor();
    return shop;
  }
  const shopBack = (page, inLobby = false) => page.getByRole('button', {
    name: inLobby ? 'Back to lobby' : 'Back to online', exact: true,
  }).click();
  const buy = (shop, sku) => shop.locator(`[data-shop-buy="${sku}"]`);
  const equip = (shop, kind, preset) => shop.locator(`[data-shop-equip="${kind}"][data-preset="${preset}"]`);
  const moneyEntry = shop => shop.getByRole('button', {name: 'Real-money store', exact: true});
  const readWallet = token => fetch(`${serverOrigin}/profiles/wallet`, {
    headers: token ? {Authorization: `Bearer ${token}`} : {},
  });
  const purchase = (sku, token) => fetch(`${serverOrigin}/profiles/purchase`, {
    method: 'POST', body: JSON.stringify({sku}), headers: {
      'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {}),
    },
  });
  async function expectBalance(page, tickets, stamps) {
    await page.waitForFunction(({tickets, stamps}) => Object.entries({tickets, stamps}).every(([currency, amount]) =>
      document.querySelector(`[data-shop-balance="${currency}"]`)?.textContent.trim() === String(amount),
    ), {tickets, stamps});
  }
  async function newWalletProfile(page) {
    try { await page.getByRole('button', {name: 'Make an online profile'}).click({timeout: 60000}); }
    catch (e) { console.log('PAGE TEXT', (await page.locator('body').innerText()).slice(0, 1500)); console.log('SAVES', JSON.stringify(await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /save|slot/i.test(k)).map(k => { try { const v = JSON.parse(localStorage.getItem(k)); return [k, {stars: v.stars, pursuit: v.regional?.activePursuit}] } catch { return [k, 'raw'] } }))))); await shot(page, 'profile-button-missing'); throw e; }
    await page.getByRole('button', {name: 'Done, I saved it'}).click();
    return page.evaluate(() => localStorage.getItem('bta6ix.online.profile'));
  }
  function seedLocalWallets(entries) {
    // Every profile and balance belongs to this test's fresh local D1 state.
    const rows = entries.map(({token, tickets, stamps}) => {
      const id = token?.split('.')[1];
      assert.ok(id && /^[A-Za-z0-9_-]{22}$/.test(id), 'Seed requires a valid local anonymous profile id');
      return `('${id}',${tickets},${stamps})`;
    });
    const sql = `INSERT INTO profile_wallets (profile_id,tickets,stamps) VALUES ${rows.join(',')}
      ON CONFLICT(profile_id) DO UPDATE SET tickets=excluded.tickets, stamps=excluded.stamps`;
    const wrangler = resolve(root, 'server/node_modules/.bin/wrangler');
    const seeded = spawnSync(wrangler, ['d1', 'execute', 'DB', '--local', '--persist-to', server.state, '--command', sql], {
      cwd: resolve(root, 'server'), encoding: 'utf8', env: {...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false'},
    });
    assert.equal(seeded.status, 0, `Could not seed the test-local wallets. ${seeded.stderr}`);
  }

  await A.page.goto(`${web.url}/?map=original&verify`, {waitUntil: 'networkidle', timeout: 90000});
  await titleReady(A.page);
  await A.page.getByRole('button', {name: 'Play online'}).click();

  const signedOutShop = await openShop(A.page);
  assert.ok(await signedOutShop.locator('[data-shop-signin]').isVisible());
  assert.ok(await moneyEntry(signedOutShop).isDisabled());
  await shopBack(A.page);
  ok(true, 'The shop prompts for an anonymous profile and shows a disabled real-money store');
  for (const response of [await readWallet(), await purchase(1)]) {
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {error: 'signed-out'});
  }
  ok(true, 'The Worker refuses wallet reads and purchases without an authenticated profile');

  const titleAvatar = await avatarEditor(A.page);
  assert.equal(await titleAvatar.getByRole('combobox').count(), 5);
  assert.equal(await titleAvatar.locator('input, textarea, [contenteditable="true"]').count(), 0);
  await shot(A.page, 'avatar-picker');
  await applyAvatar(titleAvatar, avatarOptions);
  const titleAvatarId = (await online(A.page)).avatarId;
  assert.ok(Number.isInteger(titleAvatarId) && titleAvatarId > 0 && titleAvatarId < 65536);
  assert.equal(await savedAvatar(A.page), String(titleAvatarId));
  ok(true, 'Five preset controls apply a numeric avatar before joining a lobby');

  // Optional anonymous profile: made from the start screen, recovery code shown once.
  await A.page.getByRole('heading', {name: 'Online profile (optional)'}).waitFor();
  ok(true, 'Start screen offers an optional online profile');
  await A.page.getByRole('button', {name: 'Make an online profile'}).click();
  const recoveryBox = A.page.locator('[data-recovery]');
  await recoveryBox.waitFor();
  const recovery = (await recoveryBox.locator('code').textContent()).trim();
  ok(/^[BCDFGHJKMNPQRSTVWXZ2-9]{4}(-[BCDFGHJKMNPQRSTVWXZ2-9]{4}){3}$/.test(recovery), 'Recovery code is shown in four groups');
  ok((await recoveryBox.textContent()).includes("It's shown only once. Anyone with it can move your profile."), 'Recovery code box explains it is shown only once');
  const raw = recovery.replace(/-/g, '');
  const stored = await A.page.evaluate(() => JSON.stringify({...localStorage, ...sessionStorage}));
  ok(!stored.includes(raw) && !stored.includes(recovery), 'Recovery code is never written to browser storage');
  const token = await A.page.evaluate(() => localStorage.getItem('bta6ix.online.profile'));
  ok(/^p1\.[A-Za-z0-9_-]{22}\.1\.[A-Za-z0-9_-]{43}$/.test(token ?? ''), 'Only the signed profile token is kept in localStorage');
  await A.page.getByRole('button', {name: 'Done, I saved it'}).click();
  await A.page.getByRole('heading', {name: 'Your online profile'}).waitFor();
  const pageHtml = await A.page.evaluate(() => document.documentElement.outerHTML);
  ok(!pageHtml.includes(raw) && !pageHtml.includes(recovery) && !(await A.page.locator('[data-recovery]').count()), 'After "Done, I saved it" the recovery code is gone from the page');
  ok((await A.page.locator('[data-rank]').textContent()) === 'New in Town', 'Profile panel shows the town rank (New in Town)');
  await shot(A.page, 'profile');

  const emptyShop = await openShop(A.page);
  await expectBalance(A.page, 0, 0);
  await emptyShop.getByText('Town Tickets', {exact: true}).first().waitFor();
  await emptyShop.getByText('Trail Stamps', {exact: true}).first().waitFor();
  const skus = await emptyShop.locator('[data-shop-buy]').evaluateAll(buttons => buttons.map(button => button.dataset.shopBuy));
  assert.ok(skus.length >= 3 && skus.every(id => /^[1-9]\d*$/.test(id)) && new Set(skus).size === skus.length);
  assert.ok(await buy(emptyShop, 1).isDisabled());
  assert.ok(await moneyEntry(emptyShop).isDisabled());
  const tooFewTickets = await purchase(1, token);
  assert.equal(tooFewTickets.status, 409);
  assert.deepEqual(await tooFewTickets.json(), {error: 'insufficient-funds'});
  await shopBack(A.page);
  ok(true, 'Both earned balances and numeric catalog are visible, and insufficient funds are rejected');

  await A.page.getByRole('button', {name: 'Host a lobby'}).click();
  const codeEl = A.page.locator('[data-code]');
  await codeEl.waitFor();
  const code = (await codeEl.textContent()).trim();
  ok(/^[BCDFGHJKMNPQRSTVWXZ2-9]{6}$/.test(code), `Host made a lobby with share code ${code}`);
  ok((await online(A.page)).isHost, 'Host owns the lobby');
  ok((await online(A.page)).profile === true, 'Server recognised the host\'s profile (welcome pf)');
  ok(await A.page.locator('[data-profile-on]').isVisible(), 'Lobby screen says the profile is counting progress');
  await A.page.getByRole('button', {name: 'Start playing'}).click();
  await A.page.waitForFunction(() => window.__game.debug().screen === 'playing');
  await A.page.waitForFunction(() => window.__online.state().sendHz === 2, null, {timeout: 20000});
  ok(true, 'Alone in the lobby, the host is paced down to 2 updates a second');

  // Guest opens the share link: the join screen is prefilled with the code.
  await B.page.goto(`${web.url}/?map=original&verify&join=${code}`, {waitUntil: 'networkidle', timeout: 90000});
  await titleReady(B.page);
  const input = B.page.locator('input[name="code"]');
  await input.waitFor();
  ok(await input.inputValue() === code, 'Share link (?join=CODE) opens the join screen with the code filled in');
  await B.page.getByRole('button', {name: 'Join', exact: true}).click();
  await B.page.locator('[data-code]').waitFor();
  await B.page.waitForFunction(() => window.__online.state().players.length === 1);
  const bState = await online(B.page);
  ok(bState.code === code && !bState.isHost, 'Guest joined by code');
  ok(bState.profile === false, 'Guest without a profile plays without one (no pf)');
  await A.page.waitForFunction(() => window.__online.state().players.length === 1);
  const names = [(await online(A.page)).name, bState.name];
  ok(names.every(n => /^[A-Z][a-z]+ [A-Z][a-z]+ [1-9][0-9]$/.test(n)) && names[0] !== names[1], `Both players got generated names: ${names.join(', ')}`);
  ok(await B.page.locator('.bta-players li').count() === 2, 'Lobby screen lists both players');
  await A.page.waitForFunction(() => window.__online.state().sendHz === 15, null, {timeout: 20000});
  ok(true, 'With a player nearby the host is back to 15 updates a second');
  await shot(B.page, 'lobby');
  await B.page.getByRole('button', {name: 'Start playing'}).click();
  await B.page.waitForFunction(() => window.__game.debug().screen === 'playing');
  const firstHostPid = (await online(A.page)).you;
  await expectPeerAvatar(B.page, firstHostPid, titleAvatarId);
  ok(true, 'Guest receives the host’s selected avatar in the lobby');

  await A.page.bringToFront();
  await A.page.keyboard.press('z');
  await applyAvatar(await avatarEditor(A.page), {Outfit: '2'});
  const playingAvatarId = (await online(A.page)).avatarId;
  assert.notEqual(playingAvatarId, titleAvatarId);
  assert.equal(await savedAvatar(A.page), String(playingAvatarId));
  await expectPeerAvatar(B.page, firstHostPid, playingAvatarId);
  await A.page.getByRole('button', {name: 'Back to the game'}).click();
  ok(true, 'An outfit change updates the other player while the lobby stays open');

  // Host walks; guest sees it.
  const seenBefore = (await online(B.page)).players[0];
  const hostBefore = await game(A.page);
  await A.page.bringToFront();
  await A.page.keyboard.down('w'); await sleep(2500); await A.page.keyboard.up('w');
  const hostAfter = await game(A.page);
  ok(Math.hypot(hostAfter.x - hostBefore.x, hostAfter.z - hostBefore.z) > 1, 'Host walked');
  await B.page.waitForFunction(([x, z]) => { const p = window.__online.state().players[0]; return p && Math.hypot(p.x - x, p.z - z) < .6; }, [hostAfter.x, hostAfter.z], {timeout: 20000});
  const seenAfter = (await online(B.page)).players[0];
  ok(Math.hypot(seenAfter.x - seenBefore.x, seenAfter.z - seenBefore.z) > 1, `Guest saw the host move (${seenBefore.x.toFixed(1)},${seenBefore.z.toFixed(1)} → ${seenAfter.x.toFixed(1)},${seenAfter.z.toFixed(1)})`);
  // Shared ambient world: the host's snapshots reach the guest (the guest's own traffic is switched off).
  await B.page.waitForFunction(() => window.__online.state().ambient.accepted > 0, null, {timeout: 60000});
  ok((await online(B.page)).ambient.accepted > 0, 'Guest received host ambient-world snapshots');
  ok((await online(A.page)).ambient.accepted === 0, 'Host never applies its own ambient snapshots');
  // Guest drives; host sees a vehicle.
  await B.page.bringToFront();
  await B.page.keyboard.press('e');
  await B.page.waitForFunction(() => window.__game.debug().inVehicle, null, {timeout: 30000});
  const parked = await game(B.page);
  await B.page.keyboard.down('w');
  try {
    await B.page.waitForFunction(({x, z}) => {
      const driven = window.__game.debug();
      return driven.inVehicle && driven.speed > 1 && Math.hypot(driven.x - x, driven.z - z) > 2;
    }, {x: parked.x, z: parked.z}, {timeout: 20000});
  } finally { await B.page.keyboard.up('w'); }
  const driven = await game(B.page);
  ok(Math.hypot(driven.x - parked.x, driven.z - parked.z) > 2, 'Guest drove more than two metres with keyboard input');

  // Reconcile a stationary pose. The release of W alone leaves the car coasting past the sampled position.
  await B.page.keyboard.down('Space');
  await B.page.keyboard.down('s');
  try {
    await B.page.waitForFunction(() => Math.abs(window.__game.debug().speed) < .15, null, {timeout: 20000});
  } finally {
    await B.page.keyboard.up('s');
    await B.page.keyboard.up('Space');
  }
  const guestCar = await game(B.page);
  ok(guestCar.inVehicle && Math.abs(guestCar.speed) < .15, 'Guest stopped the car before positions are compared');
  try {
    await A.page.waitForFunction(({x, z, vehicle}) => {
      const peer = window.__online.state().players[0];
      return peer?.k === vehicle && Math.hypot(peer.x - x, peer.z - z) < 1.5;
    }, {x: guestCar.x, z: guestCar.z, vehicle: guestCar.vehicle}, {timeout: 20000});
  } catch (error) {
    const [hostNow, guestNow, hostView] = await Promise.all([game(A.page), game(B.page), online(A.page)]);
    const pose = ({x, z, vehicle, speed, avgFrameMs}) => ({x, z, vehicle, speed, avgFrameMs});
    console.error('Vehicle relay samples', {target: pose(guestCar), host: pose(hostNow), guest: pose(guestNow),
      hostPeer: hostView.players[0], lastDelta, lastVehicleDelta});
    throw error;
  }
  ok(true, `Host sees the guest driving a ${(await online(A.page)).players[0].k}`);
  const nameplates = await A.page.evaluate(() => [...document.querySelectorAll('.bta-nameplate')].map(n => ({text: n.textContent, hidden: n.hidden})));
  ok(nameplates.length === 1 && nameplates[0].text === names[1], 'Nameplate shows the guest\'s generated name');
  await shot(A.page, 'remote-car');

  // Quick chat: guest presses Q then 1 → "Hi!" on the host's screen.
  await B.page.keyboard.press('q');
  ok(await B.page.locator('.bta-chat-wheel').isVisible(), 'Q opens the quick-chat wheel');
  await shot(B.page, 'chat-wheel');
  await B.page.keyboard.press('1');
  await A.page.waitForFunction(() => window.__online.state().chat.some(l => l.text === 'Hi!'));
  ok((await A.page.locator('.bta-chat-feed').textContent()).includes(`${names[1]} Hi!`), 'Host sees the guest\'s quick chat "Hi!"');
  ok(!(await online(B.page)).chat.some(l => /[^A-Za-z!' ]/.test(l.text)), 'Chat lines are preset phrases only');
  ok(await B.page.locator('.bta-chat-wheel input, .bta-online input').count() === 0, 'No text box exists for chatting');
  // Mute is local.
  await A.page.bringToFront();
  await A.page.keyboard.press('z');
  await A.page.locator('.bta-players li').nth(1).getByRole('button', {name: 'Mute'}).click();
  await sleep(2200);
  await B.page.evaluate(() => window.__online.chat(6));
  await sleep(800);
  ok(!(await online(A.page)).chat.some(l => l.text === 'Good game'), 'Muted player\'s quick chat is hidden for the host');
  await A.page.locator('.bta-players li').nth(1).getByRole('button', {name: 'Unmute'}).click();
  // Report flow sends a reason and is logged on the server.
  await A.page.locator('.bta-players li').nth(1).getByRole('button', {name: 'Report'}).click();
  await A.page.getByRole('button', {name: 'Cheating or glitching'}).click();
  await sleep(500);
  ok(/"type":"report".*"reason":"cheating"/.test(server.log()), 'Report is logged server-side with its reason');
  await A.page.getByRole('button', {name: 'Unmute'}).click();
  await A.page.getByRole('button', {name: 'Back to the game'}).click();

  // Lantern Relay: the host stands at the cue deck with the second seat invited;
  // the guest presses the matching cue on their relay pad; it goes through the server.
  const kind = await A.page.evaluate(() => window.__game.relayPanel());
  ok(kind === 'board', 'Host opened the Lantern Relay cue board with a second seat');
  await B.page.bringToFront();
  await B.page.waitForFunction(() => window.__online.state().board, null, {timeout: 20000});
  await B.page.keyboard.press('z');
  const board = (await online(B.page)).board;
  await shot(B.page, 'relay');
  const before = await A.page.evaluate(() => window.__game.relayView());
  await B.page.locator(`.bta-relay [data-symbol="${board.symbols[board.index]}"]`).click();
  await A.page.waitForFunction(i => window.__game.relayView().board?.index === i + 1, before.board.index, {timeout: 20000});
  ok(true, `Guest matched relay cue "${board.symbols[board.index]}" from the second seat; host board advanced ${before.board.index} → ${before.board.index + 1}`);
  await B.page.waitForFunction(() => window.__online.state().board?.index === 1, null, {timeout: 20000});
  ok(true, 'Guest relay pad shows the advanced board');
  await B.page.getByRole('button', {name: 'Back to the game'}).click();

  // Host locks the lobby, then removes the guest.
  await A.page.bringToFront();
  await A.page.keyboard.press('z');
  await A.page.getByRole('button', {name: 'Lock lobby'}).click();
  await B.page.waitForFunction(() => window.__online.state().locked);
  ok(true, 'Host locked the lobby');
  await A.page.locator('.bta-players li').nth(1).getByRole('button', {name: 'Remove'}).click();
  await B.page.waitForFunction(() => window.__online.state().status === 'closed', null, {timeout: 20000});
  ok((await online(B.page)).ended.includes('host removed you'), 'Kicked guest sees a friendly message');
  ok(await B.page.getByText('The host removed you from the lobby').first().isVisible(), 'Kick message is on screen');
  await A.page.waitForFunction(() => window.__online.state().players.length === 0);
  ok(true, 'Host no longer sees the guest');
  ok((await game(B.page)).frames > 0, 'Guest keeps their single-player game');
  await A.page.waitForFunction(() => window.__online.state().sendHz === 2, null, {timeout: 20000});
  ok(true, 'Host is alone again and paced back down to 2 updates a second');

  // Leave the lobby: the server credits the progress; then delete the profile.
  await A.page.getByRole('button', {name: 'Leave lobby'}).click();
  await A.page.getByRole('heading', {name: 'Your online profile'}).waitFor();
  let stats = null;
  for (let i = 0; i < 20; i++) {
    await A.page.evaluate(() => window.__online.refreshProfile());
    await sleep(500);
    stats = (await online(A.page)).profilePanel.view?.stats;
    if (stats?.hosted >= 1) break;
  }
  // This visit has only a few seconds of active play, below the 30 s a session needs to count.
  ok(stats?.hosted === 1 && stats?.sessions === 0, `Server credited the profile (short visit: hosted, no session): ${JSON.stringify(stats)}`);
  ok((await A.page.locator('.bta-stats').textContent()).includes('Lobbies hosted1'), 'Profile panel shows lobbies hosted');
  await A.page.getByRole('button', {name: 'Delete my online profile'}).click();
  ok(await A.page.getByText('This deletes your online progress for good.').isVisible(), 'Delete asks for confirmation first');
  await A.page.getByRole('button', {name: 'Yes, delete it for good'}).click();
  await A.page.getByRole('heading', {name: 'Online profile (optional)'}).waitFor();
  ok(await A.page.getByRole('button', {name: 'Make an online profile'}).isVisible(), 'After deleting, the menu is back to the no-profile state');
  ok(await A.page.evaluate(() => localStorage.getItem('bta6ix.online.profile')) === null, 'Deleting clears the local token');
  const gone = await fetch(`${serverOrigin}/profiles/me`, {headers: {Authorization: `Bearer ${token}`}});
  ok(gone.status === 401, 'The deleted profile is gone on the server (old token gets 401)');

  // A fresh anonymous lobby keeps campaign travel outside the short-profile-visit check above.
  await A.page.goto(`${web.url}/?map=original&verify`, {waitUntil: 'networkidle'});
  await titleReady(A.page);
  await A.page.getByRole('button', {name: 'Play online'}).click();
  const replayOptions = {...avatarOptions, Outfit: '2'};
  const reloadedAvatar = await avatarEditor(A.page);
  assert.equal((await online(A.page)).avatarId, playingAvatarId);
  for (const [label, value] of Object.entries(replayOptions)) {
    assert.equal(await reloadedAvatar.getByRole('combobox', {name: label, exact: true}).inputValue(), value);
  }
  await reloadedAvatar.getByRole('combobox', {name: 'Outfit', exact: true}).selectOption('1');
  await reloadedAvatar.getByRole('button', {name: 'Cancel', exact: true}).click();
  assert.equal(await savedAvatar(A.page), String(playingAvatarId));
  ok(true, 'All five presets survive reload and cancel keeps the applied look');
  const hostWalletToken = await newWalletProfile(A.page);
  await A.page.getByRole('button', {name: 'Host a lobby'}).click();
  const crewCodeEl = A.page.locator('[data-code]');
  await crewCodeEl.waitFor();
  const crewCode = (await crewCodeEl.textContent()).trim();
  await A.page.getByRole('button', {name: 'Start playing'}).click();
  await A.page.waitForFunction(() => window.__game.debug().screen === 'playing');

  // The guest's earlier solo play can leave a one-star pursuit in its save, and the game refuses to open a lobby then
  // ("Clear the active solo pursuit before entering a lobby"). Start this join from a clean solo save.
  await B.page.goto('about:blank'); // unload first: the game rewrites its save on the way out
  await B.page.goto(`${web.url}/no-such-file.txt`); // same origin, but not the game
  await B.page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/\.slot\.\d+$/.test(key)) localStorage.removeItem(key); });
  await B.page.goto(`${web.url}/?map=original&verify&join=${crewCode}`, {waitUntil: 'networkidle'});
  await titleReady(B.page);
  const guestWalletToken = await newWalletProfile(B.page);
  seedLocalWallets([
    {token: hostWalletToken, tickets: 20, stamps: 2},
    {token: guestWalletToken, tickets: 10, stamps: 0},
  ]);
  await B.page.getByRole('button', {name: 'Join', exact: true}).click();
  await B.page.locator('[data-code]').waitFor();
  await B.page.getByRole('button', {name: 'Start playing'}).click();
  await B.page.waitForFunction(() => window.__game.debug().screen === 'playing');
  const secondHostPid = (await online(A.page)).you, secondGuestPid = (await online(B.page)).you;
  await expectPeerAvatar(B.page, secondHostPid, playingAvatarId);
  ok(true, 'The saved avatar is visible again after reload and a new lobby join');

  await A.page.bringToFront();
  await A.page.keyboard.press('z');
  const resetAvatar = await avatarEditor(A.page);
  await resetAvatar.getByRole('button', {name: 'Use original look', exact: true}).click();
  await resetAvatar.waitFor({state: 'hidden'});
  assert.equal((await online(A.page)).avatarId, 0);
  assert.equal(await savedAvatar(A.page), '0');
  await expectPeerAvatar(B.page, secondHostPid, 0);
  ok(true, 'Use original look clears the custom preset locally and for the other player');

  await applyAvatar(await avatarEditor(A.page), replayOptions);
  await A.page.getByRole('button', {name: 'Back to the game'}).click();
  await expectPeerAvatar(B.page, secondHostPid, playingAvatarId);
  await B.page.bringToFront();
  await B.page.keyboard.press('z');
  await applyAvatar(await avatarEditor(B.page), avatarOptions);
  await B.page.getByRole('button', {name: 'Back to the game'}).click();
  await expectPeerAvatar(A.page, secondGuestPid, titleAvatarId);

  await B.page.keyboard.press('z');
  const guestShop = await openShop(B.page);
  await expectBalance(B.page, 10, 0);
  await buy(guestShop, 1).click();
  await expectBalance(B.page, 0, 0);
  const guestWallet = await readWallet(guestWalletToken);
  assert.equal(guestWallet.status, 200);
  assert.deepEqual(await guestWallet.json(), {tickets: 0, stamps: 0, owned: [1]});
  assert.equal(await equip(guestShop, 'theme', 1).count(), 0);
  assert.ok(await guestShop.getByText('The host can apply an owned theme to the lobby.').isVisible());
  assert.equal((await online(A.page)).lobbyTheme, 0);
  await shopBack(B.page, true);
  ok(true, 'A guest can own a theme, while the host controls the shared lobby theme');

  await A.page.bringToFront();
  await A.page.keyboard.press('z');
  const hostShop = await openShop(A.page);
  await expectBalance(A.page, 20, 2);
  await shot(A.page, 'town-shop');
  for (const [sku, tickets, stamps] of [[1, 10, 2], [4, 5, 2], [8, 5, 1]]) {
    await buy(hostShop, sku).click();
    await expectBalance(A.page, tickets, stamps);
  }
  const walletResponse = await readWallet(hostWalletToken);
  assert.equal(walletResponse.status, 200);
  const afterShopping = {tickets: 5, stamps: 1, owned: [1, 4, 8]};
  assert.deepEqual(await walletResponse.json(), afterShopping);
  const purchaseRetry = await purchase(1, hostWalletToken);
  assert.equal(purchaseRetry.status, 200);
  assert.deepEqual(await purchaseRetry.json(), afterShopping);
  ok(true, 'Shop purchases debit both earned currencies and a repeated purchase leaves the wallet unchanged');

  await equip(hostShop, 'theme', 1).click();
  for (const {page} of [A, B]) {
    await page.waitForFunction(() => window.__online.state().lobbyTheme === 1);
    await page.locator('[data-lobby-theme="1"]').waitFor();
  }
  await shot(B.page, 'paper-lantern-lobby');
  ok(true, 'The host’s Paper Lantern theme appears on both lobby screens');

  for (const [kind, preset] of [['paint', 1], ['decal', 2]]) {
    await equip(hostShop, kind, preset).click();
    await A.page.waitForFunction(({kind, preset}) => window.__online.state().cosmeticSelection[kind] === preset, {kind, preset});
    await B.page.waitForFunction(({kind, preset, pid}) => window.__online.state().players.some(
      p => p.p === pid && p[kind] === preset,
    ), {kind, preset, pid: secondHostPid});
  }
  await shopBack(A.page, true);
  await A.page.getByRole('button', {name: 'Back to the game'}).click();
  await B.page.getByRole('button', {name: 'Back to the game'}).click();
  await A.page.evaluate(() => window.__game.drive(7, 33, -Math.PI / 2, 0));
  await A.page.waitForFunction(() => {
    const car = window.__game.debug();
    return car.vehicle === 'Courier' && car.vehicleStyle?.paint === 0x4e7894 && car.vehicleStyle.decal === 2;
  });
  await B.page.waitForFunction(pid => window.__online.state().players.some(
    p => p.p === pid && p.k === 'Courier' && p.paint === 1 && p.decal === 2,
  ), secondHostPid);
  await shot(A.page, 'customized-courier');
  ok(true, 'Lake Blue paint and Ridge Mark decal appear on the equipped vehicle and relay to the other player');

  await A.page.bringToFront();
  await A.page.keyboard.press('z');
  for (const id of [0, 1, 2]) await A.page.locator(`[data-story-start="${id}"]`).waitFor();
  assert.deepEqual(await A.page.locator('[data-story-start]').allTextContents(), [
    'The Bentonville Detour', 'Signal at Sundown', 'A Map for the Rain',
  ]);
  ok(true, 'Online crew menu offers the Bentonville Detour and two original side stories');
  await A.page.locator('[data-story-start="0"]').click();
  await A.page.waitForFunction(() => window.__online.state().story?.snapshot);
  const backA = A.page.getByRole('button', {name: 'Back to the game'});
  if (await backA.isVisible()) await backA.click();

  await B.page.bringToFront();
  await B.page.waitForFunction(() => window.__online.state().story?.snapshot);
  await B.page.keyboard.press('z');
  await B.page.locator('[data-story-seat="1"]').click();
  await B.page.waitForFunction(() => window.__online.state().story?.lead === 'samantha');
  const backB = B.page.getByRole('button', {name: 'Back to the game'});
  if (await backB.isVisible()) await backB.click();
  await A.page.waitForFunction(() => window.__online.state().story?.snapshot?.seat.every(pid => pid > 0));
  const hostCrew = await online(A.page), guestCrew = await online(B.page);
  assert.deepEqual(hostCrew.story.snapshot.seat, [hostCrew.you, guestCrew.you]);
  await A.page.waitForFunction(() => window.__detour.state().active === 'raul');
  ok(true, 'Host plays Raul and guest claims Samantha in the same run');
  await expectPeerAvatar(B.page, secondHostPid, 0, 'raul');
  await expectPeerAvatar(A.page, secondGuestPid, 0, 'samantha');
  assert.equal((await online(A.page)).avatarId, playingAvatarId);
  assert.equal((await online(B.page)).avatarId, titleAvatarId);
  ok(true, 'Raul and Samantha use their canonical online looks and keep both avatar preferences');

  // Arrange a late checkpoint, then advance through the actual game controls and transport.
  await A.page.evaluate(() => window.__detour.fixture(2));
  await A.page.waitForFunction(() => window.__detour.state().view.stepId === 'raul-garage');
  await B.page.waitForFunction(() => window.__detour?.state()?.view.stepId === 'samantha-garage');
  async function conversation(page, stepId) {
    await page.bringToFront();
    await page.waitForFunction(stepId => window.__detour.state().view.stepId === stepId, stepId);
    const target = await page.evaluate(() => window.__detour.state().view.target);
    await page.evaluate(({x, z}) => window.__game.travel(x, z), target);
    if (page === B.page) {
      await A.page.waitForFunction(({x, z, radius}) => {
        const [guest] = window.__online.state().players;
        return guest && Math.hypot(guest.x - x, guest.z - z) <= radius;
      }, target);
    }
    await page.keyboard.press('f');
    await page.waitForFunction(() => !!window.__detour.state().view.dialogue);
    const advance = page.getByRole('dialog').getByRole('button', {name: 'Continue', exact: true});
    while (true) {
      const line = await page.evaluate(() => window.__detour.state().view.dialogue?.text ?? null);
      if (line === null) break;
      await advance.click();
      await page.waitForFunction(line => window.__detour.state().view.dialogue?.text !== line, line);
    }
  }
  await conversation(A.page, 'raul-garage');
  await A.page.waitForFunction(() => window.__detour.state().view.kind === 'waiting');
  await conversation(B.page, 'samantha-garage');
  await conversation(B.page, 'open-case');
  await A.page.bringToFront();
  await A.page.waitForFunction(() => window.__detour.state().view.stepId === 'two-leads');
  await A.page.keyboard.press('f');
  await A.page.waitForFunction(() => window.__detour.state().completed.includes(2));
  await B.page.waitForFunction(() => window.__detour.state().view.missionName === 'Market Morning');
  ok(true, 'Both roles regroup at the garage through the online mission transport and the guest sees the objective advance');

  for (const [label, p] of [['host', A], ['guest', B]]) {
    ok(p.log.errors.length === 0, `No page errors (${label})`);
    ok(p.log.external.length === 0, `Only the game and the configured online server were contacted (${label})`);
  }
  console.log(`\nPASS ${checks.length} online checks`);
} catch (error) {
  console.error(error);
  if (server) console.error(server.log().slice(-3000));
  process.exitCode = 1;
} finally {
  await browser?.close();
  web?.child.kill(); offline?.child.kill();
  server?.stop();
}
