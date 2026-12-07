import type {Models} from './models';

const blinkTimes = [2.9, 7.2, 11.5, 11.78, 16.7] as const;
const cycle = 20.1;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Staggered blinks with a brief double blink, a settling glance, and restrained idle breath. */
export function faceMotion(time: number, seed: number, pace: number) {
  const phase = ((time + seed * 1.16) % cycle + cycle) % cycle;
  let closed = 0;
  for (const at of blinkTimes) {
    const elapsed = phase - at;
    if (elapsed >= 0 && elapsed < .19) {
      closed = elapsed < .072 ? smooth(elapsed / .072) : smooth((.19 - elapsed) / .118);
      break;
    }
  }
  const rest = 1 - Math.min(1, pace);
  return {
    open: 1 - .94 * closed,
    glance: Math.tanh(Math.sin(time * .85 + seed * 1.04) * 2.7) * (.004 + .004 * rest),
    breath: Math.sin(time * 1.75 + seed * .79) * .007 * rest,
    brows: Math.sin(time * .63 + seed * .68) * .004 * rest,
    mouth: Math.sin(time * .44 + seed) * .003 * rest,
  };
}

type HeadPose = {
  x: number; y: number; z: number; yaw: number; roll: number; width: number; length: number;
  skin: number; hair?: number; bareHead?: boolean; seed: number; time: number; pace: number;
};

function shade(color: number, ratio: number) {
  const red = Math.min(255, Math.round((color >> 16) * ratio));
  const green = Math.min(255, Math.round(((color >> 8) & 255) * ratio));
  const blue = Math.min(255, Math.round((color & 255) * ratio));
  return (red << 16) | (green << 8) | blue;
}

/** Uses the already visible round and box batches. All coordinates are relative to the head. */
export function drawDetailedFace(m: Models, pose: HeadPose) {
  const {x, y, z, yaw, roll, width, length, skin, hair, bareHead, seed, time, pace} = pose;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const motion = faceMotion(time, seed, pace);
  const shadow = shade(skin, .86), cheek = shade(skin, 1.025), lip = shade(skin, .80);
  const brow = hair === undefined ? 0x47322a : shade(hair, 1.15);
  const put = (shape: 'round' | 'box', u: number, v: number, d: number,
    w: number, h: number, depth: number, tint: number, tilt = 0) => {
    const across = u * width;
    m.part(shape, x + across * cos + d * sin, y + v * length + motion.breath, z - across * sin + d * cos,
      w * width, h * length, depth, tint, 0, yaw, roll + tilt);
  };

  put('round', 0, .006, .009, .142, .166, .133, skin);
  put('round', 0, -.065, .002, .111, .098, .112, skin);
  const compact = m.compactFaceDetail;
  if (!compact) put('round', 0, .002, .118, .015, .034, .023, skin);
  put('round', 0, -.029, .143, .020, .017, .017, cheek);
  put('round', 0, -.081 + motion.mouth, .116, .040, .006, .011, lip);
  if (!compact) put('round', 0, -.090 + motion.mouth, .116, .031, .005, .008, shade(skin, .95));

  for (const side of [-1, 1]) {
    put('round', side * .134, -.024, -.004, .028, .045, .033, skin, side * .2);
    if (!compact) {
      put('round', side * .147, -.023, .014, .012, .028, .017, shadow, side * .28);
      put('round', side * .054, .024, .123, .033, .016, .014, shadow);
    }
    put('round', side * .054, .023, .133, .025, .009 * motion.open, .007, 0xcfc4b8);
    put('round', side * .054 + motion.glance, .024, .140, .010, .008 * motion.open, .004, 0x382b24);
    put('box', side * .054, .036 - .013 * (1 - motion.open), .134,
      .051, .006, .009, shade(skin, .93), side * .055);
    put('round', side * .057, .059 + motion.brows, .128, .029, .005, .008, brow, side * .11);
  }

  if (hair !== undefined) {
    if (bareHead) put('round', 0, .098, -.038, .148, .105, .128, hair);
    const light = shade(hair, 1.18);
    put('round', -.049, .145, -.04, .067, .021, .085, light, -.11);
    if (!compact) put('round', .035, .153, -.045, .065, .019, .086, shade(hair, 1.09), .09);
  }
}
