import * as THREE from 'three';
import { DEFAULT_PRESET, PRESETS } from './creatures/registry';
import type { Creature } from './creatures/types';
import { CameraDirector } from './scene/cameraDirector';
import { Environment } from './scene/environment';
import { Post } from './scene/post';
import { PALETTES } from './scene/palettes';
import { Panel, PanelState } from './ui/panel';
import { download, recordCanvas } from './ui/capture';
import { mod, TimeBasis } from './animation/periodic';
import { randomSeed } from './util/rng';

const QUALITY = [25000, 75000, 150000, 300000];
const LOOP_SECONDS = 30;
const MAX_PIXEL_RATIO = 1.5;

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => (params.has(k) ? Number(params.get(k)) : d);
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function webgl2Available(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

function fail(msg: string): never {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#9cc7da;font:15px system-ui;text-align:center;padding:24px';
  d.textContent = msg;
  document.body.appendChild(d);
  throw new Error(msg);
}

if (!webgl2Available()) fail('This scene needs WebGL 2, which is not available in this browser or device.');

const stage = document.getElementById('stage') as HTMLDivElement;
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setClearColor(0x000105, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
stage.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 200);
camera.position.set(6, 1, 5);
const env = new Environment();
scene.add(env.object);
const director = new CameraDirector(camera, renderer.domElement);
const post = new Post(renderer, scene, camera);

const state: PanelState = {
  playing: !reducedMotion && params.get('paused') !== '1',
  seed: num('seed', randomSeed()),
  loop: params.get('loop') === '1',
  camera: params.get('camera') === 'manual' ? 'manual' : 'auto',
  quality: QUALITY.includes(num('quality', 75000)) ? num('quality', 75000) : 75000,
  autoQuality: params.get('auto') !== '0',
  palette: Math.min(PALETTES.length - 1, num('palette', 0)),
  speed: reducedMotion ? 0.5 : num('speed', 1),
  bloom: num('bloom', 0.55),
  exposure: num('exposure', 1.0),
  dof: num('dof', 0.35),
  shell: params.get('shell') !== '0',
  framing: params.get('framing') ?? 'fill',
};
director.mode = state.camera;
director.setSeed(state.seed);

const basis: TimeBasis = { loop: state.loop, duration: LOOP_SECONDS };
let simTime = num('t', 0);
let pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
let creature: Creature;
let fade = 1;
let fadeTarget = 1;
let pendingRebuild: (() => void) | null = null;

function buildCreature(): void {
  creature?.dispose();
  creature = PRESETS[params.get('creature') ?? DEFAULT_PRESET].create({
    seed: state.seed,
    count: state.quality,
    palette: PALETTES[state.palette],
    basis,
  });
  scene.add(creature.object);
  creature.setOption('uShell', state.shell ? 1 : 0);
  creature.setOption('uDof', state.dof);
}
buildCreature();

/** Swap creature behind a short fade so regeneration never pops. */
function rebuildWithFade(change: () => void): void {
  pendingRebuild = change;
  fadeTarget = 0;
}

// ---------------------------------------------------------------- sizing
let viewW = 1, viewH = 1;
function layout(): void {
  const W = window.innerWidth, H = window.innerHeight;
  let w = W, h = H;
  const ratios: Record<string, number> = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };
  const r = ratios[state.framing];
  if (r) {
    if (W / H > r) { h = H; w = Math.round(H * r); } else { w = W; h = Math.round(W / r); }
  }
  stage.style.width = w + 'px';
  stage.style.height = h + 'px';
  viewW = w;
  viewH = h;
  applySize(w, h, pixelRatio);
}
function applySize(w: number, h: number, pr: number): void {
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  post.setSize(w, h, pr);
  camera.aspect = w / h;
  director.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', layout);
layout();

function pointScale(heightPx: number): number {
  return heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}

// ---------------------------------------------------------------- frame
function renderAt(t: number, dt: number, heightPx: number, snapCamera = false): void {
  basis.loop = state.loop;
  const tt = basis.loop ? mod(t, LOOP_SECONDS) : t;
  // creature first (updates focus), then camera, then dependent uniforms
  creature.update(tt, { camera, pointScale: pointScale(heightPx), basis });
  if (snapCamera) director.snapAuto(tt, basis, creature.focus);
  else director.update(tt, dt, basis, creature.focus);
  // camera-dependent uniforms, refreshed after the camera moved
  const ps = pointScale(heightPx);
  const focusDist = camera.position.distanceTo(creature.focus.anchor) * 0.92;
  creature.setOption('uPointScale', ps);
  creature.setOption('uFocus', focusDist);
  const wob = basis.loop ? (tt / LOOP_SECONDS) * Math.PI * 2 : (tt * 0.21) % (Math.PI * 2);
  env.update(tt, wob, camera, creature.focus.anchor, ps, focusDist, state.dof);
  post.render(tt);
}

// adaptive quality bookkeeping
let perfAcc = 0, perfFrames = 0, perfWindowStart = performance.now(), goodWindows = 0;
let fpsText = '';

function adapt(now: number, dt: number): void {
  perfAcc += dt;
  perfFrames++;
  if (now - perfWindowStart < 2000) return;
  const avg = perfAcc / perfFrames;
  fpsText = `${(1 / avg).toFixed(0)} fps · ${(creature.particleCount / 1000).toFixed(0)}k · ${pixelRatio.toFixed(2)}x`;
  panel.setFps(fpsText);
  perfAcc = 0;
  perfFrames = 0;
  perfWindowStart = now;
  if (!state.autoQuality || !state.playing) return;
  if (avg > 1 / 45) {
    goodWindows = 0;
    if (pixelRatio > 0.75) {
      pixelRatio = Math.max(0.75, pixelRatio - 0.25);
      applySize(viewW, viewH, pixelRatio);
    } else {
      const i = QUALITY.indexOf(state.quality);
      if (i > 0) {
        state.quality = QUALITY[i - 1];
        panel.setQuality(state.quality);
        buildCreature();
      }
    }
  } else if (avg < 1 / 58) {
    if (++goodWindows >= 3 && pixelRatio < Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)) {
      pixelRatio = Math.min(MAX_PIXEL_RATIO, pixelRatio + 0.25);
      applySize(viewW, viewH, pixelRatio);
      goodWindows = 0;
    }
  }
}

let last = performance.now();
let recording = false;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (state.playing) simTime += dt * state.speed;
  // fades for seed / quality swaps
  if (fade !== fadeTarget) {
    fade += Math.sign(fadeTarget - fade) * Math.min(Math.abs(fadeTarget - fade), dt * 2.5);
    if (fade === 0 && pendingRebuild) {
      pendingRebuild();
      pendingRebuild = null;
      buildCreature();
      fadeTarget = 1;
    }
  }
  creature.setFade(fade);
  renderAt(simTime, dt, viewH * pixelRatio);
  if (!recording) adapt(now, dt);
}

document.addEventListener('visibilitychange', () => {
  last = performance.now(); // time is preserved across hidden periods
});

// ---------------------------------------------------------------- capture / export
function renderStill(t: number, w: number, h: number): string {
  applySize(w, h, 1);
  const prevFade = fade;
  creature.setFade(1);
  renderAt(t, 0, h, director.mode === 'auto');
  const url = renderer.domElement.toDataURL('image/png');
  creature.setFade(prevFade);
  applySize(viewW, viewH, pixelRatio);
  return url;
}

function exportSize(): [number, number] {
  if (state.framing === '9:16') return [1080, 1920];
  if (state.framing === '1:1') return [1440, 1440];
  return [1920, 1080];
}

function capture(): void {
  const [w, h] = exportSize();
  download(renderStill(simTime, w, h), `jellyfish-${state.seed}-${simTime.toFixed(2)}s.png`);
}

async function record(): Promise<void> {
  if (recording) return;
  recording = true;
  const secs = state.loop ? LOOP_SECONDS / state.speed : 20;
  if (state.loop) simTime = 0; // start on the loop boundary for a seamless clip
  state.playing = true;
  panel.setPlaying(true);
  try {
    const blob = await recordCanvas(renderer.domElement, secs);
    download(URL.createObjectURL(blob), `jellyfish-${state.seed}${state.loop ? '-loop' : ''}.webm`);
  } catch (e) {
    console.warn(e);
  } finally {
    recording = false;
  }
}

// ---------------------------------------------------------------- UI
const panel = new Panel(
  {
    togglePlay: () => {
      state.playing = !state.playing;
      panel.setPlaying(state.playing);
    },
    newSeed: () =>
      rebuildWithFade(() => {
        state.seed = randomSeed();
        director.setSeed(state.seed);
        panel.setSeed(state.seed);
      }),
    setLoop: (v) => {
      state.loop = v;
      if (v) simTime = mod(simTime, LOOP_SECONDS);
    },
    setCamera: (m) => {
      state.camera = m;
      director.mode = m;
    },
    setQuality: (q) => rebuildWithFade(() => (state.quality = q)),
    setAutoQuality: (v) => (state.autoQuality = v),
    setPalette: (i) => {
      state.palette = i;
      creature.setPalette(PALETTES[i]);
    },
    setSpeed: (v) => (state.speed = v),
    setBloom: (v) => (post.bloom.strength = state.bloom = v),
    setExposure: (v) => (renderer.toneMappingExposure = state.exposure = v),
    setDof: (v) => {
      state.dof = v;
      creature.setOption('uDof', v);
    },
    setShell: (v) => {
      state.shell = v;
      creature.setOption('uShell', v ? 1 : 0);
    },
    setFraming: (f) => {
      state.framing = f;
      layout();
    },
    capture,
    record: () => void record(),
    fullscreen: () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    },
  },
  state,
  QUALITY,
  PALETTES.map((p) => p.name),
);
post.bloom.strength = state.bloom;
renderer.toneMappingExposure = state.exposure;
if (params.get('ui') === '1') panel.toggle(true);
if (reducedMotion) panel.showPlayOverlay();

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement)?.tagName === 'SELECT' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
  switch (e.key.toLowerCase()) {
    case 'h': panel.toggle(); break;
    case ' ': e.preventDefault(); state.playing = !state.playing; panel.setPlaying(state.playing); break;
    case 'r': rebuildWithFade(() => { state.seed = randomSeed(); director.setSeed(state.seed); panel.setSeed(state.seed); }); break;
    case 'l': state.loop = !state.loop; if (state.loop) simTime = mod(simTime, LOOP_SECONDS); break;
    case 'c': state.camera = director.mode = director.mode === 'auto' ? 'manual' : 'auto'; break;
    case 'p': capture(); break;
    case 'f': if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); break;
  }
});

/**
 * Deterministic export hook (used by scripts/export-frames.mjs):
 *   window.__jelly.renderFrame(t, width, height) -> PNG data URL
 * In loop mode, t in [0, 30) covers one seamless cycle.
 */
declare global {
  interface Window {
    __jelly: {
      renderFrame(t: number, w?: number, h?: number): string;
      setLoop(v: boolean): void;
      setPlaying(v: boolean): void;
      setSeed(seed: number): void;
      setQuality(q: number): void;
      info(): Record<string, unknown>;
    };
  }
}
window.__jelly = {
  renderFrame: (t, w = 1920, h = 1080) => renderStill(t, w, h),
  setLoop: (v) => { state.loop = v; },
  setPlaying: (v) => { state.playing = v; panel.setPlaying(v); },
  setSeed: (seed) => { state.seed = seed; director.setSeed(seed); panel.setSeed(seed); buildCreature(); },
  setQuality: (q) => { state.quality = q; buildCreature(); },
  info: () => ({ seed: state.seed, particles: creature.particleCount, time: simTime, loop: state.loop, pixelRatio, fps: fpsText, quality: state.quality }),
};

requestAnimationFrame(frame);
