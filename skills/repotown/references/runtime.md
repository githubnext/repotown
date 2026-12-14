# Working with a verified RepoTown runtime

Run server and diagnostics commands from the extracted runtime root (or
the built checkout when developing RepoTown itself). This skill includes the
[engine manual](city.md) and [room manual](room.md). To match an older release,
use its own copies. Current archives keep them in
`skills/repotown/references/`; v0.0.1 has them at the archive root.

## Start a local game

If the runtime contains `src/runtime/serve.mjs`, run:

```sh
node src/runtime/serve.mjs --port 0
```

For the v0.0.1 layout, which has `serve.mjs` at the archive root, run
`node serve.mjs --port 0` instead. Open the printed `preview:` loopback URL
in a WebGL browser. For local `gh aw` model discovery, use the private
`models:` link when available. Never share links containing local keys.

To discover [NPC playbooks](playbooks.md#author-a-portable-playbook), launch
the server **from the project checkout** instead, using the absolute path to
the runtime's `src/runtime/serve.mjs`. It reads `.repotown/playbooks/*.json`
from that Git root at startup. Open the private `models:` or `clover:` link
and choose **Creative**. Each playbook has a tile in town. Click the empty
**+** table to design a new one or select a resident to assign work.
No Copilot SDK is needed. The plain preview also supports manual **Import**.

The default game needs no npm install. If `--help` lists `--copilot-sdk`,
follow the [Clover console setup](city.md#clover-console) to add the optional
local GitHub assistant. Open the private `clover:` link rather than the
plain preview URL and do not share it. The archive does not bundle the
Copilot SDK.

## Embed in another project

For releases with `public/`, use that directory as the web root.
Keep `engine/city.js` with its adjacent `modules/` and `assets/` directories.
In a browser module, `import RepoTown from "./engine/city.js"` and call
`RepoTown.mount(container, { data: RepoTown.emptyCity() })` in a sized container.

To [extend the HUD and minimap](design.md#design-a-hud-extension), serve the
bundled JSON files as `application/json` and allow same-origin module workers.
Check the release's `engine/modules/ui/hud.json` for examples supported by
that build. Pass your own manifests in `extensions`; do not edit the bundle.

For v0.0.1, use the `engine/` directory from the archive root. Load
`engine/city.js` as a classic script and use the global `RepoTown`. Serve
only the game files you embed, not the extracted server code.

## Embed RepoTown in Cracktro

Work from the deck checkout. Follow its Cracktro skill and `.github/cracktro.md`.
Use one runtime per slide. Use synthetic data only. Never hardcode outcomes.

### Standalone deck: use Cracktro's pinned release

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

### RepoTown's own deck: use the local build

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
iframe cleanup. Register the slide under `public/cracktro/` as above. Follow
`.github/cracktro.md` to regenerate metadata, build, preview and run browser
tests. Check **Play** takes focus, **Shift+Esc** returns it, **Open** shows
the same issue and **Reset** restores initial state.

## Inspect the city

In the open page, `RepoTown.diagnostics()` lists mounted cities and
`RepoTown.query("town", { what: "state" })` inspects the city with ID `town`.
For native module embeds, use the same `RepoTown` import as the game.

Releases containing `src/runtime/diagnose.mjs` can also inspect a fresh
Chrome session. Leave the server running and substitute its `preview:` URL:

```sh
node src/runtime/diagnose.mjs http://127.0.0.1:4329/ city town state
```

Set `CHROME_PATH` if Chrome or Chromium is not detected. The Chrome CLI is
not included in v0.0.1; use the in-page tools. See **Debugging** in the
[engine manual](city.md#debugging) for deterministic stepping and PNG captures.
