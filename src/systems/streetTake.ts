import type {Vehicle} from '../entities/vehicle';
import {bodyStyles} from '../entities/vehicleShells';
import {reserveAirframe} from '../entities/aircraftIdentity';
import {transitBusHalfLength,transitBusHalfWidth} from '../entities/transitBus';

export type StreetTakePoint={x:number;y:number;z:number};
export type StreetTakeStand=(x:number,z:number,vehicle:Vehicle)=>number|undefined;
export type StreetTakeLeg=(from:StreetTakePoint,to:StreetTakePoint,vehicle:Vehicle)=>boolean;
export type TheftSide=-1|1;
export type TheftReaction='flee'|'cower'|'defend';
export type StreetTakePlan={
  vehicle:Vehicle;side:TheftSide;door:StreetTakePoint;exit:StreetTakePoint;
  route:readonly StreetTakePoint[];passengers:readonly (StreetTakePoint&{side:TheftSide})[];
  occupied:boolean;police:boolean;motion:number;frame:Readonly<{x:number;z:number;yaw:number;generation:number}>;
};

type LocalPoint={across:number;along:number};
type Footprint=readonly [halfWidth:number,back:number,front:number];
const footInset=.35;

function crosses(from:LocalPoint,to:LocalPoint,[width,back,front]:Footprint){
  let first=0,last=1;
  for(const [start,end,min,max] of [[from.across,to.across,-width,width],[from.along,to.along,back,front]]){
    const change=end-start;
    if(Math.abs(change)<.00001){if(start<min||start>max)return false;continue}
    const a=(min-start)/change,b=(max-start)/change;
    first=Math.max(first,Math.min(a,b));last=Math.min(last,Math.max(a,b));
    if(first>last)return false;
  }
  return true;
}

function accessShape(vehicle:Vehicle){
  if(vehicle.kind==='Plane'){
    const scale=reserveAirframe(vehicle.renderAircraftId??vehicle.id)?.scale??1;
    return {halfWidth:5.39*scale,halfLength:4.43*scale,doorAcross:1.37*scale,doorAlong:1.72*scale,exitAcross:2.27*scale,
      aftDoorAlong:-1.42*scale,footprints:[[.74*scale,-4.13*scale,4.47*scale],[5.39*scale,-.87*scale,1.19*scale],
        [1.79*scale,-4.08*scale,-2.86*scale]] as const};
  }
  if(vehicle.kind==='Bus')return {halfWidth:transitBusHalfWidth,halfLength:transitBusHalfLength,doorAcross:2.45,doorAlong:2.89,exitAcross:3,
    footprints:[[transitBusHalfWidth,-transitBusHalfLength,transitBusHalfLength]] as const};
  if(vehicle.kind==='Bike')return {halfWidth:.48,halfLength:1.04,doorAcross:1.12,doorAlong:.06,exitAcross:1.68,
    footprints:[[.48,-1.04,1.04]] as const};
  const style=bodyStyles[vehicle.kind as keyof typeof bodyStyles]??bodyStyles.Courier;
  const halfWidth=style.width/2,halfLength=style.length/2;
  return {halfWidth,halfLength,doorAcross:halfWidth+1.08,doorAlong:style.front-.40,exitAcross:halfWidth+1.64,
    footprints:[[halfWidth,-halfLength,halfLength]] as const};
}

/** Plan exterior access without crossing the other side of a car through its cabin. */
export function streetTakeRoute(vehicle:Vehicle,x:number,z:number,occupants:number,motion:number,
  stand:StreetTakeStand=()=>vehicle.bodyHeight,leg:StreetTakeLeg=()=>true):StreetTakePlan|null{
  const {halfWidth,halfLength,doorAcross,doorAlong:frontDoor,exitAcross,aftDoorAlong,footprints}=accessShape(vehicle);
  const sin=Math.sin(vehicle.yaw),cos=Math.cos(vehicle.yaw);
  const toLocal=(x:number,z:number):LocalPoint=>({across:(x-vehicle.x)*cos-(z-vehicle.z)*sin,along:(x-vehicle.x)*sin+(z-vehicle.z)*cos});
  const position=(across:number,along:number):StreetTakePoint|undefined=>{
    const x=vehicle.x+across*cos+along*sin,z=vehicle.z-across*sin+along*cos,y=stand(x,z,vehicle);
    return y!==undefined&&Number.isFinite(y)?{x,y,z}:undefined;
  };
  const clear=(a:StreetTakePoint,b:StreetTakePoint)=>Math.abs(a.y-b.y)<=.78&&
    footprints.every(([w,back,front])=>!crosses(toLocal(a.x,a.z),toLocal(b.x,b.z),[w+footInset,back-footInset,front+footInset]))&&leg(a,b,vehicle);
  const startY=stand(x,z,vehicle);
  if(startY===undefined||!Number.isFinite(startY))return null;
  const start={x,y:startY,z},local=toLocal(x,z);
  const doorAlong=aftDoorAlong!==undefined&&local.along<-.95?aftDoorAlong:frontDoor;
  const nearest:TheftSide=local.across>0?1:-1;
  const opposite:TheftSide=nearest===1?-1:1;
  const around=halfWidth+footInset+.22,bump=halfLength+footInset+.25;
  for(const side of [nearest,opposite]){
    const door=position(side*doorAcross,doorAlong);
    if(!door)continue;
    const exitOptions=[position(side*exitAcross,doorAlong+.52),position(side*exitAcross,doorAlong-.42)];
    const exit=occupants?exitOptions.find(candidate=>candidate&&clear(door,candidate)):door;
    if(!exit)continue;
    const paths:(readonly (StreetTakePoint|undefined)[])[]=[[door]];
    if(vehicle.kind==='Plane')paths.push([position(side*around,local.along),position(side*around,doorAlong),door]);
    for(const end of local.along>=0?[bump,-bump]:[-bump,bump]){
      paths.push([position(side*around,end),door]);
      paths.push([position(nearest*around,end),position(side*around,end),door]);
    }
    const route=paths.find(points=>{
      let previous=start;
      for(const point of points){if(!point||!clear(previous,point))return false;previous=point}
      return true;
    }) as readonly StreetTakePoint[] | undefined;
    if(!route)continue;
    const passengers:StreetTakePlan['passengers'][number][]=[];
    for(let index=0;index<occupants-1;index++){
      const opposite=side===1?-1:1;
      const along=doorAlong-(index+1)*.76;
      for(const passengerSide of index%2?[side,opposite] as const:[opposite,side] as const){
        const boundary=position(passengerSide*doorAcross,along);
        const safe=position(passengerSide*exitAcross,along);
        if(!boundary||!safe||!clear(boundary,safe))continue;
        passengers.push({...safe,side:passengerSide});
        break;
      }
    }
    if(passengers.length<occupants-1)continue;
    return {vehicle,side,door,exit,route,passengers,occupied:occupants>0,police:vehicle.police,motion,
      frame:{x:vehicle.x,z:vehicle.z,yaw:vehicle.yaw,generation:vehicle.placementGeneration}};
  }
  return null;
}
