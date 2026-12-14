import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const load = async file => {
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(new URL(`../src/systems/detour/${file}`, import.meta.url))],
    bundle: true, platform: 'node', format: 'esm', write: false,
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)
}
const { CHAPTER_HOOKS, selectChapterHooks } = await load('chapterHooks.ts')
const { decodeDetour, freshDetour } = await load('save.ts')

test('five original, kid-friendly hooks cover the Arkansas towns', () => {
  assert.deepEqual(CHAPTER_HOOKS.map(h => h.place), ['Little Rock', 'Hot Springs', 'Fayetteville', 'Eureka Springs', 'Fort Smith'])
  assert.equal(new Set(CHAPTER_HOOKS.map(h => h.id)).size, 5)
  const text = CHAPTER_HOOKS.map(h => `${h.title} ${h.text}`).join(' ')
  assert.doesNotMatch(text, /blood|gore|kill|gun|dead|weapon|Jason|Lucia|Vice City|Rockstar/i)
})

test('hooks stay locked until mission 9 is finished', () => {
  assert.deepEqual(selectChapterHooks(undefined), [])
  assert.deepEqual(selectChapterHooks({ version: 1, story: 'detour', mission: 8 }), [])
  assert.deepEqual(selectChapterHooks({ version: 1, story: 'signal-at-sundown', mission: 9 }), [])
  assert.equal(selectChapterHooks({ version: 1, story: 'detour', mission: 9 }).length, 5)
  assert.equal(selectChapterHooks({ version: 1, mission: 9 }).length, 5)
})

test('save decode migrates old saves and drops unknown or early hook ids', () => {
  assert.deepEqual(freshDetour().hooks, [])
  assert.deepEqual(decodeDetour({ version: 1, story: 'detour', mission: 4 }).hooks, [])
  assert.deepEqual(decodeDetour({ version: 1, story: 'detour', mission: 4, hooks: ['bogus', 'fort-smith-ledger', 7] }).hooks, ['fort-smith-ledger'])
  assert.equal(decodeDetour({ version: 1, story: 'detour', mission: 9 }).hooks.length, 5)
  assert.equal(decodeDetour({ version: 1, story: 'detour', mission: 9, hooks: 'x' }).hooks.length, 5)
})
