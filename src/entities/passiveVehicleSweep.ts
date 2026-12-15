import {angleDelta} from '../core/time';
import type {Vehicle} from './vehicle';

type VehicleShape = Pick<Vehicle, 'kind' | 'x' | 'z' | 'yaw' | 'bodyHeight'>;

const hulls: Readonly<Record<string, readonly [halfWidth: number, halfLength: number]>> = {
  Courier: [1.01, 2.175],
  Wagon: [1.03, 2.275],
  Pickup: [1.03, 2.275],
  Sprint: [.99, 2.125],
  GT: [1.025, 2.20],
  Patrol: [1.02, 2.21],
  Bus: [1.36, 4.22],
  Bike: [.39, .99],
};
const separated = .008;

function halfExtents(kind: string) { return hulls[kind] ?? hulls.Courier; }

/** Sweeps the traffic car's oriented footprint against another vehicle.
 * The yaw envelope covers the full turn while the car moves between ticks. */
export function sweepPassiveVehicle(car: VehicleShape, toX: number, toZ: number, toYaw: number,
  other: VehicleShape, limit = 1) {
  if (Math.abs(car.bodyHeight - other.bodyHeight) > 1.65) return limit;
  const dx = toX - car.x, dz = toZ - car.z;
  const rx = other.x - car.x, rz = other.z - car.z;
  const reach = car.kind === 'Bus' || other.kind === 'Bus' ? 9.2 : 5.4;
  if (Math.abs(rx) > reach + Math.abs(dx) || Math.abs(rz) > reach + Math.abs(dz)) return limit;

  const [halfW, halfL] = halfExtents(car.kind);
  const [otherW, otherL] = halfExtents(other.kind);
  const turn = angleDelta(car.yaw, toYaw);
  const middle = car.yaw + turn / 2;
  const fx = Math.sin(middle), fz = Math.cos(middle);
  const gx = Math.sin(other.yaw), gz = Math.cos(other.yaw);
  const aligned = Math.abs(fx * gx + fz * gz), crossed = Math.abs(fx * gz - fz * gx);
  const turnMargin = Math.hypot(halfW, halfL) * Math.abs(turn) / 2;
  const inflate = turnMargin + separated;
  let opens = -Infinity, closes = limit;
  let deepest = -Infinity, outward = 0;

  for (let axis = 0; axis < 4; axis++) {
    let projection: number, velocity: number, radius: number;
    if (axis === 0) {
      projection = rx * fx + rz * fz;
      velocity = dx * fx + dz * fz;
      radius = halfL + otherL * aligned + otherW * crossed;
    } else if (axis === 1) {
      projection = rx * fz - rz * fx;
      velocity = dx * fz - dz * fx;
      radius = halfW + otherW * aligned + otherL * crossed;
    } else if (axis === 2) {
      projection = rx * gx + rz * gz;
      velocity = dx * gx + dz * gz;
      radius = otherL + halfL * aligned + halfW * crossed;
    } else {
      projection = rx * gz - rz * gx;
      velocity = dx * gz - dz * gx;
      radius = otherW + halfW * aligned + halfL * crossed;
    }
    radius += inflate;
    const gap = Math.abs(projection) - radius;
    if (gap > deepest) {
      deepest = gap;
      outward = projection === 0 ? Math.abs(velocity) : -Math.sign(projection) * velocity;
    }
    if (Math.abs(velocity) < 1e-8) {
      if (gap > 0) return limit;
      continue;
    }
    const t0 = (projection - radius) / velocity, t1 = (projection + radius) / velocity;
    opens = Math.max(opens, Math.min(t0, t1));
    closes = Math.min(closes, Math.max(t0, t1));
    if (opens > closes || closes < 0) return limit;
  }
  // A pooled vehicle can start overlapped. Allow a move that pulls it clear,
  // rather than permanently trapping both cars at that starting pose.
  if (deepest <= 0 && outward > turnMargin) return limit;
  return Math.max(0, opens);
}
