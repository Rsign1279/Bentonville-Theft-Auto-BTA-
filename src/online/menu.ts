/** Online panels: host/join, the optional anonymous profile panel, lobby screen (players,
 * share code, host controls, mute/report), quick-chat wheel and a small in-game chat feed.
 * Every string shown to players is either written here or a server-generated name; nothing
 * typed by another player is ever shown. */
import './online.css'
import {avatarChoices, decodeAvatar, defaultAvatarOptions, encodeAvatar, isShopOutfit, type AvatarOptions} from '../entities/avatars'
import {
  shopItemBySku, cosmeticKinds, outfitByPreset, outfitCatalog, type OutfitItem, customizationCatalog, isCosmeticPreset, lobbyThemes, vehicleDecals, vehiclePaints,
  type CosmeticItem, type CosmeticKind, type Currency, type WalletView,
} from '../core/customization'
import type {ProfileClient, ProfileView} from './profile'
import {DETOUR_STORY_TITLES} from '../systems/detour/storyCatalog'
import {QUICK_CHAT, REPORT_LABELS, REPORT_REASONS, normalizeShareCode, type CoopSymbol} from './protocol'
import type {OnlineSession} from './session'
import type {StoryLinkView} from './storyLink'

/** What the menu needs from the profile client (ProfileClient satisfies it; tests can fake it). */
export type ProfileApi = Pick<ProfileClient, 'has' | 'create' | 'restore' | 'read' | 'remove'>

export type MenuActions = {
  host(): void
  join(code: string): void
  leave(): void
  play(): void
  resume(): void
  meetUp(): void
  chat(id: number): void
  relay(symbol: CoopSymbol): void
  avatar(id: number): void
  openShop(): void
  cosmeticBuy(sku: number): void
  cosmeticEquip(kind: CosmeticKind | 'outfit', preset: number): void
  storyStart?(index: number, recover?: boolean): void
  storySeat?(lead: number): void
  storyRelease?(): void
  storyStop?(): void
}
export type MenuView = {
  session: OnlineSession | null
  busy: string
  ended: string
  started: boolean
  inGame: boolean
  board: {symbols: CoopSymbol[]; index: number; seconds: number} | null
  hostRelay: boolean
  avatarId: number
  wallet: WalletView | null
  shopBusy: string
  shopNotice: string
  cosmeticSelection: Readonly<Record<CosmeticKind, number>>
  lobbyTheme: number
  story?: StoryLinkView
  storyNotice?: string
}

const symbolIcons: Record<CoopSymbol, string> = {sun: '☀', leaf: '❦', wave: '≈', star: '★'}
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const button = (action: string, label: string, extra = '') => `<button type="button" class="bta-btn" data-online="${action}"${extra}>${esc(label)}</button>`
const avatarFields = [
  ['body', 'Body'], ['face', 'Face'], ['hair', 'Hair'], ['skin', 'Skin tone'], ['outfit', 'Outfit'],
] as const
const avatarButton = button('avatarOpen', 'Customize avatar', ' id="bta-avatar-open"')
const shopButton = button('shopOpen', 'Shop', ' id="bta-shop-open"')
const currencies: Record<Currency, {one: string; many: string}> = {
  tickets: {one: 'Town Ticket', many: 'Town Tickets'},
  stamps: {one: 'Trail Stamp', many: 'Trail Stamps'},
}
const shopGroups = [
  {kind: 'theme', heading: 'Lobby themes', name: lobbyThemes[0].name},
  {kind: 'paint', heading: 'Vehicle paints', name: vehiclePaints[0].name},
  {kind: 'decal', heading: 'Vehicle decals', name: vehicleDecals[0].name},
  {kind: 'outfit', heading: 'Avatar outfits', name: avatarChoices.outfit[0].label},
] as const
type ShopRow = CosmeticItem | OutfitItem | {name: string; kind: CosmeticKind | 'outfit'; preset: 0}
const ownsOutfit = (wallet: WalletView | null, outfit: number) => {
  const item = outfitByPreset(outfit)
  return !isShopOutfit(outfit) || (!!item && !!wallet?.owned.includes(item.sku))
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

function shopSample({kind, preset}: ShopRow) {
  let colors = ''
  if (kind === 'outfit') {
    const outfit = avatarChoices.outfit[preset] ?? avatarChoices.outfit[0]
    colors = `--bta-sample-color:${hex(outfit.jacket)};--bta-sample-accent:${hex(outfit.cap)}`
  }
  if (kind === 'theme') {
    const theme = lobbyThemes[preset] ?? lobbyThemes[0]
    colors = `--bta-sample-color:${theme.surface};--bta-sample-accent:${theme.accent}`
  } else if (kind === 'paint') {
    const paint = vehiclePaints[preset]?.color
    if (typeof paint === 'number') colors = `--bta-sample-color:${hex(paint)}`
  }
  return `<span class="bta-shop-sample" data-kind="${kind}" data-preset="${preset}" style="${colors}" aria-hidden="true"></span>`
}

function avatarPreview(options: AvatarOptions) {
  const body = avatarChoices.body[options.body]
  const face = avatarChoices.face[options.face]
  const skin = hex(avatarChoices.skin[options.skin].skin)
  const haircut = avatarChoices.hair[options.hair]
  const outfit = avatarChoices.outfit[options.outfit]
  const top = hex(outfit.jacket), pants = hex(outfit.trousers)
  const cap = haircut.hairStyle === 'cap'
  const hair = hex(cap ? outfit.cap : haircut.hair)
  const palette = [[cap ? 'Cap' : 'Hair', hair], ['Skin', skin], ['Top', top], ['Pants', pants]]
  const dimensions = [
    `--avatar-shoulders:${(78 * body.bodyWidth).toFixed(1)}%`,
    `--avatar-head-width:${(39 * face.faceWidth).toFixed(1)}%`,
    `--avatar-head-height:${(50 * face.faceLength).toFixed(1)}%`,
  ].join(';')
  const swatches = palette.map(([label, color]) =>
    `<li><span class="bta-avatar-swatch" style="--avatar-swatch:${color}" aria-hidden="true"></span>${label}</li>`,
  ).join('')
  return `<div class="bta-avatar-portrait" aria-hidden="true" data-face="${options.face}" data-hair-style="${haircut.hairStyle}"
      style="--avatar-hair:${hair};--avatar-skin:${skin};--avatar-top:${top};${dimensions}">
      <span class="bta-avatar-shoulders"></span><span class="bta-avatar-head"></span><span class="bta-avatar-hair"></span>
    </div><ul class="bta-avatar-palette" aria-label="Avatar color palette">${swatches}</ul>`
}

export function endedMessage(reason: string) {
  switch (reason) {
    case 'kicked': return 'The host removed you from the lobby. You can keep playing on your own.'
    case 'blocked': return "This lobby's host has blocked you from joining."
    case 'locked': return 'That lobby is locked right now. Ask the host to unlock it.'
    case 'full': return 'That lobby is full. Try again later or host your own.'
    case 'not-found': return "We couldn't find a lobby with that code. Check it and try again."
    case 'version': return 'Your game needs an update. Refresh the page and try again.'
    case 'map': return 'This lobby needs a matching map version. Open the host’s invite link or choose the same map.'
    case 'rate': return 'Whoa, slow down! You were disconnected for sending too much.'
    case 'replaced': return 'You joined this lobby from another tab, so this one left.'
    case 'bad-message': return 'Something went wrong talking to the server. Try joining again.'
    case 'timeout': return 'The connection timed out. Try joining again.'
    case 'unreachable': return "Couldn't reach the online server. Check your internet and try again."
    case 'busy': return 'The online server is busy right now. Try again in a few minutes.'
    case 'off': return 'Online play is turned off right now. Single player still works.'
    case 'create-rate': return "You've made a lot of lobbies in a short time. Wait a few minutes and try again."
    default: return ''
  }
}

export class OnlineMenu {
  readonly root = document.createElement('section')
  readonly feed = document.createElement('div')
  readonly badge = document.createElement('div')
  readonly wheel = document.createElement('div')
  panelOpen = false
  wheelOpen = false
  shopOpen = false
  private reportFor = 0
  private copied = ''
  private prefill = ''
  private lastHtml = ''
  private avatarDraft: AvatarOptions | null = null
  // Profile panel state. The recovery code lives only here and in the DOM, until "Done".
  private profileView: ProfileView | null = null
  private profileNote = ''
  private profileBusy = ''
  private confirmDelete = false
  private recovery: string | null = null
  private restored = false
  private clearRestoreInput = false
  constructor(private readonly actions: MenuActions, private readonly view: () => MenuView, private readonly profiles: ProfileApi | null = null) {
    this.root.className = 'bta-online'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Play online')
    this.root.hidden = true
    this.feed.className = 'bta-chat-feed'
    this.feed.setAttribute('role', 'log')
    this.feed.setAttribute('aria-live', 'polite')
    this.badge.className = 'bta-online-badge'
    this.badge.hidden = true
    this.wheel.className = 'bta-chat-wheel'
    this.wheel.hidden = true
    this.wheel.setAttribute('role', 'menu')
    this.wheel.setAttribute('aria-label', 'Quick chat')
    this.wheel.innerHTML = `<b>Quick chat</b>${QUICK_CHAT.map((text, i) => `<button type="button" role="menuitem" data-online="chat" data-id="${i}"><kbd>${i + 1}</kbd>${esc(text)}</button>`).join('')}<small>Press a number, or Q to close</small>`
    document.body.append(this.root, this.feed, this.badge, this.wheel)
    const click = (e: Event) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-online]')
      if (!el || (el as HTMLButtonElement).disabled) return
      this.act(el.dataset.online!, el)
    }
    this.root.addEventListener('click', click)
    this.wheel.addEventListener('click', click)
    this.root.addEventListener('change', e => {
      const control = e.target
      if (!this.avatarDraft || !(control instanceof HTMLSelectElement)) return
      const field = avatarFields.find(([key]) => key === control.dataset.avatarField)?.[0]
      if (!field) return
      const draft = {...this.avatarDraft, [field]: Number(control.value)}
      if (encodeAvatar(draft) === null || !ownsOutfit(this.profiles?.has ? this.view().wallet : null, draft.outfit)) return
      this.avatarDraft = draft
      const preview = this.root.querySelector('[data-avatar-preview]')
      if (preview) preview.innerHTML = avatarPreview(draft)
      // Leave the focused native select intact while lobby updates are arriving.
      this.lastHtml = this.html(this.view())
    })
    this.root.addEventListener('submit', e => {
      e.preventDefault()
      this.act((e.target as HTMLElement).dataset.form === 'restore' ? 'profileRestore' : 'join', null)
    })
  }

  private act(action: string, el: HTMLElement | null) {
    const s = this.view().session
    const p = Number(el?.dataset.p ?? 0)
    switch (action) {
      case 'host': this.actions.host(); break
      case 'join': {
        const input = this.root.querySelector<HTMLInputElement>('input[name="code"]')
        const code = normalizeShareCode(input?.value ?? '')
        const help = this.root.querySelector<HTMLElement>('[data-help]')
        if (!code) { if (help) help.textContent = 'Codes are 6 letters and numbers, like BH7K2M.'; input?.focus(); return }
        this.prefill = code
        this.actions.join(code)
        break
      }
      case 'close': this.close(); this.actions.resume(); return
      case 'leave': this.actions.leave(); break
      case 'play': this.close(); this.actions.play(); return
      case 'meet': this.close(); this.actions.meetUp(); return
      case 'avatarOpen': {
        const code = this.root.querySelector<HTMLInputElement>('input[name="code"]')
        if (code) this.prefill = code.value
        this.avatarDraft = {...(decodeAvatar(this.view().avatarId) ?? defaultAvatarOptions)}
        // Owned Town Shop outfits unlock in the editor once the wallet is known.
        if (!this.view().wallet && this.profiles?.has) this.actions.openShop()
        this.render(true)
        this.root.querySelector<HTMLElement>('[data-avatar-field]')?.focus({preventScroll: true})
        return
      }
      case 'avatarApply': {
        const id = this.avatarDraft && ownsOutfit(this.profiles?.has ? this.view().wallet : null, this.avatarDraft.outfit) ? encodeAvatar(this.avatarDraft) : null
        if (id !== null) this.finishAvatar(id)
        return
      }
      case 'avatarOriginal': this.finishAvatar(0); return
      case 'avatarCancel': this.cancelAvatar(); return
      case 'shopOpen': {
        const code = this.root.querySelector<HTMLInputElement>('input[name="code"]')
        if (code) this.prefill = code.value
        this.shopOpen = true
        this.actions.openShop()
        this.render(true)
        this.root.querySelector<HTMLElement>('#bta-shop-back')?.focus({preventScroll: true})
        return
      }
      case 'shopClose': this.cancelShop(); return
      case 'cosmeticBuy': {
        const sku = Number(el?.dataset.shopBuy)
        if (this.shopOpen && shopItemBySku(sku)) this.actions.cosmeticBuy(sku)
        return
      }
      case 'cosmeticEquip': {
        const preset = Number(el?.dataset.preset)
        if (this.shopOpen && el?.dataset.shopEquip === 'outfit' && (preset === 0 || outfitByPreset(preset))) {
          this.actions.cosmeticEquip('outfit', preset)
          this.render()
          return
        }
        const kind = cosmeticKinds.find(choice => choice === el?.dataset.shopEquip)
        if (this.shopOpen && kind && isCosmeticPreset(kind, preset)) {
          this.actions.cosmeticEquip(kind, preset)
          this.render()
        }
        return
      }
      case 'copyCode': case 'copyLink': {
        if (!s?.code) return
        const text = action === 'copyCode' ? s.code : `${location.origin}${location.pathname}?map=${s.map ? 'replica' : 'legacy'}&join=${s.code}`
        navigator.clipboard?.writeText(text).catch(() => {})
        this.copied = action
        break
      }
      case 'mute': s?.mute(p, !s.muted.has(p)); break
      case 'report': this.reportFor = this.reportFor === p ? 0 : p; break
      case 'reason': {
        const r = Number(el?.dataset.r ?? -1)
        if (s && this.reportFor && r >= 0) { s.report(this.reportFor, r); s.mute(this.reportFor, true) }
        this.reportFor = 0
        break
      }
      case 'kick': s?.hostAction('kick', p); break
      case 'block': s?.hostAction('block', p); break
      case 'lock': s?.hostAction(s.locked ? 'unlock' : 'lock'); break
      case 'chat': this.actions.chat(Number(el?.dataset.id)); this.toggleWheel(false); return
      case 'relay': this.actions.relay(el!.dataset.symbol as CoopSymbol); break
      case 'storyStart': this.actions.storyStart?.(Number(el?.dataset.storyStart)); break
      case 'storySeat': this.actions.storySeat?.(Number(el?.dataset.storySeat)); break
      case 'storyRecover': this.actions.storyStart?.(0, true); break
      case 'storyRelease': this.actions.storyRelease?.(); break
      case 'storyStop': this.actions.storyStop?.(); break
      case 'back': this.reportFor = 0; this.actions.leave(); break
      case 'profileCreate': void this.profileTask('Making your profile…', async api => {
        const r = await api.create()
        if (r.ok) { this.profileView = r.view; this.showRecovery(r.recovery ?? null, false) } else this.profileNote = r.message
      }); return
      case 'profileRestore': {
        const input = this.root.querySelector<HTMLInputElement>('input[name="recovery"]')
        const value = input?.value ?? ''
        void this.profileTask('Restoring your profile…', async api => {
          const r = await api.restore(value)
          if (r.ok) { this.profileView = r.view; this.clearRestoreInput = true; this.showRecovery(r.recovery ?? null, true) } else this.profileNote = r.message
        })
        return
      }
      case 'profileDelete': this.confirmDelete = true; this.profileNote = ''; break
      case 'profileKeep': this.confirmDelete = false; break
      case 'profileDeleteYes': this.confirmDelete = false; void this.profileTask('Deleting your profile…', async api => {
        const r = await api.remove()
        if (r.ok || r.error === 'signed-out') { this.profileView = null; this.profileNote = r.ok ? 'Your online profile was deleted.' : r.message } else this.profileNote = r.message
      }); return
      case 'recoveryDone':
        // Forget the code: it is removed from memory and, by the re-render below, from the page.
        this.recovery = null; this.restored = false
        this.render(true)
        this.root.querySelector<HTMLElement>('[data-profile] button')?.focus({preventScroll: true})
        return
    }
    this.render(true)
  }

  private showRecovery(code: string | null, restored: boolean) {
    this.recovery = code
    this.restored = restored
    this.profileNote = ''
  }

  private finishAvatar(id?: number) {
    this.avatarDraft = null
    if (id !== undefined) this.actions.avatar(id)
    this.render(true)
    this.root.querySelector<HTMLElement>('#bta-avatar-open')?.focus({preventScroll: true})
  }

  cancelAvatar(): boolean {
    if (!this.avatarDraft) return false
    this.finishAvatar()
    return true
  }

  cancelShop(): boolean {
    if (!this.shopOpen || this.recovery) return false
    this.shopOpen = false
    this.render(true)
    this.root.querySelector<HTMLElement>('#bta-shop-open')?.focus({preventScroll: true})
    return true
  }

  /** Runs one profile request with a busy note, then re-renders. One at a time. */
  private async profileTask(busy: string, task: (api: ProfileApi) => Promise<void>, focusAfter = true) {
    const api = this.profiles
    if (!api || this.profileBusy) return
    this.profileBusy = busy
    this.profileNote = ''
    this.render(!this.avatarDraft)
    try { await task(api) } catch { this.profileNote = "Couldn't reach the online server. Check your internet and try again." }
    this.profileBusy = ''
    if (!api.has) this.profileView = null
    this.render(!this.avatarDraft)
    const focus = this.recovery ? '[data-recovery]' : '[data-profile] button, [data-profile] input'
    if (focusAfter && this.panelOpen && !this.avatarDraft) this.root.querySelector<HTMLElement>(focus)?.focus({preventScroll: true})
  }

  /** Loads the profile's stats (when this browser has one). Called when the start screen opens. */
  refreshProfile() {
    const api = this.profiles
    if (!api?.has || this.profileBusy || this.recovery) { if (api && !api.has) this.profileView = null; return }
    void this.profileTask('Loading your profile…', async a => {
      const r = await a.read()
      if (r.ok) this.profileView = r.view
      else { this.profileNote = r.message; if (!a.has) this.profileView = null }
    }, false)
  }

  /** Debug view for tests (never includes the token or the recovery code). */
  profileDebug() {
    return {has: !!this.profiles?.has, view: this.profileView, busy: this.profileBusy, note: this.profileNote, showingRecovery: !!this.recovery}
  }

  open(prefill = '') {
    if (prefill) this.prefill = normalizeShareCode(prefill) ?? ''
    this.panelOpen = true
    this.root.hidden = false
    this.render(true)
    this.root.querySelector<HTMLElement>('input, button')?.focus({preventScroll: true})
    const s = this.view().session
    if (!s || s.status === 'closed') this.refreshProfile()
  }
  close() {
    this.panelOpen = false
    this.root.hidden = true
    this.reportFor = 0
    this.avatarDraft = null
    this.shopOpen = false
  }

  toggleWheel(open = !this.wheelOpen) {
    this.wheelOpen = open
    this.wheel.hidden = !open
    if (open) this.wheel.querySelector<HTMLElement>('button')?.focus({preventScroll: true})
  }

  /** Re-renders the panel only when its content changes. */
  render(force = false) {
    const v = this.view(), s = v.session
    this.badge.hidden = !s || !v.inGame || this.panelOpen
    if (s) {
      const badge = `Online · ${s.code || '…'} · ${s.players.size + 1} here · <kbd>Q</kbd> chat · <kbd>Z</kbd> lobby`
      if (this.badge.innerHTML !== badge) this.badge.innerHTML = badge
    }
    if (!this.panelOpen) return
    const html = this.html(v)
    if (!force && html === this.lastHtml) return
    const typed = this.root.querySelector<HTMLInputElement>('input[name="code"]')?.value
    const typedRecovery = this.clearRestoreInput ? undefined : this.root.querySelector<HTMLInputElement>('input[name="recovery"]')?.value
    this.clearRestoreInput = false
    // Keep keyboard focus on the same control across a re-render.
    const active = document.activeElement as HTMLElement | null
    const focusKey = active && active !== this.root && this.root.contains(active)
      ? active.id ? `#${active.id}` : active.dataset.online ? `[data-online="${active.dataset.online}"]${active.dataset.p ? `[data-p="${active.dataset.p}"]` : ''}` : ''
      : ''
    const shopRow = active?.closest<HTMLElement>('[data-shop-row]')?.id
    this.lastHtml = html
    this.root.innerHTML = html
    this.root.dataset.pane = this.shopOpen && !this.recovery ? 'shop' : ''
    this.root.setAttribute('aria-label', this.avatarDraft ? 'Customize avatar' : this.root.dataset.pane ? 'Town Shop' : 'Play online')
    const nextFocus = focusKey ? this.root.querySelector<HTMLElement>(focusKey) : null
    if (nextFocus && !nextFocus.matches(':disabled')) nextFocus.focus({preventScroll: true})
    else if (shopRow) this.root.querySelector<HTMLElement>(`#${shopRow}`)?.focus({preventScroll: true})
    const input = this.root.querySelector<HTMLInputElement>('input[name="code"]')
    if (input && typed !== undefined) input.value = typed
    const recovery = this.root.querySelector<HTMLInputElement>('input[name="recovery"]')
    if (recovery && typedRecovery !== undefined) recovery.value = typedRecovery
  }

  /** The recovery code, shown once in a box that stays until "Done, I saved it". */
  private recoveryHtml(head: string, code: string) {
    return `${head}<h2 id="bta-recovery-title">${this.restored ? 'Your new recovery code' : 'Your recovery code'}</h2>
      ${this.restored ? '<p>Your profile is on this device now. Your old code no longer works, and any other device using this profile was signed out.</p>' : '<p>Your online profile is ready.</p>'}
      <div class="bta-recovery" data-recovery tabindex="-1" role="group" aria-labelledby="bta-recovery-title">
        <code aria-label="Recovery code: ${esc(code.replace(/-/g, '').split('').join(' '))}">${esc(code)}</code>
        <p><strong>Write this down or keep it somewhere safe. It's shown only once. Anyone with it can move your profile.</strong></p>
        <p>Don't share it with anyone, not even friends. You only need it to move your profile to another device.</p>
      </div>
      ${button('recoveryDone', 'Done, I saved it')}</div>`
  }

  /** The optional profile panel on the start screen. */
  private profileHtml() {
    if (!this.profiles) return ''
    const busy = this.profileBusy, dis = busy ? ' disabled' : ''
    const note = busy ? `<p class="bta-profile-status" role="status">${esc(busy)}</p>`
      : this.profileNote ? `<p class="bta-note" role="status">${esc(this.profileNote)}</p>` : ''
    const has = this.profiles.has
    if (!has) {
      return `<section class="bta-profile" data-profile aria-labelledby="bta-profile-title"><h3 id="bta-profile-title">Online profile (optional)</h3>
        <p>A profile keeps your online time, distance, sessions and town rank. It has no name, email, age or location. You get a recovery code, shown only once, to move it to another device.</p>
        ${note}${button('profileCreate', 'Make an online profile', dis)}
        <form class="bta-join bta-restore" data-form="restore" autocomplete="off"><label for="bta-recovery-input">Restore with a recovery code</label>
          <div><input id="bta-recovery-input" name="recovery" type="text" autocomplete="off" inputmode="text" maxlength="24" spellcheck="false" autocapitalize="characters" placeholder="BCDF-GHJK-MNPQ-RSTV" aria-describedby="bta-recovery-help"${dis}>
          ${button('profileRestore', 'Restore', dis)}</div><small id="bta-recovery-help">Using a code moves the profile here and signs out the other device.</small></form></section>`
    }
    const v = this.profileView
    const stats = v ? `<p>Town rank: <strong data-rank>${esc(v.rank)}</strong></p>
      <dl class="bta-stats">
        <div><dt>Hours played</dt><dd>${esc((v.stats.playSeconds / 3600).toFixed(1))}</dd></div>
        <div><dt>Km travelled</dt><dd>${esc((v.stats.distanceM / 1000).toFixed(1))}</dd></div>
        <div><dt>Sessions</dt><dd>${esc(String(v.stats.sessions))}</dd></div>
        <div><dt>Lobbies hosted</dt><dd>${esc(String(v.stats.hosted))}</dd></div>
      </dl>` : ''
    const del = this.confirmDelete
      ? `<div class="bta-note" role="alert"><p><strong>This deletes your online progress for good.</strong> Your recovery code will stop working too.</p>
          ${button('profileDeleteYes', 'Yes, delete it for good', dis)}${button('profileKeep', 'Keep my profile', dis)}</div>`
      : button('profileDelete', 'Delete my online profile', dis)
    return `<section class="bta-profile" data-profile aria-labelledby="bta-profile-title"><h3 id="bta-profile-title">Your online profile</h3>
      ${stats}${note}<p class="bta-profile-small">Progress counts while you're in a lobby. No name, email, age or location is kept.</p>${del}</section>`
  }

  private storyHtml(story: StoryLinkView | undefined, host: boolean) {
    if (!story) return ''
    const heading = '<section class="bta-relay" data-story><h3>Crew stories</h3>'
    if (story.paused) return `${heading}<p>The crew run is paused because the host left.</p>${host
      ? button('storyRecover', 'Continue crew run without saving', ' data-story-recover') : ''}</section>`
    const run = story.snapshot
    if (!run) {
      if (!host) return ''
      const starts = DETOUR_STORY_TITLES.map((title, i) => button('storyStart', title, ` id="bta-story-start-${i}" data-story-start="${i}"`))
      return `${heading}<div>${starts.join('')}</div></section>`
    }
    const title = DETOUR_STORY_TITLES[run.j]
    const status = run.go ? ` · Mission ${run.mi + 1}` : ''
    const controls = host ? button('storyStop', 'Stop sharing story', ' data-story-stop')
      : story.lead ? `<p>Playing as ${story.lead === 'raul' ? 'Raul' : 'Samantha'}.</p>${button('storyRelease', 'Leave story seat', ' data-story-release')}`
        : run.seat.every(pid => pid === 0) ? `<div>${button('storySeat', 'Play as Raul', ' id="bta-story-seat-0" data-story-seat="0"')}${button('storySeat', 'Play as Samantha', ' id="bta-story-seat-1" data-story-seat="1"')}</div>`
          : '<p>The crew seats are filled. You can keep exploring town.</p>'
    return `${heading}<b>${esc(title)}${status}</b>${controls}</section>`
  }

  private avatarHtml(head: string, draft: AvatarOptions, wallet: WalletView | null) {
    const fields = avatarFields.map(([key, label]) => {
      const id = `bta-avatar-${key}`
      const options = avatarChoices[key].map((choice, index) => {
        const locked = key === 'outfit' && !ownsOutfit(wallet, index)
        return `<option value="${index}"${draft[key] === index ? ' selected' : ''}${locked ? ' disabled' : ''}>${esc(choice.label)}${locked ? ' (Town Shop)' : ''}</option>`
      }).join('')
      return `<label for="${id}">${label}<select id="${id}" data-avatar-field="${key}">${options}</select></label>`
    }).join('')
    return `${head}<section data-avatar-editor>
      <h2>Customize avatar</h2>
      <p>Choose your online free-roam look. Crew story roles wear their own outfits.</p>
      <div class="bta-avatar-layout">
        <div class="bta-avatar-preview" data-avatar-preview>${avatarPreview(draft)}</div>
        <div class="bta-avatar-fields">${fields}</div>
      </div>
      <div class="bta-row bta-avatar-actions">${button('avatarApply', 'Apply avatar', ' data-avatar-apply')}${button('avatarOriginal', 'Use original look')}${button('avatarCancel', 'Cancel')}</div>
    </section></div>`
  }

  private shopItem(item: ShopRow, v: MenuView, wallet: WalletView | null) {
    const id = `bta-shop-${item.kind}-${item.preset}`
    const earnable = 'sku' in item
    const owned = !earnable || !!wallet?.owned.includes(item.sku)
    const liveTheme = !!v.session?.open && item.kind === 'theme'
    const selected = item.kind === 'outfit' ? (decodeAvatar(v.avatarId)?.outfit ?? 0) === item.preset
      : liveTheme ? v.lobbyTheme === item.preset
      : item.kind !== 'theme' && v.cosmeticSelection[item.kind] === item.preset
    const status = selected ? (liveTheme ? 'Current lobby theme' : 'Equipped')
      : owned ? (earnable ? 'Owned' : 'Included') : ''
    const price = earnable && !owned ? `${item.cost} ${currencies[item.currency][item.cost === 1 ? 'one' : 'many']}` : ''
    const busy = !!v.shopBusy
    let control = ''
    if (earnable && !owned) {
      const disabled = busy || !wallet || wallet[item.currency] < item.cost
      control = button('cosmeticBuy', 'Buy', ` id="${id}-action" aria-label="Buy ${esc(item.name)}" data-shop-buy="${item.sku}"${disabled ? ' disabled' : ''}`)
    } else if (!selected && item.kind === 'outfit') {
      control = button('cosmeticEquip', 'Wear', ` id="${id}-action" aria-label="Wear ${esc(item.name)}" data-shop-equip="outfit" data-preset="${item.preset}"${busy ? ' disabled' : ''}`)
    } else if (!selected && v.session?.open && (!earnable || v.session.profile) && (item.kind !== 'theme' || v.session.isHost)) {
      const verb = item.kind === 'theme' ? 'Apply' : 'Equip'
      control = button('cosmeticEquip', verb, ` id="${id}-action" aria-label="${verb} ${esc(item.name)}" data-shop-equip="${item.kind}" data-preset="${item.preset}"${busy ? ' disabled' : ''}`)
    }
    return `<li id="${id}" data-shop-row tabindex="-1">${shopSample(item)}<span><strong>${esc(item.name)}</strong>
      ${status ? `<small class="bta-shop-owned">${status}</small>` : ''}${price ? `<small>${price}</small>` : ''}</span>${control}</li>`
  }

  private shopHtml(head: string, v: MenuView) {
    const signedIn = !!this.profiles?.has
    const wallet = signedIn ? v.wallet : null
    const balances = (['tickets', 'stamps'] as const).map(currency =>
      `<div><dt>${currencies[currency].many}</dt><dd data-shop-balance="${currency}">${wallet?.[currency] ?? '—'}</dd></div>`,
    ).join('')
    const groups = shopGroups.map(({kind, heading, name}) => {
      const items: ShopRow[] = [{kind, name, preset: 0}, ...(kind === 'outfit' ? outfitCatalog : customizationCatalog.filter(item => item.kind === kind))]
      return `<section class="bta-shop-group"><h3>${heading}</h3>${kind === 'theme' && !v.session?.isHost
        ? '<p class="bta-profile-small">The host can apply an owned theme to the lobby.</p>' : ''}
        <ul>${items.map(item => this.shopItem(item, v, wallet)).join('')}</ul></section>`
    }).join('')
    const status = v.shopBusy || (signedIn ? v.shopNotice : '')
    const equipHint = !v.session?.open ? 'Join a lobby to equip styles.'
      : !v.session.profile && signedIn ? 'Rejoin with your online profile to equip earned styles.' : ''
    return `${head}<section data-shop>
      <div class="bta-shop-heading"><h2>Town Shop</h2>${button('shopClose', v.session?.open ? 'Back to lobby' : 'Back to online', ' id="bta-shop-back"')}</div>
      <dl class="bta-stats bta-shop-balances">${balances}</dl>
      <p class="bta-profile-small">Earn 5 Town Tickets per active online minute and 1 Trail Stamp every 5 active minutes, up to 3 hours a day.</p>
      ${signedIn ? '' : '<p data-shop-signin>Make an online profile from Play online before joining to earn and spend currency.</p>'}
      ${equipHint ? `<p class="bta-profile-small">${equipHint}</p>` : ''}
      ${status ? `<p class="bta-note" data-shop-status role="status">${esc(status)}</p>` : ''}
      <section class="bta-shop-real"><div>
        <button type="button" class="bta-btn" aria-describedby="bta-shop-real-note" disabled>Real-money store</button><strong>Disabled</strong>
      </div><p id="bta-shop-real-note">A parent or guardian can set this up later.</p></section>
      ${groups}</section></div>`
  }

  private html(v: MenuView) {
    const s = v.session
    const theme = s?.open ? lobbyThemes[v.lobbyTheme] ?? lobbyThemes[0] : null
    const themeAttrs = theme ? ` data-lobby-theme="${lobbyThemes[v.lobbyTheme] ? v.lobbyTheme : 0}"
      style="--bta-lobby-accent:${theme.accent};--bta-lobby-surface:${theme.surface};--bta-lobby-highlight:${theme.highlight}"` : ''
    const head = `<div class="bta-online-card"${themeAttrs}><div class="bta-kicker">Play online</div>`
    if (this.recovery) return this.recoveryHtml(head, this.recovery)
    if (this.avatarDraft) return this.avatarHtml(head, this.avatarDraft, this.profiles?.has ? v.wallet : null)
    if (this.shopOpen) return this.shopHtml(head, v)
    if (v.busy) return `${head}<h2>${esc(v.busy)}</h2><p>Hang tight…</p>${button('back', 'Cancel')}</div>`
    if (!s || !s.open && s.status === 'closed') {
      const ended = v.ended ? `<p class="bta-note" role="alert">${esc(v.ended)}</p>` : ''
      return `${head}<h2>Ride around Bentonville together</h2>${ended}
        <p>Host a lobby and share its code with friends, or join a friend's lobby with their code.</p>
        ${button('host', 'Host a lobby')}${avatarButton}${shopButton}
        <form class="bta-join" autocomplete="off"><label for="bta-code">Join with a code</label>
          <div><input id="bta-code" name="code" inputmode="text" maxlength="9" spellcheck="false" autocapitalize="characters" placeholder="BH7K2M" value="${esc(this.prefill)}" aria-describedby="bta-code-help">
          ${button('join', 'Join')}</div><small id="bta-code-help" data-help></small></form>
        <ul class="bta-safety"><li>Chat is quick messages only. No typing, no voice.</li><li>Everyone gets a made-up name like “Teal Heron 42”.</li><li>You can mute or report anyone. Hosts can remove players.</li></ul>
        ${this.profileHtml()}
        ${button('close', v.inGame ? 'Back to the game' : 'Back')}</div>`
    }
    if (!s.open) return `${head}<h2>Reconnecting…</h2><p>Lost the connection for a moment. Trying again.</p>${button('leave', 'Leave lobby')}</div>`
    const host = s.isHost
    const rows = [{p: s.you, name: s.youName}, ...[...s.players.values()].map(p => ({p: p.p, name: p.name}))].map(({p, name}) => {
      const you = p === s.you, muted = s.muted.has(p)
      const tags = `${p === s.host ? '<em>Host</em>' : ''}${you ? '<em>You</em>' : ''}${muted ? '<em>Muted</em>' : ''}`
      const controls = you ? '' : `${button('mute', muted ? 'Unmute' : 'Mute', ` data-p="${p}"`)}${button('report', 'Report', ` data-p="${p}"`)}${host ? button('kick', 'Remove', ` data-p="${p}"`) + button('block', 'Block', ` data-p="${p}"`) : ''}`
      const reasons = this.reportFor === p ? `<div class="bta-reasons" role="group" aria-label="Why are you reporting ${esc(name)}?"><span>Why?</span>${REPORT_REASONS.map((r, i) => button('reason', REPORT_LABELS[r], ` data-r="${i}"`)).join('')}</div>` : ''
      return `<li data-player="${p}"><span class="bta-name">${esc(name)}</span>${tags}<span class="bta-row-tools">${controls}</span>${reasons}</li>`
    }).join('')
    const relay = v.board ? `<div class="bta-relay"><b>Lantern Relay · second seat</b><p>Match cue ${Math.min(v.board.index + 1, v.board.symbols.length)} of ${v.board.symbols.length}.</p><div>${v.board.symbols.map((sym, i) => `<button type="button" class="bta-btn${i < v.board!.index ? ' done' : i === v.board!.index ? ' next' : ''}" data-online="relay" data-symbol="${sym}" aria-label="${sym}">${symbolIcons[sym]} ${sym}</button>`).join('')}</div></div>`
      : v.hostRelay ? '<p class="bta-note">Lantern Relay: your crew partner can match cues from their lobby screen.</p>' : ''
    const copied = this.copied ? `<small role="status">${this.copied === 'copyCode' ? 'Code copied!' : 'Link copied!'}</small>` : ''
    return `${head}<h2>Lobby <span class="bta-code" data-code>${esc(s.code)}</span></h2>
      <p>Share this code or link with friends you know. ${s.locked ? '<strong>Locked: nobody new can join.</strong>' : ''}</p>
      ${s.profile ? '<p class="bta-profile-small" data-profile-on>Your online profile is counting your progress.</p>' : ''}
      <div class="bta-row">${button('copyCode', 'Copy code')}${button('copyLink', 'Copy link')}${host ? button('lock', s.locked ? 'Unlock lobby' : 'Lock lobby') : ''}${copied}</div>
      <div class="bta-row">${avatarButton}${shopButton}</div>
      <h3>Players (${s.players.size + 1}/${s.max})</h3><ul class="bta-players">${rows}</ul>
      ${relay}
      ${this.storyHtml(v.story, host)}
      ${v.storyNotice ? `<p class="bta-note" data-story-notice role="status">${esc(v.storyNotice)}</p>` : ''}
      <div class="bta-row">${button('play', v.started ? 'Back to the game' : 'Start playing')}${v.started && s.players.size && !host ? button('meet', 'Meet up with host') : ''}${button('leave', 'Leave lobby')}</div>
      <small class="bta-foot">Quick chat: press <kbd>Q</kbd> in game. Lobby: press <kbd>Z</kbd>.</small></div>`
  }

  /** Shows a quick-chat line for a few seconds. */
  chatLine(name: string, text: string) {
    const line = document.createElement('p')
    const who = document.createElement('b')
    who.textContent = name
    line.append(who, document.createTextNode(` ${text}`))
    this.feed.appendChild(line)
    while (this.feed.children.length > 4) this.feed.firstElementChild!.remove()
    setTimeout(() => line.remove(), 7000)
  }

  dispose() { this.root.remove(); this.feed.remove(); this.badge.remove(); this.wheel.remove() }
}
