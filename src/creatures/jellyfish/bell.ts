/**
 * CPU mirror of the GLSL bell surface in shaders/jellyfishCommon.ts.
 * Used to anchor tentacles / oral arms and to sample particles by area.
 * Keep the two implementations in sync.
 */
import * as THREE from 'three';
import { fract, smoothstep } from '../../animation/periodic';

export function pulseShape(p: number): number {
  const k = 0.3;
  if (p < k) {
    const x = Math.sin((Math.PI * 0.5 * p) / k);
    return x * x;
  }
  const x = (p - k) / (1 - k);
  const s = x * x * (3 - 2 * x);
  return Math.pow(1 - s, 1.6);
}

/** Contraction at azimuth a: the wave starts at the pacemaker and travels round. */
export function contractionAt(phaseFrac: number, a: number, pacemaker: number): number {
  const d = 0.05 * (0.5 - 0.5 * Math.cos(a - pacemaker));
  return pulseShape(fract(phaseFrac - d));
}

export interface BellParams {
  expansion: number;
  lobes: number;
  wob: number;
}

export function bellOuter(s: number, a: number, c: number, bp: BellParams, out: THREE.Vector3): THREE.Vector3 {
  const thetaMax = 1.62 + (1.95 - 1.62) * c;
  const th = s * thetaMax;
  const width = (1.0 + (0.8 - 1.0) * c) * bp.expansion;
  const height = 0.62 + (0.86 - 0.62) * c;
  let r = width * Math.sin(th);
  let y = height * Math.cos(th);
  const m = smoothstep(0.7, 1.0, s);
  const m2 = m * m;
  r += m2 * (0.1 + (-0.07 - 0.1) * c);
  y -= m2 * (0.03 + (0.12 - 0.03) * c);
  r *= 1.0 + 0.028 * m * Math.cos(a * bp.lobes);
  y += 0.018 * m * Math.cos(a * bp.lobes);
  r *= 1.0 + 0.012 * s * Math.sin(a * 3.0 + bp.wob);
  return out.set(r * Math.cos(a), y, r * Math.sin(a));
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _ds = new THREE.Vector3();
const _da = new THREE.Vector3();
const _n = new THREE.Vector3();

export function bellThickness(s: number, c: number): number {
  return (0.2 + (0.025 - 0.2) * Math.pow(s, 0.8)) * (1.0 - 0.3 * c);
}

/** Point on the bell: w = 0 exumbrella surface, w = 1 subumbrella surface. */
export function bellPoint(
  s: number,
  a: number,
  w: number,
  c: number,
  bp: BellParams,
  out: THREE.Vector3,
  normalOut?: THREE.Vector3,
): THREE.Vector3 {
  bellOuter(s, a, c, bp, out);
  const e = 0.004;
  const se = Math.max(s, 0.02);
  bellOuter(Math.min(se + e, 1), a, c, bp, _a);
  bellOuter(Math.max(se - e, 0), a, c, bp, _b);
  _ds.subVectors(_a, _b);
  bellOuter(se, a + e, c, bp, _a);
  bellOuter(se, a - e, c, bp, _b);
  _da.subVectors(_a, _b);
  _n.crossVectors(_da, _ds).normalize();
  if (_n.dot(out) < 0) _n.negate();
  if (normalOut) normalOut.copy(_n);
  return out.addScaledVector(_n, -bellThickness(s, c) * w);
}
