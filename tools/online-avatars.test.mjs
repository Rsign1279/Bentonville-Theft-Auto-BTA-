import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export * from './src/entities/avatars';
    export * from './src/entities/leadLooks';
    export {regionalLeads} from './src/systems/regionalStory';
    export * from './src/online/protocol';
    export {remotePlayerLook} from './src/online/remoteView';
    export {OnlineSession} from './src/online/session';
    export {LobbyCore, newMeta} from './server/src/lobbyCore';
  `, resolveDir: fileURLToPath(new URL('..', import.meta.url))},
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const avatar = m.encodeAvatar({body: 2, face: 1, hair: 4, skin: 5, outfit: 3});
const pose = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 0, l: 0};
const player = {p: 2, n: 'Teal Heron 42', ...pose};
const client = message => m.parseClientMessage(JSON.stringify(message));
const received = message => m.parseServerMessage(JSON.stringify(message));

test('v3 accepts only valid packed avatar integers on moves, deltas and player snapshots', () => {
  assert.equal(m.PROTOCOL_VERSION, 3);
  assert.deepEqual(client({t: 'st', s: 1, x: 0}), {t: 'st', s: 1, x: 0});
  for (const av of [0, avatar]) {
    assert.deepEqual(client({t: 'st', s: 1, av, hair: 'untrusted text'}), {t: 'st', s: 1, av});
    assert.deepEqual(received({t: 'd', p: 2, av, outfit: 'untrusted text'}), {t: 'd', p: 2, av});
    assert.deepEqual(received({t: 'join', pl: {...player, av}}), {t: 'join', pl: {...player, av}});
  }
  assert.deepEqual(received({t: 'join', pl: player}), {t: 'join', pl: player});
  for (const av of [-1, 1.5, '1', null, {}, 4, 1 << 13, (1 << 13) + 1]) {
    assert.equal(client({t: 'st', s: 1, av}), null, JSON.stringify(av));
    assert.equal(received({t: 'd', p: 2, av}), null, JSON.stringify(av));
    assert.equal(received({t: 'join', pl: {...player, av}}), null, JSON.stringify(av));
  }
});

test('stationary avatar changes and resets reach peers without claiming active play', () => {
  const messages = [];
  const core = new m.LobbyCore(m.newMeta('BCDF23'), {send: (c, d) => messages.push([c, d]), close() {}, log() {}, save() {}});
  for (let p = 1; p <= 2; p++) {
    core.join(String(p).padStart(32, '0'), `p${p}`, 1000);
    core.message(p, {t: 'st', s: 1, ...pose}, 1000);
  }
  core.dirty.clear(); core.movementDirty.clear(); messages.length = 0;
  core.message(1, {t: 'st', s: 2, av: avatar}, 1250);
  assert.ok(core.dirty.has(1), 'the first new look gets an immediate checkpoint');
  core.dirty.clear();
  core.message(1, {t: 'st', s: 3, ...pose, av: 0}, 1500);
  assert.equal(core.players.get(1).lastSt, 1000, 'avatar choices leave the play clock alone');
  assert.equal(core.players.get(1).active, 0);
  assert.equal(core.dirty.size, 0, 'rapid edits are coalesced into the position timer');
  assert.ok(core.movementDirty.has(1));
  assert.deepEqual(messages, [['p2', {t: 'd', p: 1, av: avatar}], ['p2', {t: 'd', p: 1, av: 0}]]);
});

test('lobby restores custom and legacy appearances and keeps canonical story leads', () => {
  const messages = [];
  const sink = {send: (c, d) => messages.push([c, d]), close() {}, log() {}, save() {}};
  const sid = p => String(p).padStart(32, '0');
  const core = new m.LobbyCore(m.newMeta('BCDF23'), sink);
  core.join(sid(1), 'p1', 1000);
  core.join(sid(2), 'p2', 1000);
  core.message(1, {t: 'st', s: 1, ...pose, av: avatar}, 1000);
  const wake = new m.LobbyCore(structuredClone(core.meta), sink);
  const legacy = structuredClone(core.players.get(2)); delete legacy.av;
  wake.restore(legacy);
  wake.restore(structuredClone(core.players.get(1)));
  assert.equal(wake.players.get(2).av, 0);
  wake.join(sid(2), 'p2-rejoined', 1200);
  const welcome = messages.findLast(([c, d]) => c === 'p2-rejoined' && d.t === 'welcome')[1];
  assert.equal(welcome.players.find(p => p.p === 1).av, avatar);
  assert.equal(welcome.players.find(p => p.p === 2).av, undefined);

  wake.message(1, {t: 'st', s: 2, l: 2, av: avatar}, 1300);
  assert.deepEqual(messages.at(-1), ['p2-rejoined', {t: 'd', p: 1, l: 2, av: 0}]);
  wake.message(1, {t: 'st', s: 3, l: 0, av: avatar}, 1400);
  assert.deepEqual(messages.at(-1), ['p2-rejoined', {t: 'd', p: 1, l: 0, av: avatar}]);
  assert.equal(m.remotePlayerLook({l: 0, av: avatar}), m.avatarAppearance(avatar));
  assert.equal(m.remotePlayerLook({l: 1, av: 0}), m.regionalLeads.drew);
  assert.equal(m.remotePlayerLook({l: 2, av: avatar}), m.leadLooks.raul);
  assert.equal(m.remotePlayerLook({l: 3, av: avatar}), m.leadLooks.samantha);
});

test('session sends appearance-only state and preserves selected look through a new welcome', () => {
  const noop = () => {};
  const s = new m.OnlineSession('ws://unit/lobbies/BCDF23/ws', 'aa'.repeat(16), {changed: noop, chat: noop, status: noop, world: noop, coop: noop});
  const packets = [];
  s.conn.send = packet => { packets.push(packet); return true; };
  const welcome = {t: 'welcome', v: 3, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, world: null, players: [player]};
  s.handle(welcome);
  assert.equal(s.players.get(2).av, 0);
  s.sendState({...pose, av: 0});
  assert.equal(s.sendState({...pose, av: avatar}), true);
  assert.deepEqual(packets.at(-1), {t: 'st', s: 2, av: avatar});
  assert.equal(s.sendState({...pose, av: avatar}), false);
  s.handle({...welcome, players: [{...player, av: avatar}]});
  assert.equal(s.players.get(2).av, avatar);
  assert.equal(s.sendState({...pose, av: avatar}), true);
  assert.deepEqual(packets.at(-1), {t: 'st', s: 3, ...pose, av: avatar, w: 1});
  s.handle({t: 'd', p: 2, av: 0});
  assert.equal(s.players.get(2).av, 0);
});
