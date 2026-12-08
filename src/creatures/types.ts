import type * as THREE from 'three';
import type { TimeBasis } from '../animation/periodic';

export interface Palette {
  name: string;
  ice: string;
  cyan: string;
  turq: string;
  deep: string;
  violet: string;
  accent: string;
}

export interface FrameContext {
  camera: THREE.PerspectiveCamera;
  /** device pixels per world unit at distance 1 */
  pointScale: number;
  basis: TimeBasis;
}

/** What the camera director needs to know about the creature this frame. */
export interface CreatureFocus {
  /** smooth, low-frequency position (no pulse bob) to frame */
  anchor: THREE.Vector3;
  /** approximate vertical extent below the anchor, for wide shots */
  length: number;
}

export interface CreatureOptions {
  seed: number;
  count: number;
  palette: Palette;
  basis: TimeBasis;
}

/**
 * Every species preset implements this. The renderer, camera, environment and UI
 * are shared; a new creature only supplies anatomy, shaders and motion.
 */
export interface Creature {
  readonly object: THREE.Object3D;
  readonly focus: CreatureFocus;
  readonly particleCount: number;
  update(t: number, ctx: FrameContext): void;
  setPalette(p: Palette): void;
  setOption(name: string, value: number): void;
  setFade(f: number): void;
  dispose(): void;
}

export interface CreaturePreset {
  id: string;
  label: string;
  create(opts: CreatureOptions): Creature;
}
