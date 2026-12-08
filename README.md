# Abyssal Jellyfish

A living, procedurally generated scyphozoan jellyfish rendered with Three.js, WebGL 2 and custom GLSL.
Every particle, surface, motion curve and the environment is generated in code: no meshes, textures,
images or prerecorded animation.

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check + production build into dist/
npm run preview   # serve dist/
```

## Controls

| Key | Action |
| --- | --- |
| `H` | show / hide the control panel (a faint ≡ button also appears on mouse move) |
| `Space` | pause / play |
| `R` | new seed (cross-fades, never pops) |
| `L` | toggle generative / 30 s seamless loop |
| `C` | auto cinematic camera / manual orbit (drag also takes over; auto resumes after 7 s idle) |
| `P` | capture PNG at export resolution (1920×1080, 1080×1920 or 1440×1440 by framing) |
| `F` | fullscreen |

The panel also has quality presets (25k / 75k / 150k / 300k particles), adaptive quality,
three palettes, speed, bloom, exposure, focus blur, membrane toggle, framing (fill, 16:9, 9:16, 1:1)
and WebM recording (one exact loop when loop mode is on).

URL parameters: `seed`, `quality`, `loop=1`, `camera=manual`, `palette=0..2`, `speed`, `bloom`,
`exposure`, `dof`, `shell=0`, `framing=16:9|9:16|1:1`, `auto=0` (disable adaptive quality),
`paused=1`, `ui=1`, `t` (start time).

## Anatomy

- **Bell** – a parametric dome `P(s, a)` (apex → margin, azimuth) with a thick mesoglea crown that
  thins to a scalloped, flaring margin (8 or 16 lobes). Particles are sampled by surface area, denser
  toward the margin; the outer shell brightens by Fresnel so the bell reads as translucent glass.
- **Interior** – horseshoe gonads (usually 4, occasionally 3 or 5, as in real moon jellies), 16 radial
  canals (alternate ones fork), a ring canal, sparse subumbrella and mesoglea volume.
- **Margin** – 8 rhopalia (sense organs) that flash before each beat; the pacemaker one leads.
- **Oral arms** – 4 grooved, frilled curtains hanging from the manubrium, denser at their ruffled edges.
- **Tentacles** – 24, 32 or 40 fine filaments in alternating long / short lengths, with nematocyst
  bands and light pulses travelling down them.

All particles keep persistent parametric coordinates, so every deformation (pulse, expansion,
tentacle retraction, seed cross-fade) moves the same particle identities.

## Motion

- Fast contraction / slow elastic relaxation, starting at the pacemaker rhopalium and travelling
  round the margin. The body lifts through the power stroke and sinks while the bell refills.
- Slow drift, tilt and yaw; slow shape adaptation of bell diameter, tentacle extension, arm spiral
  and glow intensity.
- Appendages use delayed follow-the-leader chains with a length constraint: each sample follows where
  its root was `lag × L` seconds ago, plus a smooth current field and travelling sway. Chains are
  computed on the CPU (~1.3k samples), uploaded as a float texture and interpolated with Catmull-Rom
  on the GPU.
- **Every quantity is a pure function of time.** In loop mode all frequencies are integer harmonics
  of 30 s, so frame 0 and frame 30 s are pixel-identical; in generative mode frequencies are
  incommensurate and never visibly repeat.

## Deterministic export

`window.__jelly.renderFrame(t, width, height)` returns a PNG data URL for loop time `t`.
`scripts/verify.mjs` renders a set of frames through it; adapt `TIMES` (e.g. every 1/30 s) to export
an image sequence, then encode with ffmpeg:

```bash
npm i -D playwright && npx playwright install chromium
npm run dev &
TIMES=0,5,10,20,30 node scripts/verify.mjs http://localhost:5173/ frames
node scripts/live-check.mjs        # interaction / resize / seed / quality / WebM checks
```

## Structure

```
src/main.ts                     renderer, loop, adaptive quality, capture, keyboard, export hook
src/creatures/types.ts          Creature / CreaturePreset interfaces (engine is species-agnostic)
src/creatures/registry.ts       register new species here
src/creatures/jellyfish/        params (seeded design), bell math, motion, chains, anatomy, preset
src/shaders/                    shared GLSL (bell surface, point emission) and layer shaders
src/animation/periodic.ts       loop-safe time basis
src/scene/                      camera director, environment (void + marine snow), post, palettes
src/ui/                         hidden panel, PNG / WebM capture
```

To add a creature, create `src/creatures/<name>/` implementing `CreaturePreset` and register it;
the camera, environment, post-processing and UI are reused (`?creature=<id>` selects it).
