### Every state of a work item has a look you can read from across town {#world-work}

#### Notes

illustrative

#### Summary

Issues, pull requests, features and code scanning alerts each draw their state into the building, so a state ladder of cards selects the real entity in a synthetic town, and a second town steps one pull request from draft to merged.

#### Keywords

issue plot, assigned, not planned, code scanning hazard, draft wireframe, approval tape, checks running, checks failing, merge conflict, merged lit windows, low health cracks, rubble, PR size, feature stack, planned, building, blocked, shipped, closes, related work, state ladder

#### Captions

- How can I tell what state a pull request is in without opening it?
- The building shows it. Drafts are wireframes, open work has a crane, amber tape means it's waiting on approval and a red cross means a conflict.
- What about issues and security alerts?
- Issues are zoned plots: stakes when open, cones and a trailer once assigned, a check when completed. Code scanning alerts are hazard pads with barriers until they're fixed or dismissed.
- And when one pull request moves along?
- Step it through and watch: the walls go up when it's ready, a red light flags failing checks, the tape comes off on approval and the windows light up when it merges.

#### Reading


[
  {"type":"text","text":"Each tab isolates one kind of work. Pick a state card to centre its example on the paused map."},
  {"type":"table","caption":"Work item states","columns":["Kind","State","Drawn as","Config"],"rows":[
    ["Issue","Open","Survey stakes on a zoned plot","issues[].state"],
    ["Issue","Assigned","Cones and a site trailer","issues[].assignees"],
    ["Issue","Completed / not planned","Purple check / grey slash","issues[].closeReason"],
    ["Pull request","Draft","Wireframe of its design","pulls[].state: draft"],
    ["Pull request","Awaiting approval","Amber tape band","pulls[].approved: false"],
    ["Pull request","Checks running / failing","Roof light; failing adds ! to the sign","pulls[].checks"],
    ["Pull request","Conflict","Red band and cross","unmerged floor below in a feature"],
    ["Pull request","Merged","Lit windows, crane gone","pulls[].state: merged"],
    ["Pull request","Low health","Tinted walls, cracks below 50","pulls[].health"],
    ["Pull request","Closed in a feature","Rubble beside the stack","pulls[].state: closed"],
    ["Pull request","Size","Taller building for more lines","pulls[].size"],
    ["Feature","Planned / building / blocked / shipped","Empty lot / crane on top floor / blocked floor / all merged","features[] + pulls[].feature"],
    ["Code scanning","Open (by severity)","Red pad, barriers, beacons (taller for critical/high)","codeScanning[].severity"],
    ["Code scanning","Fixed / dismissed","Shield check / shield x","codeScanning[].state"]
  ]},
  {"type":"text","text":"The Watch one PR variant steps #61 through draft, ready for review, checks running, checks failing, checks passing, approved and merged. Checks change by a data update, as CI results arrive; ready, approve and merge are world actions. Pull requests link to issues through closes, and to other work through related links."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/render/buildings.js
code: src/engine/render/architecture.js
code: src/engine/architecture.js
code: src/engine/model.js
code: src/engine/render/atlas.js
code: src/engine/view.js
code: src/engine/workflow.js
docs: skills/repotown/references/city.md

#### Rank

total: 74.2
scores: thesis 2, arc 2, focus 1, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 97b6548c8d39
rubric: 1
ranked: 2026-12-18
why: The wireframe-to-lit metaphor works, but eleven alternatives compete for attention and the frame ends on draft.
fix: Use a staged reveal of one PR through checks, approval and merge. Title: Watch one pull request go from wireframe to lit windows.

