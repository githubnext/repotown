### Give 64 residents their own playbooks and watch community-level patterns emerge {#com-population}

#### Notes

illustrative

#### Summary

Opens the communities band: RepoTown is both a game and an experimental environment for programmable developer communities. One synthetic town, demo/commons, holds 64 residents, the most a town accepts, generated from one seed with six playbook mixes (18 builders on Code and Repair, 12 reviewers on Review, 12 generalists on Code, Review and Repair, 10 agent supervisors on Delegate and Review, 6 triagers on Triage and Repair, 6 newcomers on Code with learning proficiency), individual skills across six domains, teams, risk aversion and affinities, a backlog of 90 open issues and 12 open pull requests and a daily stand-up. Buttons advance the paused clock by 2 hours, 1 day or 1 week of working time in 30-minute steps (nights and weekends in one-hour chunks), yielding after every step and pausing after 12 seconds of wall time per press so the deck stays responsive; press again to continue. A live readout samples the playbook board: a stacked area chart of residents by activity (coding, reviewing, repair or triage, steering agents, waiting on CI or an agent, meeting, idle) and a line chart of PRs opened by residents, merged and open, plus claims, issues started, idle residents, the top idle reason and the measured median step, longest single engine call and frame time. All outcomes are simulated.

#### Keywords

developer communities, population, programmable developers, research environment, experimental environment, playbooks, archetypes, skills, proficiency, 64 residents, MAX_PEOPLE, synthetic backlog, paused clock, activity census, stacked area chart, pull requests opened, merged, idle, review bottleneck, emergent patterns, stand-up meeting, performance, frame time, simulated

#### Captions

- So far we've programmed a handful of developers. What happens with a whole community?
- This town has 64 residents, the most RepoTown accepts. Each holds their own playbooks, skills and habits: builders, reviewers, generalists, agent supervisors, triagers and newcomers, with 90 open issues waiting.
- And the charts?
- Each half hour of simulated work, the slide asks every resident what they are doing. The area chart stacks those answers; the line chart follows pull requests opened, merged and still open.
- What happens over a week?
- In this seed, coding dominates the first morning, then reviewing takes over as pull requests pile up; the stand-up shows as a daily spike, and by Thursday most residents are idle as the fixed backlog runs dry.
- Is that what real teams do?
- We don't know from this; it's simulated by RepoTown's models. What it shows is the environment: program a population, run it, and observe the patterns it produces.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/commons, seed com-population, paused clock starting Monday 09:00. 64 residents (RepoTown's maximum) from one seeded generator: 18 builders (town.code, town.repair), 12 reviewers (town.review), 12 generalists (town.code, town.review, town.repair), 10 agent supervisors (town.delegate, town.review), 6 triagers (town.triage, town.repair), 6 newcomers (town.code, learning proficiency). Skills across ui, api, db, ops, test and a11y; teams web, platform and quality; risk aversion 0-3; some affinities. Backlog: 90 open issues (about 8% security, 25% ux, rest maintenance) and 12 open pull requests, a quarter with failing checks. weeklyCoins 4000, one required reviewer, one 30-minute stand-up at 09:45. Outcomes are simulated by RepoTown's models, not measurements of a real community."},
  {"type":"table","caption":"Example simulated readout (residents by activity at the sample time, of 64)","columns":["Time","Coding","Reviewing","Repair/triage","Steering","Idle","PRs opened","PRs merged","PRs open"],"rows":[["Wk 1 Tue 01:00 (after one press)","—","31","—","—","—","78","9","—"],["Wk 1 Wed 13:00","—","30","—","—","—","89","57","—"],["Wk 1 Thu 13:00","0","13","0","0","50","90","84","18"]]},
  {"type":"text","text":"Charts: a stacked area of residents by activity, one sample per 30 simulated minutes on shift, with a distinct fill pattern per band (solid coding, diagonal hatch reviewing, dots repair/triage, cross-hatch steering, vertical bars CI/agent wait, horizontal bars meeting, plain idle) and direct labels with the latest counts; and three white lines (solid with circles: opened by residents; long dashes with squares: merged, including the 12 starting PRs; short dashes with triangles: open) with direct end labels. The x axes mark working days. The readout also shows claims, issues started, issues not started, idle residents, the top idle reason, the median step, the longest single engine call and the frame time. Each button press advances at most 12 seconds of wall time."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/catalog.js
code: src/engine/model.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/board.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 72.7
scores: thesis 2, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 5d1b337761e6
rubric: 1
ranked: 2026-12-18
why: Six roles, two charts and timing diagnostics compete with the first click; the stage is still loading in the sample.
fix: Foreground Run 1 week and annotate the coding-to-review crossover. Title: Run a week and watch coding give way to review.

