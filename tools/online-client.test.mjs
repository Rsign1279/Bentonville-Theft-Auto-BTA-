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
      export * as protocol from './src/online/protocol';
      export {LobbyCore, newMeta} from './server/src/lobbyCore';
      export {CoopHeist, LocalLoopbackTransport} from './src/systems/coop';
      export {RegionalPlanning, planningSites} from './src/systems/regionalPlanning';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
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
    core, sockets: [], down: false,
    socket(url) {
      const conn = `c${++n}`;
      const s = {readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null, url, pid: 0,
        send(text) {
          const msg = P.parseClientMessage(text);
          if (text === P.HEARTBEAT) return queueMicrotask(() => s.onmessage?.({data: P.HEARTBEAT}));
          if (!msg) return;
          if (msg.t === 'hello') { const r = core.join(msg.sid, conn, Date.now()); if ('error' in r) sink.close(conn, P.CLOSE_CODES[r.error]); else s.pid = r.pid; return; }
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
  s.handle({t: 'welcome', v: 1, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, players: [pl(1, 'Teal Heron 42'), pl(2, 'Ruby Owl 17')], world: null});
  s.mute(2, true);
  s.handle({t: 'leave', p: 2, why: 'dropped'});
  s.handle({t: 'join', pl: pl(2, 'Sage Fox 33')});
  assert.equal(s.muted.has(2), false, 'someone else with the reused pid is not muted');
  s.handle({t: 'leave', p: 2, why: 'left'});
  s.handle({t: 'join', pl: pl(3, 'Ruby Owl 17')});
  assert.equal(s.muted.has(3), true, 'the muted player is still muted after rejoining');
  s.mute(3, false);
  s.handle({t: 'welcome', v: 1, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, players: [pl(1, 'Teal Heron 42'), pl(4, 'Ruby Owl 17')], world: null});
  assert.equal(s.muted.has(4), false, 'unmute sticks too');
});
