import { mulberry32 } from '../../util/rng';
import { TAU } from '../../animation/periodic';

/**
 * Design plan (species: scyphozoan jellyfish)
 * - Bell: flattened dome (Aurelia-like) with a thick mesoglea crown that thins to
 *   a scalloped, flaring margin. Fast contraction / slow elastic relaxation,
 *   initiated at a pacemaker rhopalium and propagating around the margin.
 * - Inside: horseshoe gonads (usually 4), branching radial canals and a ring canal.
 * - Margin: 8 rhopalia (sense organs) in the lobe notches, plus long fine marginal
 *   tentacles hanging from between the lobes (Chrysaora-like length).
 * - Oral arms: 4 frilled, grooved curtains descending from the centre of the
 *   subumbrella, perradial (between the gonads).
 * - Motion: jet-pulse lift and sink, slow drift in a smooth current, inertial
 *   follow-through down every appendage.
 */
export interface TentacleSpec {
  angle: number;
  length: number;
  lag: number;
  phase: number;
}

export interface ArmSpec {
  angle: number;
  length: number;
  lag: number;
  phase: number;
  width: number;
}

export interface JellyDesign {
  seed: number;
  lobes: number;
  pacemaker: number;
  gonads: number;
  gonadOffset: number;
  canals: number;
  rhopalia: number;
  tentacles: TentacleSpec[];
  arms: ArmSpec[];
  frill: number;
  motionPhases: number[];
}

export function makeDesign(seed: number): JellyDesign {
  const r = mulberry32(seed);
  const lobes = r() < 0.6 ? 16 : 8;
  // Moon jellies occasionally grow 3 or 5 gonads instead of 4.
  const gx = r();
  const gonads = gx < 0.08 ? 3 : gx < 0.16 ? 5 : 4;
  const gonadOffset = r() * TAU;
  const nT = [24, 32, 40][Math.floor(r() * 3)];
  const tentacles: TentacleSpec[] = [];
  const tentOffset = gonadOffset + Math.PI / lobes;
  for (let i = 0; i < nT; i++) {
    const long = i % 2 === 0;
    tentacles.push({
      angle: tentOffset + (i / nT) * TAU + (r() - 0.5) * 0.04,
      length: (long ? 3.2 : 2.3) + r() * 1.1,
      lag: 0.5 + r() * 0.2,
      phase: r() * TAU,
    });
  }
  const arms: ArmSpec[] = [];
  for (let i = 0; i < 4; i++) {
    arms.push({
      angle: gonadOffset + Math.PI / 4 + (i / 4) * TAU + (r() - 0.5) * 0.12,
      length: 1.55 + r() * 0.55,
      lag: 0.3 + r() * 0.1,
      phase: r() * TAU,
      width: 0.15 + r() * 0.04,
    });
  }
  const motionPhases: number[] = [];
  for (let i = 0; i < 24; i++) motionPhases.push(r() * TAU);
  return {
    seed,
    lobes,
    pacemaker: r() * TAU,
    gonads,
    gonadOffset,
    canals: 16,
    rhopalia: 8,
    tentacles,
    arms,
    frill: 7 + r() * 4,
    motionPhases,
  };
}
