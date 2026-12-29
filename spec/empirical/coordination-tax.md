# The Coordination Tax — ODD+D

## Overview

**Purpose and patterns.** When a platform outage interrupts a migration,
does borrowing developers improve delivery across the organization? The
primary contrast is Shared pool minus Dedicated teams in delivered value
after 24 slots. A nonpositive difference counts against a benefit. More
local completions alone do not establish one. Report switching losses, wait,
cost, outages and unfinished work alongside delivery, even when value rises.

**Entities, state and scales.** One synthetic organization has four repositories
(platform, API, web and mobile), four owner teams, 12 people and one installed
app. A person spends at most one slot per step on writing, reviewing or
reconstructing context. An item occupies at most one runner during a check.
Three releases each require one migration item from **every** repository.
Restoration requires the incident item. The system boundary excludes users,
other organizations and external queues.

**Processes and scheduling.** At each slot boundary, admit arrivals and offer
dependency-ready work and pending reviews. Dispatch eligible actors in ID
order, serve previously queued checks, then finish previously approved work.
Notify dependents and score newly complete objectives. A successor can first
act in the following slot. Stop after slot 23 without draining queues.
Count every non-done item as unfinished, including failed automation and,
in intermediate frames, future arrivals. No warm-up, early stopping or retries.

## Design concepts and decisions (+D)

Actors see eligible work, incidents, priorities, skill match and their own
service history, not future arrivals. The scheduler gives incidents precedence,
then focus/recovery, policy score, priority and item ID. Each item admits one
actor per slot. A different eligible writer can continue it. Reviewing competes
with writing; an author cannot approve their own change. A global runner queue
can transmit congestion even between disjoint teams. The engine determines
switch costs from familiarity; no throughput penalty is subtracted afterward.
There is no strategic planning, forecast or optimization over the experiments.

The [recipe](../../public/cracktro/studies/coordination-tax.json) fixes one
reference and 14 interventions. Each repository starts with three local
people; the first is its lead. Team grants cover the union of allowed writers
and reviewers. Unless stated otherwise, both use the same roster and priority
scheduling; only the listed factor changes from the reference.

| Arm | Decision or intervention |
| --- | --- |
| Dedicated teams | Local staff only, one owner approval, four shared runners. |
| Shared pool | All people eligible everywhere. |
| Shared reviewers | Local writers; any person may review. |
| Central review board | Local writers; only the four leads review. |
| Expert pool | Shared pool ranked by skill match and experience. |
| Rotating pool | Shared pool favors other, less-served repositories. |
| Fixed shares | Shared pool targets equal quarters per person. |
| Focus blocks | Shared pool favors staying for four slots. |
| Paired teams | Platform with API, web with mobile. |
| Matrix leads | Local staff plus all leads. |
| Platform surge | Any person may help platform; others stay local. |
| Shared incident response | Only the incident opens to all. |
| Reserved platform runner | Dedicate one of the four runners to platform. |
| Two owner reviews | Require two distinct nonauthor approvals. |
| Automated routine work | Route ordinary tasks to the app at arrival; still require human approval. |

Compare expert, rotating, fixed and focus policies with Shared pool to isolate
scheduling; their reported differences from Dedicated teams combine two changes.
The app treatment changes labor, cost and failure risk together. No claim of
an isolated AI effect or equivalent quality across review policies is supported.

## Details

**Initialization.** One matched organization per seed. Generate the complete
population, skills, preferred authors, workload and dependency graph before
assigning arms. Start at zero with all work scheduled and no prior knowledge.
The workload stream is independent of workflow cost and failure draws keyed
by seed and work ID. No work is added in response to treatment outcomes.

**Inputs.** All parameters are pedagogical, not estimates from repositories.
Each person's skill is their home repository. Preferred authors are uniform
within the home team. Independent discrete uniform draws include both endpoints.
Migration waves arrive at slots 0, 4 and 8 with priority 8, effort 2–5 and
checks lasting 1–2 slots. Each wave's clients depend on platform. Platform
also receives 8–11 routine jobs; each client receives 4–7. Each arrives at
0–14, priority 1–6, effort 1–5, checks 1–3. The incident arrives at 6 with
priority 12, effort 3 and two check slots. Releases score 10 each; restoration
scores 5. Base switch cost is one slot. Budget is 500 AI Credits. App work
uses one productive slot, with price and failure sampled by the
[game economy](../../src/engine/economy.js), not a measured automation model.

**Submodels and measurement.** The [shared model](../../public/cracktro/studies/coordination-tax-model.js)
assigns teams and reads the [portfolio scheduler](../../src/engine/portfolio.js)
and [governance](../../src/engine/portfolio-governance.js). Report human slots
including reconstruction, switches, lost slots, app slots, AI Credits, runner
service and queue wait. Blocked, ready-but-unassigned and pending-review time
are sums of item-slots, not elapsed organization time. Review time includes
the approval slot. Outage duration is capped at cutoff; report restoration
separately. Repository distributions pool four repositories per seed (p10,
median, p90 and maximum); raw rows retain IDs. These are not independent trials.

**Design and uncertainty.** Eight development seeds per arm. Repeat with
switch cost zero or three, one runner (reservation can then monopolize it),
or ten credits, one factor at a time. Evaluate the unchanged arms separately
on eight new seeds with two held-out dependency structures: platform → API →
web → mobile, and a diamond where API and web depend on platform and mobile
needs both. The two graphs reuse seeds; do not pool them. These holdouts test
dependency shape, not transfer to unseen company sizes or real organizations.
No arm selection. Reject duplicate, missing, wrong-panel and short runs; order
by recipe seed. For each metric resample paired organization differences with
replacement 2,000 times (analysis seed 314159), retaining the same index
sequence across contrasts. Report mean difference and percentile 95% interval.
Small-sample, pointwise descriptive uncertainty only; no multiplicity adjustment.

## Reproduction and TRACE

```sh
node --test test/coordination-tax.test.mjs
node scripts/study.mjs public/cracktro/studies/coordination-tax.json --jobs 2
node scripts/coordination-tax.mjs development
node scripts/coordination-tax.mjs
```

The [worker](../../public/cracktro/studies/coordination-tax.js) runs the
development recipe. The [analysis CLI](../../scripts/coordination-tax.mjs)
emits JSON with design, raw rows and summaries; omit the panel to include all
sensitivities and holdouts. Archive it with the source revision. Compare
Dedicated teams and Shared pool at seed 7, step 24. Check matching, work
conservation, replay and worker parity before interpreting differences. The
[interactive slide](https://githubnext.github.io/repotown/cracktro/#com-coordination-tax)
illustrates a separate three-town incident, not a measured trial.

## Replay and deployment staffing: 2026-12-28

`node scripts/coordination-tax.mjs` (Node 26.15.1, engine `84e69f2c`,
serial) reproduced all seven shared-pool value contrasts below, including
the chain floor. The original workload has no deployment step. In a **new
matched probe**, each migration item and the outage require one deployment
slot after approval, sharing four runners and one deployment lane. `unattended`
needs no operator, `operated` requires the first local team member, and
`backups` allows any of the same three local members, in roster order. No
extra staff, permission changes or release windows. Operators compete with
writing and review. Compare `paired.effects.deployment` and `operatorCoverage`
at slot 24 (eight pairs per graph; same bootstrap as above).

| Graph | Value: one operator − unattended [95%] | Value: backups − one [95%] | Restorations out of 8: unattended / one / backups |
| --- | ---: | ---: | ---: |
| Fan | −16.875 [−21.25, −11.875] | +1.875 [−1.25, 5] | 6 / 5 / 6 |
| Chain | −1.875 [−3.75, −0.625] | +1.25 [0, 3.125] | 8 / 5 / 7 |
| Diamond | −6.25 [−10, −2.5] | +2.5 [0.625, 5] | 7 / 5 / 7 |

On the fan, backups shortened observed outage time by 1.625 slots
[−2.375, −0.75], yet their value interval includes zero. Unrestored
incidents count only through cutoff. The one-operator arm averaged 3.125
points on each graph, entirely from restorations; blocked migrations can
reduce both delivery and labor spent. This is a scheduling constraint,
not a test of whether operator oversight prevents bad releases.

## Synthetic results

At seed 7, dedicated teams completed 32 of 38 items; the shared pool completed
18. Across the eight development organizations, sharing reduced mean delivered
value from 33.75 to 17.50 (paired difference −16.25; 95% interval −20 to
−12.5). Sharing left 15.625 more items unfinished on average and consumed
89.375 more human slots, with 133.875 slots lost to reconstruction versus
zero for dedicated teams.

| Panel | Shared minus dedicated value | Paired 95% interval |
| --- | ---: | ---: |
| Free switching | 0 | 0 to 0 |
| Three-slot switching | −28.75 | −30 to −26.25 |
| One runner | −5 | −8.75 to −1.25 |
| Ten credits | −16.25 | −20 to −12.5 |
| Held-out chain | 0 | 0 to 0 |
| Held-out diamond | −11.25 | −15 to −7.5 |

The chain is a floor effect: both arms averaged only the five restoration
points. The credit limit cannot affect this contrast because neither arm
uses the app. These results depend on the scheduler, horizon and assumed
costs; they are not staffing recommendations.

## Paired mechanism probes

The CLI also emits `results[panel].paired` for development, chain and
diamond. Each pair shares the same initial people, work IDs, logical
components and technical graph. The paired output contains per-seed states
including component distributions and bootstrap intervals. Unlike the
catalog contrasts, the comparator varies by row. Differences below are
**right minus left**, eight development seeds at slot 24.

| Intervention (left → right) | Value difference [95%] | Completed difference |
|---|---:|---:|
| Dedicated → shared staffing | −16.25 [−20, −12.5] | −15.625 |
| Fixed shares → dynamic priority | 12.5 [10, 16.25] | 14.25 |
| Central leads → local reviewers | 7.5 [5, 10] | 17.5 |
| Functional writing/review split → local product teams | 11.25 [7.5, 15] | 14.875 |
| One reserved runner each → pooled four | 3.75 [1.25, 7.5] | 3.375 |
| Local routine service → platform team service | −3.75 [−7.5, −1.25] | −17.125 |
| Rotating → protected rotation | 16.25 [12.5, 20] | 27.625 |
| Two shared migration specialists → local reviewers | 12.5 [7.5, 16.25] | 3.125 |
| Local templates → shared automation | 0 [0, 0] | 0 |
| Local approval → two organization approvals | −7.5 [−10, −3.75] | −5 |
| Demand surge → surge with platform reassignment | −3.75 [−7.5, −1.25] | −0.625 |
| Local incident → shared incident roster | −1.25 [−3.75, 0] | 0 |
| Manual → app with fixed review roster | 0 [0, 0] | −13.625 |
| Multiple repositories → monorepo | 16.25 [12.5, 20] | 16.5 |

The functional arm separates leads from implementation. Platform service
routes routine work through three platform developers without assuming a
reuse benefit. The automation pair changes workflow identity, not app
capacity or deployment health; identical throughput is a useful control.
Governance changes stringency as well as scope. Growth compresses ordinary
arrivals into slots 8–10; the treatment extends team membership and writer
eligibility at slot 8. The monorepo preserves separate tasks, reviews and
activation edges, but not cross-repository reconstruction costs. It is not
a model of atomic monorepo commits. Treat bottlenecks as hypotheses: these
probes cannot establish Conway's law or economies of reuse.

### Late staffing sensitivity

Two additional CLI pairs keep the growth workload and original review
roster. At slot 8, `hire` adds one writer to the platform team for new
arrivals. Against `growth`, mean delivered value did not change in any
panel. Development completions changed by +0.125 [−0.25, 0.5], but total
runner waiting increased by 16 slots [11.25, 20]. The extra writer did
not add runners or reviewers.

`train` makes the same hire but withdraws the whole platform team for
two elapsed onboarding slots. Against `hire`, development value changed
by −6.25 [−10, −2.5], versus 0 on the chain and −1.25 [−3.75, 0] on
the diamond. The outage overlaps onboarding by design. This is a
sensitivity to a specified interruption, not evidence that adding people
universally makes a project later.

### Component placement and Conway's law

`results[panel].architecture` holds a separate matched probe. The initial
physical location of each dependent migration task is shifted one
repository around the ring. All people have write permission; reporting
teams, author candidates, review rosters, one required approval, logical
edges and arrivals stay fixed. Team membership is not a CODEOWNERS gate
in this probe. After each slot except the last, the manager may relocate
one unstarted component at a cost of one extra writer slot. The policies
prefer either the assigned writer's team or the largest count of visible
upstream tasks. The fixed arm never relocates. No arm optimizes value.

Differences from fixed placement, with paired organization bootstrap
intervals for delivered value:

| Graph | Policy | Physical cross-repository edges | Value at slot 24 |
|---|---|---:|---:|
| Fan | Team | +3 | +5 [1.25, 8.75] |
| Fan | Dependencies | −6 | −1.25 [−3.75, 0] |
| Chain | Team | 0 | 0 [0, 0] |
| Chain | Dependencies | −9 | 0 [0, 0] |
| Diamond | Team | 0 | +3.75 [1.25, 7.5] |
| Diamond | Dependencies | −12 | 0 [0, 0] |

Fewer physical crossings did not reliably improve delivery. The team arm
explicitly prefers organizational alignment, so the resulting alignment
is not independent evidence for Conway's law. The delivery differences,
including null results, come from the simulated work and resource queues.
