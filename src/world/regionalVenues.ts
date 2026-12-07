export const regionalVenues = {
  diner: {name: 'Ozark Coffee', door: {x: 5, z: 45.4}, yaw: Math.PI, x: 6500, z: 6200, w: 14, d: 16,
    counter: {x: 0, z: -4.6}, service: 'Browse the snack counter', ink: '#f5bf70'},
  gym: {name: 'Stride House', door: {x: 145, z: -38}, yaw: 0, x: 6550, z: 6200, w: 17, d: 18,
    counter: {x: 0, z: -5.4}, service: 'Start a workout', ink: '#80e3ac'},
  pool: {name: 'Ozark Hotel Game Room', door: {x: -57, z: 45.4}, yaw: Math.PI, x: 6600, z: 6200, w: 16, d: 17,
    counter: {x: 0, z: -5.6}, service: 'Play a round of pool', ink: '#9bd7df'},
  home: {name: 'Paper & Ink Loft', door: {x: -44.6, z: 22}, yaw: Math.PI / 2, x: 6650, z: 6200, w: 12, d: 14,
    counter: {x: 0, z: -4.5}, service: 'Catch up with your teammate', ink: '#e9b9a6'},
  station: {name: 'Square Patrol Desk', door: {x: 52.4, z: -14}, yaw: -Math.PI / 2, x: 6700, z: 6200, w: 15, d: 17,
    counter: {x: 0, z: -5.6}, service: 'Ask about the neighborhood', ink: '#a1c6ec'},
  outfitter: {name: 'Trailhead Outfitters', door: {x: -100, z: 27.1}, yaw: 0, x: 6750, z: 6200, w: 14, d: 16,
    counter: {x: 0, z: -4.6}, service: 'Browse foam sport kit and safety supplies', ink: '#c8e08a'},
  // Regional density venues. Doors sit on the street faces of the matching
  // footprints in mapData (venueBuildings) and the Crystal Bridges pavilion.
  roadhouse: {name: 'Hwy 71 Diner', door: {x: -374.6, z: 120}, yaw: Math.PI / 2, x: 6950, z: 6200, w: 16, d: 18,
    counter: {x: 0, z: -5.6}, service: 'Order at the diner counter', ink: '#f08a6c', menu: 'diner'},
  lobby: {name: 'Crystal Bridges Lobby', door: {x: 398, z: -650.6}, yaw: 0, x: 6800, z: 6200, w: 20, d: 18,
    counter: {x: 0, z: -5.6}, service: 'Pick up a gallery map', ink: '#c9d8c2',
    notice: 'Crystal Bridges Lobby · Admission is free. Gallery 02 is through the east doors.'},
  precinct: {name: 'Bentonville Police', door: {x: -127.6, z: 1}, yaw: Math.PI / 2, x: 6850, z: 6200, w: 15, d: 16,
    counter: {x: 0, z: -5}, service: 'Talk to the front desk', ink: '#8fb2e8',
    notice: 'Front desk · Lost and found is open. Officers ask everyone to slow down near the square.'},
  // Civic landmarks (src/world/campuses.ts). Doors sit on each campus's main entrance.
  commons: {name: 'Bentonville Community Center', door: {x: -1270, z: 1660.6}, yaw: Math.PI, x: 7050, z: 6200, w: 44, d: 34,
    counter: {x: 0, z: 9}, service: 'Join a study session at the front desk', ink: '#7fc6e6'},
  tigerGym: {name: 'Bentonville High · Tiger Gym', door: {x: 896, z: 1324.6}, yaw: 0, x: 7120, z: 6200, w: 54, d: 30,
    counter: {x: 0, z: 9}, service: 'Join study hall at the library table', ink: '#f0a050'},
  wolverineGym: {name: 'West High · Wolverine Gym', door: {x: -2020, z: -105.4}, yaw: 0, x: 7190, z: 6200, w: 54, d: 30,
    counter: {x: 0, z: 9}, service: 'Join study hall at the library table', ink: '#8fb0e8'},
  library: {name: 'Bentonville Public Library', door: {x: 110, z: 469.6}, yaw: Math.PI, x: 7260, z: 6200, w: 30, d: 30,
    counter: {x: 0, z: 9}, service: 'Study at the study tables', ink: '#9fd0a8', banner: 'READING ROOM  ·  KIDS  ·  STUDY'},
  amazeum: {name: 'Scott Family Amazeum', door: {x: 865, z: -630.4}, yaw: 0, x: 7330, z: 6200, w: 32, d: 32,
    counter: {x: 0, z: 9}, service: 'Build a gadget in the tinkering lab', ink: '#f2b84b', banner: 'EXPLORE  ·  TINKER  ·  PLAY'},
  thaden: {name: 'Thaden Field Terminal', door: {x: -460.6, z: 1370}, yaw: Math.PI / 2, x: 7400, z: 6200, w: 26, d: 24,
    counter: {x: 0, z: 7}, service: 'Watch planes from the Hangar Cafe window', ink: '#9fc4e8', banner: 'HANGAR CAFE  ·  RUNWAY 18/36'},
} as const

export type RegionalVenue = keyof typeof regionalVenues

export function isRegionalVenue(value: unknown): value is RegionalVenue {
  return typeof value === 'string' && Object.hasOwn(regionalVenues, value)
}
