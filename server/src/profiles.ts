/** Anonymous online profiles, stored in Cloudflare D1 (SQLite).
 *
 * A profile is a random id plus progress the server measures itself (active play time,
 * distance travelled, sessions, lobbies hosted). There is no email, name, age, location or
 * IP address anywhere. The player's browser keeps a signed token; a one-time recovery code
 * (shown once, stored only as an HMAC) moves the profile to another device, and using it
 * signs the old device out. "Delete my online profile" removes every row.
 *
 * The signing secret (PROFILE_SECRET) is set by the account owner with one
 * `wrangler secret put` command and is never committed. Without it, profiles are simply off. */
import {
  PROFILE_TOKEN_PATTERN, formatRecoveryCode, generateRecoveryCode, normalizeRecoveryCode, townRank, type ProfileStats,
} from '../../src/online/protocol'
import type {Credit, ProfileRef} from './lobbyCore'
import {earnedCredit} from './wallet'

/** The subset of D1 used here (D1Database satisfies it; tests use node:sqlite). */
export interface DbStatement {
  bind(...values: unknown[]): DbStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<{meta?: {changes?: number}}>
}
export interface Db {
  prepare(sql: string): DbStatement
  /** Runs the statements in one transaction (all or nothing), like D1's batch. */
  batch(statements: DbStatement[]): Promise<{meta?: {changes?: number}}[]>
}

/** Profiles not used for this many days are deleted by the daily clean-up. */
export const PROFILE_RETENTION_DAYS = 365
export const MIN_SECRET_LENGTH = 32
/** Upper bounds on one credit, far above anything real, so a bug can never write silly numbers. */
const MAX_CREDIT_SECONDS = 24 * 3600, MAX_CREDIT_METERS = 5_000_000

export const dayNumber = (now: number) => Math.floor(now / 86_400_000)
export const secretOk = (secret: unknown): secret is string => typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH

const encoder = new TextEncoder()
function base64url(bytes: Uint8Array) {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromBase64url(text: string) {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4))
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

const keys = new Map<string, Promise<CryptoKey>>()
function hmacKey(secret: string) {
  let key = keys.get(secret)
  if (!key) {
    key = crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify'])
    if (keys.size > 4) keys.clear()
    keys.set(secret, key)
  }
  return key
}
async function hmac(secret: string, text: string) {
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(text))))
}

export function newProfileId(random = (n: number) => crypto.getRandomValues(new Uint8Array(n))) { return base64url(random(16)) }
const random32 = () => crypto.getRandomValues(new Uint32Array(1))[0]

export async function makeToken(secret: string, id: string, tv: number) {
  const body = `p1.${id}.${tv}`
  return `${body}.${await hmac(secret, body)}`
}

/** Checks a token's signature (constant time, via WebCrypto). Returns the profile it names. */
export async function verifyToken(secret: string, token: unknown): Promise<ProfileRef | null> {
  if (typeof token !== 'string' || !PROFILE_TOKEN_PATTERN.test(token)) return null
  const [, id, tvText, sig] = token.split('.')
  const tv = Number(tvText)
  if (!Number.isSafeInteger(tv) || tv < 1) return null
  let signature: Uint8Array
  try { signature = fromBase64url(sig) } catch { return null }
  // 43 base64url characters carry 2 spare bits: only the canonical spelling is accepted, so a
  // token has exactly one valid form.
  if (base64url(signature) !== sig) return null
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), signature, encoder.encode(`p1.${id}.${tv}`))
  return valid ? {id, tv} : null
}

/** Only this HMAC of a recovery code is stored. */
export const recoveryKey = (secret: string, code: string) => hmac(secret, `recovery:${code}`)

type ProgressRow = {tv: number; play_seconds: number; distance_m: number; sessions: number; hosted: number; seen_day: number}
const stats = (row: Partial<ProgressRow> | null): ProfileStats => ({
  playSeconds: Number(row?.play_seconds ?? 0), distanceM: Number(row?.distance_m ?? 0), sessions: Number(row?.sessions ?? 0), hosted: Number(row?.hosted ?? 0),
})
export type ProfileView = {stats: ProfileStats; rank: string}
const view = (s: ProfileStats): ProfileView => ({stats: s, rank: townRank(s.playSeconds)})

/** Makes a new empty profile. The recovery code is returned once, formatted for reading. */
export async function createProfile(db: Db, secret: string, now = Date.now()) {
  const day = dayNumber(now)
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newProfileId(), code = generateRecoveryCode(random32)
    try {
      await db.batch([
        db.prepare('INSERT INTO profiles (id, recovery, tv, created_day, seen_day) VALUES (?1, ?2, 1, ?3, ?3)').bind(id, await recoveryKey(secret, code), day),
        db.prepare('INSERT INTO progress (profile_id) VALUES (?1)').bind(id),
      ])
    } catch (error) {
      // A random id or code collision is astronomically unlikely; anything else is a real error.
      if (attempt < 2 && /UNIQUE|constraint/i.test(String(error))) continue
      throw error
    }
    return {token: await makeToken(secret, id, 1), recovery: formatRecoveryCode(code), ...view(stats(null))}
  }
  throw new Error('profile id collision')
}

/** Moves a profile to this device. The code is single-use: a fresh one is returned, and the
 * token version goes up so the old device is signed out. Null if the code is unknown. */
export async function restoreProfile(db: Db, secret: string, input: string, now = Date.now()) {
  const code = normalizeRecoveryCode(input)
  if (!code) return null
  const key = await recoveryKey(secret, code)
  const row = await db.prepare('SELECT id, tv FROM profiles WHERE recovery = ?1').bind(key).first<{id: string; tv: number}>()
  if (!row) return null
  const fresh = generateRecoveryCode(random32), tv = Number(row.tv) + 1
  // Compare-and-swap on the old code, so two devices racing with the same code cannot both win.
  const result = await db.prepare('UPDATE profiles SET recovery = ?1, tv = ?2, seen_day = ?3 WHERE id = ?4 AND recovery = ?5')
    .bind(await recoveryKey(secret, fresh), tv, dayNumber(now), row.id, key).run()
  if (!result.meta?.changes) return null
  const progress = await db.prepare('SELECT play_seconds, distance_m, sessions, hosted FROM progress WHERE profile_id = ?1').bind(row.id).first<ProgressRow>()
  return {token: await makeToken(secret, row.id, tv), recovery: formatRecoveryCode(fresh), ...view(stats(progress))}
}

/** The profile's progress, or null if the token is stale (restored elsewhere) or deleted. */
export async function readProfile(db: Db, who: ProfileRef, now = Date.now()) {
  const row = await db.prepare(
    'SELECT p.tv, p.seen_day, g.play_seconds, g.distance_m, g.sessions, g.hosted FROM profiles p LEFT JOIN progress g ON g.profile_id = p.id WHERE p.id = ?1',
  ).bind(who.id).first<ProgressRow>()
  if (!row || Number(row.tv) !== who.tv) return null
  const day = dayNumber(now)
  // At most one write per profile per day keeps the retention clock fresh.
  if (Number(row.seen_day) !== day) await db.prepare('UPDATE profiles SET seen_day = ?1 WHERE id = ?2').bind(day, who.id).run()
  return view(stats(row))
}

/** Whether a verified token still names a live profile at its current version (a lobby asks
 * this on hello, so a restored-elsewhere or deleted profile is not shown as signed in). */
export async function profileCurrent(db: Db, who: ProfileRef) {
  const row = await db.prepare('SELECT tv FROM profiles WHERE id = ?1').bind(who.id).first<{tv: number}>()
  return !!row && Number(row.tv) === who.tv
}

/** Deletes every row of a profile. Returns false if the token is stale or already deleted.
 * The version check is inside the delete itself, so a restore racing with a delete from the
 * old (now signed-out) device can never remove the restored profile. */
export async function deleteProfile(db: Db, who: ProfileRef) {
  const [, gone] = await db.batch([
    db.prepare('DELETE FROM progress WHERE profile_id = ?1 AND EXISTS (SELECT 1 FROM profiles WHERE id = ?1 AND tv = ?2)').bind(who.id, who.tv),
    db.prepare('DELETE FROM profiles WHERE id = ?1 AND tv = ?2').bind(who.id, who.tv),
  ])
  return !!gone?.meta?.changes
}

/** Adds server-measured progress. Stale tokens and deleted profiles are silently ignored. */
export async function creditProfile(db: Db, c: Credit, now = Date.now()) {
  const seconds = Math.max(0, Math.min(MAX_CREDIT_SECONDS, Math.floor(c.seconds)))
  const meters = Math.max(0, Math.min(MAX_CREDIT_METERS, Math.floor(c.meters)))
  const sessions = c.sessions ? 1 : 0, hosted = c.hosted ? 1 : 0
  if (!seconds && !meters && !sessions && !hosted && !c.earnedSeconds) return
  const day = dayNumber(now)
  const earned = earnedCredit(db, {...c, seconds, meters, sessions, hosted}, day)
  if (earned === 'expired') return
  if (!earned && !seconds && !meters && !sessions && !hosted) return
  await db.batch([
    earned ?? db.prepare(
      'UPDATE progress SET play_seconds = play_seconds + ?3, distance_m = distance_m + ?4, sessions = sessions + ?5, hosted = hosted + ?6 '
      + 'WHERE profile_id = ?1 AND EXISTS (SELECT 1 FROM profiles WHERE id = ?1 AND tv = ?2)',
    ).bind(c.profile.id, c.profile.tv, seconds, meters, sessions, hosted),
    db.prepare('UPDATE profiles SET seen_day = ?3 WHERE id = ?1 AND tv = ?2 AND seen_day <> ?3').bind(c.profile.id, c.profile.tv, day),
  ])
}

/** Daily clean-up: profiles nobody has used for PROFILE_RETENTION_DAYS are deleted. */
export async function cleanupProfiles(db: Db, now = Date.now()) {
  const cutoff = dayNumber(now) - PROFILE_RETENTION_DAYS
  await db.batch([
    db.prepare('DELETE FROM progress WHERE profile_id IN (SELECT id FROM profiles WHERE seen_day < ?1)').bind(cutoff),
    db.prepare('DELETE FROM profiles WHERE seen_day < ?1').bind(cutoff),
  ])
}
