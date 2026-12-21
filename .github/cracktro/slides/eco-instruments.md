### The HUD sums the town; the map and each tile show where the problems sit {#eco-instruments}

#### Notes

illustrative

#### Summary

A synthetic town, demo/metrics-desk, runs on a paused clock with the HUD visible and the minimap open on the Attention layer. Deck buttons switch between the built-in Status, Activity, Health, Attention and Debt layers and a PR checks layer added by a small extension. They use the viewer API and tick the map's real "Apply layer to town" checkbox to paint the 3D town. Six cards select and focus real buildings: PR #21, PR #24, the failing CI run, the left-pad dependency, a CodeQL alert and the Daily triage agent factory. For each selection, a table compares tile-level metrics (attention reason, floor health, checks, review, the signed simulated debt change on merge, run state, alert, run cost in AIC) with the town-wide HUD aggregate, including the simulated debt counter (8 minutes, borrowed by the merged PR). Repairing PR #21, upgrading left-pad or advancing a day changes both sides live. A bar chart counts Attention tiles per town block to show where trouble clusters: Pull requests holds 3 of 8. A second tab lists every metric RepoTown shows, with its unit, attribution and where it appears. Each is labelled measured (read from GitHub in live towns), simulated, experimental or gap.

Gaps:
- No town-wide health score and no item age or staleness metric exist. Debt now has a HUD counter, but it is simulated only; live towns get no estimates.
- No built-in geographic concentration metric exists; this slide computes one itself.
- PR check failures have no HUD counter.
- Session AIC is never charged to the wallet.
- Painting a layer onto the town has no API or URL option.
- No metric is estimated from a model for a real repository.

#### Keywords

metrics, instruments, HUD, counters, minimap, map layers, attention, status, activity, health layer, technical debt, remediation minutes, interest, PR checks, tile metrics, aggregate, floor health, AI Credits, AIC, wallet, value, geographic concentration, inventory, measured, simulated, experimental, gap

#### Captions

- Where do I read the numbers in RepoTown?
- In two places. The HUD across the top sums the whole town: open issues, blocked PRs, failing builds, alerts, the AI Credits wallet. Each building carries its own metrics: floor health, checks, the last run's cost.
- And the minimap?
- It colours every tile by a layer: status, activity, health, attention, simulated debt, or a custom one like PR checks. Paint it onto the town and you can see the trouble clusters. Here the pull request block holds three of the eight attention tiles.
- Is there a single health score for the whole town?
- No. Health exists per PR and per feature, and it's simulated. Debt does get a town-wide counter, in simulated minutes. There's no town-wide health or concentration number, so this slide computes concentration itself. The inventory tab labels each metric honestly.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/metrics-desk on a paused clock with the HUD visible and the minimap open on the Attention layer. Six PRs (health 38 to 91, one with failing checks and changes requested; the merged one leaves 8 simulated debt minutes), a failing and a running Actions run, a Daily triage agent factory, two dependencies (left-pad with a high Dependabot alert, lodash outdated), one CodeQL alert and two people. Deck buttons switch the built-in Status, Activity, Health, Attention and Debt layers; an extension adds a PR checks minimap layer. Selecting a building compares its tile metrics with the town-wide HUD aggregate. All values are synthetic; health, debt, AIC and value are simulated."},
  {"type":"table","caption":"Attention tiles per town block at start (computed on this slide)","columns":["Block","Attention tiles"],"rows":[["Pull requests","3"],["Dependencies","2"],["Town hall","1"],["Actions","1"],["Issues","1"],["Total","8"]]},
  {"type":"table","caption":"RepoTown metrics inventory","columns":["Metric · unit","Attributed to","Where shown","Label"],"rows":[
    ["Open issues · PRs · drafts · merged","repository","HUD counters; issue trend sparkline","measured"],
    ["Blocked PRs","pull request","HUD, barrier tape, Attention layer","measured"],
    ["Builds · failing · CI · agents active","Actions run, agent factory","HUD, Town Hall CI badge, layers","measured"],
    ["Deployments · releases","environment · tag","HUD counters","measured"],
    ["Dependencies · outdated · alerts","dependency boat","HUD counters, Attention layer","measured"],
    ["Code scanning alerts","hazard plot","HUD counter, Attention layer","measured"],
    ["People · repo memory · stars","repository","HUD counters, Town Hall","measured"],
    ["REST · GraphQL quota left","signed-in session","HUD (live towns only)","measured"],
    ["Waiting work items · crates","work queue","HUD counter","experimental"],
    ["AIC wallet / budget · game day","town, per month","HUD counter, day/night chip","simulated"],
    ["Run cost: last run · month · AIC","agent factory","tile sign, inspector, picker","simulated"],
    ["Value (gems)","adopted output · target","HUD counter, target tile sign","experimental"],
    ["Session AIC","agent lab","tile only; not charged to wallet","simulated, gap"],
    ["Floor health · 0–100","PR; feature = mean","tile bar, cracks, Health and Attention layers","simulated"],
    ["Debt · interest · PR change (remediation minutes)","domain region; feature or standalone PR","HUD counter with trend, Debt and Interest layers, PR inspector","simulated"],
    ["Status · Activity · Attention","tile, person","minimap layers, View list","measured"],
    ["Coins · token cost · reviews · retries","resident, playbook","crafting table, inspector, state query","simulated"],
    ["Defect ledger","defect category","state query only","experimental"],
    ["Town health score · staleness","none","no aggregate or age metric","gap"],
    ["Failing PR checks","pull request","no HUD counter; the layer here is an extension","gap"],
    ["Geographic concentration","block","computed on this slide only","gap"],
    ["Estimated metrics","none","none; live towns get no debt","gap"]]},
  {"type":"table","caption":"Live changes in the demo","columns":["Action","Tile","HUD aggregate"],"rows":[["Repair PR #21","health 38 to 89","PRs under 75 drop by one"],["Select PR #21","debt change +10 min on merge","8 min simulated debt"],["Upgrade left-pad","boat healthy","Dependabot alerts 1 to 0; attention tiles 8 to 7"],["Next day (Daily triage runs)","7.4 AIC last run","wallet 1992.6 / 2000 AIC; value 0"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/hud.json
code: src/engine/minimap.js
code: src/engine/model.js
code: src/engine/view.js
code: src/engine/debt.js
code: src/engine/economy.js
code: src/engine/quality.js
code: src/engine/workflow.js
code: src/engine/playbooks/table.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 77.3
scores: thesis 3, arc 2, focus 1, encoding 3, evidence 2, voice 3, memorability 2
fingerprint: 097bb7c5db27
rubric: 1
ranked: 2026-12-18
why: Six layers and targets dilute the counter-to-tile diagnostic path; the cluster count is slide-computed, not built in.
fix: Use overview-to-detail zoom and show the effect of repairing PR #21. Title: Follow the town's warning to the PR you can fix.

