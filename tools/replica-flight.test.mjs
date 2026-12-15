import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url);
const { outputFiles: [bundle] } = await build({
  stdin: { contents: `
    export { default as RAPIER } from '@dimforge/rapier3d-compat';
    export { PerspectiveCamera } from 'three';
    export { FollowCamera } from './src/core/followCamera';
    export { Vehicle } from './src/entities/vehicle';
    export { AircraftCollision, VehicleFlight } from './src/systems/vehicleFlight';
    export { ReplicaAircraftFleet, replicaAirfields, xnaApron } from './src/world/replicaAirfields';
    export { decodeCollision } from './src/world/BentonvilleStream';`, resolveDir: root.pathname },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const code = Buffer.from(bundle.contents).toString('base64');
const { RAPIER, PerspectiveCamera, FollowCamera, Vehicle, AircraftCollision, VehicleFlight, ReplicaAircraftFleet, replicaAirfields, xnaApron,
  decodeCollision } = await import(`data:text/javascript;base64,${code}`);
await RAPIER.init();

const controls = { throttle: 0, brake: 0, steer: 0, climb: false, descend: false };
const ground = { loaded: () => true, groundAt: () => 0, sweep: () => null };
const advance = (flight, vehicle, input, frames, world = ground) => {
  let landed = false;
  for (let i = 0; i < frames; i++) landed = flight.step(1 / 60, vehicle, { ...controls, ...input }, world).landed || landed;
  return landed;
};

test('a cached aircraft focus notices a new stand immediately and restores a released apron claim', () => {
  const traffic = [], fleet = new ReplicaAircraftFleet(traffic);
  const [x, z, , id] = replicaAirfields[0].stands[0];
  let serviced = false;
  const world = { ...ground, loaded: (xx, zz) => { if (xx === x && zz === z) serviced = true; return true; } };
  fleet.refresh(world, {x: x - 862, z});
  assert.equal(serviced, false);
  fleet.refresh(world, {x: x - 849, z});
  assert.equal(serviced, true);
  const plane = fleet.find(id);
  assert.equal(plane.active, true);
  fleet.suppress(id);
  fleet.refresh(world, {x: x - 849, z});
  assert.equal(plane.active, false);
  fleet.releaseSuppressed(id);
  fleet.refresh(world, {x: x - 849, z});
  assert.equal(fleet.find(id), plane);
  assert.equal(plane.active, true);
});

test('an airplane starts parked, responds to throttle in one tick, takes off, banks, and lands', () => {
  const plane = new Vehicle(0).place('Plane', 0, 0, 0);
  const flight = new VehicleFlight();
  assert.equal(flight.toggle(plane, ground), 'plane');
  advance(flight, plane, { throttle: 1 }, 1);
  assert.ok(plane.speed > .18 && plane.z > 0);
  advance(flight, plane, { throttle: 1, climb: true }, 109);
  assert.ok(plane.airborne && plane.bodyHeight > 5);
  const edge = plane.x;
  advance(flight, plane, { throttle: 1, steer: 1 }, 90);
  assert.ok(plane.x > edge + 10 && plane.roll < -.1);
  assert.ok(advance(flight, plane, { brake: 1, descend: true }, 260));
  assert.equal(flight.isAirborne(plane), false);
  assert.equal(plane.bodyHeight, .055);
  assert.equal(plane.roll, 0);
});

test('flight mode launches a car, blocks water landings, and completes a dry landing', () => {
  const car = new Vehicle(4).place('Courier', 0, 0, 0);
  const flight = new VehicleFlight();
  assert.equal(flight.toggle(car, ground), 'launched');
  advance(flight, car, { throttle: 1, climb: true }, 60);
  assert.ok(car.bodyHeight > 8);
  const water = { ...ground, landable: () => false, sweep: (_, from, to) =>
    to.y < .08 ? { fraction: Math.max(0, (from.y - .08) / (from.y - to.y)), landable: false } : null };
  assert.equal(flight.toggle(car, water), 'landing');
  assert.equal(advance(flight, car, {}, 180, water), false);
  assert.ok(flight.isAirborne(car) && car.bodyHeight >= .08);
  assert.ok(advance(flight, car, {}, 90));
  assert.equal(flight.owns(car), false);
  const bike = new Vehicle(5).place('Bike', 0, 0, 0);
  assert.equal(flight.toggle(bike, ground), 'unsupported');
});

test('a flight pauses at unready collision without entering it', () => {
  const car = new Vehicle(0).place('GT', 0, 0, 0);
  const flight = new VehicleFlight();
  const outside = { ...ground, loaded: (_, z) => z < 2 };
  assert.equal(flight.toggle(car, outside), 'launched');
  advance(flight, car, { throttle: 1, climb: true }, 150, outside);
  assert.ok(car.z > 1.8 && car.z < 2, `stopped at ${car.z}`);
  advance(flight, car, { throttle: 1, climb: true }, 60);
  assert.ok(car.z > 3);
});

test('an aircraft has space in chase view and a centered first person view', () => {
  const camera = new PerspectiveCamera(60, 16 / 9, .1, 500);
  const follow = new FollowCamera(camera);
  const subject = { x: 0, y: 50, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 30, headBob: 0, crouch: 0 };
  const open = () => 1;
  follow.update(subject, 0, .19, 'Plane', false, false, true, 1 / 60, open);
  assert.ok(camera.position.z < -10 && camera.position.y > 52);
  follow.update(subject, 0, .19, 'Plane', false, false, false, 1 / 60, () => .1);
  assert.ok(camera.position.z > -2);
  follow.update(subject, 0, .19, 'Plane', true, false, true, 1 / 60, open);
  assert.equal(camera.position.x, 0);
  assert.ok(camera.position.y > 51.4);
});

test('flying across a surveyed gap requires clearance and cannot descend below it', () => {
  const car = new Vehicle(0).place('GT', 0, 0, 0);
  const flight = new VehicleFlight();
  const gap = { ...ground, groundAt: (_, z) => z >= 2 ? undefined : 0,
    minimumAltitude: (_, z) => z >= 2 ? 35 : undefined };
  assert.equal(flight.toggle(car, gap), 'launched');
  advance(flight, car, { throttle: 1 }, 150, gap);
  assert.ok(car.z < 2 && car.bodyHeight < 35);
  advance(flight, car, { throttle: 1, climb: true }, 260, gap);
  assert.ok(car.z > 2 && car.bodyHeight > 35);
  advance(flight, car, { descend: true, brake: 1 }, 260, gap);
  assert.equal(car.bodyHeight, 35);
  assert.equal(flight.isAirborne(car), true);
});

test('continuous Rapier sweeps catch a thin wall and a parked plane at high speed', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const wall = world.createCollider(RAPIER.ColliderDesc.cuboid(25, 5, .02).setTranslation(0, 4, 20));
    world.step();
    const moving = new Vehicle(0).place('Plane', 0, 0, 0);
    const parked = new Vehicle(1).place('Plane', 0, 18, 0);
    parked.bodyHeight = 2;
    const sweep = new AircraftCollision(world, () => false, () => [moving, parked]).sweep;
    const start = { x: 0, y: 2, z: 0, yaw: 0, pitch: 0, roll: 0 };
    const end = { ...start, z: 40 };
    const first = sweep(moving, start, end);
    assert.ok(first && first.fraction < .27 && !first.landable);
    parked.active = false;
    const staticOnly = sweep(moving, start, end);
    assert.ok(staticOnly && staticOnly.fraction > .39 && staticOnly.fraction < .42 && !staticOnly.landable);
    world.removeCollider(wall, false);
    world.step();
    assert.equal(sweep(moving, start, end), null);
  } finally { world.free(); }
});

test('descending onto actual Rapier asphalt levels the airplane and retains taxi control', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const groundCollider = world.createCollider(RAPIER.ColliderDesc.cuboid(100, 1, 150).setTranslation(0, -1, 0));
    world.step();
    const plane = new Vehicle(0).place('Plane', 0, -90, 0);
    plane.bodyHeight = .055;
    const flight = new VehicleFlight();
    const sweep = new AircraftCollision(world, collider => collider.handle === groundCollider.handle, () => [plane]).sweep;
    const asphalt = { ...ground, sweep, groundAt: (_, __, ceiling) => ceiling < 0 ? undefined : 0 };
    advance(flight, plane, { throttle: 1, climb: true }, 125, asphalt);
    assert.ok(plane.bodyHeight > 7);
    let landed = false;
    for (let i = 0; i < 160 && !landed; i++) {
      landed = flight.step(1 / 60, plane, { ...controls, descend: true, brake: .55 }, asphalt).landed;
    }
    assert.ok(landed);
    assert.equal(plane.bodyHeight, .055);
    assert.equal(flight.isAirborne(plane), false);
    const before = plane.z;
    advance(flight, plane, { throttle: 1 }, 25, asphalt);
    assert.ok(plane.z > before + .5);
  } finally { world.free(); }
});

test('an apron plane waits above a cruiser and lands once the runway is clear', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const { x, z, surfaceY, bounds } = xnaApron;
    const apron = world.createCollider(RAPIER.ColliderDesc.cuboid((bounds.maxX - bounds.minX) / 2, 3,
      (bounds.maxZ - bounds.minZ) / 2).setTranslation(x, surfaceY - 3, z));
    world.step();
    const plane = new Vehicle(2004).place('Plane', x - 109, z + 35, -4.3);
    plane.bodyHeight = surfaceY + .055;
    const cruiser = new Vehicle(20);
    const flight = new VehicleFlight();
    const sweep = new AircraftCollision(world, collider => collider.handle === apron.handle, () => [plane, cruiser]).sweep;
    const asphalt = { ...ground, sweep, groundAt: (_, __, ceiling) => ceiling >= surfaceY ? surfaceY : undefined };
    advance(flight, plane, { throttle: 1, climb: true }, 125, asphalt);
    assert.ok(plane.airborne && plane.bodyHeight > surfaceY + 7);
    plane.speed = plane.vx = plane.vz = 0;
    cruiser.place('Patrol', plane.x + Math.cos(plane.yaw) * 2, plane.z - Math.sin(plane.yaw) * 2, plane.yaw);
    cruiser.bodyHeight = surfaceY;
    cruiser.police = true;

    const landing = { brake: 1, descend: true };
    assert.equal(advance(flight, plane, landing, 240, asphalt), false);
    assert.ok(plane.airborne && plane.bodyHeight > surfaceY + .25 && plane.bodyHeight < surfaceY + 2);
    cruiser.z += 24;
    assert.ok(advance(flight, plane, landing, 120, asphalt));
    assert.equal(plane.airborne, false);
    assert.equal(plane.bodyHeight, surfaceY + .055);
  } finally { world.free(); }
});

test('authored airfields park once on clear source collision or original apron', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const replica = new URL('public/replica/v1/', root);
    const source = JSON.parse(readFileSync(new URL('manifest.json', replica), 'utf8'));
    const sourceTiles = source.tiles.filter(tile => ['-1_1', '-1_2', '3_-5'].includes(tile.id));
    const support = new Set();
    for (const tile of sourceTiles) {
      const bytes = readFileSync(new URL(tile.collision, replica));
      const array = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
      for (const [kind, { points, faces }] of decodeCollision(array, tile.ranges)) {
        const collider = world.createCollider(RAPIER.ColliderDesc.trimesh(points, faces));
        if (kind === 'roads' || kind === 'terrain') support.add(collider.handle);
      }
    }
    const { x, z, surfaceY, bounds } = xnaApron;
    const apron = world.createCollider(RAPIER.ColliderDesc.cuboid((bounds.maxX - bounds.minX) / 2, 3,
      (bounds.maxZ - bounds.minZ) / 2).setTranslation(x, surfaceY - 3, z));
    support.add(apron.handle);
    world.step();

    const traffic = [];
    const fleet = new ReplicaAircraftFleet(traffic);
    const groundAt = (x, z, ceiling) => {
      const ray = new RAPIER.Ray({ x, y: ceiling, z }, { x: 0, y: -1, z: 0 });
      const hit = world.castRay(ray, 500, false, undefined, undefined, undefined, undefined,
        collider => support.has(collider.handle));
      return hit ? ceiling - hit.timeOfImpact : undefined;
    };
    const sweep = new AircraftCollision(world, collider => support.has(collider.handle), () => traffic).sweep;
    fleet.refresh({ groundAt, sweep, loaded: () => false });
    assert.ok(traffic.every(vehicle => !vehicle.active));
    fleet.refresh({ groundAt, sweep, loaded: () => true });
    assert.equal(traffic.length, replicaAirfields.flatMap(field => field.stands).length);
    assert.deepEqual(traffic.filter(vehicle => !vehicle.active).map(vehicle => vehicle.id), []);
    assert.ok(traffic.every(vehicle => vehicle.kind === 'Plane' && Number.isFinite(vehicle.bodyHeight)));
    const plane = traffic[0];
    const movedColor = plane.color;
    const movedX = plane.x + 16;
    fleet.reset();
    assert.equal(fleet.restore(movedX, plane.z + 30, plane.yaw, movedColor,
      { groundAt, sweep, loaded: () => true }, plane.id), plane);
    assert.equal(plane.takenFromStreet, true);
    const moved = plane.x;
    fleet.refresh({ groundAt, sweep, loaded: () => true });
    assert.equal(plane.x, movedX);
    assert.equal(plane.x, moved);
    assert.equal(traffic.filter(vehicle => vehicle.active && vehicle.color === movedColor).length, 1);
    fleet.reset();
    fleet.refresh({ groundAt, sweep, loaded: () => true });
    assert.equal(plane.x, replicaAirfields[0].stands[0][0]);
  } finally { world.free(); }
});

test('both aircraft react on the first 60 Hz control tick and quickly reverse steer or brake', () => {
  const openAir={ ...ground, groundAt: () => -50 };
  for(const [kind,minimumTurn] of [['Plane',1.17],['Courier',1.43]]) {
    const vehicle=new Vehicle(0).place(kind,0,0,0);
    const flight=new VehicleFlight();
    flight.toggle(vehicle,ground);
    vehicle.speed=24;
    advance(flight,vehicle,{throttle:1,climb:true},1,openAir);
    assert.equal(vehicle.airborne,true);
    assert.ok(vehicle.speed>24.26);
    const startYaw=vehicle.yaw;
    advance(flight,vehicle,{steer:1,throttle:1},1,openAir);
    assert.ok(vehicle.yaw>=startYaw+minimumTurn/60);
    assert.ok(vehicle.roll<-.05);
    const priorYaw=vehicle.yaw,priorSpeed=vehicle.speed;
    advance(flight,vehicle,{steer:-1,brake:1},1,openAir);
    assert.ok(vehicle.yaw<=priorYaw-minimumTurn/60);
    assert.ok(vehicle.speed<priorSpeed-.5);
  }
});
