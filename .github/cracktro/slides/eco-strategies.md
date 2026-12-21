### Same backlog, same seed: the strategy you pick decides what a week buys {#eco-strategies}

#### Notes

illustrative

#### Summary

Three synthetic towns with the same 12 open issues, 3 residents, seed and 300 AIC budget, differing only in strategy: Hand-code (residents bound to the town.code and town.review playbooks), Delegate (town.delegate and town.review: residents brief and supervise simulated Copilot sessions) and Automate (three scheduled agentic workflows that open a PR each day while residents only review). Run 1 day and Run 1 week advance all three paused clocks by the same game time. A table compares merged PRs, issues addressed, payroll coins, agent tokens, AI Credits spent and left, workflow Value and PRs closed unmerged, and a line chart plots merged PRs by day with a distinct marker and dash per strategy. All outcomes are simulated. The slide closes the economy band: player decisions shape the town's economy.

#### Keywords

strategy, economy, playbooks, town.code, town.delegate, town.review, scheduled workflow, agentic workflows, Copilot sessions, delegation, payroll, coins, agent tokens, AI Credits, AIC, budget, Value, merged pull requests, issues addressed, A/B/C comparison, seed, simulated

#### Captions

- Last question for the economy: if I start three towns exactly the same, how much does my strategy matter?
- That is this slide. Same twelve issues, same three residents, same seed, same 300 credit budget. Only the playbooks and workflows differ.
- Walk me through the three.
- Hand-code binds the residents to code and review. Delegate has them brief and supervise Copilot sessions, then review. Automate adds three scheduled workflows that open a pull request every day, and the residents only review.
- And Run 1 week moves all three together?
- Yes, the same game time in each. After a week, delegating has typically merged the most and addressed the most issues, hand-coding has spent the most payroll, and automation has spent most of its AI Credits on PRs that address no issue, with some closed unmerged.
- So a second week just extends the lead?
- Not necessarily. Hand-coding can catch up, and automation runs its budget dry, so its factories break until next month. Each strategy pays in a different currency: coins, agent tokens or AI Credits.
- Which makes the point of the whole band.
- The seed is the same; the decisions are not. The player's choices shape the town's economy.

#### Reading


[
  {"type":"text","text":"Three synthetic towns, all demo/backlog-12: 12 open issues, 3 residents (Ada, Bo, Cy), seed eco-strategies, 300 AIC monthly budget, paused clock (one game day is 20 game seconds). Hand-code: residents bound to town.code and town.review. Delegate: residents bound to town.delegate and town.review. Automate: three scheduled Copilot workflows (tools github and edit, output create-pull-request) and residents bound to town.review only. All outcomes are simulated by RepoTown's models, not measurements of real teams; a reload can give slightly different numbers."},
  {"type":"table","caption":"Example simulated readout after 7 game days","columns":["Metric","Hand-code","Delegate","Automate"],"rows":[["Merged PRs","1","11","6"],["Issues addressed","1 / 12","11 / 12","0 / 12"],["Payroll coins paid","63","30","16"],["Agent tokens (normalized)","0","162k","0"],["AIC spent · left","0 · 300","0 · 300","281 · 19"],["Value (adopted workflow outputs)","0","0","60"],["PRs closed unmerged","0","0","5"]]},
  {"type":"table","caption":"Example simulated readout after 14 game days","columns":["Metric","Hand-code","Delegate","Automate"],"rows":[["Merged PRs","11","11","8"],["Issues addressed","11 / 12","11 / 12","0 / 12"],["Payroll coins paid","96","30","24"],["Agent tokens (normalized)","0","162k","0"],["AIC spent · left","0 · 300","0 · 300","300 · 0 (budget dry)"],["Value (adopted workflow outputs)","0","0","80"],["PRs closed unmerged","0","0","7"]]},
  {"type":"text","text":"Chart: merged PRs by day, one line per strategy (Hand-code: circles, solid; Delegate: squares, dashed; Automate: triangles, dotted), directly labelled with the latest value. Issues addressed counts distinct issues from the original 12 that merged PRs close. Closed issues normally expire after one game day. This comparison sets game.closedIssueRetentionDays to 0 in all three towns so the links to merged PRs survive both weeks. Scheduled workflows have no issue target, so their PRs address none. Value counts only adopted workflow outputs."}
]

#### Evidence

verified: 6123f2260e02a08f3464af3b0b1c4808e56f6230 2026-12-13
code: src/engine/world.js
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 84.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 80041a30f9a4
rubric: 1
ranked: 2026-12-18
why: Merged PRs get the chart even though issues addressed matter to the result; one seed cannot establish what usually wins.
fix: Use aligned small multiples and reveal issues addressed before spending. Title: Three strategies spend differently to clear the same backlog.

