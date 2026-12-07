import {isAvatarId} from '../entities/avatars'

export const AVATAR_SELECTION_KEY = 'bta6ix.online.avatar'
type AvatarStorage = Pick<Storage, 'getItem' | 'setItem'>

export function readAvatarSelection(storage: AvatarStorage | null): number {
  try {
    const saved = storage?.getItem(AVATAR_SELECTION_KEY)
    if (!saved || saved.length > 10 || !/^(?:0|[1-9]\d*)$/.test(saved)) return 0
    const id = Number(saved)
    return isAvatarId(id) ? id : 0
  } catch {
    return 0
  }
}

export function writeAvatarSelection(storage: AvatarStorage | null, id: number): void {
  if (!isAvatarId(id)) return
  try {
    storage?.setItem(AVATAR_SELECTION_KEY, String(id))
  } catch { /* The current session can still use the applied avatar. */ }
}
