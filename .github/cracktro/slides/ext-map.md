### Map layers expose what's holding up v2.0 {#ext-map}

#### Notes

illustrative

#### Summary

A synthetic town, demo/release-train, holds epic #1 (Ship v2.0, release candidate v2.0.0-rc.1) with sub-issues #2, #3 and #4 chained by blockers. Open PR #6, Settings store adapter, would close #2 when merged; its checks have failed and its review is pending. The slide adds extension manifests to that town and follows a single story: which work holds up the release, and why.

The side panel builds the release path from the town's data before the town loads, reading from the release down to its cause and revealing one row per step: epic #1 opens alone; the chain appears with the path (#1 waits on #4, #4 is blocked by #3, #3 by #2, the first blocker); and PR #6, linked as the PR to close #2, appears last. Four steps follow the same path in the running town. The town opens on its built-in streets with the Release path off. Light the path turns on the Release path street layer (city.layers relations blocks plus parent), selects the epic and reports its wire count; unrelated wires dim. Find the blocker selects #2, the first issue in the chain. See what holds it adds the Shipping PRs layer (closes) and selects PR #6, reading its checks and review from the running town. Read the reason first shows the authored Attention rule that matches PR #6, taken from the second manifest's minimap.attention rules (Checks failed: fix before the release), even before the town loads; it then opens the Map's Attention layer and replaces that with the reason the running town gives, or reports that none was shown. The checks stay red until someone or a configured workflow acts; the layer only changes what the town draws and how it explains it.

An optional disclosure shows the two manifests and keeps the other map points: Compare without extensions reloads the same data and seed with built-in streets only, Review state and PR size switch to SQL Map layers (PR size uses the colour-blind-safe Cividis scale), and Build menu opens the relabelled lots.actions menu. Bars over buildings are still replaced by city.bars in the running town.

Gaps:
- Street layer checkboxes have no viewer API; the deck toggles the Layers panel inputs.
- Attention reasons have no viewer API; the deck opens the Map's own data list and reads it.
- lots.actions can relabel and reorder but not hide a built-in choice or add a new kind of building.

#### Keywords

extensions, contributes, city.layers, street layer, Release path, wires, blocks, parent, closes, Shipping PRs, epic, sub-issue, blocker, release, v2.0.0-rc.1, pull request, failing checks, minimap.attention, Attention, reason, Map, minimap.layers, Cividis, city.bars, lots.actions, build menu

#### Captions

- The previous slide put live facts in the HUD. Here, version two is waiting on something. Can an extension change the map to show what?
- Yes. A manifest adds a Release path street layer. Same town, same data: switch it on, select the epic, and its chain of blockers lights up as wires on the roads.
- Where does the chain start?
- Walk it down: the epic waits on four, four is blocked by three, three by two. Issue two is first; nothing downstream can finish before it.
- So what's holding issue two?
- Pull request six would close it, and its checks have failed. The layer doesn't fix that; the checks stay red until someone acts.
- Does the town say why it matters?
- A second manifest rewrites Attention: open the Map and PR six reads "Checks failed: fix before the release". Next, extensions surface triage facts.

#### Steps

- Light the path: turn the Release path layer on and select epic #1; the panel reports its wire count and unrelated wires dim.
- Find the blocker: select #2, the first issue in the chain.
- See what holds it: add the Shipping PRs layer and select PR #6, reading its checks and review from the running town.
- Read the reason: open the Map's Attention layer and show the manifest's reason for PR #6.

#### Reading

[
  {"type":"text","text":"Synthetic town demo/release-train: epic #1 Ship v2.0 (release candidate v2.0.0-rc.1) with sub-issues #2, #3, #4 chained by blockers. Open PR #6, Settings store adapter, would close #2, with failed checks and a pending review. One manifest adds street layers and another adds release Attention rules; the steps follow the path down from the epic to its first blocker and the pull request holding it."},
  {"type":"table","caption":"Release path drawn on the slide, revealed top to bottom","columns":["From","Relation","To","State"],"rows":[
    ["#1 Ship v2.0","waits on","#4 Write the v2.0 upgrade guide","blocked by #3"],
    ["#4 Write the v2.0 upgrade guide","blocked by","#3 Sync offline edits","blocked by #2"],
    ["#3 Sync offline edits","blocked by","#2 Move settings to the new store","first blocker"],
    ["#2 Move settings to the new store","PR to close it","PR #6 Settings store adapter","checks failed"]]},
  {"type":"table","caption":"Steps","columns":["Step","Town action","Reading"],"rows":[
    ["Light the path","Release path layer on (off at first); select epic #1","Release path wire count; unrelated wires dim"],
    ["Find the blocker","Select #2","First issue in the chain"],
    ["See what holds it","Shipping PRs layer on; select PR #6","Checks, review and health from the running town"],
    ["Read the reason","Open the Map's Attention layer","Checks failed: fix before the release"]]},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.release-paths\",\"contributes\":[{\"id\":\"path\",\"point\":\"city.layers\",\"layer\":{\"name\":\"Release path\",\"tone\":\"warn\",\"enabled\":true,\"relations\":[\"blocks\",\"parent\"]}},{\"id\":\"shipping\",\"point\":\"city.layers\",\"layer\":{\"name\":\"Shipping PRs\",\"tone\":\"ok\",\"enabled\":true,\"relations\":[\"closes\"]}}]}"}
]

#### Visualization

slide-type: diagram
analytical-intent: flow
narrative-pattern: journey, reveal
techniques: flow-diagram, map
composition: juxtaposed
animation: staged-transition
devices: highlight, annotation, direct-labels

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/hud.json
code: src/engine/ui/layers.js
code: src/engine/minimap.js
code: src/engine/view.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 100
scores: thesis 3, arc 3, focus 3, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 42588d38096c
rubric: 1
ranked: 2026-12-18
why: The dependency chain leads from the release to a specific PR without implying the layer fixes it.
fix: Highlight: dim the chain when PR #6 is revealed. Title: Follow the release path to the PR with failing checks.

