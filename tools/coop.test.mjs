import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [module]} = await build({
  stdin: {
    contents: `
      export * from './src/systems/coop';
      export {RegionalPlanning, planningSites} from './src/systems/regionalPlanning';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(module.text).toString('base64')}`);

test('snapshot survives serialize/deserialize round-trip', () => {
  const s = new m.CrewSession().join({id: 'p1', name: 'You', seat: 'local', ready: true}).join({id: 'p2', name: 'Pal', seat: 'simulated', ready: false});
  s.step(); s.step();
  const snap = s.snapshot({stage: 'panel', cash: 195, nested: {a: [1, 2]}});
  assert.deepEqual(m.deserializeSnapshot(m.serializeSnapshot(snap)), snap);
  assert.equal(m.deserializeSnapshot('nope'), null);
  assert.equal(m.deserializeSnapshot('{"version":2}'), null);
  const cleaned = m.deserializeSnapshot('{"version":1,"tick":-3,"crew":[{"seat":"alien"}],"world":[]}');
  assert.deepEqual(cleaned, {version: 1, tick: 0, crew: [{id: 'seat-0', name: 'Crew', seat: 'remote', ready: false}], world: {}});
});

test('loopback transport preserves order and copies messages', () => {
  const t = new m.LocalLoopbackTransport();
  const s = new m.CrewSession(t);
  const intent = {type: 'symbol', symbol: 'leaf'};
  s.sendIntent('p2', intent); s.sendIntent('p2', {type: 'advance'}); s.sendSnapshot('p1', {x: 1});
  intent.symbol = 'sun';
  const got = t.receive();
  assert.deepEqual(got.map(x => x.seq), [1, 2, 3]);
  assert.equal(got[0].intent.symbol, 'leaf');
  assert.equal(got[2].type, 'snapshot');
  assert.deepEqual(t.receive(), []);
  t.close(); t.send(got[0]); assert.equal(t.pending, 0);
});

test('simulated partner completes the relay board through planning intents', () => {
  const planning = new m.RegionalPlanning();
  const site = m.planningSites;
  const actor = (at, lead = 'rowan') => ({...at, lead, stars: 0, onFoot: true});
  planning.advance(actor(site.casing));
  planning.inviteAssist();
  const a = actor(site.panel);
  assert.equal(planning.advance(a).kind, 'board');
  const coop = new m.CoopHeist({enabled: true});
  assert.equal(coop.session.crew.length, 2);
  const results = [];
  for (let i = 0; i < 200 && planning.view(a).stage === 'panel'; i++) {
    const v = planning.view(a);
    const r = coop.update(.1, v.assist ? v.board : null, planning, a);
    if (r) results.push(r.line);
    planning.update(.1);
  }
  assert.equal(planning.view(a).stage, 'pickup');
  assert.ok(results.length >= 4);
  assert.ok(results.every(l => !/did not match/.test(l)));
});

test('disabled hook is a no-op', () => {
  let calls = 0;
  const coop = new m.CoopHeist();
  const target = {handle() { calls++; return null; }};
  const board = {symbols: ['sun'], index: 0, assistantSeconds: 0};
  for (let i = 0; i < 50; i++) assert.equal(coop.update(1, board, target, {x: 0, z: 0, lead: 'drew', stars: 0, onFoot: true}), null);
  assert.equal(calls, 0);
  assert.equal(coop.session.crew.length, 0);
  assert.equal(coop.session.snapshot().tick, 0);
});
