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
  readonly hairStyle?: 'cap' | 'short' | 'long' | 'curly' | 'tied';
  readonly hairLength?: number;
  readonly height?: number;
  readonly bodyWidth?: number;
  readonly faceWidth?: number;
  readonly faceLength?: number;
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
  const width = look.faceWidth ?? 1, length = look.faceLength ?? 1;
  const curly = look.hairStyle === 'curly';
  const crown = curly ? .098 : .072, crownLength = curly ? .126 : .113;
  m.part('round', x - sin * .037, y + crown * length, z - cos * .037,
    .151 * width, crownLength * length, .132, tint, .05, yaw, roll);
  if (curly) {
    for (const side of [-1, 1]) {
      const across = side * .066 * width;
      m.part('round', x + cos * across + sin * .036, y + .121 * length, z - sin * across + cos * .036,
        .088 * width, .078, .072, tint, .02, yaw, roll);
      m.part('round', x + cos * across - sin * .057, y + .13 * length, z - sin * across - cos * .057,
        .085 * width, .078, .083, tint, .07, yaw, roll);
    }
  }
  if (look.hairStyle === 'tied') {
    m.part('round', x - sin * .166, y - .064, z - cos * .166, .063, .058, .061, look.trim, .1, yaw, roll);
    m.part('round', x - sin * .191 + cos * flow * .07, y - .163, z - cos * .191 - sin * flow * .07,
      .068, .138, .062, tint, .26 + flow, yaw, roll + flow);
  }
  if (look.hairStyle !== 'long') return;

  const drape = look.hairLength ?? 1;
  const extension = drape - 1;
  const centerBack = .111 + extension * .11, endsBack = .113 + extension * .23;
  // Keep the longer tips behind the shoulder line when the lead runs or rides.
  const sway = extension ? Math.max(-.25, Math.min(.25, flow)) : flow;
  m.part('round', x - sin * centerBack, y - .122 * drape, z - cos * centerBack,
    .127, .228 * drape, .074, tint, .09 + sway, yaw, roll);
  for (const side of [-1, 1]) {
    const across = side * .094 * width + sway * .07;
    m.part('round', x + cos * across - sin * endsBack, y - .228 * drape, z - sin * across - cos * endsBack,
      .069, .215 * drape, .083, tint, .1 + sway * .6, yaw, roll + side * .09 + sway);
  }
}
