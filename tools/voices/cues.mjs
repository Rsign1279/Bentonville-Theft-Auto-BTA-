// Lists every recorded voice cue: the Detour story lines and the pursuit scanner calls.
// `node tools/voices/cues.mjs --json` prints them for tools/voices/generate.py.
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('../..', import.meta.url))

async function load(contents) {
  const {outputFiles: [bundle]} = await build({stdin: {contents, resolveDir: root}, bundle: true, format: 'esm', write: false})
  return import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)
}

export const speakerKey = name => name.trim().toLowerCase().replace(/\s*\([^)]*\)$/, '')

export async function collectVoiceCues() {
  const {detourSpokenLines, PURSUIT_SCANNER_CALLS} = await load(
    "export {detourSpokenLines} from './src/systems/detour/dialogue'\nexport {PURSUIT_SCANNER_CALLS} from './src/systems/pursuitScanner'")
  const cues = detourSpokenLines().map(line => ({...line, kind: 'story'}))
  for (const [stage, calls] of Object.entries(PURSUIT_SCANNER_CALLS))
    calls.forEach((call, index) => cues.push({id: `scanner.${stage}.${index}`, speaker: call.speaker, text: call.text, kind: 'scanner'}))
  return cues
}

/** FNV-1a, base 36: the same hash the game uses for cue ids. */
export function fnv36(text) {
  let hash = 2166136261
  for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0), 16777619)
  return (hash >>> 0).toString(36)
}

/** File name for a cue: changes whenever the line's text changes. */
export const voiceFileName = cue => `${fnv36(cue.id)}-${fnv36(cue.text.trim())}.mp3`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cues = await collectVoiceCues()
  if (process.argv.includes('--json')) process.stdout.write(JSON.stringify(cues.map(cue => ({...cue, key: speakerKey(cue.speaker), file: voiceFileName(cue)}))))
  else console.log(`${cues.length} cues`)
}
