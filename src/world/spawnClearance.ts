/**
 * Spawn camera clearance. A walking start must never put the chase camera against or inside a wall,
 * so every replica spawn / respawn / mission start picks a nearby pose with a clear lens.
 * Pure: the world is injected as a swept-segment cast (fraction 0..1 of the segment travelled before a hit),
 * so the same code runs in the game (collision world) and in node tests (axis-aligned boxes).
 */
export type Cast = (x: number, y: number, z: number, toX: number, toY: number, toZ: number) => number;

export interface ViewPose { x: number; z: number; yaw: number }
export interface ViewMetrics {
  /** Fraction of the head-to-camera boom that is unobstructed (1 = whole boom free). */
  boom: number;
  /** Nearest wall to the camera eye in any horizontal direction, metres (capped at EYE_PROBE). */
  eyeMargin: number;
  /** Nearest wall to the walker's shoulders in any direction, metres (capped at BODY_PROBE). */
  lateral: number;
  /** Distance to the nearest building across the lens frustum (rays at eye level and above). */
  nearest: number;
  /** Median of the frustum ray distances, metres (capped at VIEW_RANGE). */
  median: number;
  /** Fraction of frustum rays that end in a wall closer than NEAR_WALL. */
  wallFraction: number;
}

export const VIEW_RANGE = 40, EYE_PROBE = 3, BODY_PROBE = 3, NEAR_WALL = 6;
export const SAVE_CAMERA_SEARCH = 6;
/** Foot follow camera (src/core/followCamera.ts): 3.65 m boom, shoulder offset .61, pitch .19 default. */
const BOOM = 3.65, SIDE = .61, ELEVATION = .14 + .19, HEAD = 1.49 + .35, CHEST = 1.2;
const FOV_V = 59 * Math.PI / 180, ASPECT = 16 / 9;

export const eyeFor = (x: number, y: number, z: number, yaw: number) => {
  const sin = Math.sin(yaw), cos = Math.cos(yaw), reach = BOOM * Math.cos(ELEVATION);
  return {
    x: x - sin * reach - cos * SIDE, y: y + HEAD + BOOM * Math.sin(ELEVATION), z: z - cos * reach + sin * SIDE,
    headY: y + HEAD,
  };
};

const ring = (cast: Cast, x: number, y: number, z: number, radius: number, rays = 12) => {
  let nearest = radius;
  for (let i = 0; i < rays; i++) {
    const a = i * 2 * Math.PI / rays;
    nearest = Math.min(nearest, radius * cast(x, y, z, x + Math.sin(a) * radius, y, z + Math.cos(a) * radius));
  }
  return nearest;
};

/** Frustum rays (7 columns x 3 rows from level to 18 degrees up) from the eye along the aim direction. */
export function frustumRays(cast: Cast, eye: {x: number; y: number; z: number}, yaw: number, pitch = 0, range = VIEW_RANGE, aspect = ASPECT) {
  const hHalf = Math.atan(Math.tan(FOV_V / 2) * aspect);
  const out: number[] = [];
  for (let c = 0; c < 7; c++) {
    const az = yaw + (c / 3 - 1) * hHalf;
    for (const up of [0, .16, .32]) {
      const el = pitch + up, h = Math.cos(el);
      out.push(range * cast(eye.x, eye.y, eye.z, eye.x + Math.sin(az) * h * range, eye.y + Math.sin(el) * range, eye.z + Math.cos(az) * h * range));
    }
  }
  return out;
}

export function measureView(cast: Cast, x: number, groundY: number, z: number, yaw: number): ViewMetrics {
  const eye = eyeFor(x, groundY, z, yaw);
  const boom = cast(x, eye.headY, z, eye.x, eye.y, eye.z);
  const eyeMargin = ring(cast, eye.x, eye.y, eye.z, EYE_PROBE);
  const lateral = ring(cast, x, groundY + CHEST, z, BODY_PROBE);
  const rays = frustumRays(cast, eye, yaw, -.06).sort((a, b) => a - b);
  return {
    boom, eyeMargin, lateral, nearest: rays[0], median: rays[rays.length >> 1],
    wallFraction: rays.filter(d => d < NEAR_WALL).length / rays.length,
  };
}

/** Metrics for the real, already placed camera (used by the browser verifier). */
export function measureCamera(cast: Cast, eye: {x: number; y: number; z: number}, yaw: number, pitch: number, aspect = ASPECT) {
  const rays = frustumRays(cast, eye, yaw, pitch, VIEW_RANGE, aspect).sort((a, b) => a - b);
  return {
    eyeMargin: ring(cast, eye.x, eye.y, eye.z, EYE_PROBE), nearest: rays[0], median: rays[rays.length >> 1],
    wallFraction: rays.filter(d => d < NEAR_WALL).length / rays.length,
  };
}
/** The placed camera is neither against a wall (near plane) nor looking into one. */
export const cameraOk = (m: ReturnType<typeof measureCamera>) =>
  m.eyeMargin >= 1.5 && m.nearest >= 2.5 && m.median >= 9 && m.wallFraction <= .25;

/** A lens that is free to look through: whole boom, eye off the wall, shoulders off the wall, open street ahead. */
export const clearView = (m: ViewMetrics) =>
  m.boom >= .999 && m.eyeMargin >= 2 && m.lateral >= 2 && m.nearest >= 3 && m.median >= 16 && m.wallFraction <= .15;

/** Larger is better; only meaningful between clear views. */
export const viewScore = (m: ViewMetrics) =>
  Math.min(m.median, 40) + 3 * Math.min(m.lateral, 3) + 2 * Math.min(m.eyeMargin, 3) - 30 * m.wallFraction;

export interface ClearPoseOptions {
  cast: Cast;
  /** Walkable standing height at x,z, or undefined when it is not standable (no ground, water, inside a shell). */
  stand: (x: number, z: number) => number | undefined;
  /** Optional veto, for example "keep the player on this side of a campus". */
  allowed?: (x: number, z: number) => boolean;
  /** A saved location only needs a usable camera. Keep it whenever possible. */
  keepUsable?: boolean;
  maxMove?: number;
}
export interface ClearPose extends ViewPose { y: number; moved: number; metrics: ViewMetrics; adjusted: boolean; clear: boolean }

/** Keep a local collision correction on the saved level. A remote spawn recovery uses its own floor. */
export function savedCameraFloor(saved: {x:number;z:number;floor?:number}, x:number, z:number) {
  return Math.hypot(x-saved.x,z-saved.z) <= SAVE_CAMERA_SEARCH ? saved.floor : undefined;
}

const YAW_STEPS = 24;

/** Look away from an obstruction using the smallest orbit change. The restored vehicle remains where it was. */
export function clearChaseYaw(heading:number, clearAt:(yaw:number)=>boolean) {
  for(let step=0;step<YAW_STEPS;step++){
    const yaw=heading+(step&1?-1:1)*Math.ceil(step/2)*2*Math.PI/YAW_STEPS;
    if(clearAt(yaw))return yaw;
  }
  return heading;
}

/**
 * Keeps the requested pose when its camera is clear. Otherwise searches rings of growing radius around it
 * (nearest first) and, at each standable point, headings in 15 degree steps (the requested heading first),
 * and returns the first ring's best-scoring clear view. When nothing is clear it returns the best-scoring
 * candidate with clear=false so callers can still report it.
 */
export function findClearPose(origin: ViewPose, options: ClearPoseOptions): ClearPose | null {
  const {cast, stand, allowed, keepUsable, maxMove = 20} = options;
  const isClear = (m: ViewMetrics) =>
    clearView(m) || (!!keepUsable && m.boom >= .999 && cameraOk(m));
  const at = (x: number, z: number, yaw: number) => {
    const y = stand(x, z);
    return y === undefined || (allowed && !allowed(x, z)) ? null : {y, metrics: measureView(cast, x, y, z, yaw)};
  };
  const first = at(origin.x, origin.z, origin.yaw);
  if (first && isClear(first.metrics)) return {...origin, y: first.y, moved: 0, metrics: first.metrics, adjusted: false, clear: true};
  let best: ClearPose | null = null, bestScore = -Infinity;
  for (const reach of [0, 1, 2, 3, 4.5, 6, 8, 11, 15, 20]) {
    if (reach > maxMove) break;
    const spokes = reach === 0 ? 1 : Math.min(24, Math.round(reach * 3) + 8);
    let ringBest: ClearPose | null = null, ringScore = -Infinity;
    for (let s = 0; s < spokes; s++) {
      const a = origin.yaw + s * 2 * Math.PI / spokes, x = origin.x + Math.sin(a) * reach, z = origin.z + Math.cos(a) * reach;
      const y = stand(x, z);
      if (y === undefined || (allowed && !allowed(x, z))) continue;
      // New starts need space around the walker as well as the lens.
      if (!keepUsable && ring(cast, x, y + CHEST, z, BODY_PROBE) < 2) continue;
      for (let k = 0; k < YAW_STEPS; k++) {
        const yaw = origin.yaw + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 2 * Math.PI / YAW_STEPS;
        const metrics = measureView(cast, x, y, z, yaw), clear = isClear(metrics);
        // Prefer the requested heading, then a close position, then the most open view.
        const score = viewScore(metrics) - Math.abs(Math.atan2(Math.sin(yaw - origin.yaw), Math.cos(yaw - origin.yaw))) * 2 - reach * .5 + (clear ? 1000 : 0);
        if (score > ringScore) { ringScore = score; ringBest = {x, z, yaw, y, moved: reach, metrics, adjusted: true, clear}; }
        if (clear && k === 0 && reach === 0) break;
      }
    }
    if (ringBest && ringBest.clear) return ringBest;
    if (ringBest && ringScore > bestScore) { bestScore = ringScore; best = ringBest; }
  }
  return best;
}

/** Axis-aligned box world for tests and tools: boxes are [minX, minZ, maxX, maxZ, height]. */
export const boxCast = (boxes: readonly (readonly [number, number, number, number, number])[], ground = 0): Cast =>
  (x, y, z, toX, toY, toZ) => {
    let best = 1;
    for (const [x0, z0, x1, z1, h] of boxes) {
      let lo = 0, hi = 1;
      for (const [o, d, a, b] of [[x, toX - x, x0, x1], [z, toZ - z, z0, z1], [y, toY - y, ground - 1, ground + h]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < a || o > b) { lo = 2; break; } continue; }
        let t0 = (a - o) / d, t1 = (b - o) / d;
        if (t0 > t1) [t0, t1] = [t1, t0];
        lo = Math.max(lo, t0); hi = Math.min(hi, t1);
        if (lo > hi) break;
      }
      if (lo <= hi && lo < best) best = Math.max(0, lo);
    }
    return best;
  };
