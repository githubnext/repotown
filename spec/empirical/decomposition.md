# One objective, many agents: ODD+D

## Overview

**Purpose and patterns.** When does parallel work shorten the time to usable
software? Compare parent delivery and work queues, not PR velocity. This is
an opt-in synthetic extension to the [town ODD](odd.md), not a staffing forecast.

**Entities, state and scales.** One town per seed and arm, one objective per
town. [The runtime schema](../../src/engine/playbooks/objective.js) accepts
`game.simulation.objective` with stable `id`, decomposition `version`, integer
`value`, `risk` (0–100), `deadline` (seconds from enrollment), `budget`
(reserved model compute seconds), `policy`, `join` (`required` or `all`),
`boundary` (`merge`, `green-main` or `production`), `concurrency`, `wip`, `handoff`
(seconds per edge), `validate`, `children` and `edges`. The definition is
deep-frozen. The board saves the evolving state separately, including after
closed issues disappear from the map. Unconfigured towns retain per-PR value.

Each child ID names an ordinary issue with matching `work.regions`. It
declares `required`, `inputs`, `outputs`, `contract`, contract `version`,
`capabilities` (developer skill domains), `regions`, `effort` (edit seconds),
agent `profile`, `model`, simulated `quality` and latent per-output `tickets`.
An `alternative` implements an existing contract, not a second requirement.
`variant` selects a mutually exclusive dynamic remainder. In the snapshot,
`parent`, upstream/downstream IDs, owner, agent, consumed heads/outputs,
timestamps, planning, execution, waiting, handoff and rework counters and
merged evidence describe the actual path. The inspector omits defect tickets.
Contracts are named output and revision obligations checked by repository
gates, not executable assertions about program semantics.

Each edge names `from`, `to`, `kind` (ordering, data, interface,
shared-artifact, approval or information), `participants`, `speculate`
and `invalidate` (`change` or `never`). Approval cannot be speculative.
Edges express coordination needs independently of branch file collisions.
The validator rejects dangling inputs, duplicate edges and cycles.

**Process and scheduling.** The [recipe](../../scripts/extension-decomposition-study.mjs)
contracts contiguous intervals of a topological order. An assigned developer
claims through `board.decide`, including simultaneous reservations. A
speculative claim records absent input heads. Review and integration still
wait for all predecessors. A changed binding invalidates the submitted
implementation once, not its siblings. The normal repair playbook must revise
the head; CI and review run again. Compatible inputs need no repair. Output
versions are immutable after landing; a later product change needs a new
objective version. This is not rollback of merged Git history.

The [attention clock](../../src/engine/playbooks/attention.js) charges
context, handoffs and validation to the person's preparation/brief,
then ordinary steering, clarification, editing and interruption phases.
Branch pushes, PR runs, approvals, conflicts, repairs, investigation and
merge groups use the existing pool, ledger and queue. The first fully
approved redundant solution reserves its logical slot. A blocked winner
can stall; losers do not earn value. A required join includes transitive
prerequisites; `all` adds optional work. A green-main boundary waits for
actual successful post-join push evidence. No configured push check means
no such delivery. A production boundary waits for every required winning
pull to reach full airport activation; partial traffic, CI success and
rollback never earn additional value. See [rollout policy](rollout-policy.md).
Missing reviewers, budget or recovery can censor a trial.
The deadline is an observation cutoff, not automatic cancellation.

## Design concepts and decisions

**Decision makers.** Player policy, staffing and WIP choices are interventions.
NPCs choose among legal offers under their playbooks. Configured Actions
respond to GitHub events; no automatic green check or fabricated approval.
The dynamic rule uses current staffing, runner and integration capacity and
the pilot's submission-to-merge time, never future defects. Unobserved
edges permit guesses; contract validation instead waits and uses the
configured manual-check time per input. Participants describe required
coordination; the receiving sponsor bears its time in this simplification.

**Counterfactual decomposition.** `monolith` has one claim. `module`
prefers cuts without adjacent visible dependencies or shared regions;
`tiny` separates every atom. `critical-path` coalesces adjacent spine
work, exposing independent branches. `ownership` groups artifacts by
team and assigns the owner; reviewer expertise is a separate intervention.
`review-aware` caps groups by the smallest downstream capacity. `dynamic`
starts with the first third, activates narrow remaining work only if there
are multiple reviewers, runners, integration credits and agent slots and
pilot downstream time was shorter than its edit effort; otherwise it
retains one coarse remainder. `redundant` races two candidates for the
highest-risk group if risk is at least 70. Dormant issue templates cannot
claim, consume budget or block the join.

**Observation and explanation.** Inspect the objective snapshot for the
longest edit path, zero-slack work, longest dependency depth and maximum
antichain width. This is a resource-free lower bound; speculation can
overlap even that span. Join wait runs from first required landing to last
or cutoff; it is missing if none landed. Imbalance is the range of active
child execution times. Waiting is elapsed time net of recorded work;
idle is residual staffed duty outside focus, concentration, recovery and
blocked time. Compare absolute PR submissions, CI requests and reviews
per offered objective, runner and review waits, group service and rebuilds,
collisions, invalidations, repairs, escapes, debt and distinct encountered
recovery incidents. The largest recorded overhead category explains
pressure, not causal critical-path delay: service and waits may overlap.
Parent deliveries per completed child and AIC per value are undefined
at zero denominator. No failures are dropped from capped lead time.

## Details

**Initialization and inputs.** Use `extensionDesign("decomposition")` from
[the shared design](../../scripts/extension-design.mjs). Run locally:

```sh
node scripts/agent-swarm.mjs
node --input-type=module -e 'import {extensionDesign} from "./scripts/extension-design.mjs"; import {run} from "./scripts/playbook-study.mjs"; const d=extensionDesign("decomposition"); console.log(run(d.seeds[0],d.policies["deadline-module"]))'
node scripts/experiments.mjs show 2026-12-22-decomposition
node scripts/experiments.mjs replay 2026-12-22-decomposition
```

One of 32 independent seed blocks draws 5/8 atoms, 50/100% potentially
parallel work (remaining prefix chained), 10/40% extra edge probability,
30/90% visibility, 75 minutes of edit effort with uniform ±0/60 minutes,
0/12 skill dispersion, 60/900 second handoffs, 1/4 runners and reviewers
and 1/3 merge credits. Reuse atom IDs, effort, fault and alternate tickets,
capability matrix, overlap, graph and service settings within a block.
Exposure changes the actual queue, PR sizes, attempts and encountered
incident windows. Post-treatment jobs are not forced to have identical
timestamps or outcomes. Never bootstrap children or individual PRs.

**Submodels and assumptions.** Synthetic values, not measurements: ten
units per atom at parent activation, one minute of context per dispatch,
standard vs double compute for deliberate routing (+8 quality points on
high-risk groups). Fixed compute reserves edit allocations plus at most
eight standard contexts per objective, without refunds; CI, steering,
debug retries and human repair are separate resources. Actual calls and
token equivalents are also retained. AIC is an illustrative `sampleRun`
draw per delegated session, not billed usage. Specialist routing selects
the highest mean skill on the group's teams rather than the generalist.
An output ticket at least as large as quality exposes a latent fault;
the ordinary defect model handles discovery, repair and regressions.
Both designs start Monday 09:00, step 0.25. Deadline arms stop after
three days; compute arms stop after five. Compare only within designs.

**Analysis.** Paired mean differences use 1,000 bootstrap draws of whole
seeds. Compare fixed 1–5 and maximal children on the first 24 objectives
by mean capped lead time; report choices within 5% of best and test dynamic
versus that frozen choice on the last eight. Capacity strata are exploratory
effect modifiers, not an orthogonal factorial or real-world causal estimates.
The Agent Swarm CLI uses deliberately selected teaching examples, never
additional observations. [StateByte](../ObjectiveJoin.sb.json) checks
strict and speculative paths. [TLA+](../CityObjective.tla) checks a finite
fork with one independent sibling, one irrevocable upstream landing and
one possible invalidation. Liveness requires weakly fair progress, enough
budget and eventual service/approval. It is not a proof for failing CI.

## Measurement, calibration and abstention

[Adapters](../../scripts/empirical/decomposition.mjs) consume locally
prepared, de-identified exports, not live credentials. Keep run/attempt
and source provenance. GitHub input joins `sub_issues`, `linked_issues`,
`blocked_by`, PR base/head references, files, reviews, check runs, recorded
conflicts and corrective PRs. A base ref is evidence of possible stacking,
not proof. Public links **never** establish complete lineage. UAS pairs
session starts/shutdowns by session ID under one `workflow.info`; CAO
projects kebab-case session records. Root, handoffs, tool reuse, critical
path and aggregate counts require explicit instrumentation or enrichment;
these are not promised native fields. Missing metadata is null, not zero.

Provide `validateObjectives` one reconciled observation per root and arm,
with `source`, `repo`, `root`, sortable `period`, `complete`, `arm`,
`factors` and `metrics`. Require independently verified structure and
overhead. Fit integer `handoff`, `density` and/or `observable` bounds on
training roots only using the existing calibrator. Hold out entire specified
repositories, roots and periods at/after the cutoff (including earlier
observations for those roots). Compare distributions of per-objective
mean completed child duration, join wait, PR/CI/review amplification,
invalidation and capped parent lead with Wasserstein/KS and missingness;
compare policy ranks only for matched multi-arm roots. Abstain on incomplete
structure or outside training size, density, visibility or handoff ranges.
No observational fit can resolve unrecorded decisions. Before causal use,
preregister a randomized low-risk objective pilot or staggered rollout with
unchanged branch protections, escape and incident stop rules and full
follow-up of unfinished objectives.

## Evidence note

- [Provably and Practically Efficient Granularity Control](https://doi.org/10.1145/3293883.3295725)
  motivates comparing useful work and parallel overhead; Cilk timings are
  not parameters for agent sessions.
- [Fork–join redundancy and latency/cost](https://arxiv.org/abs/1508.03599)
  motivates counting the winning result separately from resources consumed.
- [Cataldo et al., socio-technical congruence](https://doi.org/10.1145/1414004.1414008)
  links coordination needs and work dependencies to resolution time; file
  overlap alone is not a coordination graph.
- [Gousios et al., pull-based development](https://doi.org/10.1145/2568225.2568260)
  observes variation in PR processing and review. Selection into review
  precludes treating observed differences as a causal review penalty.

## Exploratory results, 2026-12-22

[Raw observations](../experiments/2026-12-22-decomposition.json) at
`376200a` (Node 26.13.1, below the recommended version) reproduced exactly.
There are 38 arms × 32 objectives = 1,216 runs, **not** 1,216 independent
replications. These are simulator measurements, not GitHub or AW telemetry.
Time is elapsed wall-clock time in the simulation, including nights.

| Policy | Delivered by day 3 /32 | Delivered under compute cap by day 5 /32 | Day-3 mean completed children | Day-3 mean CI requests |
|---|---:|---:|---:|---:|
| Monolith | 25 | 31 | 0.78 | 6.34 |
| Module | 13 | 26 | 2.56 | 14.28 |
| Tiny | 10 | 22 | 4.88 | 23.97 |
| Critical path | 15 | 25 | 3.78 | 20.25 |
| Ownership | 13 | 25 | 1.69 | 9.91 |
| Review-aware | 23 | 31 | 1.00 | 7.31 |
| Dynamic | 19 | 26 | 1.47 | 8.13 |
| Redundant | 12 | 16 | 2.53 | 15.72 |

**Granularity and balance.** Contrary to the moderate-split hypothesis,
median capped lead rose from 50.4 hours to the 72-hour deadline for module.
The paired mean increase was 15.0 hours (95% bootstrap interval 10.4–19.9).
Under fixed compute it was 26.6 hours (18.7–34.1). A single child has
zero within-objective execution range by construction; module's positive
range cannot establish better load balance.

**Overhead and the join tail.** Relative to module, tiny added 9.69 CI
requests and 2.44 reviews per objective by day three. Mean observed join
wait increased by 7.46 hours (1.91–13.08, 31 pairs with a first landing).
The observed 95th percentiles were 67.2 versus 67.8 hours; the deadline
truncates this tail. Under fixed compute the mean difference was 13.49 hours
(4.02–23.07, 32 pairs). The largest recorded overhead moved from rework
(19/32 monolith) toward review waiting (13/32 tiny vs 2/32 monolith).
Tiny completed more children **and** had a longer capped parent lead in
24/32 deadline pairs and 29/32 compute pairs.

**Concurrency and downstream capacity.** With one runner, four vs one
module agents changed mean capped deadline lead by +0.74 hours (−0.40
to +2.75); with four runners, −1.44 hours (−8.55 to +6.84). One vs four
reviewers gave respective concurrency effects of −0.32 and −0.25 hours,
both intervals spanning zero. Queue migration is visible, but these
small heterogeneous strata do not establish a concurrency threshold.

**Dependencies and quality.** The adjacent-visible-edge heuristic did
not reduce invalidation: module averaged 0.25 vs 0.125 for equal-sized
splits by day three. Delaying speculation with validation reduced it to
zero, without a clear lead-time gain. The disjoint-region regression
isolates interface invalidation with zero collisions. Sequential specialists
changed escaped defects by zero in the deadline design and −0.031 per
objective under fixed compute (−0.094 to 0); no clear quality gain.
Escapes on undelivered work are not observable as post-merge defects.

**Transfer.** Only one child was within 5% of the minimum training mean
in each design. On eight held-out objectives, dynamic minus that frozen
monolith was +4.66 hours (−3.91 to +11.81) and +13.73 hours (−3.67 to
+32.59) respectively. No pilot in this panel activated the fine remainder;
these comparisons test the fallback, not the effectiveness of the split
branch. A separate deterministic high-capacity test exercises that branch.
The Agent Swarm transfer exercise deliberately selects a case favorable
to concurrency; it is not evidence about prevalence.

**Synthetic calibration check.** Run `node scripts/empirical/decomposition.mjs`.
Eight search evaluations fit a single density (29%) and handoff time
(342 seconds) to the first 24 compute-module and compute-tiny pairs.
On the final eight pairs, Wasserstein distances were 9,265 seconds for
mean child duration, 5,739 seconds for join wait, 0.063 submissions,
1.69 CI requests, 0.31 reviews, 0.31 invalidations and 9,735 seconds for
capped lead. Two-arm order agreed in all eight. This reuses the same
simulator and paired latent seeds, not independent repository or temporal
evidence. No complete external lineage data or prospective pilot was
available. Abstain from real-world predictions and causal claims.
