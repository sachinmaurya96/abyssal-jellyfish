import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { hash01 } from '../util/rng';
import { lerp, smootherstep, TAU, TimeBasis } from '../animation/periodic';
import type { CreatureFocus } from '../creatures/types';

interface Shot {
  az: number; // azimuth (rad)
  el: number; // elevation (rad)
  dist: number;
  ty: number; // target offset below the bell, as a fraction of creature length
  fov: number;
  drift: number; // azimuth drift over the shot (rad)
}

/** A deterministic 30 s cut: establishing, close-up, low angle, diagonal. */
const LOOP_SHOTS: Shot[] = [
  { az: 0.55, el: 0.14, dist: 8.6, ty: -0.36, fov: 38, drift: 0.22 },
  { az: 1.5, el: 0.3, dist: 3.9, ty: 0.0, fov: 34, drift: 0.16 },
  { az: 2.7, el: -0.42, dist: 6.0, ty: -0.22, fov: 40, drift: 0.2 },
  { az: 3.9, el: 0.05, dist: 6.3, ty: -0.32, fov: 36, drift: 0.18 },
];

const ARCHETYPES: Shot[] = [
  { az: 0, el: 0.12, dist: 8.8, ty: -0.36, fov: 38, drift: 0.25 }, // wide
  { az: 0, el: 0.28, dist: 3.8, ty: 0.0, fov: 34, drift: 0.18 }, // close bell
  { az: 0, el: -0.45, dist: 6.0, ty: -0.25, fov: 40, drift: 0.22 }, // low, through tentacles
  { az: 0, el: 0.04, dist: 6.2, ty: -0.34, fov: 36, drift: 0.2 }, // tentacle curtain
  { az: 0, el: 0.62, dist: 6.4, ty: -0.15, fov: 36, drift: 0.18 }, // high three-quarter
];

export type CameraMode = 'auto' | 'manual';

export class CameraDirector {
  mode: CameraMode = 'auto';
  readonly controls: OrbitControls;
  private lastInteraction = -1e9;
  private interacting = false;
  private returnFrom = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 38 };
  private returning = 0; // 0 = fully manual, 1 = fully auto
  private autoPos = new THREE.Vector3();
  private autoTarget = new THREE.Vector3();
  private tmpTarget = new THREE.Vector3();
  private seed = 1;
  /** seconds of inactivity before the camera hands back to the director */
  idleReturn = 7;
  aspect = 16 / 9;

  constructor(private camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 18;
    this.controls.enabled = true;
    this.controls.addEventListener('start', () => {
      this.interacting = true;
      this.returning = 0;
    });
    this.controls.addEventListener('end', () => {
      this.interacting = false;
      this.lastInteraction = performance.now() / 1000;
    });
    this.returning = 1;
  }

  setSeed(seed: number): void {
    this.seed = seed;
  }

  private shotAt(t: number, basis: TimeBasis): { a: Shot; b: Shot; u: number } {
    if (basis.loop) {
      const len = basis.duration / LOOP_SHOTS.length;
      const i = Math.floor(t / len);
      const u = t / len - i;
      const a = LOOP_SHOTS[i % LOOP_SHOTS.length];
      const bRaw = LOOP_SHOTS[(i + 1) % LOOP_SHOTS.length];
      // unwrap azimuth so the camera always travels forward round the creature
      const b = { ...bRaw, az: bRaw.az + (i + 1 >= LOOP_SHOTS.length ? TAU : 0) };
      return { a, b, u };
    }
    const len = 9;
    const i = Math.floor(t / len);
    const u = t / len - i;
    return { a: this.genShot(i), b: this.genShot(i + 1), u };
  }

  private genShot(i: number): Shot {
    // azimuth always advances (1.25 +/- 0.45 rad per shot) so the camera orbits one way
    const az = 0.6 + 1.25 * i + 0.9 * (hash01(i, this.seed) - 0.5);
    const h = hash01(i * 7 + 3, this.seed);
    const arch = ARCHETYPES[i === 0 ? 0 : Math.floor(h * ARCHETYPES.length)];
    const j = (n: number) => (hash01(i * 13 + n, this.seed) - 0.5);
    return {
      az,
      el: arch.el + j(1) * 0.12,
      dist: arch.dist * (1 + j(2) * 0.15),
      ty: arch.ty,
      fov: arch.fov,
      drift: arch.drift * (hash01(i * 5 + 1, this.seed) < 0.5 ? -1 : 1),
    };
  }

  /** Pure function of time for the automatic camera. */
  computeAuto(t: number, basis: TimeBasis, focus: CreatureFocus, outPos: THREE.Vector3, outTarget: THREE.Vector3): number {
    const { a, b, u } = this.shotAt(t, basis);
    const blend = smootherstep((u - 0.6) / 0.4);
    const az = lerp(a.az + a.drift * u, b.az + b.drift * (u - 1), blend);
    const el = lerp(a.el, b.el, blend);
    const portrait = this.aspect < 1 ? Math.sqrt(1 / this.aspect) * 0.95 : 1;
    const dist = Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), blend)) * portrait;
    const ty = lerp(a.ty, b.ty, blend) * focus.length;
    const fov = lerp(a.fov, b.fov, blend);
    // subtle "floating research camera" sway
    const sx = 0.06 * Math.sin((TAU * t) / (basis.loop ? basis.duration / 2 : 13.7));
    const sy = 0.05 * Math.sin((TAU * t) / (basis.loop ? basis.duration / 3 : 9.3) + 1.3);
    outTarget.copy(focus.anchor);
    outTarget.y += ty;
    outPos.set(
      outTarget.x + dist * Math.cos(el) * Math.cos(az) + sx,
      outTarget.y + dist * Math.sin(el) + sy,
      outTarget.z + dist * Math.cos(el) * Math.sin(az),
    );
    // keep clear of the bell (never clip into the creature)
    const d = outPos.distanceTo(focus.anchor);
    if (d < 2.6) outPos.sub(focus.anchor).multiplyScalar(2.6 / d).add(focus.anchor);
    return fov;
  }

  update(t: number, dt: number, basis: TimeBasis, focus: CreatureFocus): void {
    const cam = this.camera;
    const fovAuto = this.computeAuto(t, basis, focus, this.autoPos, this.autoTarget);
    const now = performance.now() / 1000;
    const manual = this.mode === 'manual' || this.interacting || now - this.lastInteraction < this.idleReturn;
    if (manual) {
      // orbit around the drifting creature
      this.tmpTarget.copy(focus.anchor);
      this.tmpTarget.y -= 0.25 * focus.length;
      const delta = this.tmpTarget.clone().sub(this.controls.target);
      this.controls.target.add(delta);
      cam.position.add(delta);
      this.controls.update();
      this.returnFrom.pos.copy(cam.position);
      this.returnFrom.target.copy(this.controls.target);
      this.returnFrom.fov = cam.fov;
      this.returning = 0;
      return;
    }
    if (this.returning < 1) {
      this.returning = Math.min(1, this.returning + Math.min(dt, 0.1) / 3);
      const w = smootherstep(this.returning);
      cam.position.lerpVectors(this.returnFrom.pos, this.autoPos, w);
      this.tmpTarget.lerpVectors(this.returnFrom.target, this.autoTarget, w);
      cam.fov = lerp(this.returnFrom.fov, fovAuto, w);
    } else {
      cam.position.copy(this.autoPos);
      this.tmpTarget.copy(this.autoTarget);
      cam.fov = fovAuto;
    }
    cam.lookAt(this.tmpTarget);
    this.controls.target.copy(this.tmpTarget);
    cam.updateProjectionMatrix();
  }

  /** Hard set to the automatic pose (used by deterministic frame export). */
  snapAuto(t: number, basis: TimeBasis, focus: CreatureFocus): void {
    const fov = this.computeAuto(t, basis, focus, this.autoPos, this.autoTarget);
    this.camera.position.copy(this.autoPos);
    this.camera.fov = fov;
    this.camera.lookAt(this.autoTarget);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.controls.dispose();
  }
}
