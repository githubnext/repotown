### Change one parameter, keep the seed, and compare two communities side by side {#com-ab}

#### Notes

illustrative

#### Summary

Two synthetic towns generated from the same seed, with the same residents, skills, backlog and engine seed, differ in exactly one parameter picked by the viewer (required reviewers, reviewer share, weekly coins or the agent-session limit); synchronized Run buttons advance both by the same simulated time, a chart compares throughput, backlog and idle residents with A and B told apart by line style and marker shape, and Repeat with the next seed builds a small per-seed table that shows how much the gap varies; all results are simulated observations, not evidence about real communities.

#### Keywords

A/B test, controlled comparison, counterfactual, ablation, one-factor experiment, same seed, seed variability, replication, game.seed, requiredReviewers, review quorum, reviewer share, town.review, weeklyCoins, payroll, sessionLimit, agent sessions, delegation, synchronized clock, cityTime, paused clock, throughput, PRs merged, backlog, idle residents, small multiples, simulated

#### Captions

- If I want to know whether two required reviews slows a team down, how do I avoid comparing two different teams by accident?
- You build both towns from the same seed. Same people, same skills, same backlog, same engine randomness, and only the one setting you pick is different.
- And they run on the same clock?
- Yes. Both clocks are paused, and each Run moves both towns forward by exactly the same simulated time, sampling every two working hours.
- One run could just be luck, though.
- That's what the next-seed button is for. It keeps the comparison, regenerates both towns from a fresh shared seed, and adds a row to the table, so you see whether the gap holds up. It's all simulated, so read it as a way to explore a question, not as a finding about real communities.

#### Reading


[
  {"type":"text","text":"Two synthetic towns, both named demo/ab-commons, generated from the same seed: 28 residents with identical skills, teams, risk aversion and proficiency; 60 open issues and 16 open pull requests; the same engine seed. Baseline: 20% review-only residents (the others hold Code+Repair, Code+Review+Repair or Delegate+Review playbooks), 1 required reviewer, 400 weekly coins, agent-session limit 2. Exactly one of these differs between town A and town B. Both clocks start paused at Monday 09:00 and advance by the same simulated time in two-hour steps on shift."},
  {"type":"table","caption":"Parameter choices (A vs B) and the config field each writes","columns":["Choice","A","B","Config field"],"rows":[["Required reviewers","1","2","game.simulation.requiredReviewers"],["Reviewer share","10% (3 residents)","30% (8 residents)","playbooks town.review developers (review-only residents)"],["Weekly coins","40","400","game.simulation.weeklyCoins"],["Agent session limit","0","3","game.simulation.developers[id].sessionLimit"]]},
  {"type":"table","caption":"Example simulated results from one headless run (values vary by seed)","columns":["Comparison","Seed","Simulated time","PRs merged A · B","Issues not started A · B","Idle A · B"],"rows":[["Required reviewers 1 vs 2","1","Mon 16:57","5 · 0","20 · 20","3 · 3"],["Required reviewers 1 vs 2","1","Thu 13:00","44 · 13","4 · 5","13 · 8"],["Agent session limit 0 vs 3","2","Mon 16:57","6 · 5","33 · 3","3 · 1"]]},
  {"type":"text","text":"Chart: three small multiples titled Throughput (PRs merged, cumulative), Backlog (issues not started) and Idle residents, each with 0 and maximum y labels. Town A is a solid line with filled circles, town B a dashed line with hollow squares, and each line ends with a direct label such as A 44 and B 13. The per-seed table lists seed, working days run, and A · B values for merged PRs, backlog and idle residents; changing the parameter clears it."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/attention.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 92.4
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: e8a26bc58c9c
rubric: 1
ranked: 2026-12-18
why: One changed input, synchronized runs and paired seeds make the comparison interpretable.
fix: Foreground the merged-PR gap in annotated small multiples before showing secondary outcomes. Title: Replay the same town with one extra approval.

