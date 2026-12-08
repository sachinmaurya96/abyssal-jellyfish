import type { CreaturePreset } from './types';
import { JellyfishPreset } from './jellyfish';

/** Register new species here; the engine, camera, environment and UI are shared. */
export const PRESETS: Record<string, CreaturePreset> = {
  [JellyfishPreset.id]: JellyfishPreset,
};

export const DEFAULT_PRESET = JellyfishPreset.id;
