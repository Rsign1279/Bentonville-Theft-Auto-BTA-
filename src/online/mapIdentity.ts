/** The manifest ID is the replica's map revision. Absence denotes the legacy map. */
export const REPLICA_ONLINE_MAP = 'bta6-1c53c2cf925054341eb0'
export type OnlineMapId = typeof REPLICA_ONLINE_MAP

export function isOnlineMapId(value: unknown): value is OnlineMapId {
  return value === REPLICA_ONLINE_MAP
}

/** Authoritative tile-union envelope of the pinned manifest, including flyover
 * space around the terrain at the edges. */
export const REPLICA_ONLINE_BOUNDS = Object.freeze({
  west: -10136, east: 5544, north: -8408, south: 11944,
})
export const REPLICA_ONLINE_SPAWN = Object.freeze({x: 553.48, y: 44.78, z: -905.43, r: -.013})
export const REPLICA_ONLINE_CEILING = 421
export const REPLICA_ROOM_ORIGIN = 10_000
export const REPLICA_ROOM_RANGE = 40
const LAST_REPLICA_DOOR = 19_367
const ROOM_SLOTS = 9

/** Room zero is outdoors. Door IDs in the release form a contiguous range. */
export function replicaRoom(door: number, index: number): number {
  if (!Number.isInteger(door) || door < 1 || door > LAST_REPLICA_DOOR
    || !Number.isInteger(index) || index < 0 || index >= ROOM_SLOTS) return 0
  return (door - 1) * ROOM_SLOTS + index + 1
}

export function isReplicaRoom(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= LAST_REPLICA_DOOR * ROOM_SLOTS
}
