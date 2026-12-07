/** The only online module the single-player game imports statically. Reading one build-time
 * constant costs nothing per frame and makes no network requests. */
export const ONLINE_URL: string = String(import.meta.env.VITE_ONLINE_URL ?? '').trim().replace(/\/+$/, '')
export const onlineConfigured = /^https?:\/\/[^\s]+$/.test(ONLINE_URL)
/** Share links look like https://game.example/?join=CODE */
export function joinCodeFromLocation(search: string) {
  const raw = new URLSearchParams(search).get('join')
  return raw ? raw.slice(0, 16) : ''
}
