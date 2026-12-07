import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/systems/detour/voices'",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  format: 'esm',
  write: false,
})

const {DetourVoices, DETOUR_VOICE_PROFILES, detourVoiceCueId} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)

const line = (speaker, text = 'First stop is the shop.', id) => ({speaker, text, id})
const voice = (name, localService = true, lang = 'en-US') => ({name, localService, lang})

function harness(voices, options) {
  let available = voices
  let cancels = 0
  const utterances = []
  const listeners = new Set()
  const synth = {
    getVoices: () => available,
    speak: utterance => utterances.push(utterance),
    cancel: () => cancels++,
    addEventListener: (name, handler) => {
      assert.equal(name, 'voiceschanged')
      listeners.add(handler)
    },
    removeEventListener: (name, handler) => {
      assert.equal(name, 'voiceschanged')
      listeners.delete(handler)
    },
  }
  const director = new DetourVoices({synth, createUtterance: text => ({text}), ...options})
  return {
    director, synth, utterances, listeners, get cancels() { return cancels },
    changeVoices: next => {
      available = next
      for (const listener of listeners) listener()
    },
  }
}

test('authored cue IDs are stable and legacy cues include both speaker and line', () => {
  const original = line('Samantha', 'Meet me at the shop.')
  assert.equal(detourVoiceCueId(line('Samantha', 'New wording', 'fri.intro.2')), 'fri.intro.2')
  assert.equal(detourVoiceCueId(original), detourVoiceCueId(line(' Samantha (phone) ', original.text)))
  assert.notEqual(detourVoiceCueId(original), detourVoiceCueId(line('Raul', original.text)))
  assert.notEqual(detourVoiceCueId(original), detourVoiceCueId(line('Samantha', 'Meet me at the Square.')))
})

test('the lead voices select different installed English voices and avoid hosted voices', () => {
  const first = voice('First installed')
  const second = voice('Second installed', true, 'en-GB')
  const {director, utterances} = harness([voice('Hosted', false), voice('French', true, 'fr-FR'), first, second])
  director.speak(line('Raul'))
  director.speak(line('Samantha'))
  assert.deepEqual(utterances.map(utterance => utterance.voice), [first, second])
  assert.equal(utterances[1].lang, 'en-GB')
  assert.ok(utterances[0].pitch < utterances[1].pitch)
  assert.ok(utterances[0].rate < utterances[1].rate)

  const single = harness([first])
  for (const speaker of ['Raul', 'Samantha', 'Maya Torres', 'Nora Whitfield', 'Theo Park', 'Jules Avery',
    'Rosa Delgado', 'Ada Hollis', 'Wes Carter', 'Eli Mercer', 'Inez Flores', 'Willa Boone', 'Cal Moreno', 'Leah Webb',
    'Ben Ortiz', 'Priya Shah', 'Devon Mills', 'Marisol Keene', 'Emerson Vega']) {
    assert.ok(Object.hasOwn(DETOUR_VOICE_PROFILES, speaker.toLowerCase()))
    single.director.speak(line(speaker))
  }
  const delivery = single.utterances.map(({rate, pitch}) => `${rate}:${pitch}`)
  assert.equal(new Set(delivery).size, delivery.length)
  assert.equal(delivery.length, 19)
})

test('voice discovery speaks only the latest visible line once installed voices arrive', () => {
  const h = harness([])
  h.director.speak(line('Raul', 'Old line'))
  h.director.speak(line('Maya Torres', 'Current line'))
  assert.equal(h.listeners.size, 1)
  h.changeVoices([voice('Hosted', false)])
  assert.equal(h.utterances.length, 0)
  h.changeVoices([voice('Installed')])
  assert.deepEqual(h.utterances.map(utterance => utterance.text), ['Current line'])
  assert.equal(h.listeners.size, 0)

  const leaving = harness([])
  leaving.director.speak(line('Samantha'))
  leaving.director.stop()
  leaving.changeVoices([voice('Installed')])
  assert.equal(leaving.utterances.length, 0)
  assert.equal(leaving.listeners.size, 0)
})

test('recordings receive stable cues, and cancellation ignores delayed fallbacks', async () => {
  const recorded = []
  const h = harness([voice('Installed')], {
    recorded: (cue, signal) => {
      recorded.push({cue, signal})
      return new Promise(resolve => { recorded.at(-1).resolve = resolve })
    },
  })
  h.director.speak(line('Raul', 'Recording starts', 'fri.opening.1'))
  h.director.speak(line('Samantha', 'Next line', 'fri.opening.2'))
  assert.equal(recorded[0].signal.aborted, true)
  assert.equal(recorded[0].cue.id, 'fri.opening.1')
  recorded[0].resolve(false)
  recorded[1].resolve(true)
  await Promise.resolve()
  assert.equal(h.utterances.length, 0, 'stale fallback stays silent while playback owns the newest cue')
  h.director.stop()
  assert.equal(recorded[1].signal.aborted, true)
  assert.equal(h.cancels, 0, 'a recording never cancels the native speech queue')
})

test('recording errors fall back while unavailable or blocked browser speech stays optional', async () => {
  const h = harness([voice('Installed')], {recorded: () => Promise.reject(new Error('missing recording'))})
  h.director.speak(line('Nora Whitfield'))
  await Promise.resolve()
  assert.equal(h.utterances.length, 1)

  const blocked = harness([voice('Installed')])
  blocked.synth.speak = () => { throw new Error('autoplay denied') }
  assert.doesNotThrow(() => blocked.director.speak(line('Samantha')))
  assert.doesNotThrow(() => new DetourVoices({synth: null}).speak(line('Raul')))
})

test('stop and disable release pending speech without touching unrelated audio', () => {
  const h = harness([voice('Installed')])
  h.director.stop()
  assert.equal(h.cancels, 0)
  h.director.speak(line('Raul'))
  h.director.setEnabled(false)
  assert.equal(h.cancels, 1)
  h.director.speak(line('Samantha'))
  assert.equal(h.utterances.length, 1)
  h.director.setEnabled(true)
  h.director.speak(line('Samantha'))
  h.utterances[1].onend()
  h.director.stop()
  assert.equal(h.cancels, 1)
})
