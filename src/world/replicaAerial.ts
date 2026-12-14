import type { Tile } from './BentonvilleStream';

export type AerialView = Readonly<{ radius:number; forwardX:number; forwardZ:number; tileLimit:number }>;

export function aerialReach(clearance:number, software:boolean){
  return Math.min(software?7200:9200,3650+Math.max(0,Math.round(clearance/30))*560);
}

/** Slots beyond the normal streaming radius contain visual geometry only. */
export function selectAerialTiles(candidates:readonly {tile:Tile;distance:number}[],x:number,z:number,view:AerialView){
  const ranked:{id:string;score:number}[]=[];
  const length=Math.hypot(view.forwardX,view.forwardZ)||1;
  for(const {tile,distance} of candidates){
    if(distance>view.radius)continue;
    const bounds=tile.bounds,dx=(bounds[0]+bounds[3])*.5-x,dz=(bounds[2]+bounds[5])*.5-z;
    const direction=(dx*view.forwardX+dz*view.forwardZ)/(length*(Math.hypot(dx,dz)||1));
    // Preserve an all-around base beneath the plane. Beyond it, prefer what
    // the current camera can see, without churning on a small yaw change.
    const score=distance+Math.max(0,.58-direction)*Math.min(2200,distance*.6);
    ranked.push({id:tile.id,score});
  }
  ranked.sort((a,b)=>a.score-b.score||a.id.localeCompare(b.id));
  return new Set(ranked.slice(0,view.tileLimit).map(tile=>tile.id));
}


export {buildArcadeAirfieldLandscape} from './replicaAerialLandscape';
