import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export * from './src/online/protocol'; export * from './src/online/mapIdentity';
    export * from './src/online/storyLink';
    export * from './src/systems/detour/storyCatalog';
    export * from './src/systems/detour/net';
    export * from './server/src/lobbyCore';
  `, resolveDir: fileURLToPath(new URL('..', import.meta.url))},
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const body = {j: 0, mi: 2, step: 4, st: 1, st2: 3, route: [2, 0], nd: 0, nodes: [0, 2], ld: 0, go: 1,
  day: 1, fl: 0, tr: 53, van: 74, vk: 1, vl: 0, rc: 11, tm: 64, end: 0};
const sample = {k: 'snap', s: 1, run: 12, seat: [1, 2], ...body};
const action = (name, j = 0) => ({k: 'act', s: 2, run: 12, j, mi: 2, st: 1578, a: m.STORY_ACTS.indexOf(name)});
const client = (message, outside = {}) => m.parseClientMessage(JSON.stringify({t: 'story', m: message, ...outside}));
const server = (message, outside = {}) => m.parseServerMessage(JSON.stringify({t: 'story', p: 1, m: message, ...outside}));

test('story protocol whitelists presets and strips free text, cash and client poses', () => {
  assert.equal(m.DETOUR_STORY_IDS.length, m.STORY_COUNT);
  assert.deepEqual(client({...sample, text: 'custom text', cash: 2000}), {t: 'story', m: sample});
  assert.deepEqual(client({...action('choose'), c: 1, hp: 30}, {p: 8, q: [123, 345, 1]}), {t: 'story', m: {...action('choose'), c: 1}});
  assert.deepEqual(server(action('arrive'), {q: [1234, -5678, 2]}), {t: 'story', p: 1, m: action('arrive'), q: [1234, -5678, 2]});
  assert.equal(server(action('arrive'), {q: [1234, 'not a position', 2]}), null);
  assert.equal(server(action('arrive')), null);
  assert.deepEqual(server(sample, {q: [1234, -5678, 2]}), {t: 'story', p: 1, m: sample});
  assert.deepEqual(client({k: 'off', s: 3, run: 12, label: 'extra'}), {t: 'story', m: {k: 'off', s: 3, run: 12}});
  for (const invalid of [{j: 3}, {day: 3}, {seat: [2, 2]}, {seat: [1]}, {nodes: [3, 'e']}, {tm: 901}, {ld: -1}, {fl: 2 ** 20}, {mi: 10}]) {
    assert.equal(client({...sample, ...invalid}), null, JSON.stringify(invalid));
  }
  assert.equal(client(action('choose')), null);
  assert.equal(client({...action('choose'), c: 4}), null);
  assert.equal(client(action('seat')), null);
  assert.equal(client({...action('seat'), ld: 2}), null);
  assert.equal(client({...action('ready'), st: 65536}), null);
});

test('snapshot conversion round trips authored state and never contains local rewards or personal data', () => {
  const state = m.decodeDetourSnapshot({...body, fl: 128, vk: 2, vl: 1});
  assert.deepEqual(state.van, {condition: 74, kind: 'loaner', lost: true});
  assert.deepEqual(state.flags, ['missedTrail']);
  assert.deepEqual(state.nodes, {raul: -1, samantha: 1});
  assert.deepEqual(m.encodeDetourSnapshot({...state, cash: 1000, health: 64}), {...body, fl: 128, vk: 2, vl: 1});
});

test('lobby routes only host snapshots and stamps guest intent with its clamped server position', () => {
  const received = [];
  const sink = {send: (c, msg) => received.push([c, msg]), close() {}, save() {}, log() {}};
  const core = new m.LobbyCore(m.newMeta('BCDF23'), sink);
  const sid = p => String(p).padStart(32, '0');
  for (let p = 1; p <= 3; p++) core.join(sid(p), String(p), 1000);
  core.message(2, {t: 'st', s: 1, x: 0, z: 6}, 1000);
  core.message(2, {t: 'st', s: 2, x: 600, z: 6}, 1100);
  received.length = 0;
  core.message(2, client(sample), 1200);
  core.message(1, client(action('arrive')), 1200);
  assert.deepEqual(received, []);
  core.message(1, client(sample), 1300);
  core.message(2, client(action('arrive'), {q: [60000, 600, 2]}), 1300);
  assert.deepEqual(received, [
    ['2', {t: 'story', p: 1, m: sample}], ['3', {t: 'story', p: 1, m: sample}],
    ['1', {t: 'story', p: 2, m: action('arrive'), q: [2400, 600, 0]}],
  ]);
  received.length = 0;
  const legacy = structuredClone(core.players.get(2));
  delete legacy.buckets.story;
  const woken = new m.LobbyCore(core.meta, sink);
  woken.restore(core.players.get(1));
  woken.restore(legacy);
  for (let i = 0; i < 10; i++) woken.message(2, client(action('ready')), 1400);
  assert.equal(received.length, 8, 'there is a separate bounded story bucket after restore');
});

test('crew role, mission action, spectators, migration and recovery travel through the link', async () => {
  const sessions = new Map();
  const poseSent = [];
  const lobby = new m.LobbyCore(m.newMeta('BCDF23'), {
    send: (conn, data) => { if (data.t === 'story') sessions.get(Number(conn))?.link.deliver(server(data.m, {p: data.p, q: data.q})); },
    close() {}, save() {}, log() {},
  });
  for (let pid = 1; pid <= 3; pid++) {
    lobby.join(String(pid).padStart(32, '0'), String(pid), 1000);
    lobby.message(pid, {t: 'st', s: 1, x: pid * 10, z: 4}, 1000);
  }
  for (let pid = 1; pid <= 3; pid++) {
    const events = [];
    const session = {you: pid, host: 1, open: true, get isHost() { return this.you === this.host; },
      players: new Map([...lobby.players].filter(([seat]) => seat !== pid)),
      sendStory(message) { lobby.message(pid, client(message), Date.now()); return true; }};
    let active = null;
    const bridge = {
      start(id, recovery) { events.push(['start', id, recovery?.mi]); active = recovery ?? {...body, j: m.DETOUR_STORY_IDS.indexOf(id)}; },
      snapshot: () => active,
      mirror(snapshot, lead) { events.push(['mirror', snapshot.mi, lead]); },
      peer(lead, pose) { events.push(['peer', lead, pose]); },
      act(lead, intent, pose) { events.push(['act', lead, intent.st, pose]); active = {...active, mi: active.mi + 1}; },
      close() { events.push(['close']); },
    };
    const link = new m.StoryLink(session, bridge, () => poseSent.push(pid));
    sessions.set(pid, {session, link, events});
  }
  const [host, guest, spectator] = sessions.values();
  const advance = () => { for (const {link} of sessions.values()) link.tick(.4); };
  assert.equal(await host.link.start(1), true);
  advance();
  assert.equal(spectator.link.view().snapshot.j, 1);
  assert.equal(spectator.link.act('arrive', 123), false);
  assert.equal(guest.link.claim(1), true);
  advance();
  assert.deepEqual(guest.link.view().snapshot.seat, [1, 2]);
  assert.equal(guest.link.view().lead, 'samantha');
  assert.equal(spectator.link.claim(0), false);
  const run = guest.link.view().snapshot.run;
  spectator.session.sendStory({...action('arrive', 1), run});
  advance();
  assert.equal(host.events.some(e => e[0] === 'act'), false, 'a direct act from a spectator cannot operate a claimed seat');
  assert.equal(guest.link.act('arrive', 17), true);
  advance();
  assert.deepEqual(poseSent, [2]);
  assert.deepEqual(host.events.at(-1), ['act', 'samantha', 17, {x: 20, z: 4, k: 0}]);
  assert.equal(guest.link.view().snapshot.mi, 3);
  assert.equal(spectator.events.length, 0, 'spectators only get lobby status');

  guest.session.sendStory({...action('release', 1), run});
  advance();
  assert.deepEqual(guest.link.view().snapshot.seat, [0, 0], 'a release sent for the previous mission still releases the current run seat');
  assert.equal(guest.link.claim(1), true);
  advance();

  lobby.leave(1, 'left');
  host.link.close(); sessions.delete(1);
  for (const {session, link} of sessions.values()) { session.host = 2; session.players.delete(1); link.left(1); }
  advance();
  assert.equal(guest.link.view().paused, true);
  assert.equal(spectator.link.view().paused, true);
  assert.equal(await guest.link.start(0, true), true);
  advance();
  assert.deepEqual(guest.events.at(-1), ['start', 'signal-at-sundown', 3]);
  assert.equal(spectator.link.view().paused, false);
  assert.deepEqual(spectator.link.view().snapshot.seat, [0, 0]);
});

test('a crew start with no playable game snapshot is rejected locally', async () => {
  const session = {you: 1, host: 1, isHost: true, open: true, players: new Map([[2, {}]]),
    sendStory: () => assert.fail('an unavailable story must not be broadcast')};
  const bridge = {start() {}, snapshot: () => null};
  const link = new m.StoryLink(session, bridge, () => {});
  assert.equal(await link.start(0), false);
  assert.equal(link.view().snapshot, null);
});

test('a story seat cannot be assigned without a recent local claim', () => {
  const events = [];
  const session = {you: 2, host: 1, isHost: false, open: true, players: new Map([[1, {}]]), sendStory: () => true};
  const link = new m.StoryLink(session, {mirror: (_s, lead) => events.push(lead), close() {}}, () => {});
  link.deliver(server(sample));
  link.tick(.4);
  assert.equal(link.view().lead, null);
  assert.deepEqual(events, []);

  link.deliver(server({...sample, s: 2, seat: [0, 0]}));
  link.tick(.4);
  assert.equal(link.claim(1), true);
  link.deliver(server({...sample, s: 3}));
  link.tick(.4);
  assert.deepEqual(events, ['samantha']);

  assert.equal(link.release(), true);
  link.deliver(server({...sample, s: 4}));
  link.tick(.4);
  assert.equal(link.view().lead, null, 'leaving revokes local consent before acknowledgement');
});

test('leaving during a lazy crew start closes the newly loaded story locally', async () => {
  const events = [];
  const session = {you: 1, host: 1, isHost: true, open: true, players: new Map([[2, {}]]),
    sendStory: () => assert.fail('a departed host must not broadcast the story')};
  const lazyLoad = Promise.withResolvers();
  const bridge = {start() { events.push('loading'); return lazyLoad.promise; }, snapshot: () => body,
    close() { events.push('closed'); }};
  const link = new m.StoryLink(session, bridge, () => {});
  const starting = link.start(1);
  await Promise.resolve();
  assert.deepEqual(events, ['loading']);
  link.close();
  lazyLoad.resolve();
  assert.equal(await starting, false);
  assert.deepEqual(events, ['loading', 'closed']);
});

test('replica lobbies relay the guest crew pose inside the replica envelope only', () => {
  const map = m.REPLICA_ONLINE_MAP, plane = m.vehicleKindsForMap(map).indexOf('Plane');
  const wire = q => JSON.stringify({t: 'story', p: 1, m: action('arrive'), q});
  const far = [320_000, 700_000, 1];
  assert.deepEqual(m.parseServerMessage(wire(far), map).q, far);
  assert.equal(m.parseServerMessage(wire(far)), null, 'the legacy world is smaller');
  assert.ok(m.parseServerMessage(wire([55_300, -90_500, plane]), map));
  assert.equal(m.parseServerMessage(wire([600_000, 0, 1]), map), null);
  // The crew snapshot and actions carry only numeric catalog ids, so no map data or text travels.
  assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'story', m: sample}), map), {t: 'story', m: sample});
});
