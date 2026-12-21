# Embed RepoTown in Cracktro

Work from the deck checkout. Follow its Cracktro skill and `.github/cracktro.md`.
Use one runtime per slide. Use synthetic data only. Never hardcode outcomes.

## Standalone deck: use Cracktro's pinned release

1. Run `node .agents/skills/cracktro/scaffold.mjs --with repotown` (adjust the
   skill path if needed). Load `runtime.js`, `repotown.js`, slide scripts,
   then `deck.js`. Skip the RepoTown downloader.
2. Register the slide in `deck/issue-tour.js` under the deck directory:

```js
CracktroDeck.slide({
  id: "issue-tour",
  build: () => CracktroRepotown.slide({
    id: "issue-tour",
    title: "demo/search",
    data: { name: "demo/search", issues: [{ id: "search", title: "Search by label" }] },
  }),
});
```

3. Add `issue-tour` to the host's slide list. Load `./deck/issue-tour.js`
   with `defer` in `index.html` in slide order. The adapter mounts on entry
   and destroys the game on exit. Don't call `RepoTown.mount()` again.
4. Run `node .agents/skills/cracktro/serve.mjs --port 0`. Append `#issue-tour`
   to the printed deck URL. Select the issue, leave, then return. Expect a fresh town.

For phone play, add `--room` to the preview command. Keep the presenter URL
private. Reuse Cracktro's room. Verify a participant can play and return
without rejoining. See the Cracktro skill's `repotown.md` for release options.

## RepoTown's own deck: use the local build

Run `cracktro-setup`. Follow the link in `.github/cracktro/slides.md` to read
the summary in `.github/cracktro/slides/<id>.md` before opening a slide.
See `public/cracktro/deck/dev-planning.js` for scripted steps.
Use the deck's `town()` helper instead of the release adapter. **Open** exposes
the starting config in the URL.

```js
window.CracktroDeck.slide({
  id: "issue-tour",
  build: ({ slide, town }) => slide({
    group: "play", kicker: "Issues", title: "Find the search request",
    lede: "Select the issue to inspect its details.",
    towns: [town({ title: "demo/search", config: {
      data: { name: "demo/search", issues: [{ id: "search", number: 1, title: "Search by label", state: "open" }] },
      game: { game: "town", seed: "issue-tour" },
    } })],
  }),
});
```

Pass `config` or `level` to `town()`. Pass `towns` to `slide()` for automatic
iframe cleanup.

**Towns are read only.** `town()` loads every town with `?readonly`, so
readers inspect it and only the slide's script changes it (`run((v, w) => ...)`
with `world` calls). Pass `edit: true` to `town()`, or to one variant, only when
the reader or the script must use the town's own controls: levels, Creative,
the build menu, issue forms, crafting or playbook edits, reviews or dispatch.

**Favor zen mode.** Pass `zen: true` to `town()` unless the reader must play
in the town (select, inspect, edit). Zen hides RepoTown's HUD and lets its
story camera follow each issue to merge, so the slide tells the story. The
slide script can still drive the world (`run((v, w) => ...)`, `advanceTime`
with `cityTime`). Give a zen slide one shared slide control, such as a single
Pause/Play button that becomes Restart when the run ends, instead of each
town's Play/Reset bar. The [paired review-quality slide](https://github.com/githubnext/repotown/blob/main/public/cracktro/deck/review-quality.js)
demonstrates matched towns, workflow review deliveries and human approval.
See its [research references and model assumptions](https://github.com/githubnext/repotown/blob/main/spec/review-simulation.md).
Set `slideControls: true` on a town to show just the map choices and keyboard
hint on the slide above the town frame.
`town()` hosts the game through Cracktro's native `CracktroDeck.interactiveFrame`
API, which owns lazy loading, focus handoff and cleanup. Keep slide integrations
on `town()` rather than creating or managing a separate iframe.
Register the slide under `public/cracktro/` as above. Follow
`.github/cracktro.md` to regenerate metadata, build, preview and run browser
tests. Check **Play** takes focus, **Shift+Esc** returns it, **Open** shows
the same issue and **Reset** restores initial state.

## Host a study

Use the local deck recipe above. Put one synthetic RepoTown instance and
the study's live simulation **on the same slide**. A screenshot, link to
a standalone preview or table of precomputed results is not a substitute.

1. Load `sim.js` after `runtime.js`. Register the study slide with a
   `type="module"` script in slide order before `deck.js`. As in
   `public/cracktro/deck/com-review-gates.js`, statically import the recipe
   and `studies/study.js`, resolve the recipe URL against `import.meta.url`
   and select a pair from `trials(recipe, recipeURL)`. Keep slide `build`
   synchronous and do not duplicate the model or hardcode its outputs.
2. Pass the `town()` handle in `slide({ towns: [t], ... })`. Wrap the
   returned slide with `CracktroSim.attach` using
   `{ sims: { study: { model, seed, config } }, autostart: false }` for
   manual stepping. Wire controls in `ready` and show worker errors.
   Let the slide and `attach` clean up the town and worker on exit.
3. Ask for a prediction before revealing results. Label the **recorded
   study** (sample, comparison, estimate and uncertainty), **worker rerun**
   (arm, seed, step and public state) and **live town** (the mechanism to
   inspect). A shared seed alone does not synchronize two simulations.
   Never substitute a town counter for a different endpoint: merged PRs
   are not releases.
4. Include the slide URL with its `#id` in the ODD. Exercise the visible
   controls in a browser, not just a static slide walk. Compare the displayed
   worker results with the matching CLI row. Stop mid-run, rerun, then leave
   and return. Check that a fresh town and worker start without stale rows
   in both light and dark themes.

### Rerun a study on the slide

Give readers **Step** and **Reset**. For longer runs, add **Run**, **Stop**
and **Rerun**. Keep the last town inspectable. If the demonstration depends
on a precise cutoff, use `town({ flags: ["cityTime"], config, ... })`,
advance with `RepoTown.advanceTime` and check the simulated clock before
reading counters. Show the HUD when readers need to inspect the queue.

Start each arm from a fresh town and worker state. Invalidate pending work
on stop, reset and leave. For example, increment a visit counter `generation`
on each of those actions and at the start of a run:

```js
const current = ++generation;
await t.reset();
if (current !== generation) return;
const viewer = await t.viewer();
if (current !== generation || viewer !== t.win()?.town?.viewer) return;
```

Repeat the guard after asynchronous steps before updating the slide.
Stop the underlying run as well as ignoring stale replies. Keep slide
controls outside the frame so stopping does not depend on town focus.
