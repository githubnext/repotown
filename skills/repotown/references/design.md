# Design and modify RepoTown

RepoTown should feel like the GitHub Copilot app as a game. Use familiar
GitHub and Copilot terms and let players assign work, follow progress, and
review results by interacting with the town. Design with
[GitHub branding](branding.md), including dark and light themes.

## Design a scenario

Use the [engine manual](city.md) to author [repository data](city.md#data),
choose a [map](city.md#maps) and assign [a built-in game and NPC scripts](city.md#games-and-npc-scripts).
Try changes with a [standalone scenario](city.md#standalone-play).
For an embedded game, see [the loading API](city.md#loading) and
[theme tokens](city.md#theme). Use [rooms](room.md) for phone participants
or [shared multiplayer](city.md#shared-multiplayer) for desktop players.
For a hosted simulation behind GitHub App sign-in, read the
[setup guide](city.md#hosted-github-app-sign-in) and
[authentication specification](hosted-auth-spec.md).

Use the latest verified [runtime](runtime.md) for scenarios supported by
its existing options. Changing mechanics, adding a built-in game or NPC
script, or changing the renderer requires modifying the source.

### Level features and town hall

For a [catalog lesson](city.md#levels), `features` is an allowlist.
Start with `["task", "merge"]` for a first pull request. Add tools only
as you teach them.
Omit the hall size to scale it with the number of distinct features:
up to 2 gives **Village Hall** (1×1 lot), 3–4 **City Hall** (2×1), and
5 or more **Capital** (2×2). To override, use `config: town("Hi", "city")`.

For a [standalone scenario](city.md#standalone-play), `game.features` is
instead a set of boolean switches. Omitted switches are **on**. Use
`game.map.townHall` to set the size explicitly, especially when creating a
small tutorial without changing all the switches:

```json
{
  "data": { "name": "octo/poem-generator", "host": false },
  "game": {
    "features": { "dependencies": false, "releases": false, "minimap": false },
    "map": { "grid": "Hi", "ring": 0, "townHall": "village" }
  }
}
```

Use `"village"`, `"city"` or `"capital"`, or omit `townHall` for
[automatic sizing](city.md#maps). In Creative, try the same choices in
**Settings > Creative features > Town hall size**, then **Apply features**.
Check that the lesson's first action is available and the hall's CI icon
opens repository details.

### Extend item details

Use [`inspector.sections`](city.md#ui-extensions) in a scenario's `extensions`
array to add a labeled field or a short explanation to an item's dialog.
Filter by `itemKind` or `itemState`, not the map selection. Inspect both a
matching and a nonmatching item. For example, open a dependency with an
alert, then a healthy one. **Create agent session** already drafts the
appropriate task when available; don't duplicate the button or embed a
prompt. In playtests, review the draft in a simulation and cancel it.

## Modify the engine

Use Node.js 24+. If you are not already in a RepoTown source checkout,
clone it into a separate directory; do not overlay the project that
installed the skill. To contribute without write access, use a
[fork](https://github.com/githubnext/repotown/fork) as your writable remote.

```sh
gh repo clone githubnext/repotown repotown
cd repotown
npm ci
npm run build
node src/runtime/serve.mjs --port 0
```

Use the [source layout](city.md#source-layout) to find the owning module:
`src/engine/games.js`, `scripts.js` and `world.js` own the built-in
games, NPC behavior and simulation. Theme and rendering live in
`src/engine/render/`; the game page and controls also use `public/`.
Edit source, not the generated `public/engine/city.js` or
`public/engine/modules/`. Rebuild after engine changes; never commit
the generated output.

- Keep zero runtime dependencies: use browser APIs and Node built-ins.
  Use native ES modules with relative `.js` imports. Keep game logic
  independent of the page and simulation steps deterministic.
- Treat repository data, history, URLs and room frames as untrusted data.
  Select built-in games and NPC scripts by id. Load fixture games only
  in tests (see `test/fixtures/game.js`). Do not evaluate code, use string
  timers or Blob scripts, or import code selected by user data.
- The room owner controls the connection. Borrow only the game channels;
  never close or replace the host connection. Keep anonymous participants
  distinct by room id. For wire changes, update `spec/city.proto`,
  `test/net.test.mjs` and the models under `spec/` together.
- For changes to RepoTown's own agentic workflows, edit
  `.github/workflows/*.md` and run `gh aw compile --no-check-update`.
  Never edit generated locks by hand.

## Playtest and contribute

1. Use synthetic fixtures, fake GitHub runners and loopback listeners.
   Never start live writes, cloud tasks, workflow runs or a release as part of
   a playtest. Never log tokens or share private server URLs.
2. Add focused regression coverage for the changed behavior. Run the
   affected `node --test` selection (for example, `node --test test/net.test.mjs`),
   plus `node scripts/build.mjs --check`, `npm run lint` and `npm run typecheck`.
3. For visible changes, use a WebGL browser and act as a player. Compare
   before and after on the same seeded scenario. The preview URL with
   `?config=%7B%7D` enables **Capture City trace**; see
   [Debugging](city.md#debugging) for diagnostics. Report skipped browser
   checks and keep screenshots or traces free of private data.
4. Update the relevant manual in this skill. Put breaking changes and
   migrations under Unreleased in the checkout's `release-notes.md`.

To share a patch, propose an upstream pull request from your branch or fork.
Include the player task, the behavior that changed, and the smallest way to
verify it. If you have feedback rather than a patch, use
[reflection](reflection.md) to prepare a GitHub issue instead.

### Evaluate local Clover searches

Run `node scripts/eval-clover.mjs --download --compare` in a source checkout
with Chrome or Chromium. `--download` authorizes a model download in a
temporary browser profile; each run downloads about 800 MB. The evaluator
then takes the page offline and runs synthetic typed and spoken-style searches
through Qwen, without the Copilot SDK, microphone or GitHub access. Production
[`/clover`](city.md#clover-console) uses keyword ranking and does not load a model.

Compare the candidate prompts against the first ranked result. Review missed
queries and adjust prompt variants in the evaluator, then repeat on the
development set. Malformed replies count as errors, not successful rejections.
Counts include requests filtered before inference. Only consider restoring
model inference if it outperforms keyword ranking on the held-out examples.
Neither command edits the production prompt or performs a town action.
