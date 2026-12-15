/** Online runtime, loaded on demand (dynamic import) the first time a player opens the
 * online menu, so single-player never downloads or runs any of this. */
import type * as T from 'three'
import type {Models} from '../entities/models'
import {avatarAppearance, avatarOutfit, freeAvatar, isAvatarId, isShopOutfit, withAvatarOutfit} from '../entities/avatars'
import {shopItemBySku, getCosmetic, outfitByPreset, isCosmeticPreset, vehiclePaints, type CosmeticKind, type WalletView} from '../core/customization'
import {CoopHeist, type PartnerBoardView} from '../systems/coop'
import type {GameBridge, OnlineRuntime} from './bridge'
import {ONLINE_URL} from './config'
import {readAvatarSelection, writeAvatarSelection} from './avatarSelection'
import {WebSocketCoopTransport, boardKey} from './coopTransport'
import {OnlineMenu, endedMessage} from './menu'
import {ProfileClient} from './profile'
import {REPLICA_ROOM_ORIGIN, replicaRoom} from './mapIdentity'
import {AMBIENT_HZ, ANIMS, LEADS, QUICK_CHAT, WORLD_SYNC_SECONDS, POLICE_FORMS, vehicleKindsForMap, type AmbientSnapshot, type CoopSymbol, type PlayerFields, type ServerMessage, type StyleFailure} from './protocol'
import {RemoteView} from './remoteView'
import {AmbientPuppets, collectAmbient, type Puppet} from './ambient'
import {AmbientView} from './ambientView'
import {OnlineSession, createLobby, sessionId, wsUrl} from './session'
import {StoryLink, type MissionAct} from './storyLink'
import {fromTheftWire, theftKey, theftWireKey, toTheftWire, type TheftRecord, type TheftTarget} from './theft'

// The host re-sends the shared clock every WORLD_SYNC_SECONDS (30 s). Guests keep running their
// own clock between syncs (weather.update advances weather.hour every frame, at the same rate as
// the host because the regional-weather flag is shared), and setWorld only snaps when they have
// drifted, so 30 s is plenty and lets an idle lobby's Durable Object hibernate. The host also
// sends at once when someone joins or the regional switch flips, so nobody waits 30 s for it.
const BOARD_SYNC_SECONDS = 1
const THEFT_TIMEOUT_MS = 2500
const GENERATION_RANGE = 2 ** 20
type PendingTheft = {request: number; key: string; finish(accepted: boolean): void; timer: ReturnType<typeof setTimeout>}
type TheftPaint = {kind: number; paint?: number; police: boolean; airframeId?: number; inSeat: boolean; expires: number}
const styleErrors: Record<StyleFailure, string> = {
  host: 'Only the lobby host can change the theme.',
  profile: 'Rejoin with your online profile to use an earned style.',
  owned: 'Your online profile does not own that style.',
  busy: 'Give the lobby a moment before applying another style.',
  unavailable: 'Styles are temporarily unavailable. Try again in a moment.',
}

class Runtime implements OnlineRuntime {
  private session: OnlineSession | null = null
  private menu: OnlineMenu
  private view = new RemoteView()
  private ambientView = new AmbientView()
  private puppets = new AmbientPuppets(this.ambientView.release)
  private ambientClock = 0
  private theftEnabled = false
  private theftRequest = 0
  private pendingTheft: PendingTheft | null = null
  private readonly taken = new Map<string, TheftTarget & {owner: number}>()
  private readonly theftPaint = new Map<number, TheftPaint>()
  // Placement counters are local to a world instance. A host reload or handoff gets a new range.
  private readonly generationStart = crypto.getRandomValues(new Uint32Array(1))[0] * GENERATION_RANGE
  private readonly ambientGeneration = (raw: number) => this.generationStart + (raw % GENERATION_RANGE)
  private ambientOff = false
  /** Last snapshot this host sent (read by the browser verifiers through __online.state()). */
  private lastAmbient: AmbientSnapshot | null = null
  private readonly centers: {x: number; z: number}[] = []
  private readonly ground = (x: number, z: number) => this.game.ground(x, z)
  private transport: WebSocketCoopTransport | null = null
  private heist: CoopHeist | null = null
  private storyLink: StoryLink | null = null
  private storyNotice = ''
  private startingStory = false
  private busy = ''
  private ended = ''
  private worldClock = 0
  private boardClock = 0
  private lastBoard = ''
  private guestBoard: PartnerBoardView = null
  private hostRelay = false
  private menuClock = 0
  private local: PlayerFields = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 0, l: 0, av: 0}
  private sid = sessionId(safeStorage())
  private avatarId = readAvatarSelection(safeStorage())
  private wallet: WalletView | null = null
  private shopBusy = ''
  private shopNotice = ''
  /** Anonymous profile: the token is only ever sent to ONLINE_URL. */
  private profiles = new ProfileClient(ONLINE_URL)
  private worldPlayers = 0
  private worldRegional: boolean | null = null

  constructor(private readonly game: GameBridge) {
    this.menu = new OnlineMenu({
      host: () => void this.host(),
      join: code => this.join(code),
      leave: () => this.leave(),
      play: () => { if (this.game.started()) this.game.resume(); else this.game.play() },
      resume: () => { if (this.game.started()) this.game.resume() },
      meetUp: () => this.meetUp(),
      chat: id => this.chat(id),
      relay: symbol => this.relay(symbol),
      storyStart: (index, recover) => void this.startStory(index, recover),
      storySeat: lead => this.claimStory(lead),
      storyRelease: () => this.storyLink?.release(),
      storyStop: () => this.storyLink?.stopSharing(),
      avatar: id => this.selectAvatar(id),
      openShop: () => void this.refreshWallet(),
      cosmeticBuy: sku => void this.refreshWallet(sku),
      cosmeticEquip: (kind, preset) => this.equipCosmetic(kind, preset),
    }, () => ({
      session: this.session, busy: this.busy, ended: this.ended, started: this.game.started(), inGame: this.game.started(),
      board: this.guestBoard && this.session && !this.session.isHost ? {symbols: this.guestBoard.symbols as CoopSymbol[], index: this.guestBoard.index, seconds: this.guestBoard.assistantSeconds} : null,
      hostRelay: this.hostRelay,
      story: this.storyLink?.view(),
      storyNotice: this.storyNotice,
      avatarId: this.avatarId,
      wallet: this.wallet, shopBusy: this.shopBusy, shopNotice: this.shopNotice,
      cosmeticSelection: this.cosmeticSelection(), lobbyTheme: this.session?.theme ?? 0,
    }), this.profiles)
    window.addEventListener('keydown', e => this.key(e), true)
    Object.assign(window, {__online: {state: () => this.debug(), chat: (id: number) => this.chat(id), refreshProfile: () => this.menu.refreshProfile()}})
  }

  get connected() { return !!this.session?.open }
  get inLobbySession() { return this.session !== null }

  open(code = '') {
    this.storyNotice = ''
    this.game.releasePointer()
    this.menu.open(code)
  }

  private async host() {
    if (this.session || this.busy) return
    this.busy = 'Making your lobby…'
    this.ended = ''
    this.menu.render(true)
    try {
      const map = this.game.map?.()
      const code = await createLobby(ONLINE_URL, fetch, undefined, map)
      // Cancelled while waiting for the server.
      if (!this.busy || this.session) return
      if (map !== this.game.map?.()) throw new Error('map')
      this.connect(code)
    } catch (error) {
      this.busy = ''
      const reason = error instanceof Error ? error.message : ''
      this.ended = endedMessage(['busy', 'off', 'create-rate', 'map'].includes(reason) ? reason : 'unreachable')
      this.menu.render(true)
    }
  }

  private join(code: string) {
    if (this.session) return
    this.ended = ''
    this.connect(code)
  }

  private connect(code: string) {
    this.busy = 'Joining the lobby…'
    this.menu.render(true)
    const session = new OnlineSession(wsUrl(ONLINE_URL, code), this.sid, {
      changed: () => this.menu.render(),
      chat: line => this.menu.chatLine(line.self ? 'You' : line.name, line.text),
      status: (status, error) => {
        if (status !== 'open') {
          this.theftEnabled = false
          this.finishTheft(false)
        }
        if (status === 'open') this.busy = ''
        if (status === 'closed') this.finish(error ?? 'left')
      },
      world: w => { if (this.session && !this.session.isHost) this.game.setWorld(w.h, w.rw === 1) },
      coop: (_from, m) => this.transport?.deliver(m),
      story: m => this.storyLink?.deliver(m),
      theft: message => this.receiveTheft(message),
      ambient: snapshot => { if (this.session && !this.session.isHost) this.puppets.apply(snapshot, performance.now() / 1000) },
      style: (pid, kind, preset, failure) => this.styleChanged(pid, kind, preset, failure),
      welcomed: () => {
        this.storyLink?.welcomed(); this.applyAvatar(); this.applyCosmetics()
        if (!this.wallet && isShopOutfit(avatarOutfit(this.avatarId)) && this.profiles.has) void this.refreshWallet()
      },
      joined: () => this.storyLink?.joined(),
      left: (pid, pose) => { this.theftPaint.delete(pid); this.storyLink?.left(pid, pose) },
    }, {map: this.game.map?.(), vehicleTheft: !!this.game.theft, profileToken: () => this.profiles.token()})
    this.session = session
    this.worldPlayers = 0
    this.worldRegional = null
    this.transport = new WebSocketCoopTransport(m => session.sendCoop(m))
    this.heist = new CoopHeist({enabled: true, partner: {next: () => null}, transport: this.transport})
    if (this.game.story) this.storyLink = new StoryLink(session, this.game.story, () => { session.sendState(this.readPose()) }, () => this.menu.render())
    session.start()
  }

  private finish(reason: string) {
    this.busy = ''
    this.ended = endedMessage(reason)
    this.session = null
    this.storyLink?.close()
    this.storyLink = null
    this.game.avatar?.(null)
    this.game.cosmetics?.(null, 0)
    this.transport?.close()
    this.transport = this.heist = null
    this.guestBoard = null
    this.hostRelay = false
    this.lastBoard = ''
    this.view.sync(new Map())
    this.puppets.clear()
    this.theftEnabled = false
    this.finishTheft(false)
    this.taken.clear()
    this.theftPaint.clear()
    this.game.theft?.cleared?.()
    this.suppressAmbient(false)
    this.menu.toggleWheel(false)
    if (this.ended && !this.menu.panelOpen) { this.game.toast(this.ended); this.game.releasePointer(); this.menu.open() }
    else if (this.menu.panelOpen) this.menu.refreshProfile()
    this.menu.render(true)
  }

  private leave() {
    const s = this.session
    if (!s) { this.busy = ''; this.menu.render(true); return }
    s.leave()
  }

  private async meetUp() {
    const s = this.session
    if (!s) return
    const host = s.players.get(s.host)
    const target = host && !host.b ? host : [...s.players.values()].find(peer => !peer.b)
    if (!target && s.players.size) { this.game.toast('Meet up outside after the other players leave their rooms.'); return }
    try {
      if (target) await this.game.teleport(target.pose.x + 2, target.pose.z + 2)
      if (this.session === s && this.game.started()) this.game.resume()
    } catch { this.game.toast('Could not reach that meet-up point. Try again nearby.') }
  }

  private chat(id: number) {
    const s = this.session
    if (!s || !s.chat(id)) { if (s) this.game.toast('Quick chat is cooling down'); return false }
    return true
  }

  private relay(symbol: CoopSymbol) {
    if (!this.heist || !this.session || this.session.isHost) return
    this.heist.session.sendIntent('me', {type: 'symbol', symbol})
  }

  /** A Town Shop outfit is worn only while the loaded wallet shows it owned (the server checks too). */
  private effectiveAvatar() {
    const outfit = avatarOutfit(this.avatarId), item = outfitByPreset(outfit)
    return !isShopOutfit(outfit) || (item && this.profiles.has && this.wallet?.owned.includes(item.sku)) ? this.avatarId : freeAvatar(this.avatarId)
  }

  private applyAvatar() { this.game.avatar?.(avatarAppearance(this.effectiveAvatar())) }

  private syncAvatar() {
    if (!this.session?.open) return
    this.applyAvatar()
    this.session.sendState(this.readPose())
  }

  private selectAvatar(id: number) {
    if (!isAvatarId(id)) return
    writeAvatarSelection(safeStorage(), id)
    if (id === this.avatarId) return
    this.avatarId = id
    this.syncAvatar()
  }

  private cosmeticSelection() {
    const s = this.session
    return {theme: s?.theme ?? 0, paint: s?.paint ?? 0, decal: s?.decal ?? 0}
  }

  private applyCosmetics() {
    const {paint, decal} = this.cosmeticSelection()
    this.game.cosmetics?.(vehiclePaints[paint]?.color ?? null, decal)
  }

  private styleChanged(pid: number, kind: CosmeticKind, preset: number, failure?: StyleFailure) {
    if (pid !== this.session?.you) return
    if (failure) this.shopNotice = styleErrors[failure]
    else {
      if (kind !== 'theme') this.applyCosmetics()
      const item = getCosmetic(kind, preset)
      this.shopNotice = item ? `${item.name} applied.` : 'Original style restored.'
    }
  }

  private wearOutfit(preset: number) {
    const item = outfitByPreset(preset)
    if (preset !== 0 && !item) return false
    if (item && !this.wallet?.owned.includes(item.sku)) { this.shopNotice = styleErrors.owned; return false }
    const id = withAvatarOutfit(this.avatarId, preset)
    if (id === null) return false
    this.selectAvatar(id)
    this.shopNotice = item ? `${item.name} outfit applied.` : 'Original outfit restored.'
    return true
  }

  private equipCosmetic(kind: CosmeticKind | 'outfit', preset: number) {
    if (kind === 'outfit') return this.wearOutfit(preset)
    const s = this.session, item = getCosmetic(kind, preset)
    if (!isCosmeticPreset(kind, preset)) return false
    if (!s?.open) this.shopNotice = 'Join a lobby to apply a style.'
    else if (kind === 'theme' && !s.isHost) this.shopNotice = styleErrors.host
    else if (item && !s.profile) this.shopNotice = styleErrors.profile
    else if (item && !this.wallet?.owned.includes(item.sku)) this.shopNotice = styleErrors.owned
    else if (s.sendStyle(kind, preset)) { this.shopNotice = 'Applying style…'; return true }
    else this.shopNotice = styleErrors.unavailable
    return false
  }

  private async refreshWallet(sku?: number) {
    if (this.shopBusy) return
    const item = shopItemBySku(sku)
    if (sku !== undefined && !item) return
    const token = this.profiles.token()
    if (!token) {
      this.wallet = null
      this.shopNotice = 'Create an online profile to earn tickets and stamps.'
      this.menu.render()
      return
    }
    this.shopBusy = item ? 'Getting your item…' : 'Reading your wallet…'
    this.shopNotice = ''
    this.menu.render()
    try {
      const result = item ? await this.profiles.purchase(item.sku) : await this.profiles.wallet()
      if (token !== this.profiles.token()) {
        this.wallet = null
        this.shopNotice = 'Open the shop again with your current online profile.'
        return
      }
      if (result.ok) {
        this.wallet = result.wallet
        this.syncAvatar()
        if (item) this.shopNotice = `${item.name} is yours.`
      } else this.shopNotice = result.message
    } catch { this.shopNotice = 'The shop is temporarily unavailable. Try again in a moment.' }
    finally { this.shopBusy = ''; this.menu.render() }
  }

  private async startStory(index: number, recover = false) {
    if (this.startingStory) return
    if (this.game.story?.available?.() === false) {
      this.showStoryNotice('Finish your current activity before starting a crew story.')
      return
    }
    this.startingStory = true
    const link = this.storyLink
    try {
      const started = await link?.start(index, recover)
      if (this.storyLink !== link) return
      if (!started) {
        this.showStoryNotice('The crew story could not open. Try again from the lobby.')
        return
      }
      this.menu.close()
      if (this.game.started()) this.game.resume()
    } catch { if (this.storyLink === link) this.showStoryNotice('The crew story could not open. Try again from the lobby.') }
    finally { this.startingStory = false }
  }

  private claimStory(lead: number) {
    if (this.game.story?.available?.() === false) {
      this.showStoryNotice('Finish your current activity before taking a crew seat.')
      return
    }
    if (!this.storyLink?.claim(lead)) { this.showStoryNotice('That crew seat is no longer available.'); return }
    this.menu.close()
    if (this.game.started()) this.game.resume()
    else this.game.play()
  }

  private showStoryNotice(text: string) {
    this.storyNotice = text
    this.menu.render()
  }

  storyAction(action: MissionAct, step: number, choice?: number) {
    return this.storyLink?.act(action, step, choice) ?? false
  }

  private key(e: KeyboardEvent) {
    if (e.code === 'Escape' && (this.menu.cancelAvatar() || this.menu.cancelShop())) {
      e.preventDefault(); e.stopImmediatePropagation()
      return
    }
    if (!this.session || (e.target as Element | null)?.closest?.('input, select, textarea')) return
    const inGame = this.game.playing()
    if (this.menu.wheelOpen) {
      const digit = /^Digit([1-9])$/.exec(e.code)
      if (digit && Number(digit[1]) <= QUICK_CHAT.length) { this.chat(Number(digit[1]) - 1); this.menu.toggleWheel(false) }
      else if (e.code === 'KeyQ' || e.code === 'Escape') this.menu.toggleWheel(false)
      else return
      e.preventDefault(); e.stopImmediatePropagation()
      return
    }
    if (this.menu.panelOpen && e.code === 'Escape') {
      this.menu.close(); if (this.game.started()) this.game.resume()
      e.preventDefault(); e.stopImmediatePropagation(); return
    }
    if (!inGame || this.menu.panelOpen) return
    // The wheel is keyboard-driven (number keys), so mouse look stays locked.
    if (e.code === 'KeyQ') this.menu.toggleWheel(true)
    else if (e.code === 'KeyZ') this.open()
    else return
    e.preventDefault(); e.stopImmediatePropagation()
  }

  claimTheft(target: TheftTarget) {
    const s = this.session
    if (!s || !s.map) return Promise.resolve(true)
    if (!s.open || !this.theftEnabled) {
      this.game.toast('Shared vehicle theft is unavailable in this lobby.')
      return Promise.resolve(false)
    }
    if (this.pendingTheft || this.game.pose().room) return Promise.resolve(false)
    const wire = toTheftWire(target, vehicleKindsForMap(s.map))
    if (s.isHost && wire[0] <= 1) wire[2] = this.ambientGeneration(wire[2])
    const key = theftWireKey(wire)
    if (wire[3] < 1 || this.taken.has(key)) return Promise.resolve(false)
    const request = this.theftRequest = this.theftRequest % (2 ** 31 - 1) + 1
    s.sendState(this.readPose())
    return new Promise<boolean>(finish => {
      const timer = setTimeout(() => {
        this.finishTheft(false)
        this.game.toast('The lobby did not confirm the vehicle.')
      }, THEFT_TIMEOUT_MS)
      this.pendingTheft = {request, key, finish, timer}
      if (!s.sendTheft(request, wire)) this.finishTheft(false)
    })
  }

  restoreTheftSources() {
    for (const target of this.taken.values()) {
      if (target.source.type !== 'traffic' && target.source.type !== 'police') this.game.theft?.removed(target)
    }
  }

  private finishTheft(accepted: boolean) {
    if (!this.pendingTheft) return
    const {finish, timer} = this.pendingTheft
    this.pendingTheft = null
    clearTimeout(timer)
    finish(accepted)
  }

  private rememberTheft(claim: TheftRecord, mine: boolean, live = false) {
    const s = this.session
    if (!s) return false
    const target = fromTheftWire(claim.target, vehicleKindsForMap(s.map))
    const key = theftKey(target.source)
    if (this.taken.has(key)) return false
    this.taken.set(key, {...target, source: {...target.source}, owner: claim.owner})
    const {type, id, generation = 0} = target.source
    const dynamic = type === 'traffic' || type === 'police'
    if (dynamic) this.puppets.removeVehicle(type === 'traffic' ? 'car' : 'police', id, generation)
    if (!mine && (!dynamic || (s.isHost && generation >= this.generationStart && generation < this.generationStart + GENERATION_RANGE))) {
      if (dynamic) target.source.generation = generation - this.generationStart
      this.game.theft?.removed(target)
    }
    if (!mine && live) this.theftPaint.set(claim.owner, {
      kind: claim.target[3], paint: target.paint, police: type === 'police',
      ...(type === 'aircraft' ? {airframeId: id} : {}), inSeat: false, expires: performance.now() + 3000,
    })
    return true
  }

  private receiveTheft(message: Extract<ServerMessage, {t: 'theft-result' | 'theft-claims' | 'theft-status'}>) {
    switch (message.t) {
      case 'theft-status':
        this.theftEnabled = message.enabled
        if (!message.enabled) this.finishTheft(false)
        return
      case 'theft-claims':
        for (const claim of message.claims) this.rememberTheft(claim, false, message.live === 1)
        return
      case 'theft-result': {
        const pending = this.pendingTheft
        const matches = pending?.request === message.request
        const owns = matches && !!message.claim && message.claim.owner === this.session?.you &&
          theftWireKey(message.claim.target) === pending.key
        const accepted = !!message.claim && this.rememberTheft(message.claim, owns)
        if (matches) {
          this.finishTheft(owns && accepted)
          if (!owns) this.game.toast('That vehicle is no longer available.')
        }
      }
    }
  }

  private candidate(puppet: Puppet): TheftTarget | null {
    if (puppet.group === 'ped') return null
    const police = puppet.group === 'police'
    const kind = police ? POLICE_FORMS[puppet.form] : vehicleKindsForMap(this.session?.map)[puppet.form]
    if (!kind || kind === 'foot') return null
    const {x, y, z, r} = puppet.pose
    return {
      source: {type: police ? 'police' : 'traffic', id: puppet.id, generation: puppet.generation},
      kind, x, y: puppet.sceneHeight ? y : this.ground(x, z), z, yaw: r, paint: puppet.paint,
      speed: puppet.speed, occupied: true,
    }
  }

  nearbyTheft(x: number, z: number, range: number, accept?: (target: TheftTarget) => boolean) {
    const s = this.session
    if (!s?.open || s.isHost || !this.theftEnabled || !this.puppets.fresh(performance.now() / 1000) || this.local.b) return null
    let nearest: TheftTarget | null = null
    let best = range * range
    for (const group of [this.puppets.cars, this.puppets.police]) for (const puppet of group) {
      const dx = x - puppet.pose.x, dz = z - puppet.pose.z
      const distance = dx * dx + dz * dz
      if (distance > best) continue
      const target = this.candidate(puppet)
      if (!target || (accept && !accept(target))) continue
      best = distance
      nearest = target
    }
    return nearest
  }

  private readonly remoteTheftStyle = (pid: number, kind: number) => {
    const style = this.theftPaint.get(pid)
    if (!style) return undefined
    if (kind === style.kind) { style.inSeat = true; return style }
    if (style.inSeat || performance.now() > style.expires) this.theftPaint.delete(pid)
    return undefined
  }

  private readPose() {
    const p = this.game.pose()
    const l = this.local
    const map = this.session?.map
    l.b = map && p.room ? replicaRoom(p.room.door, p.room.index) : 0
    const offset = l.b ? REPLICA_ROOM_ORIGIN : 0
    l.x = p.x - offset; l.y = p.y; l.z = p.z - offset; l.r = p.yaw
    const kinds = vehicleKindsForMap(map)
    // Until the lobby shares the optional newer catalog, use wire looks accepted by all v5 peers.
    const look = this.theftEnabled ? p.vehicle
      : p.vehicle === 'Scooter' ? 'Bike' : p.vehicle === 'Pickup' || p.vehicle === 'Bus' ? 'Wagon' : p.vehicle
    l.k = Math.max(0, kinds.indexOf(look as typeof kinds[number]))
    if (p.vehicle && !l.k) l.k = 1
    l.a = Math.max(0, ANIMS.indexOf(p.anim))
    l.l = Math.max(0, LEADS.indexOf(p.lead as typeof LEADS[number]))
    l.av = l.l < 2 ? this.effectiveAvatar() : 0
    return l
  }

  tick(dt: number) {
    const s = this.session
    if (!s) return
    s.update(dt, this.readPose())
    this.ambient(dt, s)
    if (s.open) {
      this.crew(dt, s)
      this.storyLink?.tick(dt)
    }
    this.menuClock += dt
    if (this.menuClock >= .5) { this.menuClock = 0; this.menu.render() }
  }

  private suppressAmbient(on: boolean) {
    if (this.ambientOff === on) return
    this.ambientOff = on
    this.game.ambient?.suppress(on)
  }

  /** Host: shares nearby traffic, police and pedestrians. Guest: moves the puppets and, while the
   * host's feed is fresh, stops their own traffic and pedestrians so nothing appears twice. */
  private ambient(dt: number, s: OnlineSession) {
    const bridge = this.game.ambient
    if (!bridge) return
    if (s.isHost) {
      this.puppets.clear()
      this.suppressAmbient(false)
      this.ambientClock += dt
      if (this.ambientClock < 1 / AMBIENT_HZ) return
      this.ambientClock = Math.min(this.ambientClock - 1 / AMBIENT_HZ, 1 / AMBIENT_HZ)
      // Alone, in a room or in a menu there is nothing to share (guests fall back to local traffic).
      if (!s.open || !s.players.size || this.local.b || !this.game.playing()) return
      const centers = this.centers
      centers.length = 0
      centers.push(this.local)
      for (const p of s.players.values()) if (!p.b) centers.push(p.pose)
      s.sendAmbient(n => (this.lastAmbient = collectAmbient(bridge.source, centers, n, undefined, this.theftEnabled ? this.ambientGeneration : undefined)))
      return
    }
    const now = performance.now() / 1000
    this.puppets.update(now, dt)
    this.suppressAmbient(s.open && this.puppets.fresh(now))
    if (!this.puppets.fresh(now) && this.puppets.size) this.puppets.clear()
  }

  /** Shared world for guests and the online Lantern Relay crew seat. */
  private crew(dt: number, s: OnlineSession) {
    const heist = this.heist, transport = this.transport
    if (!heist || !transport) return
    if (s.isHost) {
      this.worldClock += dt
      const w = this.game.world()
      const joined = s.players.size > this.worldPlayers
      this.worldPlayers = s.players.size
      if (this.worldClock >= WORLD_SYNC_SECONDS || joined || w.regional !== this.worldRegional) {
        this.worldClock = 0
        this.worldRegional = w.regional
        s.sendWorld(w.hour, w.regional)
      }
      // The host runs the relay rules; partner intents arrive through the WebSocket transport.
      const ctx = this.game.coop()
      this.hostRelay = !!ctx.board
      if (s.players.size) ctx.result(heist.update(dt, ctx.board, ctx.target, ctx.actor))
      const wire = boardKey(ctx.board)
      this.boardClock += dt
      if (wire !== this.lastBoard || (ctx.board && this.boardClock >= BOARD_SYNC_SECONDS)) {
        this.lastBoard = wire
        this.boardClock = 0
        heist.session.sendSnapshot('host', {board: ctx.board})
      }
      this.guestBoard = null
    } else {
      this.hostRelay = false
      this.worldClock = WORLD_SYNC_SECONDS
      this.worldPlayers = 0
      this.worldRegional = null
      for (const m of transport.receive()) if (m.type === 'snapshot') this.guestBoard = (m.snapshot.world.board as PartnerBoardView) ?? null
    }
  }

  draw(models: Models, camera: T.Camera, visible: (x: number, z: number, y?: number) => boolean) {
    const s = this.session
    if (!s) return
    if (!this.game.playing()) { this.view.hideAll(); return }
    this.view.draw(models, camera, s.players, visible, s.muted, {w: innerWidth, h: innerHeight}, s.map, this.local.b, this.theftPaint.size ? this.remoteTheftStyle : undefined)
    if (!s.isHost && !this.local.b && this.puppets.size) this.ambientView.draw(models, camera, this.puppets, this.ground, visible, performance.now() / 1000)
  }

  dots() {
    const s = this.session
    if (!s || this.local.b) return []
    return [...s.players.values()].filter(p => !p.b).map(p => ({x: p.pose.x, z: p.pose.z}))
  }

  private debug() {
    const s = this.session
    return {
      status: s?.status ?? 'closed', ended: this.ended, code: s?.code ?? '', you: s?.you ?? 0, name: s?.youName ?? '', host: s?.host ?? 0,
      isHost: !!s?.isHost, locked: !!s?.locked, sent: s?.sentStates ?? 0, muted: [...(s?.muted ?? [])], avatarId: this.avatarId,
      // welcome.pf: the server recognised this browser's anonymous profile. sendHz follows `pace`.
      profile: !!s?.profile, sendHz: s?.sendHz ?? 0, profilePanel: this.menu.profileDebug(),
      players: [...(s?.players.values() ?? [])].map(p => ({p: p.p, name: p.name, x: p.pose.x, y: p.pose.y, z: p.pose.z, k: vehicleKindsForMap(s?.map)[p.k], b: p.b,
        lead: LEADS[p.l], av: p.av, paint: p.paint, decal: p.decal, samples: p.buffer.length})),
      lobbyTheme: s?.theme ?? 0, cosmeticSelection: this.cosmeticSelection(),
      chat: [...(s?.chatLog ?? [])], board: this.guestBoard, hostRelay: this.hostRelay, panel: this.menu.panelOpen,
      story: this.storyLink?.view(),
      theft: {enabled: this.theftEnabled, pending: this.pendingTheft?.request ?? 0, claimed: [...this.taken.values()],
        candidates: s?.isHost ? [] : [...this.puppets.cars, ...this.puppets.police].map(p => this.candidate(p)).filter(Boolean)},
      ambient: {cars: this.puppets.cars.length, police: this.puppets.police.length, peds: this.puppets.peds.length, accepted: this.puppets.accepted,
        suppressed: this.ambientOff, sent: s?.ambientSent ?? 0, last: this.lastAmbient,
        puppets: {cars: this.puppets.cars.map(p => [p.id, p.form, p.pose.x, p.pose.z]), police: this.puppets.police.map(p => [p.id, p.form, p.pose.x, p.pose.z]),
          peds: this.puppets.peds.map(p => [p.id, 0, p.pose.x, p.pose.z])}},
    }
  }
}

function safeStorage() { try { return localStorage } catch { return null } }

export function createOnline(game: GameBridge): OnlineRuntime { return new Runtime(game) }
