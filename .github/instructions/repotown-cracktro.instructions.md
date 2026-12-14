---
applyTo: "public/cracktro/**,.github/cracktro/slides.md"
---

# Embed RepoTown in Cracktro

Run `cracktro-setup`. Pick one runtime per slide:

- **This repo:** `town()` loads the local build. No manual iframe or mount.
- **Other decks:** `CracktroRepotown.slide()` loads the pinned release.

Use synthetic data only. **Open** exposes config in the URL. Never hardcode outcomes.

## This repo

1. Read the [slide summary](../cracktro/slides.md) before opening its source.
   See [dev-planning](../../public/cracktro/deck/dev-planning.js) for scripted steps.
2. Create `public/cracktro/deck/issue-tour.js`. Pass `config` or `level` to `town()`.
   Pass `towns` to `slide()` for automatic mount and teardown.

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

3. Match filename, slide ID and metadata anchor. Add the slide to `.github/cracktro/slides.md`.
   In `public/cracktro/index.html`, load `<script defer src="./deck/issue-tour.js"></script>`
   in slide order before `deck.js`. [Regenerate index and captions](../cracktro.md#before-publishing).
4. Run `npm run build && node .agents/skills/cracktro/serve.mjs --port 0`.
   Append `#issue-tour` to the printed deck URL. Check **Play** takes focus,
   **Shift+Esc** returns it, **Open** shows the same issue, and **Reset** and
   re-entry restore initial state. Run [browser tests](../cracktro.md#integrations).

## Other decks

1. From the deck repo, run `node .agents/skills/cracktro/scaffold.mjs --with repotown`.
   Load in order: `runtime.js`, `repotown.js`, slide scripts, `deck.js`.
2. Register the slide in the host's slide list and use the adapter:

```js
CracktroDeck.slide({
  id: "issue-tour",
  build: () => CracktroRepotown.slide({
    id: "issue-tour", title: "demo/search",
    data: { name: "demo/search", issues: [{ id: "search", title: "Search by label" }] },
  }),
});
```

3. For phone play, run `node .agents/skills/cracktro/serve.mjs --room --port 0`.
   Keep the presenter URL private. Reuse Cracktro's room. Verify a participant
   can play and return without rejoining. See `.agents/skills/cracktro/repotown.md`.
