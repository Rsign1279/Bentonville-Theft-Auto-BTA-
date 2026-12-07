/**
 * Three real Bentonville civic landmarks, placed on the compressed regional map.
 *
 * Real positions come from OpenStreetMap (Nominatim) and are projected with the
 * same equirectangular projection tools/osm-graft.mjs uses: origin
 * 36.372605 N, 94.208448 W, x metres east, z metres south, then translated by
 * (+1.75, +6.8) so the square fountain sits near (0, 2).
 *
 * The playable map is compressed (Crystal Bridges is ~1.1 km north in reality
 * but sits at z = -670), and the districts stay inside roughly +/-1850 m. Each
 * campus therefore keeps its real compass bearing from the square and its real
 * side of Interstate 49, but is pulled in toward the square to sit on open
 * ground next to an existing street:
 *
 *   Bentonville Community Center  real (-1515, 4574)  game (-1270, 1700)
 *     bearing 198 deg real / 217 deg game, EAST of I-49 (x ~ -1464 here)
 *     access drive south from Park Avenue (z = 1565)
 *   Bentonville High School       real ( 1142, 2431)  game (  925, 1408)
 *     bearing 155 deg real / 147 deg game, east of I-49
 *     access drive west from Rainbow Road (x = 1090)
 *   Bentonville West High School  real (-7922, -465)  game (-2070, -195)
 *     bearing 273 deg real / 275 deg game, WEST of I-49 (x ~ -1600 here)
 *     access drive west from Elm Street (x = -1960)
 *
 * Every campus is also a safe zone (see src/systems/landmarks.ts).
 */
export type CampusId = 'commons' | 'tigers' | 'wolverines'
export type Box = {x: number; z: number; w: number; d: number}
export type Block = Box & {h: number; kind: 'brick' | 'stucco' | 'glass' | 'natatorium' | 'gym'}

export const projection = {originLat: 36.372605, originLon: -94.208448, dx: 1.75, dz: 6.8}
/** Real-world metres in game axes for a lat/lon (uncompressed). */
export function projectReal(lat: number, lon: number) {
  const k = Math.PI / 180, R = 6378137
  return {
    x: (lon - projection.originLon) * k * R * Math.cos(projection.originLat * k) + projection.dx,
    z: -(lat - projection.originLat) * k * R + projection.dz,
  }
}

export interface Campus {
  id: CampusId
  name: string
  short: string
  real: {lat: number; lon: number}
  center: {x: number; z: number}
  /** Axis-aligned campus lot: x0..x1, z0..z1. */
  lot: {x0: number; x1: number; z0: number; z1: number}
  safeZone: {x: number; z: number}[]
  blocks: Block[]
  parking: Box[]
  drive: Box
  sign: {x: number; z: number; yaw: number; lines: [string, string]}
  stadium?: {name: string; x: number; z: number; home: string; color: number; trim: number}
  venue: 'commons' | 'tigerGym' | 'wolverineGym'
  entrance: {x: number; z: number}
  laps?: {x: number; z: number}
  board?: {x: number; z: number}
}

const rectZone = (x0: number, x1: number, z0: number, z1: number) =>
  [{x: x0, z: z0}, {x: x1, z: z0}, {x: x1, z: z1}, {x: x0, z: z1}]

export const campuses: Record<CampusId, Campus> = {
  commons: {
    id: 'commons', name: 'Bentonville Community Center', short: 'Community Center',
    real: {lat: 36.33130, lon: -94.22537},
    center: {x: -1270, z: 1700},
    lot: {x0: -1360, x1: -1180, z0: 1612, z1: 1790},
    safeZone: rectZone(-1366, -1174, 1600, 1796),
    blocks: [
      {x: -1290, z: 1690, w: 40, d: 44, h: 10, kind: 'stucco'},
      {x: -1250, z: 1692, w: 40, d: 40, h: 7, kind: 'natatorium'},
      {x: -1270, z: 1664, w: 16, d: 4, h: 6, kind: 'glass'},
    ],
    parking: [{x: -1270, z: 1640, w: 90, d: 30}],
    drive: {x: -1270, z: 1597, w: 8, d: 56},
    sign: {x: -1296, z: 1618, yaw: Math.PI, lines: ['BENTONVILLE COMMUNITY CENTER', 'GYM  ·  POOL  ·  CLASSES']},
    venue: 'commons', entrance: {x: -1270, z: 1660.6},
    board: {x: -1258, z: 1660.6},
  },
  tigers: {
    id: 'tigers', name: 'Bentonville High School', short: 'Bentonville High',
    real: {lat: 36.35068, lon: -94.19573},
    center: {x: 925, z: 1408},
    lot: {x0: 806, x1: 1050, z0: 1268, z1: 1548},
    safeZone: rectZone(800, 1056, 1262, 1556),
    blocks: [
      {x: 896, z: 1300, w: 112, d: 38, h: 11, kind: 'brick'},
      {x: 896, z: 1321.5, w: 26, d: 5, h: 9, kind: 'glass'},
      {x: 984, z: 1300, w: 44, d: 40, h: 12.5, kind: 'gym'},
    ],
    parking: [{x: 900, z: 1350, w: 110, d: 28}],
    drive: {x: 1020, z: 1350, w: 130, d: 8},
    sign: {x: 1072, z: 1340, yaw: Math.PI / 2, lines: ['BENTONVILLE HIGH SCHOOL', 'HOME OF THE TIGERS']},
    stadium: {name: 'TIGER STADIUM', x: 900, z: 1462, home: 'TIGERS', color: 0xe36f1e, trim: 0x1d1d1f},
    venue: 'tigerGym', entrance: {x: 896, z: 1324.6},
    laps: {x: 880, z: 1490},
  },
  wolverines: {
    id: 'wolverines', name: 'Bentonville West High School', short: 'West High',
    real: {lat: 36.37687, lon: -94.29683},
    center: {x: -2070, z: -195},
    lot: {x0: -2168, x1: -1974, z0: -318, z1: -70},
    safeZone: rectZone(-2174, -1968, -324, -64),
    blocks: [
      {x: -2020, z: -130, w: 68, d: 38, h: 11, kind: 'brick'},
      {x: -2020, z: -108.5, w: 22, d: 5, h: 9, kind: 'glass'},
      {x: -2080, z: -130, w: 44, d: 40, h: 12.5, kind: 'gym'},
    ],
    parking: [{x: -2035, z: -86, w: 80, d: 26}],
    drive: {x: -1980, z: -86, w: 32, d: 8},
    sign: {x: -1976, z: -100, yaw: Math.PI / 2, lines: ['BENTONVILLE WEST HIGH SCHOOL', 'HOME OF THE WOLVERINES']},
    stadium: {name: 'WOLVERINE STADIUM', x: -2075, z: -248, home: 'WOLVERINES', color: 0x3a5f9b, trim: 0xd9a531},
    venue: 'wolverineGym', entrance: {x: -2020, z: -105.4},
    laps: {x: -2095, z: -276},
  },
}
export const campusList = Object.values(campuses)

/** Stadium footprint pieces shared by the renderer, collision and tests. */
export function stadiumParts(s: NonNullable<Campus['stadium']>) {
  return {
    track: {x: s.x, z: s.z, w: 110 + 65, d: 65},
    bleachers: [{x: s.x, z: s.z + 40, w: 100, d: 12}, {x: s.x, z: s.z - 40, w: 70, d: 10}],
    scoreboard: {x: s.x + 96, z: s.z, w: 2, d: 16},
  }
}

/** Solid footprints (collision, tree clearing and overlap tests). */
export function campusSolids(c: Campus): Box[] {
  const out: Box[] = c.blocks.map(({x, z, w, d}) => ({x, z, w, d}))
  if (c.stadium) {
    const p = stadiumParts(c.stadium)
    out.push(...p.bleachers, {x: p.scoreboard.x, z: p.scoreboard.z - 6, w: .8, d: .8}, {x: p.scoreboard.x, z: p.scoreboard.z + 6, w: .8, d: .8})
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) out.push({x: c.stadium.x + ex * 70, z: c.stadium.z + ez * 46, w: .7, d: .7})
  }
  out.push({x: c.sign.x, z: c.sign.z, w: c.sign.yaw ? 1 : 6, d: c.sign.yaw ? 6 : 1})
  return out
}

export function insidePoly(p: {x: number; z: number}[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j]
    if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}
export function campusAt(x: number, z: number): Campus | null {
  for (const c of campusList) if (insidePoly(c.safeZone, x, z)) return c
  return null
}
export function onCampusLot(x: number, z: number, pad = 0) {
  return campusList.some(c => x > c.lot.x0 - pad && x < c.lot.x1 + pad && z > c.lot.z0 - pad && z < c.lot.z1 + pad)
}

/** Interior activity stations, relative to each venue's room centre. */
export type StationId = 'hoops' | 'swim' | 'board' | 'study'
export const campusStations: Record<string, {id: StationId; x: number; z: number; service: string}[]> = {
  commons: [
    {id: 'hoops', x: -7.5, z: -11, service: 'Take free throws'},
    {id: 'swim', x: 7.5, z: .4, service: 'Swim laps in the pool'},
    {id: 'board', x: -13.6, z: 9, service: 'Read the community events board'},
  ],
  tigerGym: [{id: 'hoops', x: 0, z: -8.4, service: 'Take free throws'}],
  wolverineGym: [{id: 'hoops', x: 0, z: -8.4, service: 'Take free throws'}],
}
/** Areas inside the rooms the player cannot walk through (pool water). */
export const campusBlocks: Record<string, [number, number, number, number][]> = {
  commons: [[1.4, 13.6, -16.2, -.6]],
}
/** Playable bounds: the regional square of +/-1980 m, widened west for West High. */
export const WORLD_WEST = -2200, WORLD_EDGE = 1980
