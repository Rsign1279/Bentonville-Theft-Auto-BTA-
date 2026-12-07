/** Counts-only lobby statistics, spread over STATS_SHARDS small Durable Objects so no single
 * object is hot: each lobby reports its player count to one shard (chosen by a hash of its
 * code), and /health adds the shards up. Shards store a one-way hash of the lobby code and a
 * number, nothing else, so they cannot be used as a lobby list. */
import {DurableObject} from 'cloudflare:workers'
import {hash53} from '../../src/online/protocol'
import type {Env} from './env'

export const STATS_SHARDS = 8
/** A lobby that has not reported for this long (crashed, redeployed) stops being counted.
 * Occupied lobbies re-report every LOBBY_REPORT_MS (see lobby.ts). */
export const STATS_TTL_MS = 40 * 60 * 1000
export const LOBBY_REPORT_MS = 15 * 60 * 1000

export const statsShard = (code: string) => `stats-${hash53(code, 0x51a7) % STATS_SHARDS}`
export const lobbyKey = (code: string) => hash53(code, 0x10bb).toString(36)
export type Totals = {lobbies: number; players: number}

export class Stats extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS lobbies (k TEXT PRIMARY KEY, players INTEGER NOT NULL, at INTEGER NOT NULL)')
  }

  /** A lobby's current player count (0 removes it). */
  report(key: string, players: number) {
    if (typeof key !== 'string' || !/^[a-z0-9]{1,12}$/.test(key)) return
    const n = Math.max(0, Math.min(255, Math.floor(Number(players) || 0)))
    if (!n) this.ctx.storage.sql.exec('DELETE FROM lobbies WHERE k = ?', key)
    else this.ctx.storage.sql.exec('INSERT INTO lobbies (k, players, at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET players = excluded.players, at = excluded.at', key, n, Date.now())
  }

  /** Occupied lobbies and players in this shard. */
  totals(): Totals {
    this.ctx.storage.sql.exec('DELETE FROM lobbies WHERE at < ?', Date.now() - STATS_TTL_MS)
    const row = this.ctx.storage.sql.exec<{lobbies: number; players: number}>('SELECT COUNT(*) AS lobbies, COALESCE(SUM(players), 0) AS players FROM lobbies').one()
    return {lobbies: Number(row.lobbies), players: Number(row.players)}
  }
}
