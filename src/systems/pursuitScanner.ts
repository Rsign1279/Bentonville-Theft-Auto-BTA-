export type PursuitScannerStage = 'calm' | 'search' | 'chase' | 'contact' | 'capture' | 'release'

type Call = { readonly speaker: 'Dispatch' | 'Patrol'; readonly text: string }
/** `id` names the recorded clip for this call (`scanner.<stage>.<n>`). */
export type PursuitScannerCue = Call & { readonly id: string; readonly seconds: number }
export type PursuitScannerState = {
  readonly stage: PursuitScannerStage
  readonly stars: number
  readonly active: boolean
  readonly inRange: boolean
}

export const PURSUIT_SCANNER_CALLS: Readonly<Record<Exclude<PursuitScannerStage, 'calm'>, readonly Call[]>> = {
  search: [
    {speaker: 'Dispatch', text: 'Patrol, check the area. Keep the streets clear.'},
    {speaker: 'Patrol', text: 'Looking around. No visual yet.'},
    {speaker: 'Dispatch', text: 'Units near the Square, keep an eye out on Main and Central.'},
    {speaker: 'Patrol', text: 'Rolling past the Walton Boulevard lights. Nothing yet.'},
  ],
  chase: [
    {speaker: 'Patrol', text: 'Patrol has a visual. Keeping a safe distance.'},
    {speaker: 'Dispatch', text: 'Copy that. Give other drivers room.'},
    {speaker: 'Patrol', text: 'Still in view. Watching the next intersection.'},
    {speaker: 'Dispatch', text: 'All units, steady speeds. Folks are out on the trails tonight.'},
    {speaker: 'Patrol', text: 'Vehicle is heading for the edge of downtown. Staying with it.'},
  ],
  contact: [
    {speaker: 'Patrol', text: 'Please stop somewhere safe.'},
    {speaker: 'Dispatch', text: 'Patrol, leave space for people to pass.'},
  ],
  capture: [{speaker: 'Patrol', text: 'The pursuit has stopped. Everyone stays clear.'}],
  release: [{speaker: 'Dispatch', text: 'The pursuit is over. Return to regular patrol.'}],
}

type SpeechEngine = Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel' | 'speaking' | 'pending'>
/** Plays a recorded clip for the cue id at the given volume. Return true when a recording started. */
export type PursuitScannerRecording = {
  play(id: string, volume: number): boolean
  stop(): void
}
type SpeechOptions = {
  readonly recorded?: PursuitScannerRecording
  readonly synth?: SpeechEngine | null
  readonly createUtterance?: (text: string) => SpeechSynthesisUtterance
}

/** Authored radio calls use simulation time. Their captions do not depend on audio support. */
export class PursuitScanner {
  private readonly synth: SpeechEngine | null
  private readonly recorded?: PursuitScannerRecording
  private recording = false
  private readonly createUtterance: (text: string) => SpeechSynthesisUtterance
  private utterance?: SpeechSynthesisUtterance
  private cooldown = 0
  private lastStage: PursuitScannerStage = 'calm'
  private readonly progress = {search: 0, chase: 0, contact: 0, capture: 0, release: 0}

  constructor(options: SpeechOptions = {}) {
    this.synth = options.synth === undefined ? globalThis.speechSynthesis ?? null : options.synth
    this.createUtterance = options.createUtterance ?? (text => new SpeechSynthesisUtterance(text))
    this.recorded = options.recorded
  }

  update(dt: number, state: PursuitScannerState): PursuitScannerCue | null {
    const {stage, stars, active, inRange} = state
    if (!active || stage === 'calm') {
      this.reset()
      return null
    }
    if (!(dt > 0) || !Number.isFinite(dt)) return null
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (this.cooldown > 0 || (stars <= 0 && stage !== 'release')) return null
    if ((stage === 'contact' || stage === 'chase') && !inRange) return null
    if (this.lastStage === stage && (stage === 'capture' || stage === 'release')) return null

    const options = PURSUIT_SCANNER_CALLS[stage]
    const index = this.progress[stage]
    this.progress[stage] = (index + 1) % options.length
    const call = options[index]
    const seconds = Math.min(4.2, Math.max(2.4, .4 + call.text.split(' ').length * .31))
    this.cooldown = this.lastStage === stage ? 10 : 6
    this.lastStage = stage
    return {...call, id: `scanner.${stage}.${index}`, seconds}
  }

  play(cue: PursuitScannerCue, muted: boolean) {
    if (muted || this.utterance) return false
    try {
      if (this.recorded?.play(cue.id, .55)) {
        this.recording = true
        return true
      }
    } catch { /* Fall back to browser speech. */ }
    const synth = this.synth
    if (!synth) return false
    try {
      // This queue is shared with Detour's dialogue. Never queue behind another speaker.
      if (synth.pending || synth.speaking) return false
      const voices = synth.getVoices().filter(({localService, lang}) => localService === true && /^en(?:[-_]|$)/i.test(lang))
      if (!voices.length) return false
      const utterance = this.createUtterance(cue.text)
      utterance.voice = voices[cue.speaker === 'Patrol' && voices.length > 1 ? 1 : 0]
      utterance.lang = utterance.voice.lang
      utterance.rate = 1.04
      utterance.pitch = cue.speaker === 'Patrol' ? .84 : .94
      utterance.volume = .43
      const release = () => { if (this.utterance === utterance) this.utterance = undefined }
      utterance.onend = release
      utterance.onerror = release
      this.utterance = utterance
      synth.speak(utterance)
      return true
    } catch {
      this.utterance = undefined
      return false
    }
  }

  stop() {
    if (this.recording) {
      this.recording = false
      try { this.recorded?.stop() } catch { /* Audio is optional. */ }
    }
    if (!this.utterance) return
    this.utterance = undefined
    try { this.synth?.cancel() } catch { /* Speech is optional. */ }
  }

  reset() {
    this.stop()
    this.cooldown = 0
    this.lastStage = 'calm'
  }
}
