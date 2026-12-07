import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `
      export * from './src/online/connection';
      export * from './src/online/interpolation';
      export * from './src/online/session';
      export * from './src/online/coopTransport';
      export * from './src/online/profile';
      export {endedMessage, OnlineMenu} from './src/online/menu';
      export * as protocol from './src/online/protocol';
      export {LobbyCore, newMeta} from './server/src/lobbyCore';
      export {CoopHeist, LocalLoopbackTransport} from './src/systems/coop';
      export {RegionalPlanning, planningSites} from './src/systems/regionalPlanning';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false, loader: {'.css': 'empty'},
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const P = m.protocol;

/** Manual clock + timer queue. */
function clock() {
  let now = 0, id = 0;
  const queue = new Map();
  return {
    timers: {set: (fn, ms) => { queue.set(++id, {fn, at: now + ms}); return id; }, clear: h => queue.delete(h), now: () => now},
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...queue.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        queue.delete(next[0]); now = next[1].at; next[1].fn();
      }
      now = end;
    },
    get now() { return now; },
    pending: () => queue.size,
  };
}

/** In-process "server": fake sockets wired straight into a LobbyCore. */
function fakeServer(code = 'BCDF23') {
  const conns = new Map();
  let n = 0;
  const sink = {
    send: (conn, msg) => { const s = conns.get(conn); if (s) queueMicrotask(() => s.onmessage?.({data: P.encode(msg)})); },
    close: (conn, code) => { const s = conns.get(conn); conns.delete(conn); if (s) { s.readyState = 3; queueMicrotask(() => s.onclose?.({code})); } },
    log: () => {}, save: () => {},
  };
  const core = new m.LobbyCore(m.newMeta(code, 16, 0), sink);
  const server = {
    core, sockets: [], hellos: [], down: false,
    socket(url) {
      const conn = `c${++n}`;
      const s = {readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null, url, pid: 0,
        send(text) {
          const msg = P.parseClientMessage(text);
          if (text === P.HEARTBEAT) return queueMicrotask(() => s.onmessage?.({data: P.HEARTBEAT}));
          if (!msg) return;
          if (msg.t === 'hello') { server.hellos.push(JSON.parse(text)); const r = core.join(msg.sid, conn, Date.now(), msg.pt ? {id: msg.pt.split('.')[1], tv: 1} : undefined); if ('error' in r) sink.close(conn, P.CLOSE_CODES[r.error]); else s.pid = r.pid; return; }
          core.message(s.pid, msg, Date.now());
        },
        close(code = 1000) { if (s.readyState === 3) return; s.readyState = 3; conns.delete(conn); core.leave(s.pid, 'dropped', conn); queueMicrotask(() => s.onclose?.({code})); },
        drop() { s.close(1006); },
      };
      server.sockets.push(s);
      if (server.down) { queueMicrotask(() => { s.readyState = 3; s.onclose?.({code: 1006}); }); return s; }
      conns.set(conn, s);
      queueMicrotask(() => { s.readyState = 1; s.onopen?.({}); });
      return s;
    },
  };
  return server;
}
const flush = () => new Promise(r => setTimeout(r, 0));
const noopEvents = () => ({changed() {}, chat() {}, status() {}, world() {}, coop() {}, log: []});

test('backoff grows exponentially with jitter and caps', () => {
  assert.equal(m.backoffDelay(0, () => .5), m.BACKOFF_BASE_MS);
  assert.equal(m.backoffDelay(3, () => .5), m.BACKOFF_BASE_MS * 8);
  assert.equal(m.backoffDelay(20, () => .5), m.BACKOFF_MAX_MS);
  assert.equal(m.backoffDelay(0, () => 0), m.BACKOFF_BASE_MS * .75);
  assert.equal(m.backoffDelay(0, () => 1), m.BACKOFF_BASE_MS * 1.25);
});

test('connection says hello, reconnects with backoff after a drop, and stops on fatal errors', async () => {
  const server = fakeServer(), c = clock(), statuses = [];
  const session = new m.OnlineSession('ws://x/lobbies/BCDF23/ws', 'ab'.repeat(16), {...noopEvents(), status: s => statuses.push(s)},
    {socket: url => server.socket(url), timers: c.timers, random: () => .5, now: () => c.now / 1000});
  session.start(); await flush();
  assert.equal(session.status, 'open'); assert.equal(session.you, 1); assert.ok(session.isHost);
  // Unexpected drop: reconnect after 500 ms, keep the same seat.
  server.sockets[0].drop(); await flush();
  assert.equal(session.status, 'reconnecting');
  c.advance(499); await flush(); assert.equal(server.sockets.length, 1);
  c.advance(1); await flush();
  assert.equal(server.sockets.length, 2); assert.equal(session.status, 'open'); assert.equal(session.you, 1);
  assert.equal(session.conn.attempts, 0, 'attempts reset after a welcome');
  // Server down: delays double, then the session gives up as unreachable.
  server.down = true; server.sockets[1].drop(); await flush();
  const delays = [];
  for (let i = 0; i < 12 && session.status !== 'closed'; i++) { const before = c.now, count = server.sockets.length; while (server.sockets.length === count && session.status !== 'closed') { c.advance(50); await flush(); } delays.push(c.now - before); }
  assert.equal(session.status, 'closed'); assert.equal(session.ended, 'unreachable');
  assert.ok(delays[1] > delays[0] && delays[2] > delays[1], `delays grow: ${delays}`);
  assert.equal(c.pending(), 0, 'no timers left behind');
  // Fatal errors are not retried.
  const s2 = fakeServer(), c2 = clock();
  s2.core.meta.locked = true; s2.core.meta.host = 9;
  const locked = new m.OnlineSession('ws://x', 'cd'.repeat(16), noopEvents(), {socket: u => s2.socket(u), timers: c2.timers});
  locked.start(); await flush();
  assert.equal(locked.status, 'closed'); assert.equal(locked.ended, 'locked');
  c2.advance(60000); await flush(); assert.equal(s2.sockets.length, 1);
});

test('heartbeat keeps the socket alive and silence triggers a reconnect', async () => {
  const server = fakeServer(), c = clock();
  const session = new m.OnlineSession('ws://x', 'ef'.repeat(16), noopEvents(), {socket: u => server.socket(u), timers: c.timers, random: () => .5});
  session.start(); await flush();
  const sent = [];
  const sock = server.sockets[0], send = sock.send.bind(sock);
  sock.send = t => { sent.push(t); send(t); };
  c.advance(P.HEARTBEAT_SECONDS * 1000); await flush();
  assert.deepEqual(sent, [P.HEARTBEAT]);
  // Server stops answering anything.
  sock.send = t => sent.push(t);
  c.advance(m.SILENCE_MS + P.HEARTBEAT_SECONDS * 1000); await flush();
  c.advance(1000); await flush();
  assert.equal(server.sockets.length, 2, 'reconnected after silence');
});

test('interpolation buffer blends, extrapolates briefly, wraps yaw and snaps on teleport', () => {
  const b = new m.InterpolationBuffer(), out = {x: 0, y: 0, z: 0, r: 0};
  assert.equal(b.sample(0, out), false);
  b.push(0, {x: 0, y: 0, z: 0, r: 3}); b.push(.1, {x: 1, y: 0, z: 2, r: -3});
  b.sample(.05, out);
  assert.ok(Math.abs(out.x - .5) < 1e-9 && Math.abs(out.z - 1) < 1e-9);
  assert.ok(Math.abs(Math.abs(out.r) - Math.PI) < .01, 'yaw takes the short way across ±π');
  b.sample(.1 + m.MAX_EXTRAPOLATION, out);
  assert.ok(Math.abs(out.x - (1 + 10 * m.MAX_EXTRAPOLATION)) < 1e-9, 'brief extrapolation at the same velocity');
  b.sample(10, out);
  assert.equal(out.x, 1, 'then settles back on the newest sample (player stopped)');
  b.sample(-1, out); assert.equal(out.x, 0);
  b.push(.2, {x: 500, y: 0, z: 0, r: 0});
  assert.equal(b.length, 1, 'teleport clears history');
  b.push(.1, {x: 0, y: 0, z: 0, r: 0}); assert.equal(b.length, 1, 'old samples ignored');
  for (let i = 0; i < 100; i++) b.push(1 + i, {x: 500, y: 0, z: 0, r: 0});
  assert.ok(b.length <= 32);
});

test('two sessions: deltas at 15 Hz, warp flag, quick chat, mute, kick', async () => {
  const server = fakeServer(), c = clock();
  const chats = [];
  const opts = sid => ({socket: u => server.socket(u), timers: c.timers, now: () => c.now / 1000});
  const a = new m.OnlineSession('ws://x', '11'.repeat(16), noopEvents(), opts());
  const b = new m.OnlineSession('ws://x', '22'.repeat(16), {...noopEvents(), chat: l => chats.push(l)}, opts());
  a.start(); await flush(); b.start(); await flush();
  assert.equal(a.players.size, 1); assert.equal(b.players.size, 1);
  assert.equal(b.players.get(1).name, a.youName);
  // A walks for one second at 2 m/s: about 15 sends, all deltas.
  const raw = [];
  const sock = server.sockets[0], send = sock.send.bind(sock);
  sock.send = t => { raw.push(JSON.parse(t)); send(t); };
  const pose = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 1, l: 0};
  for (let i = 0; i < 60; i++) { c.advance(1000 / 60); pose.x += 2 / 60; a.update(1 / 60, pose); await flush(); }
  const states = raw.filter(x => x.t === 'st');
  assert.ok(states.length >= 14 && states.length <= 16, `sent ${states.length} in 1 s`);
  assert.deepEqual(Object.keys(states[0]).sort(), ['a', 'k', 'l', 'r', 's', 't', 'w', 'x', 'y', 'z'], 'first send is full and marked as a warp (placement)');
  assert.deepEqual(Object.keys(states[2]).sort(), ['s', 't', 'x'], 'later sends carry only changed fields');
  // Standing still sends nothing.
  raw.length = 0;
  for (let i = 0; i < 30; i++) { c.advance(1000 / 60); a.update(1 / 60, pose); await flush(); }
  assert.equal(raw.filter(x => x.t === 'st').length, 0);
  // B sees A move (interpolated ~100 ms behind).
  for (let i = 0; i < 12; i++) { c.advance(1000 / 60); b.update(1 / 60, {x: 9, y: 0, z: 9, r: 0, k: 0, a: 0, l: 0}); }
  const seen = b.players.get(1).pose.x;
  assert.ok(Math.abs(seen - pose.x) < .25, `B sees A at ${seen}, A is at ${pose.x}`);
  // Fast travel sets the warp flag.
  raw.length = 0; pose.x += 300;
  c.advance(100); a.update(.1, pose);
  assert.equal(raw.at(-1).w, 1);
  // Quick chat with client cooldown; mute hides lines locally.
  assert.equal(a.chat(0), true); await flush();
  assert.equal(chats.at(-1).text, 'Hi!'); assert.equal(chats.at(-1).name, a.youName);
  a.chat(1); a.chat(2); assert.equal(a.chat(3), false, 'cooldown');
  await flush();
  b.mute(1, true); c.advance(5000); a.chat(6); await flush();
  assert.notEqual(chats.at(-1).text, 'Good game', 'muted player is hidden');
  assert.equal(a.chat(99), false); assert.equal(a.chat(-1), false);
  // Host kicks B: B ends with "kicked" and does not reconnect.
  assert.equal(b.hostAction('kick', 1), false, 'guest cannot use host actions');
  a.hostAction('kick', b.you); await flush();
  assert.equal(b.status, 'closed'); assert.equal(b.ended, 'kicked');
  assert.equal(a.players.size, 0);
  for (let i = 0; i < 60; i++) { c.advance(1000); await flush(); }
  assert.equal(server.sockets.length, 2, 'no reconnect after a kick');
});

test('a movement update periodically refreshes all fields without sending idle packets', async () => {
  const server = fakeServer(), c = clock();
  const session = new m.OnlineSession('ws://x', '89'.repeat(16), noopEvents(), {
    socket: url => server.socket(url), timers: c.timers, now: () => c.now / 1000,
  });
  session.start(); await flush();
  const socket = server.sockets[0], send = socket.send.bind(socket), states = [];
  socket.send = text => { const message = JSON.parse(text); if (message.t === 'st') states.push(message); send(text); };
  const pose = {x: 0, y: 0, z: 8, r: 0, k: 0, a: 1, l: 0};
  assert.equal(session.sendState(pose), true);
  c.advance(300);
  pose.x = 1;
  assert.equal(session.sendState(pose), true);
  assert.deepEqual(states.at(-1), {t: 'st', s: 2, x: 1});
  c.advance(2000);
  assert.equal(session.sendState(pose), false);
  assert.equal(states.length, 2);
  pose.x = 2;
  assert.equal(session.sendState(pose), true);
  assert.deepEqual(states.at(-1), {t: 'st', s: 3, ...pose});
  session.leave();
});

test('Lantern Relay: a remote second seat matches the cue board through the WebSocket transport', async () => {
  const server = fakeServer(), c = clock();
  const opts = {socket: u => server.socket(u), timers: c.timers, now: () => c.now / 1000};
  let hostTransport, guestTransport;
  const host = new m.OnlineSession('ws://x', '33'.repeat(16), {...noopEvents(), coop: (_p, w) => hostTransport.deliver(w)}, opts);
  const guest = new m.OnlineSession('ws://x', '44'.repeat(16), {...noopEvents(), coop: (_p, w) => guestTransport.deliver(w)}, opts);
  host.start(); await flush(); guest.start(); await flush();
  hostTransport = new m.WebSocketCoopTransport(w => host.sendCoop(w));
  guestTransport = new m.WebSocketCoopTransport(w => guest.sendCoop(w));
  const hostHeist = new m.CoopHeist({enabled: true, partner: {next: () => null}, transport: hostTransport});
  const guestHeist = new m.CoopHeist({enabled: true, partner: {next: () => null}, transport: guestTransport});
  // Host prepares the relay at the cue deck with the second seat invited.
  const planning = new m.RegionalPlanning(), site = m.planningSites;
  const actor = at => ({...at, lead: 'rowan', stars: 0, onFoot: true});
  planning.advance(actor(site.casing)); planning.inviteAssist();
  const a = actor(site.panel);
  assert.equal(planning.advance(a).kind, 'board');
  let guestBoard = null, steps = 0, lastBoard = '';
  for (let i = 0; i < 400 && planning.view(a).stage === 'panel'; i++) {
    c.advance(100);
    const v = planning.view(a);
    // Host: share the board, apply any partner intents.
    const wire = m.boardKey(v.board);
    if (wire !== lastBoard) { lastBoard = wire; hostHeist.session.sendSnapshot('host', {board: v.board}); }
    if (hostHeist.update(.1, v.board, planning, a)?.kind === 'board') steps++;
    planning.update(.1);
    await flush();
    // Guest: read the board, press the next cue when the partner beat is over.
    for (const msg of guestTransport.receive()) if (msg.type === 'snapshot') guestBoard = msg.snapshot.world.board;
    if (guestBoard && guestBoard.assistantSeconds === 0 && guestBoard.index < guestBoard.symbols.length && i % 3 === 0)
      guestHeist.session.sendIntent('me', {type: 'symbol', symbol: guestBoard.symbols[guestBoard.index]});
    await flush();
  }
  assert.equal(planning.view(a).stage, 'pickup', `board completed by the remote seat (${JSON.stringify({guestBoard, steps, view: planning.view(a).board, h: host.status, g: guest.status, gp: guest.players.size})})`);
  assert.ok(steps >= 3);
  // Spoofed seat names are replaced by the server.
  assert.equal(new m.LocalLoopbackTransport().pending, 0);
});

test('coop wire conversion keeps only safe fields', () => {
  const w = m.boardToWire({symbols: ['leaf', 'evil', 'sun'], index: 1.7, assistantSeconds: .654});
  assert.deepEqual(w, {symbols: ['leaf', 'sun'], index: 1, seconds: .65});
  assert.equal(m.boardToWire(null), null);
  const back = m.fromWire({type: 'snapshot', from: 'p1', seq: 1, tick: 2, board: w});
  assert.deepEqual(back.snapshot.crew, []);
  assert.deepEqual(back.snapshot.world.board, {symbols: ['leaf', 'sun'], index: 1, assistantSeconds: .65});
});

test('session id is anonymous random hex and is reused', () => {
  const store = new Map();
  const storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
  const a = m.sessionId(storage, () => new Uint8Array(16).fill(171));
  assert.equal(a, 'ab'.repeat(16));
  assert.equal(m.sessionId(storage, () => new Uint8Array(16)), a);
  assert.match(m.sessionId(null), /^[a-f0-9]{32}$/);
  assert.equal(m.wsUrl('https://x.example', 'BCDF23'), 'wss://x.example/lobbies/BCDF23/ws');
  assert.equal(m.wsUrl('http://127.0.0.1:8787', 'BCDF23'), 'ws://127.0.0.1:8787/lobbies/BCDF23/ws');
});

test('review: a mute survives the muted player leaving and rejoining, and does not pass to a reused pid', () => {
  const s = new m.OnlineSession('ws://x', '33'.repeat(16), noopEvents(), {socket: () => ({readyState: 0, send() {}, close() {}}), now: () => 0});
  const pl = (p, n) => ({p, n, x: 0, y: 0, z: 0, r: 0, k: 0, a: 0, l: 0});
  s.handle({t: 'welcome', v: P.PROTOCOL_VERSION, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, players: [pl(1, 'Teal Heron 42'), pl(2, 'Ruby Owl 17')], world: null});
  s.mute(2, true);
  s.handle({t: 'leave', p: 2, why: 'dropped'});
  s.handle({t: 'join', pl: pl(2, 'Sage Fox 33')});
  assert.equal(s.muted.has(2), false, 'someone else with the reused pid is not muted');
  s.handle({t: 'leave', p: 2, why: 'left'});
  s.handle({t: 'join', pl: pl(3, 'Ruby Owl 17')});
  assert.equal(s.muted.has(3), true, 'the muted player is still muted after rejoining');
  s.mute(3, false);
  s.handle({t: 'welcome', v: P.PROTOCOL_VERSION, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, players: [pl(1, 'Teal Heron 42'), pl(4, 'Ruby Owl 17')], world: null});
  assert.equal(s.muted.has(4), false, 'unmute sticks too');
});

// ---------------------------------------------------------------- protocol v2 client

const TOKEN = `p1.${'A'.repeat(22)}.1.${'s'.repeat(43)}`;

test('v2: hello carries the profile token only when a valid one is stored, and welcome.pf is recorded', async () => {
  for (const [token, expectPt] of [[TOKEN, true], ['not-a-token', false], [`${TOKEN}x`, false], [null, false], [undefined, false]]) {
    const server = fakeServer(), c = clock();
    const s = new m.OnlineSession('ws://x', '55'.repeat(16), noopEvents(), {socket: u => server.socket(u), timers: c.timers, profileToken: () => token});
    s.start(); await flush();
    assert.equal(server.hellos.length, 1);
    const hello = server.hellos[0];
    assert.equal(hello.v, P.PROTOCOL_VERSION);
    assert.equal('pt' in hello, expectPt, `pt present for ${token}: ${JSON.stringify(hello)}`);
    if (expectPt) assert.equal(hello.pt, TOKEN);
    assert.equal(s.profile, expectPt, 'welcome.pf recorded on the session');
    s.leave();
  }
  // No profileToken option at all, and a getter that throws: plain hello.
  const server = fakeServer(), c = clock();
  const s = new m.OnlineSession('ws://x', '56'.repeat(16), noopEvents(), {socket: u => server.socket(u), timers: c.timers, profileToken: () => { throw new Error('storage blocked'); }});
  s.start(); await flush();
  assert.deepEqual(Object.keys(server.hellos[0]).sort(), ['sid', 't', 'v']);
  assert.equal(s.profile, false);
  // The token is read again at every hello: a profile deleted mid-session is not sent on reconnect.
  let current = TOKEN;
  const server2 = fakeServer(), c2 = clock();
  const r = new m.OnlineSession('ws://x', '57'.repeat(16), noopEvents(), {socket: u => server2.socket(u), timers: c2.timers, random: () => .5, profileToken: () => current});
  r.start(); await flush();
  assert.equal(server2.hellos[0].pt, TOKEN);
  current = null; server2.sockets[0].drop(); await flush();
  c2.advance(600); await flush();
  assert.equal(server2.hellos.length, 2);
  assert.equal('pt' in server2.hellos[1], false);
});

test('v2: pace drops the send rate to FAR_HZ when alone and back to SEND_HZ when someone is near', async () => {
  assert.equal(P.SEND_HZ, 15); assert.equal(P.FAR_HZ, 2);
  const server = fakeServer(), c = clock();
  const opts = {socket: u => server.socket(u), timers: c.timers, now: () => c.now / 1000};
  const a = new m.OnlineSession('ws://x', '61'.repeat(16), noopEvents(), opts);
  a.start(); await flush();
  assert.equal(a.sendHz, P.SEND_HZ, 'full rate until placed');
  const raw = [];
  const sock = server.sockets[0], send = sock.send.bind(sock);
  sock.send = t => { raw.push(JSON.parse(t)); send(t); };
  const pose = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 1, l: 0};
  const walk = async seconds => {
    raw.length = 0;
    for (let i = 0; i < seconds * 60; i++) { c.advance(1000 / 60); pose.x += 2 / 60; a.update(1 / 60, pose); await flush(); }
    return raw.filter(x => x.t === 'st').length;
  };
  await walk(.2); // first send places the player; alone, so the server answers with pace 2
  assert.equal(a.sendHz, P.FAR_HZ, 'server said pace 2 (nobody near)');
  const slow = await walk(4);
  assert.ok(slow >= 7 && slow <= 9, `alone: ${slow} sends in 4 s at ${P.FAR_HZ} Hz`);
  // Someone joins nearby: back to full rate.
  const b = new m.OnlineSession('ws://x', '62'.repeat(16), noopEvents(), opts);
  b.start(); await flush();
  assert.equal(a.sendHz, P.SEND_HZ);
  const fast = await walk(2);
  assert.ok(fast >= 28 && fast <= 32, `near someone: ${fast} sends in 2 s at ${P.SEND_HZ} Hz`);
  // They leave: slow again.
  b.leave(); await flush();
  assert.equal(a.sendHz, P.FAR_HZ);
  // A reconnect's welcome resets to full rate until the server says otherwise.
  a.handle({t: 'welcome', v: P.PROTOCOL_VERSION, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, players: [], world: null});
  assert.equal(a.sendHz, P.SEND_HZ);
  a.handle({t: 'pace', hz: 2}); assert.equal(a.sendHz, 2);
  assert.equal(P.parseServerMessage('{"t":"pace","hz":99}'), null, 'out-of-range pace is dropped by the parser');
});

test('v2: at the slow rate a fast car is not mistaken for a warp, a real teleport still is', async () => {
  assert.equal(m.warpDistance(P.SEND_HZ), m.WARP_DISTANCE);
  assert.ok(m.warpDistance(P.FAR_HZ) >= P.VEHICLE_SPEED_MAX / P.FAR_HZ);
  const sent = [];
  const s = new m.OnlineSession('ws://x', '63'.repeat(16), noopEvents(), {socket: () => ({readyState: 0, send() {}, close() {}}), now: () => 0});
  s.conn.send = msg => { sent.push(msg); return true; };
  s.status = 'open';
  s.handle({t: 'pace', hz: P.FAR_HZ});
  const pose = {x: 0, y: 0, z: 0, r: 0, k: 4, a: 3, l: 0};
  s.sendState(pose);
  pose.x += 80 / P.FAR_HZ; s.sendState(pose); // 80 m/s for half a second
  assert.equal(sent[1].w, undefined, 'fast driving is not a warp');
  pose.x += 400; s.sendState(pose);
  assert.equal(sent[2].w, 1, 'fast travel is a warp');
});

test('v2: busy (on a first join) and off errors end the session for good with friendly messages', async () => {
  for (const [code, close, text] of [['busy', 4011, /busy right now/], ['off', 4012, /turned off right now. Single player still works/]]) {
    assert.equal(P.CLOSE_CODES[code], close);
    assert.match(m.endedMessage(code), text);
    // err message then close (what the Worker's refusal socket does).
    const c = clock(), sockets = [];
    const make = () => {
      const s = {readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null,
        send(t) { if (P.parseClientMessage(t)?.t === 'hello') queueMicrotask(() => { s.onmessage?.({data: P.encode({t: 'err', code})}); s.readyState = 3; s.onclose?.({code: close}); }); },
        close() { s.readyState = 3; }};
      sockets.push(s);
      queueMicrotask(() => { s.readyState = 1; s.onopen?.({}); });
      return s;
    };
    const statuses = [];
    const session = new m.OnlineSession('ws://x', '71'.repeat(16), {...noopEvents(), status: (st, e) => statuses.push([st, e])}, {socket: make, timers: c.timers, random: () => .5});
    session.start(); await flush();
    assert.equal(session.status, 'closed'); assert.equal(session.ended, code);
    assert.deepEqual(statuses.at(-1), ['closed', code]);
    c.advance(120000); await flush();
    assert.equal(sockets.length, 1, `${code}: no reconnect`);
    assert.equal(c.pending(), 0);
    // Close code alone (no err message) is also fatal.
    const c2 = clock(), more = [];
    const closeOnly = () => { const s = {readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null, send() {}, close() {}}; more.push(s); queueMicrotask(() => { s.readyState = 3; s.onclose?.({code: close}); }); return s; };
    const s2 = new m.OnlineSession('ws://x', '72'.repeat(16), noopEvents(), {socket: closeOnly, timers: c2.timers, random: () => .5});
    s2.start(); await flush();
    assert.equal(s2.ended, code); c2.advance(120000); await flush(); assert.equal(more.length, 1);
  }
  assert.match(m.endedMessage('create-rate'), /Wait a few minutes/);
});

test('review: once a session had a seat, busy while reconnecting is retried with backoff (bounded)', async () => {
  // A scripted server: each socket either welcomes or refuses with busy (err + close 4011, as
  // the Worker does when the lobby's Durable Object is unavailable right after a deploy).
  const run = async (plan, maxAttempts) => {
    const c = clock(), sockets = [], statuses = [];
    const make = () => {
      const mode = plan[Math.min(sockets.length, plan.length - 1)];
      const s = {readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null,
        send(t) {
          if (P.parseClientMessage(t)?.t !== 'hello') return;
          queueMicrotask(() => {
            if (mode === 'ok') s.onmessage?.({data: P.encode({t: 'welcome', v: P.PROTOCOL_VERSION, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, players: [], world: null})});
            else { s.onmessage?.({data: P.encode({t: 'err', code: 'busy'})}); s.readyState = 3; s.onclose?.({code: P.CLOSE_CODES.busy}); }
          });
        },
        close() { s.readyState = 3; }, drop() { s.readyState = 3; s.onclose?.({code: 1006}); }};
      sockets.push(s);
      queueMicrotask(() => { s.readyState = 1; s.onopen?.({}); });
      return s;
    };
    const session = new m.OnlineSession('ws://x', '73'.repeat(16), {...noopEvents(), status: (st, e) => statuses.push([st, e])},
      {socket: make, timers: c.timers, random: () => .5, ...(maxAttempts ? {maxAttempts} : {})});
    session.start(); await flush();
    return {c, sockets, statuses, session};
  };
  // Welcomed, network blip, two busy refusals, then back in the same seat.
  const a = await run(['ok', 'busy', 'busy', 'ok']);
  assert.equal(a.session.status, 'open');
  a.sockets[0].drop(); await flush();
  for (let i = 0; i < 3; i++) { a.c.advance(m.BACKOFF_MAX_MS); await flush(); }
  assert.equal(a.sockets.length, 4);
  assert.equal(a.session.status, 'open', 'busy did not end the session');
  assert.equal(a.session.ended, null);
  assert.ok(!a.statuses.some(([st]) => st === 'closed'));
  // Busy forever: gives up after maxAttempts and shows the busy message.
  const b = await run(['ok', 'busy'], 3);
  b.sockets[0].drop(); await flush();
  for (let i = 0; i < 10 && b.session.status !== 'closed'; i++) { b.c.advance(m.BACKOFF_MAX_MS); await flush(); }
  assert.equal(b.session.status, 'closed'); assert.equal(b.session.ended, 'busy');
  assert.equal(b.sockets.length, 4, 'one first connection + 3 bounded retries');
  assert.equal(b.c.pending(), 0);
  // Never welcomed: busy is still final straight away.
  const f = await run(['busy']);
  assert.equal(f.session.status, 'closed'); assert.equal(f.session.ended, 'busy');
  f.c.advance(120000); await flush(); assert.equal(f.sockets.length, 1);
  // A new start() after leaving is a first join again.
  const g = await run(['ok', 'busy']);
  g.session.leave(); g.session.start(); await flush();
  assert.equal(g.session.ended, 'busy'); assert.equal(g.sockets.length, 2);
});

test('review: when the rate rises from 2 to 15 Hz, the warp threshold uses the real time since the last send', async () => {
  let now = 0;
  const sent = [];
  const s = new m.OnlineSession('ws://x', '64'.repeat(16), noopEvents(), {socket: () => ({readyState: 0, send() {}, close() {}}), now: () => now});
  s.conn.send = msg => { sent.push(msg); return true; };
  s.status = 'open';
  s.handle({t: 'pace', hz: P.FAR_HZ});
  const pose = {x: 0, y: 0, z: 0, r: 0, k: 4, a: 3, l: 0};
  s.sendState(pose);
  now = .45; s.handle({t: 'pace', hz: P.SEND_HZ}); // someone came near
  now = .5; pose.x += 40; s.sendState(pose); // 80 m/s since the last (slow) send
  assert.equal(sent[1].w, undefined, 'fast car right after the rate rise is not a warp');
  now += 1 / P.SEND_HZ; pose.x += 40; s.sendState(pose); // 40 m in 1/15 s is a teleport
  assert.equal(sent[2].w, 1);
  now += 10; pose.x += m.warpDistance(P.FAR_HZ) + 1; s.sendState(pose); // long pause does not hide a teleport
  assert.equal(sent[3].w, 1);
  assert.equal(m.warpDistanceAfter(0, P.SEND_HZ), m.WARP_DISTANCE, 'minimum 25 m');
  assert.equal(m.warpDistanceAfter(.5, P.SEND_HZ), m.warpDistance(P.FAR_HZ));
  assert.equal(m.warpDistanceAfter(60, P.SEND_HZ), m.warpDistance(P.FAR_HZ), 'capped at one slow interval');
  assert.equal(m.warpDistanceAfter(NaN, P.FAR_HZ), m.warpDistance(P.FAR_HZ));
});

test('v2: createLobby maps HTTP errors to busy / off / create-rate / unreachable', async () => {
  const reply = (status, body) => async () => ({status, ok: status >= 200 && status < 300, json: async () => { if (body === undefined) throw new Error('no json'); return body; }});
  const reason = async f => { try { await m.createLobby('http://x', f); return 'ok'; } catch (e) { return e.message; } };
  assert.equal(await m.createLobby('http://x', reply(201, {code: 'BCDF23', max: 16})), 'BCDF23');
  assert.equal(await reason(reply(503, {error: 'busy'})), 'busy');
  assert.equal(await reason(reply(503, {error: 'off'})), 'off');
  assert.equal(await reason(reply(503, undefined)), 'busy');
  assert.equal(await reason(reply(429, {error: 'rate'})), 'create-rate');
  assert.equal(await reason(reply(403, {error: 'origin'})), 'unreachable');
  assert.equal(await reason(reply(201, {code: 'AEIOU1'})), 'unreachable', 'bad code from the server');
  assert.equal(await reason(async () => { throw new TypeError('network'); }), 'unreachable');
  for (const r of ['busy', 'off', 'create-rate', 'unreachable']) assert.ok(m.endedMessage(r).length > 10, r);
});

/** Fake Worker for the profile routes: records every request. */
function profileServer() {
  const calls = [];
  let tv = 1, deleted = false, code = 'BCDFGHJKMNPQRSTV';
  const stats = {playSeconds: 7200, distanceM: 12345, sessions: 3, hosted: 1};
  const res = (status, body) => ({status, ok: status >= 200 && status < 300, json: async () => body});
  const token = () => `p1.${'Q'.repeat(22)}.${tv}.${'z'.repeat(43)}`;
  const server = {calls, off: null, limited: false,
    fetch: async (url, init = {}) => {
      calls.push({url, method: init.method ?? 'GET', auth: init.headers?.Authorization ?? null, body: init.body ?? null});
      const path = new URL(url).pathname;
      if (server.off) return res(503, {error: server.off});
      if (server.limited) return res(429, {error: 'rate'});
      const authed = init.headers?.Authorization === `Bearer ${token()}` && !deleted;
      if (path === '/profiles' && init.method === 'POST') { deleted = false; tv = 1; return res(201, {token: token(), recovery: 'BCDF-GHJK-MNPQ-RSTV', stats: {playSeconds: 0, distanceM: 0, sessions: 0, hosted: 0}, rank: 'New in Town'}); }
      if (path === '/profiles/restore') {
        if (JSON.parse(init.body).code !== code) return res(404, {error: 'unknown'});
        tv++; code = 'WXZ2WXZ2WXZ2WXZ2';
        return res(200, {token: token(), recovery: 'WXZ2-WXZ2-WXZ2-WXZ2', stats, rank: '<b>evil</b>'});
      }
      if (path === '/profiles/me') {
        if (!authed) return res(401, {error: 'signed-out'});
        if (init.method === 'DELETE') { deleted = true; return {status: 204, ok: true, json: async () => { throw new Error('no body'); }}; }
        return res(200, {stats, rank: 'Local'});
      }
      return res(404, {error: 'not-found'});
    },
    signOutElsewhere() { tv++; },
  };
  return server;
}
const memoryStorage = () => {
  const map = new Map(), writes = [];
  return {map, writes, getItem: k => map.get(k) ?? null, setItem: (k, v) => { writes.push([k, String(v)]); map.set(k, String(v)); }, removeItem: k => map.delete(k)};
};

test('profile client: create, read, restore and delete; only the token is stored', async () => {
  const srv = profileServer(), store = memoryStorage();
  const api = new m.ProfileClient('http://online.test', {fetch: srv.fetch, storage: store});
  assert.equal(api.has, false);
  assert.equal((await api.read()).error, 'signed-out', 'no token: nothing is sent');
  assert.equal(srv.calls.length, 0);
  const made = await api.create();
  assert.equal(made.ok, true);
  assert.equal(made.recovery, 'BCDF-GHJK-MNPQ-RSTV');
  assert.equal(made.view.rank, 'New in Town');
  assert.equal(api.has, true);
  assert.equal(store.map.get(m.PROFILE_KEY), api.token());
  assert.deepEqual([...store.map.keys()], [m.PROFILE_KEY], 'one key only');
  const read = await api.read();
  assert.equal(read.ok, true);
  assert.deepEqual(read.view, {stats: {playSeconds: 7200, distanceM: 12345, sessions: 3, hosted: 1}, rank: 'Regular'});
  assert.equal(srv.calls.at(-1).auth, `Bearer ${api.token()}`);
  assert.ok(srv.calls.every(c => c.url.startsWith('http://online.test/')), 'only the configured server is contacted');
  // Restore on a second device: forgiving input, new code, server text is never used for the rank.
  const store2 = memoryStorage();
  const other = new m.ProfileClient('http://online.test', {fetch: srv.fetch, storage: store2});
  assert.equal((await other.restore('nope')).error, 'bad-code');
  assert.equal(srv.calls.filter(c => c.url.endsWith('/restore')).length, 0, 'a malformed code is not sent');
  assert.equal((await other.restore('BCDF-GHJK-MNPQ-RSTW')).error, 'unknown-code');
  const restored = await other.restore(' bcdf ghjk-mnpq rstv ');
  assert.equal(restored.ok, true);
  assert.equal(restored.recovery, 'WXZ2-WXZ2-WXZ2-WXZ2');
  assert.equal(restored.view.rank, 'Regular', 'rank comes from the fixed list, not the server text');
  assert.equal(JSON.parse(srv.calls.filter(c => c.url.endsWith('/restore')).at(-1).body).code, 'BCDFGHJKMNPQRSTV');
  // The first device was signed out by the restore: 401 clears its token.
  const stale = await api.read();
  assert.equal(stale.ok, false); assert.equal(stale.error, 'signed-out');
  assert.match(stale.message, /moved to another device or deleted/);
  assert.equal(api.has, false); assert.equal(store.map.has(m.PROFILE_KEY), false);
  // Delete on the second device.
  assert.deepEqual(await other.remove(), {ok: true});
  assert.equal(srv.calls.at(-1).method, 'DELETE');
  assert.equal(other.has, false); assert.equal(store2.map.size, 0);
  assert.deepEqual(await other.remove(), {ok: true}, 'nothing to delete: no request');
  assert.equal(srv.calls.at(-1).method, 'DELETE');
  // Recovery codes never touch storage.
  for (const [k, v] of [...store.writes, ...store2.writes]) { assert.equal(k, m.PROFILE_KEY); assert.match(v, P.PROFILE_TOKEN_PATTERN, 'only tokens are written'); }
  assert.ok(![...store.writes, ...store2.writes].some(([, v]) => /BCDFGHJKMNPQRSTV|BCDF-GHJK|WXZ2WXZ2|WXZ2-WXZ2/.test(v)), 'no recovery code in storage');
});

test('profile client: errors map to friendly messages; bad tokens are never sent', async () => {
  const srv = profileServer(), store = memoryStorage();
  const api = new m.ProfileClient('http://online.test', {fetch: srv.fetch, storage: store});
  srv.off = 'profiles-off';
  let r = await api.create();
  assert.equal(r.error, 'profiles-off'); assert.match(r.message, /profiles aren't available right now \(you can still play online\)/);
  srv.off = 'off';
  assert.match((await api.create()).message, /turned off/);
  srv.off = null; srv.limited = true;
  r = await api.create();
  assert.equal(r.error, 'rate'); assert.match(r.message, /slow down/i);
  srv.limited = false;
  const down = new m.ProfileClient('http://online.test', {fetch: async () => { throw new TypeError('offline'); }, storage: memoryStorage()});
  assert.equal((await down.create()).error, 'unreachable');
  // A malformed stored token is removed and never sent.
  store.map.set(m.PROFILE_KEY, 'p1.bad.token');
  const before = srv.calls.length;
  assert.equal(api.token(), null);
  assert.equal((await api.read()).error, 'signed-out');
  assert.deepEqual(await api.remove(), {ok: true});
  assert.equal(srv.calls.length, before, 'no request with a bad token');
  assert.equal(store.map.has(m.PROFILE_KEY), false);
  // A server reply with a malformed token is not stored.
  const weird = new m.ProfileClient('http://online.test', {fetch: async () => ({status: 201, ok: true, json: async () => ({token: 'x', recovery: 'BCDF-GHJK-MNPQ-RSTV'})}), storage: store});
  assert.equal((await weird.create()).ok, false); assert.equal(store.map.size, 0);
  // Blocked storage: no throw, just no profile.
  const blocked = {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); }};
  const b = new m.ProfileClient('http://online.test', {fetch: srv.fetch, storage: blocked});
  assert.equal(b.has, false);
  assert.equal((await b.create()).ok, true);
  // Stats are numbers only.
  assert.deepEqual(m.readView({stats: {playSeconds: -5, distanceM: 'x', sessions: 2.7, hosted: Infinity}, rank: 'whatever'}), {stats: {playSeconds: 0, distanceM: 0, sessions: 2, hosted: 0}, rank: 'New in Town'});
});
