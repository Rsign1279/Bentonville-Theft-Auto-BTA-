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
  const inbox = new Map(), closed = [], logs = [], saves = [], credits = [], counts = [], recents = [];
  const sink = {
    send: (conn, msg) => { if (!inbox.has(conn)) inbox.set(conn, []); inbox.get(conn).push(JSON.parse(P.encode(msg))); },
    close: (conn, code, reason) => closed.push({conn, code, reason}),
    log: entry => logs.push(entry),
    save: meta => saves.push(structuredClone(meta)),
    saveRecent: r => recents.push(structuredClone(r)),
    credit: c => credits.push(structuredClone(c)),
    count: n => counts.push(n),
  };
  const core = new m.LobbyCore(m.newMeta(code, max, 0), sink);
  const sid = i => i.toString(16).padStart(32, '0');
  const join = (i, now = 0, profile) => l.core.join(sid(i), `c${i}`, now, profile);
  const got = (i, t) => (inbox.get(typeof i === 'string' ? i : `c${i}`) ?? []).filter(x => !t || x.t === t);
  const clear = () => inbox.clear();
  const l = {core, join, got, clear, closed, logs, saves, sid, credits, counts, recents, sink};
  return l;
}

/** What lobby.ts build() does when the Durable Object wakes from hibernation: a new LobbyCore from
 * the stored meta and rejoin-grace seats (last writes, or the initial ones), with each socket
 * attachment's player record restored. */
function rebuild(l, now, meta0 = m.newMeta('BCDF23', 16, 0)) {
  const core = new m.LobbyCore(structuredClone(l.saves.at(-1) ?? meta0), l.sink);
  for (const r of l.core.players.values()) core.restore(JSON.parse(JSON.stringify(r)));
  core.restoreRecent(l.recents.length ? structuredClone(l.recents.at(-1)) : undefined, now);
  l.core = core;
  return core;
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

// ---------------------------------------------------------------- phase 2: interest management

const ALL_FIELDS = ['a', 'k', 'l', 'p', 'r', 't', 'x', 'y', 'z'];
const isFull = d => JSON.stringify(Object.keys(d).sort()) === JSON.stringify(ALL_FIELDS);
const near = (l, pid) => [...l.core.players.get(pid).near].sort((a, b) => a - b);
/** Drives a player (in a vehicle, 90 m/s cap) to x in steps the speed check allows. */
function drive(l, pid, x, z, now, step = 60) {
  const r = l.core.players.get(pid);
  let cx = r.x, t = now;
  while (Math.abs(x - cx) > 1e-9) { cx += Math.sign(x - cx) * Math.min(step, Math.abs(x - cx)); t += 1000; l.core.message(pid, {t: 'st', s: t, x: cx, z, k: 1, a: 3}, t); }
  return t;
}
function symmetric(l) {
  for (const r of l.core.players.values()) for (const o of l.core.players.values()) {
    if (r === o) continue;
    assert.equal(r.near.includes(o.pid), o.near.includes(r.pid), `near lists of ${r.pid} and ${o.pid} disagree`);
  }
}

test('interest: near within NEAR_ENTER, stays near until NEAR_EXIT, full state on range changes', () => {
  const l = lobby();
  l.join(1); l.join(2); l.join(3);
  l.core.message(1, {t: 'st', s: 1, x: 0, y: 0, z: 0, k: 1, a: 3, l: 0}, 1000);
  l.core.message(2, {t: 'st', s: 1, x: 100, y: 0, z: 0, k: 1, a: 3, l: 0}, 1000);
  l.core.message(3, {t: 'st', s: 1, x: 1000, y: 0, z: 0, k: 1, a: 3, l: 0}, 1000);
  assert.deepEqual(near(l, 1), [2]); assert.deepEqual(near(l, 2), [1]); assert.deepEqual(near(l, 3), []);
  symmetric(l);
  let t = drive(l, 2, P.NEAR_ENTER + 30, 0, 2000);
  assert.deepEqual(near(l, 1), [2], 'between NEAR_ENTER and NEAR_EXIT a near player stays near');
  t = drive(l, 2, P.NEAR_EXIT - 5, 0, t);
  assert.deepEqual(near(l, 1), [2]);
  l.clear();
  t = drive(l, 2, P.NEAR_EXIT + 10, 0, t);
  assert.deepEqual(near(l, 1), []); assert.deepEqual(near(l, 2), []);
  assert.ok(isFull(l.got(1, 'd').at(-1)) && l.got(1, 'd').at(-1).p === 2, 'leaving range: the watcher gets the full state');
  assert.ok(isFull(l.got(2, 'd').at(-1)) && l.got(2, 'd').at(-1).p === 1, 'and the mover gets the other player\'s full state');
  t = drive(l, 2, P.NEAR_ENTER + 20, 0, t, 30);
  assert.deepEqual(near(l, 1), [], 'coming back needs NEAR_ENTER, not NEAR_EXIT');
  l.clear();
  t = drive(l, 2, P.NEAR_ENTER - 10, 0, t, 30);
  assert.deepEqual(near(l, 1), [2]); assert.deepEqual(near(l, 2), [1]);
  assert.ok(l.got(1, 'd').some(isFull) && l.got(2, 'd').some(d => isFull(d) && d.p === 1), 'entering range: both get full state');
  symmetric(l);
});

test('interest: far players get one full update per FAR_UPDATE_MS, then the final position', () => {
  const l = lobby();
  l.join(1); l.join(2);
  l.core.message(1, {t: 'st', s: 1, x: 0, y: 0, z: 0}, 1000);
  l.core.message(2, {t: 'st', s: 1, x: 2000, y: 0, z: 0}, 1000);
  assert.deepEqual(near(l, 1), []);
  l.clear();
  let now = 5000, x = 2000;
  for (let i = 0; i < 45; i++) { x = Math.round((x + .6) * 100) / 100; l.core.message(2, {t: 'st', s: 2 + i, x}, now); now += 66; }
  const seen = l.got(1, 'd');
  assert.ok(seen.length === 3, `3 s of walking far away: ${seen.length} updates`);
  assert.ok(seen.every(isFull), 'far updates carry the full state');
  assert.ok(Math.abs(seen.at(-1).x - x) > .5, 'the last step was not sent yet');
  // Nothing due yet; then the trailing update brings the final position.
  const wait = l.core.flushFar(now);
  assert.ok(wait > 0 && wait <= P.FAR_UPDATE_MS, `flush due in ${wait} ms`);
  assert.equal(l.got(1, 'd').length, 3);
  assert.equal(l.core.flushFar(now + wait), -1);
  assert.equal(l.got(1, 'd').length, 4);
  assert.equal(l.got(1, 'd').at(-1).x, x);
  assert.equal(l.core.flushFar(now + 5000), -1, 'nothing pending after the flush');
  assert.equal(l.got(1, 'd').length, 4);
  assert.equal(l.got(2, 'd').length, 0, 'the mover never gets its own updates');
});

test('interest: near lists stay symmetric through random movement, joins and leaves', () => {
  const l = lobby(32);
  let seed = 3;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 1; i <= 12; i++) l.join(i, i);
  let now = 1000;
  for (let step = 0; step < 600; step++) {
    now += 50;
    const pid = 1 + Math.floor(rnd() * 12);
    if (!l.core.players.has(pid)) { l.join(pid, now); continue; }
    if (rnd() < .02) { l.core.leave(pid, 'left', undefined, now); continue; }
    const r = l.core.players.get(pid);
    const w = rnd() < .05 ? 1 : undefined;
    const x = w ? (rnd() - .5) * 1600 : r.x + (rnd() - .5) * 8, z = w ? (rnd() - .5) * 1600 : r.z + (rnd() - .5) * 8;
    l.core.message(pid, {t: 'st', s: step, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, ...(w ? {w} : {})}, now);
    symmetric(l);
  }
  let farPairs = 0, nearPairs = 0;
  for (const r of l.core.players.values()) {
    for (const o of r.near) assert.ok(l.core.players.has(o), 'near lists only name players still here');
    for (const o of l.core.players.values()) if (o !== r && r.placed && o.placed) {
      const d = Math.hypot(r.x - o.x, r.z - o.z);
      // Positions only change in a move, and every move re-checks the mover against everyone.
      if (d <= P.NEAR_ENTER) assert.ok(r.near.includes(o.pid), `players ${r.pid} and ${o.pid} are ${d.toFixed(0)} m apart but not near`);
      if (d > P.NEAR_EXIT) assert.ok(!r.near.includes(o.pid), `players ${r.pid} and ${o.pid} are ${d.toFixed(0)} m apart but near`);
      if (!r.near.includes(o.pid)) farPairs++; else nearPairs++;
    }
  }
  assert.ok(farPairs > 0 && nearPairs > 0, `the walk produced both near (${nearPairs}) and far (${farPairs}) pairs`);
});

test('interest: new joiners are near everyone until they are placed', () => {
  const l = lobby();
  l.join(1); l.join(2);
  l.core.message(1, {t: 'st', s: 1, x: 0, y: 0, z: 0}, 1000);
  l.core.message(2, {t: 'st', s: 1, x: 3000, y: 0, z: 0}, 1000);
  assert.deepEqual(near(l, 1), []);
  l.join(3, 1500);
  assert.deepEqual(near(l, 3), [1, 2]); assert.deepEqual(near(l, 1), [3]); assert.deepEqual(near(l, 2), [3]);
  l.clear();
  l.core.message(1, {t: 'st', s: 2, x: 1}, 1600);
  assert.deepEqual(l.got(3, 'd'), [{t: 'd', p: 1, x: 1}], 'an unplaced joiner gets plain deltas at full rate');
  l.core.message(3, {t: 'st', s: 1, x: 3010, y: 0, z: 0}, 1700);
  assert.deepEqual(near(l, 3), [2], 'once placed, distance decides');
  assert.deepEqual(near(l, 1), []);
  symmetric(l);
});

test('pace: FAR_HZ when alone or nobody near, SEND_HZ when someone is near', () => {
  const l = lobby();
  l.join(1);
  assert.equal(l.got(1, 'pace').length, 0, 'unplaced players keep the full rate');
  l.core.message(1, {t: 'st', s: 1, x: 0, y: 0, z: 0}, 1000);
  assert.deepEqual(l.got(1, 'pace'), [{t: 'pace', hz: P.FAR_HZ}], 'alone and placed: slow down');
  l.join(2, 1100);
  assert.deepEqual(l.got(1, 'pace').at(-1), {t: 'pace', hz: P.SEND_HZ}, 'a new joiner is near: full rate again');
  l.core.message(2, {t: 'st', s: 1, x: 2000, y: 0, z: 0}, 1200);
  assert.deepEqual(l.got(1, 'pace').at(-1), {t: 'pace', hz: P.FAR_HZ});
  assert.deepEqual(l.got(2, 'pace').at(-1), {t: 'pace', hz: P.FAR_HZ});
  const before = l.got(1, 'pace').length;
  l.core.message(2, {t: 'st', s: 2, x: 2001}, 1300);
  assert.equal(l.got(1, 'pace').length, before, 'pace is only sent when it changes');
  l.core.message(2, {t: 'st', s: 3, x: 50, w: 1}, 1400);
  assert.deepEqual(l.got(1, 'pace').at(-1), {t: 'pace', hz: P.SEND_HZ});
  assert.deepEqual(l.got(2, 'pace').at(-1), {t: 'pace', hz: P.SEND_HZ});
  // A reconnecting socket is told its current pace in the welcome.
  l.core.leave(2, 'left', undefined, 1500);
  assert.deepEqual(l.got(1, 'pace').at(-1), {t: 'pace', hz: P.FAR_HZ}, 'last near player left');
  l.clear();
  l.core.join(l.sid(1), 'c1-new', 1600);
  assert.deepEqual(l.got('c1-new', 'pace'), [{t: 'pace', hz: P.FAR_HZ}]);
});

// ---------------------------------------------------------------- phase 2: progress credit

const PROFILE = {id: 'A'.repeat(22), tv: 1}, OTHER = {id: 'B'.repeat(22), tv: 1};
/** Credit tests use a real-looking clock (0 means "no state message yet" for active time). */
const T = 1_765_000_000_000;

test('credit: active seconds skip long gaps, warps do not count as distance, flushed on leave', () => {
  const l = lobby();
  l.join(1, T, PROFILE);
  assert.equal(l.got(1, 'welcome')[0].pf, 1, 'welcome says the profile is in use');
  l.core.message(1, {t: 'st', s: 1, x: 500, y: 0, z: 500}, T + 0); // placement is a warp: no distance
  l.core.message(1, {t: 'st', s: 2, x: 506, z: 508}, T + 1000); // 10 m
  l.core.message(1, {t: 'st', s: 3, x: 3000, z: 0, w: 1}, T + 2000); // fast travel: no distance
  l.core.message(1, {t: 'st', s: 4, x: 3010, z: 0}, T + 3000); // 10 m
  l.core.message(1, {t: 'st', s: 5, x: 3010.5, z: 0}, T + 3000 + m.ACTIVE_GAP_MS + 1); // gap: time not counted
  l.core.message(1, {t: 'st', s: 6, x: 3011, z: 0}, T + 3000 + m.ACTIVE_GAP_MS + 1001);
  assert.equal(l.credits.length, 0, 'nothing written while playing a short session');
  l.core.leave(1, 'left', undefined, T + 20000);
  assert.deepEqual(l.credits, [{profile: PROFILE, seconds: 4, meters: 21, sessions: 0, hosted: 1}], `a session needs ${m.SESSION_MIN_SECONDS} s of active play`);
});

test('credit: sessions counted once, hosted only for the creator, periodic flush, none without a profile', () => {
  const l = lobby();
  l.join(1, T, PROFILE); l.join(2, T, OTHER); l.join(3, T);
  assert.equal('pf' in l.got(3, 'welcome')[0], false);
  let now = T;
  for (const pid of [1, 2, 3]) l.core.message(pid, {t: 'st', s: 0, x: pid * 1000, y: 0, z: 0}, now);
  for (let i = 1; i <= m.CREDIT_EVERY_SECONDS + 5; i++) {
    now = T + i * 1000;
    for (const pid of [1, 2, 3]) l.core.message(pid, {t: 'st', s: i, x: pid * 1000 + (i % 2)}, now);
  }
  const first = l.credits.filter(c => c.profile.id === PROFILE.id);
  assert.equal(first.length, 1, 'long sessions write progress every CREDIT_EVERY_SECONDS');
  assert.deepEqual({...first[0], profile: undefined}, {profile: undefined, seconds: m.CREDIT_EVERY_SECONDS, meters: m.CREDIT_EVERY_SECONDS, sessions: 1, hosted: 1});
  const other = l.credits.filter(c => c.profile.id === OTHER.id);
  assert.equal(other[0].hosted, 0, 'joining someone else\'s lobby is not hosting');
  assert.equal(other[0].sessions, 1);
  l.core.leave(1, 'left', undefined, now); l.core.leave(2, 'left', undefined, now); l.core.leave(3, 'left', undefined, now);
  const last = l.credits.filter(c => c.profile.id === PROFILE.id).at(-1);
  assert.deepEqual(last, {profile: PROFILE, seconds: 5, meters: 5, sessions: 0, hosted: 0}, 'the session and hosting are counted once');
  assert.ok(l.credits.every(c => c.profile.id !== undefined), 'no credit without a profile');
  assert.equal(l.credits.length, 4);
  // A short visit with no play time is not a session and writes nothing.
  const quiet = lobby();
  quiet.join(1, T, PROFILE); quiet.join(2, T, OTHER);
  quiet.core.leave(2, 'left', undefined, T);
  assert.deepEqual(quiet.credits, []);
});

test('credit: one seat per profile per lobby; reconnecting with a newer token flushes to the old one', () => {
  const l = lobby();
  l.join(1, T, PROFILE);
  l.join(2, T, PROFILE);
  assert.equal('pf' in l.got(2, 'welcome')[0], false, 'a copied token in a second seat earns nothing');
  assert.equal(l.core.players.get(2).profile, undefined);
  l.core.message(1, {t: 'st', s: 1, x: 0, y: 0, z: 0}, T + 0);
  l.core.message(1, {t: 'st', s: 2, x: 3, z: 4}, T + 1000);
  const newer = {...PROFILE, tv: 2};
  l.core.join(l.sid(1), 'c1b', T + 1500, newer);
  assert.deepEqual(l.credits, [{profile: PROFILE, seconds: 1, meters: 5, sessions: 0, hosted: 1}]);
  assert.deepEqual(l.core.players.get(1).profile, newer);
  assert.equal(l.got('c1b', 'welcome').at(-1).pf, 1);
  l.core.message(1, {t: 'st', s: 3, x: 6, z: 8}, T + 2000);
  l.core.join(l.sid(1), 'c1c', T + 2500);
  assert.equal(l.core.players.get(1).profile, undefined, 'a hello without a token signs the seat out');
  assert.equal('pf' in l.got('c1c', 'welcome').at(-1), false);
  assert.deepEqual(l.credits.at(-1), {profile: newer, seconds: 1, meters: 5, sessions: 0, hosted: 0});
});

test('restore() back-fills records saved by an older build', () => {
  const l = lobby();
  l.join(1); l.join(2);
  l.core.message(1, {t: 'st', s: 1, x: 0, y: 0, z: 0}, 1000);
  const old = JSON.parse(JSON.stringify([...l.core.players.values()]));
  for (const r of old) for (const k of ['near', 'farAt', 'farPend', 'pace', 'pendSeconds', 'pendMeters', 'lastSt', 'counted', 'hosted', 'active']) delete r[k];
  const fresh = lobby();
  for (const r of old) fresh.core.restore(r);
  const r1 = fresh.core.players.get(1);
  assert.deepEqual([r1.near, r1.farAt, r1.farPend, r1.pace, r1.pendSeconds, r1.pendMeters, r1.lastSt, r1.counted, r1.hosted, r1.active], [[], 0, false, P.SEND_HZ, 0, 0, 0, false, false, 0]);
  fresh.core.message(1, {t: 'st', s: 2, x: 1}, 2000);
  fresh.core.message(2, {t: 'st', s: 1, x: 2, y: 0, z: 0}, 2000);
  symmetric(fresh);
  assert.deepEqual(near(fresh, 1), [2], 'interest recovers on the next move');
  assert.equal(fresh.core.size, 2);
});

test('count() reports the player total on every join and leave', () => {
  const l = lobby();
  l.join(1); l.join(2); l.join(3);
  l.core.leave(2, 'left');
  l.core.message(1, {t: 'host', a: 'kick', p: 3}, 0);
  assert.deepEqual(l.counts, [1, 2, 3, 2, 1]);
  l.core.join(l.sid(1), 'c1b', 10); // a reconnect is not a new player
  assert.deepEqual(l.counts, [1, 2, 3, 2, 1]);
});

test('a full player record (profile, 31 near players) fits a 2 KiB WebSocket attachment', () => {
  const l = lobby(32);
  for (let i = 1; i <= 32; i++) l.join(i, 1_765_000_000_000 + i, {id: String(i).padStart(22, 'x'), tv: 999_999_999});
  let now = 1_765_000_000_000 + 100;
  for (let i = 1; i <= 32; i++) l.core.message(i, {t: 'st', s: 1, x: -5999.99 + i / 7, y: 2999.99, z: -5999.99 + i / 3, r: -3.141, k: 6, a: 6, l: 1}, now += 7);
  for (let i = 1; i <= 32; i++) { l.core.message(i, {t: 'st', s: 2147483647, x: -5998.01 + i / 7, k: 6}, now += 13); l.core.message(i, {t: 'chat', id: 8}, now); }
  let biggest = 0;
  for (const r of l.core.players.values()) {
    assert.equal(r.near.length, 31);
    r.pendSeconds += 1 / 3; r.pendMeters += 2 / 3; r.active += 123456.789 + 1 / 3;
    biggest = Math.max(biggest, new TextEncoder().encode(JSON.stringify({conn: crypto.randomUUID(), opened: r.joined, player: r})).length);
  }
  assert.ok(biggest < 2048, `largest attachment is ${biggest} bytes`);
});

test('hibernation: the rejoin grace survives a wake, and kicks still remove it', () => {
  const l = lobby();
  l.join(1, 0); l.join(2, 0); l.join(3, 0);
  l.core.message(1, {t: 'host', a: 'lock'}, 100);
  assert.equal(l.recents.length, 0, 'joining writes no grace list');
  l.core.leave(3, 'dropped', 'c3', 1000);
  assert.equal(l.recents.length, 1, 'one write when a player drops');
  // Without the saved list (the old behaviour) the dropped player would be locked out.
  const forgetful = new m.LobbyCore(structuredClone(l.saves.at(-1)), l.sink);
  for (const r of l.core.players.values()) forgetful.restore(JSON.parse(JSON.stringify(r)));
  assert.deepEqual(forgetful.join(l.sid(3), 'x', 20000), {error: 'locked'});
  rebuild(l, 20000);
  assert.deepEqual(l.core.join(l.sid(3), 'c3b', 20000), {pid: 3}, 'same seat after the lobby woke');
  assert.equal(l.recents.length, 1, 'a graced rejoin writes nothing');
  // The host kicks them: the grace entry is removed from storage too, so a wake cannot let them back.
  l.core.message(1, {t: 'host', a: 'kick', p: 3}, 21000);
  assert.equal(l.recents.length, 2);
  assert.deepEqual(l.recents.at(-1), {});
  rebuild(l, 22000);
  assert.deepEqual(l.core.join(l.sid(3), 'c3c', 22000), {error: 'locked'});
  // Expired entries are pruned on save and ignored on restore.
  l.core.leave(2, 'left', undefined, 30000);
  l.core.leave(1, 'dropped', 'c1', 30000 + m.REJOIN_GRACE * 1000 + 1);
  assert.deepEqual(Object.keys(l.recents.at(-1)), [l.core.sidKey(l.sid(1))], 'only the fresh entry is kept');
  const old = lobby();
  old.core.restoreRecent({[old.core.sidKey(old.sid(5))]: [5, 0]}, m.REJOIN_GRACE * 1000 + 1);
  old.core.meta.locked = true;
  assert.deepEqual(old.core.join(old.sid(5), 'c5', m.REJOIN_GRACE * 1000 + 1), {error: 'locked'});
  old.core.restoreRecent({bad: 'x', worse: [1, 'y']}, 0);
  assert.deepEqual(old.core.join(old.sid(6), 'c6', 0), {error: 'locked'}, 'malformed saved entries are ignored');
});

test('hibernation: the shared clock is not written again on every wake', () => {
  const l = lobby();
  l.join(1, 0); l.join(2, 0);
  const base = l.saves.length;
  // The host syncs the clock every 30 s and the lobby hibernates in between, for 4 minutes.
  for (let t = 200000; t < 440000; t += 30000) { rebuild(l, t); l.core.message(1, {t: 'world', h: (t / 60000) % 24, rw: 0}, t); }
  const writes = l.saves.length - base;
  assert.ok(writes >= 4 && writes <= 5, `world writes across 8 wakes: ${writes}`);
  assert.equal(typeof l.saves.at(-1).worldAt, 'number');
});

test('hibernation: only the first player ever is credited as the lobby creator', () => {
  const l = lobby();
  l.join(1, T, PROFILE);
  assert.equal(l.saves.at(-1).creatorCredited, true, 'saved with the first host write (no extra write)');
  assert.equal(l.saves.length, 1);
  l.core.leave(1, 'left', undefined, T + 1000);
  assert.equal(l.core.meta.host, 0);
  rebuild(l, T + 2000);
  const later = l.join(2, T + 2000, OTHER);
  assert.equal(l.core.players.get(later.pid).hosted, false, 'a later player in an emptied lobby is not the creator');
  // Same without a wake.
  const s = lobby();
  s.join(1, T); s.core.leave(1, 'left', undefined, T);
  assert.equal(s.core.players.get(s.join(2, T, OTHER).pid).hosted, false);
  // A lobby saved by an older build without the flag: an existing host means the creator was credited.
  const legacy = new m.LobbyCore({...m.newMeta('BCDF23', 16, 0), host: 4}, s.sink);
  assert.equal(legacy.meta.creatorCredited, true);
  assert.equal(new m.LobbyCore(m.newMeta('BCDF23', 16, 0), s.sink).meta.creatorCredited, false);
  // LobbyMeta stays small even with a full block list.
  const big = lobby();
  big.join(1, T);
  big.core.meta.blocked = Array.from({length: m.BLOCK_LIST_LIMIT}, (_, i) => big.core.sidKey(big.sid(1000 + i)));
  big.core.message(1, {t: 'world', h: 23.999, rw: 1}, T);
  assert.ok(JSON.stringify(big.core.meta).length < 4096, `meta is ${JSON.stringify(big.core.meta).length} bytes`);
});

test('credit: a session counts only after SESSION_MIN_SECONDS of active play; join/leave loops write nothing', () => {
  assert.equal(m.SESSION_MIN_SECONDS, 30);
  const l = lobby();
  l.join(1, T); // the creator, no profile
  for (let i = 0; i < 20; i++) { l.join(2, T + i * 100, OTHER); l.core.leave(2, 'left', undefined, T + i * 100 + 50); }
  assert.deepEqual(l.credits, [], 'no sessions farmed, no database writes');
  l.join(2, T + 5000, OTHER);
  let now = T + 5000;
  for (let i = 0; i <= m.SESSION_MIN_SECONDS - 2; i++) l.core.message(2, {t: 'st', s: i, x: 0, y: 0, z: 0}, now = T + 5000 + i * 1000);
  l.core.join(l.sid(2), 'c2b', now, {...OTHER, tv: 2}); // token refresh flushes the progress so far
  assert.deepEqual(l.credits.at(-1), {profile: OTHER, seconds: m.SESSION_MIN_SECONDS - 2, meters: 0, sessions: 0, hosted: 0}, 'not yet a session');
  l.core.message(2, {t: 'st', s: 99, x: 1}, now += 1000);
  l.core.message(2, {t: 'st', s: 100, x: 2}, now += 1000);
  l.core.leave(2, 'dropped', 'c2b', now);
  assert.deepEqual(l.credits.at(-1), {profile: {...OTHER, tv: 2}, seconds: 2, meters: 2, sessions: 1, hosted: 0}, 'counted once 30 s are reached');
});

test('player cap (busy): new players are refused, own and just-dropped seats are not', () => {
  const l = lobby();
  l.join(1, 0); l.join(2, 0);
  assert.deepEqual(l.core.join(l.sid(3), 'c3', 0, undefined, true), {error: 'busy'});
  assert.deepEqual(l.core.join(l.sid(2), 'c2b', 10, undefined, true), {pid: 2}, 'a reconnect takes over its seat');
  l.core.leave(2, 'dropped', 'c2b', 100);
  rebuild(l, 200);
  assert.deepEqual(l.core.join(l.sid(2), 'c2c', 200, undefined, true), {pid: 2}, 'a dropped player gets back in within the grace');
  l.core.leave(2, 'dropped', 'c2c', 300);
  assert.deepEqual(l.core.join(l.sid(2), 'c2d', 300 + m.REJOIN_GRACE * 1000 + 1, undefined, true), {error: 'busy'});
  assert.ok(P.FATAL_ERRORS.includes('busy'), 'still fatal for a first join (the client decides once it had a seat)');
});
