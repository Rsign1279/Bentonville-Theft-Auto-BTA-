/** XNA's former decorative aircraft use their original stands, paint and wheelbase. */
export const xnaReserveStands = [
  { id: 2010, x: 107, z: 28, yaw: 2.97, scale: 1.29, color: 0xfffafa },
  { id: 2011, x: 130, z: 26, yaw: 3.28, scale: 1.12, color: 0xcde0e5 },
  { id: 2012, x: 155, z: 27, yaw: 3.06, scale: 1.44, color: 0xe5e1cb },
] as const;

export function reserveAirframe(id: number): (typeof xnaReserveStands)[number] | undefined {
  return xnaReserveStands[id - xnaReserveStands[0].id];
}
