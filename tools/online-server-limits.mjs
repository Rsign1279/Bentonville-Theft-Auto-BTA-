/** Server limits and switches, each checked on a small local `wrangler dev` instance started with
 * different settings (nothing deployed, no account):
 *   - ALLOWED_ORIGINS: profile and lobby routes refuse other web origins (CORS)
 *   - ONLINE_ENABLED=false (kill switch): no new lobbies or joins, friendly "off" message,
 *     /health says off, profile reads and deletes still work
 *   - soft caps MAX_LOBBIES / MAX_ONLINE_PLAYERS: new lobbies get "busy"
 *   - no PROFILE_SECRET: profiles are off, lobbies still work
 *
 *   node tools/online-server-limits.mjs     (needs `npm ci --prefix server` once; ONLINE_PORT sets the first port) */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {existsSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startServer} from './online-server.mjs';
import {PROTOCOL_VERSION, REPLICA_PROTOCOL_VERSION} from '../src/online/version.ts';

const BASE_PORT = Number(process.env.ONLINE_PORT || 18812);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sid = () => randomBytes(16).toString('hex');
const checks = [];
const ok = (cond, label) => { assert.ok(cond, label); checks.push(label); console.log(`  ok  ${label}`); };
async function waitFor(fn, label, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await sleep(50); }
  throw new Error(`timed out: ${label}`);
}

/** A raw protocol client (same shape as the main harness). */
function client(base, code, pt, id = sid()) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/lobbies/${code}/ws`);
  const c = {ws, inbox: [], closed: null, welcome: null, send: m => ws.send(JSON.stringify(m)), err: () => c.inbox.find(m => m.t === 'err')?.code};
  ws.addEventListener('open', () => c.send({t: 'hello', v: PROTOCOL_VERSION, sid: id, ...(pt ? {pt} : {})}));
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); c.inbox.push(m); if (m.t === 'welcome') c.welcome = m; });
  ws.addEventListener('close', e => { c.closed = e.code; });
  return c;
}
const post = (base, path, body, headers = {}) => fetch(`${base}${path}`, {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body ?? {})});
const health = async base => (await fetch(`${base}/health`)).json();
const me = (base, token, method = 'GET') => fetch(`${base}/profiles/me`, {method, headers: {Authorization: `Bearer ${token}`}});

const running = new Set();
/** Starts an instance and waits for it to be fully gone on stop (so a state dir can be reused). */
async function start(port, options) {
  const server = await startServer({port, ...options});
  running.add(server);
  return {...server, async stop() {
    server.stop();
    running.delete(server);
    for (let i = 0; i < 100; i++) { try { process.kill(-server.pid, 0); } catch { return; } await sleep(100); }
  }};
}

const started = Date.now();
let current = null;
try {
  // ---------------------------------------------------------------- origins + a profile to keep
  const secret = randomBytes(32).toString('hex');
  const state = mkdtempSync(join(tmpdir(), 'bta-online-limits-'));
  const GAME = 'https://game.example';
  current = await start(BASE_PORT, {profileSecret: secret, state, vars: {ALLOWED_ORIGINS: GAME}});
  let base = current.url;
  console.log(`[origins] wrangler dev up at ${base} (ALLOWED_ORIGINS=${GAME})`);
  ok((await fetch(`${base}/health`)).status === 200, '/health answers any caller (counts only)');
  const noOrigin = await post(base, '/profiles');
  const evil = await post(base, '/profiles', {}, {Origin: 'https://evil.example'});
  ok(noOrigin.status === 403 && evil.status === 403 && !evil.headers.get('access-control-allow-origin'), 'profile creation from another origin (or none) is refused, with no CORS grant');
  ok((await post(base, '/lobbies', {}, {Origin: 'https://evil.example'})).status === 403, 'lobby creation from another origin is refused');
  ok((await fetch(`${base}/profiles/me`, {headers: {Origin: 'https://evil.example', Authorization: 'Bearer x'}})).status === 403, 'profile reads from another origin are refused');
  const preflight = await fetch(`${base}/profiles/me`, {method: 'OPTIONS', headers: {Origin: GAME, 'Access-Control-Request-Method': 'DELETE', 'Access-Control-Request-Headers': 'authorization'}});
  ok(preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === GAME && /Authorization/i.test(preflight.headers.get('access-control-allow-headers') ?? '')
    && /DELETE/.test(preflight.headers.get('access-control-allow-methods') ?? ''), 'CORS preflight from the game allows the Authorization header and DELETE');
  const made = await post(base, '/profiles', {}, {Origin: GAME});
  const profile = await made.json();
  ok(made.status === 201 && made.headers.get('access-control-allow-origin') === GAME && /^p1\./.test(profile.token), 'the game\'s own origin can create a profile (CORS grant echoes it)');
  await current.stop();

  // ---------------------------------------------------------------- kill switch
  current = await start(BASE_PORT + 1, {profileSecret: secret, state, vars: {ONLINE_ENABLED: 'false'}});
  base = current.url;
  console.log(`[kill switch] wrangler dev up at ${base} (ONLINE_ENABLED=false)`);
  const lobby = await post(base, '/lobbies');
  ok(lobby.status === 503 && (await lobby.json()).error === 'off', 'kill switch: POST /lobbies is 503 {error:"off"}');
  const joiner = client(base, 'BCDFGH');
  await waitFor(() => joiner.closed !== null, 'off refusal');
  ok(joiner.err() === 'off' && joiner.closed === 4012, 'kill switch: a WebSocket join gets err "off" and close 4012');
  ok((await health(base)).online === 'off', 'kill switch: /health says online:"off"');
  ok((await post(base, '/profiles')).status === 503, 'kill switch: no new profiles');
  const read = await me(base, profile.token);
  ok(read.status === 200 && (await read.json()).stats?.sessions === 0, 'kill switch: reading an existing profile still works');
  ok((await me(base, profile.token, 'DELETE')).status === 204 && (await me(base, profile.token)).status === 401, 'kill switch: "delete my online profile" still works');
  await current.stop();

  // ---------------------------------------------------------------- soft caps
  current = await start(BASE_PORT + 2, {vars: {MAX_LOBBIES: '2', MAX_ONLINE_PLAYERS: '3', COUNTS_CACHE_SECONDS: '0'}});
  base = current.url;
  console.log(`[caps] wrangler dev up at ${base} (MAX_LOBBIES=2, MAX_ONLINE_PLAYERS=3, COUNTS_CACHE_SECONDS=0)`);
  const create = async () => { const r = await post(base, '/lobbies'); return {status: r.status, body: await r.json()}; };
  const [l1, l2] = [await create(), await create()];
  ok(l1.status === 201 && l2.status === 201, 'caps: lobbies can be created below the cap');
  const empty = await create();
  ok(empty.status === 201, 'caps: empty lobbies do not count toward the cap');
  const a = client(base, l1.body.code), b = client(base, l2.body.code);
  await waitFor(() => a.welcome && b.welcome, 'cap joins');
  await waitFor(async () => (await health(base)).lobbies === 2, '/health sees 2 occupied lobbies');
  const busy = await create();
  ok(busy.status === 503 && busy.body.error === 'busy', 'caps: with MAX_LOBBIES occupied lobbies, a new lobby gets 503 {error:"busy"}');
  b.send({t: 'bye'});
  await waitFor(async () => (await health(base)).lobbies === 1, 'a lobby empties');
  ok((await create()).status === 201, 'caps: once a lobby empties, new lobbies are allowed again');
  const lastSid = sid();
  const more = [client(base, l1.body.code), client(base, l1.body.code, undefined, lastSid)];
  await waitFor(() => more.every(c => c.welcome), 'more joins');
  await waitFor(async () => (await health(base)).players === 3, '/health sees 3 players');
  const full = await create();
  ok(full.status === 503 && full.body.error === 'busy', 'caps: with MAX_ONLINE_PLAYERS players online, a new lobby gets "busy"');
  const fourth = client(base, l1.body.code);
  await waitFor(() => fourth.closed !== null, 'player cap refusal');
  ok(fourth.err() === 'busy' && fourth.closed === 4011 && !fourth.welcome, 'caps: with MAX_ONLINE_PLAYERS online, joining an existing lobby gets err "busy" and close 4011');
  const back = client(base, l1.body.code, undefined, lastSid);
  await waitFor(() => back.welcome && more[1].closed !== null, 'own seat at the cap');
  ok(back.welcome.you === more[1].welcome.you && more[1].closed === 4009 && !back.err(), 'caps: at MAX_ONLINE_PLAYERS a player reconnecting to their own seat is let back in (takes it over)');
  more[1] = back;
  const h = await health(base);
  // Deployment checks use the same health endpoint to verify the two wire versions.
  assert.deepEqual(h, {
    ok: true,
    online: 'on',
    protocol: PROTOCOL_VERSION,
    replicaProtocol: REPLICA_PROTOCOL_VERSION,
    lobbies: 1,
    players: 3,
  });
  ok(true, '/health exposes only service status, protocol versions and aggregate counts');
  for (const c of [a, ...more]) c.send({t: 'bye'});
  await current.stop();

  // ---------------------------------------------------------------- profiles off
  // A git-ignored server/.dev.vars (from `npm run server:dev`) may hold a secret: override it with
  // one too short to be accepted.
  const devVars = existsSync(new URL('../server/.dev.vars', import.meta.url));
  current = await start(BASE_PORT + 3, {profileSecret: false, vars: devVars ? {PROFILE_SECRET: 'too-short'} : {}});
  base = current.url;
  console.log(`[profiles off] wrangler dev up at ${base} (no PROFILE_SECRET${devVars ? ', .dev.vars overridden' : ''})`);
  const off = await post(base, '/profiles');
  ok(off.status === 503 && (await off.json()).error === 'profiles-off', 'no PROFILE_SECRET: POST /profiles is 503 {error:"profiles-off"}');
  const offMe = await me(base, profile.token);
  ok(offMe.status === 503 && (await offMe.json()).error === 'profiles-off', 'no PROFILE_SECRET: profile reads are 503 profiles-off');
  const lob = await create();
  const p = client(base, lob.body.code, profile.token);
  await waitFor(() => p.welcome, 'join without profiles');
  ok(lob.status === 201 && !('pf' in p.welcome), 'no PROFILE_SECRET: lobbies still work (a token is ignored, no pf)');
  p.send({t: 'bye'});
  await current.stop();
  current = null;

  console.log(`\nPASS  ${checks.length} checks · ${((Date.now() - started) / 1000).toFixed(1)} s`);
} catch (error) {
  console.error(error);
  if (current) console.error(current.log().slice(-4000));
  process.exitCode = 1;
} finally {
  for (const s of running) s.stop();
}
