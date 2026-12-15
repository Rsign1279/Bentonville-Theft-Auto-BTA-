import type {OnlineMapId} from './mapIdentity'

export const PROTOCOL_VERSION = 4
/** A distinct wire version makes an older Worker reject replica clients before
 * assigning them a seat in a legacy lobby. The legacy handshake is v4 (v4 added the host's ambient-world `amb` message). */
export const REPLICA_PROTOCOL_VERSION = 5
export const protocolForMap = (map?: OnlineMapId) => map === undefined ? PROTOCOL_VERSION : REPLICA_PROTOCOL_VERSION
