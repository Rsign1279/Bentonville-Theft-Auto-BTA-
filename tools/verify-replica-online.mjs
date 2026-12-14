/** Local Workerd plus two isolated Chromium contexts. Run after installing both packages. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {createServer} from 'vite';

await import('./verify-replica-package.mjs');
const root = fileURLToPath(new URL('../', import.meta.url));
const requireServer = createRequire(new URL('../server/package.json', import.meta.url));
const {Log, LogLevel, Miniflare, convertV4MiniflareOptions} = requireServer('miniflare');
const {outputFiles: [bundle]} = await build({
  absWorkingDir: root, entryPoints: ['server/src/index.ts'], bundle: true,
  format: 'esm', platform: 'neutral', write: false, external: ['cloudflare:workers'],
});
const worker = new Miniflare(convertV4MiniflareOptions({
  host: '127.0.0.1', port: 0, cf: {}, log: new Log(LogLevel.NONE),
  modules: true, script: bundle.text, compatibilityDate: '2026-11-01',
  durableObjects: {LOBBY: {className: 'Lobby', useSQLite: true}, STATS: {className: 'Stats', useSQLite: true}},
}));
const nav = JSON.parse(await readFile(new URL('../public/replica/v1/navigation/1_1.json', import.meta.url), 'utf8'));
const door = nav.doors.find(door => door.id === 10);
const release = 'bta6-1c53c2cf925054341eb0';
const game = page => page.evaluate(() => window.__game.debug());
const online = page => page.evaluate(() => window.__online.state());
const nameplate = page => page.locator('.bta-nameplate:not([hidden])');
const pause = async page => {
  await page.keyboard.press('p');
  await page.locator('[data-action="resume"]').waitFor();
};
const resume = page => page.locator('[data-action="resume"]').click();
const travel = (page, pose) => page.evaluate(({x, z, yaw}) => window.__game.replicaTravel(x, z, yaw), pose);
const start = async page => {
  await page.getByRole('button', {name: 'Start playing', exact: true}).click();
  await page.waitForFunction(() => window.__game.debug().screen === 'playing'
    && window.__game.replicaProof()?.resident.some(tile => tile.colliders));
  assert.equal(await page.evaluate(() => window.__game.replicaProof().id), release);
};
let vite, browser;
let checked = 0;
const pass = message => { checked++; console.log('PASS', message); };

try {
  const workerOrigin = (await worker.ready).origin;
  vite = await createServer({
    root, logLevel: 'error',
    define: {'import.meta.env.VITE_ONLINE_URL': JSON.stringify(workerOrigin)},
    server: {host: '127.0.0.1', port: 0, hmr: false},
  });
  await vite.listen();
  const gameOrigin = new URL(vite.resolvedUrls.local[0]).origin;
  assert.equal(new URL(gameOrigin).hostname, '127.0.0.1');
  assert.equal(new URL(workerOrigin).hostname, '127.0.0.1');
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  let pageErrors = 0;
  const allowed = new Set([gameOrigin, workerOrigin]);
  async function openPage() {
    const context = await browser.newContext({viewport: {width: 960, height: 540}, serviceWorkers: 'block'});
    await context.route('**/*', route => allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    await context.routeWebSocket('**/*', socket => {
      if (new URL(socket.url()).origin === workerOrigin.replace(/^http/, 'ws')) socket.connectToServer();
      else socket.close();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(120_000);
    page.on('pageerror', () => { pageErrors++; });
    return page;
  }

  const entry = `${gameOrigin}/?map=replica&verify`;
  const host = await openPage();
  await host.goto(entry, {waitUntil: 'domcontentloaded'});
  await host.getByRole('button', {name: 'Play online', exact: true}).click();
  await host.getByRole('button', {name: 'Host a lobby', exact: true}).click();
  const code = (await host.locator('[data-code]').textContent()).trim();
  assert.ok((await online(host)).isHost);
  await start(host);
  pass('Host starts the verified replica in a local Worker lobby');

  // Keep just one scene rendering at a time during software-rendered checks.
  await pause(host);
  const guest = await openPage();
  await guest.goto(`${entry}&join=${code}`, {waitUntil: 'domcontentloaded'});
  assert.ok(await guest.locator('input[name="code"]').inputValue() === code, 'Replica invite prefilled its code');
  await guest.getByRole('button', {name: 'Join', exact: true}).click();
  await guest.locator('[data-code]').waitFor();
  await start(guest);
  await host.waitForFunction(() => window.__online.state().players.length === 1 && window.__online.state().sendHz === 15);
  pass('Replica invite joins a second isolated browser on the same revision');

  await pause(guest);
  await resume(host);
  await host.bringToFront();
  const before = await game(host);
  let after = before;
  for (const key of ['w', 'a', 'd']) {
    await host.keyboard.down(key);
    try {
      await host.waitForFunction(({x, z}) => Math.hypot(window.__game.debug().x - x, window.__game.debug().z - z) > 1.2,
        before, {timeout: 8000, polling: 250});
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
    } finally { await host.keyboard.up(key); }
    after = await game(host);
    if (Math.hypot(after.x - before.x, after.z - before.z) > 1) break;
  }
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 1, 'Host walked on the replica');
  await guest.waitForFunction(({x, z}) => window.__online.state().players.some(peer => Math.hypot(peer.x - x, peer.z - z) < 1), after);
  pass('WASD movement is visible in the guest’s interpolated state');

  await pause(host);
  await resume(guest);
  await guest.bringToFront();
  await guest.keyboard.press('q');
  const wheel = guest.locator('.bta-chat-wheel');
  await wheel.waitFor();
  assert.equal(await wheel.locator('input, textarea, [contenteditable="true"]').count(), 0);
  await guest.keyboard.press('1');
  await host.waitForFunction(() => window.__online.state().chat.some(line => line.text === 'Hi!'));
  pass('Preset quick chat reaches the other browser');

  await pause(guest);
  await resume(host);
  assert.ok(door, 'Verified package contains the Bentonville High entrance');
  const [x, , z] = door.point, [nx, nz] = door.normal;
  let entrance;
  for (const offset of [.95, 1.45, 1.95]) {
    const pose = {x: x + nx * offset, z: z + nz * offset, yaw: Math.atan2(-nx, -nz)};
    if (!await travel(host, pose)) continue;
    try {
      await host.waitForFunction(name => window.__game.debug().hudPrompt.includes(name), door.name, {timeout: 4000});
      entrance = pose;
      break;
    } catch (error) { if (error.name !== 'TimeoutError') throw error; }
  }
  assert.ok(entrance && await travel(guest, entrance), 'Both players can reach the same real entrance');
  await host.bringToFront();
  await host.keyboard.press('f');
  await host.waitForFunction(id => window.__game.replicaProof().room === id, door.id);
  await guest.waitForFunction(() => window.__online.state().players.some(peer => peer.b > 0));
  await pause(host);
  await resume(guest);
  await nameplate(guest).first().waitFor({state: 'hidden'});
  pass('The outdoor guest cannot see the indoor host’s nameplate');

  await guest.bringToFront();
  await guest.keyboard.press('f');
  await guest.waitForFunction(id => window.__game.replicaProof().room === id, door.id);
  await host.waitForFunction(() => window.__online.state().players.some(peer => peer.b > 0));
  assert.equal((await online(host)).players[0].b, (await online(guest)).players[0].b);
  pass('The same authored entrance leads both browsers into the same room');
  const actor = await game(guest);
  const ahead = {x: actor.x + Math.sin(actor.yaw) * 2, z: actor.z + Math.cos(actor.yaw) * 2, yaw: actor.yaw};
  await host.evaluate(({x, z, yaw}) => window.__game.travel(x, z, yaw), ahead);
  await guest.evaluate(({x, z, yaw}) => window.__game.look(x, z, yaw, 0), actor);
  await guest.waitForFunction(({x, z}) => window.__online.state().players.some(peer =>
    Math.hypot(peer.x + 10000 - x, peer.z + 10000 - z) < .2), ahead, {timeout: 15_000});
  await nameplate(guest).first().waitFor({state: 'visible', timeout: 15_000});
  pass('The guest sees the host’s generated nameplate in the furnished room');

  await pause(guest);
  await resume(host);
  await host.bringToFront();
  await host.keyboard.press('z');
  await host.locator('.bta-players li').nth(1).getByRole('button', {name: 'Remove', exact: true}).click();
  await guest.waitForFunction(() => window.__online.state().status === 'closed');
  assert.match((await online(guest)).ended, /host removed you/);
  assert.equal(await guest.evaluate(() => window.__game.replicaProof().id), release);
  assert.equal(pageErrors, 0, 'No uncaught browser errors');
  pass('Host removal closes the guest’s connection and leaves the local game intact');
  console.log(`${checked} browser checks passed`);
} finally {
  await browser?.close();
  await vite?.close();
  await worker.dispose();
}
