import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/systems/detour/profiles.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const { selectDetourProfiles } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)
const saveAt = mission => ({ version: 1, story: 'detour', mission })
const profile = (source, id) => selectDetourProfiles(source).cast.find(person => person.id === id)

test('new and unrelated saves only introduce the two leads and Maya', () => {
  for (const save of [undefined, saveAt(0), { ...saveAt(9), story: 'signal-at-sundown' }, { ...saveAt(9), version: 2 }]) {
    const { completed, cast } = selectDetourProfiles(save)
    assert.equal(completed, 0)
    assert.deepEqual(cast.map(person => person.id), ['raul', 'samantha', 'maya'])
    assert.ok(cast.every(person => person.notes.length === 0))
  }
})

test('the leads reveal their hometowns and how they met after the corresponding missions', () => {
  assert.match(profile(saveAt(1), 'raul').notes[0].text, /Springdale/)
  assert.match(profile(saveAt(2), 'samantha').notes[0].text, /Rogers/)
  for (const lead of ['raul', 'samantha']) {
    assert.equal(profile({ ...saveAt(2), step: 2, running: true }, lead).notes.some(note => /rehearsal/.test(note.label)), false)
    const rehearsal = profile(saveAt(3), lead).notes.find(note => /rehearsal/.test(note.label)).text
    assert.match(rehearsal, /stuck cart/)
    assert.match(rehearsal, /became a couple/)
  }
})

test('cast entries and plot details unlock independently as the main story progresses', () => {
  assert.equal(profile(saveAt(3), 'eli'), undefined)
  assert.equal(profile(saveAt(4), 'eli').name, 'Eli Mercer')
  assert.equal(profile(saveAt(4), 'eli').notes.length, 0)
  assert.equal(profile(saveAt(5), 'jules'), undefined)
  assert.equal(profile(saveAt(6), 'jules').name, 'Jules Avery')
  assert.equal(profile(saveAt(5), 'inez'), undefined)
  assert.match(profile(saveAt(6), 'inez').summary, /A Map for the Rain/)
  assert.equal(profile(saveAt(7), 'eli').notes.length, 1)
  assert.equal(profile(saveAt(8), 'eli').notes.length, 2)
  assert.equal(profile(saveAt(8), 'marisol'), undefined)
  assert.equal(profile(saveAt(9), 'marisol').name, 'Marisol Keene')
})

test('profile progress follows the canonical checkpoint and safely accepts legacy main saves', () => {
  assert.equal(selectDetourProfiles({ version: 1, mission: 3 }).completed, 3)
  for (const mission of [-1, 3.1, '9', 10, Infinity, undefined]) {
    assert.equal(selectDetourProfiles({ ...saveAt(mission), completed: [0, 1, 2, 3, 4, 5, 6, 7, 8] }).completed, 0)
  }
})
