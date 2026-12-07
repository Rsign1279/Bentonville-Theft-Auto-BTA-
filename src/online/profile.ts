/** Anonymous online profile, client side (the Worker routes live in server/src/index.ts).
 *
 * The browser keeps only the signed profile token, in localStorage. The token carries no
 * personal data and is only ever sent to the configured online server (the `base` URL, which
 * the runtime sets to ONLINE_URL). The one-time recovery code is returned to the caller to show
 * once and is never stored or logged here. fetch and storage are injectable for tests. */
import {PROFILE_TOKEN_PATTERN, formatRecoveryCode, normalizeRecoveryCode, townRank, type ProfileStats} from './protocol'
import {cosmeticBySku, type WalletView} from '../core/customization'

export const PROFILE_KEY = 'bta6ix.online.profile'

export type ProfileView = {stats: ProfileStats; rank: string}
export type ProfileError = 'signed-out' | 'profiles-off' | 'off' | 'rate' | 'unknown-code' | 'bad-code' | 'unreachable'
type ProfileFailure = {ok: false; error: ProfileError; message: string}
export type ProfileResult =
  | {ok: true; view: ProfileView; recovery?: string}
  | ProfileFailure

const purchaseMessages = {
  'invalid-sku': 'This item is unavailable. Open the shop again to refresh it.',
  'insufficient-funds': 'You do not have enough earned currency for this item.',
}
export type WalletResult =
  | {ok: true; wallet: WalletView}
  | ProfileFailure
  | {ok: false; error: keyof typeof purchaseMessages; message: string}
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type Fetcher = (url: string, init?: RequestInit) => Promise<Pick<Response, 'status' | 'ok' | 'json'>>

export const PROFILE_MESSAGES: Record<ProfileError, string> = {
  'signed-out': 'Your online profile was moved to another device or deleted, so it is no longer on this one.',
  'profiles-off': "Online profiles aren't available right now (you can still play online).",
  off: 'Online play is turned off right now. Single player still works.',
  rate: 'Whoa, slow down! Wait a few minutes and try again.',
  'unknown-code': "That recovery code didn't work. Check it and try again.",
  'bad-code': 'Recovery codes are 16 letters and numbers, like BCDF-GHJK-MNPQ-RSTV.',
  unreachable: "Couldn't reach the online server. Check your internet and try again.",
}

const fail = (error: ProfileError): ProfileFailure => ({ok: false, error, message: PROFILE_MESSAGES[error]})
const purchaseFailure = (error: keyof typeof purchaseMessages): WalletResult => ({ok: false, error, message: purchaseMessages[error]})
const count = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0
const isBalance = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

/** Keeps only the numbers we expect. The rank is worked out here from the fixed list, so no
 * text from the network is ever shown. */
export function readView(body: unknown): ProfileView {
  const s = (body && typeof body === 'object' ? (body as {stats?: unknown}).stats : null) as Record<string, unknown> | null
  const stats: ProfileStats = {playSeconds: count(s?.playSeconds), distanceM: count(s?.distanceM), sessions: count(s?.sessions), hosted: count(s?.hosted)}
  return {stats, rank: townRank(stats.playSeconds)}
}

/** Only server balances and known catalog IDs enter the shop view. */
export function readWalletView(body: unknown): WalletView | null {
  if (!body || typeof body !== 'object') return null
  const {tickets, stamps, owned: raw} = body as Record<string, unknown>
  if (!isBalance(tickets) || !isBalance(stamps) || !Array.isArray(raw)) return null
  const owned = [...new Set(raw.filter((sku): sku is number => !!cosmeticBySku(sku)))].sort((a, b) => a - b)
  return {tickets, stamps, owned}
}

export class ProfileClient {
  private readonly fetcher: Fetcher
  private readonly storage: StorageLike | null
  constructor(private readonly base: string, options: {fetch?: Fetcher; storage?: StorageLike | null} = {}) {
    this.fetcher = options.fetch ?? ((url, init) => fetch(url, init))
    this.storage = options.storage === undefined ? defaultStorage() : options.storage
  }

  /** The stored token if it is well formed. A malformed value is removed and never sent. */
  token(): string | null {
    let v: string | null = null
    try { v = this.storage?.getItem(PROFILE_KEY) ?? null } catch { return null }
    if (v && PROFILE_TOKEN_PATTERN.test(v)) return v
    if (v !== null) this.forget()
    return null
  }
  get has() { return this.token() !== null }

  private save(token: string) { try { this.storage?.setItem(PROFILE_KEY, token) } catch { /* storage blocked: profile lasts this visit only */ } }
  forget() { try { this.storage?.removeItem(PROFILE_KEY) } catch { /* storage blocked */ } }

  private async call(path: string, init: RequestInit): Promise<{status: number; body: unknown} | null> {
    try {
      const response = await this.fetcher(`${this.base}${path}`, {...init, cache: 'no-store', credentials: 'omit'})
      const body = response.status === 204 ? null : await response.json().catch(() => null)
      return {status: response.status, body}
    } catch { return null }
  }

  private error(r: {status: number; body: unknown} | null): ProfileFailure {
    if (!r) return fail('unreachable')
    const code = r.body && typeof r.body === 'object' ? (r.body as {error?: unknown}).error : undefined
    if (r.status === 401) { this.forget(); return fail('signed-out') }
    if (r.status === 429) return fail('rate')
    if (r.status === 503) return fail(code === 'off' ? 'off' : 'profiles-off')
    return fail('unreachable')
  }

  /** Reads the server's answer to create/restore: a token to keep and a recovery code to show once. */
  private issued(r: {status: number; body: unknown} | null): ProfileResult {
    if (!r || (r.status !== 200 && r.status !== 201)) return this.error(r)
    const body = r.body as {token?: unknown; recovery?: unknown} | null
    const token = typeof body?.token === 'string' && PROFILE_TOKEN_PATTERN.test(body.token) ? body.token : null
    const recovery = typeof body?.recovery === 'string' ? normalizeRecoveryCode(body.recovery) : null
    if (!token || !recovery) return fail('unreachable')
    this.save(token)
    return {ok: true, view: readView(body), recovery: formatRecoveryCode(recovery)}
  }

  /** Makes a new empty profile. */
  async create(): Promise<ProfileResult> {
    return this.issued(await this.call('/profiles', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}))
  }

  /** Moves a profile to this browser with its recovery code. The server returns a fresh code
   * (the old one stops working) and signs the other device out. */
  async restore(input: string): Promise<ProfileResult> {
    const code = normalizeRecoveryCode(input)
    if (!code) return fail('bad-code')
    const r = await this.call('/profiles/restore', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({code})})
    if (r?.status === 404) return fail('unknown-code')
    return this.issued(r)
  }

  /** The profile's stats. A stale token (moved or deleted) is cleared. */
  async read(): Promise<ProfileResult> {
    const token = this.token()
    if (!token) return fail('signed-out')
    const r = await this.call('/profiles/me', {method: 'GET', headers: {Authorization: `Bearer ${token}`}})
    if (r?.status === 200) return {ok: true, view: readView(r.body)}
    return this.error(r)
  }

  wallet(): Promise<WalletResult> { return this.walletCall() }

  purchase(sku: number): Promise<WalletResult> {
    return cosmeticBySku(sku) ? this.walletCall(sku) : Promise.resolve(purchaseFailure('invalid-sku'))
  }

  private async walletCall(sku?: number): Promise<WalletResult> {
    const token = this.token()
    if (!token) return fail('signed-out')
    const auth = {Authorization: `Bearer ${token}`}
    const response = sku === undefined
      ? await this.call('/profiles/wallet', {method: 'GET', headers: auth})
      : await this.call('/profiles/purchase', {
        method: 'POST', headers: {...auth, 'Content-Type': 'application/json'}, body: JSON.stringify({sku}),
      })
    // A restore or a deletion can change this browser's profile while a wallet call is in flight.
    if (this.token() !== token) return fail('signed-out')
    if (response?.status === 200) {
      const wallet = readWalletView(response.body)
      return wallet ? {ok: true, wallet} : fail('unreachable')
    }
    const code = response?.body && typeof response.body === 'object'
      ? (response.body as {error?: unknown}).error : undefined
    if (response?.status === 400 && code === 'invalid-sku') return purchaseFailure(code)
    if (response?.status === 409 && code === 'insufficient-funds') return purchaseFailure(code)
    return this.error(response)
  }

  /** Deletes the profile on the server, then forgets the token here. */
  async remove(): Promise<{ok: true} | {ok: false; error: ProfileError; message: string}> {
    const token = this.token()
    if (!token) return {ok: true}
    const r = await this.call('/profiles/me', {method: 'DELETE', headers: {Authorization: `Bearer ${token}`}})
    if (r?.status === 204) { this.forget(); return {ok: true} }
    return this.error(r)
  }
}

function defaultStorage(): StorageLike | null { try { return localStorage } catch { return null } }
