import {WORLD_EDGE, WORLD_WEST} from '../world/campuses';

/** Playable bounds accepted for stored pursuit points. The original map keeps its own square; the replica archive is much larger. */
export interface PursuitExtent {west:number; east:number; north:number; south:number}
export const ORIGINAL_PURSUIT_EXTENT:PursuitExtent={west:WORLD_WEST,east:WORLD_EDGE,north:-WORLD_EDGE,south:WORLD_EDGE};
/** Covers the pinned Bentonville archive (x -10136..5544, z -8408..11944) with a small margin. */
export const REPLICA_PURSUIT_EXTENT:PursuitExtent={west:-10200,east:5600,north:-8500,south:12000};
let current=ORIGINAL_PURSUIT_EXTENT;
export function setPursuitExtent(extent:PursuitExtent){current=extent}
export const pursuitExtent=()=>current;
export function insidePursuitExtent(x:number,z:number,extent=current){
  return Number.isFinite(x)&&Number.isFinite(z)&&x>=extent.west&&x<=extent.east&&z>=extent.north&&z<=extent.south;
}
