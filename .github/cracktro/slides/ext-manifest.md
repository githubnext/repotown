### One JSON manifest plugs new views into 36 points of the town {#ext-manifest}

#### Notes

illustrative

#### Summary

A synthetic town, demo/merge-desk, has three issues and five pull requests; two are approved, pass checks and have no conflict. The town loads with the ?diagnose flag in four variants. Without extension shows only the built-in HUD. config.extensions installs a three-entry manifest from the URL scenario: a Ready to merge saved search, a HUD counter bound to it (it reads 2 and opens the same list) and a Legend row that explains the marker. As a Planetarium delivers the same contributions as a building in town data, which installs on load. The deck then selects that building.

Dashboard installs a separate demo.flow manifest through config.extensions and opens the Merge desk chart with dashboard=demo.flow:desk. Its experimental metrics contribution samples the count of open pull requests once per simulation second, retaining up to 60 samples. The dashboards contribution reads demo.flow:open from the worker's observations table and plots the last minute of simulation time. Four PRs are open, excluding the draft; only two are ready to merge. Select Merge desk to collapse or expand the chart, or Dashboards to close or reopen it.

The Anatomy tab shows the example JSON: version 1, a stable id, and 1 to 1,024 contributions. Each contribution has an id, one of 36 points and exactly one payload. The inventory lists all 36 points in six groups: HUD and signals (5, ext-hud), Map and streets (5, ext-map), Look and language (3, ext-themes), Find and inspect (10, ext-inspect), Act and delegate (11, ext-actions), and Experimental (2, ext-manifest). The dashboard definition has its own API version, repotown.dev/v1alpha2.

The Validate tab installs real manifests into the running town. The validator rejects each of these and names the path: an unknown point, custom CSS, an RGB colour instead of a theme tone, a logo below 3:1 contrast, a blank chart label, blank legend text, a script command and an unknown search. Install adds a small alert extension at runtime. Hot reload swaps its text and tone in place. A broken reload is rejected and the last good version stays. Remove disposes only that extension. Open Extension preview opens the town's own JSON editor. The Install tab lists every installation route with its status.

Gaps:
- A town cannot load an extension from a hosted manifest URL.
- The game has no extension gallery or catalogue, and no list to enable or disable extensions.
- Editing a manifest file does not hot-reload a running town. Hot reload works only through the runtime API, Extension preview, Planetarium data updates and Clover in live SDK mode.
- Clover authoring needs the local Copilot SDK preview (live).

#### Keywords

extensions, manifest, contributes, contribution points, JSON schema, version 1, picker.views, hud.widgets, legend.items, dashboards, metrics, observations, SQL, alerts, validation, accessible colors, contrast, theme tones, labels, diagnostics, Extension preview, diagnose, Planetarium, config.extensions, install, hot reload, reload, dispose, Clover, gap

#### Captions

- How do I add something new to the town?
- Write a JSON manifest with a version, an ID and a list of contributions. Each contribution picks one of 36 points and gives it one payload.
- Does it have to be code?
- No JavaScript needed. This example adds a Ready to merge search, a counter that reads two and a Legend row. Put it in the town's config or in a Planetarium building, and it installs when the town loads.
- Why does the Dashboard example show four instead of two?
- It counts all open pull requests except the draft. Only two are ready to merge. Two experimental points work together here: metrics samples the count with SQL, and dashboards plots those samples over time.
- What stops a bad extension?
- The validator. It rejects unknown points, CSS, raw colours, a low-contrast logo, blank chart labels and script commands, and it says exactly where the problem is. A broken hot reload keeps the last good version.
- Can I browse a store of extensions?
- Not yet. There's no gallery, no loading a manifest from a URL and no file watching. Those are gaps.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/merge-desk with three issues and five pull requests, two of them ready to merge. Variants: no extension; the demo.merge-desk manifest installed via config.extensions; the same contributions as a Planetarium building. The Ready to merge HUD counter reads 2."},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.merge-desk\",\"contributes\":[{\"id\":\"ready-prs\",\"point\":\"picker.views\",\"view\":{\"heading\":\"Ready to merge\",\"aliases\":[\"mergeable\"],\"filter\":{\"kind\":\"pull\",\"ready\":true}}},{\"id\":\"ready-count\",\"point\":\"hud.widgets\",\"widget\":{\"type\":\"counter\",\"label\":\"Ready to merge\",\"icon\":\"git-merge\",\"tone\":\"ok\",\"picker\":\"ready-prs\"}},{\"id\":\"ready-legend\",\"point\":\"legend.items\",\"item\":{\"markers\":[{\"icon\":\"git-merge\",\"tone\":\"ok\"}],\"picker\":\"ready-prs\",\"value\":\"Ready to merge: approved, checks passing, no conflict\"}}]}"},
  {"type":"text","text":"Fourth variant: Dashboard loads demo.flow from config.extensions and opens demo.flow:desk. The experimental metrics entry samples four open PRs, excluding the draft, with interval 1 and capacity 60. The dashboards entry plots the last minute of simulation time in a Merge desk chart. Its title collapses or expands it. Dashboards closes or reopens it."},
  {"type":"code","text":"SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'\n\nSELECT time, value FROM observations WHERE metric = 'demo.flow:open' AND time >= :range_start AND time <= :range_end ORDER BY time"},
  {"type":"table","caption":"All 36 contribution points by purpose","columns":["Group","Points","Shown on"],"rows":[
    ["Experimental","dashboards, metrics","ext-manifest"],
    ["HUD and signals","hud.widgets, alerts, legend.items, settings.controls, notifications.filters","ext-hud"],
    ["Map and streets","minimap.layers, minimap.attention, city.layers, city.bars, lots.actions","ext-map"],
    ["Look and language","lots, brands, ui.locales","ext-themes"],
    ["Find and inspect","picker.views, navigation.groups, inspector.sections, tooltip.fields, dialog.views, dialog.fields, dialog.timeline, dialog.labels, dialog.users, dialog.actions","ext-inspect"],
    ["Act and delegate","actions, interactions, issue.templates, session.prompts, session.context, session.review, queue.cards, queue.review, craft.recipes, crafting.tabs, clover.projections","ext-actions"]]},
  {"type":"table","caption":"Rejected manifests (validator excerpts)","columns":["Attempt","Validator message"],"rows":[
    ["Unknown point","point: expected one of hud.widgets, minimap.layers, picker.views, …"],
    ["Custom CSS","unknown property style"],
    ["RGB colour","widget.tone: expected one of open, ok, warn, fail, info, accent, done, agent, run, idle"],
    ["Low-contrast logo","brand.fg: logo needs at least 3:1 contrast against brand.bg"],
    ["Blank chart label","widget.label: expected a nonempty accessible label, number or binding"],
    ["Blank legend text","item.value: expected a nonempty accessible label, number or binding"],
    ["Script command","widget.command: expected one of camera.left, camera.right, camera.in, …"],
    ["Unknown search","widget.picker: unknown picker ghosts"]]},
  {"type":"table","caption":"Installation routes","columns":["Route","Status"],"rows":[
    ["config.extensions in the URL scenario","implemented"],["Planetarium building in town data","implemented"],["Extension preview (?diagnose)","implemented"],["Embedding page: install, reload, dispose","implemented"],["Clover authoring","live"],["Load from a manifest URL","gap"],["Extension gallery","gap"],["File-watch hot reload","gap"]]}
]

#### Evidence

verified: 0ddbaeed618dcda2d967f136a011a9bd4404feb8 2026-12-13
code: src/engine/ui/extension.schema.json
code: src/engine/ui/dashboard.schema.json
code: src/engine/ui/dashboard-overlay.js
code: src/engine/ui/dashboard-data.js
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/preview.js
code: src/engine/ui/planetariums.js
code: src/engine/view.js
code: public/play.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 62.1
scores: thesis 3, arc 1, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: 4df14a517c10
rubric: 1
ranked: 2026-12-18
why: Code, inventory and install routes bury the payoff: one search powers three views.
fix: Staged reveal: click the counter first, then trace it to the search and legend. Title: One search powers the list, counter and legend.

