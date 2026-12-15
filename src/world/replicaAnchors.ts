import {DETOUR_PLACES, type DetourMap} from '../systems/detour/places';
import type {DetourPlace} from '../systems/detour/types';
import type {Point} from './mapData';

// Registration points for legacy markers. The world simulations keep the replica's native metres.
const registrations = [
  [0,0,583,-955], [107,-128,710,-1048], [330,-742,1104.61,-1978.59],
  [454,465,1082.78,-303.06], [453,513,1383.44,-164.33],
  [-560,340,-584,-330], [147,178,410,-690],
] as const;

export function projectReplicaPoint<T extends Point>(point:T):T {
  let dx=0,dz=0,total=0;
  for(const [oldX,oldZ,x,z] of registrations){
    const distance=(point.x-oldX)**2+(point.z-oldZ)**2;
    if(distance<.01)return {...point,x,z};
    const weight=1/distance;
    dx+=(x-oldX)*weight;dz+=(z-oldZ)*weight;total+=weight;
  }
  return {...point,x:point.x+dx/total,z:point.z+dz/total};
}

// Driving checkpoints follow exported lanes. The festival uses the Square and plaza,
// with original dressing in surveyed open spaces for the fictional repair shop and dock.
const detourCoordinates = {
  garageCenter:[410,-683], garage:[410,-690,0], vanBay:[410,-695,Math.PI/4],
  garageRoad:[430.99,-670.03], finish:[416,-695], casePickup:[555,-909],
  reroute:[794,-917.97], deliveryTurn:[968.07,-609.61], loadingBay:[1465,-53],
  loadingApron:[1465,-46], dockRoad:[1438.01,-1.06], southMarket:[1205.01,-13.5],
  marketBend:[1100.09,-398.68], oldMillTurn:[850.05,-486.22], cedarTurn:[666.03,-610.06],
  checkIn:[697,-1048,Math.PI/2], plazaVolunteer:[703,-1040], squareVolunteer:[576,-973],
  dispatchTent:[585,-963], square:[579,-950], plaza:[710,-1045], stage:[714,-1047],
  rosaStall:[577,-950], adaStall:[585,-969], wesStall:[581,-956],
  satelliteLot:[-592,-320], roadsideParking:[-596,-344], roadsideBooth:[-576,-328],
  lotCart:[-580,-336], lotExit:[-568,-300], serviceExit:[-600,-368], serviceLane:[-606.5,-325],
  trailStart:[1116,-378,Math.PI/2], trailMeet:[1122,-378], trailFence:[1127,-379],
  trailVan:[1139,-397,Math.PI/2], trailEscortBend:[1127,-383], trailEscortCross:[1133,-390],
  trailNorth:[1160,-385], trailReconnect:[1187,-394], trailFallback:[555,-909],
  trailFallbackParking:[560.08,-907.9], cedarEast:[1231.16,-393.79], birchEast:[1190.47,-519.52],
  cedarWest:[1100.09,-398.68], birchWest:[1054.58,-478.48], staffGate:[728,-1044],
  backGate:[719,-1038], board:[637,-963], stageLoad:[750.58,-1050.16], closingParking:[758,-1044],
  rainShelter:[1120,-381], higherSpur:[1126,-379], dryRamp:[1134,-389], trailPoster:[576,-973],
} satisfies Record<string,readonly [number,number,number?]>;

const places:Record<string,DetourPlace> = {};
for(const [id,place] of Object.entries(DETOUR_PLACES)){
  const [x,z,yaw] = detourCoordinates[id as keyof typeof detourCoordinates];
  places[id]={...place,x,z,yaw:yaw??place.yaw};
}

function edge(ax:number,az:number,bx:number,bz:number){
  return `${Math.round(ax*100)}:${Math.round(az*100)}>${Math.round(bx*100)}:${Math.round(bz*100)}`;
}

const friday = [edge(483.47,-995.97,448.38,-996.99)];
const saturday = [...friday, edge(625.6,-924.13,572.35,-925.33), edge(573.82,-993.23,621.55,-991.75)];
const sunday = [...saturday, edge(709.95,-992.3,747.88,-992.01)];

export const REPLICA_DETOUR_MAP:DetourMap = {
  places,
  staffZones:[{x:579,z:-950,radius:47},{x:710,z:-1045,radius:38},{x:-584,z:-330,radius:33}],
  closuresByDay:{fri:friday,sat:saturday,sun:sunday},
  overview:{eye:[608,53.8,-915],look:[579,45.8,-950]},
  project:projectReplicaPoint,
  saveBounds:[-10136,5267.484,-8408,10920],
};

// The regional relay and its follow-up contracts are authored in legacy metres. The replica keeps the
// same names and order, anchored on public sidewalks beside real Bentonville venues (Rink Lot: Benton County Courthouse). Rogers and
// Springdale have no exported tiles, so those beats use nearby Bentonville stand-ins.
export const REPLICA_REGIONAL_SITES = {
  story: {
    square:{name:'Bentonville Square',x:567.77,z:-933.81},
    workshop:{name:'Motor Works',x:935.83,z:-617.64},
    gardens:{name:'Compton Gardens',x:703.34,z:-1252.15},
    gallery:{name:'Museum Way',x:1106.81,z:-1974.95},
    market:{name:'8th Street Market',x:1323.43,z:-167.87},
  },
  sequel: {
    rogersRink:{name:'Rogers Rink Lot',x:650.44,z:-930.33},
    rogersBox:{name:'Rogers Ticket Window',x:1078.07,z:-303.27},
    bridgesNorth:{name:'Crystal Bridges North Trail',x:901.27,z:-1960.88},
    bridgesSpring:{name:'Crystal Bridges Spring Loop',x:1118.2,z:-2006},
    springdaleDepot:{name:'Springdale Depot Plaza',x:652.34,z:-402.81},
    springdaleStage:{name:'Springdale Band Shell',x:781.6,z:166.16},
  },
} as const;

// Phone contacts whose interpolated legacy marker would stand off the surveyed sidewalks.
export const REPLICA_CONTACT_POSES:Readonly<Record<string,Point>> = {
  june:{x:1111.2,z:-1981},
  rae:{x:426.71,z:-691.63},
};
