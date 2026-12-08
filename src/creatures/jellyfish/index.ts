import * as THREE from 'three';
import type { Creature, CreatureFocus, CreatureOptions, CreaturePreset, FrameContext, Palette } from '../types';
import { buildAnatomy } from './anatomy';
import { ChainSystem, CHAIN_K } from './chains';
import { JellyMotion, makeState } from './motion';
import { makeDesign } from './params';
import { BELL_POINTS_VERT, CHAIN_POINTS_VERT, SHELL_FRAG, SHELL_VERT } from '../../shaders/jellyfishLayers';
import { POINT_FRAG } from '../../shaders/jellyfishCommon';

const REFERENCE_COUNT = 75000;

class Jellyfish implements Creature {
  readonly object = new THREE.Group();
  readonly focus: CreatureFocus = { anchor: new THREE.Vector3(), length: 3.4 };
  readonly particleCount: number;
  private motion: JellyMotion;
  private chains: ChainSystem;
  private state = makeState();
  private uniforms: Record<string, THREE.IUniform>;
  private materials: THREE.ShaderMaterial[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private bodyMatrix = new THREE.Matrix4();
  private one = new THREE.Vector3(1, 1, 1);

  constructor(opts: CreatureOptions) {
    const design = makeDesign(opts.seed);
    this.motion = new JellyMotion(design, opts.basis);
    this.chains = new ChainSystem(design, this.motion);
    const geo = buildAnatomy(design, opts.count);
    this.particleCount = geo.count;

    const u = (v: unknown): THREE.IUniform => ({ value: v });
    this.uniforms = {
      uTime: u(0),
      uPhase: u(0),
      uPhaseRaw: u(0),
      uExpansion: u(1),
      uLobes: u(design.lobes),
      uPacemaker: u(design.pacemaker),
      uWob: u(0),
      uGlow: u(1),
      uBody: u(this.bodyMatrix),
      uPointScale: u(800),
      uSizeScale: u(1),
      // keep overall luminance roughly constant across quality presets
      uAlphaScale: u(Math.min(2.2, Math.sqrt(REFERENCE_COUNT / opts.count))),
      uFade: u(1),
      uFocus: u(6),
      uDof: u(0.35),
      uFogDensity: u(0.06),
      uIce: u(new THREE.Color()),
      uCyan: u(new THREE.Color()),
      uTurq: u(new THREE.Color()),
      uDeep: u(new THREE.Color()),
      uViolet: u(new THREE.Color()),
      uAccent: u(new THREE.Color()),
      uChain: u(this.chains.texture),
      uK: u(CHAIN_K),
      uFrill: u(design.frill),
      uShell: u(1),
      uInner: u(0),
    };
    this.setPalette(opts.palette);

    const pointMat = (vert: string) =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: POINT_FRAG,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

    // Faint membranes first (outer + inner), then particles.
    const shellOuterMat = new THREE.ShaderMaterial({
      vertexShader: SHELL_VERT,
      fragmentShader: SHELL_FRAG,
      uniforms: { ...this.uniforms, uInner: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const shellInnerMat = new THREE.ShaderMaterial({
      vertexShader: SHELL_VERT,
      fragmentShader: SHELL_FRAG,
      uniforms: { ...this.uniforms, uInner: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const outer = new THREE.Mesh(geo.shellOuter, shellOuterMat);
    const inner = new THREE.Mesh(geo.shellInner, shellInnerMat);
    const bell = new THREE.Points(geo.bell, pointMat(BELL_POINTS_VERT));
    const chains = new THREE.Points(geo.chains, pointMat(CHAIN_POINTS_VERT));
    for (const o of [outer, inner, bell, chains]) {
      o.frustumCulled = false;
      this.object.add(o);
    }
    outer.renderOrder = 1;
    inner.renderOrder = 1;
    chains.renderOrder = 2;
    bell.renderOrder = 3;
    this.materials.push(shellOuterMat, shellInnerMat, bell.material as THREE.ShaderMaterial, chains.material as THREE.ShaderMaterial);
    this.geometries.push(geo.shellOuter, geo.shellInner, geo.bell, geo.chains);
  }

  setPalette(p: Palette): void {
    const set = (k: string, hex: string) => (this.uniforms[k].value as THREE.Color).set(hex);
    set('uIce', p.ice);
    set('uCyan', p.cyan);
    set('uTurq', p.turq);
    set('uDeep', p.deep);
    set('uViolet', p.violet);
    set('uAccent', p.accent);
  }

  setOption(name: string, value: number): void {
    if (name in this.uniforms) this.uniforms[name].value = value;
    // spread copies on the shell materials
    for (const m of this.materials) if (name in m.uniforms && m.uniforms[name] !== this.uniforms[name]) m.uniforms[name].value = value;
  }

  setFade(f: number): void {
    this.setOption('uFade', f);
  }

  update(t: number, ctx: FrameContext): void {
    this.motion.basis = ctx.basis;
    const s = this.motion.state(t, this.state);
    this.bodyMatrix.compose(s.pos, s.quat, this.one);
    const U = this.uniforms;
    U.uTime.value = t;
    U.uPhase.value = s.phaseFrac;
    U.uPhaseRaw.value = s.phase % 12;
    U.uExpansion.value = s.expansion;
    U.uWob.value = s.wob;
    U.uGlow.value = s.glow;
    U.uPointScale.value = ctx.pointScale;
    U.uFocus.value = ctx.camera.position.distanceTo(s.wander) * 0.92;
    for (const m of this.materials) {
      for (const k of ['uPhase', 'uExpansion', 'uWob', 'uGlow', 'uFocus', 'uPointScale']) {
        if (m.uniforms[k] && m.uniforms[k] !== U[k]) m.uniforms[k].value = U[k].value;
      }
    }
    this.chains.update(t);
    this.focus.anchor.copy(s.wander);
    this.focus.length = 3.2 * s.extension;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.chains.dispose();
    this.object.removeFromParent();
  }
}

export const JellyfishPreset: CreaturePreset = {
  id: 'jellyfish',
  label: 'Jellyfish',
  create: (opts) => new Jellyfish(opts),
};
