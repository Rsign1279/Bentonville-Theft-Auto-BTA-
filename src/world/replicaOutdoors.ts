import type { AirSite } from '../systems/regionalAir'
import { xnaApron } from './replicaAirfields'

// A dry sidewalk beside the pinned release's Lake Bentonville shallows.
// The water point is inside the lake prism, never the neighboring road deck.
export const replicaLakeLaunch = {
  name:'Lake Bentonville',x:-266,z:1310,yaw:0,
  water:{x:-266,z:1311.4,yaw:0},
} as const

// This practice area is part of the original, fictional airfield supplement.
// It sits away from the in-game runway and aircraft parking.
const practice = {x:xnaApron.x-50,z:xnaApron.z-90}
export const replicaAirClub:AirSite = {
  field:{name:'Orchard Air Club',...practice,yaw:Math.PI/2},
  target:{x:practice.x+6,z:practice.z+6,radius:12},
  height:xnaApron.surfaceY,heading:Math.PI/2,
}
