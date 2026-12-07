import './detour.css'

export interface DetourPanelOptions {
  kind?: 'scene' | 'intro' | 'result'
  kicker?: string
  meta?: string
  replay?: () => void
  disabled?: readonly boolean[]
}

export class DetourPanel {
  private readonly overlay = document.createElement('section')
  private readonly card = document.createElement('div')
  private readonly kicker = document.createElement('span')
  private readonly title = document.createElement('h2')
  private readonly copy = document.createElement('p')
  private readonly meta = document.createElement('p')
  private readonly actions = document.createElement('div')
  private previousFocus: HTMLElement | null = null
  private blockedHud: HTMLElement | null = null
  onCancel: () => void = () => {}

  constructor() {
    this.overlay.className = 'oz-veil detour-veil'
    this.overlay.dataset.detourDialog = ''
    this.overlay.hidden = true
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-labelledby', 'detour-speaker')
    this.kicker.id = 'detour-kicker'
    this.kicker.className = 'detour-kicker'
    this.title.id = 'detour-speaker'
    this.title.tabIndex = -1
    this.copy.id = 'detour-copy'
    this.copy.className = 'detour-copy'
    this.meta.id = 'detour-meta'
    this.meta.className = 'detour-meta'
    this.card.className = 'oz-card detour-card'
    const narration = document.createElement('div')
    narration.className = 'detour-narration'
    narration.setAttribute('aria-live', 'polite')
    narration.setAttribute('aria-atomic', 'true')
    narration.append(this.kicker, this.title, this.copy, this.meta)
    this.actions.className = 'detour-actions'
    this.card.append(narration, this.actions)
    this.overlay.append(this.card)
    this.overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.onCancel()
        return
      }
      const previous = e.key === 'ArrowUp' || e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)
      if (!previous && !['Tab', 'ArrowDown', 'ArrowRight'].includes(e.key)) return
      if (e.key !== 'Tab' && document.activeElement === this.title) return
      const buttons = [...this.actions.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      e.preventDefault()
      e.stopPropagation()
      if (!buttons.length) return
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key !== 'Tab' && this.overlay.hasAttribute('data-detour-crew') && buttons.length === 3) {
        let direction = index === 1 ? 2 : 1
        if (e.key === 'ArrowUp') direction = 0
        if (e.key === 'ArrowLeft') direction = 1
        if (e.key === 'ArrowRight') direction = 2
        buttons[direction].focus()
        return
      }
      const next = index === -1 ? (previous ? buttons.length - 1 : 0) :
        (index + (previous ? -1 : 1) + buttons.length) % buttons.length
      buttons[next].focus()
    })
    const ui = document.querySelector('.oz-ui') ?? document.body
    ui.append(this.overlay)
  }

  get open() { return !this.overlay.hidden }

  hide() {
    this.overlay.hidden = true
    this.setHudInert(false)
    if (this.previousFocus?.isConnected && !this.previousFocus.closest('[hidden], [inert]')) {
      this.previousFocus.focus({preventScroll: true})
    }
    this.previousFocus = null
  }

  private setHudInert(inert: boolean) {
    if (!inert) {
      if (this.blockedHud) this.blockedHud.inert = false
      this.blockedHud = null
      return
    }
    const hud = this.overlay.parentElement?.querySelector<HTMLElement>(':scope > .oz-hud')
    if (hud && !hud.inert) {
      hud.inert = true
      this.blockedHud = hud
    }
  }

  show(title: string, copy: string, choices: readonly string[], choose: (index: number) => void,
    crew = false, options: DetourPanelOptions = {}) {
    if (!this.open && document.activeElement instanceof HTMLElement) this.previousFocus = document.activeElement
    this.kicker.textContent = options.kicker ?? ''
    this.kicker.hidden = !options.kicker
    this.title.textContent = title
    this.copy.textContent = copy
    this.copy.hidden = !copy
    this.meta.textContent = options.meta ?? ''
    this.meta.hidden = !options.meta
    this.actions.replaceChildren()
    this.overlay.toggleAttribute('data-detour-crew', crew)
    if (crew) {
      this.actions.setAttribute('role', 'group')
      this.actions.setAttribute('aria-label', 'Crew actions')
    } else {
      this.actions.removeAttribute('role')
      this.actions.removeAttribute('aria-label')
    }
    if (options.kind) this.overlay.dataset.detourKind = options.kind
    else delete this.overlay.dataset.detourKind
    choices.forEach((choice, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'oz-button'
      button.textContent = choice
      button.disabled = options.disabled?.[index] === true
      button.dataset.detourChoice = String(index)
      button.addEventListener('click', () => choose(index))
      this.actions.append(button)
    })
    if (options.replay) {
      const listen = document.createElement('button')
      listen.type = 'button'
      listen.className = 'oz-button'
      listen.textContent = 'Replay voice'
      listen.addEventListener('click', options.replay)
      this.actions.append(listen)
    }
    this.overlay.hidden = false
    this.setHudInert(crew || !!options.kind)
    this.card.scrollTop = 0
    const first = this.actions.querySelector<HTMLButtonElement>('button:not(:disabled)')
    const firstBelowFold = !!first && !crew && first.getBoundingClientRect().bottom > this.card.getBoundingClientRect().bottom
    const description = [this.kicker, this.copy, this.meta].filter(node => !node.hidden).map(node => node.id).join(' ')
    // A focused heading leaves long content in reading order instead of announcing a flattened block.
    if (description && !firstBelowFold) this.overlay.setAttribute('aria-describedby', description)
    else this.overlay.removeAttribute('aria-describedby')
    const focus = first && !firstBelowFold ? first : this.title
    focus.focus({preventScroll: true})
  }

  confirm() { this.actions.querySelector<HTMLButtonElement>('button:focus')?.click() }
}
