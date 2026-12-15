import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/online/mapIdentity'; export * from './src/online/protocol';
      export * from './src/online/connection'; export * from './src/online/session';
      export * from './server/src/lobbyCore';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const map = m.REPLICA_ONLINE_MAP;
const sid = (i) => i.toString(16).padStart(32, '0');
const client = (value, id = map) => m.parseClientMessage(m.encode(value), id);
const server = (value, id = map) => m.parseServerMessage(m.encode(value), id);
const plane = m.vehicleKindsForMap(map).indexOf('Plane');
const welcome = (id) => ({t: 'welcome', v: m.protocolForMap(id), you: 1, code: 'BCDF23', host: 1, locked: false,
  max: 16, players: [], world: null, ...(id ? {map: id} : {})});
const pose = {x: 553.48, y: 45, z: -905.43, r: 0, k: 0, a: 0, l: 0};

const manifestUrl = new URL('../public/replica/v1/manifest.json', import.meta.url);
test('the wire bounds match the staged release at centimetre precision', {
  skip: !existsSync(manifestUrl) && 'stage the pinned replica package to compare wire bounds',
}, async () => {
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
  const bounds = manifest.tiles.map(tile => tile.bounds);
  assert.equal(manifest.id, map);
  assert.deepEqual(m.boundsForMap(map), {
    west: Math.floor(Math.min(...bounds.map(b => b[0])) * 100) / 100,
    east: Math.ceil(Math.max(...bounds.map(b => b[3])) * 100) / 100,
    north: Math.floor(Math.min(...bounds.map(b => b[2])) * 100) / 100,
    south: Math.ceil(Math.max(...bounds.map(b => b[5])) * 100) / 100,
  });
});

function socket() {
  const sends = [];
  const ws = {readyState: 1, send: data => sends.push(JSON.parse(data)), close() {}};
  return {ws, sends, emit: message => ws.onmessage({data: m.encode(message)}),
    options: {map, socket: () => ws, timers: {now: () => 1000, set: () => 0, clear() {}}}};
}

test('the invite must identify the pinned replica before a seat or remote actor is accepted', async () => {
  const {ws, sends, emit, options} = socket();
  const messages = [], statuses = [];
  const conn = new m.Connection({...options, url: 'wss://example.invalid', sid: sid(1),
    onMessage: message => messages.push(message), onStatus: (...status) => statuses.push(status)});
  conn.open();
  ws.onopen({});
  assert.deepEqual(sends[0], {t: 'hello', v: 5, sid: sid(1), map});
  emit({t: 'join', pl: {...pose, p: 2, n: 'Teal Fox 12'}});
  assert.equal(messages.length, 0);
  emit(welcome(undefined));
  assert.deepEqual(statuses.at(-1), ['closed', 'map']);
  assert.equal(messages.length, 0);
  assert.equal(client({t: 'hello', v: 5, sid: sid(1), map: 'different-release'}), null);

  const core = new m.LobbyCore(m.newMeta('BCDF23', 16, 0, map), {
    send: (_conn, message) => messages.push(message), close() {}, log() {}, save() {},
  });
  assert.deepEqual(core.join(sid(1), 'one', 0), {error: 'map'});
  assert.equal(core.players.size, 0);
  assert.deepEqual(core.join(sid(1), 'one', 0, undefined, false, map), {pid: 1});
  assert.equal(messages[0].v, 5);
  assert.equal(messages[0].map, map);
  assert.deepEqual(server(messages[0]).players[0].x, pose.x);

  await assert.rejects(m.createLobby('https://example.invalid', async () => Response.json({code: 'BCDF23'}), undefined, map), /map/);
  const code = await m.createLobby('https://example.invalid', async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), {map});
    return Response.json({code: 'BCDF23', map});
  }, undefined, map);
  assert.equal(code, 'BCDF23');
});

test('replica coordinate, room and aircraft validation leaves legacy movement unchanged', () => {
  const flight = {t: 'st', s: 1, x: -10_136, y: 420, z: 11_944, a: 6, k: plane};
  assert.deepEqual(client(flight), flight);
  assert.equal(m.parseClientMessage(m.encode(flight)), null);
  assert.equal(m.parseClientMessage(m.encode({t: 'st', s: 1, k: plane})), null);
  assert.equal(client({...flight, x: -10_136.1}), null);
  assert.equal(client({...flight, y: 430}), null);
  assert.equal(client({...flight, z: 11_944.1}), null);
  assert.equal(client({...flight, x: 5544.1}), null);
  assert.equal(m.parseClientMessage(m.encode({t: 'st', s: 1, x: 5999, y: 450, z: 5999})).x, 5999);

  const room = m.replicaRoom(19_367, 8);
  assert.ok(room > 0);
  assert.equal(m.replicaRoom(19_368, 8), 0);
  assert.equal(m.replicaRoom(1, 9), 0);
  assert.equal(client({t: 'st', s: 2, w: 1, b: room, x: 51, y: 0, z: 0}), null);
  assert.equal(client({t: 'st', s: 2, w: 1, b: room + 1, x: 0, y: 0, z: 0}), null);
});

test('replica peers retain their seat and scope through room transitions and consecutive deltas', () => {
  let now = 0;
  const fake = socket();
  const session = new m.OnlineSession('wss://example.invalid', sid(2), {
    changed() {}, chat() {}, status() {}, world() {}, coop() {},
  }, {...fake.options, now: () => now / 1000});
  const received = [];
  const core = new m.LobbyCore(m.newMeta('BCDF23', 16, 0, map), {
    send: (conn, message) => {
      received.push({conn, message});
      if (conn === 'two') fake.emit(message);
    },
    close() {}, log() {}, save() {},
  });
  session.start();
  fake.ws.onopen({});
  core.join(sid(1), 'one', now, undefined, false, map);
  core.join(sid(2), 'two', now, undefined, false, map);
  const peer = session.players.get(1);
  assert.ok(peer);
  const move = (pid, values, at) => {
    now = at;
    const state = client({t: 'st', s: at, ...values});
    assert.ok(state);
    core.message(pid, state, now);
  };
  move(1, {...pose, k: plane, a: 6, y: 160}, 100);
  assert.equal(peer.k, plane);
  assert.equal(peer.buffer.newest.y, 160);

  const b = m.replicaRoom(18_000, 6);
  const indoors = {x: 1, z: 2, y: 0, b, k: 0, a: 0};
  move(1, indoors, 200);
  assert.equal(peer.b, 0, 'a room boundary is never crossed by an ordinary delta');
  assert.equal(received.at(-1).message.t, 'fix');
  move(1, {...indoors, w: 1}, 300);
  assert.equal(peer.b, b);
  assert.equal(peer.pose.x, 1, 'room changes snap even between nearby numeric poses');
  assert.equal(peer.buffer.length, 1);
  assert.equal(session.players.get(1), peer);

  move(2, {...indoors, w: 1}, 400);
  assert.ok(core.players.get(1).near.includes(2));
  move(1, {x: 50}, 500);
  assert.equal(core.players.get(1).x, 1, 'a delta cannot bypass established room bounds by omitting its room');
  move(1, {x: 2}, 600);
  assert.equal(peer.buffer.newest.x, 2);

  assert.ok(session.sendState({...pose, ...indoors}));
  assert.equal(fake.sends.at(-1).b, b);
  assert.ok(session.sendState(pose));
  assert.deepEqual(client(fake.sends.at(-1)), client({t: 'st', s: 2, ...pose, b: 0, w: 1}));
  move(1, {...pose, b: 0, w: 1}, 800);
  assert.equal(peer.b, 0);
  assert.equal(peer.pose.x, pose.x);
  assert.ok(!core.players.get(1).near.includes(2));
});
