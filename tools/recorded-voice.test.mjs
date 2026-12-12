import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {contents: "export * from './src/systems/recordedVoice'\nexport * from './src/systems/detour/voices'\nexport * from './src/systems/pursuitScanner'",
    resolveDir: fileURLToPath(new URL('..', import.meta.url))},
  bundle: true, format: 'esm', write: false,
})
const {RecordedVoices, DetourVoices, PursuitScanner} = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)

function fakeAudio(log, fail = false) {
  return () => {
    const element = {src: '', volume: 1, preload: '', paused: true,
      play() { log.push(['play', element.src]); if (fail) return Promise.reject(new Error('no source')); element.paused = false; return Promise.resolve() },
      pause() { element.paused = true; log.push(['pause']) },
      load() { log.push(['load']) },
      removeAttribute(name) { if (name === 'src') element.src = '' },
    }
    log.push(['create'])
    return element
  }
}
const files = {'intro-1': 'a.mp3', 'intro-2': 'b.mp3', 'scanner.chase.0': 'c.mp3'}
const signal = () => new AbortController()

test('a catalogued line plays from the voices folder', async () => {
  const log = []
  const voices = new RecordedVoices({files, base: 'voices/', createAudio: fakeAudio(log)})
  assert.equal(await voices.playStory({id: 'intro-1', speaker: 'Raul', text: 'x'}, signal().signal), true)
  assert.deepEqual(log.find(entry => entry[0] === 'play'), ['play', 'voices/a.mp3'])
})

test('a missing or failing clip reports false so speech can fall back', async () => {
  const log = []
  const voices = new RecordedVoices({files, base: 'voices/', createAudio: fakeAudio(log, true)})
  assert.equal(await voices.playStory({id: 'nope', speaker: 'Raul', text: 'x'}, signal().signal), false)
  assert.equal(await voices.playStory({id: 'intro-1', speaker: 'Raul', text: 'x'}, signal().signal), false)
})

test('abort stops and unloads the clip; one element is reused per channel', async () => {
  const log = []
  const voices = new RecordedVoices({files, base: 'v/', createAudio: fakeAudio(log)})
  const control = signal()
  await voices.playStory({id: 'intro-1', speaker: 'Raul', text: 'x'}, control.signal)
  control.abort()
  assert.ok(log.some(entry => entry[0] === 'pause'))
  await voices.playStory({id: 'intro-2', speaker: 'Raul', text: 'x'}, signal().signal)
  assert.equal(log.filter(entry => entry[0] === 'create').length, 1)
})

test('prefetch holds one spare clip and hands it to the next line', async () => {
  const log = []
  const voices = new RecordedVoices({files, base: 'v/', createAudio: fakeAudio(log)})
  voices.prefetch('intro-1')
  voices.prefetch('intro-2')
  assert.equal(log.filter(entry => entry[0] === 'create').length, 1)
  await voices.playStory({id: 'intro-2', speaker: 'Raul', text: 'x'}, signal().signal)
  assert.equal(log.filter(entry => entry[0] === 'create').length, 1)
  const log2 = []
  const off = new RecordedVoices({files, base: 'v/', createAudio: fakeAudio(log2), prefetch: false})
  off.prefetch('intro-1')
  assert.equal(log2.length, 0)
})

test('DetourVoices uses the recording first and browser speech only when it fails', async () => {
  const spoken = []
  const synth = {getVoices: () => [{localService: true, lang: 'en-US'}], speak: u => spoken.push(u.text), cancel() {}}
  const played = new DetourVoices({synth, createUtterance: text => ({text}), recorded: () => Promise.resolve(true)})
  played.speak({speaker: 'Raul', text: 'Recorded.'})
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(spoken, [])
  const missing = new DetourVoices({synth, createUtterance: text => ({text}), recorded: () => Promise.resolve(false)})
  missing.speak({speaker: 'Raul', text: 'Fallback.'})
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(spoken, ['Fallback.'])
})

test('scanner calls carry stable ids and play the recording before browser speech', () => {
  const played = []
  let stopped = 0
  const scanner = new PursuitScanner({synth: null, recorded: {play: (id, volume) => (played.push([id, volume]), true), stop: () => stopped++}})
  const cue = scanner.update(1, {stage: 'chase', stars: 2, active: true, inRange: true})
  assert.equal(cue.id, 'scanner.chase.0')
  assert.equal(scanner.play(cue, false), true)
  assert.equal(played[0][0], 'scanner.chase.0')
  assert.equal(scanner.play(cue, true), false)
  scanner.stop()
  assert.equal(stopped, 1)
})
