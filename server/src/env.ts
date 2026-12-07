import type {Lobby} from './lobby'
export interface Env {
  LOBBY: DurableObjectNamespace<Lobby>
  /** Default lobby size (2 to 32). */
  MAX_PLAYERS?: string
  /** Comma-separated list of web origins allowed to connect, e.g. "https://example.vercel.app".
   * Empty means any origin (fine for local development; set it before going live). */
  ALLOWED_ORIGINS?: string
  /** Lobbies one address may create per 10 minutes (default 20). */
  CREATE_LIMIT?: string
  /** Lobby join attempts (WebSocket upgrades) one address may make per minute (default 30). */
  JOIN_LIMIT?: string
}
