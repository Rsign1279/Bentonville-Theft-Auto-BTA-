import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './server/src/lobbyCore'; export * as protocol from './src/online/protocol'; export * as rate from './src/online/tokenBucket';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const {protocol: P} = m;

/** A lobby wired to an in-memory sink that records everything per connection. */
function lobby(max = 16, code = 'BCDF23') {
  const inbox = new Map(), closed = [], logs = [], saves = [];
  const sink = {
    send: (conn, msg) => { if (!inbox.has(conn)) inbox.set(conn, []); inbox.get(conn).push(JSON.parse(P.encode(msg))); },
    close: (conn, code, reason) => closed.push({conn, code, reason}),
    log: entry => logs.push(entry),
    save: meta => saves.push(structuredClone(meta)),
  };
  const core = new m.LobbyCore(m.newMeta(code, max, 0), sink);
  const sid = i => i.toString(16).padStart(32, '0');
  const join = (i, now = 0) => core.join(sid(i), `c${i}`, now);
  const got = (i, t) => (inbox.get(`c${i}`) ?? []).filter(x => !t || x.t === t);
  const clear = () => inbox.clear();
  return {core, join, got, clear, closed, logs, saves, sid};
}

test('join, snapshot and leave', () => {
  const l = lobby();
  assert.deepEqual(l.join(1), {pid: 1});
  assert.deepEqual(l.join(2), {pid: 2});
  const w = l.got(2, 'welcome')[0];
  assert.equal(w.you, 2); assert.equal(w.host, 1); assert.equal(w.players.length, 2);
  for (const p of w.players) assert.match(p.n, P.NAME_PATTERN);
  assert.equal(l.got(1, 'join')[0].pl.p, 2);
  assert.equal(l.got(2, 'join').length, 0, 'no join echo to the joiner');
  // Names are stable for a session id within a lobby, and never include the raw session id.
  assert.ok(!JSON.stringify(w).includes(l.sid(1)));
  l.core.leave(2, 'left');
  assert.deepEqual(l.got(1, 'leave').at(-1), {t: 'leave', p: 2, why: 'left'});
  assert.equal(l.core.size, 1);
});

test('capacity defaults to 16 and is configurable', () => {
  const l = lobby();
  for (let i = 1; i <= 16; i++) assert.ok('pid' in l.join(i));
  assert.deepEqual(l.join(17), {error: 'full'});
  const small = lobby(3);
  for (let i = 1; i <= 3; i++) small.join(i);
  assert.deepEqual(small.join(4), {error: 'full'});
  assert.equal(m.newMeta('BCDF23', 99).max, P.MAX_PLAYERS_LIMIT);
  assert.equal(m.newMeta('BCDF23', 0).max, P.MIN_PLAYERS_LIMIT);
  assert.equal(m.newMeta('BCDF23').max, 16);
});

test('state deltas are relayed to others only, unchanged fields are not', () => {
  const l = lobby();
  l.join(1); l.join(2); l.join(3); l.clear();
  l.core.message(1, {t: 'st', s: 1, x: 5, y: 0, z: 5, r: 0, k: 0, a: 1, l: 0}, 100);
  assert.equal(l.got(1, 'd').length, 0);
  assert.deepEqual(l.got(2, 'd')[0], {t: 'd', p: 1, x: 5, z: 5, a: 1});
  l.core.message(1, {t: 'st', s: 2, x: 5.5, y: 0, z: 5}, 200);
  assert.deepEqual(l.got(3, 'd')[1], {t: 'd', p: 1, x: 5.5});
  l.core.message(1, {t: 'st', s: 3, x: 5.5}, 300);
  assert.equal(l.got(3, 'd').length, 2, 'nothing changed, nothing sent');
});

test('teleports and impossible speeds are clamped; warps are rate-limited', () => {
  const l = lobby();
  l.join(1); l.join(2);
  l.core.message(1, {t: 'st', s: 1, x: 0, z: 0}, 0); // first placement is free
  l.core.message(1, {t: 'st', s: 2, x: 0, z: 0}, 10000); // stand still: bank the full burst
  l.clear();
  // On foot for 1/15 s: a 500 m jump is clamped to the banked burst (14 m/s * 1.5 s + 3 m).
  l.core.message(1, {t: 'st', s: 3, x: 500, z: 0}, 10066);
  const fix = l.got(1, 'fix')[0];
  assert.ok(fix && fix.x > 20 && fix.x < 26, `clamped to ${fix?.x}`);
  assert.equal(l.got(2, 'd')[0].x, fix.x, 'others see the clamped position');
  // Budget exhausted: next step can only move at foot speed.
  l.core.message(1, {t: 'st', s: 4, x: 500, z: 0}, 10166);
  assert.ok(l.core.players.get(1).x - fix.x <= 14 * .1 + 1e-6);
  // Normal driving speed passes untouched.
  const p = l.core.players.get(1);
  let x = p.x, now = 20000;
  l.core.message(1, {t: 'st', s: 5, x, k: 1, a: 3}, now);
  l.clear();
  for (let i = 0; i < 30; i++) { now += 66; x += 35 * .066; l.core.message(1, {t: 'st', s: 6 + i, x}, now); }
  assert.equal(l.got(1, 'fix').length, 0, '35 m/s in a car is allowed');
  // Bursty delivery (lag spike) is absorbed by the banked budget.
  now += 1000; l.core.message(1, {t: 'st', s: 40, x: x + 30}, now);
  l.core.message(1, {t: 'st', s: 41, x: x + 32}, now + 5);
  assert.equal(l.got(1, 'fix').length, 0, 'jitter is tolerated');
  // Respawn/fast travel with the warp flag: allowed, but only 2 then 1 every 2 s.
  l.clear();
  l.core.message(1, {t: 'st', s: 50, x: 3000, w: 1}, now + 100);
  l.core.message(1, {t: 'st', s: 51, x: -3000, w: 1}, now + 200);
  l.core.message(1, {t: 'st', s: 52, x: 3000, w: 1}, now + 300);
  assert.equal(l.got(1, 'fix').length, 1, 'third warp in a row is clamped');
  // Height and world bounds.
  l.core.message(1, {t: 'st', s: 60, y: 2999}, now + 400);
  assert.ok(l.core.players.get(1).y <= P.HEIGHT_MAX);
});

test('host migration goes to the longest-connected player', () => {
  const l = lobby();
  l.join(1, 0); l.join(2, 10); l.join(3, 20);
  l.core.leave(2, 'left');
  assert.equal(l.core.meta.host, 1);
  l.clear();
  l.core.leave(1, 'dropped');
  assert.equal(l.core.meta.host, 3);
  assert.deepEqual(l.got(3, 'host')[0], {t: 'host', p: 3});
  assert.equal(l.saves.at(-1).host, 3, 'host change is persisted');
  l.core.leave(3, 'left');
  assert.equal(l.core.meta.host, 0);
  assert.deepEqual(l.join(4, 30), {pid: 1});
  assert.equal(l.core.meta.host, 1, 'first player into an empty lobby hosts');
});

test('only the host can kick, block and lock; blocks stick, kicks do not', () => {
  const l = lobby();
  l.join(1); l.join(2); l.join(3);
  l.core.message(2, {t: 'host', a: 'kick', p: 3}, 0);
  l.core.message(2, {t: 'host', a: 'lock'}, 0);
  assert.equal(l.core.size, 3); assert.equal(l.core.meta.locked, false);
  l.core.message(1, {t: 'host', a: 'kick', p: 1}, 0);
  assert.equal(l.core.size, 3, 'host cannot kick themself');
  l.core.message(1, {t: 'host', a: 'kick', p: 3}, 0);
  assert.equal(l.core.size, 2);
  assert.deepEqual(l.got(3, 'err')[0], {t: 'err', code: 'kicked'});
  assert.deepEqual(l.closed.at(-1), {conn: 'c3', code: P.CLOSE_CODES.kicked, reason: 'kicked'});
  assert.deepEqual(l.got(2, 'leave').at(-1), {t: 'leave', p: 3, why: 'kicked'});
  assert.ok('pid' in l.join(3), 'a kicked player may come back');
  l.core.message(1, {t: 'host', a: 'block', p: 3}, 1000);
  assert.deepEqual(l.join(3), {error: 'blocked'});
  assert.equal(l.core.meta.blocked.length, 1);
  assert.ok(!l.core.meta.blocked.includes(l.sid(3)), 'only a hash of the session id is stored');
  assert.ok(l.logs.some(e => e.type === 'blocked'));
  l.core.message(1, {t: 'host', a: 'lock'}, 2000);
  assert.equal(l.core.meta.locked, true);
  assert.deepEqual(l.got(2, 'lock').at(-1), {t: 'lock', on: true});
  assert.deepEqual(l.join(9), {error: 'locked'});
  l.core.message(1, {t: 'host', a: 'unlock'}, 3000);
  assert.ok('pid' in l.join(9));
});

test('a dropped player can rejoin a locked lobby within the grace period, same seat and name', () => {
  const l = lobby();
  l.join(1, 0); l.join(2, 0);
  const name = l.core.players.get(2).name;
  l.core.message(1, {t: 'host', a: 'lock'}, 0);
  l.core.leave(2, 'dropped', 'c2', 1000);
  assert.deepEqual(l.core.join(l.sid(2), 'c2b', 5000), {pid: 2});
  assert.equal(l.core.players.get(2).name, name);
  l.core.leave(2, 'dropped', 'c2b', 6000);
  assert.deepEqual(l.core.join(l.sid(2), 'c2c', 6000 + m.REJOIN_GRACE * 1000 + 1), {error: 'locked'});
});

test('reconnecting with the same session id replaces the old socket', () => {
  const l = lobby();
  l.join(1); l.join(2);
  assert.deepEqual(l.core.join(l.sid(2), 'c2-new', 10), {pid: 2});
  assert.deepEqual(l.closed.at(-1), {conn: 'c2', code: P.CLOSE_CODES.replaced, reason: 'replaced'});
  assert.equal(l.core.size, 2);
  assert.equal(l.core.leave(2, 'dropped', 'c2'), false, 'the stale socket closing does not remove the new one');
  assert.equal(l.core.size, 2);
});

test('quick chat: ids only, broadcast to everyone, rate-limited', () => {
  const l = lobby();
  l.join(1); l.join(2); l.clear();
  for (let i = 0; i < 6; i++) l.core.message(1, {t: 'chat', id: 0}, 0);
  assert.equal(l.got(2, 'chat').length, 3, 'burst of 3');
  assert.equal(l.got(1, 'chat').length, 3, 'sender sees own line');
  l.core.message(1, {t: 'chat', id: 2}, 2100);
  assert.deepEqual(l.got(2, 'chat').at(-1), {t: 'chat', p: 1, id: 2});
});

test('reports are logged with a reason enum and no session ids', () => {
  const l = lobby();
  l.join(1); l.join(2);
  l.core.message(1, {t: 'rep', p: 2, r: 0}, 0);
  l.core.message(1, {t: 'rep', p: 1, r: 0}, 0);
  l.core.message(1, {t: 'rep', p: 99, r: 0}, 0);
  assert.equal(l.logs.length, 1);
  assert.equal(l.logs[0].reason, 'unkind');
  assert.equal(l.logs[0].reported, l.core.players.get(2).name);
  assert.ok(!JSON.stringify(l.logs).includes(l.sid(1)) && !JSON.stringify(l.logs).includes(l.sid(2)));
  assert.deepEqual(l.got(1, 'ack')[0], {t: 'ack', what: 'report'});
  for (let i = 0; i < 5; i++) l.core.message(1, {t: 'rep', p: 2, r: 1}, 10);
  assert.equal(l.logs.length, 1, 'reports are rate-limited (3 per burst, invalid ones count)');
  for (let i = 0; i < 5; i++) l.core.message(1, {t: 'rep', p: 2, r: 1}, 20010);
  assert.equal(l.logs.length, 2, 'then one every 20 seconds');
  assert.equal(l.logs[1].reason, 'spam');
});

test('flooding drops messages and then disconnects', () => {
  const l = lobby();
  l.join(1); l.join(2); l.clear();
  let now = 0;
  for (let i = 0; i < 2000 && l.core.players.has(2); i++) l.core.message(2, {t: 'st', s: i, x: (i % 2) * .5}, now);
  assert.ok(!l.core.players.has(2), 'flooder removed');
  assert.ok(l.got(2, 'err').some(e => e.code === 'rate'));
  assert.equal(l.closed.at(-1).code, P.CLOSE_CODES.rate);
  // A normal 15 Hz sender is never limited.
  for (let i = 0; i < 15 * 60; i++) { now += 1000 / 15; l.core.message(1, {t: 'st', s: i, x: Math.sin(i) * .5}, now); }
  assert.ok(l.core.players.has(1));
  assert.equal(l.core.players.get(1).strikes, 0);
});

test('world settings and relay messages follow seat rules', () => {
  const l = lobby();
  l.join(1); l.join(2); l.join(3); l.clear();
  l.core.message(2, {t: 'world', h: 3, rw: 1}, 0);
  assert.equal(l.got(1, 'world').length, 0, 'guests cannot set the world');
  l.core.message(1, {t: 'world', h: 21.5, rw: 0}, 0);
  assert.deepEqual(l.got(2, 'world')[0], {t: 'world', h: 21.5, rw: 0});
  assert.deepEqual(l.core.meta.world, {h: 21.5, rw: 0});
  const intent = {type: 'intent', from: 'spoofed', seq: 1, intent: {type: 'symbol', symbol: 'leaf'}};
  l.core.message(2, {t: 'coop', m: intent}, 0);
  assert.deepEqual(l.got(1, 'coop')[0], {t: 'coop', p: 2, m: {...intent, from: 'p2'}}, 'intent goes to host, sender stamped');
  assert.equal(l.got(3, 'coop').length, 0);
  l.core.message(1, {t: 'coop', m: intent}, 0);
  assert.equal(l.got(1, 'coop').length, 1, 'host intents are not echoed');
  const snap = {type: 'snapshot', from: 'me', seq: 2, tick: 1, board: {symbols: ['leaf'], index: 0, seconds: 0}};
  l.core.message(2, {t: 'coop', m: snap}, 0);
  assert.equal(l.got(3, 'coop').length, 0, 'only the host shares the board');
  l.core.message(1, {t: 'coop', m: snap}, 0);
  assert.equal(l.got(2, 'coop').length, 1); assert.equal(l.got(3, 'coop').length, 1);
});

test('a lobby never echoes into another lobby', () => {
  const a = lobby(16, 'BCDF23'), b = lobby(16, 'GHJK45');
  a.join(1); a.join(2); b.join(1); b.join(2); a.clear(); b.clear();
  a.core.message(1, {t: 'chat', id: 0}, 0);
  assert.equal(b.got(2).length, 0);
  // Same browser in two lobbies gets different hashed ids.
  assert.notEqual(a.core.sidKey(a.sid(1)), b.core.sidKey(b.sid(1)));
});

test('review: shared clock and repeated lock do not burn storage writes', () => {
  const L = lobby();
  L.join(1); L.join(2);
  const base = L.saves.length;
  // Host re-sends the clock every 5 s for 10 minutes: at most one write a minute.
  for (let t = 1000; t <= 600000; t += 5000) L.core.message(1, {t: 'world', h: Math.round((t / 60000) % 24 * 1000) / 1000, rw: 0}, t);
  const worldWrites = L.saves.length - base;
  assert.ok(worldWrites >= 10 && worldWrites <= 11, `world writes: ${worldWrites}`);
  assert.equal(L.core.meta.world.h, Math.round((596000 / 60000) % 24 * 1000) / 1000, 'latest clock is kept in memory');
  L.core.message(1, {t: 'world', h: 1, rw: 1}, 600500);
  assert.equal(L.saves.at(-1).world.rw, 1, 'flipping the regional switch is saved immediately');
  const before = L.saves.length;
  L.clear();
  L.core.message(1, {t: 'host', a: 'lock'}, 700000);
  L.core.message(1, {t: 'host', a: 'lock'}, 702000);
  L.core.message(1, {t: 'host', a: 'lock'}, 704000);
  assert.equal(L.saves.length - before, 1, 'repeated lock writes once');
  assert.equal(L.got(2, 'lock').length, 1, 'and broadcasts once');
});

test('review: generated names never use loaded numbers', () => {
  for (let s = 0; s < 256 * 90 * 2; s += 256) {
    const n = Number(P.displayName(s).split(' ')[2]);
    assert.ok(!P.BLOCKED_NAME_NUMBERS.includes(n) && n >= 10 && n <= 99, `name number ${n}`);
    assert.match(P.displayName(s), P.NAME_PATTERN);
  }
});
