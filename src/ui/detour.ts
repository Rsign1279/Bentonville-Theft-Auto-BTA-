import './detour.css'

export class DetourPanel {
  private readonly overlay = document.createElement('section')
  private readonly title = document.createElement('h2')
  private readonly copy = document.createElement('p')
  private readonly actions = document.createElement('div')
  onCancel: () => void = () => {}

  constructor() {
    this.overlay.className = 'oz-veil detour-veil'
    this.overlay.dataset.detourDialog = ''
    this.overlay.hidden = true
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-labelledby', 'detour-speaker')
    this.title.id = 'detour-speaker'
    const card = document.createElement('div')
    card.className = 'oz-card detour-card'
    this.actions.className = 'detour-actions'
    card.append(this.title, this.copy, this.actions)
    this.overlay.append(card)
    this.overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); this.onCancel() }
      if (e.key !== 'Tab') return
      const buttons = [...this.actions.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (!buttons.length) return
      e.preventDefault()
      buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus()
    })
    const ui = document.querySelector('.oz-ui') ?? document.body
    ui.append(this.overlay)
  }

  get open() { return !this.overlay.hidden }
  hide() { this.overlay.hidden = true }

  show(title: string, copy: string, choices: readonly string[], choose: (index: number) => void, crew = false) {
    this.title.textContent = title
    this.copy.textContent = copy
    this.copy.hidden = !copy
    this.actions.replaceChildren()
    this.overlay.toggleAttribute('data-detour-crew', crew)
    choices.forEach((choice, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'oz-button'
      button.textContent = choice
      button.dataset.detourChoice = String(index)
      button.addEventListener('click', () => choose(index))
      this.actions.append(button)
    })
    this.overlay.hidden = false
    this.actions.querySelector('button')?.focus({preventScroll: true})
  }

  confirm() { this.actions.querySelector<HTMLButtonElement>('button:focus')?.click() }
}
