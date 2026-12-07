import type {Block, Box} from './campuses'

export const communityCenterBlocks: Block[] = [
  {x: -1306, z: 1679, w: 64, d: 34, h: 5.25, kind: 'brick'},
  {x: -1231.5, z: 1681, w: 56, d: 34, h: 5.45, kind: 'brick'},
  {x: -1270, z: 1664, w: 16, d: 4, h: 5.35, kind: 'glass'},
  {x: -1273, z: 1696, w: 24, d: 60, h: 6.5, kind: 'brick'},
  {x: -1310, z: 1716.5, w: 54, d: 56, h: 10.1, kind: 'gym'},
  {x: -1229, z: 1714.5, w: 56, d: 61, h: 11.2, kind: 'natatorium'},
  {x: -1276, z: 1735, w: 17, d: 26, h: 10.5, kind: 'stucco'},
]

export const communityCenterParking: Box[] = [
  {x: -1291, z: 1635, w: 69, d: 22},
  {x: -1214, z: 1634, w: 52, d: 20},
]

export const communityCanopyColumns = [-1282, -1275.8, -1263.4, -1257.2].map(x => ({x, z: 1650.7}))

export const communityRetentionPond = {x: -1254, z: 1770, w: 76, d: 31}
