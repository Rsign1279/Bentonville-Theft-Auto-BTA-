import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/systems/detour/dialogue'; export * from './src/systems/detour/missions';",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  format: 'esm',
  write: false,
})
const {DETOUR_NAMES, DETOUR_INTRO, DETOUR_DIALOGUE, DETOUR_PHONE_CALL_STEPS, DETOUR_STORY_TEXTS, DETOUR_MISSIONS, DETOUR_STORIES} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)

const characters = new Set(Object.values(DETOUR_NAMES))
const stepsOf = steps => steps.flatMap(step => step.kind === 'parallel'
  ? [step, ...stepsOf(step.raul), ...stepsOf(step.samantha)] : [step])

test('the opening uses the leads and Maya and keeps the later discovery for the story', () => {
  const {raul, samantha, maya, eli} = DETOUR_NAMES
  assert.deepEqual(new Set(DETOUR_INTRO.map(line => line.speaker)), new Set([raul, samantha, maya]))
  assert.deepEqual(new Set(DETOUR_INTRO.map(line => line.shot)), new Set(['square', 'couple', 'shop']))
  const opening = DETOUR_INTRO.map(line => line.text).join(' ')
  assert.match(opening, /quick money/)
  assert.match(opening, /controller.*lights/)
  assert.ok(!opening.includes(eli))
  assert.doesNotMatch(opening, /financial records|Fort Smith|Little Rock/)
})

test('every authored talk objective and speaking role has a stable character name', () => {
  for (const mission of [...DETOUR_MISSIONS, ...Object.values(DETOUR_STORIES).flat()]) {
    for (const step of stepsOf(mission.steps)) {
      if (step.kind !== 'talk') continue
      assert.ok(characters.has(step.npc), `${step.id} points to an unnamed contact`)
      const dialogue = DETOUR_DIALOGUE[step.dialogue]
      assert.ok(dialogue?.length, `${step.id} has playable dialogue`)
      for (const line of dialogue) assert.ok(characters.has(line.speaker), `${step.dialogue} has an unnamed speaker`)
    }
  }
})

test('authored phone calls link to existing named talk steps', () => {
  const steps = DETOUR_MISSIONS.flatMap(mission => stepsOf(mission.steps))
  assert.equal(Object.keys(DETOUR_PHONE_CALL_STEPS).length, 3)
  for (const [id, contact] of Object.entries(DETOUR_PHONE_CALL_STEPS)) {
    const step = steps.find(candidate => candidate.id === id)
    assert.equal(step?.kind, 'talk', id)
    assert.equal(step.npc, contact, id)
  }
})

test('story texts unlock in checkpoint order and protect the early mystery', () => {
  let previous = -1
  for (const {after, from, to, text} of DETOUR_STORY_TEXTS) {
    assert.ok(Number.isInteger(after) && after >= previous && after <= DETOUR_MISSIONS.length)
    assert.ok(characters.has(from) && characters.has(to) && from !== to)
    assert.ok(text.trim().length > 0)
    if (after < 3) assert.doesNotMatch(text, /Crestline|Eli|Fort Smith|Little Rock|repair bill/)
    previous = after
  }
  assert.equal(DETOUR_STORY_TEXTS[0].after, 0)
  assert.equal(previous, 9)
})
