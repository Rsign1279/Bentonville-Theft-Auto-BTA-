/** Server load and behaviour harness. Runs the real Worker + Durable Objects locally under
 * `wrangler dev` (workerd/Miniflare) and connects many simulated WebSocket clients:
 * LOBBIES lobbies x PLAYERS players (default 20 x 16 = 320 sockets). Verifies join/leave,
 * welcome snapshots, state deltas, isolation between lobbies, capacity, lock, kick, block,
 * host migration, quick chat, teleport clamping, rate limiting and bad input handling.
 *
 *   node tools/online-server-harness.mjs          (needs `npm ci --prefix server` once) */
import assert from 'node:assert/strict';
import {startServer} from './online-server.mjs';
import {PROTOCOL_VERSION} from '../src/online/version.ts';

const LOBBIES = Number(process.env.LOBBIES || 20), PLAYERS = Number(process.env.PLAYERS || 16);
const PORT = Number(process.env.ONLINE_PORT || 8791);
const NAME = /^[A-Z][a-z]+ [A-Z][a-z]+ [1-9][0-9]$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const checks = [];
const ok = (cond, label) => { assert.ok(cond, label); checks.push(label); console.log(`  ok  ${label}`); };

async function waitFor(fn, label, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return; await sleep(20); }
  throw new Error(`timed out: ${label}`);
}

/** A raw protocol client. */
function client(base, code, id = sid(), pt) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/lobbies/${code}/ws`);
  const c = {ws, sid: id, code, inbox: [], closed: null, welcome: null, you: 0, peers: new Map(), host: 0,
    send: m => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    of: t => c.inbox.filter(m => m.t === t)};
  ws.addEventListener('open', () => c.send({t: 'hello', v: PROTOCOL_VERSION, sid: id, ...(pt !== undefined ? {pt} : {})}));
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    c.inbox.push(m);
    if (m.t === 'welcome') { c.welcome = m; c.you = m.you; c.host = m.host; for (const p of m.players) c.peers.set(p.p, p); }
    if (m.t === 'join') c.peers.set(m.pl.p, m.pl);
    if (m.t === 'leave') c.peers.delete(m.p);
    if (m.t === 'host') c.host = m.p;
    if (m.t === 'd') { const p = c.peers.get(m.p); if (p) Object.assign(p, m); else c.strays = (c.strays ?? 0) + 1; }
  });
  ws.addEventListener('close', e => { c.closed = e.code; });
  return c;
}

async function createLobby(base, body = {}) {
  const r = await fetch(`${base}/lobbies`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  assert.equal(r.status, 201);
  return (await r.json()).code;
}

const CREATE_LIMIT = LOBBIES + 5;
// Room for every simulated join; the limit itself is checked at the end.
const JOIN_LIMIT = LOBBIES * PLAYERS + 400;
const server = await startServer({port: PORT, vars: {CREATE_LIMIT, JOIN_LIMIT}});
const started = Date.now();
const all = [];
try {
  const base = server.url;
  console.log(`wrangler dev up at ${base}`);
  // --- HTTP surface
  {
    const health = await (await fetch(`${base}/health`)).json();
    ok(JSON.stringify(Object.keys(health).sort()) === '["lobbies","ok","online","players","protocol","replicaProtocol"]' && health.ok === true && health.online === 'on'
      && health.protocol === 4 && health.replicaProtocol === 5 && Number.isInteger(health.lobbies) && Number.isInteger(health.players), `/health is counts and protocol versions only (${JSON.stringify(health)})`);
  }
  ok((await fetch(`${base}/lobbies`)).status === 404, 'no public lobby list (GET /lobbies is 404)');
  ok((await fetch(`${base}/lobbies/AAAAAA/ws`)).status === 400, 'malformed codes are rejected');
  const ghost = client(base, 'BCDFGH');
  await waitFor(() => ghost.closed !== null, 'ghost close');
  ok(ghost.closed === 4404 && ghost.of('err')[0]?.code === 'not-found', 'joining a code that was never created fails with not-found');

  // --- Many lobbies, many players
  const codes = await Promise.all(Array.from({length: LOBBIES}, () => createLobby(base)));
  ok(new Set(codes).size === LOBBIES && codes.every(c => /^[BCDFGHJKMNPQRSTVWXZ2-9]{6}$/.test(c)), `${LOBBIES} lobbies created with unique share codes`);
  const lobbies = [];
  for (const code of codes) {
    const members = [];
    for (let i = 0; i < PLAYERS; i++) { const c = client(base, code); members.push(c); all.push(c); }
    lobbies.push(members);
  }
  await waitFor(() => all.every(c => c.welcome), 'all welcomed', 30000);
  ok(true, `${all.length} clients connected and welcomed`);
  await waitFor(() => lobbies.every(l => l.every(c => c.peers.size === PLAYERS)), 'peer lists complete', 20000);
  ok(lobbies.every(l => new Set(l.map(c => c.you)).size === PLAYERS), 'every player in a lobby has a unique id');
  ok(all.every(c => [...c.peers.values()].every(p => NAME.test(p.n))), 'every display name is a generated safe name');
  ok(lobbies.every(l => l.every(c => c.host === l[0].host) && l.some(c => c.you === l[0].host)), 'each lobby agrees on one host (the first to join)');
  // Put each host first, then sort guests by id (join order) for the checks below.
  for (const l of lobbies) l.sort((a, b) => (a.you === a.host ? -1 : b.you === b.host ? 1 : a.you - b.you));

  // Capacity: the 17th player is refused.
  const extra = client(base, codes[0]);
  await waitFor(() => extra.closed !== null, 'extra close');
  ok(extra.closed === 4005 && extra.of('err')[0]?.code === 'full', `lobby is capped at ${PLAYERS} (17th gets "full")`);

  // --- Movement: everyone walks for 2 s at 15 Hz, sending deltas only.
  const t0 = Date.now();
  let tick = 0;
  while (Date.now() - t0 < 2000) {
    tick++;
    for (const [li, l] of lobbies.entries()) for (const [pi, c] of l.entries()) {
      const x = li * 100 + pi * 3 + tick * .12, z = li * 100;
      c.lastX = x;
      c.send(tick === 1 ? {t: 'st', s: tick, x, y: 0, z, r: 0, k: 0, a: 1, l: 0, w: 1} : {t: 'st', s: tick, x});
    }
    await sleep(1000 / 15);
  }
  await sleep(600);
  const sentStates = tick * all.length;
  const others = c => [...c.peers.values()].filter(p => p.p !== c.you);
  ok(lobbies.every((l, li) => l.every(c => others(c).every(p => Math.abs(p.z - li * 100) < 1e-6))), 'snapshot + deltas: every peer is seen in its own lobby area');
  const lagStart = Date.now();
  await waitFor(() => lobbies.every(l => l.every(c => others(c).every(p => Math.abs(p.x - l.find(o => o.you === p.p).lastX) < .011))), 'convergence', 30000).catch(() => {});
  console.log(`  ..  fan-out settled ${Date.now() - lagStart} ms after the last send (${all.length * tick} states in, ~${all.length * tick * (PLAYERS - 1)} deltas out)`);
  const wrong = lobbies.flatMap(l => l.flatMap(c => others(c).filter(p => Math.abs(p.x - l.find(o => o.you === p.p).lastX) >= .011).map(p => [c.code, c.you, p.p, p.x, l.find(o => o.you === p.p).lastX])));
  if (wrong.length) console.log('mismatch sample', JSON.stringify(wrong.slice(0, 5)), wrong.length);
  ok(!wrong.length, 'every client sees every peer at their final position');
  const deltas = all.reduce((n, c) => n + c.of('d').length, 0);
  ok(deltas > sentStates * (PLAYERS - 1) * .9, `deltas fan out to the lobby (${deltas} received for ${sentStates} sent)`);
  ok(all.every(c => !c.strays), 'no deltas from players outside the lobby (isolation)');
  ok(all.every(c => c.of('fix').length === 0), 'walking at normal speed is never clamped');
  const deltaKeys = new Set(all.flatMap(c => { const seen = new Set(); return c.of('d').filter(d => seen.has(d.p) || !seen.add(d.p)).map(d => Object.keys(d).sort().join(',')); }));
  ok([...deltaKeys].every(k => k === 'p,t,x'), 'relayed deltas carry only the changed field');

  // --- Isolation for chat.
  const [a0, a1] = lobbies[0], [b0] = lobbies[1];
  a0.send({t: 'chat', id: 3});
  await waitFor(() => a1.of('chat').length === 1, 'chat delivered');
  await sleep(200);
  ok(lobbies[0].every(c => c.of('chat').length === 1) && lobbies.slice(1).every(l => l.every(c => c.of('chat').length === 0)), 'quick chat reaches only the same lobby');
  b0.send({t: 'chat', text: 'free text is not a thing'});
  b0.send('{"t":"chat","id":"Hi"}');
  await sleep(300);
  ok(lobbies[1].every(c => c.of('chat').length === 0) && b0.closed === null, 'free-text chat attempts are dropped');

  // --- Teleport clamp on the real server.
  const mover = lobbies[2][3];
  mover.send({t: 'st', s: 999, x: 4000});
  await waitFor(() => mover.of('fix').length === 1, 'fix');
  const fix = mover.of('fix')[0];
  ok(fix.x < 300, `teleport attempt clamped by the server (to x=${fix.x})`);
  await sleep(150);
  ok(lobbies[2][0].peers.get(mover.you).x === fix.x, 'other players see the clamped position');

  // --- Host controls: lock, kick, block.
  const [h3, g3a, g3b] = lobbies[3];
  g3a.send({t: 'host', a: 'kick', p: g3b.you});
  await sleep(200);
  ok(g3b.closed === null, 'a guest cannot kick');
  h3.send({t: 'host', a: 'lock'});
  await waitFor(() => g3a.of('lock').length === 1, 'lock broadcast');
  h3.send({t: 'host', a: 'kick', p: g3b.you});
  await waitFor(() => g3b.closed !== null, 'kick');
  ok(g3b.closed === 4003 && g3b.of('err')[0].code === 'kicked', 'host kicks a player');
  await waitFor(() => !g3a.peers.has(g3b.you), 'kick seen');
  const late = client(base, codes[3]);
  await waitFor(() => late.closed !== null, 'locked');
  ok(late.closed === 4004, 'a locked lobby refuses new players');
  h3.send({t: 'host', a: 'unlock'});
  await waitFor(() => g3a.of('lock').length === 2, 'unlock');
  h3.send({t: 'host', a: 'block', p: g3a.you});
  await waitFor(() => g3a.closed !== null, 'block');
  ok(g3a.closed === 4006, 'host blocks a player');
  const again = client(base, codes[3], g3a.sid);
  await waitFor(() => again.closed !== null, 'blocked rejoin');
  ok(again.closed === 4006, 'a blocked player cannot rejoin with the same session');
  const kickedBack = client(base, codes[3], g3b.sid);
  await waitFor(() => kickedBack.welcome, 'kicked player rejoins');
  ok(true, 'a kicked (not blocked) player may rejoin once the lobby is unlocked');
  all.push(kickedBack);

  // --- Reports.
  h3.send({t: 'rep', p: kickedBack.you, r: 2});
  await waitFor(() => h3.of('ack').length === 1, 'report ack');
  await sleep(300);
  ok(/"type":"report".*"reason":"cheating"/.test(server.log()), 'reports are logged server-side with a reason');
  ok(!server.log().includes(kickedBack.sid), 'logs never contain session ids');

  // --- Host migration on the real server.
  const l4 = lobbies[4];
  l4[0].ws.close();
  await waitFor(() => l4.slice(1).every(c => c.host !== l4[0].you && c.host === l4[1].host), 'migration');
  const heir = l4.find(c => c.you === l4[1].host), victim = l4.find(c => c !== heir && c !== l4[0]);
  ok(!!heir, 'host leaves: a remaining player is promoted and everyone agrees');
  heir.send({t: 'host', a: 'kick', p: victim.you});
  await waitFor(() => victim.closed !== null, 'new host kick');
  ok(victim.closed === 4003, 'the new host has host controls');

  // --- Leave: everyone else hears about it.
  const l5 = lobbies[5];
  l5[7].send({t: 'bye'});
  await waitFor(() => l5.filter((_, i) => i !== 7).every(c => !c.peers.has(l5[7].you)), 'leave');
  ok(l5[0].of('leave').some(m => m.p === l5[7].you && m.why === 'left'), 'leave is broadcast');

  // --- Bad input and flooding.
  const bad = lobbies[6][5];
  bad.send('{"t":"st","s":1,"x":"NaN"}'); bad.send('x'.repeat(5000)); bad.send('{"t":"hello","v":1,"sid":"' + 'a'.repeat(32) + '"}');
  await sleep(300);
  ok(bad.closed === null, 'a few invalid messages are dropped without a disconnect');
  for (let i = 0; i < 400; i++) bad.send({t: 'chat', id: 0});
  await waitFor(() => bad.closed !== null, 'flood');
  ok(bad.closed === 4008, 'flooding gets the connection closed (rate limit)');
  await sleep(300);
  ok(lobbies[6][0].of('chat').length <= 3, 'flooded chat never reached other players beyond the burst');

  // --- Hostile frames: every one is dropped, nothing reaches other players, the sender stays
  // connected (a few bad frames are tolerated) and other lobbies are untouched.
  {
    const [watcher, sender] = [lobbies[9][0], lobbies[9][1]];
    const seen = watcher.inbox.length;
    for (const frame of ['{"t":"st","s":1,"x":1e999}', '{"t":"st","s":1,"x":"NaN"}', '{"t":"st","s":1.5,"x":1}', '{"t":"st","s":-1}',
      '{"t":"chat","id":"0"}', '{"t":"chat","id":0.5}', '{"t":"chat","id":-1}', '{"t":"chat","id":99,"text":"hi"}',
      '{"__proto__":{"t":"chat"},"id":0}', '{"t":"constructor"}', '{"t":"__proto__"}', '{"t":"rep","p":-1,"r":0}',
      '{"t":"host","a":"kick","p":1}', '{"t":"host","a":"lock"}', '{"t":"coop","m":{"type":"snapshot","from":"p1","seq":1,"tick":1,"board":null}}',
      '\u0000\u202e\ud800', 'x'.repeat(5000), '[]', 'null', '{"t":"hello","v":1,"sid":"' + sid() + '"}']) sender.send(frame);
    sender.ws.send(new Uint8Array([1, 2, 3]));
    await sleep(400);
    ok(sender.closed === null, 'a handful of hostile frames is tolerated without crashing the lobby');
    ok(watcher.inbox.slice(seen).every(m => m.t === 'hb' || m.t === 'd'), 'hostile frames (text, proto keys, NaN, binary, spoofed host/relay) reach nobody');
    ok(!lobbies[9].some(c => c.inbox.some(m => m.t === 'lock' || (m.t === 'leave' && m.why === 'kicked'))), 'a guest cannot lock or kick');
  }

  // --- Version check and hello timeout.
  const refusedVersion = v => new Promise(resolve => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/lobbies/${codes[7]}/ws`);
    ws.addEventListener('close', e => resolve(e.code));
    ws.addEventListener('open', () => ws.send(JSON.stringify({t: 'hello', v, sid: sid()})));
  });
  ok(await refusedVersion(99) === 4001, 'clients with another protocol version are refused');
  ok(await refusedVersion(PROTOCOL_VERSION - 1) === 4001, 'clients on the previous protocol version are refused');

  // --- Heartbeat auto-response.
  const hb = lobbies[8][0];
  const before = hb.inbox.length;
  hb.ws.send('{"t":"hb"}');
  await waitFor(() => hb.inbox.length > before && hb.inbox.at(-1).t === 'hb', 'heartbeat');
  ok(true, 'heartbeats are answered');

  // --- Configurable size.
  const small = await createLobby(base, {max: 2});
  const contenders = Array.from({length: 3}, () => client(base, small));
  all.push(...contenders);
  // Concurrent upgrades can reach the Durable Object in any order.
  await waitFor(() => contenders.every(c => c.welcome || c.closed !== null), 'small lobby');
  const admitted = contenders.filter(c => c.welcome);
  const overflow = contenders.filter(c => !c.welcome);
  ok(admitted.length === 2 && admitted.every(c => c.closed === null && c.welcome.max === 2)
    && overflow.length === 1 && overflow[0].closed === 4005 && overflow[0].of('err')[0]?.code === 'full',
  'lobby size is configurable');

  // --- Anonymous profiles: create, play with the token, server-measured progress, restore, delete.
  {
    const made = await fetch(`${base}/profiles`, {method: 'POST'});
    const profile = await made.json();
    ok(made.status === 201 && /^p1\./.test(profile.token) && /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(profile.recovery) && profile.stats?.sessions === 0,
      'a new anonymous profile returns a token and a one-time recovery code');
    const me = token => fetch(`${base}/profiles/me`, {headers: {Authorization: `Bearer ${token}`}});
    const code = await createLobby(base);
    const player = client(base, code, sid(), profile.token);
    await waitFor(() => player.welcome, 'profile player welcome');
    ok(player.welcome.pf === 1, 'joining with a valid profile token: welcome says pf:1');
    let x = 100;
    player.send({t: 'st', s: 1, x, y: 0, z: 100, r: 0, k: 0, a: 1, l: 0, w: 1});
    for (let i = 2; i <= 36; i++) { await sleep(1000 / 15); x += .6; player.send({t: 'st', s: i, x: Math.round(x * 100) / 100}); }
    player.send({t: 'bye'});
    await waitFor(() => player.closed !== null, 'profile player leaves');
    let stats = null;
    for (let i = 0; i < 50 && !(stats?.hosted >= 1); i++) { await sleep(100); stats = (await (await me(profile.token)).json()).stats; }
    // A ~2.5 s visit is below SESSION_MIN_SECONDS (30 s), so it is not counted as a session.
    ok(stats?.sessions === 0 && stats.hosted >= 1 && stats.distanceM >= 15 && stats.distanceM <= 30 && stats.playSeconds >= 1,
      `progress is measured by the server and credited on leave; a short visit is not a session (${JSON.stringify(stats)})`);
    const restore = await fetch(`${base}/profiles/restore`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({code: profile.recovery.toLowerCase()})});
    const restored = await restore.json();
    ok(restore.status === 200 && restored.token !== profile.token && restored.recovery !== profile.recovery && restored.stats.sessions === stats.sessions,
      'the recovery code restores the profile with a fresh code');
    ok((await me(profile.token)).status === 401 && (await me(restored.token)).status === 200, 'restoring signs the old device out (old token 401)');
    ok((await fetch(`${base}/profiles/restore`, {method: 'POST', body: JSON.stringify({code: profile.recovery})})).status === 404, 'a used recovery code cannot be reused');
    const stale = client(base, code, sid(), profile.token), junk = client(base, code, sid(), 'p1.not-a-real-token');
    await waitFor(() => stale.welcome && junk.welcome, 'stale and malformed tokens still join');
    ok(!('pf' in stale.welcome) && !('pf' in junk.welcome), 'a stale or malformed profile token still joins, without pf');
    stale.send({t: 'bye'}); junk.send({t: 'bye'});
    const del = await fetch(`${base}/profiles/me`, {method: 'DELETE', headers: {Authorization: `Bearer ${restored.token}`}});
    ok(del.status === 204 && (await me(restored.token)).status === 401, 'deleting the profile signs it out (401)');
    ok((await me('p1.forged')).status === 401 && (await fetch(`${base}/profiles/me`)).status === 401, 'missing or forged tokens are 401');
    ok(!server.log().includes(profile.token.split('.')[1]) && !server.log().includes(profile.recovery), 'logs never contain profile ids, tokens or recovery codes');
  }

  // --- Lobby creation is rate-limited per address.
  let created = LOBBIES + 2, refused = 0;
  while (created < CREATE_LIMIT + 3) { const r = await fetch(`${base}/lobbies`, {method: 'POST'}); if (r.status === 429) { refused++; } created++; }
  ok(refused === 3, `lobby creation is rate-limited per address (${CREATE_LIMIT} per 10 minutes here)`);

  // --- Joining is rate-limited per address, so share codes cannot be guessed quickly.
  // Phase 2: a refused join gets a clear "rate" error (close 4008) instead of a failed upgrade.
  let joinRefused = 0;
  for (let i = 0; i < 500 && !joinRefused; i++) {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/lobbies/BCDFGH/ws`);
    const result = await new Promise(r => {
      let err = null;
      // The first error message decides; the close handshake itself can be slow under wrangler dev.
      ws.addEventListener('message', e => { try { err = JSON.parse(e.data).code; } catch { /* ignore */ } if (err) r({err}); });
      ws.addEventListener('close', () => r({err}));
      ws.addEventListener('error', () => r({err}));
    });
    try { ws.close(); } catch { /* ignore */ }
    if (result.err === 'rate') joinRefused++;
    else assert.equal(result.err, 'not-found', `unexpected answer ${result.err}`);
  }
  ok(joinRefused === 1, 'lobby join attempts are rate-limited per address (code guessing), with a clear "rate" message');

  console.log(`\nPASS  ${checks.length} checks · ${LOBBIES} lobbies × ${PLAYERS} players · ${((Date.now() - started) / 1000).toFixed(1)} s`);
} catch (error) {
  console.error(error);
  console.error(server.log().slice(-4000));
  process.exitCode = 1;
} finally {
  for (const c of all) try { c.ws.close(); } catch { /* ignore */ }
  server.stop();
}
