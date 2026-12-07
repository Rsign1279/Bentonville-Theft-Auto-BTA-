import type {Models} from './models';

export interface LeadAppearance {
  readonly variant: number;
  readonly jacket: number;
  readonly trousers: number;
  readonly trim: number;
  readonly cap: number;
  readonly pack: number;
  readonly skin?: number;
  readonly hair?: number;
  readonly hairStyle?: 'cap' | 'short' | 'long';
  readonly height?: number;
  readonly sleeves?: number;
  readonly backpack?: boolean;
}

export const defaultLeadAppearance = {
  variant: 1,
  jacket: 0xc57236,
  trousers: 0x333f42,
  trim: 0xa95a34,
  cap: 0x31565a,
  pack: 0x31494b,
} as const satisfies LeadAppearance;

/** Scalp and loose hair use the same actor batches as the head. */
export function drawLeadHair(m: Models, look: LeadAppearance, x: number, y: number, z: number, yaw: number, roll: number, flow: number) {
  const tint = look.hair ?? 0x493529;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  m.part('round', x - sin * .037, y + .072, z - cos * .037, .151, .113, .132, tint, .05, yaw, roll);
  if (look.hairStyle !== 'long') return;

  m.part('round', x - sin * .111, y - .122, z - cos * .111, .127, .228, .074, tint, .09 + flow, yaw, roll);
  for (const side of [-1, 1]) {
    const across = side * .094 + flow * .07;
    m.part('round', x + cos * across - sin * .113, y - .228, z - sin * across - cos * .113,
      .069, .215, .083, tint, .1 + flow * .6, yaw, roll + side * .09 + flow);
  }
}
