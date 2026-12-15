/** Shared setup for the two-browser replica verifiers: a local `wrangler dev` of server/ only (throwaway
 * local state and secret, nothing deployed), a local vite dev server for this checkout built against it,
 * and two isolated SwiftShader Chromium contexts that both load ?map=replica&verify. */
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {launch} from './browser.mjs';
import {startServer} from './online-server.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const release = (await import('node:fs/promises')).readFile(new URL('../public/replica/v1/manifest.json', import.meta.url), 'utf8')
  .then(text => JSON.parse(text).id, () => null);

export function checker() {
  let count = 0;
  return {ok(cond, message) { assert.ok(cond, message); count++; console.log('PASS', message); }, get count() { return count; }};
}
export const game = page => page.evaluate(() => window.__game.debug());
export const online = page => page.evaluate(() => window.__online.state());
export const travel = (page, x, z, yaw = 0) => page.evaluate(({x, z, yaw}) => window.__game.replicaTravel(x, z, yaw), {x, z, yaw});

/** Resolves two pages in the same invite-only replica lobby.
 * An explicitly reused loopback Worker is health-checked and left running on close.
 */
export async function openReplicaLobby({
  serverPort = Number(process.env.ONLINE_PORT || 8795),
  webPort = Number(process.env.ONLINE_WEB_PORT || 4661),
  prepareGuest,
  reuseLocalWorker = process.env.REPLICA_ONLINE_REUSE_LOCAL_WORKER === '1',
} = {}) {
  const id = await release;
  if (!id) throw new Error('Replica package is not staged (public/replica/v1): nothing to verify');
  const workerOrigin = `http://127.0.0.1:${serverPort}`;
  if (reuseLocalWorker && !(await fetch(`${workerOrigin}/health`)).ok) throw new Error('Local Worker health check failed');
  const server = reuseLocalWorker
    ? {url: workerOrigin, stop() {}, log: () => 'Using the existing local Worker'}
    : await startServer({port: serverPort, vars: {JOIN_LIMIT: 1000}});
  let vite, browser;
  const close = async () => { await browser?.close().catch(() => {}); await vite?.close().catch(() => {}); server.stop(); };
  try {
    // ONLINE_WEB_URL: use an existing (production-style) preview instead of starting vite dev. That build must have been
    // made with VITE_ONLINE_URL equal to the local server (http://127.0.0.1:<ONLINE_PORT>), since the address is compiled in.
    const external = process.env.ONLINE_WEB_URL?.trim().replace(/\/+$/, '');
    if (!external) {
      vite = await createServer({
        root, logLevel: 'error',
        define: {'import.meta.env.VITE_ONLINE_URL': JSON.stringify(server.url)},
        server: {host: '127.0.0.1', port: webPort, strictPort: true, hmr: false},
      });
      await vite.listen();
    }
    const gameOrigin = external ? new URL(external).origin : `http://127.0.0.1:${webPort}`;
    browser = await launch('swiftshader');
    const allowed = new Set([gameOrigin, server.url]);
    const errors = [];
    const openPage = async label => {
      const context = await browser.newContext({viewport: {width: 960, height: 540}, serviceWorkers: 'block'});
      await context.route('**/*', route => allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
      await context.routeWebSocket('**/*', socket => {
        if (new URL(socket.url()).origin === server.url.replace(/^http/, 'ws')) socket.connectToServer(); else socket.close();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(180_000);
      page.on('pageerror', e => { errors.push(`${label}: ${e}`); console.error(label, 'UNCAUGHT', String(e)); });
      return page;
    };
    const start = async page => {
      await page.getByRole('button', {name: 'Start playing', exact: true}).click();
      await page.waitForFunction(() => window.__game.debug().screen === 'playing' && window.__game.replicaProof()?.resident.some(tile => tile.colliders));
      assert.equal(await page.evaluate(() => window.__game.replicaProof().id), id);
    };
    const entry = `${gameOrigin}/?map=replica&verify`;
    const host = await openPage('host');
    await host.goto(entry, {waitUntil: 'domcontentloaded'});
    await host.getByRole('button', {name: 'Play online', exact: true}).click();
    await host.getByRole('button', {name: 'Host a lobby', exact: true}).click();
    const code = (await host.locator('[data-code]').textContent()).trim();
    await start(host);
    const guest = await openPage('guest');
    await guest.goto(`${entry}&join=${code}`, {waitUntil: 'domcontentloaded'});
    assert.equal(await guest.locator('input[name="code"]').inputValue(), code, 'invite prefilled the share code');
    await guest.getByRole('button', {name: 'Join', exact: true}).click();
    await guest.locator('[data-code]').waitFor();
    await prepareGuest?.(guest);
    await start(guest);
    await host.waitForFunction(() => window.__online.state().players.length === 1);
    await guest.waitForFunction(() => window.__online.state().players.length === 1);
    return {host, guest, code, errors, server, release: id, close};
  } catch (error) { console.error(error); await close(); throw error; }
}
