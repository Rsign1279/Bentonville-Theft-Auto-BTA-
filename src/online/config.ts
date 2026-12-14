/** The build-time address gates the lazy online runtime and makes no requests itself. */
export const ONLINE_URL: string = String(import.meta.env.VITE_ONLINE_URL ?? '').trim().replace(/\/+$/, '')
export const onlineConfigured = /^https?:\/\/[^\s]+$/.test(ONLINE_URL)
/** Share links look like https://game.example/?map=replica&join=CODE. */
export function joinCodeFromLocation(search: string) {
  const raw = new URLSearchParams(search).get('join')
  return raw ? raw.slice(0, 16) : ''
}
