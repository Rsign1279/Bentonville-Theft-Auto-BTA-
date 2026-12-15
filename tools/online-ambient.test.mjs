import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/online/ambient'; export * as protocol from './src/online/protocol'; export * as rate from './src/online/tokenBucket';
      export {OnlineSession} from './src/online/session'; export {LobbyCore, newMeta} from './server/src/lobbyCore';
      export {InterpolationBuffer} from './src/online/interpolation'; export * from './src/online/version'; export * from './src/online/mapIdentity';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const {protocol: P} = m;

const snap = (n = 1, extra = {}) => ({t: 'amb', n, c: [[1, 1, 10.04, -20.06, 1.234]], o: [[2, 0, 5, 6, -3.5]], d: [[3, 7.77, 8.88, 0]], ...extra});
const parse = o => P.parseClientMessage(JSON.stringify(o));

test('protocol versions are bumped for the ambient message', () => {
  assert.equal(m.PROTOCOL_VERSION, 4);
  assert.equal(m.REPLICA_PROTOCOL_VERSION, 5);
  assert.equal(m.protocolForMap(undefined), 4);
});

test('amb encodes, parses and rounds: positions 0.1 m, yaw 0.01 rad wrapped', () => {
  const out = parse(snap());
  assert.deepEqual(out, {t: 'amb', n: 1, c: [[1, 1, 10, -20.1, 1.23]], o: [[2, 0, 5, 6, 2.78]], d: [[3, 7.8, 8.9, 0]]});
  const big = parse(snap(1, {c: [[1, 1, 0, 0, 7]]}));
  assert.ok(Math.abs(big.c[0][4] - (7 - Math.PI * 2)) < .01);
  assert.deepEqual(P.parseClientMessage(P.encode(out)), out);
  assert.deepEqual(parse({t: 'amb', n: 0, c: [], o: [], d: []}), {t: 'amb', n: 0, c: [], o: [], d: []});
  // Unknown fields are dropped.
  assert.deepEqual(Object.keys(parse(snap(1, {hp: 9, name: 'x'}))).sort(), ['c', 'd', 'n', 'o', 't']);
});

test('amb validation: ranges, caps, duplicates, shapes, rooms', () => {
  const bad = [
    {n: -1}, {n: 65536}, {n: 1.5}, {n: 'x'}, {c: null}, {c: 'x'}, {o: {}}, {d: 5},
    {c: [[1, 0, 0, 0, 0]]}, {c: [[1, 6, 0, 0, 0]]}, {c: [[1, 1.5, 0, 0, 0]]}, {c: [[256, 1, 0, 0, 0]]}, {c: [[-1, 1, 0, 0, 0]]},
    {c: [[1, 1, 1e9, 0, 0]]}, {c: [[1, 1, 0, 'a', 0]]}, {c: [[1, 1, 0, 0, null]]}, {c: [[1, 1, 0, 0]]}, {c: [[1, 1, 0, 0, 0, 0]]}, {c: [1, 1, 0, 0, 0]},
    {c: [[1, 1, 0, 0, 0], [1, 2, 1, 1, 0]]},
    {o: [[1, 4, 0, 0, 0]]}, {o: [[1, -1, 0, 0, 0]]}, {d: [[1, 0, 0]]}, {d: [[1, 0, 0, Infinity]]}, {d: [[1, 0, 0, 1e9]]},
  ];
  for (const b of bad) assert.equal(parse({...snap(), ...b}), null, JSON.stringify(b));
  const row = i => [i, 1, i, i, 0];
  assert.ok(parse({...snap(), c: Array.from({length: 12}, (_, i) => row(i))}));
  assert.equal(parse({...snap(), c: Array.from({length: 13}, (_, i) => row(i))}), null, 'more than 12 cars');
  assert.equal(parse({...snap(), o: Array.from({length: 9}, (_, i) => [i, 0, 0, 0, 0])}), null, 'more than 8 police');
  assert.equal(parse({...snap(), d: Array.from({length: 9}, (_, i) => [i, 0, 0, 0])}), null, 'more than 8 peds');
  assert.equal(parse({...snap(), b: 1}) !== null, true, 'unknown field dropped, not an error');
  assert.equal(P.parseClientMessage('{"t":"amb"'), null);
});

test('size limits: amb may use 2 KiB, everything else stays at 1 KiB, worst case fits', () => {
  assert.equal(P.MAX_CLIENT_BYTES, 1024);
  assert.equal(P.MAX_AMBIENT_BYTES, 2048);
  const worst = {t: 'amb', n: 65535,
    c: Array.from({length: 12}, (_, i) => [255 - i, 5, -5999.9, 5999.9, -3.14]),
    o: Array.from({length: 8}, (_, i) => [255 - i, 3, -5999.9, 5999.9, -3.14]),
    d: Array.from({length: 8}, (_, i) => [255 - i, -5999.9, 5999.9, -3.14])};
  const text = JSON.stringify(worst);
  assert.ok(P.utf8Length(text) < P.MAX_AMBIENT_BYTES, `worst case ${P.utf8Length(text)} bytes`);
  assert.ok(P.utf8Length(text) < P.MAX_CLIENT_BYTES * 1.1, 'worst case is close to 1 KiB, so 2 KiB is real headroom');
  assert.ok(P.parseClientMessage(text));
  assert.equal(P.parseClientMessage(JSON.stringify({...worst, pad: 'x'.repeat(2048)})), null);
  assert.equal(P.parseClientMessage(JSON.stringify({t: 'chat', id: 0, pad: 'x'.repeat(1100)})), null, 'other messages keep the 1 KiB limit');
  assert.equal(P.parseClientMessage(JSON.stringify({t: 'st', s: 1, pad: 'x'.repeat(1024)})), null);
});

test('server amb carries the sender and is validated by the client parser', () => {
  const ok = P.parseServerMessage(JSON.stringify({...snap(), p: 3}));
  assert.equal(ok.t, 'amb'); assert.equal(ok.p, 3); assert.equal(ok.c.length, 1);
  assert.equal(P.parseServerMessage(JSON.stringify(snap())), null, 'missing sender');
  assert.equal(P.parseServerMessage(JSON.stringify({...snap(), p: 0})), null);
  assert.equal(P.parseServerMessage(JSON.stringify({...snap(), p: 1, c: [[1, 9, 0, 0, 0]]})), null);
});

test('ambientNear keeps only entities within range of a player', () => {
  const s = {n: 4, c: [[1, 1, 100, 0, 0], [2, 1, 130, 0, 0]], o: [[3, 0, 0, 119, 0], [4, 0, 0, 121, 0]], d: [[5, 0, 0, 0], [6, 500, 500, 0]]};
  const r = P.ambientNear(s, [{x: 0, z: 0}], 120);
  assert.deepEqual(r.c.map(e => e[0]), [1]); assert.deepEqual(r.o.map(e => e[0]), [3]); assert.deepEqual(r.d.map(e => e[0]), [5]);
  const two = P.ambientNear(s, [{x: 0, z: 0}, {x: 500, z: 500}], 120);
  assert.deepEqual(two.d.map(e => e[0]), [5, 6]);
  assert.deepEqual(P.ambientNear(s, [], 120), {n: 4, c: [], o: [], d: []});
});

test('collectAmbient caps counts, takes the nearest and skips bad values', () => {
  const source = sink => {
    for (let i = 0; i < 30; i++) sink.car(i, 1, i * 4, 0, 0.5);          // 0..116 m
    sink.car(40, 1, 119.9, 0, 0); sink.car(41, 1, 121, 0, 0);               // range edge
    sink.car(42, 1, NaN, 0, 0); sink.car(300, 1, 1, 0, 0); sink.car(-1, 1, 1, 0, 0);
    for (let i = 0; i < 12; i++) sink.police(i, i % 3, i, i, 0);
    for (let i = 0; i < 20; i++) sink.ped(i, 3, i, 0);
  };
  const s = m.collectAmbient(source, [{x: 0, z: 0}], 70000);
  assert.equal(s.n, 70000 & 0xffff);
  assert.equal(s.c.length, 12); assert.equal(s.o.length, 8); assert.equal(s.d.length, 8);
  assert.deepEqual(s.c.slice(0, 3).map(e => e[0]), [0, 1, 2], 'nearest first');
  assert.ok(!s.c.some(e => [41, 42, 300].includes(e[0])));
  assert.ok(s.c.every(e => Math.hypot(e[2], e[3]) <= 120));
  assert.ok(P.parseClientMessage(P.encode({t: 'amb', ...s})), 'what the host builds always parses');
  // A far entity is sent when it is near the OTHER player.
  const far = m.collectAmbient(sink => { sink.car(1, 1, 1000, 0, 0); sink.car(2, 1, 5000, 0, 0) }, [{x: 0, z: 0}, {x: 1010, z: 0}], 1);
  assert.deepEqual(far.c.map(e => e[0]), [1]);
  assert.deepEqual(m.collectAmbient(() => {}, [], 1), {n: 1, c: [], o: [], d: []});
});

test('puppets interpolate between snapshots, delayed, and never extrapolate far', () => {
  const p = new m.AmbientPuppets();
  p.apply({n: 1, c: [[1, 1, 0, 0, 0]], o: [], d: []}, 10);
  p.apply({n: 2, c: [[1, 1, 10, 0, 0]], o: [], d: []}, 10.25);
  assert.equal(p.cars.length, 1);
  p.update(10.25 + m.AMBIENT_DELAY - .125, 1 / 60); // halfway between the two samples
  assert.ok(Math.abs(p.cars[0].pose.x - 5) < 1e-6, `x ${p.cars[0].pose.x}`);
  p.update(10.25 + m.AMBIENT_DELAY, 1 / 60);
  assert.ok(Math.abs(p.cars[0].pose.x - 10) < 1e-6);
  p.update(10.25 + m.AMBIENT_DELAY + 5, 1 / 60); // long gap: bounded
  assert.ok(p.cars[0].pose.x <= 10 + 10 / .25 * .25 + 1e-6);
  assert.ok(p.cars[0].speed > 0);
});

test('puppets: identity is kept, vanished entities are dropped and released, old snapshots ignored', () => {
  const released = [];
  const p = new m.AmbientPuppets(x => released.push(x));
  p.apply({n: 10, c: [[1, 1, 0, 0, 0], [2, 2, 5, 5, 0]], o: [[1, 0, 1, 1, 0]], d: [[1, 2, 2, 0]]}, 1);
  assert.deepEqual([p.cars.length, p.police.length, p.peds.length, p.size], [2, 1, 1, 4]);
  const first = p.cars[0];
  p.apply({n: 11, c: [[1, 1, 1, 0, 0]], o: [], d: [[1, 2.5, 2, 0]]}, 1.25);
  assert.equal(p.cars[0], first, 'same puppet object, no re-creation');
  assert.deepEqual([p.cars.length, p.police.length, p.peds.length], [1, 0, 1]);
  assert.equal(released.length, 2);
  assert.equal(p.apply({n: 11, c: [], o: [], d: []}, 1.3), false, 'repeat ignored');
  assert.equal(p.apply({n: 5, c: [], o: [], d: []}, 1.3), false, 'older ignored');
  assert.equal(p.cars.length, 1);
  // 16-bit counter wraps around.
  p.clear();
  p.apply({n: 65535, c: [[1, 1, 2, 0, 0]], o: [], d: []}, 2);
  assert.equal(p.apply({n: 1, c: [[1, 1, 3, 0, 0]], o: [], d: []}, 2.25), true, 'wrap accepted');
  assert.equal(p.cars[0].buffer.newest.x, 3);
  // A new form under the same id restarts the puppet's motion instead of sliding.
  p.apply({n: 2, c: [[1, 4, 3, 0, 0]], o: [], d: []}, 2.5);
  assert.equal(p.cars[0].form, 4); assert.equal(p.cars[0].buffer.length, 1);
  p.clear();
  assert.equal(p.size, 0); assert.ok(released.length >= 3);
  assert.equal(p.apply({n: 1, c: [], o: [], d: []}, 3), true, 'a cleared feed starts over (new host)');
});

test('puppets: a feed goes stale, and a teleport snaps instead of sliding', () => {
  const p = new m.AmbientPuppets();
  assert.equal(p.fresh(0), false);
  p.apply({n: 1, c: [[1, 1, 0, 0, 0]], o: [], d: []}, 100);
  assert.equal(p.fresh(100 + m.protocol.AMBIENT_STALE_SECONDS), true);
  assert.equal(p.fresh(100 + m.protocol.AMBIENT_STALE_SECONDS + .01), false);
  p.apply({n: 2, c: [[1, 1, 500, 0, 0]], o: [], d: []}, 100.25);
  assert.equal(p.cars[0].buffer.length, 1, 'jump larger than the snap distance starts over');
});

test('puppet update does not allocate new puppets or poses', () => {
  const p = new m.AmbientPuppets();
  p.apply({n: 1, c: [[1, 1, 0, 0, 0]], o: [], d: []}, 0);
  p.apply({n: 2, c: [[1, 1, 3, 0, 0]], o: [], d: []}, .25);
  const puppet = p.cars[0], pose = puppet.pose;
  for (let i = 0; i < 100; i++) p.update(.3 + i / 60, 1 / 60);
  assert.equal(p.cars[0], puppet); assert.equal(puppet.pose, pose);
});

// ---------------------------------------------------------------- server relay

function lobby() {
  const inbox = new Map(), closed = [];
  const sink = {send: (c, msg) => { if (!inbox.has(c)) inbox.set(c, []); inbox.get(c).push(JSON.parse(P.encode(msg))); },
    close: (c, code) => closed.push({c, code}), log() {}, save() {}, saveRecent() {}, credit() {}, count() {}};
  const core = new m.LobbyCore(m.newMeta('BCDF23', 16, 0), sink);
  const sid = i => i.toString(16).padStart(32, '0');
  return {core, closed, join: i => core.join(sid(i), `c${i}`, 0), got: (i, t) => (inbox.get(`c${i}`) ?? []).filter(x => x.t === t), inbox};
}
const at = (l, pid, x, z, now = 0) => l.core.message(pid, {t: 'st', s: 1, x, y: 0, z, r: 0, k: 0, a: 0, l: 0, w: 1}, now);
const ambMsg = (n, extra = {}) => ({t: 'amb', n, c: [[1, 1, 10, 10, 0], [2, 1, 3000, 3000, 0]], o: [[1, 0, 0, 30, 0]], d: [[1, 5, 5, 0]], ...extra});

test('server relays only the host\'s snapshot, filtered by distance, never back to the host', () => {
  const l = lobby();
  l.join(1); l.join(2);
  at(l, 1, 0, 0); at(l, 2, 20, 0);
  l.core.message(2, ambMsg(1), 10); // a guest cannot speak for the host
  assert.equal(l.got(1, 'amb').length, 0);
  l.core.message(1, ambMsg(1), 20);
  assert.equal(l.got(1, 'amb').length, 0, 'not echoed to the host');
  const got = l.got(2, 'amb');
  assert.equal(got.length, 1);
  assert.equal(got[0].p, 1, 'server stamps the sender');
  assert.deepEqual(got[0].c.map(e => e[0]), [1], 'the car 3 km away is not relayed');
  assert.equal(got[0].o.length, 1); assert.equal(got[0].d.length, 1);
  assert.ok(P.parseServerMessage(JSON.stringify(got[0])), 'relayed message is valid for clients');
});

test('server keeps ambient entities near any player, not only the host', () => {
  const l = lobby();
  l.join(1); l.join(2);
  at(l, 1, 0, 0); at(l, 2, 3000, 3000, 0);
  l.core.message(1, ambMsg(1), 20);
  assert.deepEqual(l.got(2, 'amb')[0].c.map(e => e[0]), [1, 2]);
});

test('server ignores amb when alone and rate-limits a flooding host', () => {
  const l = lobby();
  l.join(1);
  at(l, 1, 0, 0);
  l.core.message(1, ambMsg(1), 10);
  l.join(2); at(l, 2, 5, 5, 10);
  l.core.message(1, ambMsg(2), 20);
  assert.equal(l.got(2, 'amb').length, 1, 'nothing was relayed while the host was alone');
  // 4 Hz is fine for a long time.
  const ok = lobby(); ok.join(1); ok.join(2); at(ok, 1, 0, 0); at(ok, 2, 5, 5);
  for (let i = 0; i < 100; i++) ok.core.message(1, ambMsg(i + 1), 100 + i * 250);
  assert.equal(ok.got(2, 'amb').length, 100);
  assert.equal(ok.core.players.get(1).strikes, 0);
  // A burst above the budget is dropped and counted as a strike.
  const flood = lobby(); flood.join(1); flood.join(2); at(flood, 1, 0, 0); at(flood, 2, 5, 5);
  for (let i = 0; i < 40; i++) flood.core.message(1, ambMsg(i + 1), 5000 + i);
  assert.ok(flood.got(2, 'amb').length <= Math.ceil(m.rate.RATE.amb.capacity + 1), `relayed ${flood.got(2, 'amb').length}`);
  assert.ok(flood.core.players.get(1).strikes > 0);
  assert.equal(m.rate.RATE.amb.perSecond >= P.AMBIENT_HZ, true);
});

test('the amb bucket is created lazily so socket attachments stay small', () => {
  const l = lobby(); l.join(1);
  assert.equal('amb' in l.core.players.get(1).buckets, false);
});

// ---------------------------------------------------------------- session

function sessionPair() {
  const events = {changed() {}, chat() {}, status() {}, world() {}, coop() {}, got: []};
  events.ambient = s => events.got.push(s);
  let clockNow = 0;
  const s = new m.OnlineSession('ws://x/lobbies/BCDF23/ws', 'ab'.repeat(16), events, {now: () => clockNow, socket: () => { throw new Error('no socket') }});
  s.handle({t: 'welcome', v: m.PROTOCOL_VERSION, you: 2, code: 'BCDF23', host: 1, locked: false, max: 16, players: [], world: null});
  return {s, events, setNow: t => { clockNow = t }};
}

test('guest session accepts ambient snapshots from the host only', () => {
  const {s, events} = sessionPair();
  s.handle({t: 'amb', p: 1, n: 1, c: [], o: [], d: []});
  s.handle({t: 'amb', p: 3, n: 2, c: [], o: [], d: []});
  s.handle({t: 'amb', p: 2, n: 3, c: [], o: [], d: []});
  assert.deepEqual(events.got.map(x => x.n), [1]);
  assert.equal('t' in events.got[0], false); assert.equal('p' in events.got[0], false);
});

test('host session sends ambient snapshots through a client-side rate limit', () => {
  const {s, setNow} = sessionPair();
  s.handle({t: 'host', p: 2});
  s.status = 'open';
  const sent = [];
  s.conn.send = msg => { sent.push(msg); return true };
  let built = 0;
  const build = n => { built++; return {n, c: [], o: [], d: []} };
  for (let i = 0; i < 40; i++) s.sendAmbient(build);
  assert.ok(sent.length <= 7, `burst limited: ${sent.length}`);
  assert.equal(built, sent.length, 'nothing is built when rate limited');
  assert.deepEqual(sent.slice(0, 2).map(x => x.n), [1, 2]);
  const before = sent.length;
  setNow(10);
  assert.equal(s.sendAmbient(build), true);
  assert.equal(sent.length, before + 1);
  // A guest never sends.
  const guest = sessionPair().s; guest.status = 'open'; guest.conn.send = () => assert.fail('guest sent');
  assert.equal(guest.sendAmbient(build), false);
});

test('game.ts wire indexes match the protocol tables', async () => {
  const {readFileSync} = await import('node:fs');
  const src = readFileSync(new URL('../src/game.ts', import.meta.url), 'utf8');
  const kinds = /const ambientKinds=\[([^\]]*)\],ambientPoliceForms=\[([^\]]*)\]/.exec(src);
  assert.ok(kinds, 'game.ts declares the wire tables');
  const list = text => text.split(',').map(x => x.trim().replace(/'/g, ''));
  assert.deepEqual(list(kinds[1]), P.VEHICLE_KINDS.slice(0, P.AMBIENT_CAR_KIND_MAX + 1));
  assert.deepEqual(list(kinds[2]), P.POLICE_FORMS.slice(0, 3));
  assert.equal(P.POLICE_FORMS[3], 'foot');
});

// ---------------------------------------------------------------- replica map

test('replica lobbies accept ambient snapshots across the replica envelope; the legacy map does not', () => {
  const map = m.REPLICA_ONLINE_MAP;
  const far = {t: 'amb', n: 1, c: [[1, 1, 3200.5, 7000.2, 1]], o: [[2, 0, -9000, -8000, 0]], d: [[3, 5000, 11000, 0]]};
  assert.ok(P.parseClientMessage(JSON.stringify(far), map), 'host snapshot inside replica bounds');
  assert.ok(P.parseServerMessage(JSON.stringify({...far, p: 1}), map), 'relayed snapshot parses on a replica guest');
  assert.equal(P.parseClientMessage(JSON.stringify(far)), null, 'outside the legacy bounds');
  assert.equal(P.parseClientMessage(JSON.stringify({...far, c: [[1, 1, 6000, 0, 0]]}), map), null, 'outside the replica envelope');
  assert.equal(m.protocolForMap(map), 5);
});

test('replica server relays the host snapshot by distance and skips players inside rooms', () => {
  const map = m.REPLICA_ONLINE_MAP, sent = new Map();
  const sink = {send: (c, msg) => { if (!sent.has(c)) sent.set(c, []); sent.get(c).push(JSON.parse(P.encode(msg))); },
    close() {}, log() {}, save() {}, saveRecent() {}, credit() {}, count() {}};
  const core = new m.LobbyCore(m.newMeta('BCDF23', 16, 0, map), sink);
  const sid = i => i.toString(16).padStart(32, '0');
  assert.deepEqual(core.join(sid(1), 'c1', 0, undefined, false, map), {pid: 1});
  assert.deepEqual(core.join(sid(2), 'c2', 0, undefined, false, map), {pid: 2});
  const st = (pid, x, z) => core.message(pid, {t: 'st', s: 1, x, y: 40, z, r: 0, k: 0, a: 0, l: 0, w: 1}, 0);
  st(1, 553, -905); st(2, 580, -905);
  const snap = {t: 'amb', n: 1, c: [[1, 1, 560, -900, 0], [2, 1, 4000, 9000, 0]], o: [], d: [[3, 570, -910, 0]]};
  core.message(1, snap, 20);
  const got = (sent.get('c2') ?? []).filter(x => x.t === 'amb');
  assert.equal(got.length, 1);
  assert.deepEqual(got[0].c.map(e => e[0]), [1], 'a distant replica car is not relayed');
  assert.deepEqual(got[0].d.map(e => e[0]), [3]);
  assert.ok(P.parseServerMessage(JSON.stringify(got[0]), map));
});
