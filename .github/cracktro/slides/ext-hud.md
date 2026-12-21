### Fix the last red check and the HUD alert disappears {#ext-hud}

#### Notes

illustrative

#### Summary

A synthetic town, demo/ops-deck, starts with three open bugs and four pull requests. Only PR #12, Include the final export row, is open with failing checks; PR #13 awaits review and PR #14 is a draft. One manifest, demo.check-watch, adds a saved search for open pull requests with failing checks (picker.views) and a HUD alert badge (alerts) that shows while that search has a match. Its words state the condition, its tone rises from warn to fail above one match, and View opens the same search.

Before the town loads, the Before the fix frame is drawn from the data with the manifest's own rule: the search matches PR #12, so the alert reads "Failing checks on an open PR: fix before merging". The After PR #12's checks pass frame stays open ("? matches", dashed, "Nothing has changed yet") until the player acts; the lede says the badge shows while the search matches. Pressing Fix PR #12 fills the After frame at once from the authored rule: 0 matches, "No alert: the search is empty" in the same HUD position, still dashed and labelled "Projected by the alert rule · the town confirms once loaded". Once the town is live, both frames are redrawn from town state by the manifest's rule and the status line reports the live HUD badge. Three steps follow the alert in the running town, with the camera on PR #12 throughout. Read the alert reads the badge and the search's matches from the town. Open its search presses the alert's View and lists the same saved search. Fix PR #12 is the explicit action: a pushed fix makes PR #12's checks pass (simulated), and the After frame is replaced by the running town's reading: zero matches, no alert, the badge gone from the same spot. Nothing else changes; Back rewinds to the starting data.

An optional disclosure shows the manifest and keeps the other HUD points: Compare without extension reloads the same data and seed with the built-in HUD only; four buttons add one more manifest each (hud.widgets goal card, awaiting review counter with trend, chart with values as text and Map button; legend.items Rooftop light row; settings.controls Town music and live hints; notifications.filters dependency-bump recipe), and a button fails PR #12's checks again so the alert returns.

Gaps:
- Synthetic towns have no notification inbox, so a notifications.filters recipe installs and validates but draws nothing without signing in.
- HUD toolbar buttons cannot open saved searches; only counters, alert badges and legend rows can.
- Alerts have no viewer API; the deck reads the badge and presses View in the town's HUD.

#### Keywords

extensions, contributes, alerts, badge, saved search, picker.views, pickerCount, failing checks, checks, View, tone, warn, fail, HUD, before and after, prediction, hud.widgets, goal card, counter, trend, legend.items, settings.controls, notifications.filters, illustrative

#### Captions

- The last slide built a counter from JSON. Can a manifest also tell me when something's wrong?
- Yes, with an alert. This one shows while a saved search, open pull requests with failing checks, has a match. Here only pull request twelve matches, so the badge says fix before merging.
- And what does View open?
- The same saved search the alert counts. One list, one rule: the badge and the list can't disagree.
- So how do I make it go away?
- Fix what it counts. Push a fix, pull request twelve's checks pass, the search is empty and the alert disappears from the same spot. The extension never fixed anything; it just followed the facts.
- And it's not just alerts?
- No. Goal cards, trend counters, Legend rows and Settings hints work the same way. Next, extensions change the map to show what's holding up a release.

#### Steps

- Read the alert: read the failing-checks badge and the search's matches from the running town, with the camera on PR #12.
- Open its search: press the alert's View and list the same saved search (PR #12).
- Fix PR #12: push a fix so its checks pass; the search empties and the alert disappears from the same spot.

#### Reading

[
  {"type":"text","text":"ILLUSTRATIVE. Synthetic town demo/ops-deck: three open bugs and four pull requests; only PR #12 is open with failing checks. One manifest adds a saved search (open pull requests with failing checks) and a HUD alert that shows while it has a match. Steps read the alert, open its search, then fix PR #12 and watch the alert disappear."},
  {"type":"table","caption":"Before and after, from the manifest's rule","columns":["Frame","Saved search matches","HUD alert"],"rows":[
    ["Before the fix","PR #12 Include the final export row","Failing checks on an open PR: fix before merging (warn, View)"],
    ["After PR #12's checks pass","0","Hidden"]]},
  {"type":"table","caption":"Steps","columns":["Step","Town action","Reading"],"rows":[
    ["Read the alert","Select PR #12","Badge text and search matches from the running town"],
    ["Open its search","Press the alert's View","Open PRs with failing checks: PR #12"],
    ["Fix PR #12","PR #12 checks pass (explicit, simulated)","Search empty; alert gone from the same spot"]]},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.check-watch\",\"contributes\":[{\"id\":\"failing-prs\",\"point\":\"picker.views\",\"view\":{\"heading\":\"Open PRs with failing checks\",\"aliases\":[\"red checks\"],\"filter\":{\"kind\":\"pull\",\"state\":\"open\",\"checks\":\"failure\"},\"secondary\":\"review\"}},{\"id\":\"checks-alert\",\"point\":\"alerts\",\"widget\":{\"type\":\"badge\",\"tone\":\"warn\",\"picker\":\"failing-prs\",\"visible\":{\"pickerCount\":\"failing-prs\",\"above\":0},\"highlight\":{\"when\":{\"pickerCount\":\"failing-prs\",\"above\":1},\"tone\":\"fail\"},\"value\":{\"when\":{\"pickerCount\":\"failing-prs\",\"above\":1},\"then\":\"Failing checks on several open PRs: fix before merging\",\"else\":\"Failing checks on an open PR: fix before merging\"}}}]}"}
]

#### Visualization

slide-type: concept
techniques: small-multiples, map
composition: juxtaposed
animation: staged-transition
devices: highlight, direct-labels

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/render.js
code: src/engine/ui/hud.json
code: src/engine/ui/notifications.js
code: src/engine/render/buildings.js
code: src/engine/view.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 3, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 00e5f49d24e5
rubric: 1
ranked: 2026-12-18
why: The empty badge slot lands the fix; projection is marked, but the fixture says ILLUSTRATIVE, not SYNTHETIC.
fix: Direct labels: mark the fixture SYNTHETIC and distinguish projected from confirmed state. Title: Fix the last red check and the alert clears.

