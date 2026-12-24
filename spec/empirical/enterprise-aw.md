# Overnight maintenance across 1,000 teams

**Routing only small maintenance issues to GitHub Agentic Workflows (AW)
was the one change that met all the sprint targets.** Compared with manual
work, the same 25,000 items spent 7.03 fewer hours open on average and
1,135 more reached merge. First reviews took longer. The independently
trained priority policy did not improve on AW alone.

This is a synthetic workload, not an estimate for a real company. The
[archive](../experiments/2026-12-23-enterprise-aw.json) contains the
assumptions, search decisions, frozen ranking and 500 matched observations
per arm. No live workflow ran and no policy was installed.

## Fresh sprint

| Work routing and priority | Merged | Unfinished | Hours open per item | Hours to first review | Defects per 100 merges | AI credits per pair |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Manual, usual priority | 14,659 | 10,341 | 105.52 | 35.64 | 24.23 | 0 |
| AW, usual priority | 15,794 | 9,206 | 98.48 | 36.24 | 23.90 | 80.95 |
| Manual, learned priority | 14,656 | 10,344 | 105.09 | 35.48 | 24.43 | 0 |
| AW, learned priority | 15,772 | 9,228 | 98.83 | 36.17 | 24.75 | 80.97 |

Time open starts at intake or sprint opening for existing PRs. It ends at
the first linked merge or the cutoff, **including all unfinished items**.
First review measures time to the first completed human review of the same
5,000 starting PRs, also capped. Defects are individual latent defects
present at merge, not defective PRs or observed incidents.

Of 5,161 AW runs with usual priority, 1,073 failed without a PR. Of the
4,088 PRs opened, 2,704 merged, 836 closed unmerged and 548 remained open.
Human-authored merges fell by 1,569, so the net gain was **7.7%**, not
2,704 extra deliveries. Time open fell for 399 team pairs; 316 also merged
more. Some pairs lost throughput: 125 merged fewer changes.

The queue shifted. AW left 1,314 fewer issues without an active or merged
PR but 179 more PRs open. Reviews took 5,126 extra developer-hours (about
one hour per developer), CI used 457 extra runner-hours and AW spent
40,475.87 simulated AI credits. Total defects rose from 3,552 to 3,774.
The interval for the change in the defect **rate** includes zero.

| AW minus manual, usual priority | Estimate | Paired 95% interval | Required bound |
| --- | ---: | ---: | --- |
| Hours open per item | -7.03 | -7.79 to -6.28 | At least 2 hours saved |
| Extra merges, whole company | +1,135 | +968 to +1,307 | At least 0 |
| Hours to first review | +0.60 | +0.07 to +1.14 | At most +3 |
| Defects per 100 merges | -0.34 | -1.30 to +0.55 | At most +1 |
| Mean AW credits per pair, absolute | 80.95 | 78.34 to 83.58 | At most 100 |

Adding the ranking to AW changed time open by +0.34 hours (-0.24 to
+1.01), merges by -22 (-166 to +114) and defects per 100 merges by +0.86
(+0.09 to +1.66). Even against manual work the combined arm's upper
bound was +1.54 defects per 100, beyond the +1 limit.

## How the two choices were frozen

**Workflow scope.** On a separate development sprint, keep the fastest
scope that improves on manual time and meets the other limits on point
estimates. Stop after three moves. Both expansions improved speed but
exceeded the mean credit limit. The third move started from the first,
not the over-budget second.

| Development scope | Hours open | Merges | Credits per pair |
| --- | ---: | ---: | ---: |
| Manual | 104.68 | 14,712 | 0 |
| One-region maintenance (selected) | 99.01 | 15,829 | 80.53 |
| One- and two-region maintenance | 97.96 | 16,009 | 101.45 |
| One-region maintenance and product | 94.54 | 16,513 | 130.96 |

**Developer priority.** The [campaign climb](../../skills/repotown/references/policy.md#compare-campaigns-on-a-development-panel)
asked a different question: could ranking eligible review, repair and coding
offers cut capped first-review wait by three hours versus utility? Each
five-day town had ten developers, eight repositories, 24 issues and no AW.
Six campaigns used two optimizer updates apiece, fresh training seeds and a
common eight-seed development panel. After two misses, the seeded restart
chose a smaller network. A failed fit did not enter the panel.

| Trial | Change | Panel hours saved | Decision |
| --- | --- | ---: | --- |
| 1 | Starting recipe | n/a | Representative fit missed quality limit |
| 2 | Prioritize repairs | 2.81 | Panel missed quality limit |
| 3 | Restart with four hidden units | n/a | Fit missed quality limit |
| 4 | Bound adjustments to the smaller model | n/a | Fit missed quality limit |
| 5 | Pairwise loss on the starting model | 1.76 | Only eligible fit; below target |
| 6 | Raise review priority from trial 5 | n/a | Fit lost too many deliveries |

Only trial 5 went to independent evaluation. On 48 new policy seeds it
saved 4.1 minutes per starting PR (change -1.14 to +0.93 hours, adjusted
p = .911). The intervals allowed more than 0.5 lost merges per town and
one extra defect per 100 merges. The separate WebGPU benchmark had no
adapter. The policy was rejected; no runner-up was tested. Its two company
arms measure transfer of the frozen choice, not a deployment recommendation.

## Company model and evidence (ODD)

**Purpose and population.** Can evening proposals shorten a sprint's
backlog without sacrificing delivery, quality, review responsiveness or
budget? The 5,000 developers form 500 independent pairs of five-person
teams. Each team owns eight exclusive and two jointly staffed repositories.
These 10,000 assignments cover 9,000 distinct repositories in a shuffled
50,000-repository catalog. The other 41,000 have no modeled demand.
Each pair shares a board and two runners across its 18 logical repositories.

**Initialization and scheduling.** Start Monday at 09:00 with one PR per
developer. Add four issues per pair immediately and four at each of the
first nine shift ends. Two shuffled passes over every team's ten repos
produce 40 issues per pair, independent of decisions. Advance in 15-minute
steps for 288 hours through the second Saturday at 09:00. Developers work
ten 09:00-17:00 weekday shifts with a 20-minute morning meeting. There is
no warm-up or drain period.

**Decisions and interactions.** The [replay driver](../../scripts/enterprise-aw-study.mjs)
assigns the usual code, repair, triage and review playbooks. Skills limit
claims to owned or shared work; region names isolate unrelated repositories.
At most two newly arrived one-region maintenance issues per pair per
evening are dispatched once, in intake order. Never dispatch opening work,
product work or security issues in the frozen arms. AW can propose a PR,
not approve or merge it. Failures leave work available to humans.
The engine simulates contention, checks, review and repairs. Each merge
requires successful CI and a human approval on the current head.

**Inputs and limits.** The assumed issue mix is 45% maintenance, 45%
product and 10% security. Changes touch one, two or four regions with
probabilities 70%, 24% and 6%. Builds take 12 minutes with a 5% flake
setting. AW has a hard limit of 24 credits per run and 200 per pair,
separate from the 100-credit mean decision limit. Credits exclude labor,
CI and licenses. This model omits company-wide dependencies, shared
infrastructure across pairs, releases and downstream incidents.

**Inference.** Freeze both choices before drawing new demand and engine
seeds on the same staff and ownership graph. Within each pair clone the
same intake for all four arms. Resample whole pairs 1,000 times for
percentile intervals, recomputing pooled defect rates. Require the less
favorable endpoint to meet every limit. For time open, use 4,096 paired
sign flips and Holm correction across four comparisons. Both AW arms
reduced time open versus manual work (adjusted p < .001 each). Neither
ranking alone versus manual nor combined versus AW did (both p = .448).
Intervals describe simulation variability under these assumptions, not
uncertainty about the assumptions or a forecast.

## Reproduce offline

From this checkout on Node.js 26.15.1+:

```sh
node scripts/experiments.mjs show 2026-12-23-enterprise-aw
node scripts/experiments.mjs replay 2026-12-23-enterprise-aw
```

`show` computes per-pair means and the four planned `comparisons` without
running a simulation. `extraMerges` scales the mean paired change to the
whole company; `creditsPerPair` is absolute spend in the candidate arm.
`replay` checks the design, frozen ranking and input hashes, then compares
all 2,000 sprint records against the current engine. It checks payroll,
defect accounting, ownership, approvals and the workflow funnel. A workflow
can complete before its PR arrives, so outputs are reconciled at cutoff.
The original three- and five-worker runs agreed on the ordered observations.

The archive's `design.revision` identifies the original engine; `commit`
identifies the committed replay code. `development` and `independentPolicy`
are historical summaries. Replay neither repeats selection nor retrains
the rejected ranking.
