import type {Lobby} from './lobby'
import type {Stats} from './stats'
export interface Env {
  LOBBY: DurableObjectNamespace<Lobby>
  /** Counts-only statistics shards (see stats.ts). */
  STATS: DurableObjectNamespace<Stats>
  /** Anonymous profiles and progress (Cloudflare D1). */
  DB?: D1Database
  /** Signs profile tokens and recovery-code hashes. Set with `wrangler secret put PROFILE_SECRET`
   * (at least 32 characters); never committed. Without it profiles are off and lobbies still work. */
  PROFILE_SECRET?: string
  /** Kill switch: "false" turns online play off (new lobbies and joins are refused with a
   * friendly message). Profile reads and deletes keep working. */
  ONLINE_ENABLED?: string
  /** Soft caps for the whole server (the in-app spending cap). New lobbies are refused with
   * "server busy" once either is reached. */
  MAX_LOBBIES?: string
  MAX_ONLINE_PLAYERS?: string
  /** Seconds the Worker caches the shard totals used by /health and the caps (default 15). */
  COUNTS_CACHE_SECONDS?: string
  /** Default lobby size (2 to 32). */
  MAX_PLAYERS?: string
  /** Comma-separated list of web origins allowed to connect, e.g. "https://example.vercel.app".
   * Empty means any origin (fine for local development; set it before going live). */
  ALLOWED_ORIGINS?: string
  /** Lobbies one address may create per 10 minutes (default 20). */
  CREATE_LIMIT?: string
  /** Lobby join attempts (WebSocket upgrades) one address may make per minute (default 30). */
  JOIN_LIMIT?: string
  /** Profiles one address may create per hour (default 5). */
  PROFILE_LIMIT?: string
}
