// Round three, Package A: visual-only scenery placements (no three.js; shared
// with sites.ts for the keep-out test). Bluffs sit in A's forest ground; the
// farm sits on the flat band just beyond the drivable plane's south edge.

/** A limestone ledge run: a strip of stacked slabs from (x0,z0) to (x1,z1), facing `face` (radians, 0 = +z). */
export type Bluff = Readonly<{x0: number; z0: number; x1: number; z1: number; height: number; face: number; base: number}>

export const bluffs: readonly Bluff[] = [
  // Coler Creek, north bank of the bend, facing the water.
  {x0: -1102, z0: 1046.5, x1: -1128, z1: 1055, height: 3.4, face: 2.82, base: -.4},
  {x0: -1131, z0: 1057.5, x1: -1149, z1: 1064, height: 2.6, face: 2.9, base: -.3},
  // Museum ravine: the north shore where the wooded hills meet the pond.
  {x0: 258, z0: -861, x1: 292, z1: -860, height: 6.5, face: 0, base: -1.1},
  {x0: 296, z0: -861.5, x1: 326, z1: -862.5, height: 8.5, face: .05, base: -1.2},
  {x0: 362, z0: -858, x1: 392, z1: -853, height: 5.5, face: -.18, base: -1},
]

/** Far farm scenery south of the plane (z > 1980): pasture, board fence, a red barn and two long poultry houses. */
export const farm = {
  pasture: {x0: -1700, x1: -1180, z0: 1998, z1: 2125},
  barn: {x: -1468, z: 2058, w: 18, d: 26, h: 9, yaw: .12},
  silo: {x: -1452, z: 2040, r: 3.2, h: 14},
  poultry: [
    {x: -1335, z: 2045, w: 13, d: 120, h: 4.6, yaw: Math.PI / 2 + .04},
    {x: -1335, z: 2078, w: 13, d: 120, h: 4.6, yaw: Math.PI / 2 + .04},
  ],
  bales: Array.from({length: 26}, (_, i) => ({x: -1660 + (i % 9) * 34 + ((i * 37) % 11), z: 2012 + Math.floor(i / 9) * 31 + ((i * 53) % 9)})),
} as const

/** Keep-out entries for the visual-only scenery (radius covers the footprint). */
export const farScenery: readonly Readonly<{x: number; z: number; radius: number; label: string}>[] = [
  ...bluffs.map((b, i) => ({x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, radius: Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 1.5, label: `bluff ${i}`})),
  {x: farm.barn.x, z: farm.barn.z, radius: 17, label: 'barn'},
  {x: farm.silo.x, z: farm.silo.z, radius: farm.silo.r, label: 'silo'},
  ...farm.poultry.map((p, i) => ({x: p.x, z: p.z, radius: 61, label: `poultry house ${i}`})),
  ...farm.bales.map((b, i) => ({x: b.x, z: b.z, radius: 1, label: `hay bale ${i}`})),
]
