/**
 * Real Bentonville civic landmarks, placed on the compressed regional map.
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
 *
 * Wave 2 landmarks use the same projection and rules. Crystal Bridges (real
 * ~1.1 km north, game (429, -670)) sets the north-east scale, so the
 * neighbouring museum and parks are compressed to ~0.8-0.9 of their real
 * distance; the downtown library stays near 1:1 (OSM graft scale):
 *
 *   Bentonville Public Library  real (  18,  525)  game ( 108,  473)
 *     bearing 178 deg real / 167 deg game, 0.53 km real / 0.48 km game, east of I-49
 *     access drive east from Main Street (x = 36); the exact spot sits on the
 *     Main Street contract corridor, so the lot is set back 37 m on the east side
 *   Scott Family Amazeum        real (1006, -717)  game ( 872, -628)
 *     bearing 55 deg / 54 deg, 1.24 / 1.08 km, east of Crystal Bridges
 *     access drive north from Tiger Boulevard (z = -539)
 *   Orchards Park               real (1182, -399)  game ( 951, -310)
 *     bearing 71 deg / 72 deg, 1.25 / 1.00 km, access drive south from z = -229
 *   Memorial Park               real (2069, -245)  game (1620, -326)
 *     bearing 83 deg / 79 deg, 2.08 / 1.65 km, access drive east from x = 1440
 *   Thaden Field (airport)      real (-1020, 3073) game (-540, 1412)
 *     bearing 198 deg / 201 deg, 3.24 / 1.51 km (same ~0.45 squeeze as the
 *     Community Center, and still north-east of it as in reality), EAST of
 *     I-49 (x ~ -1481 here); access drive west from Walton Blvd (x = -360).
 *     Not a safe zone; the parked aircraft are static props, never vehicles.
 *   Lake Bella Vista            real (-1440, -5864), bearing 346 deg: already
 *     represented by the North Lake at (-416, -1490) (bearing 344 deg), which
 *     gains a trailhead, signs, pavilion and dam instead of a duplicate lake.
 */
import {communityCenterBlocks, communityCenterParking} from './landmarkCommunityPlan'

import {tigerLandmarkBlocks, tigerLandmarkParking} from './landmarkTigerPlan'

export type CampusId = 'commons' | 'tigers' | 'wolverines' | 'library' | 'amazeum' | 'orchards' | 'memorial' | 'airport'
export type Box = {x: number; z: number; w: number; d: number}
export type Block = Box & {h: number; kind: 'brick' | 'stucco' | 'glass' | 'natatorium' | 'gym' | 'library' | 'museum' | 'hangar' | 'terminal' | 'bathhouse'}
/** Outdoor grounds: drawn by campusView, some are solid (see campusSolids). */
export type Ground = Box & {kind: 'path' | 'playground' | 'splash' | 'pavilion' | 'field' | 'courts' | 'pool' | 'cage' | 'runway' | 'taxiway' | 'apron' | 'plane' | 'tower' | 'garden'}
export type Face = 'N' | 'S' | 'E' | 'W'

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
  /** Enterable venue (src/world/regionalVenues.ts); parks have none. */
  venue?: 'commons' | 'tigerGym' | 'wolverineGym' | 'library' | 'amazeum' | 'thaden'
  entrance?: {x: number; z: number}
  /** Which wall the entrance is on (default: N for the Community Center, S otherwise). */
  face?: Face
  /** Station the venue's front counter runs (default 'study'). */
  counter?: StationId
  /** false: a landmark that is NOT a safe zone (Thaden Field). Default true. */
  safe?: boolean
  grounds?: Ground[]
  /** Outdoor activity spots (park loops, batting cage). */
  spots?: {id: OutdoorId; x: number; z: number; prompt: string}[]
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
    blocks: communityCenterBlocks,
    parking: communityCenterParking,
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
    blocks: tigerLandmarkBlocks,
    parking: tigerLandmarkParking,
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
      {x: -2109, z: -132, w: 60, d: 43, h: 11.6, kind: 'brick'},
      {x: -2063, z: -136, w: 34, d: 44, h: 12.2, kind: 'stucco'},
      {x: -2020, z: -130, w: 52, d: 38, h: 12.1, kind: 'stucco'},
      {x: -2020, z: -108.5, w: 22, d: 5, h: 6.2, kind: 'glass'},
      {x: -1985, z: -135, w: 18, d: 43, h: 11.3, kind: 'brick'},
      {x: -1996, z: -162, w: 37, d: 31, h: 11.6, kind: 'brick'},
      {x: -2044, z: -162, w: 62, d: 32, h: 14, kind: 'gym'},
      {x: -2105, z: -162, w: 61, d: 25, h: 12.5, kind: 'gym'},
    ],
    parking: [{x: -2018, z: -83, w: 86, d: 24}, {x: -2143, z: -83, w: 32, d: 18}],
    drive: {x: -1980, z: -86, w: 32, d: 8},
    sign: {x: -1976, z: -100, yaw: Math.PI / 2, lines: ['BENTONVILLE WEST HIGH SCHOOL', 'HOME OF THE WOLVERINES']},
    stadium: {name: 'WOLVERINE STADIUM', x: -2075, z: -248, home: 'WOLVERINES', color: 0x3a5f9b, trim: 0xd9a531},
    venue: 'wolverineGym', entrance: {x: -2020, z: -105.4},
    laps: {x: -2095, z: -276},
  },
  // Landmarks, wave 2 (see the mapping table at the top of this file).
  library: {
    id: 'library', name: 'Bentonville Public Library', short: 'Public Library',
    real: {lat: 36.36795, lon: -94.20826},
    center: {x: 108, z: 473},
    lot: {x0: 73, x1: 143, z0: 450, z1: 497},
    safeZone: rectZone(70, 146, 447, 500),
    blocks: [
      {x: 110, z: 485, w: 52, d: 20, h: 9, kind: 'library'},
      {x: 110, z: 473, w: 12, d: 4, h: 7, kind: 'glass'},
    ],
    parking: [{x: 104, z: 460, w: 56, d: 16}],
    drive: {x: 58, z: 460, w: 38, d: 8},
    sign: {x: 49, z: 452, yaw: Math.PI / 2, lines: ['BENTONVILLE PUBLIC LIBRARY', '405 S MAIN ST  ·  ALL ARE WELCOME']},
    grounds: [{kind: 'garden', x: 137, z: 462, w: 8, d: 18}],
    venue: 'library', entrance: {x: 110, z: 469.6}, face: 'N', counter: 'study',
  },
  amazeum: {
    id: 'amazeum', name: 'Scott Family Amazeum', short: 'Amazeum',
    real: {lat: 36.37911, lon: -94.19724},
    center: {x: 872, z: -628},
    lot: {x0: 806, x1: 940, z0: -700, z1: -556},
    safeZone: rectZone(800, 946, -706, -550),
    blocks: [
      {x: 865, z: -657, w: 64, d: 42, h: 12, kind: 'museum'},
      {x: 865, z: -634, w: 16, d: 4, h: 8, kind: 'glass'},
    ],
    parking: [{x: 872, z: -596, w: 100, d: 28}],
    drive: {x: 912, z: -566, w: 8, d: 36},
    sign: {x: 932, z: -562, yaw: 0, lines: ['SCOTT FAMILY AMAZEUM', 'HANDS-ON SCIENCE  ·  ALL AGES']},
    grounds: [{kind: 'playground', x: 920, z: -662, w: 22, d: 30}],
    venue: 'amazeum', entrance: {x: 865, z: -630.4}, face: 'S', counter: 'tinker',
  },
  orchards: {
    id: 'orchards', name: 'Orchards Park', short: 'Orchards Park',
    real: {lat: 36.37625, lon: -94.19529},
    center: {x: 951, z: -310},
    lot: {x0: 856, x1: 1046, z0: -362, z1: -259},
    safeZone: rectZone(852, 1050, -366, -254),
    blocks: [],
    parking: [{x: 951, z: -276, w: 60, d: 20}],
    drive: {x: 951, z: -249, w: 8, d: 36},
    sign: {x: 937, z: -262, yaw: 0, lines: ['ORCHARDS PARK', 'PLAYGROUND  ·  SPLASH PAD  ·  LOOP']},
    grounds: [
      {kind: 'path', x: 951, z: -322, w: 170, d: 66},
      {kind: 'playground', x: 900, z: -322, w: 30, d: 26},
      {kind: 'splash', x: 1000, z: -322, w: 26, d: 26},
      {kind: 'pavilion', x: 951, z: -322, w: 18, d: 12},
    ],
    spots: [{id: 'loop', x: 951, z: -289, prompt: 'Walk a lap of the Orchards Park loop'}],
  },
  memorial: {
    id: 'memorial', name: 'Memorial Park', short: 'Memorial Park',
    real: {lat: 36.37487, lon: -94.18538},
    center: {x: 1620, z: -326},
    lot: {x0: 1480, x1: 1760, z0: -460, z1: -192},
    safeZone: rectZone(1476, 1764, -464, -188),
    blocks: [{x: 1700, z: -444, w: 26, d: 10, h: 4.5, kind: 'bathhouse'}],
    parking: [{x: 1510, z: -300, w: 40, d: 60}],
    drive: {x: 1466, z: -300, w: 52, d: 8},
    sign: {x: 1484, z: -262, yaw: Math.PI / 2, lines: ['MEMORIAL PARK', 'BALL FIELDS  ·  COURTS  ·  POOL']},
    grounds: [
      {kind: 'field', x: 1600, z: -236, w: 70, d: 70},
      {kind: 'field', x: 1690, z: -236, w: 70, d: 70},
      {kind: 'courts', x: 1600, z: -390, w: 64, d: 40},
      {kind: 'pool', x: 1700, z: -405, w: 40, d: 26},
      {kind: 'cage', x: 1530, z: -400, w: 6, d: 22},
    ],
    spots: [{id: 'batting', x: 1530, z: -387.5, prompt: 'Swing in the batting cage'}],
  },
  airport: {
    id: 'airport', name: 'Thaden Field', short: 'Thaden Field', safe: false,
    real: {lat: 36.34506, lon: -94.21984},
    center: {x: -540, z: 1412},
    lot: {x0: -670, x1: -412, z0: 1296, z1: 1528},
    safeZone: rectZone(-670, -412, 1296, 1528),
    blocks: [
      {x: -480, z: 1370, w: 30, d: 18, h: 6, kind: 'terminal'},
      {x: -463.5, z: 1370, w: 3, d: 12, h: 5, kind: 'glass'},
      {x: -484, z: 1320, w: 30, d: 24, h: 9, kind: 'hangar'},
      {x: -484, z: 1470, w: 30, d: 24, h: 9, kind: 'hangar'},
    ],
    parking: [{x: -432, z: 1362, w: 36, d: 44}],
    drive: {x: -389.5, z: 1350, w: 51, d: 8},
    sign: {x: -422, z: 1338, yaw: 0, lines: ['THADEN FIELD', 'BENTONVILLE MUNICIPAL AIRPORT']},
    grounds: [
      {kind: 'runway', x: -632, z: 1412, w: 18, d: 220},
      {kind: 'taxiway', x: -604, z: 1412, w: 8, d: 190},
      {kind: 'apron', x: -547, z: 1412, w: 78, d: 150},
      {kind: 'plane', x: -560, z: 1380, w: 11, d: 8},
      {kind: 'plane', x: -560, z: 1415, w: 11, d: 8},
      {kind: 'plane', x: -545, z: 1450, w: 11, d: 8},
      {kind: 'tower', x: -470, z: 1398, w: 4, d: 4},
    ],
    venue: 'thaden', entrance: {x: -460.6, z: 1370}, face: 'E', counter: 'planes',
  },
}
/**
 * Lake Bella Vista. The existing North Lake (src/systems/regionalWater.ts,
 * centre (-416, -1490)) already sits on Lake Bella Vista's real bearing
 * (346 deg real, raw (-1440, -5864); the lake is 344 deg from the square), so
 * it is not duplicated: the trailhead, signs, pavilion and dam are added to it.
 */
export const lakeBellaVista = {
  name: 'Lake Bella Vista Trailhead',
  real: {lat: 36.42534, lon: -94.22453},
  center: {x: -250, z: -1172},
  parking: {x: -250, z: -1172, w: 32, d: 20},
  drive: {x: -250, z: -1146.5, w: 8, d: 31},
  sign: {x: -270, z: -1158, yaw: 0, lines: ['LAKE BELLA VISTA TRAILHEAD', 'LAKESIDE LOOP  ·  DAM  ·  PAVILION'] as [string, string]},
  trail: [{x: -250, z: -1182}, {x: -270, z: -1250}, {x: -300, z: -1300}, {x: -350, z: -1306}],
  pavilion: {x: -350, z: -1306, w: 12, d: 9},
  /** Earthen dam with a concrete spillway along the south-east shore (angles on the lake ellipse). */
  dam: {from: 18, to: 58, scale: 1.06},
}
/** Ground the lake extras cover (tree clearing, collision tests). */
export function lakeLots(): Box[] {
  const l = lakeBellaVista, out: Box[] = [{...l.parking, w: l.parking.w + 8, d: l.parking.d + 8}, {...l.pavilion, w: l.pavilion.w + 6, d: l.pavilion.d + 6}]
  for (let i = 1; i < l.trail.length; i++) {
    const a = l.trail[i - 1], b = l.trail[i]
    out.push({x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w: Math.abs(a.x - b.x) + 8, d: Math.abs(a.z - b.z) + 8})
  }
  for (const p of damPoints()) out.push({x: p.x, z: p.z, w: 14, d: 14})
  return out
}
/** Points along the dam crest, on the lake ellipse scaled outward. */
export function damPoints() {
  const {from, to, scale} = lakeBellaVista.dam, out: {x: number; z: number; yaw: number}[] = []
  for (let a = from; a <= to; a += 5) {
    const t = a * Math.PI / 180
    out.push({x: -416 + 198.5 * scale * Math.cos(t), z: -1490 + 175 * scale * Math.sin(t), yaw: Math.atan2(198.5 * Math.sin(t), -175 * Math.cos(t)) + Math.PI / 2})
  }
  return out
}
/** Solid footprints of the lake extras. */
export function lakeSolids(): Box[] {
  const l = lakeBellaVista, p = l.pavilion
  const out: Box[] = [{x: l.sign.x, z: l.sign.z, w: 6, d: 1}]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push({x: p.x + sx * (p.w / 2 - .5), z: p.z + sz * (p.d / 2 - .5), w: .5, d: .5})
  return out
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
  for (const g of c.grounds ?? []) {
    if (g.kind === 'plane') out.push({x: g.x, z: g.z, w: 2.2, d: 7}, {x: g.x, z: g.z, w: 11, d: 1.4})
    else if (g.kind === 'tower') out.push({x: g.x, z: g.z, w: g.w, d: g.d})
    else if (g.kind === 'pavilion') for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push({x: g.x + sx * (g.w / 2 - .5), z: g.z + sz * (g.d / 2 - .5), w: .5, d: .5})
    else if (g.kind === 'playground') out.push({x: g.x, z: g.z, w: Math.min(10, g.w - 8), d: Math.min(6, g.d - 8)})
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
/** The safe-zone landmark at a point (Thaden Field is a landmark but not a safe zone). */
export function campusAt(x: number, z: number): Campus | null {
  for (const c of campusList) if (c.safe !== false && insidePoly(c.safeZone, x, z)) return c
  return null
}
export function onCampusLot(x: number, z: number, pad = 0) {
  return campusList.some(c => x > c.lot.x0 - pad && x < c.lot.x1 + pad && z > c.lot.z0 - pad && z < c.lot.z1 + pad) ||
    lakeLots().some(b => Math.abs(b.x - x) < b.w / 2 + pad && Math.abs(b.z - z) < b.d / 2 + pad)
}

/** Interior activity stations, relative to each venue's room centre. */
export type StationId = 'hoops' | 'swim' | 'board' | 'study' | 'read' | 'kids' | 'puzzle' | 'climb' | 'tinker' | 'flightsim' | 'planes'
export type OutdoorId = 'laps' | 'board' | 'loop' | 'batting'
export const campusStations: Record<string, {id: StationId; x: number; z: number; service: string}[]> = {
  commons: [
    {id: 'hoops', x: -7.5, z: -11, service: 'Take free throws'},
    {id: 'swim', x: 7.5, z: .4, service: 'Swim laps in the pool'},
    {id: 'board', x: -13.6, z: 9, service: 'Read the community events board'},
  ],
  tigerGym: [{id: 'hoops', x: 0, z: -8.4, service: 'Take free throws'}],
  wolverineGym: [{id: 'hoops', x: 0, z: -8.4, service: 'Take free throws'}],
  library: [
    {id: 'read', x: -9, z: -7, service: 'Read a chapter in the reading room'},
    {id: 'kids', x: 9, z: -7, service: "Join story time in the kids' corner"},
  ],
  amazeum: [
    {id: 'puzzle', x: -9, z: -3.6, service: 'Solve the water table puzzle'},
    {id: 'climb', x: 9, z: -3.6, service: 'Climb the tree canopy net'},
  ],
  thaden: [{id: 'flightsim', x: 8, z: -5, service: 'Try the flight-sim kiosk'}],
}
/** Areas inside the rooms the player cannot walk through (pool water). */
export const campusBlocks: Record<string, [number, number, number, number][]> = {
  commons: [[1.4, 13.6, -16.2, -.6]],
  amazeum: [[-12.5, -5.5, -10, -5.2], [5.5, 12.5, -12, -5.2]],
}
/** Playable bounds: the regional square of +/-1980 m, widened west for West High. */
export const WORLD_WEST = -2200, WORLD_EDGE = 1980
