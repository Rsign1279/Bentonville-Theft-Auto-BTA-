import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync, readdirSync, statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {collectVoiceCues, speakerKey, voiceFileName} from './voices/cues.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const cues = await collectVoiceCues()
const manifest = readFileSync(`${root}src/systems/voiceManifest.ts`, 'utf8')
const files = Object.fromEntries([...manifest.matchAll(/^\s*("(?:[^"\\]|\\.)*"): ("[^"]+"),$/gm)].map(([, id, file]) => [JSON.parse(id), JSON.parse(file)]))
const cast = JSON.parse(readFileSync(`${root}tools/voices/cast.json`, 'utf8'))
const dir = `${root}public/voices/`

test('every spoken story line and scanner call has a recording, and nothing else', () => {
  assert.ok(cues.length >= 120)
  assert.equal(new Set(cues.map(cue => cue.id)).size, cues.length)
  assert.deepEqual(Object.keys(files).sort(), cues.map(cue => cue.id).sort())
  for (const cue of cues) assert.equal(files[cue.id], voiceFileName(cue), `${cue.id} is out of date: rerun npm run bake:voices`)
  assert.deepEqual(readdirSync(dir).filter(name => name.endsWith('.mp3')).sort(), Object.values(files).sort())
})

test('clips are small and the whole cast stays light', () => {
  let total = 0
  for (const file of Object.values(files)) {
    const {size} = statSync(dir + file)
    assert.ok(size > 1000 && size < 200_000, `${file}: ${size} bytes`)
    total += size
  }
  assert.ok(total < 5 * 1024 * 1024, `${total} bytes`)
})

test('every speaker is cast', () => {
  for (const cue of cues) assert.ok(cast[speakerKey(cue.speaker)]?.voice, cue.speaker)
})
