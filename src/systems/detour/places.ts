import {greenwayPoints, type Point} from '../../world/mapData'
import type {Day, DetourPlace} from './types'

function greenwayAt(z: number, x: number): Point {
  for (let index = 1; index < greenwayPoints.length; index++) {
    const a = greenwayPoints[index - 1], b = greenwayPoints[index]
    if (a.z < z || b.z > z || a.z === b.z) continue
    return {x: a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z), z}
  }
  return {x, z}
}

export const trailCrossings = {
  cedar: greenwayAt(166, 72.5),
  birch: greenwayAt(103, 74.3),
  squareWalk: {x: 46.6, z: 20},
}

export const DETOUR_PLACES: Readonly<Record<string, DetourPlace>> = {
  garageCenter: {x: 300, z: 184, label: 'Repair shop'},
  garage: {x: 300, z: 177, yaw: 0, radius: 4, label: 'Repair shop door'},
  vanBay: {x: 300, z: 172, yaw: -Math.PI / 2, radius: 9, label: 'Van bay'},
  garageRoad: {x: 300, z: 166, radius: 11, label: 'Repair shop turn'},
  finish: {x: 306, z: 172, radius: 4, label: 'Outside the repair shop'},
  casePickup: {x: -22, z: 44.5, radius: 5, label: 'Case pickup'},
  reroute: {x: 118, z: 36, radius: 15, label: 'Central Avenue'},
  deliveryTurn: {x: 175, z: 103, radius: 14, label: 'J Street turn'},
  loadingBay: {x: 487, z: 545, radius: 5, label: 'Loading bay'},
  loadingApron: {x: 487, z: 552, radius: 11, label: 'Loading apron'},
  dockRoad: {x: 487, z: 559, radius: 12, label: '8th Street'},
  southMarket: {x: 375, z: 559, radius: 15, label: 'Market corner'},
  marketBend: {x: 375, z: 388, radius: 15, label: 'Market backstreet'},
  oldMillTurn: {x: 258, z: 388, radius: 14, label: 'Midtown turn'},
  cedarTurn: {x: 258, z: 166, radius: 14, label: 'Cedar turn'},
  checkIn: {x: 78, z: -120, yaw: Math.PI / 2, radius: 5, label: 'Volunteer check-in'},
  plazaVolunteer: {x: 92, z: -104, radius: 4, label: 'Plaza volunteer'},
  squareVolunteer: {x: 11, z: -20, radius: 4, label: 'Square volunteer'},
  dispatchTent: {x: 20, z: -28, radius: 5, label: 'Dispatch tent'},
  square: {x: 0, z: 2, radius: 7, label: 'Festival square'},
  plaza: {x: 109, z: -130, radius: 5, label: 'Lawrence Plaza'},
  stage: {x: 136, z: -128, radius: 6, label: 'Festival stage'},
  rosaStall: {x: -16, z: 8, radius: 4, label: 'Tamale stall'},
  adaStall: {x: 3, z: -15, radius: 4, label: 'Kettle corn stall'},
  wesStall: {x: 18, z: 10, radius: 4, label: 'Honey stall'},
  satelliteLot: {x: -556, z: 374, radius: 18, label: 'Satellite parking lot'},
  roadsideParking: {x: -493, z: 375, radius: 12, label: 'Roadside assistance parking'},
  roadsideBooth: {x: -482, z: 382, radius: 5, label: 'Roadside assistance booth'},
  lotCart: {x: -478, z: 374, radius: 8, label: 'Utility cart'},
  lotExit: {x: -462, z: 374, radius: 11, label: 'Main lot exit'},
  serviceExit: {x: -623, z: 374, radius: 13, label: 'Service exit'},
  serviceLane: {x: -710, z: 388, radius: 17, label: 'Service road'},
  trailStart: {x: 57, z: 275, yaw: Math.PI, radius: 5, label: 'Greenway approach'},
  trailMeet: {x: 60, z: 262, radius: 5, label: 'Greenway meeting point'},
  trailFence: {x: 72.5, z: 175, radius: 4, label: 'Closed Cedar trail exit'},
  trailVan: {x: 82, z: 166, yaw: Math.PI / 2, radius: 8, label: 'Cedar pickup lane'},
  trailEscortBend: {x: 80, z: 176, radius: 3, label: 'Trail shoulder'},
  trailEscortCross: {x: 80, z: 163, radius: 3, label: 'Cedar crossing'},
  trailNorth: {x: 73.2, z: 145, radius: 4, label: 'Open trail bend'},
  trailReconnect: {...trailCrossings.birch, radius: 8, label: 'Birch pickup'},
  trailFallback: {...trailCrossings.squareWalk, radius: 4, label: 'Main Street walk'},
  trailFallbackParking: {x: 50, z: 36, radius: 10, label: 'Main Street pickup lane'},
  cedarEast: {x: 175, z: 166, radius: 13, label: 'Cedar east turn'},
  birchEast: {x: 175, z: 103, radius: 13, label: 'Birch east turn'},
  cedarWest: {x: 36, z: 166, radius: 12, label: 'Cedar west turn'},
  birchWest: {x: 36, z: 103, radius: 12, label: 'Birch west turn'},
  staffGate: {x: 146, z: -117, radius: 5, label: 'Festival service gate'},
  backGate: {x: 148, z: -102, radius: 5, label: 'Festival walkway'},
  board: {x: 52.5, z: 4, radius: 5, label: 'Festival board meeting'},
  stageLoad: {x: 175, z: -110, radius: 11, label: 'Stage service pullout'},
  closingParking: {x: 175, z: -83, radius: 14, label: 'Closing show parking'},
  rainShelter: {x: 80, z: 118, radius: 5, label: 'Greenway shelter'},
  higherSpur: {x: 77, z: 91, radius: 5, label: 'Higher trail spur'},
  dryRamp: {x: 75, z: 70, radius: 5, label: 'Paved trail ramp'},
  trailPoster: {x: 50, z: 22, radius: 4, label: 'Square route board'},
}

const friday = ['36:-36>36:36']
const saturday = [...friday, '-36:36>36:36', '-36:-36>36:-36', '-36:-36>-36:36']
export const closuresByDay: Readonly<Record<Day, readonly string[]>> = {
  fri: friday,
  sat: saturday,
  sun: [...saturday, '36:36>175:36', '36:-83>175:-83'],
}

export const DETOUR_STAFF_ZONES = [
  {x: 0, z: 22, radius: 52},
  {x: 116, z: -122, radius: 42},
  {x: -477, z: 380, radius: 26},
] as const

export interface DetourMap {
  readonly places: Readonly<Record<string, DetourPlace>>
  readonly staffZones: ReadonlyArray<Readonly<Point & {radius: number}>>
  readonly closuresByDay: Readonly<Record<Day, readonly string[]>>
  readonly overview: typeof import('../../world/mapData').views.square
  readonly project: <T extends Point>(point: T) => T
  readonly saveBounds?: readonly [minX: number, maxX: number, minZ: number, maxZ: number]
}
