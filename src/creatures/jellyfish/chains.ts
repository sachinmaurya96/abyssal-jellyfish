import * as THREE from 'three';
import { contractionAt, bellPoint, BellParams } from './bell';
import { JellyMotion, makeState } from './motion';
import type { JellyDesign } from './params';

/**
 * Appendage centrelines (oral arms + marginal tentacles).
 *
 * Each sample k at arc length L follows where its root was `lag * L` seconds ago
 * (follow-the-leader), offset along the rest direction the root had at that time.
 * A follow-the-leader length constraint then keeps every segment at its rest
 * length, so appendages swing with inertia but never stretch or detach.
 * Because the body state is a pure function of time, so is every chain, which
 * keeps loop mode exactly periodic and frame export deterministic.
 *
 * Positions are written to a float texture (K columns x rows) that the vertex
 * shader samples with Catmull-Rom interpolation.
 */
export const CHAIN_K = 48;

interface Row {
  kind: 'arm' | 'tentacle';
  angle: number;
  length: number;
  lag: number;
  phase: number;
}

export class ChainSystem {
  readonly rows: Row[] = [];
  readonly data: Float32Array<ArrayBuffer>;
  readonly texture: THREE.DataTexture;
  private st = makeState();
  private tmp = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private cur = new THREE.Vector3();
  private side = new THREE.Vector3();
  private targets: THREE.Vector3[] = [];
  private bp: BellParams;

  constructor(private design: JellyDesign, private motion: JellyMotion) {
    for (const a of design.arms) rows(this.rows, 'arm', a.angle, a.length, a.lag, a.phase);
    for (const t of design.tentacles) rows(this.rows, 'tentacle', t.angle, t.length, t.lag, t.phase);
    this.data = new Float32Array(CHAIN_K * this.rows.length * 4);
    this.texture = new THREE.DataTexture(this.data, CHAIN_K, this.rows.length, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    for (let k = 0; k < CHAIN_K; k++) this.targets.push(new THREE.Vector3());
    this.bp = { expansion: 1, lobes: design.lobes, wob: 0 };
  }

  get armCount(): number {
    return this.design.arms.length;
  }

  /** Root of a row, in body-local space, for the given delayed state. */
  private rootLocal(row: Row, phaseFrac: number, out: THREE.Vector3): THREE.Vector3 {
    if (row.kind === 'tentacle') {
      const c = contractionAt(phaseFrac, row.angle, this.design.pacemaker);
      return bellPoint(1.0, row.angle, 0.4, c, this.bp, out);
    }
    const c = contractionAt(phaseFrac, row.angle, this.design.pacemaker);
    bellPoint(0.0, row.angle, 1.0, c, this.bp, out);
    out.x += Math.cos(row.angle) * 0.07;
    out.z += Math.sin(row.angle) * 0.07;
    out.y += 0.02;
    return out;
  }

  update(t: number): void {
    const { motion, st, tmp, dir, cur, side, targets, bp } = this;
    const K = CHAIN_K;
    const data = this.data;
    for (let r = 0; r < this.rows.length; r++) {
      const row = this.rows[r];
      const isT = row.kind === 'tentacle';
      // Tentacles retract and extend with the creature's mood.
      motion.state(t, st);
      const length = row.length * (isT ? st.extension : 1);
      const seg = length / (K - 1);
      for (let k = 0; k < K; k++) {
        const u = k / (K - 1);
        const Lw = u * length;
        const td = t - row.lag * Lw;
        motion.state(td, st);
        bp.expansion = st.expansion;
        bp.wob = st.wob;
        const c = contractionAt(st.phaseFrac, row.angle, this.design.pacemaker);
        this.rootLocal(row, st.phaseFrac, tmp);
        // Rest direction: down, flared outward when relaxed, tucked when contracted.
        const out = isT ? 0.38 - 0.34 * c : 0.1 + 0.05 * (1 - c);
        let ang = row.angle;
        if (!isT) ang += (st.curl - 0.5) * 0.9 * u; // gentle arm spiral
        dir.set(Math.cos(ang) * out, -1, Math.sin(ang) * out).normalize();
        tmp.addScaledVector(dir, Lw);
        tmp.applyQuaternion(st.quat).add(st.pos);
        // Ambient current, stronger toward the free end.
        motion.current(tmp, t, cur);
        const amp = isT ? 0.55 : 0.25;
        tmp.addScaledVector(cur, amp * Math.pow(u, 1.4) * length * 0.35);
        // Lateral travelling sway (tangential around the body axis).
        side.set(-Math.sin(row.angle), 0, Math.cos(row.angle));
        const sway = (isT ? 0.11 : 0.05) * u * Math.sin(u * (isT ? 7.0 : 4.0) - st.phase * Math.PI * 2 * 0.5 + row.phase);
        tmp.addScaledVector(side, sway);
        targets[k].copy(tmp);
      }
      // Follow-the-leader length constraint from the (current-time) root.
      const base = r * K * 4;
      let px = targets[0].x, py = targets[0].y, pz = targets[0].z;
      data[base] = px; data[base + 1] = py; data[base + 2] = pz; data[base + 3] = 1;
      for (let k = 1; k < K; k++) {
        let dx = targets[k].x - px, dy = targets[k].y - py, dz = targets[k].z - pz;
        const d = Math.hypot(dx, dy, dz) || 1;
        dx = (dx / d) * seg; dy = (dy / d) * seg; dz = (dz / d) * seg;
        px += dx; py += dy; pz += dz;
        const o = base + k * 4;
        data[o] = px; data[o + 1] = py; data[o + 2] = pz; data[o + 3] = 1;
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

function rows(list: Row[], kind: Row['kind'], angle: number, length: number, lag: number, phase: number) {
  list.push({ kind, angle, length, lag, phase });
}
