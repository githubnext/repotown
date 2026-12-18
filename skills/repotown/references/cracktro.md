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

Run `cracktro-setup`. Read the summary in `.github/cracktro/slides.md` before
opening a slide. See `public/cracktro/deck/dev-planning.js` for scripted steps.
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
