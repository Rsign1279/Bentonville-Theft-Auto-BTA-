import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { aircraftFootprint } from '../entities/aircraftModel';
import { Vehicle } from '../entities/vehicle';
import type { FlightWorld } from '../systems/vehicleFlight';

type Stand = readonly [x: number, z: number, yaw: number];
type Airfield = { id: string; name: string; x: number; z: number; stands: readonly Stand[] };

// The archive stops short of XNA. This separate, compact game airfield uses
// original scenery and a public location marker; its layout is fictional.
export const xnaApron = {
  x: -8240, z: 9180, surfaceY: 38,
  bounds: { minX: -8470, maxX: -8010, minZ: 9060, maxZ: 9300 },
} as const;

export const replicaAirfields: readonly Airfield[] = [
  { id: 'thaden', name: 'Thaden Field', x: -495, z: 1537,
    stands: [[-519, 1537, 0], [-495, 1537, 0]] },
  { id: 'sugar-creek', name: 'Sugar Creek Airfield', x: 3598, z: -4574,
    stands: [[3581, -4574, Math.PI], [3598, -4574, Math.PI]] },
  { id: 'xna', name: 'XNA Arcade Airfield', x: xnaApron.x, z: xnaApron.z,
    stands: [[-8300, 9220, -Math.PI / 2], [-8275, 9238, -Math.PI / 2], [-8250, 9256, -Math.PI / 2]] },
];

const fleetPaint = [0x2e637d, 0xb3743c, 0x9e3e36, 0x4d7151, 0x566d83, 0xb99149, 0x5a5674];
type AircraftSlot = { vehicle: Vehicle; stand: Stand; placed: boolean };

export class ReplicaAircraftFleet {
  private readonly slots: AircraftSlot[];

  constructor(traffic: Vehicle[]) {
    this.slots = replicaAirfields.flatMap(field => field.stands).map((stand, offset) => {
      const vehicle = new Vehicle(2000 + offset);
      vehicle.kind = 'Plane';
      return { vehicle, stand, placed: false };
    });
    traffic.push(...this.slots.map(slot => slot.vehicle));
  }

  reset() {
    for (const slot of this.slots) {
      slot.vehicle.active = slot.vehicle.occupied = slot.vehicle.airborne = false;
      slot.placed = false;
    }
  }

  /** Only install stands against resident collision. Moved planes stay moved. */
  refresh(world: FlightWorld) {
    for (const slot of this.slots) {
      if (slot.placed) continue;
      const { stand: [x, z, yaw], vehicle } = slot;
      this.place(slot, x, z, yaw, fleetPaint[vehicle.id - 2000], world);
    }
  }

  /** Restore a saved aircraft in its existing fleet slot instead of cloning it. */
  restore(x: number, z: number, yaw: number, color: number, world: FlightWorld, id?: number) {
    const slot = this.slots.find(slot => slot.vehicle.id === id) ?? this.slots[fleetPaint.indexOf(color)];
    if (!slot) return;
    const aircraft = this.place(slot, x, z, yaw, color, world);
    if (aircraft) aircraft.takenFromStreet = true;
    return aircraft;
  }

  private place(slot: AircraftSlot, x: number, z: number, yaw: number, color: number, world: FlightWorld) {
    if (!world.loaded(x, z)) return;
    const floor = world.groundAt(x, z, 200);
    if (floor === undefined || world.landable?.(x, z, floor) === false) return;
    const pose = { x, y: floor + .055, z, yaw, pitch: 0, roll: 0 };
    const { vehicle } = slot;
    if (world.sweep(vehicle, pose, pose)) return;
    vehicle.place('Plane', x, z, yaw);
    vehicle.bodyHeight = pose.y;
    vehicle.color = color;
    slot.placed = true;
    return vehicle;
  }
}

type Primitive = readonly [x: number, y: number, z: number, width: number, height: number, length: number];

export function buildXnaApron(): Group {
  const group = new Group();
  group.name = 'Original XNA arcade airfield';
  const { x, z, surfaceY: y, bounds } = xnaApron;
  const geometry = new BoxGeometry();
  const matrix = new Matrix4();
  const fill = (color: number, pieces: readonly Primitive[], emissive = 0x000000, depth = 0) => {
    const material = new MeshStandardMaterial({ color, roughness: .93, emissive, emissiveIntensity: .35,
      polygonOffset:depth!==0,polygonOffsetFactor:depth,polygonOffsetUnits:depth });
    const mesh = new InstancedMesh(geometry, material, pieces.length);
    for (const [index, [px, py, pz, width, height, length]] of pieces.entries()) {
      matrix.makeScale(width, height, length).setPosition(px, py, pz);
      mesh.setMatrixAt(index, matrix);
    }
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  fill(0x758054, [[x, y - 3, z, bounds.maxX - bounds.minX, 6, bounds.maxZ - bounds.minZ]]);
  fill(0x3f4545, [[x, y + .004, z - 39, 401, .008, 30]],0,-4);
  fill(0x575c5a, [[x - 29, y + .004, z + 57, 190, .008, 93], [x - 112, y + .004, z - 1, 18, .008, 45]],0,-4);
  const white: Primitive[] = [], amber: Primitive[] = [], lamps: Primitive[] = [];
  for (let i = -9; i <= 9; i++) {
    white.push([x + i * 19, y + .012, z - 39, 8, .008, .36]);
    for (const side of [-1, 1]) lamps.push([x + i * 20, y + .027, z - 39 + side * 15.4, .16, .05, .16]);
  }
  for (const side of [-1, 1]) white.push([x, y + .012, z - 39 + side * 13.4, 394, .008, .25]);
  for (const [sx, sz] of replicaAirfields[2].stands) {
    amber.push([sx, y + .012, sz, aircraftFootprint.length + 3, .008, .2]);
    for (const offset of [-1, 1]) {
      amber.push([sx + 6, y + .012, sz + offset * 6.4, 4, .008, .2]);
      amber.push([sx + 8, y + .012, sz + offset * 4.4, .2, .008, 4]);
    }
  }
  fill(0xdedbd1, white,0,-8);
  fill(0xd6ac48, amber,0,-8);
  fill(0x99c8d9, lamps, 0x64aabe);
  return group;
}
