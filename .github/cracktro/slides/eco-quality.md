### Weaker tests ship more hidden defects {#eco-quality}

#### Notes

illustrative

#### Summary

One synthetic town with twelve open agent pull requests (Codex and Pi, visible floor health 38 to 84) and four residents on the review and repair starter playbooks. Three variants reload the same town and change only test coverage: thin (10% reach and assertion), RepoTown's default per-category table, and thorough (95%). Advancing the paused clock day by day reads the playbook defect ledger: defects introduced, caught by tests or review, fixed by repair, shipped by merged PRs and still open. A chart plots defects shipped per day for each variant. In this seeded run thin tests shipped 5 of 17 defects, default 3 and thorough 0; across six seeds thin shipped 2 to 5, default 1 to 5 and thorough 0 to 2. RepoTown also shows floor health, check states, failing runs and dependency and code scanning alerts. Technical debt is a separate simulated model of remediation minutes, covered on the next slide; it does not change this ledger. Staleness, utilization and capacity are not measured. All outcomes are simulated.

#### Keywords

quality, defects, technical debt, test coverage, code review, escaped defects, floor health, PR health, defect ledger, playbooks, review, repair, checks, staleness, utilization, capacity, gap, simulated

#### Captions

- How does RepoTown measure quality?
- Two ways. Every pull request floor has a visible health from 0 to 100; low floors crack. Underneath, the playbook simulation keeps a hidden defect ledger: what each PR introduced, who caught it, and what shipped.
- What changes between the three buttons on the town?
- Only test coverage. Same twelve agent PRs, same four reviewers, same seed. Thin tests catch almost nothing, so reviewers find some defects and merges ship the rest.
- And thorough tests?
- They catch nearly everything before review, and repairs fix it. In this run that is zero shipped against five with thin tests. Across six seeds the order holds, but the numbers vary, and they are all simulated.
- So shipped defects become technical debt?
- No, debt is its own model: simulated remediation minutes per code region, independent of defects and health. That's the next slide. A shipped defect never comes back as a bug, and there's no staleness, utilization or capacity metric. Those are gaps.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/quality-yard, seed quality-4, paused clock. Twelve open pull requests by the codex and pi agents with green checks, floor health 38 to 84 and 5 to 8 code regions each, and four residents bound to the town.review and town.repair playbooks. For an agent-authored PR the hidden quality starts from its floor health, and each region independently hides a defect with probability (100 - quality) / 200. Tests catch a defect when they reach the behavior and assert on it; reviewers in proportion to skill; known findings block approval until a repair; merging ships whatever is still hidden. Variants change only game.simulation.coverage. Residents work weekdays only. All outcomes are simulated."},
  {"type":"table","caption":"Simulated defect ledger at day 14, seed quality-4","columns":["Metric","Thin tests","Default tests","Thorough tests"],"rows":[["Defects introduced","17","17","17"],["Caught by tests","1","5","16"],["Caught by review","10","9","1"],["Fixed by repair","11","12","16"],["Shipped (escaped)","5","3","0"],["Still in open PRs","1","2","1"],["PRs merged of 12","10","9","11"],["Reviews, repairs","19, 12","18, 13","12, 13"]]},
  {"type":"table","caption":"Simulated defects shipped by end of day (seed quality-4)","columns":["Day","Thin tests","Default tests","Thorough tests"],"rows":[["2","0","0","0"],["3","0","1","0"],["8","1","1","0"],["9","3","2","0"],["11","5","2","0"],["12","5","3","0"],["14","5","3","0"]]},
  {"type":"table","caption":"Simulated defects shipped by day 14 across six seeds","columns":["Variant","Range"],"rows":[["Thin tests","2 to 5"],["Default tests","1 to 5"],["Thorough tests","0 to 2"]]},
  {"type":"table","caption":"What RepoTown measures about quality","columns":["Measure","Status"],"rows":[["Floor health 0 to 100 per PR, feature mean","implemented"],["CI check state, failing runs, dependency and code scanning alerts","implemented"],["Playbook defect ledger by category","simulated"],["Technical debt as remediation minutes per region (next slide)","simulated"],["Shipped defects returning as bugs","gap"],["Issue age or staleness","gap"],["Utilization or capacity","gap"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/quality.js
code: src/engine/playbooks/quality.js
code: src/engine/playbooks/defects.json
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/model.js
code: src/engine/debt.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 62.1
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: d8b7329ba154
rubric: 1
ranked: 2026-12-18
why: The ledger, floor health and debt bury the shipped-defect reveal; the overlapping seed ranges do not establish the narrated ordering.
fix: Use paired dot plots by seed after showing one matched run. Title: In this run, thin tests let five defects ship; thorough tests let none.

