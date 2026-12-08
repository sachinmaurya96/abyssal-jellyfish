export type Rng = () => number;

/** Small, fast, seedable PRNG (mulberry32). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash of an integer index + seed into [0,1). */
export function hash01(n: number, seed: number): number {
  return mulberry32(((n * 374761393) ^ (seed * 668265263)) >>> 0)();
}

export function randomSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}
