import assert from 'node:assert/strict'
import {test} from 'node:test'
import {build} from 'esbuild'
import {resolve} from 'node:path'

const compiled = await build({
  stdin: {
    contents: `export * from './src/online/avatarSelection'; export {defaultAvatarOptions, encodeAvatar} from './src/entities/avatars';`,
    resolveDir: resolve(import.meta.dirname, '..'),
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
})
const {AVATAR_SELECTION_KEY, readAvatarSelection, writeAvatarSelection, defaultAvatarOptions, encodeAvatar} =
  await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`)

test('avatar preference stores just the packed preset and resets to the original look', () => {
  const values = new Map()
  const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)}
  const id = encodeAvatar({...defaultAvatarOptions, hair: 3, outfit: 2})
  assert.ok(id > 0)
  assert.equal(readAvatarSelection(storage), 0)
  writeAvatarSelection(storage, id)
  assert.deepEqual([...values], [[AVATAR_SELECTION_KEY, String(id)]])
  assert.equal(readAvatarSelection(storage), id)
  writeAvatarSelection(storage, 0)
  assert.equal(values.get(AVATAR_SELECTION_KEY), '0')
  assert.equal(readAvatarSelection(storage), 0)
})

test('avatar preference rejects malformed and reserved identifiers', () => {
  for (const saved of ['-1', '2.0', '2e0', '0x2', '02', ' 2', '2\n', '16385', '4', 'unexpected', '1'.repeat(256)]) {
    const storage = {getItem: () => saved, setItem: () => assert.fail('unexpected storage write')}
    assert.equal(readAvatarSelection(storage), 0, saved)
  }
  const storage = {getItem: () => null, setItem: () => assert.fail('unexpected storage write')}
  for (const id of [NaN, 4, -1, 16385, 0.5, '2']) writeAvatarSelection(storage, id)
})

test('blocked browser storage leaves the runtime free to use the selected avatar', () => {
  const blocked = () => { throw Error('Storage is disabled') }
  assert.equal(readAvatarSelection({getItem: blocked, setItem: blocked}), 0)
  assert.doesNotThrow(() => writeAvatarSelection({getItem: blocked, setItem: blocked}, 2))
  assert.equal(readAvatarSelection(null), 0)
  assert.doesNotThrow(() => writeAvatarSelection(null, 2))
})
