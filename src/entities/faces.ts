import type {Models} from './models';

/** Face detail colors: dark eyes, hair-toned brows, a soft mouth. */
export const EYE = 0x2a211d, BROW = 0x3b2b22, MOUTH = 0x8c4a42;
const BLINK_PERIOD = 3.9, BLINK_LENGTH = .14;

/** Eye openness 0..1: brief closes every few seconds, staggered per person. */
export function blink(time: number, seed: number) {
  const period = BLINK_PERIOD + (seed % 5) * .37;
  const phase = ((time + seed * 1.618) % period + period) % period;
  if (phase >= BLINK_LENGTH) return 1;
  const t = phase / BLINK_LENGTH;
  return Math.max(.12, Math.abs(1 - 2 * t));
}

/** Slow side-to-side weight shift for people standing still (fades out when walking). */
export function idleShift(time: number, seed: number, pace: number) {
  const rest = Math.max(0, 1 - pace * 2.5);
  const t = time * .42 + seed * .9;
  // Mostly hold one hip, then transfer weight: a smoothed square wave.
  const wave = Math.tanh(Math.sin(t) * 2.6) / Math.tanh(2.6);
  return {hip: wave * .028 * rest, roll: -wave * .035 * rest};
}

/** Mouth width/height for a few cheap expressions keyed by seed. */
export function mouthShape(seed: number, talking = 0) {
  const kind = seed % 3; // 0 smile, 1 neutral, 2 small "o"
  const w = kind === 2 ? .032 : kind === 0 ? .066 : .054;
  const h = kind === 2 ? .024 : .012;
  return {w, h: h + talking * .02, smile: kind === 0 ? .1 : 0};
}

/**
 * Draw eyes, brows and a mouth on a forward-facing head in the current
 * Models frame. All parts are box instances: no new draw calls.
 */
export function drawFace(m: Models, x: number, eyeY: number, surfaceZ: number, scale: number, seed: number, time: number, nod = 0, turn = 0) {
  const open = blink(time, seed);
  const browLift = Math.sin(time * .7 + seed) > .93 ? .008 : 0;
  const mouth = mouthShape(seed);
  const s = scale, side = Math.sin(turn) * .05 * s;
  for (let k = -1; k <= 1; k += 2) {
    const ex = x + k * .052 * s + side;
    m.part('box', ex, eyeY, surfaceZ, .034 * s, .03 * s * open, .02 * s, EYE, nod, turn);
    m.part('box', ex, eyeY + (.04 + browLift) * s, surfaceZ - .004 * s, .05 * s, .011 * s, .018 * s, BROW, nod, turn, -k * .12);
    if (mouth.smile) m.part('box', x + k * .026 * s + side, eyeY - .085 * s, surfaceZ - .012 * s, .024 * s, .011 * s, .016 * s, MOUTH, nod, turn, k * .38);
  }
  if (!mouth.smile) m.part('box', x + side, eyeY - .088 * s, surfaceZ - .012 * s, mouth.w * s, mouth.h * s, .016 * s, MOUTH, nod, turn);
}
