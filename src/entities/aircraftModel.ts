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

/** Lightweight original prop aircraft, drawn through the existing actor batches. */
export function drawAircraft(model: Models, paint: number, speed: number, seconds: number, simplified: boolean, running: boolean,
  cockpit: boolean) {
  const body = 0xe0e8dd, dark = 0x303a3d, glazing = 0x496477;
  model.part('round', 0, .95, .98, .70, .60, 2.65, body);
  model.part('round', 0, .87, -2.08, .40, .30, 1.88, body, .075);
  if (cockpit) {
    model.part('box', 0, 1.28, 1.46, 1.05, .2, .20, dark);
    for (const offset of [-.31, -.105, .105, .31]) {
      model.part('lamp', offset, 1.30, 1.35, .13, .1, .026, 0x85c3bc, -.2);
    }
    for (const side of [-1, 1]) {
      model.part('box', side * .48, 1.47, 1.18, .046, .49, .08, dark, -.35, 0, side * .18);
    }
  } else model.part('round', 0, 1.43, .55, .53, .39, 1.13, glazing);
  model.part('box', 0, .99, .36, 10.71, .16, 1.60, body);
  model.part('box', 0, 1.16, -3.6, 3.45, .14, .88, body);
  model.part('box', 0, 1.68, -3.54, .17, 1.16, .90, paint, -.13);
  model.part('round', 0, .94, 3.60, .40, .34, .24, paint);
  for (const side of [-1, 1]) {
    model.part('box', side * .55, .94, 1.27, .27, .17, 3.16, paint);
    model.part('box', side * 5.12, 1, .36, .48, .18, 1.58, paint);
    model.part('wheel', side * 1.21, .24, .50, .18, .24, .24, dark);
    if (!simplified) {
      model.part('box', side * 1.21, .53, .50, .095, .48, .15, dark, 0, 0, -side * .18);
      model.part('lamp', side * 5.36, 1.04, .80, .10, .10, .15, side === 1 ? 0x80f4b3 : 0xff7d70);
    }
  }
  if (!simplified) {
    if (!cockpit) model.part('box', 0, 1.50, 1.02, 1.01, .055, .095, dark);
    model.part('wheel', 0, .11, -2.78, .11, .11, .11, dark);
    model.part('box', 0, .94, 3.84, .10, 1.58, .055, dark, 0, 0, running ? seconds * (2 + speed * .9) : .58);
  }
}
