/**
 * Time basis shared by every animated system.
 *
 * In loop mode every time-dependent quantity is built from integer harmonics of
 * the loop duration, so the state at t = duration is identical to t = 0.
 * In generative mode the same call sites use incommensurate frequencies so the
 * motion never visibly repeats. All state is a pure function of time, which is
 * what makes deterministic frame export possible.
 */
export const TAU = Math.PI * 2;

export interface TimeBasis {
  loop: boolean;
  duration: number; // seconds, loop length
}

/** Phase angle: k-th harmonic in loop mode, free frequency w (rad/s) otherwise. */
export function angle(b: TimeBasis, t: number, k: number, w: number): number {
  return b.loop ? (TAU * k * t) / b.duration : w * t;
}

export function osc(b: TimeBasis, t: number, k: number, w: number, ph: number): number {
  return Math.sin(angle(b, t, k, w) + ph);
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function smootherstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function fract(x: number): number {
  return x - Math.floor(x);
}

export function mod(x: number, m: number): number {
  return ((x % m) + m) % m;
}
