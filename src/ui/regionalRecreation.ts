import {pockets, table} from '../systems/regionalPool'
import {refreshments, shelfLabels, type RecreationVenue, type Refreshment, type RegionalRecreation} from '../systems/regionalRecreation'
import {regionalVenues} from '../world/regionalVenues'
import './regionalRecreation.css'

const titles: Record<RecreationVenue, string> = {
  shop: 'Five & Dime shift',
  diner: regionalVenues.diner.name,
  gym: regionalVenues.gym.name,
  pool: regionalVenues.pool.name,
}
const button = (action: string, label: string) => `<button type="button" data-rec-action="${action}">${label}</button>`
const angleRadians = Math.PI / 180
const seconds = () => performance.now() / 1000

export class RegionalRecreationPanel {
  private readonly dialog = document.createElement('dialog')
  private readonly body = document.createElement('section')
  private readonly title = document.createElement('h2')
  private readonly notice = document.createElement('p')
  private readonly stats = document.createElement('p')
  private venue: RecreationVenue | null = null
  private heading: string | undefined
  private raf = 0
  private lastFrame = 0
  private angle = 0
  private power = .62

  constructor(private readonly recreation: RegionalRecreation, private readonly onClose: () => void) {
    this.dialog.className = 'regional-recreation'
    this.dialog.setAttribute('aria-labelledby', 'regional-recreation-title')
    this.title.id = 'regional-recreation-title'
    this.notice.className = 'regional-recreation-status'
    this.notice.setAttribute('role', 'status')
    this.stats.className = 'regional-recreation-stats'
    const header = document.createElement('header')
    header.append(this.title)
    header.insertAdjacentHTML('beforeend', button('close', 'Close activity'))
    this.dialog.append(header, this.stats, this.body, this.notice)
    document.body.append(this.dialog)
    this.dialog.addEventListener('click', event => {
      const action = (event.target as Element).closest<HTMLButtonElement>('[data-rec-action]')?.dataset.recAction
      if (action) this.act(action)
    })
    this.dialog.addEventListener('input', event => {
      const input = event.target as HTMLInputElement
      if (input.dataset.recRange === 'angle') this.angle = Number(input.value)
      if (input.dataset.recRange === 'power') this.power = Number(input.value) / 100
      this.drawPool()
    })
    this.dialog.addEventListener('pointerdown', event => {
      const canvas = this.body.querySelector('canvas')
      const rack = this.recreation.pool
      if (event.target !== canvas || !canvas || !rack || rack.rolling || rack.complete) return
      const b = canvas.getBoundingClientRect(), cue = rack.balls[0]
      const x = (event.clientX - b.left) / b.width * table.width - cue.x
      const y = (event.clientY - b.top) / b.height * table.height - cue.y
      if (Math.hypot(x, y) < .03) return
      this.angle = (Math.round(Math.atan2(y,x) / angleRadians) + 360) % 360
      this.body.querySelector<HTMLInputElement>('[data-rec-range="angle"]')!.value = String(this.angle)
      this.drawPool()
    })
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close() })
    this.dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape' || event.code === 'KeyP') { event.preventDefault(); this.close() }
      event.stopPropagation()
    })
    this.dialog.addEventListener('keyup', event => event.stopPropagation())
  }

  open(venue: RecreationVenue, title?: string) {
    if (this.dialog.open) return false
    this.venue = venue
    this.heading = title
    this.recreation.leave()
    this.render()
    this.dialog.showModal()
    const first = this.body.querySelector<HTMLElement>('button:not([disabled]),input')
    first?.focus()
    return true
  }

  close() {
    if (!this.dialog.open) return
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.venue = null
    this.recreation.leave()
    this.dialog.close()
    this.onClose()
  }

  private act(action: string) {
    if (action === 'close') { this.close(); return }
    if (action.startsWith('food-') && (this.venue === 'diner' || (this.venue === 'shop' && !this.recreation.order))) {
      this.recreation.buy(action.slice(5) as Refreshment)
    }
    if (this.venue === 'gym') {
      if (action === 'workout') this.recreation.startWorkout(seconds())
      if (action === 'guided') this.recreation.startWorkout(seconds(), true)
      if (action === 'rep') {
        this.recreation.rep(seconds())
        if (this.recreation.workoutView(seconds())) { this.updateWorkout(); return }
        cancelAnimationFrame(this.raf)
        this.raf = 0
      }
    }
    if (this.venue === 'shop') {
      if (action === 'shift') this.recreation.startShift()
      if (action.startsWith('sort-')) this.recreation.sort(Number(action.slice(5)))
    }
    if (this.venue === 'pool') {
      if (action === 'rack') this.recreation.startPool()
      if (action === 'strike') this.recreation.pool?.strike(this.angle * angleRadians,this.power)
    }
    this.render()
    const next = this.body.querySelector<HTMLElement>(action === 'rack' ? '[data-rec-range="angle"]' : 'button:not([disabled])')
    if (next) next.focus()
    else if (this.venue === 'pool') this.body.querySelector<HTMLElement>('[data-rec-range="angle"]')?.focus()
    else this.dialog.querySelector<HTMLElement>('header button')?.focus()
  }

  private syncSummary() {
    const {cash, health, fitness, notice} = this.recreation
    const stats = `Cash $${cash} · Health ${health} · Fitness ${fitness}/100`
    if (this.stats.textContent !== stats) this.stats.textContent = stats
    if (this.notice.textContent !== notice) this.notice.textContent = notice
  }

  private foodMenu() {
    const boost = Math.floor(this.recreation.fitness / 25)
    const options = refreshments.map(r => button('food-' + r.id, `${r.label} · $${r.cost} · up to ${r.recovery + boost} health`))
    return `<div class="regional-rec-actions">${options.join('')}</div>`
  }

  private render() {
    if (!this.venue) return
    this.title.textContent = this.heading ?? titles[this.venue]
    switch (this.venue) {
      case 'diner':
        this.body.innerHTML = `<p>Order a snack or drink to restore health.</p>${this.foodMenu()}`
        break
      case 'shop': {
        const order = this.recreation.order
        if (order) {
          this.body.innerHTML = `<p>Sorted ${order.packed} of ${order.total}</p><p class="regional-rec-item">${order.item}</p><div class="regional-rec-actions">${shelfLabels.map((label,i) => button('sort-' + i,label)).join('')}</div>`
        } else {
          const shift = this.recreation.shiftRest
            ? `<p>Stock is sorted. Another delivery arrives after ${this.recreation.shiftRest} seconds back in town.</p>`
            : `<p>Help sort five items at the counter. Earn $48 for a completed shift.</p>${button('shift','Start a shift')}`
          this.body.innerHTML = `${shift}<p>Snacks and drinks</p>${this.foodMenu()}`
        }
        break
      }
      case 'gym': {
        const workout = this.recreation.workoutView(seconds())
        this.body.innerHTML = workout
          ? `<p data-rec-reps></p>${workout.guided ? '' : '<div class="regional-rec-meter" aria-hidden="true"><i></i></div><p data-rec-ready></p>'}${button('rep','Do a rep')}`
          : `<p>Complete five reps to build fitness. Walking around town builds it over time too. Fitness adds a small boost to food recovery.</p><div class="regional-rec-actions">${button('workout','Timed circuit')}${button('guided','Guided reps')}</div>`
        if (workout) this.updateWorkout()
        if (workout && !workout.guided) this.requestFrame()
        break
      }
      case 'pool': {
        const rack = this.recreation.pool
        this.body.innerHTML = rack
          ? `<p>${rack.left} balls left · ${rack.shots} shots · ${rack.scratches} scratches</p><canvas width="540" height="270" aria-label="Top-down three-ball pool table"></canvas><div class="regional-rec-ranges"><label>Aim <input data-rec-range="angle" type="range" min="0" max="359" value="${this.angle}"></label><label>Power <input data-rec-range="power" type="range" min="0" max="100" value="${Math.round(this.power * 100)}"></label></div>${rack.complete ? button('rack','Rack again') : rack.rolling ? '<p>Rolling…</p>' : button('strike','Shoot')}`
          : `<p>Clear three balls in as few strokes as possible. Tap the table or set aim with the sliders.</p>${this.recreation.bestPool ? `<p>Best rack · ${this.recreation.bestPool} strokes</p>` : ''}${button('rack','Rack the balls')}`
        this.drawPool()
        if (rack?.rolling) this.requestFrame()
        break
      }
    }
    this.syncSummary()
  }

  private updateWorkout() {
    const view = this.recreation.workoutView(seconds())
    if (!view) { this.render(); return false }
    const reps = this.body.querySelector('[data-rec-reps]')!
    reps.textContent = `${view.reps} of ${view.target} reps${view.guided ? '' : ` · Beat ${view.beat+1} of 8`}`
    const meter = this.body.querySelector<HTMLElement>('.regional-rec-meter')
    if (meter) {
      meter.style.setProperty('--phase', String(view.phase))
      const cue = this.body.querySelector('[data-rec-ready]')!
      const label = view.ready ? 'Rep now' : 'Wait for the amber zone'
      if (cue.textContent !== label) cue.textContent = label
    }
    this.syncSummary()
    return true
  }

  private requestFrame() {
    if (this.raf) return
    this.lastFrame = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number) => {
    this.raf = 0
    if (!this.dialog.open) return
    if (this.venue === 'gym') {
      if (this.updateWorkout()) this.raf = requestAnimationFrame(this.frame)
    } else if (this.venue === 'pool') {
      this.recreation.updatePool((now - this.lastFrame) / 1000)
      this.lastFrame = now
      if (!this.recreation.pool?.rolling) {
        this.render()
        this.body.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true})
        return
      }
      this.drawPool()
      this.raf = requestAnimationFrame(this.frame)
    }
  }

  private drawPool() {
    const canvas = this.body.querySelector('canvas'), rack = this.recreation.pool
    if (!canvas || !rack) return
    const g = canvas.getContext('2d')
    if (!g) return
    const scale = canvas.width / table.width
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.fillStyle = '#306152'
    g.fillRect(0,0,table.width,table.height)
    g.strokeStyle = '#b8ad6c'
    g.lineWidth = .025
    g.strokeRect(.013,.013,table.width-.026,table.height-.026)
    g.fillStyle = '#172b23'
    for (const p of pockets) {
      g.beginPath(); g.arc(p.x,p.y,.076,0,Math.PI*2); g.fill()
    }
    if (!rack.rolling && !rack.complete) {
      const cue = rack.balls[0], direction = this.angle * angleRadians
      const length = .35 + this.power * .57
      g.strokeStyle = '#fff3d3'
      g.lineWidth = .01
      g.setLineDash([.034,.029])
      g.beginPath();g.moveTo(cue.x,cue.y)
      g.lineTo(cue.x+length*Math.cos(direction),cue.y+length*Math.sin(direction));g.stroke()
      g.setLineDash([])
    }
    for (const b of rack.balls) {
      if (b.sunk) continue
      g.fillStyle = b.color
      g.beginPath(); g.arc(b.x,b.y,table.radius,0,Math.PI*2); g.fill()
      g.fillStyle = '#fff6d380'
      g.beginPath(); g.arc(b.x-.009,b.y-.01,.01,0,Math.PI*2); g.fill()
    }
  }
}
