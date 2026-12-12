import type {DetourRecordingPlayer, DetourVoiceCue} from './detour/voices'

/** The part of HTMLAudioElement the player uses, so tests can pass a fake. */
export interface VoiceAudio {
  src: string
  volume: number
  preload: string
  play(): Promise<void> | void
  pause(): void
  load(): void
  removeAttribute(name: string): void
}

export interface RecordedVoiceOptions {
  /** Cue id to file name, from the generated catalog. */
  readonly files: Readonly<Record<string, string>>
  /** Folder URL with a trailing slash. */
  readonly base: string
  readonly createAudio?: () => VoiceAudio
  /** Skip look-ahead loading (data saver). */
  readonly prefetch?: boolean
}

type Channel = {element?: VoiceAudio; id?: string}

/**
 * Plays the pre-recorded cast and scanner clips. Clips stream from small MP3 files through
 * media elements, one at a time, so nothing is decoded into memory up front. A missing or
 * failed clip reports `false`, and the caller falls back to browser speech or captions.
 */
export class RecordedVoices {
  private readonly files: Readonly<Record<string, string>>
  private readonly base: string
  private readonly createAudio: () => VoiceAudio
  private readonly prefetchEnabled: boolean
  private readonly story: Channel = {}
  private readonly scanner: Channel = {}
  private readonly spare: Channel = {}

  constructor(options: RecordedVoiceOptions) {
    this.files = options.files
    this.base = options.base
    this.createAudio = options.createAudio ?? (() => new Audio())
    this.prefetchEnabled = options.prefetch ?? true
  }

  has(id: string) {
    return Object.hasOwn(this.files, id)
  }

  url(id: string) {
    return this.has(id) ? this.base + this.files[id] : null
  }

  /** Story player for DetourVoices. Resolves false when the clip is missing or cannot play. */
  readonly playStory: DetourRecordingPlayer = (cue: DetourVoiceCue, signal: AbortSignal) => {
    const url = this.url(cue.id)
    if (!url || signal.aborted) return false
    const element = this.take(this.story, cue.id, url)
    element.volume = .9
    const abort = () => this.release(this.story, element)
    signal.addEventListener('abort', abort, {once: true})
    let started: Promise<void> | void
    try { started = element.play() } catch { abort(); return false }
    return Promise.resolve(started).then(() => true, () => {
      signal.removeEventListener('abort', abort)
      // An abort during start-up is a stop, not a failure: no fallback speech.
      if (signal.aborted) return true
      abort()
      return false
    })
  }

  /** Scanner calls. Returns true when a clip exists and has been asked to play. */
  play(id: string, volume: number) {
    const url = this.url(id)
    if (!url) return false
    const element = this.take(this.scanner, id, url)
    element.volume = Math.max(0, Math.min(1, volume))
    try {
      void Promise.resolve(element.play()).catch(() => this.release(this.scanner, element))
    } catch {
      this.release(this.scanner, element)
      return false
    }
    return true
  }

  stop() {
    if (this.scanner.element) this.release(this.scanner, this.scanner.element)
  }

  stopStory() {
    if (this.story.element) this.release(this.story, this.story.element)
  }

  /** Start loading the next clip so the next line starts without a gap. Holds one clip at most. */
  prefetch(id: string) {
    if (!this.prefetchEnabled || this.spare.id === id || this.story.id === id) return
    const url = this.url(id)
    if (!url) return
    const element = this.spare.element ?? this.createAudio()
    element.preload = 'auto'
    element.src = url
    this.spare.element = element
    this.spare.id = id
  }

  /** The prefetched element if it holds this clip, otherwise the channel's own element. */
  private take(channel: Channel, id: string, url: string) {
    const current = channel.element
    if (current && channel.id) this.unload(current)
    if (channel === this.story && this.spare.id === id && this.spare.element) {
      channel.element = this.spare.element
      channel.id = id
      this.spare.element = current
      this.spare.id = undefined
      return channel.element
    }
    const element = current ?? this.createAudio()
    element.preload = 'auto'
    element.src = url
    channel.element = element
    channel.id = id
    return element
  }

  private release(channel: Channel, element: VoiceAudio) {
    if (channel.element !== element) return
    channel.id = undefined
    this.unload(element)
  }

  private unload(element: VoiceAudio) {
    try {
      element.pause()
      element.removeAttribute('src')
      element.load()
    } catch { /* Audio is optional. */ }
  }
}
