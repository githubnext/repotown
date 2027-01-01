# Phase 2G.2 — Mechanism validation

Exploratory synthetic diagnostics, not a replacement for the
[qualified fixed cohort](adoption-qualification.md). No refitting, retuning,
automatic remediation or changes to the historical exposure gates.

**Finding: congestion emerges, but the delivery result depends on the
assumptions.** With identical demand and reviewer supply, more ready work
competes for assignments. Waiting still rises after matching both nominal
implementation demand and initial defect generation. But matching initial
defects alone changes the four-seed clean-merge adoption estimate from
−1.75 to +2.50, and the staffing interaction from +4.25 to −0.50. The
model does not establish a universal verification paradox or its workplace
magnitude. The [publication](fixtures/agent-adoption-mechanisms-v1.json)
contains 1,744 cells in 54 runs, **not 1,744 independent observations**.

## Before and after: recovering the denominators

The question's percentages are reference claims, not all recoverable
as the same contrast. We used the original 80 seeds, four days, manual A
versus access and delegation B, two reviewers and baseline quotation.
Percent change is the ratio of arm means minus one. Brackets are paired
pointwise 95% intervals on **absolute B−A**. Do not mix them with the
historical simultaneous intervals or interpret a replay as replication.

| Quantity | Reference claim | A | B | Change | B−A [interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Implementation h | −86% | 107.14 | 15.94 | −85.1% | −91.20 [−94.94, −86.95] |
| All occupied human h | — | 156.78 | 80.72 | −48.5% | −76.06 [−79.30, −72.76] |
| Submissions | +40% | 11.46 | 15.55 | +35.7% | +4.09 [3.71, 4.47] |
| Distinct introductions | +150% | 4.65 | 10.20 | +119.4% | +5.55 [4.71, 6.45] |
| Offered approval seats | — | 12.76 | 18.15 | +42.2% | +5.39 [4.84, 5.95] |
| Assigned quotation h | Nearly flat | 26.36 | 31.15 | +18.2% | +4.79 [2.81, 6.79] |
| Request waiting h | +63% | 289.50 | 523.99 | +81.0% | +234.49 [201.72, 267.64] |
| Clean merges | +0.0875 absolute | 5 | 5.0875 | +1.75% | +0.0875 [−0.475, 0.638] |

The clean-merge difference, unfinished issues (10.1 → 9.625) and censored
defects (2.65 → 6.625) reproduce the published anchor exactly. **Censored**
defects rise 150% and **ready seats** rise about 40%; neither is the
requested production measure. This coincidence cannot establish how the
reference claims were derived. Without their raw denominators we cannot
attribute the numerical differences to drift or a particular aggregation.

### D1: labor is displaced, not all saved

The 91.20 fewer implementation hours are offset by 15.15 additional
non-implementation hours. Delegation rises 0 → 1.36 h, supervision
0 → 2.31 (including 2.07 comprehension), review occupation 41.36 → 48.60,
testing 2.01 → 2.17 and repair 4.79 → 9.71. Reinspection rises 0.80 → 1.94
inside review. These are not all independent buckets. With 192 scheduled
hours in each arm, idle time grows 25.62 → 102.64. B has 18.26 agent
hours, not additional human hours. Open pulls grow 5.56 → 9.18 and
pending verifications 0.33 → 0.73. Neither integration nor complete rework
is separately measured; no payroll or eventual throughput saving follows.

There is acceleration **by construction**: nominal demand per claim falls
6.36 → 1.80 h. In the pilot, matching the base quote increases B demand on
63 common task starts from 2.14 to 6.72 h, yet B−A attended implementation
remains −86.53 h versus −87.90 native. Delegated machine work does not
occupy a human as manual work does; the switch does not match that
accounting, speed or concurrency. The common subset is selected after
assignment, not a controlled estimate among all arrivals.

### D2: volume alone does not explain defect generation

Mean within-seed introductions rise 0.324 → 0.637 per claim, 0.406 → 0.656
per submission, 0.361 → 0.560 per production revision, and 1.008 → 1.629
per 100 changed lines. These rates have 80 pairs. Changed surface rises
461.25 → 626.56 synthetic lines. Initial introductions rise 4.575 → 10.1375;
repair introductions **fall** 0.075 → 0.0625 despite repair attempts
doubling 1.30 → 2.60. Only 49 pairs support a repair-attempt denominator.
No repeated implementation claims or CI retries occurred; inferred local
retries rise 1.25 → 1.55, adding only 0.30 lines on average. That accounts
for surface, not the causal effect of a retry on quality.

Initial modeled quality falls 86.98 → 79.69; 4.2125 B defects are flagged
as author-assumption faults, a subset, not a count of preventable defects.
On 61 common B assessments the matched rule lowers mean initial defects
per task from 0.690 to 0.436. Across **all** pilot cells, B−A initial defects
per assessment fall from +0.338 to +0.081 with defect matching and +0.010
with both switches. The excess is sensitive to origin rules, not principally
new damage from repair. See [production definitions](adoption-production.md).

### D3: assignment hides demand

Of 12.76 → 18.15 offered seats, 12.38 → 17.31 become ready. Eligible
revisions rise 10.50 → 16.18, assignments only 8.69 → 9.93. Open assigned
seats stay at 1.66, while unassigned seats rise **3.90 → 7.51**. There is
no sampled price for the unassigned seats. Their effort is unknown, not
zero. The assigned quotation is a selected measure of service, not demand.

At 64 reviewer-hours, saturation rises 75.6% → 95.3%, idle hours fall
10.77 → 2.35 and ready-time burstiness rises 0.165 → 0.274. On-shift wait
grows 67.37 → 167.24 h (competing assignments 40.33 → 122.20); the other
134.61 h of additional wait accrue outside reviewer shifts. Preparation
grows 18.92 → 21.15 h but fragmentation falls 1.335 → 1.292 inspection
runs per pair. Increased fragmentation is **not** supported here.
These are overlapping clocks and descriptive associations, not an
additive causal decomposition. The setup and interruption controls below
hold offered tasks, not endogenous review arrival times, fixed.

## Design fixed before execution

Use the same four development seeds 950101–950104 and complete A–H blocks
for the three sensitivity panels. No seed replacement, favorable stopping, or filling in missing
ratios. One worker per invocation, 32 trials and 32 iterations per point,
zero external calls. Use the existing Studies store and resume interrupted
points by run ID. Each point is a normal `agent-adoption-verification` variant.
The separate downstream transfer benchmark uses 16 `cross-model-convergence`
v1 observations. After seeing the native pilot diverge from the published
percentages, add a descriptive anchor before interpreting them: reobserve
all 80 historical seeds 810001–810080 for A and B, in two batches of 40
per arm. This is neither another sensitivity sample nor requalification.

* **adoption-policy-availability/v1**: repeat the 32 frozen Morris inputs
  with passive testing diagnostics. Count no uptake as an observed policy
  outcome, not an exclusion. Compare point/arm/seed non-generation against
  the original receipt. Analyze all 13 responses separately using the same
  prior-quantile steps, trajectories and leave-one-trajectory-out ranks.
  Summarize realized exposure descriptively only: selection and downstream
  opportunities are post-treatment variables.
* **adoption-controlled-mechanisms/v1**: cross initial defect matching
  and implementation demand matching on identical offered tasks. Contrast
  each switch at both settings of the other. Matching draws on common tasks
  does not equate completed work, repairs, or reviews. Separately examine
  shared vs independent specifications under matched generation opportunities,
  not by restricting the natural sample to adopters. Switch off preparation
  and interruption penalties one at a time on the native background.
* **adoption-organization/v1**: change natural testing availability,
  scheduling or failure triggers; compare 15 vs 30 minutes, incremental
  vs reallocated reviewers, sustained intake to day seven and stopping
  intake after day four at the same seven-day cutoff. Friday adds one
  workday; Saturday and Sunday are not two more reviewer shifts. Drain
  is a window, not a guarantee of completion.

For the latter two panels compare discrete switches in their stated units
on balanced means, B−A, F−E, (F−E)−(B−A), C−A, D−B and (D−C)−(B−A).
Rank mean absolute paired changes across declared backgrounds by outcome,
preserving ties; omit one seed at a time. Withhold an edge with any missing
required pair. Ranks across differently sized switches are design dependent.
Treat four seeds as a pilot, not independent confirmation of #642.

### Supplemental targeting ablation (post hoc)

After observing zero generated-asset evidence despite execution on both
matched specification policies, inspect component overlap. The organizational
generator targets `core-1`. The check selector admits `core*` assets broadly,
but conditional detection requires exact component overlap. The intake uses
`dayN-M` regions. This mismatch can prevent detection even if generation,
acceptance and execution succeed. It cannot explain **non-generation**.

Before dispatching the follow-up, hold all matched addresses and the two
specification policies fixed; replace only the generated asset's component
list with all regions of the declared input tape. This is an intentionally
broad synthetic opportunity control, with advance knowledge of scheduled
regions but no use of defect truth. It changes selection into checks too;
it is not a feasible targeting forecast. Keep the three additional edges
separate from the originally declared rankings. Compare shared and independent
specifications under broad targeting and each against its `core-1` control.

### Interpretation changes after adversarial review

The preregistered and amended #642 records are unchanged. For the new
switch panels, `supported` counts complete paired outcomes. Preserve all
declared comparisons, including actual zero changes. Also report a **post
hoc** screen (`measured`, `statistics`) that excludes a different observation
window, absent opportunities and dormant probes. `allAssigned` retains
the original ranks wherever an exclusion applies. No arm or seed is
removed from a contrast. `support` in edge order counts cells with positive
probe activity among applicable arms, **not independent replicates**.
These diagnostics do not identify a causal effect among users.

* Reallocation cannot transfer hours without the additional reviewers.
  Minute overrides apply to C/D/G/H. Minutes also enter the modeled cost
  of delegation: changing 15 to 30 cut mean delegations in B from 13 to
  9.25 and F from 12.75 to 8.75 **without** an inspection override.
  `quotationOrDelegation` counts cells with either activity, not direct
  observations of private beliefs. This switch is a bundled policy.
* The generation switches measure investment or attempts; they do not
  measure delivered protection. The shared/independent test contrast with
  no component overlap is dormant for detection even if assets run.
  Rejection, acceptance and cost differences are still observable.
* Four versus seven days is follow-up sensitivity, not a same-window
  change in productivity. Sustained versus stopped intake uses the same
  cutoff. Variable support across contrasts can change ranks. Leave-one-out
  ranks hold the full-sample exposure classification fixed.
* Store realized group **counts**, not pooled outcome means by generation.
  Post-treatment selection and changing mixtures of arms and points would
  make those comparisons misleading. `runs[point].historicalGateInactive` records
  the original activity check, not an exclusion from policy estimates.

## Generation, execution and protection

In the 512 AI-assigned Morris cells, `ai-generated` was first automated
**512 times**. The first-automated selector can suppress an AI secondary
in a negative control, but suppressed **zero** requests here. All 469
non-generating cells stopped **before strategy selection**: 488 excluded
actor-days and 12,616 decisions (2,984 with a recent failure, 9,632 other
non-investments). A recent failure precludes investment in the choice
rule. The other decisions show this rule alone cannot explain inactivity.
These are new passive traces; the original receipts retain cell labels,
not individual decisions.

Across the entire AI half, 14,336 actor-days minus 512 nonparticipants
left 13,824 decisions. There were 3,162 recent-failure and 10,597 other
non-investments. All 65 requests in 43 cells were for regression
protection, none for automation. All were eligible, selected and generated.
Rejection at build (6), reliability (4), added protection (34) and review
(3) left 18 assets. Sixteen never ran. The other two ran six times and
detected nothing. The **seeded** suite separately ran 17,430 times with
273 detection events. Policy assignment is neither a generation event
nor evidence that a new test protected a change.

Each row below is a separate A–H panel of 32 cells. Counts are totals,
not per-cell means. A cell may produce several candidates. The four
rejection columns are build / reliability / protection / assertion review.
Execution is distinct assets; detections are events, not unique defects.

| AI policy | Cells generating | Candidates | Rejections | Accepted | Executed | Detection events |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| Natural | 3 | 3 | 0 / 0 / 1 / 0 | 2 | 0 | 0 |
| Scheduled + natural | 32 | 132 | 35 / 11 / 35 / 18 | 33 | 21 | 0 |
| Failure + natural | 19 | 27 | 5 / 3 / 12 / 0 | 7 | 4 | 0 |
| Matched, shared | 32 | 128 | 24 / 8 / 40 / 8 | 48 | 32 | 0 |
| Matched, independent | 32 | 128 | 24 / 8 / 40 / 0 | 56 | 40 | 0 |
| Broad, shared (post hoc) | 32 | 128 | 24 / 8 / 40 / 8 | 48 | 32 | 12 |
| Broad, independent (post hoc) | 32 | 128 | 24 / 8 / 40 / 0 | 56 | 40 | 18 |

The natural diagnostic recorded 768 decisions after 128 excluded actor-days:
132 recent-failure decisions, 633 other non-investments, zero automation
investments and three regression investments. Two accepted assets never
ran before cutoff. The seeded suite ran 1,261 times and supplied 23
detection events. The failure policy added 24 batched requests; scheduled
added 128. Neither is an estimate of what residents would choose unaided.

Matching addresses fixes **generation** opportunities. The independent
specifications switch reduced modeled shared-assumption errors from 56
to 24 and review rejections from eight to zero. That effect is partly
prescribed by the pipeline. In 218 versus 258 generated-asset executions
there were zero observations: the selector and detector use incompatible
component matching rules. Broad targeting produced 236 versus 280 executions
and 11 versus 15 detecting assets. This demonstrates reachability, not the
benefit of a deployable targeting algorithm or protection per live defect.
None of these diagnostics changes production behavior. See the
[funnel and decision rules](adoption-testing.md).

## Matched production and review interventions

Here and below the pilot unit is the seed, not the task, asset or arm.
A/B compare manual/assisted at baseline quotation with two reviewers;
C/D use fixed quotation, and E–H repeat A–D with four reviewers.
The following are differences of means within paired seeds.

| Four-day control | B−A introductions | B−A request waiting h | B−A clean merges | F−E clean merges | Staffing interaction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Native | +7 | +318.78 | −1.75 | +2.50 | +4.25 |
| Match implementation demand | +4 | +91.67 | −0.50 | +0.50 | +1.00 |
| Match initial defect generation | +3 | +90.38 | +2.50 | +2.00 | −0.50 |
| Match both | +1 | +112.56 | −0.25 | +1.25 | +1.50 |
| Bypass setup | +7.25 | +213.11 | −0.75 | +3.75 | +4.50 |
| Defer interruptions | +6.50 | +312.80 | −1.75 | +2.25 | +4.00 |

The native staffing result **depends on the production model**. Changing
only the initial defect rule changes the sign of the pilot adoption and
staffing contrasts. This is a bundled change in quality inputs, origin
faults, draw identities and risk surface, not a coefficient estimate.
The two switches are not additive. Residual waiting under both switches
is consistent with dynamic congestion, not proof that it is independent
of modeled agent speed, delegation, review or repair behavior.

Setup bypasses were recorded in 32/32 cells. B preparation fell from
19.38 to 2.27 hours, not zero; other preparation remains. B waiting fell
from 591.34 to 385.77 hours even though assigned quotation hours grew
from 32.75 to 42.75. One G cell had no extra-peer inspection; retain
it for policy assignment only. Interruption deferral reached 7/32 cells;
the small average change is weak evidence about interruption at higher
exposure. Both switches affect subsequent task and review composition.

### D4: staffing, follow-up and drain

The historical interaction remains **+2.0375 [1.4375, 2.725]** under
the original nine-contrast procedure. The four development seeds are a
stress test, not a new estimate of that family's uncertainty.

| Pilot policy | A | B | E | F | (F−E)−(B−A), clean merges |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four days, additional reviewers | 5.50 | 3.75 | 6.50 | 9.00 | +4.25 |
| Four days, reallocate hours | 5.50 | 3.75 | 4.00 | 8.50 | +6.25 |
| Seven days, sustained arrivals | 8.25 | 5.25 | 9.25 | 11.75 | +5.50 |
| Seven days, stop after day four | 8.00 | 5.25 | 9.00 | 11.50 | +5.25 |

Reallocation shrinks author supply from 128 to 64 hours rather than
increasing total scheduled hours from 192 to 256. E submissions fall
from 11.75 to 5.25; F from 15.5 to 15. The larger interaction is partly
a **worse manual comparator**, not a free staffing gain. Five E/G cells
miss the original activity gate, so this is assignment, not the effect of
four active reviewers. Pilot pointwise interaction intervals are [2.75, 5]
native, [3.25, 11.25] reallocated, [3, 8] sustained and [3.5, 7.25]
stopped. Under matched defects alone the interval is [−2.5, 1.51]:
the sign change does **not** establish a reversal. Day seven adds
one working day. With stopped intake, 7.5 of B's 10.25 day-four open
seats remain, 1.5 complete and 1.25 are removed. A further 1.75 seats
arrive from work in progress, leaving nine open versus 13 under continued
intake. F ends with 1.25 versus 4.5. Neither window establishes stable
long-run throughput. See [queue accounting](adoption-queues.md).

### D5: boundary of aggregation

With matched ready heads, one extra reviewer at high admissions adds two
native completions versus 3.25 in each aggregate. At low admissions the
gains are two versus zero. Both overstate the interaction by **3.25
[3, 3.75]**. Only 2/6 pairwise completion choices agree for admissions
and 4/6 for size; neither full ordering survives. Native completions are
constant across seeds within each arm. Travel changes that ceiling, while
removing preparation alone does not. The original factorial reducer
returned an infinite statistic for a constant nonzero contrast, serialized
as `null`. Returning `null` directly restores exact result verification
without changing the stored decisions. This is a reporting defect, not
a treatment effect. The portfolio lacks subweek waits; neither adapter
tests adoption, defect creation, generated protection or clean merges.
See [transfer scorecards and omitted mechanisms](adoption-transfer.md).

## Sensitivity and rank stability

The 32 passive runs reproduce the historical balanced and supplemental
screen at published JSON precision, the 19 historical inactive labels and
**all 469** non-generation identities by point, arm and seed.
The original gate supports 11/28 steps per outcome. Counting legitimate
non-use supports **28/28 for 12 balanced outcomes, 25/28 for escape
probability**: implementation, defects and staffing lack trajectory 1
(zero-based) for that ratio. The same three are absent for F−E and the
staffing interaction on escape probability. Do not impute them. Gaining
assignment support did not create any new service exposure.

| Clean-merge response | Leading assignment factor | Ranks omitting trajectories 0, 1, 2, 3 |
| --- | --- | --- |
| Balanced | Staffing | 1, 1, 1, 1 |
| B−A | Implementation | 2, 2, 2, 1 |
| F−E | Implementation | 1, 2, 1, 1 |
| Staffing interaction | Defects | 2, 1, 1, 1 |
| C−A | Review policy pair | 1, 1, 1, 2 |
| D−B | Minutes / review pair (tie) | 1, 2, 1, 1 / 2, 1, 4, 2 |
| Quotation interaction | Minutes | 1, 1, 3, 1 |

Compared with the exposure-gated ranking, balanced clean merges shift
from defects to staffing and waiting from implementation to staffing.
Implementation remains first for introductions and minutes for human
implementation hours. Staffing here is a **responsibility policy**, not
the A–H reviewer-count contrast. None of these ranks validates a coefficient.

All seven controlled and seven organizational switches have complete
clean-merge pairs. Six in each balanced screen survive the separate
opportunity/window audit. Setup leads controlled clean delivery (whole-seed
omission ranks 2,1,1,2); initial defects lead B−A (1,1,2,1). Reallocation
leads same-window organizational delivery (1,1,2,1); minutes lead B−A
(1,1,1,3), where reallocation cannot apply. Including horizon makes the
longer cumulative window first on every omission. The only incomplete
organizational edge is reallocation on escape probability (seed 950102:
balanced, F−E and staffing interaction). The published `transitions`,
`support`, `statistics` and `leaveOneOutRanks` retain the full audit.

**Evidence priorities.** Measure actual reviewer availability and competing
work, effort by attempted task and supervision time, and blind initial defect
adjudication by producer and surface; separate perceived review cost from
actual review minutes. The [evidence map](adoption-literature.md#coding-agent-adoption)
finds context for 12 inputs and explicit gaps for three. All nine hypothetical
and six convenience numbers remain uncalibrated. The labor, fault and review
clocks do not identify real-world productivity, safety or long-run adoption.

## Reproduction

Use a fresh Studies store, Node 26.15.1 and the checked-out source build.
The [machine-readable publication](fixtures/agent-adoption-mechanisms-v1.json)
contains observations reduced from runs, **not** editable checkpoints.
These are normal Studies commands, not another execution service.

The publication uses 1,024 policy cells, 480 diagnostic cells, 64 post
hoc targeting cells, 160 anchor cells and 16 transfer cells. `runs` records
source revisions, Node, fingerprints and ordered trial digests. Execution
spanned `7002c4a` through `12abd76` with the same native worker digest.
Implementation, policy-5 and transfer resumed after interruption. Two
mixed-observer pilots (native and policy-4) failed the instrumentation
consistency check and were replaced in full. Preparation and interruption
were also rerun to retain direct bypass counts. Only the replacements
enter this report. All 54 records passed checkpoint, definition, planned
cell and saved-result checks. Independent `studies verify` replays covered
native, policy-4, matched, independent, regions, regions-independent and
transfer (208 cells), not the entire matrix. A second reduction with
reversed run IDs reproduced every published field.

```sh
npm ci
npm run build
./repotown doctor
./repotown studies list
./repotown studies describe agent-adoption-verification --json
./repotown studies schema agent-adoption-verification --json
mkdir -p .repotown/reproduction
./repotown studies adoption-panels --json --out .repotown/reproduction/design.json
node -e 'for (const [name, spec] of Object.entries(require("./.repotown/reproduction/design.json").specs)) require("node:fs").writeFileSync(`.repotown/reproduction/${name}.study.json`, JSON.stringify(spec))'
for spec in .repotown/reproduction/*.study.json; do
  ./repotown studies estimate "$spec" &&
  ./repotown studies run "$spec" --jobs 1 --budget-seconds 900 --max-inference-calls 0 \
    --idempotency-key "$(basename "$spec" .study.json)" || break
done
./repotown studies runs
```

Use `./repotown studies status ID`, `./repotown studies resume ID --jobs 1`
and `./repotown studies verify ID --jobs 1` per point. Resume from the
existing checkpoints, increasing the cumulative time budget if necessary.
Use all 54 **distinct completed run IDs** in a comma-separated `IDS`:

```sh
./repotown studies adoption-panels --runs "$IDS" --json --out .repotown/reproduction/report.json
```

Compare `runs[point].trialDigest` (SHA-256 of ordered trial digests), not
timestamps, revision labels or run IDs. The worker digest alone does not
identify imported modules. Use the recorded source revisions and compare
trial content; qualification is not a signature. `levels` are complete-seed
means, including mean within-seed ratios; `observed` counts non-null seeds
when a mean is withheld. `anchor` and `intervals` use deterministic
1,000-draw paired pointwise intervals, not simultaneous or model-error
intervals. `commonTasks` matches only unique targets present in both arms
of each switch and is descriptive because starting or finishing is selected.
`sensitivity` reports the absolute mean of paired contrast changes on each
edge, averaged over supported edges. An observed zero is ranked; a missing factor
has no rank. `availability` separately retains the Morris step units.

Use `./repotown studies diagnose ID --json`, MCP `study_diagnose` with
`runId`, or server-backed Clover `/studies diagnose ID`. The per-run
`interventionExposure` counts **cells** with positive, zero or unknown
stage measurements; not every stage has the same unit or denominator.
Assignment is the requested intervention, availability the resolved access,
eligibility a qualifying opportunity, selection an actor or policy decision,
execution actual service and delivered effect an observed proximal output,
not a causal effect. In the AI funnel the generation mechanism executes at
candidate creation; downstream **test asset execution** is a separate stage.
`parameterLiterature` is contextual; the 15 `parameterEvidenceGaps` remain.
Read [primary evidence and identification limits](adoption-literature.md#coding-agent-adoption)
before interpreting a numeric switch. Fitting is deferred to Phase 2G.3.
