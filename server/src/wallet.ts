import {cosmeticBySku, type WalletView} from '../../src/core/customization'
import type {Credit, ProfileRef} from './lobbyCore'
import type {Db, DbStatement} from './profiles'

export const EARN_RECEIPT_RETENTION_DAYS = 7
const DAILY_EARN_SECONDS = 3 * 60 * 60
const RECEIPT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}:\d{1,12}$/

type WalletRow = {tickets: number; stamps: number; owned: string}
export type PurchaseResult = {wallet: WalletView} | {error: 'signed-out' | 'invalid-sku' | 'insufficient-funds'}

/** One version-checked query supplies balances and the bounded, closed-catalog inventory. */
export async function readWallet(db: Db, who: ProfileRef): Promise<WalletView | null> {
  const row = await db.prepare(
    'SELECT COALESCE(w.tickets, 0) AS tickets, COALESCE(w.stamps, 0) AS stamps, '
    + '(SELECT json_group_array(sku) FROM profile_cosmetics WHERE profile_id = p.id) AS owned '
    + 'FROM profiles p LEFT JOIN profile_wallets w ON w.profile_id = p.id WHERE p.id = ?1 AND p.tv = ?2',
  ).bind(who.id, who.tv).first<WalletRow>()
  if (!row) return null
  const owned = (JSON.parse(row.owned) as unknown[]).flatMap(sku => cosmeticBySku(sku)?.sku ?? []).sort((a, b) => a - b)
  return {tickets: row.tickets, stamps: row.stamps, owned}
}

/** Identity, affordability and ownership are checked by the write itself. The trigger debits
 * only on a new purchase, in the same SQLite statement, even when requests race or retry. */
export async function purchaseCosmetic(db: Db, who: ProfileRef, sku: unknown): Promise<PurchaseResult> {
  const item = cosmeticBySku(sku)
  if (!item) return {error: 'invalid-sku'}
  const tickets = item.currency === 'tickets' ? item.cost : 0
  const stamps = item.currency === 'stamps' ? item.cost : 0
  await db.prepare(
    'INSERT INTO profile_cosmetics (profile_id, sku, ticket_cost, stamp_cost) '
    + 'SELECT p.id, ?3, ?4, ?5 FROM profiles p JOIN profile_wallets w ON w.profile_id = p.id '
    + 'WHERE p.id = ?1 AND p.tv = ?2 AND w.tickets >= ?4 AND w.stamps >= ?5 '
    + 'ON CONFLICT (profile_id, sku) DO NOTHING',
  ).bind(who.id, who.tv, item.sku, tickets, stamps).run()
  const wallet = await readWallet(db, who)
  if (!wallet) return {error: 'signed-out'}
  return wallet.owned.includes(item.sku) ? {wallet} : {error: 'insufficient-funds'}
}

/** The lobby stamps receipts from accepted movement. The insert is idempotent, and attaching
 * the legacy counters to the same receipt prevents a retry adding those counters twice. */
export function earnedCredit(db: Db, credit: Credit, today: number): DbStatement | 'expired' | null {
  const {profile, earnedSeconds, earnedDay, earnReceipt, seconds, meters, sessions, hosted} = credit
  if (earnedSeconds === undefined || earnedDay === undefined || !earnReceipt || !RECEIPT_ID.test(earnReceipt)
      || !Number.isSafeInteger(earnedSeconds) || earnedSeconds <= 0 || !Number.isSafeInteger(earnedDay)) return null
  // A very old retry must stay invalid after its receipt has been pruned.
  if (earnedDay < today - EARN_RECEIPT_RETENTION_DAYS || earnedDay > today) return 'expired'
  return db.prepare(
    'INSERT INTO profile_earn_receipts (profile_id, receipt, earned_day, earned_seconds, play_seconds, distance_m, sessions, hosted) '
    + 'SELECT id, ?3, ?4, ?5, ?6, ?7, ?8, ?9 FROM profiles WHERE id = ?1 AND tv = ?2 '
    + 'ON CONFLICT (profile_id, receipt) DO NOTHING',
  ).bind(profile.id, profile.tv, earnReceipt, earnedDay, Math.min(DAILY_EARN_SECONDS, earnedSeconds), seconds, meters, sessions, hosted)
}

export async function cleanupWallet(db: Db, today: number) {
  const cutoff = today - EARN_RECEIPT_RETENTION_DAYS
  await db.batch([
    db.prepare('DELETE FROM profile_earn_receipts WHERE earned_day < ?1').bind(cutoff),
    db.prepare('DELETE FROM profile_wallet_days WHERE earned_day < ?1').bind(cutoff),
  ])
}
