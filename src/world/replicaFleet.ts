import type { FleetLocations } from '../systems/regionalFleet'
import { REPLICA_DETOUR_MAP } from './replicaAnchors'

const { vanBay, roadsideParking, loadingApron } = REPLICA_DETOUR_MAP.places

/** Motor Desk settings in the survey coordinate frame used by the replica. */
export const REPLICA_FLEET_LOCATIONS = {
  stops: {
    northWalton: { name: 'North Loop Fuel', x: 315, z: -1345 },
    westWalton: { name: 'Juniper Fuel & Service', x: roadsideParking.x, z: roadsideParking.z },
    eighthStreet: { name: '8th Street Fuel', x: loadingApron.x, z: loadingApron.z },
  },
  crewBay: { name: 'Motor Works Crew Bay', x: vanBay.x, z: vanBay.z, yaw: Math.PI / 4 },
  buyer: { name: 'Market Trade Desk', x: 1182, z: -26 },
} as const satisfies FleetLocations
