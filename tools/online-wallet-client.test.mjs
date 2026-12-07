import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {test} from 'node:test'
import {build} from 'esbuild'

const compiled = await build({
  stdin: {contents: `export * from './src/online/profile';`, resolveDir: resolve(import.meta.dirname, '..')},
  write: false,
  bundle: true,
  format: 'esm',
  platform: 'node',
})
const {PROFILE_KEY, ProfileClient, readWalletView} =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`)
const fixtureToken = digit => `p1.${digit.repeat(22)}.1.${digit.repeat(43)}`
const example = {tickets: 12, stamps: 3, owned: [4, 1]}
const response = (status, body) => ({status, ok: status === 200, json: async () => body})

function profile(fetch) {
  const fields = new Map([[PROFILE_KEY, fixtureToken('1')]])
  const storage = {
    getItem: key => fields.get(key) ?? null,
    setItem: (key, value) => fields.set(key, value),
    removeItem: key => fields.delete(key),
  }
  return {storage, client: new ProfileClient('https://game.test', {storage, fetch})}
}

test('wallet and purchase use the anonymous profile and only the catalog SKU travels with a purchase', async () => {
  const calls = []
  const {client} = profile(async (url, init) => {
    calls.push({url, init})
    return response(200, {...example, owned: [4, 1, 4, 800], extra: 'ignored'})
  })
  for (const result of [await client.wallet(), await client.purchase(1)]) {
    assert.deepEqual(result, {ok: true, wallet: {tickets: 12, stamps: 3, owned: [1, 4]}})
  }
  assert.deepEqual(calls.map(({url, init}) => [url, init.method, init.body]), [
    ['https://game.test/profiles/wallet', 'GET', undefined],
    ['https://game.test/profiles/purchase', 'POST', '{"sku":1}'],
  ])
  for (const {init} of calls) {
    assert.equal(init.headers.Authorization, `Bearer ${fixtureToken('1')}`)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.cache, 'no-store')
  }
})

test('bad catalog IDs stay local and insufficient funds have fixed copy', async () => {
  let calls = 0
  const {client} = profile(async () => {
    calls++
    return response(409, {error: 'insufficient-funds', message: 'ignored'})
  })
  assert.equal((await client.purchase(999)).error, 'invalid-sku')
  assert.equal(calls, 0)
  const denied = await client.purchase(1)
  assert.equal(denied.error, 'insufficient-funds')
  assert.match(denied.message, /enough earned currency/)
  assert.equal(calls, 1)
})

test('a resuming profile retains its newer token when an earlier wallet request finishes', async () => {
  for (const status of [200, 401]) {
    let finish
    const {client, storage} = profile(() => new Promise(resolve => { finish = resolve }))
    const pending = client.wallet()
    storage.setItem(PROFILE_KEY, fixtureToken('2'))
    finish(response(status, example))
    assert.equal((await pending).error, 'signed-out')
    assert.equal(client.token(), fixtureToken('2'))
  }
})

test('invalid wallets fail closed and a response for a revoked current token signs out', async () => {
  for (const tickets of [-1, Infinity, 3.3, '12']) assert.equal(readWalletView({...example, tickets}), null)
  assert.equal(readWalletView({...example, owned: {1: true}}), null)
  const {client} = profile(async () => response(401, {error: 'signed-out'}))
  assert.equal((await client.wallet()).error, 'signed-out')
  assert.equal(client.token(), null)
})
