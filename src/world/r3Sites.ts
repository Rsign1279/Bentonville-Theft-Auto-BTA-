// Round three: who owns which ground, and where new solids may stand.
// Data only: nothing in the game imports this file at run time unless a
// package does. tools/r3-keepout.test.mjs checks every package's site list
// (src/canopy/sites.ts, src/nightlights/sites.ts, src/places/sites.ts,
// src/streetlife/sites.ts) against these rules. World metres, x east, z south.

/** An axis-aligned rectangle, x0 < x1 and z0 < z1. */
export type Rect=Readonly<{x0:number;x1:number;z0:number;z1:number}>;

/** The packages that place things on the ground: A canopy, B night lights, C places, D street life. */
export type GroundOwner='A'|'B'|'C'|'D';

/**
 * One placed object as the keep-out test sees it. radius covers the whole
 * footprint (for a box, half its diagonal). Only solid sites must stay off
 * carriageways, trails, kerbs and junction corners; every site must stay out of
 * another package's ground.
 *  - zone 'parking': Package D only; a parked car in the 2.5 m parking lane of
 *    Main Street or Central Avenue (the only 12 m streets), 12 m or more from a
 *    junction centre.
 *  - zone 'lot': Package D only; a parked car inside one of the parkingLots below.
 *  - zone 'grate': Package A only; a street tree on one of the treeGrates below.
 */
export type KeepoutSite=Readonly<{x:number;z:number;radius:number;solid:boolean;zone?:'parking'|'lot'|'grate';label?:string}>;

/** Solids keep this far (metres) from any kerb line or trail edge. */
export const kerbClearance=.6;
/** Solids keep this far (metres) from every junction kerb corner. */
export const junctionCornerClearance=6;
/** Parked cars keep this far (metres) from any junction centre. */
export const parkingJunctionClearance=12;
/** Solids of two different packages keep this gap (metres) between their radii. */
export const crossPackageGap=.3;

/** The trails C lines with furniture: a band beside the trail edge, `band` metres wide. */
export type TrailBand=Readonly<{trail:'Coler MTB Trail'|'Razorback Regional Greenway';halfWidth:number;band:number}>;
/** A strip beside a straight street, `from`..`to` metres from its centre line, between `along0` and `along1`. */
export type StreetStrip=Readonly<{axis:'x'|'z';at:number;from:number;to:number;along0:number;along1:number}>;

export const ground={
  /** Package C, Bentonville places. */
  C:{
    rects:{
      artsDistrict:{x0:380,x1:520,z0:430,z1:560},
      colerTrailhead:{x0:-1040,x1:-960,z0:990,z1:1070},
      /** Museum entry lawn, entry sign on Museum Way and the sculpture trail. */
      museumEntry:{x0:360,x1:500,z0:-720,z1:-585},
    } satisfies Record<string,Rect>,
    trailBands:[
      {trail:'Coler MTB Trail',halfWidth:1.7,band:6},
      {trail:'Razorback Regional Greenway',halfWidth:2,band:5},
    ] satisfies TrailBand[],
    /** Main Street sidewalks (both sides), kerb at 6 m from the centre line x 36. */
    mainStreetSidewalks:{axis:'x',at:36,from:6,to:12,along0:60,along1:520} satisfies StreetStrip,
    /** Lots fronting Walton Blvd / US-71B (both sides), kerb at 9 m from the centre line x -360. */
    waltonLots:{axis:'x',at:-360,from:13,to:75,along0:-200,along1:700} satisfies StreetStrip,
  },
  /** Package A, canopy and ground: forest stands (minus C's ground) and all scenery beyond the drivable plane. */
  A:{
    forests:{
      museumRavine:{x0:150,x1:560,z0:-900,z1:-560},
      colerHollow:{x0:-1400,x1:-900,z0:900,z1:1300},
      compton:{x0:70,x1:160,z0:-360,z1:-280},
    } satisfies Record<string,Rect>,
    /** The drivable plane (campuses.ts WORLD_WEST, WORLD_EDGE); everything outside is A's. */
    plane:{x0:-2200,x1:1980,z0:-1980,z1:1980} satisfies Rect,
  },
  /** Package D, street life: the parking lanes of the two 12 m streets (lots come from C's parkingLots). */
  D:{
    parkingLanes:[
      {axis:'x',at:36,from:3.5,to:6,along0:-1960,along1:1950},
      {axis:'z',at:36,from:3.5,to:6,along0:-1960,along1:1950},
    ] satisfies StreetStrip[],
  },
  /**
   * Shared kerb-furniture strip on Main Street and Central Avenue, 0.6 to 2.0 m
   * behind the kerb: B's lamp line (poles 1.3 m behind the kerb) and C's racks
   * and grates may both stand here; the test keeps their solids apart.
   */
  kerbStrip:[
    {axis:'x',at:36,from:6.6,to:8,along0:-1960,along1:1950},
    {axis:'z',at:36,from:6.6,to:8,along0:-1960,along1:1950},
  ] satisfies StreetStrip[],
} as const;

/** Lots C marks for D's parked cars (Momentary, market, Walton strip, trailhead). C appends here. */
export const parkingLots:readonly (Rect&Readonly<{label:string}>)[]=[
  {x0:382,x1:411,z0:498,z1:526,label:'Momentary visitor lot'},
  {x0:-1003,x1:-969,z0:1026,z1:1048,label:'Coler trailhead lot'},
  {x0:-346,x1:-309,z0:176,z1:218,label:'71 Truck Corral'},
];

/** Street-tree grates on Main Street that C hands to A. C appends here; A plants a tree on each. */
export const treeGrates:readonly Readonly<{x:number;z:number}>[]=[
  // Main Street, 8.6 m off the centre line (2.6 m behind the kerb), every 16 m, clear of
  // junctions, the Greenway crossing, 3.5 m from the downtown globe lamps and two close storefronts.
  {x:27.4,z:74}, {x:27.4,z:202}, {x:27.4,z:266}, {x:27.4,z:282}, {x:27.4,z:298}, {x:27.4,z:314},
  {x:27.4,z:346}, {x:27.4,z:362}, {x:27.4,z:410}, {x:27.4,z:426}, {x:27.4,z:442}, {x:27.4,z:458},
  {x:27.4,z:474}, {x:27.4,z:490}, {x:27.4,z:506}, {x:44.6,z:74}, {x:44.6,z:122}, {x:44.6,z:138},
  {x:44.6,z:186}, {x:44.6,z:202}, {x:44.6,z:266}, {x:44.6,z:282}, {x:44.6,z:314}, {x:44.6,z:330},
  {x:44.6,z:346}, {x:44.6,z:362}, {x:44.6,z:410}, {x:44.6,z:426}, {x:44.6,z:442}, {x:44.6,z:458},
  {x:44.6,z:474}, {x:44.6,z:490}, {x:44.6,z:506},
];
