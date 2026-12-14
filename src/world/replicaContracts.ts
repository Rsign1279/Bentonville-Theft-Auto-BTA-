import type { ActivityMap } from '../systems/missions';
import { defaultRoutes } from '../systems/remasterRaces';

const point=(x:number,z:number)=>({x,z});
// Asphalt and sidewalk centerlines from the pinned navigation release. Plot positions
// are in the replica's metres, independent of the legacy map's scale.
const squareDispatch=point(553.47,-905.42);
const museumDoor=point(1106.13,-1977.84);
const commercialDoor=point(894.67,-619.42);
const repairDoor=point(935.83,-617.64);
const greenway=[
  point(1326.76,-217.16),point(1325.11,-192.54),point(1322.60,-106.72),
  point(1321.9,-78),point(1321.2,-56),point(1320.5,-32),point(1319.6,-12),
  point(1317.4,36),
];

export function replicaContracts(ground:ActivityMap['ground']):ActivityMap{
  return {
    starts:{delivery:squareDispatch,race:point(1329,-222),heist:point(1111,-1975)},
    board:point(553.12,-878.06),carPark:point(560.6,-900),bikePark:greenway[0],
    market:point(1373.12,-5.79),receiver:point(933.69,-609.27),getawayPark:point(1093,-1996),
    gates:greenway.slice(1,5),parking:point(928,-609.5),
    doors:{shop:commercialDoor,garage:repairDoor,museum:museumDoor},ground,
    survey:({x,z})=>point(551+x*.55,-855+z*.55),
  };
}

export function replicaRace(mode:'sprint'|'circuit'|'drift'){
  const route=defaultRoutes()[mode];
  if(mode==='sprint'){
    return {...route,start:{...greenway[0],yaw:0},points:greenway.slice(1).map(p=>({...p,r:7.5}))};
  }
  if(mode==='drift'){
    return {...route,start:{x:933.69,z:-609.27,yaw:Math.PI/2},points:[
      point(907,-610),point(945,-608.7),point(960.47,-542.43),
    ].map(p=>({...p,r:26}))};
  }
  return {...route,start:{x:561.87,z:-904.73,yaw:0},points:[
    point(559.2,-825),point(547,-721),point(548.7,-615),
    point(655.7,-615),point(787,-616),point(790.61,-819.61),
    point(795,-921),point(674,-924),point(562.08,-918.25),
  ].map(p=>({...p,r:10}))};
}
