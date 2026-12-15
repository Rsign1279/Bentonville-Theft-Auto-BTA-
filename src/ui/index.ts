import './style.css'
import './frontPage.css'
import './outcome.css'
import './hud.css'
import './streetJobs.css'
import './streetControls.css'
import { Atlas } from './atlas'
import { Radar, type PursuitHud, type RadarPolice } from './radar'
import type { VehicleTelemetry } from './vehicleTelemetry'
import { GAME_TITLE } from '../core/branding'
import { graphicsLabels, isGraphicsPreset, type GraphicsPreset } from '../core/graphics'
import { missionPins } from '../systems/missions'
import type { ReplicaMapView } from './replicaMapView'
import { raceModes } from '../systems/remasterRaces'
import { radioStations } from '../systems/radio'
import { onlineConfigured } from '../online/config'
import { readSave } from '../systems/save'
import { REPLICA_ONLINE_MAP } from '../online/mapIdentity'
import { streetJobCategory, streetJobPayout, streetJobStatus, streetJobValue, type StreetJobCard } from './streetJobCards'
const SAFE_PREFIX = 'Safe zone · '
// Menu display face (Barlow Condensed, OFL, 22 KB, public/fonts). Added to the page's font set, so the browser only
// fetches it once menu text asks for it; system condensed faces stand in until then or if it fails.
if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
  try {
    document.fonts.add(new FontFace('Barlow Condensed', `url("${import.meta.env?.BASE_URL ?? '/'}fonts/barlow-condensed-700.woff2") format("woff2")`, { weight: '600 800', display: 'swap' }))
  } catch { /* the fallback stack covers it */ }
}
import type { EvidenceBadge, EvidenceKind } from '../systems/regionalReactions'

type Point = { x: number; z: number }
export interface HudState extends Point {
  yaw: number; heading: number; district: string; cash: number; health: number; armor: number; stars: number; capture:number; captureLabel:string
  vehicle: string; hour: number; objective: string; prompt: string; target: Point | null
  dashboard?: VehicleTelemetry
  police?: readonly RadarPolice[]
  pursuit?: PursuitHud
  controller?: boolean
  seatAction?: string
  streetActions?: boolean
  streetPulse?: boolean
  streetInteract?: string
  detourCrew?: boolean
  missions?: (Point & { name?: string })[]
  evidence?: readonly EvidenceBadge[]
  /** Remaining breath from 0 to 1. Supply it while the player is underwater. */
  breath?: number
  /** Online lobby members (minimap dots). Absent in single player. */
  players?: readonly Point[]
}
const evidenceIcons:Record<EvidenceKind,string>={outfit:'◇',vehicle:'▰',gear:'✚',crew:'⋈',camera:'▣'}
type Mode = 'main' | 'pause' | 'playing'
const mountain = `<svg viewBox="0 0 46 36" fill="none" aria-hidden="true"><path d="M2 29 17 5l8 13 5-8 14 22H2z" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="m8 30 9-15 5 8 3-5m-8 9 3-5m5 5 5-8 7 12" stroke="currentColor" stroke-width="1.9"/><circle cx="36" cy="5" r="3" fill="currentColor"/></svg>`
const arrow = `<svg viewBox="0 0 22 14" fill="none" aria-hidden="true"><path d="M1 7h18m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8"/></svg>`
const primary = (id: string, text: string, disabled = false) => `<button type="button" class="oz-button" data-action="${id}"${disabled ? ' disabled' : ''}>${text}${arrow}</button>`
const link = (id: string, text: string) => `<button type="button" class="oz-link" data-action="${id}">${text}</button>`
/** One line of the front-page menu. The hint is decoration, so it stays out of the button's accessible name. */
const row = (id: string, text: string, hint = '', cls = '', disabled = false) =>
  `<button type="button" class="oz-row${cls ? ' ' + cls : ''}" data-action="${id}"${disabled ? ' disabled' : ''}><span>${text}</span>${hint ? `<small aria-hidden="true">${hint}</small>` : ''}</button>`
const back = (id = 'home', text = '← Back') => `<div class="oz-back">${link(id, text)}</div>`
const controls = [
  ['W A S D', 'Move / drive'], ['Mouse', 'Look around'], ['Shift', 'Sprint / handbrake'], ['Space', 'Jump / handbrake'],
  ['Ctrl', 'Sneak'], ['E', 'Mount / exit'], ['F', 'Interact'], ['C', 'Camera'], ['V / D-pad ←', 'Vehicle horn'], ['R / ↓', 'Next / previous station'], ['J / I', 'Switch leads / Meet Up'], ['H', 'Detour crew choices'], ['M', 'Field map'], ['U', 'Phone'], ['Esc / P', 'Pause'],
]
const streetControls = [
  ['E', 'Take an available vehicle'], ['F', 'Use a street prop or job marker'],
  ['I', 'Take a wallet'], ['Z / X', 'Punch / shove'], ['N', 'Use the equipped glow blaster'],
]
const prices = [450, 700, 1100, 1600], vehicles = ['Courier', 'Wagon', 'Sprint', 'GT']
const money = (v: number) => '$' + Math.round(v).toLocaleString('en-US')
const vital = (label: string, key: 'health' | 'armor', meter: string) => `<div class="oz-vital">
  <span class="oz-vital-label">${label}</span><div class="oz-${key === 'health' ? 'hp' : 'armor'}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" data-ui="${meter}"><i data-ui="${key}"></i></div>
  <strong class="oz-vital-value" data-ui="${key}Value" aria-hidden="true"></strong></div>`
const dashMeters = [['fuel','Fuel'],['engine','Engine'],['body','Body']] as const
const dashStats = [['topSpeed','Top speed'],['acceleration','Acceleration'],['handling','Handling'],['braking','Braking']] as const
const radioArrow = (direction: -1 | 1) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${direction < 0 ? 'M10 3 5 8l5 5' : 'm6 3 5 5-5 5'}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const pursuitLabels: Record<PursuitHud['phase'], string> = {
  spotted: 'Spotted', pursuit: 'Pursuit active', searching: 'Police searching', escaped: 'Patrol lost',
}
const pursuitDifficulties = { relaxed: 'Relaxed', standard: 'Standard', challenging: 'Challenging' } as const
export type PursuitDifficulty = keyof typeof pursuitDifficulties
const settings: Record<string, [number, string][]> = {
  shadows: [[0, 'Off'], [1, 'On']],
  resolution: [[0, 'Adaptive resolution'], [.3, 'Fixed 30%'], [.4, 'Low · Fixed 40%'], [.55, 'Fixed 55%'], [.7, 'Fixed 70%'], [.8, 'Fixed 80%'], [.9, 'Fixed 90%'], [1, 'Fixed 100%'], [1.25, 'Fixed 125%']],
  distance: [[180, '180 m'], [250, '250 m'], [265, '265 m'], [350, '350 m'], [385, '385 m'], [500, '500 m'], [750, '750 m']],
}
export class UI {
  private root = document.createElement('div')
  private nodes: Record<string, HTMLElement> = {}
  private atlas: Atlas
  private radar: Radar
  private stars: HTMLElement[]
  private level = -1
  private health = -1
  private armor = -1
  private evidenceMarkup = ''
  private mode: Mode = 'main'
  private startup: 'loading' | 'ready' | 'failed' = 'loading'
  private save = false
  private racing = false
  private winterLights = true
  private audioMuted = false
  private storyVoiceEnabled = true
  private pursuitDifficulty: PursuitDifficulty = 'standard'
  private pursuitPhase?: PursuitHud['phase']
  private storyLoading = false
  private openMap = false
  private streetJobs: readonly StreetJobCard[] = []
  private streetJobsView?: () => readonly StreetJobCard[]
  private readonly streetPointer = window.matchMedia('(pointer: coarse)')
  private page = 'home'
  private characterProfile = 'raul'
  private renderCharacterProfiles?: typeof import('./detourProfiles')['renderDetourProfiles']
  private characterPageRequest = 0
  private state?: HudState
  private settings: Record<string, number>
  private quality: GraphicsPreset
  private timer = 0
  constructor(private callback: (action: string, value?: number | string) => void, initial: {shadows:number;resolution:number;distance:number;preset:GraphicsPreset},private mapChoice:'legacy'|'replica'='legacy') {
    this.settings={shadows:initial.shadows,resolution:initial.resolution,distance:initial.distance}
    this.quality=initial.preset
    this.root.className = 'oz-ui'
    this.root.innerHTML = `
      <section class="oz-menu" data-ui="menu" aria-label="Game menu">
        <header class="oz-top"><div class="oz-brand">${mountain}<b>Bentonville</b><span>Northwest Arkansas</span></div></header>
        <div class="oz-body"><div data-ui="page"></div></div>
        <footer class="oz-foot"><span class="oz-hint-keys"><kbd>↑</kbd><kbd>↓</kbd> Select <kbd>Enter</kbd> Choose <kbd>Esc</kbd> Back</span><span class="oz-hint-pad"><kbd>D-pad</kbd> Select <kbd>A</kbd> Choose <kbd>B</kbd> Back</span></footer>
      </section>
      <section class="oz-hud" data-ui="hud" aria-label="Field information" hidden>
        <div class="oz-task" data-ui="task"><small>FIELD OBJECTIVE</small><b data-ui="objective"></b></div>
        <div class="oz-status" data-ui="status">
          <div class="oz-time" data-ui="time"></div><div class="oz-cash" data-ui="cash"></div>
          <div class="oz-stars" data-ui="stars" role="img" aria-label="Wanted level: 0 of 6">${'<span aria-hidden="true">☆</span>'.repeat(6)}</div>
          <div class="oz-pursuit-label" data-ui="pursuitLabel" role="status" hidden></div>
          <progress class="oz-search-meter" data-ui="searchMeter" aria-label="Progress toward losing patrols" max="1" value="0" hidden></progress>
          <div class="oz-evidence" data-ui="evidence" hidden></div>
          <div class="oz-arrest" data-ui="arrest" hidden><span data-ui="arrestLabel"></span><progress aria-label="Arrest risk" data-ui="arrestMeter" max="1" value="0"></progress></div>
        </div>
        <div class="oz-pursuit-scanner" data-ui="scanner" aria-live="polite" aria-atomic="true" hidden>
          <span>Scanner</span><span data-ui="scannerText"></span>
        </div>
        <div class="oz-navigation" data-ui="navigation">
          <div class="oz-map-frame"><canvas class="oz-mini" data-ui="mini" role="img" aria-label="Local map showing streets, destinations and nearby patrols"></canvas></div>
          <div class="oz-vitals" aria-label="Player condition">${vital('Health','health','meter')}${vital('Armor','armor','armorMeter')}</div>
          <div class="oz-locator"><b data-ui="district"></b><button type="button" class="oz-radar-key" data-action="hudMap" aria-label="Open field map"><span aria-hidden="true">Map</span><kbd class="oz-key" aria-hidden="true">M</kbd></button></div>
          <a class="oz-radar-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" aria-label="Map data by OpenStreetMap contributors">© OpenStreetMap</a>
        </div>
        <section class="oz-readout" data-ui="readout" aria-label="Vehicle dashboard" hidden>
          <div class="oz-dashboard-heading"><strong data-ui="vehicle"></strong></div>
          <div class="oz-dashboard-primary"><div class="oz-speed"><strong data-ui="speed"></strong> <span>MPH</span></div><div class="oz-gear"><span>Gear</span><strong data-ui="gear"></strong></div></div>
          <div class="oz-dashboard-meters">${dashMeters.map(([key,label])=>`<div class="oz-dashboard-meter"><span>${label}</span><strong data-ui="${key}Text"></strong><div class="oz-dashboard-track" data-ui="${key}Meter" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100"><i data-ui="${key}Fill"></i></div></div>`).join('')}</div>
          <div class="oz-dashboard-stats" aria-label="Vehicle performance specifications">${dashStats.map(([key,label])=>`<div class="oz-dashboard-stat"><span>${label}</span><strong data-ui="${key}Text"></strong></div>`).join('')}</div>
          <div class="oz-dashboard-radio" data-ui="radio"><div class="oz-radio-copy" aria-live="polite"><strong data-ui="station"></strong><span class="oz-radio-track" data-ui="track" hidden></span></div>
            <div class="oz-radio-controls" data-ui="radioControls"><button type="button" data-action="radioPrevious" aria-label="Previous radio station">${radioArrow(-1)}</button><button type="button" data-action="radioNext" aria-label="Next radio station">${radioArrow(1)}</button></div>
            <span class="oz-radio-keys oz-key" data-ui="radioKeys" aria-hidden="true">R / ↓</span>
          </div>
        </section>
        <div class="oz-breath" data-ui="breath" hidden>
          <div class="oz-breath-label" aria-hidden="true"><span>Breath</span><span data-ui="breathPercent"></span></div>
          <meter aria-label="Breath remaining" min="0" max="100" low="25" optimum="100" value="100" data-ui="breathMeter"></meter>
        </div>
        <button type="button" class="oz-phone-shortcut" data-ui="phone" data-action="phone" aria-label="Open phone" hidden><span aria-hidden="true">▯</span> Phone <kbd class="oz-key">U</kbd><small data-ui="phoneBadge"></small></button>
        <button type="button" class="oz-touch-seat" data-ui="touchSeat" data-action="hudSeat" hidden></button>
        <div class="oz-street-touch" data-ui="streetTouch" hidden>
          <button type="button" data-action="street-interact" data-ui="streetInteract" hidden>Interact</button>
          <button type="button" data-action="detour-crew" data-ui="detourCrew" aria-label="Open crew choices" hidden>Crew</button>
          <details data-ui="streetActions" hidden>
            <summary>Street actions</summary>
            <div class="oz-street-buttons">
              <button type="button" data-action="street-wallet">Take wallet</button>
              <button type="button" data-action="street-punch">Punch</button>
              <button type="button" data-action="street-shove">Shove</button>
              <button type="button" data-action="street-pulse" data-ui="streetPulse" hidden>Glow pulse</button>
            </div>
          </details>
        </div>
        <button type="button" class="oz-phone-shortcut oz-shop-shortcut" data-ui="shopRecreation" data-action="shopRecreation" hidden>Store counter <kbd class="oz-key">H</kbd></button>
        <div class="oz-gear-shortcut" data-ui="inventory" hidden><span data-ui="inventoryCue"></span><div><button type="button" data-ui="firstAid" data-action="firstAid"><kbd>1</kbd> First aid</button><button type="button" data-ui="repairGear" data-action="repairGear"><kbd>2</kbd> Repair</button><button type="button" data-ui="pulseGear" data-action="pulseGear"><kbd>G</kbd> Pulse</button></div></div>
        <div class="oz-prompt" data-ui="prompt" hidden></div>
      </section>
      <section class="oz-atlas" data-ui="map" aria-label="Bentonville map" hidden><header><div><h2>Bentonville</h2><span class="oz-eyebrow">Regional field map &nbsp;/&nbsp; 01</span></div><button type="button" data-action="mapClose">Close map ×</button></header>
        <div class="oz-map-wrap"><canvas class="oz-full" data-ui="full" aria-label="Interactive field map. Drag to pan, click to mark a waypoint."></canvas><div class="oz-map-tools"><button type="button" data-action="zoomIn" aria-label="Zoom in">+</button><button type="button" data-action="zoomOut" aria-label="Zoom out">−</button><button type="button" data-action="locate">Locate me</button></div>
        <details class="oz-index" name="atlas-index"${innerWidth >= 980 ? ' open' : ''}><summary>Contract index <span>03</span></summary><div class="oz-index-list">${missionPins.map((p,i)=>`<button type="button" data-action="markContract" data-index="${i}"><i>0${i + 1}</i><div><b>${p.name}</b><small>${['Courier dispatch','Trail time trial','Museum operation'][i]}</small></div><em>↗</em></button>`).join('')}</div></details>
        <details class="oz-index oz-street-jobs" name="atlas-index" data-ui="streetJobs" hidden><summary>Side jobs <span data-ui="streetJobsCount"></span></summary><div class="oz-index-list oz-street-jobs-list" data-ui="streetJobsList"></div></details></div>
        <footer class="oz-legend"><div><span><b class="you">▲</b>You</span><span><b class="target">◆</b>Contract</span><span><b class="pin">◆</b>Waypoint</span><span data-ui="streetJobsLegend" hidden><b class="job">●</b>Side job</span></div><span>Drag to pan · Click to mark · <a class="oz-link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></span></footer></section>
      <section class="oz-veil" data-ui="veil" role="dialog" aria-modal="true" aria-labelledby="oz-dialog-title" hidden><div class="oz-card" data-ui="card"></div></section>
      <div class="oz-toast" data-ui="toast" role="status" hidden></div>`
    document.body.appendChild(this.root)
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-ui]')) this.nodes[node.dataset.ui!] = node
    this.stars = Array.from(this.nodes.stars.children) as HTMLElement[]
    this.atlas = new Atlas(this.nodes.full as HTMLCanvasElement, text => this.toast(text))
    this.radar = new Radar(this.nodes.mini as HTMLCanvasElement)
    this.root.addEventListener('click', e => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-action]')
      if (!button) return
      const a = button.dataset.action!
      if (a === 'online' && !onlineConfigured) { this.page = 'online'; this.showPage(); this.focus(this.nodes.page); return }
      if (a === 'detour-start' && readSave(this.mapChoice==='replica'?REPLICA_ONLINE_MAP:undefined)?.regional?.detour) { this.page = 'detour-confirm'; this.showPage(); this.focus(this.nodes.page); return }
      if (a === 'characters' && this.mode === 'pause' && !this.racing) {
        this.page = 'characters'
        this.showPage()
        this.focusCharacterProfile()
        return
      }
      if (a === 'character-profile' && this.page === 'characters' && button.dataset.profile) {
        this.characterProfile = button.dataset.profile
        this.showPage()
        this.focusCharacterProfile()
        return
      }
      if (['controls', 'settings', 'home', 'confirm', 'races', 'credits', 'detour'].includes(a)) { this.page = a; this.showPage(); this.focus(this.nodes.page); return }
      if (a === 'zoomIn' || a === 'zoomOut') { this.atlas.scale(a === 'zoomIn' ? 1.45 : 1 / 1.45); return }
      if (a === 'locate') { this.atlas.locate(); return }
      if (a === 'markContract') { const p = (this.state?.missions??missionPins)[Number(button.dataset.index)]; if (p) this.atlas.markContract({...p,name:p.name??'Contract'}); return }
      if (a === 'markStreetJob') {
        const job = this.streetJobs[Number(button.dataset.index)]
        if (job) this.atlas.markContract({ ...job.location, name: job.name })
        return
      }
      this.callback(a, a === 'buy' ? Number(button.dataset.index) : undefined)
    })
    this.root.addEventListener('change', e => {
      const select = e.target as HTMLSelectElement, name = select.dataset.setting
      if (!name) return
      if(name==='world-map'){this.callback(name,select.value);return}
      if(name==='quality'){
        if (isGraphicsPreset(select.value)) {
          this.quality=select.value
          this.callback(name,select.value)
        }
        return
      }
      if(name==='winter'){this.setWinterLights(select.value==='1');this.callback(name,Number(select.value));return}
      if(name==='mute'){this.callback(name,Number(select.value));return}
      if (name === 'pursuit-difficulty') {
        if (Object.hasOwn(pursuitDifficulties, select.value)) {
          this.setPursuitDifficulty(select.value as PursuitDifficulty)
          this.callback(name, select.value)
        }
        return
      }
      const value = Number(select.value); this.settings[name] = value; this.callback(name, value)
    })
    this.root.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.mode !== 'playing' && this.page !== 'home') {
        e.preventDefault(); e.stopPropagation(); this.page = 'home'; this.showPage(); this.focus(this.nodes.page)
        return
      }
      // The hint bar promises ↑ ↓ Select: walk the menu page's controls. A focused select keeps its own arrow keys.
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && this.mode !== 'playing' && !this.nodes.menu.hidden && this.nodes.menu.contains(e.target as Node)
        && !(e.target instanceof HTMLSelectElement) && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const items = Array.from(this.nodes.page.querySelectorAll<HTMLElement>('button:not([disabled]), select:not([disabled]), a[href]')).filter(el => el.getClientRects().length)
        if (!items.length) return
        e.preventDefault(); e.stopPropagation()
        const at = items.indexOf(document.activeElement as HTMLElement), step = e.key === 'ArrowDown' ? 1 : -1
        items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length].focus()
      }
    })
    this.menu('main', false)
  }
  setReplicaMap(map:ReplicaMapView){this.atlas.setReplicaMap(map);this.radar.setReplicaMap(map)}
  setGraphicsSettings(resolution: number, distance: number, shadows: boolean) {
    Object.assign(this.settings, { resolution, distance, shadows: Number(shadows) })
    for (const key of ['resolution', 'distance', 'shadows']) {
      const field = this.root.querySelector<HTMLSelectElement>(`[data-setting="${key}"]`)
      if (field) field.value = String(this.settings[key])
    }
  }
  /** Lands on a page's main choice when it has a safe one, otherwise on its first control (usually Back). */
  private focus(el: HTMLElement) {
    const target = el.querySelector<HTMLElement>('.oz-row-primary:not([disabled]):not(.oz-row-warn)') ?? el.querySelector<HTMLElement>('button:not([disabled]), select')
    target?.focus({ preventScroll: true })
  }
  private focusCharacterProfile() {
    const page = this.nodes.page
    const selected = page.querySelector<HTMLButtonElement>('[data-action="character-profile"][aria-pressed="true"]')
    const target = selected ?? page.querySelector<HTMLElement>('[data-profile-loading-heading]')
    target?.focus()
  }
  private showCharacterProfiles(page: HTMLElement) {
    const selectedId = this.characterProfile
    if (this.renderCharacterProfiles) {
      this.renderCharacterProfiles(page, readSave(this.mapChoice==='replica'?REPLICA_ONLINE_MAP:undefined)?.regional?.detour, selectedId)
      return
    }
    const request = ++this.characterPageRequest
    const stillOpen = () => this.mode === 'pause' && this.page === 'characters' &&
      this.characterPageRequest === request && this.characterProfile === selectedId
    page.innerHTML = `<h2 data-profile-loading-heading tabindex="-1">Characters</h2><p class="oz-desc" role="status">Loading characters…</p><div class="oz-links">${link('home', '← Back')}</div>`
    const status = page.querySelector<HTMLElement>('[role="status"]')!
    void import('./detourProfiles').then(({ renderDetourProfiles }) => {
      this.renderCharacterProfiles = renderDetourProfiles
      if (!stillOpen()) return
      const active = document.activeElement
      const restoreFocus = page.contains(active)
      const backFocused = active?.matches('[data-action="home"]')
      renderDetourProfiles(page, readSave(this.mapChoice==='replica'?REPLICA_ONLINE_MAP:undefined)?.regional?.detour, selectedId)
      if (!restoreFocus) return
      if (backFocused) page.querySelector<HTMLButtonElement>('[data-action="home"]')?.focus()
      else this.focusCharacterProfile()
    }, () => {
      if (stillOpen()) status.textContent = 'Character profiles could not load. Return to the pause menu and try again.'
    })
  }
  private text(k: string, v: string) { if (this.nodes[k].textContent !== v) this.nodes[k].textContent = v }
  private show(key: string, visible: boolean) {
    const node=this.nodes[key]
    if (node.hidden===visible) node.hidden=!visible
  }
  private meter(key: string, value: number | null, text: string) {
    const meter = this.nodes[`${key}Meter`], shown = value === null ? '' : String(Math.round(value))
    this.text(`${key}Text`,text)
    if (meter.hidden !== (value === null)) meter.hidden = value === null
    if (value !== null && meter.getAttribute('aria-valuenow') !== shown) {
      meter.setAttribute('aria-valuenow',shown)
      this.nodes[`${key}Fill`].style.transform=`scaleX(${value/100})`
    }
    if(value!==null&&meter.getAttribute('aria-valuetext')!==text)meter.setAttribute('aria-valuetext',text)
  }
  private vitals(health: number, armor: number) {
    if (health !== this.health) {
      this.health=health
      this.nodes.meter.setAttribute('aria-valuenow',String(health))
      this.nodes.health.style.transform=`scaleX(${health/100})`
      this.text('healthValue',String(health))
    }
    if (armor !== this.armor) {
      this.armor=armor
      this.nodes.armorMeter.setAttribute('aria-valuenow',String(armor))
      this.nodes.armor.style.transform=`scaleX(${armor/100})`
      this.text('armorValue',String(armor))
    }
  }
  /** Safe-zone campuses show a small tag over the full name instead of one truncated line. */
  private district(label: string) {
    const node = this.nodes.district, safe = label.startsWith(SAFE_PREFIX)
    const name = safe ? label.slice(SAFE_PREFIX.length) : label
    node.classList.toggle('oz-safe', safe)
    if(node.getAttribute('aria-label')!==label)node.setAttribute('aria-label', label)
    this.text('district', name)
  }
  private showPage() {
    const p = this.nodes.page; p.className = this.page === 'home' ? 'oz-main' : 'oz-page'
    this.nodes.menu.dataset.page = this.page
    // A new page opens at its top, not at the scroll position the last page was left at.
    const body = p.parentElement; if (body) body.scrollTop = 0
    if (this.storyLoading && this.mode === 'main') {
      p.className = 'oz-page'; this.nodes.menu.dataset.page = 'story-loading'
      p.innerHTML = `<div class="oz-kicker">The Bentonville Detour</div><h2>Opening the story</h2>${row('loading', 'Loading the campaign…', '', 'oz-row-primary', true)}`; return
    }
    if (this.page === 'characters') {
      this.showCharacterProfiles(p)
      return
    }
    if (this.page === 'settings') {
      const difficultyOptions = Object.entries(pursuitDifficulties).map(([value, label]) =>
        `<option value="${value}"${this.pursuitDifficulty === value ? ' selected' : ''}>${label}</option>`).join('')
      p.innerHTML = `${back()}<h2>Settings</h2>
        <label class="oz-pair"><span>World map</span><select class="oz-value" data-setting="world-map"><option value="legacy"${this.mapChoice==='legacy'?' selected':''}>Original Bentonville</option><option value="replica"${this.mapChoice==='replica'?' selected':''}>Bentonville replica</option></select></label>
        <label class="oz-pair"><span>Graphics preset</span><select class="oz-value" data-setting="quality">${Object.entries(graphicsLabels).map(([value, label])=>`<option value="${value}"${this.quality===value?' selected':''}>${label}</option>`).join('')}</select></label>
        ${Object.entries(settings).map(([name, opts], i) => `<label class="oz-pair"><span>${['Dynamic shadows', 'Render resolution', 'View distance'][i]}</span><select class="oz-value" data-setting="${name}">${opts.map(([value, label]) => `<option value="${value}"${this.settings[name] === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`).join('')}
        <label class="oz-pair"><span>Police pursuit difficulty</span><select class="oz-value" data-setting="pursuit-difficulty">${difficultyOptions}</select></label>
        <label class="oz-pair"><span>Square holiday lights</span><select class="oz-value" data-setting="winter"><option value="1"${this.winterLights?' selected':''}>On at night</option><option value="0"${this.winterLights?'':' selected'}>Off</option></select></label>
        <label class="oz-pair"><span>Vehicle radio</span><select class="oz-value" data-setting="mute" aria-label="Vehicle radio"><option value="0"${this.audioMuted?'':' selected'}>On</option><option value="1"${this.audioMuted?' selected':''}>Muted</option></select></label>
        <label class="oz-pair"><span>Story voices</span><select class="oz-value" data-setting="story-voice" aria-label="Story voices"><option value="1"${this.storyVoiceEnabled?' selected':''}>On</option><option value="0"${this.storyVoiceEnabled?'':' selected'}>Off</option></select></label>`; return
    }
    if (this.page === 'controls') {
      const rows = (items: string[][]) => items.map(([key, use]) =>
        `<div class="oz-pair"><span>${use}</span><kbd class="oz-key">${key}</kbd></div>`).join('')
      p.innerHTML = `${back()}<h2>Controls</h2><div class="oz-controls">${rows(controls)}</div>
        ${this.mapChoice==='replica'?'<h3 class="oz-controls-title">Flight</h3><p class="oz-desc">Use W and S for throttle and brake, A and D to steer, Space to climb, and Shift to descend. In a car, X engages flight or requests a landing. Land before stepping out.</p>':''}
        <h3 class="oz-controls-title">Street actions</h3><div class="oz-controls">${rows(streetControls)}</div>
        <p class="oz-desc">Street actions are available in solo free roam away from protected places.</p>
        <p class="oz-desc">Xbox controls use the left stick to move or steer and the right stick to look. RT accelerates, LT brakes, LB enters or exits, B interacts, A jumps or handbrakes, and Menu pauses. X and D-pad down tune the radio. Hold RB and press B for wallet, A for punch, X for shove, or Y for glow pulse. In the Detour, hold D-pad right to open crew choices.</p>
        <div class="oz-links"><a class="oz-link" href="./pad-check.html" target="_blank" rel="noopener">Controller checker ↗</a></div>`; return
    }
    if (this.page === 'credits') {
      p.innerHTML = `${back()}<h2>Credits</h2>
        <div class="oz-radio-credits">${radioStations.map(station => `<section><h3>${station.name}</h3><p>${station.format}</p>
          <ul>${station.tracks.map(track => `<li><a href="${track.source}" target="_blank" rel="noopener noreferrer">${track.title}</a>
            <span>${track.artist} · <a href="${track.license.url}" target="_blank" rel="noopener noreferrer">${track.license.name}</a></span></li>`).join('')}</ul></section>`).join('')}</div>
        <h3 class="oz-controls-title">Bentonville map data</h3>
        <p class="oz-desc">The Bentonville replica world was built by Rahul Viswanath from public geographic data. Contains data from the <strong>City of Bentonville</strong> GIS Department and the <strong>Arkansas GIS Office (GeoStor)</strong>, including composite building footprints, elevation and aerial imagery. &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> (ODbL 1.0). Microsoft Global ML Building Footprints (CDLA Permissive 2.0). USGS 3D Elevation Program and USDA NAIP imagery (public domain). Canopy height maps by Meta and the World Resources Institute (CC BY 4.0). Credited as published; no endorsement by any data publisher is implied. Derived map data from OpenStreetMap is available under the ODbL.</p>
        <p class="oz-desc"><a href="./replica/v1/CREDITS.md" target="_blank" rel="noopener noreferrer">Replica credits</a> · <a href="./replica/v1/SOURCES.md" target="_blank" rel="noopener noreferrer">Data sources and licenses</a> · <a href="https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA-/blob/main/docs/REPLICA-DATA-SOURCES.md" target="_blank" rel="noopener noreferrer">Source terms as published</a></p>
        <p class="oz-desc">Tracks were loudness-normalized and encoded as MP3. Americana plays as a shortened excerpt with a fade-out. DJ spots, jingles, and fictional ads were made for the game.</p>
        <p class="oz-desc">The square street data comes from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>.</p>`; return
    }
    if (this.page === 'online') {
      p.innerHTML = `${back()}<div class="oz-kicker">Play online</div><h2>Online play is not set up yet</h2><p class="oz-desc">Playing with friends needs an online server that isn't switched on yet. Everything else works as usual.</p>`; return
    }
    if (this.page === 'detour') {
      const ready = this.startup === 'ready'
      const progress = readSave(this.mapChoice==='replica'?REPLICA_ONLINE_MAP:undefined)?.regional?.detour
      p.innerHTML = `${back()}<div class="oz-kicker">Story</div><h2>The Bentonville Detour</h2><p class="oz-desc">Raul and Samantha have one festival weekend to find out who rerouted their delivery.</p><div class="oz-list">${row('detour-continue', 'Continue story', '', progress ? 'oz-row-primary' : '', !ready || !progress)}${row('detour-start', 'Start story', '', progress ? '' : 'oz-row-primary', !ready)}</div>`; return
    }
    if (this.page === 'races') {
      p.innerHTML = `${back()}<div class="oz-kicker">Exhibition races</div><h2>Race Bentonville</h2><p class="oz-desc">Loaner vehicles only. Race results do not change your contracts, cash, or saved game.</p><div class="oz-catalog">${raceModes.map(m=>`<button type="button" data-action="race-${m.id}" title="${m.tagline}"><strong>${m.name}</strong>${m.vehicle} →</button>`).join('')}</div>`; return
    }
    if (this.page === 'confirm' || this.page === 'detour-confirm') {
      const story = this.page === 'detour-confirm'
      p.innerHTML = `${back(story ? 'detour' : 'home', '← Keep my save')}<h2>Start the story again?</h2><p class="oz-desc">Begin Raul and Samantha’s festival weekend from the first delivery. ${story ? 'This replaces your saved Detour progress.' : 'This replaces your saved session in Bentonville.'}</p><div class="oz-list">${row(story ? 'detour-restart' : 'new', story ? 'Restart story' : 'Start new game', '', 'oz-row-primary oz-row-warn')}</div>`; return
    }
    const paused = this.mode === 'pause', ready = this.startup === 'ready'
    const play = this.startup === 'loading' ? row('loading', 'Loading Bentonville…', '', 'oz-row-primary', true)
      : this.startup === 'failed' ? row('reload', 'Reload game', '', 'oz-row-primary')
      : row(paused ? 'resume' : this.save ? 'continue' : 'new', paused ? 'Resume game' : this.save ? 'Continue game' : 'Start new game', '', 'oz-row-primary')
    const items = [
      play,
      this.racing ? '' : row('detour', 'The Bentonville Detour', 'Story'),
      !paused && ready ? row('free-roam', 'Explore in free roam', 'Open town') : '',
      paused && !this.racing ? row('characters', 'Characters', 'Cast') : '',
      this.racing ? '' : row('races', 'Exhibition races', 'Loaners'),
      row('online', 'Play online', 'With friends'),
      row('controls', 'Controls'), row('settings', 'Settings'), row('credits', 'Credits'),
      this.racing ? row('endRace', 'Leave race', '', 'oz-row-end') : paused ? row('quit', 'Save & quit', '', 'oz-row-end') : this.save ? row('confirm', 'New game', '', 'oz-row-end') : '',
    ].join('')
    const status = this.racing ? 'Exhibition race' : paused ? 'Paused' : ''
    p.innerHTML = `<div class="oz-hero">${status ? `<div class="oz-kicker oz-status-chip">${status}</div>` : ''}
      <h1 class="oz-wordmark" aria-label="${GAME_TITLE}"><span class="oz-wm-main">Getaway <b>6</b>ix</span><span class="oz-wm-sub">Bentonville</span></h1>
      <p class="oz-desc">${this.racing ? 'Your field journal is unchanged while racing.' : paused ? 'Your place in Bentonville is saved.' : 'Raul and Samantha take one last delivery before the festival. By sunrise, the whole town wants answers.'}</p></div>
      <nav class="oz-list" aria-label="Main menu">${items}</nav>`
  }
  completeStartup(success: boolean, hasSave: boolean) {
    this.startup = success ? 'ready' : 'failed'
    if (this.page === 'home') this.menu('main', hasSave)
    else { this.save = hasSave; if (this.page === 'detour') this.showPage() }
  }
  setStoryLoading(loading: boolean) {
    this.storyLoading = loading
    if (this.mode === 'main') this.showPage()
  }
  menu(mode: Mode, hasSave: boolean, racing = false) {
    this.mode = mode; this.save = hasSave; this.racing = racing; this.page = 'home'; this.openMap = false
    this.nodes.menu.hidden = mode === 'playing'; this.nodes.hud.hidden = mode !== 'playing'; this.nodes.map.hidden = this.nodes.veil.hidden = true
    if (mode !== 'playing') {
      this.nodes.toast.hidden = true; this.showPage()
      if (mode === 'pause') this.focus(this.nodes.page)
    } else if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur()
  }
  update(s: HudState) {
    this.state = s
    if (this.openMap) { this.drawAtlas(); return }
    if (this.mode !== 'playing' || !this.nodes.veil.hidden) return
    const minutes = ((Math.floor(s.hour * 60) % 1440) + 1440) % 1440
    this.text('time', `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} CT`)
    this.text('cash', money(s.cash)); this.district(s.district); this.text('objective', s.objective)
    this.show('task',!!s.objective)
    const level = Math.max(0,Math.min(6,Math.round(s.stars)))
    if (level !== this.level) {
      this.level = level
      this.nodes.stars.setAttribute('aria-label',`Wanted level: ${level} of 6`)
      this.stars.forEach((star,index)=>{
        const active=index<level
        star.classList.toggle('is-active',active)
        star.textContent=active?'★':'☆'
      })
    }
    this.updatePursuit(s.pursuit, level)
    const evidence=s.evidence??[]
    this.show('evidence',evidence.length>0)
    const icons=evidence.map(badge=>`<span class="${badge.active?'matched':''}" title="${badge.label} · ${badge.seconds}s" aria-label="${badge.label} ${badge.active?'matched':'changed'}">${evidenceIcons[badge.kind]}</span>`).join('')
    if(this.evidenceMarkup!==icons){
      this.evidenceMarkup=icons
      this.nodes.evidence.innerHTML=icons
    }
    this.show('arrest',s.capture>0);
    this.text('arrestLabel',s.captureLabel);
    const risk=this.nodes.arrestMeter as HTMLProgressElement;
    if(s.capture>0&&risk.value!==s.capture)risk.value=s.capture;
    this.vitals(s.health,s.armor)
    const breath = s.breath
    if (breath !== undefined && Number.isFinite(breath)) {
      const percent = Math.round(Math.max(0, Math.min(1, breath)) * 100)
      const meter = this.nodes.breathMeter as HTMLMeterElement
      if (meter.value !== percent) meter.value = percent
      this.text('breathPercent', `${percent}%`)
      if (this.nodes.breath.hidden) this.nodes.breath.hidden = false
    } else if (!this.nodes.breath.hidden) this.nodes.breath.hidden = true
    this.updateDashboard(s)
    this.text('touchSeat',s.seatAction??''); this.show('touchSeat',!!s.seatAction)
    if (this.streetPointer.matches) this.updateStreetTouch(s)
    this.text('prompt', s.prompt); this.show('prompt',!!s.prompt)
    this.radar.render(s,this.atlas.marked)
  }
  private updatePursuit(pursuit: PursuitHud | undefined, level: number) {
    const phase = level > 0 || pursuit?.phase === 'escaped' ? pursuit?.phase : undefined
    if (phase !== this.pursuitPhase) {
      this.pursuitPhase = phase
      if (phase) this.nodes.status.dataset.pursuit = phase
      else delete this.nodes.status.dataset.pursuit
      this.show('pursuitLabel', !!phase)
      this.text('pursuitLabel', phase ? pursuitLabels[phase] : '')
    }
    const progress = phase === 'searching' ? pursuit?.search?.progress : undefined
    const showsProgress = typeof progress === 'number' && Number.isFinite(progress)
    this.show('searchMeter', showsProgress)
    if (showsProgress) {
      const meter = this.nodes.searchMeter as HTMLProgressElement
      const value = Math.round(Math.min(1, Math.max(0, progress)) * 100) / 100
      if (meter.value !== value) meter.value = value
    }
    const scanner = phase ? pursuit?.scanner || '' : ''
    this.show('scanner', !!scanner)
    this.text('scannerText', scanner)
  }
  private updateStreetTouch(s: HudState) {
    const hasActions = !!s.streetActions, interaction = s.streetInteract ?? ''
    const crew = !!s.detourCrew
    if (!hasActions && !interaction && !crew && this.nodes.streetTouch.hidden) return
    this.show('streetTouch', hasActions || !!interaction || crew)
    this.show('streetActions', hasActions)
    this.show('streetPulse', hasActions && !!s.streetPulse)
    this.show('streetInteract', !!interaction)
    this.show('detourCrew', crew)
    if (this.nodes.streetInteract.title !== interaction) this.nodes.streetInteract.title = interaction
    const details = this.nodes.streetActions as HTMLDetailsElement
    if (!hasActions && details.open) details.open = false
  }
  private updateDashboard(s: HudState) {
    this.show('readout',!!s.vehicle)
    if (!s.vehicle) return
    const ride=s.dashboard
    const {fuelLitres=null,tankLitres=null,engineCondition=null,bodyCondition=null,damagePercent=0}=ride??{}
    this.text('vehicle',ride?.name??s.vehicle)
    this.text('speed',ride?String(ride.speedMph):'—')
    this.text('gear',ride?.gear??'—')
    this.meter('fuel',fuelLitres!==null&&tankLitres!==null&&tankLitres>0?100*fuelLitres/tankLitres:null,
      fuelLitres!==null&&tankLitres!==null?`${fuelLitres.toFixed(1)} / ${tankLitres} L`:'—')
    this.meter('engine',engineCondition,engineCondition===null?'—':`${engineCondition}%`)
    this.meter('body',bodyCondition,bodyCondition===null?'—':`${bodyCondition}% · ${damagePercent}% dmg`)
    this.text('topSpeedText',ride?`${ride.topSpeedMph} mph`:'—')
    this.text('accelerationText',ride?`${ride.acceleration} m/s²`:'—')
    this.text('handlingText',ride?`${ride.handling}×`:'—')
    this.text('brakingText',ride?`${ride.braking} m/s²`:'—')
    const hasRadio=ride?.radioAvailable??false
    this.text('station',hasRadio?`${ride?.station}${ride?.muted?' · Muted':''}`:'Radio unavailable')
    const track=hasRadio?ride?.track??'':''
    this.text('track',track); this.show('track',!!track)
    if(this.nodes.track.title!==track)this.nodes.track.title=track
    this.show('radioControls',hasRadio);this.show('radioKeys',hasRadio)
    this.text('radioKeys',s.controller?'X / D-pad ↓':'R / ↓')
  }
  private drawAtlas() {
    if (this.state) this.atlas.update({ ...this.state, missions: this.state.missions ?? missionPins })
    else this.atlas.render()
  }
  /** Read the local job catalog when the field map opens. */
  setStreetJobs(view: () => readonly StreetJobCard[]) { this.streetJobsView = view }
  private drawStreetJobs() {
    const jobs = this.streetJobs = this.streetJobsView?.() ?? []
    this.atlas.setStreetJobs(jobs)
    this.show('streetJobs', !!jobs.length)
    this.show('streetJobsLegend', !!jobs.length)
    this.text('streetJobsCount', String(jobs.length))
    this.nodes.streetJobsList.replaceChildren(...jobs.map((job, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.action = 'markStreetJob'
      button.dataset.index = String(index)
      button.dataset.status = job.status
      const text = document.createElement('span')
      const title = document.createElement('b')
      title.textContent = job.name
      const summary = document.createElement('small')
      summary.textContent = `${streetJobCategory[job.category]} · ${streetJobStatus[job.status]}`
      const reward = document.createElement('small')
      const value = streetJobValue(job)
      reward.textContent = `${streetJobPayout(job)}${value ? ` · ${value}` : ''}`
      text.append(title, summary, reward)
      if (job.status === 'active' && job.progress) {
        const progress = document.createElement('small')
        progress.textContent = job.progress
        text.append(progress)
      }
      const arrow = document.createElement('em')
      arrow.textContent = '↗'
      arrow.setAttribute('aria-hidden', 'true')
      button.append(text, arrow)
      return button
    }))
  }
  /** Mark an exact waypoint from a phone app (app-to-map). */
  markWaypoint(p: { x: number; z: number; name: string }) { this.atlas.markContract(p) }
  get waypoint() { return this.atlas.marked }
  hudProof() { return {radar:this.radar.lastFrame,armor:this.state?.armor??0,dashboard:this.state?.dashboard??null,
    pursuit:this.state?.pursuit??null} }
  toast(text: string) {
    window.clearTimeout(this.timer); this.text('toast', text); this.nodes.toast.hidden = !text
    this.timer = window.setTimeout(() => { this.nodes.toast.hidden = true }, 3200)
  }
  phoneAvailable(available:boolean,unread=0,ringing=false) {
    this.show('phone',available)
    this.text('phoneBadge',ringing?'Incoming':unread?String(unread):'');
    this.show('phoneBadge',ringing||!!unread)
  }
  shopRecreationAvailable(available:boolean) {
    this.show('shopRecreation',available)
  }
  inventory(show:boolean,cue:string,aid=false,repair=false,pulse=false) {
    this.show('inventory',show)
    this.text('inventoryCue',cue);
    this.show('firstAid',aid);this.show('repairGear',repair);this.show('pulseGear',pulse)
  }
  setWinterLights(enabled:boolean){this.winterLights=enabled}
  setAudioMuted(muted:boolean){this.audioMuted=muted}
  setStoryVoiceEnabled(enabled:boolean){this.storyVoiceEnabled=enabled}
  setPursuitDifficulty(value: PursuitDifficulty) {
    this.pursuitDifficulty = value
    const setting = this.nodes.page.querySelector<HTMLSelectElement>('[data-setting="pursuit-difficulty"]')
    if (setting && setting.value !== value) setting.value = value
  }
  private dialog(html: string) {
    this.nodes.menu.hidden = this.nodes.hud.hidden = this.nodes.map.hidden = true; this.openMap = false
    this.nodes.veil.hidden = false; this.nodes.toast.hidden = true; this.nodes.card.innerHTML = html
    this.focus(this.nodes.card)
  }
  outcome(reason:'Busted'|'Wasted',location:string,recovery:string,fee:number, checkpoint?:string, scanner?:string) {
    const title = reason === 'Busted' ? 'Stopped by Patrol' : 'Clinic Check-In'
    this.dialog(`<div class="oz-outcome" data-outcome="${reason.toLowerCase()}"><div class="oz-eyebrow">${checkpoint?'Mission interrupted':'Bentonville incident report'}</div><h2 id="oz-dialog-title">${title}</h2><p data-incident-location></p><p data-incident-recovery></p>${scanner?'<p data-incident-scanner></p>':''}${checkpoint?'<p data-incident-checkpoint></p>':''}${primary('continueOutcome',checkpoint?'Retry checkpoint':'Continue')}</div>`)
    this.nodes.card.querySelector('[data-incident-location]')!.textContent=`Near ${location}`;
    this.nodes.card.querySelector('[data-incident-recovery]')!.textContent=`${recovery}${fee?` · −${money(fee)}`:''}`;
    if(scanner)this.nodes.card.querySelector('[data-incident-scanner]')!.textContent=scanner;
    if(checkpoint)this.nodes.card.querySelector('[data-incident-checkpoint]')!.textContent=checkpoint;
  }
  result(title: string, body: string, success: boolean) {
    this.dialog(`<div class="oz-eyebrow">Contract log &nbsp;/&nbsp; ${success ? 'Completed' : 'Unfinished'}</div><h2 id="oz-dialog-title"></h2><p></p>${primary(success ? 'dismiss' : 'retry', success ? 'Return to town' : 'Retry contract')}${success ? '' : `<div class="oz-links">${link('dismiss', 'Return to town')}</div>`}`)
    this.nodes.card.querySelector('h2')!.textContent = title; this.nodes.card.querySelector('p')!.textContent = body
  }
  raceResult(title: string, body: string, success: boolean) {
    this.dialog(`<div class="oz-eyebrow">Exhibition &nbsp;/&nbsp; ${success ? 'Completed' : 'Unfinished'}</div><h2 id="oz-dialog-title"></h2><p></p>${primary('endRace', 'Leave race')}`)
    this.nodes.card.querySelector('h2')!.textContent = title; this.nodes.card.querySelector('p')!.textContent = body
  }
  gearResult(title:string,body:string,success:boolean){
    this.dialog(`<div class="oz-eyebrow">Square Arcade / ${success?'Complete':'Practice'}</div><h2 id="oz-dialog-title"></h2><p></p>${primary('closeGear','Continue')}`)
    this.nodes.card.querySelector('h2')!.textContent=title;this.nodes.card.querySelector('p')!.textContent=body;
  }
  garage(cash: number, armor: number) {
    this.dialog(`<div class="oz-eyebrow">Motor Works &nbsp;/&nbsp; Garage</div><h2 id="oz-dialog-title">The motor pool</h2><p>Purchase a set of wheels or recall one you own. Cash on hand: <strong>${money(cash)}</strong>.</p><div class="oz-catalog">${vehicles.map((v, i) => `<button type="button" data-action="buy" data-index="${i}"><strong><span>0${i + 1}</span>${v}</strong>${money(prices[i])} →</button>`).join('')}</div>${link('fitArmor',armor>=100?'Armor fitted · 100%':`Fit protective padding · Armor ${Math.round(armor)}%`)}${link('dismiss', '← Leave garage')}`)
  }
  map(show: boolean) {
    this.openMap = show; this.nodes.map.hidden = !show; this.nodes.hud.hidden = show || this.mode !== 'playing'
    if (show) {
      this.nodes.menu.hidden = this.nodes.veil.hidden = this.nodes.toast.hidden = true
      this.atlas.reset(); this.drawStreetJobs(); this.drawAtlas(); this.focus(this.nodes.map)
    }
  }
}
