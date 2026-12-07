export interface DetourVoiceLine {
  readonly id?: string
  readonly speaker: string
  readonly text: string
}

export type DetourVoiceCue = DetourVoiceLine & {readonly id: string}

/** Return true after starting a recording. Stop its playback when the signal aborts. */
export type DetourRecordingPlayer = (cue: DetourVoiceCue, signal: AbortSignal) => boolean | Promise<boolean>

type VoiceProfile = {readonly slot: number; readonly rate: number; readonly pitch: number}

export const DETOUR_VOICE_PROFILES: Readonly<Record<string, VoiceProfile>> = {
  'raul': {slot: 0, rate: .94, pitch: .83},
  'samantha': {slot: 1, rate: 1.04, pitch: 1.15},
  'maya torres': {slot: 2, rate: .98, pitch: .97},
  'nora whitfield': {slot: 3, rate: .91, pitch: 1.06},
  'theo park': {slot: 4, rate: 1.10, pitch: 1.00},
  'jules avery': {slot: 5, rate: .96, pitch: 1.11},
  'rosa delgado': {slot: 6, rate: .92, pitch: 1.19},
  'ada hollis': {slot: 7, rate: .86, pitch: .91},
  'wes carter': {slot: 8, rate: 1.01, pitch: .88},
  'eli mercer': {slot: 9, rate: .87, pitch: .77},
  'inez flores': {slot: 10, rate: .99, pitch: 1.23},
  'willa boone': {slot: 11, rate: 1.08, pitch: 1.20},
  'cal moreno': {slot: 12, rate: .89, pitch: .93},
  'leah webb': {slot: 13, rate: 1.06, pitch: 1.09},
  'ben ortiz': {slot: 14, rate: .93, pitch: 1.27},
  'priya shah': {slot: 15, rate: 1.12, pitch: 1.07},
  'devon mills': {slot: 16, rate: .96, pitch: .86},
  'marisol keene': {slot: 17, rate: .88, pitch: 1.03},
  'emerson vega': {slot: 18, rate: 1.09, pitch: 1.25},
  'narrator': {slot: 19, rate: .90, pitch: .90},
}

const defaultProfile: VoiceProfile = {slot: 0, rate: 1, pitch: 1}
const speakerKey = (name: string) => name.trim().toLowerCase().replace(/\s*\([^)]*\)$/, '')

/** Unnumbered legacy lines still have repeatable keys for a recorded catalog. */
export function detourVoiceCueId(line: DetourVoiceLine): string {
  if (line.id?.trim()) return line.id
  const speaker = speakerKey(line.speaker)
  let hash = 2166136261
  for (const char of line.text.trim()) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619)
  return `${speaker.replace(/[^a-z0-9]+/g, '-')}:${(hash >>> 0).toString(36)}`
}

type SpeechEngine = Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel'>
  & Partial<Pick<SpeechSynthesis, 'addEventListener' | 'removeEventListener'>>

export interface DetourVoiceOptions {
  readonly recorded?: DetourRecordingPlayer
  readonly enabled?: boolean
  readonly synth?: SpeechEngine | null
  readonly createUtterance?: (text: string) => SpeechSynthesisUtterance
}

function localEnglishVoices(voices: readonly SpeechSynthesisVoice[]) {
  return voices.filter(({localService, lang}) => localService && /^en(?:[-_]|$)/i.test(lang))
}

/** Optional audio for authored captions. The campaign remains in charge of visible dialogue and timing. */
export class DetourVoices {
  private readonly synth: SpeechEngine | null
  private readonly createUtterance: (text: string) => SpeechSynthesisUtterance
  private readonly recorded?: DetourRecordingPlayer
  private enabled: boolean
  private current?: AbortController
  private utterance?: SpeechSynthesisUtterance

  constructor(options: DetourVoiceOptions = {}) {
    this.synth = options.synth === undefined ? globalThis.speechSynthesis ?? null : options.synth
    this.createUtterance = options.createUtterance ?? (text => new SpeechSynthesisUtterance(text))
    this.recorded = options.recorded
    this.enabled = options.enabled ?? true
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    if (!enabled) this.stop()
  }

  get canReplay() {
    if (!this.enabled) return false
    if (this.recorded) return true
    try { return !!this.synth && localEnglishVoices(this.synth.getVoices()).length > 0 }
    catch { return false }
  }

  speak(line: DetourVoiceLine) {
    this.stop()
    if (!this.enabled || !line.text.trim()) return

    const controller = new AbortController()
    this.current = controller
    const cue = {...line, id: detourVoiceCueId(line)}
    const fallback = () => {
      if (!controller.signal.aborted) this.speakLocal(cue, controller.signal)
    }

    try {
      const recorded = this.recorded?.(cue, controller.signal)
      if (typeof recorded === 'boolean' || recorded === undefined) {
        if (!recorded) fallback()
      } else {
        void Promise.resolve(recorded).then(played => {
          if (!played) fallback()
        }, fallback)
      }
    } catch {
      fallback()
    }
  }

  stop() {
    const controller = this.current
    const utterance = this.utterance
    this.current = undefined
    this.utterance = undefined
    controller?.abort()
    // The browser queue is shared. Leave it alone unless this director started a line.
    if (utterance) {
      try { this.synth?.cancel() } catch { /* Speech is optional. */ }
    }
  }

  private speakLocal(cue: DetourVoiceCue, signal: AbortSignal) {
    const synth = this.synth
    if (!synth) return
    const tryStart = () => {
      if (signal.aborted) return true
      try {
        const voices = localEnglishVoices(synth.getVoices())
        if (!voices.length) return false

        const key = speakerKey(cue.speaker)
        const profile = Object.hasOwn(DETOUR_VOICE_PROFILES, key) ? DETOUR_VOICE_PROFILES[key] : defaultProfile
        const voice = voices[profile.slot % voices.length]
        const utterance = this.createUtterance(cue.text)
        utterance.voice = voice
        utterance.lang = voice.lang
        utterance.rate = profile.rate
        utterance.pitch = profile.pitch
        utterance.volume = .86
        const release = () => {
          if (this.utterance === utterance) this.utterance = undefined
        }
        utterance.onend = release
        utterance.onerror = release
        this.utterance = utterance
        synth.speak(utterance)
      } catch {
        this.utterance = undefined
      }
      return true
    }

    // Some browsers discover installed voices after their first getVoices call.
    if (!tryStart() && synth.addEventListener && synth.removeEventListener) {
      const remove = () => synth.removeEventListener?.('voiceschanged', changed)
      const changed = () => {
        if (tryStart()) remove()
      }
      synth.addEventListener('voiceschanged', changed)
      signal.addEventListener('abort', remove, {once: true})
    }
  }
}
