import * as THREE from 'three';
import { angle, fract, osc, smoothstep, TimeBasis } from '../../animation/periodic';
import { contractionAt } from './bell';
import type { JellyDesign } from './params';

export interface BodyState {
  phase: number; // pulse phase in cycles (unbounded)
  phaseFrac: number;
  contraction: number; // at the pacemaker
  wander: THREE.Vector3; // low-frequency drift (camera frames this)
  pos: THREE.Vector3; // wander + pulse lift
  quat: THREE.Quaternion;
  expansion: number; // slow shape adaptation: bell diameter
  extension: number; // tentacle extension (jellies retract them)
  glow: number; // bioluminescent intensity
  curl: number; // oral arm spiral
  wob: number; // periodic angle for shader micro motion
}

export function makeState(): BodyState {
  return {
    phase: 0,
    phaseFrac: 0,
    contraction: 0,
    wander: new THREE.Vector3(),
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    expansion: 1,
    extension: 1,
    glow: 1,
    curl: 0,
    wob: 0,
  };
}

const _euler = new THREE.Euler();

/**
 * Jet-propulsion lift: rises through the power stroke and the coast that follows,
 * then sinks slowly while the bell refills. Zero value and slope at both ends.
 */
function liftShape(p: number): number {
  return p < 0.45 ? smoothstep(0, 0.45, p) : 1 - smoothstep(0.45, 1, p);
}

export class JellyMotion {
  constructor(public design: JellyDesign, public basis: TimeBasis) {}

  /** Pulses per loop in loop mode (30 s / 12 = 2.5 s period). */
  pulsesPerLoop = 12;

  phase(t: number): number {
    const ph = this.design.motionPhases;
    if (this.basis.loop) return (t * this.pulsesPerLoop) / this.basis.duration;
    // Slowly varying pulse rate, monotonic (rate 0.385 +/- 0.015 Hz).
    return t / 2.6 + 0.35 * Math.sin(0.043 * t + ph[0]);
  }

  state(t: number, out: BodyState): BodyState {
    const b = this.basis;
    const ph = this.design.motionPhases;
    const phase = this.phase(t);
    const pf = fract(phase);
    out.phase = phase;
    out.phaseFrac = pf;
    out.contraction = contractionAt(pf, this.design.pacemaker, this.design.pacemaker);

    out.wander.set(
      0.55 * osc(b, t, 1, 0.071, ph[1]) + 0.15 * osc(b, t, 3, 0.19, ph[2]),
      0.3 * osc(b, t, 1, 0.053, ph[3]) + 0.1 * osc(b, t, 2, 0.13, ph[4]),
      0.45 * osc(b, t, 1, 0.061, ph[5]) + 0.12 * osc(b, t, 2, 0.17, ph[6]),
    );
    out.pos.copy(out.wander);
    out.pos.y += 0.13 * liftShape(pf);

    // Tilt toward drift direction plus a slight rock with each stroke.
    const rock = 0.03 * Math.sin(phase * Math.PI * 2 + 0.6);
    const tx = 0.13 * osc(b, t, 1, 0.047, ph[7]) + 0.04 * osc(b, t, 2, 0.11, ph[8]) + rock;
    const tz = 0.13 * osc(b, t, 1, 0.059, ph[9]) + 0.04 * osc(b, t, 3, 0.15, ph[10]);
    const yaw = 0.55 * osc(b, t, 1, 0.023, ph[11]);
    _euler.set(tx, yaw, tz, 'YXZ');
    out.quat.setFromEuler(_euler);

    out.expansion = 1 + 0.035 * osc(b, t, 1, 0.09, ph[12]);
    out.extension = 0.86 + 0.14 * osc(b, t, 2, 0.077, ph[13]);
    out.glow = 0.9 + 0.12 * osc(b, t, 3, 0.21, ph[14]) + 0.05 * osc(b, t, 5, 0.37, ph[15]);
    out.curl = 0.5 + 0.5 * osc(b, t, 1, 0.041, ph[16]);
    out.wob = angle(b, t, 1, 0.21) % (Math.PI * 2);
    return out;
  }

  /** Smooth ambient current field (world space), used for appendage drift. */
  current(p: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 {
    const b = this.basis;
    const ph = this.design.motionPhases;
    const a1 = angle(b, t, 1, 0.11) + ph[17];
    const a2 = angle(b, t, 2, 0.23) + ph[18];
    const a3 = angle(b, t, 1, 0.13) + ph[19];
    const a4 = angle(b, t, 3, 0.29) + ph[20];
    const a5 = angle(b, t, 1, 0.07) + ph[21];
    return out.set(
      0.22 * Math.sin(0.35 * p.y + a1) + 0.08 * Math.sin(0.9 * p.z + a2),
      0.04 * Math.sin(0.5 * p.x + 0.4 * p.z + a5),
      0.2 * Math.sin(0.31 * p.y + 1.7 + a3) + 0.07 * Math.sin(0.8 * p.x + a4),
    );
  }
}
