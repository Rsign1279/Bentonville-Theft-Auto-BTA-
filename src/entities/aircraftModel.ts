import RAPIER from '@dimforge/rapier3d-compat';
import type { Models } from './models';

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

/** Instruments and the rotating prop use the same shared actor batches as lamps. */
export function drawAircraft(model: Models, paint: number, speed: number, seconds: number, simplified: boolean, running: boolean,
  cockpit: boolean) {
  const level = model.airframe?.(paint, simplified, cockpit);
  if (!level || level==='far') return;
  const blade=running?seconds*(6+speed*.6):.62;
  model.part('box',0,.93,3.76,.075,1.68,.042,0x23282b,0,0,blade);
  for(const direction of [-1,1]){
    model.part('box',-direction*Math.sin(blade)*.78,.93+direction*Math.cos(blade)*.78,3.758,.082,.115,.049,0xdddfce,0,0,blade);
  }
  if (!cockpit) return;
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
