# The Growing Organization · adaptive-director ODD

## Overview

**Purpose and patterns.** Does optional future work increase tested output
without destabilizing delivery? Reject a general improvement if matched
towns accumulate more unfinished obligations or trade away tested output.
Compare Fixed to Adaptive, then change one component relative to Adaptive:
Constant (continuous offers without quiet phases), Linear (catalog order
and time target), Assigned (accept all safe offers), Static help, No learning,
Fast adjustment, Short recovery, Long cooldown. Constant means constant
opportunity to admit work, **not** clamping realized queue pressure.

**Entities, state, scales.** One [campaign town](../../public/growing.js),
four residents, a synthetic player, one CI slot, 240 AI Credits and the
ordinary engine. Fourteen 600-tick days, no warmup. One declared policy
per [recipe](../../public/cracktro/studies/adaptive-director.json) arm.
The player sees the same delivered work and controls as the level. No
local storage. Completion and qualification use the [organizational
observer](organizational-leverage.md); include all outstanding work.

**Scheduling.** Classify and land the initial guide; after the opening the
player may install review, repair, tests and intake. At day boundaries
close the previous ledger, settle contracts, publish fixed arrivals, then
recheck accepted batches against the *new* queue. Sample the director once.
The player responds on the new day; no offer can be delivered immediately.
E.g. day 2 consent can yield a day 3 issue, which only counts on observed
delivery. If the queue is unsafe, do not publish. A neglected guide and
growing backlog can suppress all later offers. Finish in-flight work only
through tick 8400; do not drain. Step or reset
[the illustration](https://githubnext.github.io/repotown/cracktro/#com-adaptive-director)
on seed 101. It is not the study sample.

## Design concepts

**Decisions and emergence.** Use the [existing player policies](../../public/cracktro/studies/organization-town.js).
The [treatment adapter](../../public/cracktro/studies/director-town.js) varies
attention success, not the simulator. Each distinct observed personal
success adds two percentage points to competence (cap 100); the non-learner
keeps its initial value. Assistance adds ten points while offered: always
for Static help, otherwise until two independent successes. Hint evidence is
not independent. Response propensity is an assumption, not inferred consent.
Personal learning, system deliveries and director estimates remain separate.

## Details

**Initialization.** Same guide, game seed, role profile and fixed workload
within each pair. Use seeds 101–108 once each, one per profile (automation
enthusiast, novice, reactive, quality, cost, reliability, manager, expert).
Eleven fixed arrivals after the guide. Days 6–7 and 13–14 have no fixed
arrivals: room to prepare the reply workflow or try a larger contract, then
finish outstanding work. The day-six rule applies to optional work too.
This small panel deliberately confounds profile with seed; no subgroup
inference. Workload generator, attention, player decisions, day-specific
acceptance, ranking ties and contract content use separate named streams.
Additional work is treatment, not a different exogenous tape.
Fast adjustment permits 0.35 rather than 0.12 per day, Short recovery
requires one day rather than two, and Long cooldown requires five days
rather than two between published batches. Optional acceptance probability
is one minus half the profile's fractional risk parameter.

**Inputs.** All behavioral parameters, difficulty weights and synthetic
distributions are pedagogical assumptions. No measured human outcomes.
See [director specification and sources](gameplay-director.md). No search
or early stopping. Compare paired differences across the eight units,
2,000 paired bootstrap draws with analysis seed `director-pairs-v1`.
Report resource use and unfinished work.

**Submodels.** The [worker](../../public/cracktro/studies/adaptive-director.js)
exports descriptive graders with the trace. Fit is mean skill alignment of
offers (−1 without offers); novelty is distinct topics per offer. Learning
opportunities count offers with a learning term at least 0.5. Progression
counts demonstrated service milestones. Stability is one minus mean
absolute daily pressure change. Recovery time counts days in recovery,
including censored spells. Oscillation counts reversals of nonzero target
changes; frequency is published batches per observed day. Diversity counts
observed delivery routes. Leverage is hands-off tested output per player
operation (−1 without operations). Sustainability requires ≥80% completion,
tested output, a positive balance and no stall. Irrecoverable counts missed
contract deadlines and merged revisions that can no longer qualify, not a
claim that the whole town is permanently stuck. No proxy measures enjoyment,
boredom, frustration, real productivity or long-term learning.

```sh
npm run build
node scripts/study.mjs run adaptive-director --jobs 1 > /tmp/director.jsonl
node scripts/adaptive-director.mjs /tmp/director.jsonl
```

Trial `traceGzip` holds gzip-compressed UTF-8 JSON encoded as Base64.
The analyzer replays all recorded policy choices, checks consent and
publication receipts, then pairs by seed and checks player and fixed tape.
Missing denominators are excluded; no paired estimate without a reference.
The browser's **Download results** retains the same traces; pass its JSON
file to the same analyzer. The v2 organizational ledger and role evidence
travel with the trace and must pass `assertMeasurement` before analysis.

## Reference results · measurement v2

Rerun on engine `84e69f2cb2f0`, Node 26.15.1, one worker, all 80 trials.
The [historical panel](https://github.com/githubnext/repotown/blob/84e69f2cb2f0/spec/empirical/adaptive-director.md)
predates current-stall and skill-specific readiness (185 offers, 74 wins).
Replaying 1,008 decisions across the nine director arms reproduced 184
offers covering seven of eight topics (no `influx`). Of 133 published batches, 72 met their
own goals by the deadline. These are repeated observations within towns,
not 1,008 independent trials. The table reports means over eight seeds.

| Policy | Arrivals | Qualified | Unfinished | AI Credits | Recovery days | Target reversals |
|---|---:|---:|---:|---:|---:|---:|
| Fixed | 12 | 6.25 | 1.875 | 13.388 | 0 | 0 |
| Adaptive | 14 | 7.125 | 2.5 | 16.000 | 6.25 | 3.875 |
| Assigned | 14 | 7.125 | 2.5 | 15.761 | 6.25 | 3.875 |
| Constant | 14.625 | 7.625 | 2.5 | 17.791 | 0 | 5.75 |
| Linear | 13.875 | 7.125 | 2.375 | 16.045 | 6 | 3.625 |
| Static help | 14 | 7.125 | 2.5 | 16.000 | 6.25 | 3.875 |
| No learning | 14 | 7.125 | 2.75 | 16.000 | 6.25 | 3.625 |
| Fast adjustment | 14 | 7.125 | 2.5 | 16.000 | 6.25 | 4.625 |
| Short recovery | 14.125 | 7.5 | 2.25 | 17.300 | 5.875 | 4.125 |
| Long cooldown | 13.875 | 7.125 | 2.5 | 16.385 | 5.875 | 3.875 |

**What the director knew.** The analyzer's `evidence` counts offers at
decision time, including those later declined. Adaptive made 17 of 20
offers with zero confidence for the selected skill, versus 2 of 20 for
Linear. Without evidence the scorer uses the candidate's mastery target,
so near-perfect Adaptive alignment (mean fit 0.996) is not demonstrated
player readiness. None of the 1,008 samples flagged a current stall;
the panel does not test recovery from a factory stall. Even Fixed changed
from the historical panel, so differences cannot isolate director changes.

**No general improvement.** Adaptive added 0.875 qualified deliveries
(paired 95% bootstrap interval 0.375–1.375) but also 0.625 unfinished
requests (0.25–1.125) versus Fixed. Seeds 102, 103 and 105 had no
qualified delivery under Adaptive; seed 103 left six requests unfinished.
Constant had greater output but higher spending and more reversals. A
faster target adjustment also added reversals without more tested output.
The zero recovery count for Fixed means no controller, not no strain.
The fixed calendar was revised during development to make space for
advanced contracts; these same seeds are development evidence, not an
independent evaluation or a reason to deploy the policy to other towns.
