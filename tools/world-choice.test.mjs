import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './src/worldChoice';`, resolveDir: root, loader: 'ts'},
  bundle: true, format: 'esm', write: false,
});
const w = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const good = {schema: 'bentonville-stream/1', id: 'bta6-1c53c2cf925054341eb0', tiles: Array.from({length: 155}, (_, i) => ({id: String(i)}))};
const reply = (body, {ok = true, type = 'application/json'} = {}) => async () => ({
  ok, headers: {get: () => type}, json: async () => body,
});

test('explicit map parameters decide the world', async () => {
  assert.deepEqual(await w.chooseWorld('?map=replica', '/', reply(null, {ok: false})), {map: 'replica', explicit: true, reason: 'map=replica'});
  for (const name of ['original', 'legacy', 'ORIGINAL']) {
    const choice = await w.chooseWorld(`?map=${name}`, '/', reply(good));
    assert.equal(choice.map, 'legacy'); assert.equal(choice.explicit, true);
  }
});

test('automation and bare invite links keep the original map', async () => {
  for (const q of ['?verify', '?verify&padverify', '?contractReplay', '?join=ABC234']) {
    const choice = await w.chooseWorld(q, '/', reply(good));
    assert.equal(choice.map, 'legacy', q);
  }
  assert.equal((await w.chooseWorld('?verify&map=replica', '/', reply(good))).map, 'replica');
});

test('a verified staged package makes the replica the default', async () => {
  const urls = [];
  const choice = await w.chooseWorld('', '/game/', async url => { urls.push(url); return reply(good)() });
  assert.equal(choice.map, 'replica'); assert.equal(choice.explicit, false);
  assert.deepEqual(urls, ['/game/replica/v1/manifest.json']);
});

test('anything short of a verified package falls back to the original map', async () => {
  const bad = [
    reply(null, {ok: false}),
    reply('<html>', {type: 'text/html'}),
    reply({...good, id: 'bta6-other'}),
    reply({...good, tiles: good.tiles.slice(1)}),
    reply({...good, schema: 'x'}),
    reply(null),
    async () => { throw new Error('offline') },
    () => new Promise(() => {}),
  ];
  for (const fetcher of bad) {
    const choice = await w.chooseWorld('', '/', fetcher, 50);
    assert.equal(choice.map, 'legacy'); assert.equal(choice.explicit, false);
  }
});

test('the fallback URL forces the original map and drops invite codes', () => {
  const next = new URL(w.originalMapUrl('https://x.test/?map=replica&join=ABC&quality=low'));
  assert.equal(next.searchParams.get('map'), 'original');
  assert.equal(next.searchParams.has('join'), false);
  assert.equal(next.searchParams.get('quality'), 'low');
});

test('the staged manifest, when present, passes the runtime verification', {skip: !existsSync(`${root}public/replica/v1/manifest.json`) && 'replica package not staged'}, () => {
  assert.equal(w.manifestIsVerified(JSON.parse(readFileSync(`${root}public/replica/v1/manifest.json`, 'utf8'))), true);
});
