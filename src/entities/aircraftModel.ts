import RAPIER from '@dimforge/rapier3d-compat';
import type { Models } from './models';
import {reserveAirframe,xnaReserveStands} from './aircraftIdentity';

export const aircraftFootprint = { length: 8.2, width: 10.8, height: 2.38 } as const;

type AircraftPart = { shape: RAPIER.Shape; x: number; y: number; z: number };

// Separate wings, cabin, and tail leave space beside the fuselage. Positions
// are relative to the wheels.
export const aircraftParts: readonly AircraftPart[] = [
  { shape: new RAPIER.RoundCuboid(.69, .62, 2.59, .035), x: 0, y: .95, z: .98 },
  { shape: new RAPIER.RoundCuboid(.38, .31, 1.83, .035), x: 0, y: .88, z: -2.15 },
  { shape: new RAPIER.RoundCuboid(5.36, .07, .8, .025), x: 0, y: .99, z: .36 },
  { shape: new RAPIER.RoundCuboid(1.75, .06, .43, .025), x: 0, y: 1.16, z: -3.6 },
  { shape: new RAPIER.RoundCuboid(.085, .60, .48, .025), x: 0, y: 1.73, z: -3.55 },
  { shape: new RAPIER.RoundCuboid(.56, .29, 1.1, .035), x: 0, y: 1.54, z: .55 },
];

// Each shape follows a visible component. The horizontal wing and cabin
// are separate so a person beside the nose does not stand inside a hull box.
const reserveCollision = xnaReserveStands.map(({ scale }) => {
  const part = (x:number,y:number,z:number,w:number,h:number,d:number):AircraftPart => ({
    shape:new RAPIER.RoundCuboid(w*scale,h*scale,d*scale,.025),x:x*scale,y:y*scale,z:z*scale,
  });
  return [
    part(0,.92,.18,.52,.57,4.26),
    part(0,1.38,2.54,.405,.23,1.09),
    part(0,.78,-.03,5.13,.12,.83),
    part(0,1.17,-3.31,1.69,.08,.43),
    part(0,1.71,-3.31,.13,.58,.46),
    ...[-1,1].map(side=>part(side*2.46,.82,.22,.35,.34,1.03)),
  ];
});

export function aircraftPartsForId(id:number):readonly AircraftPart[]{
  return reserveCollision[id-xnaReserveStands[0].id]??aircraftParts;
}

/** Instruments and the rotating prop use the same shared actor batches as lamps. */
export function drawAircraft(model: Models, paint: number, speed: number, seconds: number, simplified: boolean, running: boolean,
  cockpit: boolean, id = -1, hatch = 0, hatchSide = -1) {
  const twin = reserveAirframe(id);
  if(twin&&!cockpit){
    const scale=twin.scale;
    if(!model.reserveAirframe(paint,scale))return;
    const blade=running?seconds*(6+speed*.52):0;
    for(const side of [-1,1])
      model.part('box',side*2.46*scale,.83*scale,1.33*scale,.044*scale,.68*scale,.04*scale,0x424747,0,0,blade*side);
    if(hatch)drawCabinHatch(model,paint,hatch,hatchSide,.53*scale,1.52*scale,1.38*scale,scale);
    return;
  }
  const level = model.airframe?.(paint, simplified, cockpit);
  if (!level || level==='far') return;
  const blade=running?seconds*(6+speed*.6):.62;
  model.part('box',0,.93,3.76,.075,1.68,.042,0x23282b,0,0,blade);
  for(const direction of [-1,1]){
    model.part('box',-direction*Math.sin(blade)*.78,.93+direction*Math.cos(blade)*.78,3.758,.082,.115,.049,0xdddfce,0,0,blade);
  }
  if (!cockpit){
    if(hatch)drawCabinHatch(model,paint,hatch,hatchSide,.70,1.71,1.1,1);
    return;
  }
  model.part('shell',0,1.315,1.176,1.025,.248,.226,0x29343a,-.16);
  for(const y of [1.27,1.365])for(const x of [-.382,-.198,.162,.342]){
    model.part('wheel',x,y,1.037,.030,.071,.071,0x505859,0,Math.PI/2);
    model.part('wheel',x,y,1.013,.017,.059,.059,0x151e22,0,Math.PI/2);
    model.part('lamp',x,y,1.003,.010,.043,.012,0xd7ede7,0,0,-.22+(x+.2)*2);
  }
  model.part('shell',-.035,1.325,1.030,.169,.112,.026,0x172d30);
  for(const y of [1.299,1.322,1.346])model.part('lamp',-.035,y,1.012,.11,.008,.011,0x9fc4b5);
  model.part('ring',0,1.15,.695,.257,.149,.062,0x20282a);
  model.part('box',0,1.16,.728,.395,.051,.079,0x303d42);
  model.part('shell',0,1.144,.852,.13,.075,.284,0x333b3d);
}

function drawCabinHatch(model:Models,paint:number,angle:number,side:number,width:number,top:number,z:number,scale:number){
  const panelHeight=.57*scale,length=.87*scale,roll=side*angle;
  const x=side*(width+Math.sin(angle)*panelHeight*.49);
  const y=top-Math.cos(angle)*panelHeight*.49;
  model.part('box',side*(width+.011),top-panelHeight*.51,z,.017,panelHeight*.95,length*.93,0x253136);
  model.part('box',x,y,z,.047*scale,panelHeight,length,paint,0,0,roll);
  model.part('box',x-side*.015,y+.088*scale,z,.052*scale,.23*scale,length*.76,0x496972,0,0,roll);
}
