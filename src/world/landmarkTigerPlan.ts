import type {Block, Box} from './campuses'

/** Courtyard, glazed entry and separate activity cluster inside the compressed lot. */
export const tigerLandmarkBlocks: Block[] = [
  {x: 853.5, z: 1294, w: 27, d: 42, h: 11.1, kind: 'brick'},
  {x: 893.5, z: 1279, w: 56, d: 15, h: 10.5, kind: 'brick'},
  {x: 930, z: 1291, w: 22, d: 30, h: 10.2, kind: 'brick'},
  {x: 866, z: 1311, w: 54, d: 16, h: 10.5, kind: 'brick'},
  {x: 931, z: 1312, w: 50, d: 14, h: 10.7, kind: 'brick'},
  {x: 899.5, z: 1309, w: 13, d: 20, h: 9.7, kind: 'brick'},
  {x: 896, z: 1321.5, w: 26, d: 5, h: 11.25, kind: 'glass'},
  {x: 983, z: 1300, w: 40, d: 47, h: 12.4, kind: 'gym'},
  {x: 956.5, z: 1303, w: 13, d: 15, h: 8.4, kind: 'brick'},
  {x: 983, z: 1411, w: 48, d: 31, h: 11.3, kind: 'gym'},
  {x: 1017.5, z: 1408, w: 21, d: 34, h: 10.2, kind: 'brick'},
  {x: 1015, z: 1427, w: 25, d: 12, h: 9.3, kind: 'brick'},
]

export const tigerLandmarkParking: Box[] = [
  {x: 900, z: 1350, w: 110, d: 28},
  {x: 821, z: 1317, w: 22, d: 66},
  {x: 1000, z: 1358, w: 78, d: 52},
  {x: 973, z: 1270.5, w: 41, d: 4.5},
]

/** Two public-facing steel panels leave an open crossing by the plaza. */
export const tigerLandmarkFence: Box[] = [
  {x: 918.5, z: 1325.4, w: 17, d: .11},
  {x: 942, z: 1325.4, w: 22, d: .11},
]
