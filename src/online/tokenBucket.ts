/** Classic token bucket. Plain data so it survives JSON (Durable Object attachments). */
export type Bucket = {tokens: number; at: number}
export type BucketRule = {capacity: number; perSecond: number}

export const bucket = (rule: BucketRule, now: number): Bucket => ({tokens: rule.capacity, at: now})

/** Takes `cost` tokens if available. `now` is in milliseconds. */
export function take(b: Bucket, rule: BucketRule, now: number, cost = 1) {
  const elapsed = Math.max(0, now - b.at) / 1000
  b.tokens = Math.min(rule.capacity, b.tokens + elapsed * rule.perSecond)
  b.at = Math.max(b.at, now)
  if (b.tokens < cost) return false
  b.tokens -= cost
  return true
}

/** Server limits per connection. */
export const RATE = {
  /** Every message counts here: 15 Hz movement plus room for actions. */
  all: {capacity: 60, perSecond: 30},
  /** One quick-chat line every 2 seconds, small burst. */
  chat: {capacity: 3, perSecond: .5},
  /** Reports: a few, then one every 20 seconds. */
  report: {capacity: 3, perSecond: .05},
  /** Respawns and fast travel: one every 2 seconds. */
  warp: {capacity: 2, perSecond: .5},
  host: {capacity: 6, perSecond: 1},
  coop: {capacity: 10, perSecond: 5},
  story: {capacity: 8, perSecond: 3},
  style: {capacity: 4, perSecond: .25},
  theft: {capacity: 4, perSecond: 1},
  world: {capacity: 3, perSecond: 1},
  /** Host ambient snapshots: 4 Hz sustained with a small burst. */
  amb: {capacity: 6, perSecond: 5},
} as const satisfies Record<string, BucketRule>
/** Dropped messages before the server closes a connection for flooding. */
export const RATE_STRIKES = 120
