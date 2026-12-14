---
applyTo: "public/cracktro/**,.github/cracktro/slides.md"
---

# Integrate RepoTown into a Cracktro slide

Run `cracktro-setup` first. Use the **local game** for this repository's
deck so the demo matches the game being shipped. Use **Cracktro's adapter**
for a separate deck that needs a released game or shared room. Do not load
both runtimes on the same slide.

## This repository: use the deck's `town()` helper

1. Find a related slide in [the slide list](../cracktro/slides.md) and read
   its summary. For example, [dev-planning](../../public/cracktro/deck/dev-planning.js)
   shows how to advance a seeded town and read the result.
2. Create `public/cracktro/deck/<id>.js`. Pass `town()` a campaign `level`
   or a synthetic `config`. Let players, playbooks and workflows determine
   outcomes. Never put credentials or private data in a scenario: **Open**
   shares its starting configuration in the URL.

   ```js
   window.CracktroDeck.slide({
     id: "issue-tour",
     build: ({ slide, town }) => slide({
       group: "play",
       kicker: "Issues",
       title: "Find the search request",
       lede: "Select the issue to inspect its details.",
       towns: [town({
         title: "demo/search",
         config: {
           data: {
             name: "demo/search",
             issues: [{ id: "search", number: 1, title: "Search by label", state: "open" }],
           },
           game: { game: "town", seed: "issue-tour" },
         },
       })],
     }),
   });
   ```

3. Keep the town in `slide({ towns: [...] })`. The helper loads the same-origin
   game in an interactive frame and disposes of it on exit. Don't create a
   second iframe or mount the engine yourself. See the [deck guide](../../public/cracktro/README.md)
   for variants, camera framing and keyboard steps.
4. Add `<script defer src="./deck/issue-tour.js"></script>` to
   `public/cracktro/index.html` before `deck.js`, in slide-list order. Use
   the same ID in the filename, registration and slide metadata. Follow
   [Before publishing](../cracktro.md#before-publishing) to regenerate the
   index and captions.

Run `npm run build` then `node .agents/skills/cracktro/serve.mjs --port 0`.
Open the printed deck URL with `#issue-tour`. Verify that **Play** gives
the town keyboard focus, **Shift+Esc** returns it to the deck, **Reset**
restores the scenario and **Open** shows the same starting issue. Navigate
away and back to check for a fresh town. Run the [browser tests](../cracktro.md#integrations).

## Standalone Cracktro deck: use the release adapter

From the consuming checkout with Cracktro installed and its layout configured,
run `node .agents/skills/cracktro/scaffold.mjs --with repotown`. Load
`repotown.js` after `runtime.js` and before the slide scripts. Register the
slide and its metadata as above, but return the adapter instead of using
this repository's `town()` helper:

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

The adapter mounts on entry and destroys the game on exit. For phone play,
preview with `node .agents/skills/cracktro/serve.mjs --room --port 0`.
Open the private presenter URL and verify that a participant can choose
**Play Repotown** and return to the presentation without rejoining. Reuse
Cracktro's room, not a second game server. Consult the installed skill's
`repotown.md` for supported options and release provenance.
