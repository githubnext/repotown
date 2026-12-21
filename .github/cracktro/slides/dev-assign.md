### Nothing moves until a playbook is assigned to a resident {#dev-assign}

#### Notes

illustrative

#### Summary

Residents only take work once a playbook is assigned to them, either seeded in the URL through config.playbooks or live through the board API's enable and setAssignments; pinning, importing or previewing a playbook never starts work.

#### Keywords

assign playbook, config.playbooks, board API, world.playbooks, setAssignments, enable, pin, disable, entries, preview, import, starter, town.review, town.code, town.repair, paused clock, cityTime, advanceTime, claims, submissions, reviews, merges, payroll, crafting table, Assignees, Enable playbook, resident grid, Apply changes, npcEditor, lock NPC behavior

#### Captions

- Two residents, four issues, two green pull requests, and the clock is paused. What happens if I just let a few days pass?
- Nothing at all. With no playbook assigned, nobody claims anything, no matter how long you wait.
- So the variants only change which playbooks the URL seeds?
- Exactly, same data and same seed. Give one resident the review starter and both pull requests get approved and merged on the first day or so. Give the other the code starter and pull requests start appearing, one per issue, but they sit waiting for review until both are assigned.
- Can I do that without reloading the town?
- Yes, through the board. Pinning a playbook just saves it disabled, so nothing moves. Only enable or setAssignments starts offering work. Players do the same at the crafting tables, and a level can lock that editor entirely.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/assign, with four open issues, two green pull requests by Copilot and two idle residents with UI and API skills. The clock is paused at Monday 09:00. The four variants differ only in config.playbooks. Counts are simulated outcomes from the deck's runs of the same seed, not measurements."},
  {"type":"table","caption":"Board counters after advancing the paused clock","columns":["Variant (config.playbooks)","After 1 day: claims, PRs opened, reviews, merged, coins paid","After 4 days: claims, PRs opened, reviews, merged, coins paid"],"rows":[
    ["none","0, 0, 0, 0, 0","0, 0, 0, 0, 0"],
    ["town.review for one resident","2, 0, 1, 1, 2","2, 0, 2, 2, 4"],
    ["town.code for the other resident","2, 1, 0, 0, 5","4, 4, 0, 0, 20"],
    ["both","4, 1, 1, 1, 7","9, 4, 4, 4, 29"]
  ]},
  {"type":"table","caption":"Board calls","columns":["Call","Effect"],"rows":[
    ["pin(manifest)","saves a disabled book; no work starts"],
    ["setAssignments(id, [{ manifest, priority }])","replaces one resident's whole list and activates those books; [] clears it"],
    ["enable(manifest, [ids])","replaces one book's definition and developer list and activates it"],
    ["disable(id)","stops new claims for everyone on that book"]
  ]},
  {"type":"code","language":"json","caption":"config.playbooks for the Both variant","text":"[{ \"manifest\": \"town.review\", \"developers\": [\"mona\"] }, { \"manifest\": \"town.code\", \"developers\": [\"ducky\"] }]"},
  {"type":"text","text":"In game, a crafting table opens the playbook in an issue-style form where players choose Assignees and Enable playbook, or a resident's grid where they drop playbooks and Apply changes. With game.features.npcEditor off, the tables are hidden and pin, enable and setAssignments throw, while existing assignments keep working. Gap: a URL cannot seed config.playbooks in a locked town."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/tiles.js
code: src/engine/playbooks/table.js
code: src/engine/view.js
code: src/engine/features.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 68.2
scores: thesis 2, arc 3, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: 394dd146297d
rubric: 1
ranked: 2026-12-18
why: Controls and counters bury the first move. Nothing moves overstates the result because the clock can still advance.
fix: Use a matched before and after with Mona's rule off and on. Title: Enable a review rule to put Mona to work.

