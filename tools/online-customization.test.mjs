import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export * from './server/src/lobbyCore';
    export * from './src/online/protocol';
    export {OnlineSession} from './src/online/session';
  `, resolveDir: fileURLToPath(new URL('..', import.meta.url))},
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const own = {id: 'test-profile-a', tv: 1}, other = {id: 'test-profile-b', tv: 1};
const sid = p => String(p).padStart(32, '0');
const slotId = p => `00000000-0000-4000-8000-${String(p).padStart(12, '0')}`;
const pose = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 0, l: 0};
const player = (p, details = {}) => ({p, n: 'Teal Heron 42', ...pose, ...details});
const welcome = (details = {}) => ({t: 'welcome', v: m.PROTOCOL_VERSION, you: 1, code: 'BCDF23', host: 1, locked: false,
  max: 16, world: null, players: [player(1), player(2)], ...details});
const style = (kind, v) => ({t: 'style', k: m.STYLE_KINDS.indexOf(kind), v});
const fail = name => m.STYLE_FAILURES.indexOf(name);
const client = raw => m.parseClientMessage(JSON.stringify(raw));
const server = raw => m.parseServerMessage(JSON.stringify(raw));

test('styles are a closed numeric protocol and cannot ride in a movement packet', () => {
  assert.equal(m.PROTOCOL_VERSION, 3);
  assert.deepEqual(client({...style('paint', 1), p: 2, r: 0, name: 'text', owned: [4]}), style('paint', 1));
  assert.deepEqual(client({t: 'st', s: 1, x: 2, paint: 1, decal: 1, theme: 2}), {t: 'st', s: 1, x: 2});
  for (const bad of [{k: 3}, {k: -1}, {k: 'paint'}, {v: -3}, {v: 1.5}, {v: '1'}, {v: 4}]) {
    assert.equal(client({...style('theme', 1), ...bad}), null, JSON.stringify(bad));
  }
  assert.deepEqual(server(welcome()), welcome());
  const styledWelcome = welcome({theme: 2, players: [player(1, {paint: 1, decal: 0})]});
  assert.deepEqual(server(styledWelcome), styledWelcome);
  assert.equal(server(welcome({theme: 4})), null);
  assert.equal(server({t: 'join', pl: player(1, {decal: 'any string'})}), null);
  assert.equal(server({...style('paint', 1), p: 0}), null);
  assert.equal(server({...style('paint', 1), p: 1, r: 99}), null);
  const ack = {...style('paint', 1), p: 2};
  assert.deepEqual(server({...ack, title: 'text'}), ack);
});

function lobby(owns = async () => false) {
  const inbox = [], checks = [], credits = [], saves = [];
  const sink = {send: (conn, message) => inbox.push([conn, message]), close() {}, log() {}, save: meta => saves.push(structuredClone(meta)),
    credit: c => credits.push(c), ownsCosmetic: (who, sku) => { checks.push([who, sku]); return owns(who, sku); }};
  const core = new m.LobbyCore(m.newMeta('BCDF23'), sink);
  return {core, sink, inbox, checks, credits, saves};
}

test('only host and verified ownership can alter the room, while default styles require no wallet lookup', async () => {
  const l = lobby(async (who, sku) => who === own && (sku === 1 || sku === 4));
  const {core, inbox, checks, saves} = l;
  core.join(sid(1), slotId(1), 1000, own);
  core.join(sid(2), slotId(2), 1000, other);
  inbox.length = 0;
  await core.message(2, style('theme', 1), 1100);
  assert.deepEqual(checks, []);
  assert.deepEqual(inbox.pop(), [slotId(2), {...style('theme', 1), p: 2, r: fail('host')}]);
  await core.message(1, style('theme', 1), 1200);
  assert.deepEqual(checks, [[own, 1]]);
  assert.deepEqual(inbox.splice(0), [[slotId(1), {...style('theme', 1), p: 1}], [slotId(2), {...style('theme', 1), p: 1}]]);
  assert.equal(saves.at(-1).theme, 1);
  await core.message(2, style('paint', 1), 1300);
  assert.deepEqual(inbox.pop(), [slotId(2), {...style('paint', 1), p: 2, r: fail('owned')}]);
  await core.message(1, style('paint', 1), 1400);
  assert.equal(core.players.get(1).paint, 1);
  const priorCheckCount = checks.length;
  await core.message(1, style('paint', 0), 1500);
  assert.equal(checks.length, priorCheckCount);
  assert.equal(core.players.get(1).paint, 0);

  core.join(sid(3), slotId(3), 1600);
  assert.equal(inbox.find(([c, msg]) => c === slotId(3) && msg.t === 'welcome')[1].theme, 1);
  core.leave(1, 'left', undefined, 1700);
  assert.equal(core.meta.host, 2);
  assert.equal(core.meta.theme, 1);
  await core.message(2, style('theme', 0), 1800);
  assert.equal(core.meta.theme, 0);
  assert.equal(checks.length, priorCheckCount);
});

test('style rate limits before wallet reads and stale async authorization cannot apply', async () => {
  const decision = Promise.withResolvers();
  const l = lobby(() => decision.promise);
  const {core, inbox, checks} = l;
  core.join(sid(1), slotId(1), 1000, own);
  core.join(sid(2), slotId(2), 1000, other);
  inbox.length = 0;
  const pending = core.message(1, style('theme', 1), 1050);
  for (let i = 0; i < 6; i++) await core.message(1, style('theme', 1), 1050);
  assert.deepEqual(checks, [[own, 1]], 'wallet reads are bounded while a check is pending');
  assert.ok(inbox.every(([, msg]) => msg.r === fail('busy')));
  core.leave(1, 'left', undefined, 1100);
  decision.resolve(true);
  await pending;
  assert.equal(core.meta.theme, undefined, 'the old host lost authority before its DB result came back');
  assert.equal(core.meta.host, 2);
});

test('local and remote styles update only through successful server acknowledgement and reconnect snapshots', () => {
  const noop = () => {};
  const seen = [];
  const s = new m.OnlineSession('ws://unit', 'aa'.repeat(16), {changed: noop, chat: noop, status: noop, world: noop, coop: noop,
    style: (...args) => seen.push(args)});
  const sent = [];
  s.conn.send = packet => { sent.push(packet); return true; };
  s.handle(welcome());
  assert.equal(s.sendStyle('theme', 1), true);
  assert.equal(s.sendStyle('theme', 4), false);
  assert.equal(s.theme, 0);
  assert.deepEqual(sent, [style('theme', 1)]);
  s.handle({...style('theme', 1), p: 1, r: fail('owned')});
  assert.equal(s.theme, 0);
  assert.deepEqual(seen.at(-1), [1, 'theme', 1, 'owned']);
  s.handle({...style('theme', 2), p: 1});
  s.handle({...style('paint', 1), p: 1});
  s.handle({...style('decal', 2), p: 2});
  assert.deepEqual([s.theme, s.paint, s.players.get(2).decal], [2, 1, 2]);
  s.handle(welcome({theme: 2, players: [player(1, {paint: 1}), player(2, {decal: 2})]}));
  assert.deepEqual([s.theme, s.paint, s.players.get(2).decal], [2, 1, 2]);
  s.handle({...style('decal', 0), p: 2});
  assert.equal(s.players.get(2).decal, 0);
});

test('wallet receipts measure accepted horizontal travel without changing legacy session progress', () => {
  const DAY = 86_400_000, clock = 20_500 * DAY;
  const {core, credits} = lobby();
  core.join(sid(1), slotId(1), clock + 1000, own);
  core.message(1, {t: 'st', s: 1, ...pose, w: 1}, clock + 1000);
  core.message(1, {t: 'st', s: 2, x: 1}, clock + 2000);
  core.message(1, {t: 'st', s: 3, r: 1, y: 2}, clock + 2500);
  core.message(1, {t: 'st', s: 4, x: 800, w: 1}, clock + 3000);
  core.message(1, {t: 'st', s: 5, x: 4000}, clock + 3500);
  core.message(1, {t: 'st', s: 6, x: core.players.get(1).x + 1}, clock + 4500);
  core.leave(1, 'left', undefined, clock + 4600);
  assert.deepEqual(credits, [{profile: own, seconds: 3, meters: 26, sessions: 0, hosted: 1,
    earnedSeconds: 2, earnedDay: 20500, earnReceipt: `${slotId(1)}:1`}]);
});

test('a receipt keeps its UTC day and the seat sequence survives a socket takeover', () => {
  const MIDNIGHT = 20_501 * 86_400_000;
  const {core, credits} = lobby();
  core.join(sid(1), slotId(1), MIDNIGHT - 2500, own);
  core.message(1, {t: 'st', s: 1, ...pose}, MIDNIGHT - 2500);
  core.message(1, {t: 'st', s: 2, x: 1}, MIDNIGHT - 1500);
  core.message(1, {t: 'st', s: 3, x: 2}, MIDNIGHT - 500);
  core.join(sid(1), slotId(2), MIDNIGHT, own);
  core.message(1, {t: 'st', s: 4, x: 3}, MIDNIGHT + 500);
  core.leave(1, 'left', undefined, MIDNIGHT + 600);
  assert.deepEqual(credits.map(c => [c.earnedSeconds, c.earnedDay, c.earnReceipt]),
    [[2, 20500, `${slotId(1)}:1`], [1, 20501, `${slotId(1)}:2`]]);
});
