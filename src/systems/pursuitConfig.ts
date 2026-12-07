export const pursuitDifficulties = {
  relaxed: {heat: .82, cooldown: .68, vision: .86, speed: .91},
  standard: {heat: 1, cooldown: 1, vision: 1, speed: 1},
  challenging: {heat: 1.27, cooldown: 1.32, vision: 1.15, speed: 1.1},
} as const;

export type PursuitDifficulty = keyof typeof pursuitDifficulties;
export const defaultPursuitDifficulty: PursuitDifficulty = 'standard';
export const pursuitDifficultyKey = 'bta6ix.pursuit-difficulty';

export const pursuitTuning = {
  cooldown: [0, 15, 23, 34, 45, 58, 72],
  unitCount: [0, 1, 2, 3, 4, 5, 6],
  sightRange: [0, 46, 57, 68, 76, 87, 96],
  visionHalfAngle: [0, .72, .76, .80, .86, .90, .96],
  sightInterval: .13,
  routeInterval: .42,
  forgetVehicleSeconds: 4.5,
  heatPerStar: 1,
  observationInterval: .16,
  witnessLimit: 8,
  witnessRange: 42,
  witnessDelay: 2.6,
  witnessCell: 26,
  resprayFee: 75,
  resprayBay: {x:149,z:167.5,radius:5.5},
  respraySpeed: 1.6,
  ambientVision: 51,
  ambientPatrols: [
    {x:-124.8,z:1.8,yaw:Math.PI/2},
    {x:52.8,z:-14.1,yaw:-Math.PI/2},
    {x:164.8,z:174.4,yaw:Math.PI/2},
  ],
  officerStrike: 1.24,
  pitMinSpeed: 9,
  pitCooldown: 3.2,
  stopWindow: 4.2,
  fineByStar: [0, 45, 55, 65, 80, 95, 110],
  patrolStation: {x: -125.8, z: 1.0, yaw: Math.PI / 2},
} as const;

export const patrolTuning = {
  lookoutStars: 4,
  roadblock: {
    stars: 3, delay: 2.4, armedAfter: .65, duration: 10, cooldown: 10, retryAfter: 1.5,
    minimumSpeed: 5, width: 6.9, slowDuration: 2.1, slowRate: 1.18,
  },
  searchDog: {stars: 5, delay: 1.25, pinRadius: 4.35, barkRadius: 12, barkCooldown: 2.9},
  searchlight: {stars: 5, delay: .85, radius: 6.6, lampOffset: .88, coverInterval: .10},
} as const;

export const offenseTuning = {
  speeding:           {heat: .56, minor: true,  cooldown: 8,   dwell: 1.25,  minimumImpact: 0},
  'red-light':        {heat: .70, minor: true,  cooldown: 2.5, dwell: 0,     minimumImpact: 0},
  tailgating:         {heat: .58, minor: true,  cooldown: 7,   dwell: 1.65,  minimumImpact: 0},
  'horn-harassment':  {heat: .49, minor: true,  cooldown: 5,   dwell: 0,     minimumImpact: 0},
  'sidewalk-driving': {heat: .51, minor: true,  cooldown: 6,   dwell: .75,   minimumImpact: 0},
  'yard-driving':     {heat: .54, minor: true,  cooldown: 6,   dwell: .85,   minimumImpact: 0},
  'park-driving':     {heat: .64, minor: true,  cooldown: 6,   dwell: .8,    minimumImpact: 0},
  'restricted-entry': {heat: .95, minor: false, cooldown: 8,   dwell: 1.0,   minimumImpact: 0},
  spillover:          {heat: .67, minor: true,  cooldown: 8,   dwell: 1.2,   minimumImpact: 0},
  'traffic-impact':   {heat: .62, minor: true,  cooldown: 2.5, dwell: 0,     minimumImpact: 2.5},
  'pedestrian-impact':{heat: .95, minor: false, cooldown: 3.0, dwell: 0,     minimumImpact: 3.5},
  'property-impact':  {heat: .63, minor: true,  cooldown: 3.0, dwell: 0,     minimumImpact: 5},
  'officer-impact':   {heat: 1.2, minor: false, cooldown: 3.0, dwell: 0,     minimumImpact: 2.5},
  'vehicle-taking':  {heat: 1.2, minor: false, cooldown: 2.5, dwell: 0,     minimumImpact: 0},
  shoplifting:        {heat: .74, minor: true,  cooldown: 2.5, dwell: 0,     minimumImpact: 0},
  vandalism:          {heat: .75, minor: true,  cooldown: 3.0, dwell: 0,     minimumImpact: 0},
  resisting:          {heat: 1.05,minor: false, cooldown: 7,   dwell: 1.15,  minimumImpact: 0},
} as const

