### Explore the repository one district at a time {#world-guide}

#### Notes

illustrative

#### Summary

Explore issues, pull requests, automation, shipping and residents in five focused views of the same repository.

#### Keywords

field guide, legend, building catalog, issue plot, construction, feature stack, factory, agent factory, farm, R&D lab, data center, crate stack, work queue, airport, deployment, Shipyard, release, prerelease, dependency boat, Dependabot alert, code scanning hazard, Town Hall, crafting table, playbook, resident

#### Captions

- So if I open a repository as a town, what am I actually looking at?
- Every piece of the repository gets a building. Issues are zoned plots, pull requests are constructions, and Actions runs are factories with smoke when they're busy.
- And the automation and shipping side?
- Agentic workflows run factories or farms, Copilot sessions work in labs, releases launch from the Shipyard and dependencies dock as cargo boats on the river.
- How do I learn which shape means what?
- Pick any card in the guide and the town centres on the real building, with its config field alongside, so the legend and the world are the same thing.

#### Reading


[
  {"type":"text","text":"Each tab shows one district. Pick a card to centre its example on the paused map."},
  {"type":"table","caption":"Field guide","columns":["Building","Represents","Config"],"rows":[
    ["Zoned plot","Issue (open, completed, not planned)","data.issues[].state, closeReason"],
    ["Hazard plot","Code scanning alert (open, fixed, dismissed)","data.codeScanning[]"],
    ["Construction","Pull request (draft wireframe, approval barrier, conflict, merged, low health, rubble)","data.pulls[]"],
    ["Construction stack","Feature: PRs stacked in dependency order","data.features[] + pulls[].feature"],
    ["Town Hall","Default branch and CI","data.branch"],
    ["Factory","Actions run","data.runs[]"],
    ["Agent factory / farm / R&D lab","Agentic workflow / scheduled issue-filing workflow / Copilot agent session","data.agents[] (lab: true for labs)"],
    ["Data center","Repo memory branch","data.memories[]"],
    ["Crate stack","Work queue","data.queues[]"],
    ["Airport","Deployment environment","data.deployments[]"],
    ["Shipyard dock","Release or prerelease","data.releases[]"],
    ["Cargo boat","Dependency (healthy, outdated, alert)","data.dependencies[]"],
    ["Residents and walkers","People and coding agents","data.people[]"],
    ["Crafting table","Playbook","config.playbooks[]"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/catalog.js
code: src/engine/model.js
code: src/engine/layout.js
code: src/engine/playbooks/tiles.js
code: src/engine/ui/hud.json
code: src/engine/ui/planetariums.js
docs: skills/repotown/references/city.md

#### Rank

total: 71.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: d4805d0d8831
rubric: 1
ranked: 2026-12-18
why: Five district tabs, a card grid, config and a Clover caveat compete with the first click.
fix: Use progressive disclosure with one issue card centering its real plot. Title: Pick an issue card to find its plot in town.

