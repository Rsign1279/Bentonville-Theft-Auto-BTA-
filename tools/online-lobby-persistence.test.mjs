import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Lobby} from './server/src/lobby'; export {LobbyCore, newMeta} from './server/src/lobbyCore'; export {PROTOCOL_VERSION} from './src/online/protocol';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  format: 'esm',
  write: false,
  plugins: [{
    name: 'test-workers',
    setup(plugin) {
      plugin.onResolve({filter: /^cloudflare:workers$/}, () => ({path: 'workers', namespace: 'test-workers'}));
      plugin.onLoad({filter: /.*/, namespace: 'test-workers'}, () => ({
        contents: 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
      }));
    },
  }],
});
const {Lobby, LobbyCore, newMeta, PROTOCOL_VERSION} = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

const start = 10_000;
const sid = seat => seat.toString(16).padStart(32, '0');
const previousPair = Object.getOwnPropertyDescriptor(globalThis, 'WebSocketRequestResponsePair');
test.before(() => Object.defineProperty(globalThis, 'WebSocketRequestResponsePair', {configurable: true, value: class {}}));
test.after(() => {
  if (previousPair) Object.defineProperty(globalThis, 'WebSocketRequestResponsePair', previousPair);
  else delete globalThis.WebSocketRequestResponsePair;
});

class TestSocket {
  sent = [];
  attachmentReads = 0;
  attachmentWrites = 0;

  constructor(attachment) { this.attachment = structuredClone(attachment); }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  close() { this.closed = true; }
  serializeAttachment(value) {
    this.attachmentWrites++;
    this.attachment = structuredClone(value);
  }
  deserializeAttachment() {
    this.attachmentReads++;
    return structuredClone(this.attachment);
  }
}

function lobbyFixture(positions) {
  const meta = newMeta('BCDF23', 16, start);
  const core = new LobbyCore(meta, {send() {}, close() {}, log() {}, save() {}});
  positions.forEach((x, index) => {
    const seat = index + 1;
    core.join(sid(seat), `socket-${seat}`, start, index === 0 ? {id: 'test-profile', tv: 1} : undefined);
    core.message(seat, {t: 'st', s: 1, x}, start);
  });
  const sockets = [...core.players.values()].map(player => new TestSocket({conn: player.conn, opened: player.joined, player}));
  const disk = new Map([['meta', structuredClone(meta)]]);
  const credits = [];
  const env = {
    DB: {
      prepare: sql => ({bind: (...values) => ({sql, values})}),
      batch: async statements => { credits.push(statements[0].values); },
    },
    STATS: {idFromName: name => name, get: () => ({report: async () => {}})},
  };
  let alarm = null;
  async function wake() {
    const ctx = {
      blockConcurrencyWhile(init) { this.ready = init(); },
      setWebSocketAutoResponse() {},
      getWebSockets: () => sockets.filter(socket => !socket.closed),
      storage: {
        get: async key => Array.isArray(key) ? new Map(key.map(name => [name, structuredClone(disk.get(name))])) : structuredClone(disk.get(key)),
        put: async (key, value) => { disk.set(key, structuredClone(value)); },
        delete: async key => disk.delete(key),
        getAlarm: async () => alarm,
        setAlarm: async time => { alarm = time; },
      },
    };
    const lobby = new Lobby(ctx, env);
    await ctx.ready;
    return lobby;
  }
  return {sockets, credits, wake};
}

const send = (lobby, socket, message) => lobby.webSocketMessage(socket, JSON.stringify(message));

test('ordinary movement reuses the socket cache and checkpoints the final state before idle', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: start});
  const fixture = lobbyFixture([0, 40, 60]);
  const [mover, peer, other] = fixture.sockets;
  const lobby = await fixture.wake();
  const stringify = JSON.stringify;
  let deltaEncodes = 0;
  mock.method(JSON, 'stringify', (message, ...args) => {
    if (message?.t === 'd' && message.p === 1) deltaEncodes++;
    return stringify(message, ...args);
  });

  for (let step = 1; step <= 15; step++) {
    mock.timers.tick(66);
    await send(lobby, mover, {t: 'st', s: step + 1, x: step / 2});
  }
  assert.equal(mover.attachmentReads, 1, 'the adapter only deserializes the socket when it wakes');
  assert.ok(mover.attachmentWrites < 3, 'movement does not rewrite the attachment per message');
  assert.deepEqual(peer.sent, other.sent, 'both near peers see the exact same movement stream');
  assert.equal(peer.sent.length, 15, 'full-rate near movement is preserved');
  assert.equal(deltaEncodes, 15, 'each delta is encoded once for both peers');

  mock.timers.tick(2_000);
  assert.equal(mover.attachment.player.x, 7.5, 'the final movement is checkpointed with no further messages');
  assert.equal(mover.attachment.player.pendMeters, 7.5);
  assert.ok(Math.abs(mover.attachment.player.active - .99) < .000_001, 'pending play time survives with the last position');
  assert.ok(mover.attachmentWrites < 3, 'a quiet flush writes once, rather than once per move');

  const woken = await fixture.wake();
  assert.equal(mover.attachmentReads, 2);
  await send(woken, mover, {t: 'st', s: 17, x: 8});
  assert.equal(mover.attachmentReads, 2, 'the rebuilt adapter also uses its cache');
  assert.equal(mover.sent.some(message => message.t === 'fix'), false, 'the first legal move after waking is accepted');
  assert.deepEqual(peer.sent.at(-1), {t: 'd', p: 1, x: 8});
});

test('checkpointed play time crosses the session minimum after wake and close credits the latest movement', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: start});
  const fixture = lobbyFixture([0, 40]);
  const [mover] = fixture.sockets;
  const lobby = await fixture.wake();
  for (let second = 1; second <= 29; second++) {
    mock.timers.tick(1_000);
    await send(lobby, mover, {t: 'st', s: second + 1, x: second});
  }
  mock.timers.tick(2_000);
  assert.equal(mover.attachment.player.active, 29);
  assert.equal(fixture.credits.length, 0, 'checkpointing alone does not create a profile credit');

  const woken = await fixture.wake();
  mock.timers.tick(1_000);
  await send(woken, mover, {t: 'st', s: 31, x: 30});
  mock.timers.tick(1_000);
  await send(woken, mover, {t: 'st', s: 32, x: 31});
  await woken.webSocketClose(mover);
  await woken.webSocketError(mover);
  assert.deepEqual(fixture.credits, [['test-profile', 1, 33, 31, 1, 1]], 'the session, hosting, seconds and meters are credited once');
});

test('an unexpected wake accepts legal travel since the checkpoint without disabling the clamp', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: start});
  const fixture = lobbyFixture([0, 40]);
  const [mover, peer] = fixture.sockets;
  const lobby = await fixture.wake();
  mock.timers.tick(1_000);
  await send(lobby, mover, {t: 'st', s: 2, x: 13.9});
  mock.timers.tick(900);
  await send(lobby, mover, {t: 'st', s: 3, x: 26.4});
  assert.equal(mover.attachment.player.x, 0, 'the previous checkpoint predates these two accepted moves');

  const evictedAt = Date.now();
  mock.timers.reset();
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: evictedAt});
  const woken = await fixture.wake();
  await send(woken, mover, {t: 'st', s: 4, x: 26.5});
  assert.equal(mover.sent.some(message => message.t === 'fix'), false, 'legal travel can exceed the usual burst budget when the checkpoint is stale');
  assert.deepEqual(peer.sent.at(-1), {t: 'd', p: 1, x: 26.5});

  mock.timers.tick(100);
  await send(woken, mover, {t: 'st', s: 5, x: 250});
  const fix = mover.sent.at(-1);
  assert.equal(fix.t, 'fix');
  assert.ok(fix.x <= 27.91, `expected the normal movement budget on the next update, got x=${fix.x}`);
});

test('a normal idle wake preserves the standard movement burst', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: start + 11_000});
  const fixture = lobbyFixture([0, 40]);
  const [mover] = fixture.sockets;
  const woken = await fixture.wake();

  await send(woken, mover, {t: 'st', s: 2, x: 40});
  assert.deepEqual(mover.sent.at(-1), {t: 'fix', x: 24, y: 0, z: 0});
});

test('a persisted far update is sent after wake even when the player remains stopped', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: start});
  const fixture = lobbyFixture([0, 340, 1000]);
  const [mover, , distant] = fixture.sockets;
  const lobby = await fixture.wake();
  mock.timers.tick(1_000);
  await send(lobby, mover, {t: 'st', s: 2, x: 1});
  mock.timers.tick(100);
  await send(lobby, mover, {t: 'st', s: 3, x: -21});
  assert.equal(mover.attachment.player.x, -21, 'crossing the near boundary checkpoints both players');
  assert.equal(mover.attachment.player.farPend, true);
  assert.equal(distant.sent.at(-1)?.x, 1, 'the far peer must wait for its next update');

  const evictedAt = Date.now();
  mock.timers.reset();
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: evictedAt});
  await fixture.wake();
  mock.timers.tick(1_000);
  const latest = distant.sent.at(-1);
  assert.equal(latest.t, 'd');
  assert.equal(latest.p, 1);
  assert.equal(latest.x, -21, 'wake re-arms the pending far update without waiting for another message');
});

test('a replaced socket is ignored even if its late message and close arrive together', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setTimeout'], now: start});
  const fixture = lobbyFixture([0, 40]);
  const [old, peer] = fixture.sockets;
  const replacement = new TestSocket({conn: 'replacement', opened: start, busy: 1});
  fixture.sockets.push(replacement);
  const lobby = await fixture.wake();

  await send(lobby, replacement, {t: 'hello', v: PROTOCOL_VERSION, sid: sid(1)});
  assert.equal(replacement.sent[0]?.t, 'welcome');
  assert.equal(replacement.sent[0]?.you, 1, 'the cap still permits the existing seat to reconnect');
  assert.equal(old.closed, true);
  await Promise.all([
    send(lobby, old, {t: 'host', a: 'block', p: 2}),
    lobby.webSocketClose(old),
  ]);
  await send(lobby, replacement, {t: 'chat', id: 0});
  assert.deepEqual(peer.sent, [{t: 'chat', p: 1, id: 0}], 'the old socket cannot act and its close did not remove the new host');
  assert.equal(old.attachmentReads, 1, 'stale socket events do not revisit the stored attachment');
});
