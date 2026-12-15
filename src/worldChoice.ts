import {REPLICA_ONLINE_MAP} from './online/mapIdentity';

/** Which world a page load plays in. `explicit` means the URL named the map. */
export type WorldChoice = {map: 'replica' | 'legacy'; explicit: boolean; reason: string};

/** Release shape the runtime requires before it will default to the replica. */
export const REPLICA_EXPECTED_TILES = 155;
const originalNames = new Set(['original', 'legacy']);
/** Automation and legacy invite links keep the original map unless they name a map. */
const keepsOriginal = ['verify', 'contractReplay', 'profile', 'join'];

/** Pure: does the URL itself decide the world? */
export function explicitWorld(search: string): WorldChoice | null {
  const map = new URLSearchParams(search).get('map')?.toLowerCase();
  if (map === 'replica') return {map: 'replica', explicit: true, reason: 'map=replica'};
  if (map && originalNames.has(map)) return {map: 'legacy', explicit: true, reason: `map=${map}`};
  const params = new URLSearchParams(search);
  const held = keepsOriginal.find(key => params.has(key));
  if (held) return {map: 'legacy', explicit: false, reason: `${held} link without a map`};
  return null;
}

/** Pure: is this manifest the verified release the game was built and tested against? */
export function manifestIsVerified(manifest: unknown): boolean {
  if (!manifest || typeof manifest !== 'object') return false;
  const m = manifest as {id?: unknown; tiles?: unknown; schema?: unknown};
  return m.schema === 'bentonville-stream/1' && m.id === REPLICA_ONLINE_MAP &&
    Array.isArray(m.tiles) && m.tiles.length === REPLICA_EXPECTED_TILES;
}

/**
 * The replica is the default world whenever its verified package is staged and loadable. A missing
 * archive (404, HTML fallback, wrong release, wrong tile count, network error, timeout) selects the
 * original map. `?map=original` always forces the original; `?map=replica` always forces the replica.
 */
export async function chooseWorld(search: string, baseUrl: string, fetcher: typeof fetch = fetch, timeoutMs = 4000): Promise<WorldChoice> {
  const decided = explicitWorld(search);
  if (decided) return decided;
  const control = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>(resolve => { timer = setTimeout(() => { control.abort(); resolve(null) }, timeoutMs) });
  const probe = async (): Promise<WorldChoice> => {
    const response = await fetcher(`${baseUrl}replica/v1/manifest.json`, {signal: control.signal, cache: 'no-cache'});
    if (!response.ok || !/json/i.test(response.headers.get('content-type') ?? '')) {
      return {map: 'legacy', explicit: false, reason: 'replica package not staged'};
    }
    if (!manifestIsVerified(await response.json())) return {map: 'legacy', explicit: false, reason: 'replica package failed verification'};
    return {map: 'replica', explicit: false, reason: 'verified replica package staged'};
  };
  try {
    return (await Promise.race([probe(), expired])) ?? {map: 'legacy', explicit: false, reason: 'replica package timed out'};
  } catch {
    return {map: 'legacy', explicit: false, reason: 'replica package unreachable'};
  } finally { clearTimeout(timer) }
}

declare global { interface Window { __btaWorld?: WorldChoice } }

/** Original-map reload used when an automatically chosen replica fails to load. */
export function originalMapUrl(href: string): string {
  const next = new URL(href);
  next.searchParams.set('map', 'original');
  next.searchParams.delete('join');
  return next.toString();
}
