/** Minimal hidden control panel (toggle with H). Plain DOM, no dependencies. */
export interface PanelHandlers {
  togglePlay(): void;
  newSeed(): void;
  setLoop(v: boolean): void;
  setCamera(mode: 'auto' | 'manual'): void;
  setQuality(n: number): void;
  setAutoQuality(v: boolean): void;
  setPalette(i: number): void;
  setSpeed(v: number): void;
  setBloom(v: number): void;
  setExposure(v: number): void;
  setDof(v: number): void;
  setShell(v: boolean): void;
  setFraming(f: string): void;
  capture(): void;
  record(): void;
  fullscreen(): void;
}

export interface PanelState {
  playing: boolean;
  seed: number;
  loop: boolean;
  camera: 'auto' | 'manual';
  quality: number;
  autoQuality: boolean;
  palette: number;
  speed: number;
  bloom: number;
  exposure: number;
  dof: number;
  shell: boolean;
  framing: string;
}

const CSS = `
.jp-btn-reveal{position:fixed;top:14px;right:14px;z-index:20;width:34px;height:34px;border-radius:50%;
  border:1px solid rgba(160,230,255,.25);background:rgba(4,16,30,.55);color:#bfefff;font:16px/1 system-ui;
  cursor:pointer;opacity:0;transition:opacity .6s}
.jp-btn-reveal.show{opacity:.55}.jp-btn-reveal:hover{opacity:1}
.jp-panel{position:fixed;top:14px;right:14px;z-index:21;width:260px;max-height:calc(100vh - 28px);overflow:auto;
  padding:14px 14px 10px;border-radius:12px;background:rgba(3,12,24,.78);backdrop-filter:blur(10px);
  -webkit-backdrop-filter:blur(10px);border:1px solid rgba(120,220,255,.16);color:#cfefff;font:12px/1.35 system-ui,sans-serif;
  box-shadow:0 10px 40px rgba(0,0,0,.5);display:none}
.jp-panel.open{display:block}
.jp-panel h2{margin:0 0 10px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#7fdcff;font-weight:600;
  display:flex;justify-content:space-between;align-items:center}
.jp-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0}
.jp-row label{color:#9cc7da;flex:0 0 74px}
.jp-row input[type=range]{flex:1;accent-color:#38e8ff}
.jp-row select{flex:1;background:#06182b;color:#cfefff;border:1px solid rgba(120,220,255,.2);border-radius:6px;padding:3px 4px}
.jp-btns{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px}
.jp-panel button{background:rgba(56,232,255,.08);color:#d9f7ff;border:1px solid rgba(56,232,255,.25);border-radius:7px;
  padding:6px 6px;font:12px system-ui;cursor:pointer}
.jp-panel button:hover{background:rgba(56,232,255,.18)}
.jp-meta{margin-top:10px;color:#6f9fb5;font-size:11px;display:flex;justify-content:space-between}
.jp-keys{margin-top:6px;color:#5b8296;font-size:10.5px}
.jp-play{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:22;padding:9px 18px;border-radius:20px;
  background:rgba(3,12,24,.7);border:1px solid rgba(120,220,255,.3);color:#cfefff;font:13px system-ui;cursor:pointer}
`;

export class Panel {
  readonly root: HTMLDivElement;
  private reveal: HTMLButtonElement;
  private meta: HTMLDivElement;
  private playBtn!: HTMLButtonElement;
  private seedEl!: HTMLSpanElement;
  private qualitySel!: HTMLSelectElement;
  private revealTimer = 0;
  private overlayPlay: HTMLButtonElement | null = null;

  constructor(private h: PanelHandlers, s: PanelState, presetsQuality: number[], palettes: string[]) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    this.reveal = document.createElement('button');
    this.reveal.className = 'jp-btn-reveal';
    this.reveal.title = 'Controls (H)';
    this.reveal.textContent = '≡';
    this.reveal.onclick = () => this.toggle();
    document.body.appendChild(this.reveal);

    const root = (this.root = document.createElement('div'));
    root.className = 'jp-panel';
    root.innerHTML = `<h2><span>Abyssal Jellyfish</span><button data-k="close" style="padding:1px 7px">×</button></h2>`;
    root.querySelector<HTMLButtonElement>('[data-k=close]')!.onclick = () => this.toggle(false);

    const row = (label: string, el: HTMLElement) => {
      const r = document.createElement('div');
      r.className = 'jp-row';
      const l = document.createElement('label');
      l.textContent = label;
      r.append(l, el);
      root.appendChild(r);
      return r;
    };
    const select = (opts: [string, string][], value: string, on: (v: string) => void) => {
      const el = document.createElement('select');
      for (const [v, t] of opts) el.add(new Option(t, v));
      el.value = value;
      el.onchange = () => on(el.value);
      return el;
    };
    const range = (min: number, max: number, step: number, value: number, on: (v: number) => void) => {
      const el = document.createElement('input');
      el.type = 'range';
      el.min = String(min);
      el.max = String(max);
      el.step = String(step);
      el.value = String(value);
      el.oninput = () => on(parseFloat(el.value));
      return el;
    };

    row('Playback', select([['gen', 'Generative'], ['loop', 'Loop 30 s']], s.loop ? 'loop' : 'gen', (v) => h.setLoop(v === 'loop')));
    row('Camera', select([['auto', 'Auto cinematic'], ['manual', 'Manual orbit']], s.camera, (v) => h.setCamera(v as 'auto' | 'manual')));
    this.qualitySel = select(
      [...presetsQuality.map((q) => [String(q), `${Math.round(q / 1000)}k particles`] as [string, string])],
      String(s.quality),
      (v) => h.setQuality(parseInt(v, 10)),
    );
    row('Quality', this.qualitySel);
    const autoQ = document.createElement('input');
    autoQ.type = 'checkbox';
    autoQ.checked = s.autoQuality;
    autoQ.onchange = () => h.setAutoQuality(autoQ.checked);
    row('Adaptive', autoQ);
    row('Colour', select(palettes.map((p, i) => [String(i), p] as [string, string]), String(s.palette), (v) => h.setPalette(parseInt(v, 10))));
    row('Speed', range(0.25, 2, 0.05, s.speed, h.setSpeed));
    row('Bloom', range(0, 1.5, 0.01, s.bloom, h.setBloom));
    row('Exposure', range(0.4, 2, 0.01, s.exposure, h.setExposure));
    row('Focus blur', range(0, 1, 0.01, s.dof, h.setDof));
    const shell = document.createElement('input');
    shell.type = 'checkbox';
    shell.checked = s.shell;
    shell.onchange = () => h.setShell(shell.checked);
    row('Membrane', shell);
    row('Framing', select([['fill', 'Fill window'], ['16:9', '16 : 9'], ['9:16', '9 : 16'], ['1:1', '1 : 1']], s.framing, h.setFraming));

    const btns = document.createElement('div');
    btns.className = 'jp-btns';
    const btn = (label: string, on: () => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = on;
      btns.appendChild(b);
      return b;
    };
    this.playBtn = btn(s.playing ? 'Pause' : 'Play', h.togglePlay);
    btn('New seed', h.newSeed);
    btn('Capture PNG', h.capture);
    const rec = btn('Record WebM', h.record);
    if (typeof MediaRecorder === 'undefined') rec.disabled = true;
    btn('Fullscreen', h.fullscreen);
    root.appendChild(btns);

    this.meta = document.createElement('div');
    this.meta.className = 'jp-meta';
    this.meta.innerHTML = `<span>seed <span data-k="seed"></span></span><span data-k="fps"></span>`;
    this.seedEl = this.meta.querySelector('[data-k=seed]')!;
    root.appendChild(this.meta);
    const keys = document.createElement('div');
    keys.className = 'jp-keys';
    keys.textContent = 'H panel · Space play · R seed · L loop · C camera · P png · F fullscreen';
    root.appendChild(keys);
    document.body.appendChild(root);
    this.setSeed(s.seed);

    window.addEventListener('mousemove', () => this.nudge());
    window.addEventListener('touchstart', () => this.nudge(), { passive: true });
  }

  private nudge(): void {
    this.reveal.classList.add('show');
    clearTimeout(this.revealTimer);
    this.revealTimer = window.setTimeout(() => this.reveal.classList.remove('show'), 2200);
  }

  toggle(open?: boolean): void {
    const o = open ?? !this.root.classList.contains('open');
    this.root.classList.toggle('open', o);
    this.reveal.style.display = o ? 'none' : '';
  }

  setPlaying(p: boolean): void {
    this.playBtn.textContent = p ? 'Pause' : 'Play';
    if (p && this.overlayPlay) {
      this.overlayPlay.remove();
      this.overlayPlay = null;
    }
  }

  setSeed(seed: number): void {
    this.seedEl.textContent = String(seed);
  }

  setQuality(q: number): void {
    this.qualitySel.value = String(q);
  }

  setFps(text: string): void {
    const el = this.meta.querySelector<HTMLSpanElement>('[data-k=fps]');
    if (el) el.textContent = text;
  }

  /** Explicit play affordance for reduced-motion users. */
  showPlayOverlay(): void {
    const b = (this.overlayPlay = document.createElement('button'));
    b.className = 'jp-play';
    b.textContent = '▶ Play animation';
    b.onclick = () => this.h.togglePlay();
    document.body.appendChild(b);
  }
}
