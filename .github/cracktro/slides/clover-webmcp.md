### Trace a blocked pull request to a missing briefing {#clover-webmcp}

#### Notes

illustrative

#### Summary

Read-only town diagnostics connect a blocked pull request to the briefing a reviewer needs before reviewing another team’s work.

#### Keywords

WebMCP, repotown_city_state, repotown_city_query, RepoTown.query, NPC, playbook, rejected offers, bottleneck

#### Captions

- If the checks passed, what’s holding up this train map?
- Look at the reviewer’s rejected work. The route change is there, but she needs a briefing from the other team.
- What if the author and reviewer are teammates?
- Now she can take the review. The counter still reads one because nobody has approved the change yet.

#### Reading

[
  {"type":"text","text":"On supported browsers, repotown_city_state lists viewer IDs and available queries. Pass the city ID and a query to repotown_city_query. The inspector uses the equivalent read-only JavaScript diagnostics in a paused synthetic town."},
  {"type":"code","text":"RepoTown.query(\"town\", { what: \"state\" })\nRepoTown.query(\"town\", { what: \"entity\", ref: \"routes\" })\nRepoTown.query(\"town\", { what: \"npc\", ref: \"bea\" })"},
  {"type":"table","caption":"Kai’s pull request for express routes, with no meetings scheduled","columns":["Evidence","Different teams","Same team"],"rows":[["Open / blocked pull requests","1 / 1","1 / 1"],["Checks / review","success / pending","success / pending"],["Pull request reason","Waiting for a team briefing","Waiting for review"],["Bea’s review of routes","Rejected: Waiting for a team briefing","On the to-do list, not yet approved"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/debug.js
code: src/engine/model.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/simulation.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 84.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: d30866d6e166
rubric: 1
ranked: 2026-12-18
why: The team toggle shows the briefing rejection become a review offer while the blocked count stays one. The small HUD and inspector bury the contrast. Verified page diagnostics, not WebMCP.
fix: Align Bea's review status and the blocked count for both team settings. Title: Bea can take the review before the PR is unblocked.

