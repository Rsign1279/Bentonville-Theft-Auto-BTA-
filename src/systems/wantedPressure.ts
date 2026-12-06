export type ArrestPhase = 'calm' | 'watching' | 'closing' | 'boxed' | 'slipping' | 'capture';

export const ARREST_LIMIT = 3.6;
export const HOLD_SPEED = 3.7;
export const FLEE_SPEED = 5.2;
export const BREAK_SECONDS = 1.2;
export const DRAIN_RATE = 2;
export const FLEE_DRAIN_RATE = 3.4;
export const SIREN_RANGE = 92;

export interface ArrestMeter {
  arrest: number;
  free: number;
}

export interface ArrestStep {
  arrest: number;
  free: number;
  escaping: boolean;
  captured: boolean;
}

export function fillRate(units: number) {
  return units < 1 ? 0 : Math.min(1.6, 0.62 + 0.3 * (units - 1));
}

export function arrestPhase(arrest: number, surrounded: number, stars: number): ArrestPhase {
  if (stars <= 0) return 'calm';
  if (arrest >= ARREST_LIMIT) return 'capture';
  if (surrounded >= 2) return 'boxed';
  if (surrounded === 1) return 'closing';
  return arrest > 0 ? 'slipping' : 'watching';
}

export function stepArrest(meter: ArrestMeter, surrounded: number, speed: number, dt: number): ArrestStep {
  const component = Math.abs(speed) < HOLD_SPEED;
  if (surrounded > 0 && component) {
    const arrest = Math.min(ARREST_LIMIT, meter.arrest + fillRate(surrounded) * dt);
    return { arrest, free: 0, escaping: false, captured: arrest >= ARREST_LIMIT };
  }
  const free = meter.free + dt;
  const escaping = meter.arrest > 0 && Math.abs(speed) >= FLEE_SPEED;
  let arrest = Math.max(0, meter.arrest - (escaping ? FLEE_DRAIN_RATE : DRAIN_RATE) * dt);
  if (free >= BREAK_SECONDS) arrest = 0;
  return { arrest, free, escaping, captured: false };
}

export function sirenLevel(distance: number) {
  if (!Number.isFinite(distance) || distance >= SIREN_RANGE) return 0;
  return Math.max(0, Math.min(1, 1 - distance / SIREN_RANGE));
}

export function patrolSpeed(distance: number, speed: number, tailing: boolean) {
  const pace = Math.abs(speed), chase = Math.min(36, pace + 4.5 + distance * .18);
  if (!tailing) return chase;
  const gap = 3.5 + Math.min(7, pace * .42);
  return Math.max(0, Math.min(chase, pace + (distance - gap) * 1.5));
}
