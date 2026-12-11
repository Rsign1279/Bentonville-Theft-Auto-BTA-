// Writes tools/cars/specs.json: the game's own vehicle dimensions, read from the
// source of truth (bodyStyles in src/entities/vehicleShells.ts, the visual wheel
// placement in src/entities/vehicle.ts and the Rapier profiles in
// src/entities/remasterVehiclePhysics.ts), so the Blender bodies match gameplay.
import {build} from 'esbuild';
import {readFileSync, writeFileSync} from 'node:fs';

const root = new URL('../../', import.meta.url);
const {outputFiles: [bundle]} = await build({
  entryPoints: [new URL('src/entities/vehicleShells.ts', root).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
});
const {bodyStyles, vehicleShellKinds} = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);

// The physics module imports Rapier, so read its profile table as text.
const physicsSource = readFileSync(new URL('src/entities/remasterVehiclePhysics.ts', root), 'utf8');
const profiles = {};
for (const match of physicsSource.matchAll(/^\s*(\w+): \{(mass: [^}]*)\}/gm)) {
  const entry = {};
  for (const [, key, value] of match[2].matchAll(/(\w+): ('?[\w.]+'?)/g)) entry[key] = value.startsWith("'") ? value.slice(1, -1) : Number(value);
  profiles[match[1]] = entry;
}

// Constants of the existing visual wheels (Vehicle.drawRoadWheels, refined path)
// and the driver door animation (Vehicle.draw: hinge = front + .15).
const vehicleSource = readFileSync(new URL('src/entities/vehicle.ts', root), 'utf8');
const need = (pattern, label) => {if (!pattern.test(vehicleSource)) throw new Error(`vehicle.ts changed: ${label}`);};
need(/wheelX=x\*\(refined\?\.944:\.975\),wheelY=\.37\+/, 'wheel centre x/y');
need(/wheelZ=axle\*length\*\.306/, 'wheel centre z');
need(/'roadWheel',wheelX,wheelY,wheelZ,\.248,\.36,\.36/, 'wheel radius');
need(/const hinge = front \+ \.15, doorRear = Math\.max\(rear \+ \.08, hinge - 1\.02\)/, 'door hinge');
need(/const doorX=-side-doorLength/, 'door side');

const wheel = {radius: .36, centreY: .37, axleFactor: .306, legacyXFactor: .944, legacyWidth: .248,
  // The GLB tyre is a realistic 235-section; the arch is cut for this width.
  width: .235};
const kinds = {};
for (const kind of vehicleShellKinds) {
  const s = bodyStyles[kind], p = profiles[kind];
  if (!p) throw new Error(`no physics profile for ${kind}`);
  const hingeZ = s.front + .15, doorRearZ = Math.max(s.rear + .08, hingeZ - 1.02);
  kinds[kind] = {
    ...s,
    chassisWidth: p.width,
    physics: {wheelbase: p.wheelbase, radius: p.radius, track: +(p.width * .934).toFixed(4), length: p.length},
    wheel: {
      radius: wheel.radius, width: wheel.width, centreY: wheel.centreY,
      centreZ: +(s.length * wheel.axleFactor).toFixed(4),
      legacyCentreX: +(s.width / 2 * wheel.legacyXFactor).toFixed(4),
    },
    // Gameplay opens the driver door on the -x side (Vehicle.draw, TrafficSystem.atStreetSeat).
    door: {side: -1, hingeZ: +hingeZ.toFixed(4), rearZ: +doorRearZ.toFixed(4), maxAngle: 1.02},
  };
}
const out = {source: 'src/entities/vehicleShells.ts bodyStyles + vehicle.ts + remasterVehiclePhysics.ts', wheel, kinds};
writeFileSync(new URL('specs.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`wrote specs for ${Object.keys(kinds).join(', ')}`);
