### Same four people, different roles: compare what each team ships {#dev-compare}

#### Notes

illustrative

#### Summary

Three synthetic towns with the same ten open bugs, the same four equally skilled residents (Ada, Bo, Cy, Dee) and the same seed, differing only in which starter playbooks each resident holds. Generalists: all four hold town.code, town.review and town.repair. Specialists: Ada and Bo code and repair, Cy and Dee only review. One reviewer: Ada, Bo and Cy code and repair, Dee is the only reviewer. Run 1 day and Run 1 week advance all three paused clocks by the same game time. A table compares claims by kind, PRs opened, reviews and requested changes, PRs merged, payroll coins paid and idle time on shift; a stacked bar chart with patterns and in-bar numbers shows how each team's on-shift time splits between coding, reviewing, repairing and idle. All outcomes are simulated.

#### Keywords

generalists, specialists, specialized developers, responsibilities, policy, behavioral policy, playbooks, town.code, town.review, town.repair, residents, claims, reviews, merged pull requests, payroll, coins, idle time, review bottleneck, A/B/C comparison, seed, simulated

#### Captions

- We've given residents playbooks one at a time. What happens when the whole team's roles change?
- Three towns, identical data, skills and seed. Only the playbooks each of the four residents holds differ: everyone does everything, two coders and two reviewers, or three coders and a single reviewer.
- And one button moves all three?
- Run 1 week advances every paused clock by the same game time. The table reads each town's playbook board: claims by kind, PRs opened, reviews, merges, coins and idle time.
- What does a week look like?
- In this seed the generalists merge the most and sit idle the least. The specialist reviewers wait for work early on while their coders wait for review, so that team is idle about a third of its shift. A lone reviewer becomes the queue.
- So specialists are worse?
- Not in general; these are simulated outcomes for one scenario. The point is that a resident's responsibilities are a policy you can program, and you can compare policies side by side before trying them on a real team.

#### Reading


[
  {"type":"text","text":"Three synthetic towns, all demo/team-10: 10 open bugs (5 ui, 5 api), 4 residents (Ada, Bo, Cy, Dee) with skills ui 80 and api 80 and team web, seed dev-compare, one required reviewer, no meetings, paused clock (one game day is 20 game seconds). Generalists: everyone holds town.code, town.review and town.repair. Specialists: Ada and Bo hold town.code and town.repair; Cy and Dee hold town.review. One reviewer: Ada, Bo and Cy hold town.code and town.repair; Dee holds town.review. All outcomes are simulated by RepoTown's models, not measurements of real teams."},
  {"type":"table","caption":"Example simulated readout after 7 game days","columns":["Metric","Generalists","Specialists","One reviewer"],"rows":[["Claims code · review · repair","10 · 11 · 2","10 · 7 · 0","10 · 7 · 1"],["PRs opened","10","8","10"],["Reviews (changes asked)","9 (1)","6 (1)","6 (0)"],["PRs merged","8 / 10","5 / 10","6 / 10"],["Payroll coins paid","79","52","70"],["Idle on shift","9%","30%","19%"]]},
  {"type":"table","caption":"On-shift resident time after 7 game days, % (simulated; sampled every 36 simulated minutes during working hours)","columns":["Team","Coding","Reviewing","Repairing","Idle"],"rows":[["Generalists","58","27","5","9"],["Specialists","49","21","0","30"],["One reviewer","56","23","2","19"]]},
  {"type":"text","text":"Chart: one stacked horizontal bar per team; coding is solid, reviewing hatched, repairing dotted and idle empty, with the percentage written inside each segment wide enough to hold it and a pattern legend. Idle includes waiting for CI."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/board.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 72.7
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 2, voice 1, memorability 3
fingerprint: 168f4429ed19
rubric: 1
ranked: 2026-12-18
why: Day 7 confirms specialists led in both merges (4/10) and idle time (23%); patterned bars distinguish idle time, but captions name the wrong merge leader.
fix: Use aligned bars for merges and idle time and sync the captions. Title: Specialists merged the most and idled the most in this run.

