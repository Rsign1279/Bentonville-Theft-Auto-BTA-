import assert from 'node:assert/strict'
import test from 'node:test'
import {PursuitScanner} from '../src/systems/pursuitScanner.ts'

const pursued = {stage: 'chase', stars: 2, active: true, inRange: true}
const tick = (scanner, state = pursued, dt = 1 / 60) => scanner.update(dt, state)

test('scanner emits one authored subtitle per cue and spaces repeated chatter', () => {
  const scanner = new PursuitScanner({synth: null})
  const first = tick(scanner)
  assert.equal(first.speaker, 'Patrol')
  assert.ok(first.seconds >= 2.4 && first.seconds <= 4.2)
  for (let i = 0; i < 359; i++) assert.equal(tick(scanner), null)
  const second = tick(scanner, pursued, .1)
  assert.equal(second.speaker, 'Dispatch')
  assert.notEqual(second.text, first.text)
  assert.equal(tick(scanner, pursued, 9.9), null)
  assert.notEqual(tick(scanner, pursued, .2).text, first.text)
})

test('an out-of-range patrol does not speak and a safety context clears pending chatter', () => {
  const scanner = new PursuitScanner({synth: null})
  assert.equal(tick(scanner, {...pursued, inRange: false}), null)
  assert.ok(tick(scanner))
  assert.equal(tick(scanner, {...pursued, active: false}, 100), null)
  assert.equal(tick(scanner, {...pursued, stage: 'calm', stars: 0}), null)
  assert.equal(tick(scanner, {...pursued, stars: 0}), null)
  assert.ok(tick(scanner, {...pursued, stage: 'search', inRange: false}))
})

test('capture and release are single notifications and cannot interrupt another cue', () => {
  const scanner = new PursuitScanner({synth: null})
  const contact = {...pursued, stage: 'contact'}
  const capture = {...pursued, stage: 'capture'}
  const release = {...pursued, stage: 'release', stars: 0}
  assert.ok(tick(scanner, contact))
  assert.equal(tick(scanner, capture, .5), null)
  assert.ok(tick(scanner, capture, 5.5))
  assert.equal(tick(scanner, capture, 25), null)
  assert.ok(tick(scanner, release))
  assert.equal(tick(scanner, release, 25), null)
})

function fakeSpeech(voices) {
  const spoken = []
  let cancelled = 0
  const synth = {getVoices: () => voices, speaking: false, pending: false,
    speak: utterance => spoken.push(utterance), cancel: () => { cancelled++ }}
  const scanner = new PursuitScanner({synth, createUtterance: text => ({text})})
  return {scanner, spoken, synth, cancelled: () => cancelled}
}

test('only explicitly local English voices speak authored cue text', () => {
  const cloud = {lang: 'en-US', localService: false}
  const french = {lang: 'fr-FR', localService: true}
  const local = {lang: 'en-US', localService: true}
  const unavailable = fakeSpeech([cloud, french])
  assert.equal(unavailable.scanner.play(tick(unavailable.scanner), false), false)
  assert.deepEqual(unavailable.spoken, [])
  const available = fakeSpeech([cloud, french, local])
  const cue = tick(available.scanner)
  assert.equal(available.scanner.play(cue, true), false)
  assert.equal(available.scanner.play(cue, false), true)
  assert.equal(available.spoken[0].voice, local)
  assert.equal(available.spoken[0].text, cue.text)
  assert.equal(available.scanner.play(cue, false), false)
  available.scanner.stop()
  available.scanner.stop()
  assert.equal(available.cancelled(), 1)
})

test('scanner leaves the shared Detour speech queue alone when it is busy', () => {
  const available = fakeSpeech([{lang: 'en-GB', localService: true}])
  const cue = tick(available.scanner)
  available.synth.pending = true
  assert.equal(available.scanner.play(cue, false), false)
  available.scanner.reset()
  assert.equal(available.cancelled(), 0)
  available.synth.pending = false
  assert.equal(available.scanner.play(cue, false), true)
  available.spoken[0].onend()
  available.scanner.stop()
  assert.equal(available.cancelled(), 0)
})
