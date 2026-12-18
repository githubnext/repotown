# Edit and verify a city shader

Work in a RepoTown source checkout. Follow [Modify the engine](design.md#modify-the-engine)
and the [branding guide](branding.md#color-and-effects). The runtime archive
can render built-in effects but does not include the proof and browser tests.
For effects drawn by the deck rather than the town iframe, use the Cracktro skill.

## Edit the effect

1. Pick a surface and a model state that already exists. Follow the factory
   example: `src/engine/render/buildings.js` selects a scan material when a
   workflow is running and a stationary version when motion is reduced. Idle
   and threat states keep their own treatment. Neither the shader nor the
   renderer decides when a workflow runs.
2. Put the GLSL math and named built-in material IDs in
   `src/engine/render/materials.js`. `atlas.js` assembles the mesh shader;
   `webgl.js` links it and binds attributes and uniforms. For a variation of an
   existing effect, start by changing its material, not the shared vertex layout.
   The factory scan and motion trails use the existing translucent mesh pass
   and clock, not a second canvas or animation loop. Motion trail progress is
   carried in the built-in glow channel; current airplane exhaust and boat wake
   geometry select its animated or stationary material. Use theme tones; keep
   labels, status signs, and other non-color cues independent of the effect.
3. Keep the public [tile format](tiles.md#tile-json-and-webgl-layout) separate.
   Built-in effect IDs are internal. Do not fetch or compile shader source from
   tile manifests, level JSON, or repository data. Edit `src/engine/`, not
   generated `public/engine/` files.

## Prove the math with F*

For changes to the factory scan, update `spec/FactoryScan.fst`; for changes to
motion trails, update `spec/MotionTrail.fst` alongside the GLSL. Map each expression to its
exact-real equivalent, including constants, clamp branches, and input
ranges. The existing model treats `fract` as producing a value in `[0, 1)`.
Prove meaningful guarantees: the scan multiplier and final opacity stay
within bounds, the pattern has contrast, and the reduced-motion phase is
independent of time. For a new material, choose properties that match its
purpose rather than copying the scan's opacity limits.

Run from the checkout root with an
[official F* distribution](https://github.com/FStarLang/FStar/releases)
on `PATH`:

```sh
fstar.exe --version
fstar.exe spec/FactoryScan.fst
fstar.exe spec/MotionTrail.fst
```

The factory scan was verified with F* 2026.12.06. Require all verification
conditions to discharge without `admit`, added axioms, or `--lax`. This proves
the exact-real model, not the GLSL compiler, `mediump` rounding, or blending.
Keep the browser comparison in sync with the proved formula.

## Check the actual WebGL pixels

From the checkout root with Node.js 24+ and Chrome or Chromium:

```sh
npm run build
node --test --test-name-pattern="factory scan material" test/city.browser.test.mjs
node scripts/build.mjs --check
npm run lint
npm run typecheck
```

The focused test compiles the production mesh shader and reads WebGL pixels.
It checks that ordinary materials stay flat, the active scan changes between
frames, the stationary scan does not, and alpha samples match the model within
two 8-bit levels. A skipped browser test is not a pass; set `CHROME_PATH` if
the runner cannot find Chrome. For changes to material selection or mesh
passes, also check the effect on the actual building.

## Preview in the game

Use the [local source preview](design.md#modify-the-engine) with a synthetic
seed. The [tile diagnostic](tiles.md#preview-before-installing) can isolate
`kind=agent state=running` for a still frame, but does not show motion.

To see the scan move, open the RepoTown [Cracktro preview](cracktro.md#repotowns-own-deck-use-the-local-build)
at `#eco-congestion`. Click **Spread: 9 runs over 3 factories** and watch the
X-ray machinery **inside the town**, not the SVG dispatch board. Check that the
sweep appears only while the factories run, then repeat with reduced motion
and confirm that only the visuals change. Compare normal zoom and a close-up
in light and dark themes; make sure the effect does not obscure signs or
compete with controls. Report missing F* or browser checks separately.
