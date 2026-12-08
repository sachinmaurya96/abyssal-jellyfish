import * as THREE from 'three';
import { mulberry32, Rng } from '../../util/rng';
import { TAU } from '../../animation/periodic';
import { bellOuter, bellThickness, BellParams } from './bell';
import type { JellyDesign } from './params';
import { CHAIN_K } from './chains';

/** Fraction of the particle budget per region (sums to 1). */
const SHARE = {
  exumbrella: 0.25,
  rim: 0.07,
  subumbrella: 0.09,
  mesoglea: 0.05,
  gonads: 0.075,
  canals: 0.06,
  rhopalia: 0.006,
  arms: 0.22,
  tentacles: 0.179,
};

class Builder {
  a: number[] = [];
  seed: number[] = [];
  region: number[] = [];
  push(x: number, y: number, z: number, w: number | null, s: number, size: number, ph: number, inten: number, reg: number) {
    this.a.push(x, y, z);
    if (w !== null) this.a.push(w);
    this.seed.push(s, size, ph, inten);
    this.region.push(reg);
  }
  push3(x: number, y: number, z: number, s: number, size: number, ph: number, inten: number, reg: number) {
    this.push(x, y, z, null, s, size, ph, inten, reg);
  }
  geometry(stride: number, name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.region.length;
    // position is required by three for draw range; real positions come from the shader
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(this.a), stride));
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(this.seed), 4));
    g.setAttribute('aRegion', new THREE.BufferAttribute(new Float32Array(this.region), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    return g;
  }
}

/** Inverse CDF over s in [0,1] for area-weighted sampling of the rest-pose bell. */
function makeSCdf(weightFn: (s: number, r: number, dl: number) => number): Float32Array {
  const N = 512;
  const bp: BellParams = { expansion: 1, lobes: 0, wob: 0 };
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const cdf = new Float32Array(N + 1);
  let acc = 0;
  for (let i = 0; i < N; i++) {
    const s0 = i / N, s1 = (i + 1) / N;
    bellOuter(s0, 0, 0, bp, p0);
    bellOuter(s1, 0, 0, bp, p1);
    const r = Math.hypot(p0.x, p0.z) * 0.5 + Math.hypot(p1.x, p1.z) * 0.5;
    const dl = p0.distanceTo(p1);
    acc += weightFn((s0 + s1) / 2, r, dl);
    cdf[i + 1] = acc;
  }
  for (let i = 0; i <= N; i++) cdf[i] /= acc;
  return cdf;
}

function sampleCdf(cdf: Float32Array, u: number): number {
  let lo = 0, hi = cdf.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] < u) lo = mid; else hi = mid;
  }
  const span = cdf[hi] - cdf[lo] || 1;
  return (lo + (u - cdf[lo]) / span) / (cdf.length - 1);
}

export interface JellyGeometries {
  bell: THREE.BufferGeometry;
  chains: THREE.BufferGeometry;
  shellOuter: THREE.BufferGeometry;
  shellInner: THREE.BufferGeometry;
  count: number;
}

export function buildAnatomy(design: JellyDesign, total: number): JellyGeometries {
  const rng: Rng = mulberry32(design.seed ^ 0x9e3779b9);
  const bell = new Builder();
  const n = (k: keyof typeof SHARE) => Math.max(1, Math.round(total * SHARE[k]));
  const R = rng;

  // Exumbrella: area-weighted with a gentle bias toward the margin (dense edges).
  const cdfOuter = makeSCdf((s, r, dl) => r * dl * (0.55 + 0.9 * s * s * s));
  for (let i = 0, N = n('exumbrella'); i < N; i++) {
    const s = sampleCdf(cdfOuter, R());
    bell.push3(s, R() * TAU, Math.pow(R(), 3) * 0.12, R(), 0.019 + R() * 0.008, R(), 0.7 + R() * 0.5, 0);
  }
  // Margin rim: a dense, thin luminous edge.
  for (let i = 0, N = n('rim'); i < N; i++) {
    const s = 1 - 0.06 * Math.pow(R(), 2);
    bell.push3(s, R() * TAU, R(), R(), 0.014 + R() * 0.006, R(), 0.7 + R() * 0.5, 1);
  }
  // Subumbrella surface: sparse.
  const cdfArea = makeSCdf((_s, r, dl) => r * dl);
  for (let i = 0, N = n('subumbrella'); i < N; i++) {
    const s = sampleCdf(cdfArea, R());
    bell.push3(s, R() * TAU, 0.92 + R() * 0.08, R(), 0.017 + R() * 0.006, R(), 0.6 + R() * 0.6, 2);
  }
  // Mesoglea volume: dim, weighted by local thickness (thick crown).
  const cdfVol = makeSCdf((s, r, dl) => r * dl * bellThickness(s, 0));
  for (let i = 0, N = n('mesoglea'); i < N; i++) {
    const s = sampleCdf(cdfVol, R());
    bell.push3(s, R() * TAU, 0.1 + R() * 0.8, R(), 0.03 + R() * 0.02, R(), 0.5 + R() * 0.6, 3);
  }
  // Gonads: horseshoe loops around the centre, opening toward the manubrium.
  {
    const N = n('gonads');
    const G = design.gonads;
    for (let i = 0; i < N; i++) {
      const g = i % G;
      const ag = design.gonadOffset + (g / G) * TAU;
      const sC = 0.33;
      const th = 0.45 + R() * (TAU - 0.9); // gap faces inward
      const ruff = 0.014 * Math.sin(th * 13 + g);
      const tube = (R() - 0.5) * 0.028;
      const rad = 0.105 * (4 / Math.max(G, 3)) ** 0.35;
      const s = sC - (rad + ruff + tube) * Math.cos(th);
      const angW = (rad + ruff + tube) * Math.sin(th) / Math.sin(sC * 1.62);
      bell.push3(s, ag + angW, 0.55 + R() * 0.3, R(), 0.017 + R() * 0.008, R(), 0.7 + R() * 0.5, 4);
    }
  }
  // Canals: perradial/interradial straight, adradial branching, plus the ring canal.
  {
    const N = n('canals');
    const ringN = Math.round(N * 0.22);
    const C = design.canals;
    for (let i = 0; i < N - ringN; i++) {
      const k = i % C;
      const a0 = design.gonadOffset + (k / C) * TAU;
      const s = 0.07 + Math.pow(R(), 0.9) * 0.9;
      let a = a0;
      if (k % 2 === 1 && s > 0.5) {
        const branch = R() < 0.5 ? -1 : 1;
        const sp = (s - 0.5) / 0.47;
        a += branch * 0.085 * Math.pow(sp, 0.7) + 0.02 * Math.sin(sp * 9 + k);
      }
      a += (R() - 0.5) * 0.008;
      bell.push3(s, a, 0.86 + R() * 0.08, R(), 0.015 + R() * 0.006, R(), 0.7 + R() * 0.5, 5);
    }
    for (let i = 0; i < ringN; i++) {
      bell.push3(0.965 + (R() - 0.5) * 0.008, R() * TAU, 0.75 + R() * 0.2, R(), 0.013, R(), 0.8, 5);
    }
  }
  // Rhopalia: small bright clusters in the marginal notches.
  for (let i = 0, N = Math.max(n('rhopalia'), design.rhopalia * 12); i < N; i++) {
    const k = i % design.rhopalia;
    const a = design.pacemaker + (k / design.rhopalia) * TAU + (R() - 0.5) * 0.03;
    bell.push3(0.982 + (R() - 0.5) * 0.014, a, 0.2 + R() * 0.5, R(), 0.016 + R() * 0.01, R(), k === 0 ? 1.1 : 0.8, 6);
  }

  // Appendages ---------------------------------------------------------------
  const chains = new Builder();
  const armN = n('arms');
  const arms = design.arms.length;
  for (let i = 0; i < armN; i++) {
    const row = i % arms;
    const L = Math.pow(R(), 0.92);
    // 60% concentrated toward the frilled edges, 40% across the interior.
    const edge = R() < 0.6;
    const mag = edge ? 1 - Math.pow(R(), 2.2) * 0.25 : R();
    const across = (R() < 0.5 ? -1 : 1) * mag;
    chains.push(row, L, across, design.arms[row].angle, R() * 100, 0.016 + R() * 0.006, R(), 0.7 + R() * 0.5, 7);
  }
  const tN = n('tentacles');
  const tLen = design.tentacles.reduce((acc, t) => acc + t.length, 0);
  let written = 0;
  design.tentacles.forEach((t, j) => {
    const m = j === design.tentacles.length - 1 ? tN - written : Math.round((tN * t.length) / tLen);
    for (let i = 0; i < m; i++) {
      chains.push(arms + j, R(), 0, t.angle, R() * 100, 0.012 + R() * 0.005, R(), 0.7 + R() * 0.5, 8);
    }
    written += m;
  });

  const shellOuter = shellGrid(0);
  const shellInner = shellGrid(1);

  return {
    bell: bell.geometry(3, 'aBell'),
    chains: chains.geometry(4, 'aChain'),
    shellOuter,
    shellInner,
    count: bell.region.length + chains.region.length,
  };
}

function shellGrid(w: number): THREE.BufferGeometry {
  const NS = 40, NA = 160;
  const attr = new Float32Array((NS + 1) * (NA + 1) * 3);
  let o = 0;
  for (let i = 0; i <= NS; i++) {
    for (let j = 0; j <= NA; j++) {
      attr[o++] = i / NS;
      attr[o++] = (j / NA) * TAU;
      attr[o++] = w;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j, b = a + NA + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(attr.length), 3));
  g.setAttribute('aBell', new THREE.BufferAttribute(attr, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}

export { CHAIN_K };
