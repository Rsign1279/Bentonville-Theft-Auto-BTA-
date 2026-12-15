// Numeric vehicle identities are scoped to a lobby and the pinned replica release.
export const theftSourceTypes = ['traffic', 'police', 'parked', 'aircraft', 'transit'] as const
export type TheftSource = {type: typeof theftSourceTypes[number]; id: number; generation?: number}
export type TheftTarget = {
  source: TheftSource; kind: string; x: number; y: number; z: number; yaw: number;
  paint?: number; speed?: number; occupied?: boolean
}

/** The first two fields identify the source, independently of the avatar or the paint. */
export type TheftWire = [source: number, id: number, generation: number, kind: number, x: number, y: number, z: number, yaw: number, paint: number]
export type TheftRecord = {owner: number; target: TheftWire}
export const THEFT_HISTORY_LIMIT = 512
export const THEFT_HISTORY_PAGE = 32
export const theftKey = (source: TheftSource) => `${source.type}:${source.id}:${source.generation ?? 0}`
export const theftWireKey = (target: TheftWire) => theftKey({type: theftSourceTypes[target[0]], id: target[1], generation: target[2]})
export const toTheftWire = (target: TheftTarget, kinds: readonly string[]): TheftWire => [
  theftSourceTypes.indexOf(target.source.type), target.source.id, target.source.generation ?? 0,
  kinds.indexOf(target.kind), target.x, target.y, target.z, target.yaw, target.paint ?? -1,
]
export const fromTheftWire = ([source, id, generation, kind, x, y, z, yaw, paint]: TheftWire, kinds: readonly string[]): TheftTarget => ({
  source: {type: theftSourceTypes[source], id, generation}, kind: kinds[kind], x, y, z, yaw,
  ...(paint < 0 ? {} : {paint}),
})
