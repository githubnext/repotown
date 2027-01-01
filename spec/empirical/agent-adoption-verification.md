# Agent adoption and verification — ODD, protocol 1

See [Phase 2G.3: empirical calibration and falsification](adoption-calibration.md)
for opt-in hazard and targeting variants, the D1–D5 scorecard, and
reproduction through Studies, MCP and Clover. The historical protocol below
is unchanged.

## Overview

**Purpose.** Does access plus delegation improve clean delivery when both
origins face the same review policy? Flat or lower paired clean merges
contradict an unconditional benefit. More submissions alone are not success.
Keep [Study H](verification-paradox.md) and the [bundled spatial comparison](cross-model-convergence.md)
as regression controls; do not pool them with this experiment.

**Entities, state and scales.** Four authors, two independent reviewers
and optionally two more work in one native repository with two runner
slots. A revision can create multiple approval obligations and several
inspection attempts. Count a merge once. Person-hours, request-hours,
execution-hours and dollars are different measures.

**Processes and scheduling.** Start at 09:00 without warm-up. Admit one
keyed maintenance issue per author before each of four native days. Run
the existing scheduler, calendars, code/delegation, test, review and repair
rules. Stop at the fourth boundary, not when queues drain. Retain partial
service, unfinished issues and pending verifications. The three panels
answer different questions:

* **Matched** (primary): identical sixteen issues, not identical submissions.
* **Endogenous**: same initial input; a submitting author can pull another
  keyed task at the next daily boundary. Subsequent admissions are outcomes.
* **Review-ready**: eight identical convergence revisions at 09:00, one
  six-hour shift in a week. The primary endpoint is completed verdicts, not
  approvals. Compare service only, never adoption, defect production or ROI.
  Fixed versus risk-based pricing is inactive here: none of these initial
  maintenance revisions triggers a risk adjustment.

## Design concepts

**Decisions and emergence.** Access enables delegation, not universal use.
Preserve the same perceived 15-minute cost even under sampled verification.
Quote changes can alter dispatch. Inspection, detection, trust, rework,
testing decisions and idle time remain endogenous. A short quote does not
establish comprehension or verification. Only observers can see latent
truth. Remote work uses scientific transitions, not map distances.

## Details

**Initialization.** A/C/E/G are manual and B/D/F/H enable delegation.
Use `guarded`: exactly one independent approval per revision for both
origins. A pre-replication audit found that the first diagnostic pilot
using `open` could request two approvals for agents. Exclude that run
from sizing; retain `open` only as an explicitly bundled sensitivity.
A/B/E/F sample the human review distribution and C/D/G/H use 15 productive
minutes per size unit, before architectural adjustments, for either origin.
E–H purchase two additional review-only peers. Keep existing repair and
testing assignments; contrast shared responsibilities separately.

**Inputs.** Synthetic seeded skills, domains and issue identities from
[AI trust](../../public/cracktro/studies/ai-trust-town.js); no enterprise
calibration. Pair by seed and exact exogenous inputs, not the display hash.
Draws keyed by realized identities may diverge after dispatch. Keep
7,19,41,73,101,137,163,223 for regression only. Pilot 2701–2704 estimates
paired clean-merge variance; use the largest variance across the six simple
contrasts and three interactions to plan a disjoint replication starting at
3701. Target one merge half-width with Bonferroni normal planning across
nine contrasts (2.78 standard errors); minimum eight, cap sixteen for the
initial publication. Report the uncapped requirement. A capped run below
target is exploratory, not evidence of equivalence.

**Submodels and analysis.** [Recipe](../../public/cracktro/studies/agent-adoption-verification.json)
and [worker](../../public/cracktro/studies/agent-adoption-verification.js).
Compute B−A, D−C, C−A, D−B, F−B, E−A, (D−C)−(B−A),
(F−E)−(B−A) and ((H−G)−(F−E))−((D−C)−(B−A)) within seed.
Use the convergence paired bootstrap (1,000 draws, deterministic analysis
keys); 95% intervals are pointwise descriptive, not simultaneous tests.
No selection of significant outcomes, composite paradox score or automated
winner. One clean merge per window is the practical margin. Ratios with
zero denominator are missing, not zero. Report pair counts and withhold
intervals with incomplete pairs. Clover and the host use the same audited
contrasts, reversing the interval if the reference is swapped. Unplanned
pairs, incomplete blocks and inactive treatments have no contrast interval.
Open work could change the ranking;
report outstanding obligations alongside completed outcomes.

## Intervention and evidence contract

The [resolver](../../src/engine/adoption-treatment.js) owns masks 0–7:
add 1 for access plus delegation, 2 for short quotation, 4 for two extra
peers. Inspect `requested`, `resolved`, `effective` and `exercised` in each
trial's JSON `state.evidence`. A single arm is diagnostic only. Availability
sets the agent domains; delegation controls the playbook binding and author
strategy. The primary contrast is access **and** delegation, not forced
uptake. `policy=open` changes routing too. The [mechanism inventory](../agent-adoption-mechanisms.json)
lists remaining producer-dependent assumptions. The versioned Study uses
the convergence execution loop; the run manifest pins the recipe, simulator,
implementation, ODD, commit and seeds.

The same mechanism inventory records scientific discrepancies D1–D5, their
owners, evidence requirements, executable investigations and resolution
criteria. These remain unresolved: the listed synthetic controls are
investigations, not empirical calibration targets or evidence that the
resolution criteria have been met.

### Phase 2G fresh synthetic replication declaration

Before running this cohort, reserve seeds 810001–810080 for this fixed
four-day matched panel. These are new simulation seeds, not an independent
workplace dataset. Run all eight cells for every seed, using the existing
guarded policy and matched perceived delegation cost. Do not select or drop
arms based on interim results. The historical pilot's maximum paired sample
variance, 10.25, and its normal-planning multiplier 2.78 imply
`ceil(10.25 * 2.78^2) = 80` paired seeds for a one-clean-merge half-width.
This is a planning estimate, not a guarantee of achieved precision.

The prespecified family is the six clean-merge contrasts B−A, D−C, C−A,
D−B, F−B and E−A and the three interactions documented above. The practical
margin is one clean merge. For this family use Bonferroni familywise
adjustment at 0.05; report simultaneous 99.44% intervals and the method,
not the default pointwise 95% intervals as if they were adjusted. Equivalence
requires an interval entirely within the prespecified margin, not a
non-significant difference. Any other metrics and contrasts are exploratory.
Treat each complete seed block as one resampling unit, never each arm or
common-prefix branch as independent. A run interrupted by an execution
budget is resumed to the fixed target; if it cannot be completed, report
the achieved sample and precision without a confirmatory claim. No
favorable-result stopping is permitted.

This declaration does not change the historical pilot, replication or
archived measurements. Independent intervention validation remains open.

### Phase 2G fixed-cohort scorecard

The fixed cohort completed 80 matched seed blocks and 640 cells, in five
16-seed batches. The audit found no inactive treatments or unmatched
within-block inputs. The default matched panel used native implementation
and defect generation, not `implementation=matched` or `defects=matched`.
The shared execution revision was
`13e9c58292d7e9cf3c3efb25d9780626bab705f6`, Node 26.15.1,
worker SHA-256 `782cfe9be2a67cae56c3293e627cecaaa4a27f72a3825f0547ab906f5e95ba98`,
recipe SHA-256 `aba4d16fb43ee8a6282a88df544bed92945c33b5dad7fea359e693f1ac82ce2d`,
and ODD SHA-256 `0b89023ece295a21abd540a747df03d08dc4f7dad4c4d79245ca30c874d89b99`.
The second batch was resumed after its computational time budget expired;
the fixed seeds and stopping rule were unchanged. All five batches replayed
all 640 cells without mismatch at that revision, with fingerprints and
checkpoints verified independently of the exposure audit.

The same fixed seeds and arms were re-executed at
`6cc78c7fdcb6b978c875487c0ead3715b1736d13`, with Node 26.15.1 and two
workers. All 640 cells completed, passed the exposure and matched-input
audit, and replayed without mismatch at that revision. The nine-effect
family exactly matches the table below. This is implementation reproduction
on reused seeds, not a second independent replication. Execution wall times
for the five batches were 100.558, 107.103, 96.194, 100.863 and 66.685
seconds; replay times were approximately 68, 71, 70, 70 and 77 seconds.
No external inference was used. The runs are, in seed order:
`run-20270101010923-agent-adoption-verificat-20400106`,
`run-20270101011118-agent-adoption-verificat-45ee4bf8`,
`run-20270101011305-agent-adoption-verificat-89000cc7`,
`run-20270101011443-agent-adoption-verificat-723ac5a8`, and
`run-20270101011624-agent-adoption-verificat-47bb10fc`.
The original cohort does not pass the later implementation fingerprint
check; the new runs retain their own execution provenance.
Their shared SHA-256 fingerprints were worker
`510e1c7731f250dab6d08f111d26091d07be31bb21e80021e589552f567c7d9f`,
recipe `aba4d16fb43ee8a6282a88df544bed92945c33b5dad7fea359e693f1ac82ce2d`,
execution-time ODD `bb7803c2281ce0f4af9e0f63ce9ab741c4b8da50bbc5a2d313cc88afad1537a2`,
runtime `f5631ee21700918e8741f8c1d3e53eb671ec22f2499860a0f7bfd8c4768139ed`
and implementation `a1f7925656d2429ad9fec93f6d6d0667e89f599bf0f4d6f815d8e32d40ef9936`.
The ODD has subsequently changed to record this reproduction.

The table gives paired mean differences in clean merges at cutoff, rounded
to three decimals, and the nine adjusted percentile-bootstrap intervals.
The existing `adoptionFactorial` Phase 2G option resamples complete seed
differences 1,000 times per contrast with alpha 0.05/9. Approximate
simultaneous coverage is not guaranteed; only about three bootstrap draws
resolve each extreme tail, so Monte Carlo precision is limited. An increase
requires the whole interval above +1; equivalence requires it strictly
inside −1 to +1. The margin is an assumption, not a workplace standard.

| Contrast | Difference | Adjusted interval | Half-width | Decision |
|---|---:|---|---:|---|
| B−A | 0.088 | [−0.752, 0.903] | 0.827 | Practically equivalent |
| D−C | 1.338 | [0.397, 2.254] | 0.929 | Inconclusive |
| C−A | 1.950 | [1.382, 2.581] | 0.599 | Increase |
| D−B | 3.200 | [2.460, 3.890] | 0.715 | Increase |
| F−B | 3.488 | [2.883, 4.065] | 0.591 | Increase |
| E−A | 1.450 | [1.047, 1.875] | 0.414 | Increase |
| (D−C)−(B−A) | 1.250 | [0.414, 2.156] | 0.871 | Inconclusive |
| (F−E)−(B−A) | 2.038 | [1.438, 2.725] | 0.644 | Increase |
| ((H−G)−(F−E))−((D−C)−(B−A)) | −1.463 | [−2.464, −0.476] | 0.994 | Inconclusive |

As a post-hoc Monte Carlo sensitivity check, recomputing B−A and E−A with
20,000 draws and ten deterministic keys
`posthoc-phase2g-tail-stability:<contrast>:0` through `:9` retained the
same respective equivalence and increase decisions in all ten runs. B−A's
upper endpoints ranged from 0.875 to 0.925; E−A's lower endpoints ranged
from 1.013 to 1.038. This checks only random resampling precision for two
contrasts, not coverage, model validity or the robustness of other effects.
The preregistered 1,000-draw results above remain the primary analysis.

These are synthetic through-cutoff conclusions, not eventual clean delivery
or empirical and intervention validation. Mean unfinished issues per seed
for A–H were 10.100, 9.625, 7.075, 4.238, 8.325, 5.050, 6.338 and 2.238;
mean censored defects were 2.650, 6.625, 1.350, 2.825, 1.938, 3.450,
1.063 and 1.425. Outstanding work and defects limit safety and
sustainability interpretation. Reviewer quotation, staffing and agent
access are simulated interventions, and the nine estimates are not nine
independent replications. Matching input tapes does not make endogenous
retries, repairs or later detection identical.

For mechanism diagnosis only, the following are exploratory paired
differences and **pointwise**, unadjusted 95% bootstrap intervals. They are
not part of the nine-effect family above.

| Measurement | B−A (two reviewers) | F−E (four reviewers) |
|---|---|---|
| Human implementation hours | −91.20 [−95.06, −87.18] | −87.70 [−91.47, −83.87] |
| Ready approval seats | +4.94 [4.41, 5.43] | +5.73 [5.05, 6.39] |
| Waiting request-hours | +234.49 [202.07, 267.50] | +58.29 [32.75, 85.92] |
| Inspection hours per ready seat | −0.243 [−0.382, −0.105] | +0.087 [−0.044, 0.213] |

These are not additive causal decompositions: occupations overlap other
processes, seats need not receive a review, and request-hours are not human
labor. Inspection per ready seat is not comparable-work verification
effectiveness. Escape-fraction differences have only 79 complete pairs and
the existing reducer withholds their intervals; latent defects are also
right-censored, so these runs cannot establish a safety effect.

The persisted batch IDs, in seed order, are
`run-20261231231555-agent-adoption-verificat-6d867a04`,
`run-20261231231711-agent-adoption-verificat-0498ec1f`,
`run-20261231232122-agent-adoption-verificat-21df927e`,
`run-20261231232453-agent-adoption-verificat-ffe90f5f`, and
`run-20261231232913-agent-adoption-verificat-21dd99d8`. Retrieve and
verify each with the Studies commands below. With all five runs in the same
Studies store, reproduce the adjusted family through the supported combined
operation (the comma-separated IDs below are a single argument):

```sh
./repotown studies adoption-cohort run-20261231231555-agent-adoption-verificat-6d867a04,run-20261231231711-agent-adoption-verificat-0498ec1f,run-20261231232122-agent-adoption-verificat-21df927e,run-20261231232453-agent-adoption-verificat-ffe90f5f,run-20261231232913-agent-adoption-verificat-21dd99d8 --json
```

MCP clients call `study_adoption_cohort` with those IDs in `runIds`; the
programmatic equivalent is `service.adoptionCohort(runIds)`. The operation
checks the complete fixed seed set, run and checkpoint integrity, recorded
provenance compatibility, and the adoption receipt/exposure/protocol audit
before reporting the family. It does not replay simulations or verify recorded
fingerprints against historical source files: run `studies verify` at the
recorded revision for independent replay and implementation verification.
Incomplete cohorts and inactive or incompatible designs are rejected. The
existing historical pointwise estimates remain unchanged.

The Phase 2G family scorecard is preserved as computed, but the current
adoption metric dependency graph is incomplete while measurement-scoped
limitations are present. The cohort result reports this under
`phase2g.qualification` with `status: "not-qualified"`; treat family decision
labels as descriptive rather than graph-qualified outcome claims. This caveat
does not alter the recorded scorecard or checkpoints.

### Morris sensitivity screen: preregistration

Use the existing `screen()` Morris implementation in
`scripts/empirical/inference.mjs`; evaluate every point through the registered
`agent-adoption-verification` Study and its persisted Studies run records.
This is a synthetic screening extension, not calibration, a significance test,
or a causal ranking. Freeze four trajectories (`seed=950000`) over seven
uniform-prior-quantile factors: implementation mode
(`native`/`matched`), first-production defect mode (`native`/`matched`),
staffing (`review-only`, `existing`, `shared`, `reallocation`,
`cross-trained`), testing strategy (`traditional-ci`/`ai-generated`),
delegation verification minutes (`15`–`30`, rounded to an integer), review
policy pairing (`baseline/fixed` or `matched/risk-based`, assigned by the
existing mask bit), and delegation policy (`delegator`, `supervisor`,
`parallel-delegation`, `hybrid`, for B/D/F/H only). All other controls remain
at the matched panel, guarded policy, remote movement and four-day horizon.
Review-policy pairing and delegation policy stay consistent across each full
A–H block.

Use the same four synthetic seeds, `950101`–`950104`, for every point and all
eight arms. The existing screen design makes 4 × (7 + 1) = 32 point
evaluations; each is one persisted 32-trial Study run (1,024 trials total),
at most one worker, with a 180-second per-run execution budget. For each
metric and seed, the response is the arithmetic mean across the eight arms.
The screen reports mean absolute elementary effects (`muStar`) per outcome
and factor, ranked within each outcome. Factors use their declared equal
categorical priors or the uniform minutes range; effects are on the
prior-quantile scale, not physical input units. Only complete four-seed
responses at both ends of a step contribute; missing ratios do not become
zero. The balanced arm mean is a screening response, not an arm or policy
estimand, and can conceal arm-specific reversals. The four trajectories
provide sparse exploratory ranks, not stable parameter importance.

The response family is limited to the 13 catalog metrics: `cleanMerges`,
`implementationHours`, `supervisionHours`, `readyObligations`,
`requestedInspectionHours`, `reviewInspectionHours`, `reviewWaitingHours`,
`introducedDefects`, `escapedDefects`, `escapeProbability`,
`costPerCleanMergeUsd`, `verdicts` and `unfinishedDemand`. These respectively
include through-cutoff clean merges; measured implementation and supervision
hours; ready obligations; requested inspection, active inspection and
request-residence hours; latent introduced/escaped defect counts and an
escape ratio; scenario-priced cost per clean merge; completed verdicts; and
open issue backlog. Escape outcomes remain right-censored; cost per clean
merge is unavailable at zero clean merges. Do not rank absent metrics or
impute them: per-claim implementation demand, review preparation time,
total/net economic value and comprehensive labor are not separate catalog
outcomes. `implementation=matched` is a workload intervention, not a direct
demand value. Reviewer count (two/four) is embedded in the masks, not an
independently varied parameter; the `staffing` factor changes peer
deployment, not reviewer count. `runnerSlots` is fixed at two: the one-worker
limit is host execution concurrency, not simulated concurrency. Detection has
no independent knob; escaped defects are latent, cutoff-sensitive outcomes.
Supervision hours are observed, but delegation-policy sensitivity is a
bounded proxy, not a separately validated supervision-intensity model. Keep
the fixed-input, reviewer-capacity and treatment contrasts distinct from
these common-control Morris ranks.

```sh
./repotown studies plan agent-adoption-verification --seeds 950101,950102,950103,950104 --jobs 1 --json
```

### Screen execution and stopping outcome

The frozen design planned 32 point evaluations and 1,024 trial cells. The
one-worker plan estimated 112 MB peak memory and 51,712 bytes of artifacts;
duration was uncalibrated. Only point 0 was attempted, as Study run
`run-20270101025439-adoption-morris-00-eb500103`. It persisted 20 of 32 trial
cells (62.5%), with zero failed trials and zero active workers, then paused
after 184.074 seconds when the 180-second budget was exceeded (trigger at
180.391 seconds). Its effective and peak worker counts were both one; the
Study diagnostic log recorded no contention messages. The shared host
independently showed approximately 87–94 MiB available and no swap near this
work; host contention therefore cannot be ruled out.

The run was launched with system Node.js 26.13.1, below the repository's
required 26.15.1; although the Study doctor passed with the temporary 26.15.1
runtime, the run command did not use that runtime.

The committed preregistration at `04a7e02` incorrectly described native
implementation and defect modes as fixed controls even though both were
listed as factors. That wording was corrected in the working tree before
point 0 ran, and the persisted manifest's ODD fingerprint
(`4ad46a6517ca52aab8c2b4e762c9b0db3c7a1e1d1b5a89b1476443c88303d937`)
matches the corrected text. The correction was committed only after the run,
in `64f27bf`. Under the frozen point generator, point 0's intended factor
values were `implementation=matched`, `defects=matched`,
`staffing=review-only`, `strategy=traditional-ci`,
`verificationMinutes=16.4398` (rounded to 16 in the Study),
`reviewPair=baseline/fixed`, and `delegation=parallel-delegation`. The actual
arm configurations in the run manifest match those intended values; the
original committed prose, not the generated point or the manifest, was
contradictory.

The frozen 32-point specification, complete arm mapping, source hash,
replication seeds and point-0 comparison are in
[`fixtures/agent-adoption-morris-screen-v1.json`](fixtures/agent-adoption-morris-screen-v1.json).
The persisted Study manifest is archived verbatim in
[`fixtures/agent-adoption-morris-screen-run-manifest.json`](fixtures/agent-adoption-morris-screen-run-manifest.json)
with SHA-256
`14864a0d5303fbd42cb794d9a86f7ece1f45ae8f403364f58831dfebb0018d35`.
Treat the 20 persisted cells as execution coverage only, not sensitivity
evidence. No complete 32-trial point was available, so no outcomes or Morris
effects were ranked: 0/32 point responses completed and 0/13
outcome-specific rankings are available. Stop here under the preregistered
budget rule; do not resume, replace the point, or interpret partial trial
values as findings.
### Exploratory generation controls

Before running this diagnostic, reserve synthetic seeds 930001–930004 for
four complete A–H blocks per seed: native implementation and defects,
matched nominal implementation only, matched initial defects only, and both
matched. Keep all other default guarded controls and enable opt-in defect
lineage and verification-demand receipts. Report all four control settings,
including failed or inactive cells, using the same seeds.
Compare each policy with the native baseline within seed and adoption arm;
inspect claims and initial defect assessments as well as implementation
occupation, distinct introductions, clean merges, unfinished demand and
censored defects. Never count the four shared-input controls as independent
replications or treat their sequential differences as additive causal
contributions. These four seeds are descriptive mechanism probes, not a
power calculation or workplace validation. Matched nominal work does not
match human attention, and matched initial defects do not match subsequent
repair, detection or regression.

All 128 cells completed at revision
`8d4ea70aa6bc44d25a9740cdb917768286998c28` with zero inactive treatments.
Input tapes and non-treatment population attributes matched within each
seed across settings. A later one-worker replay of each of the four runs
passed all seven verification checks, with 32 checkpoints per run and no
mismatches. The checkout advanced from `6aeb5cd` through `160a6bd` during
these replays, so they are not a single fixed-revision verification. An
initial two-worker attempt timed out while initializing a simulator; the
one-worker retry succeeded. Replay checks do not establish empirical validity.
Each cell below is the four-seed mean of
`implementation hours / introduced defects / clean merges / unfinished issues / censored defects`.
These are descriptive cutoff measurements, not estimated causal effects.

| Setting | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Native | 101.96/4.25/6.00/9.25/2.00 | 18.88/8.75/4.75/9.50/5.75 | 101.95/5.00/7.50/6.50/0.75 | 8.86/7.25/6.75/6.25/2.50 | 101.96/4.50/8.00/7.00/0.75 | 24.57/10.00/6.75/6.25/3.50 | 101.95/5.25/9.75/4.50/0.25 | 11.66/9.00/8.25/2.50/1.25 |
| Matched implementation | 101.96/4.25/6.00/9.25/2.00 | 31.68/8.25/4.50/10.75/5.00 | 101.95/5.00/7.50/6.50/0.75 | 30.99/10.00/7.00/6.75/4.25 | 101.96/4.50/8.00/7.00/0.75 | 32.50/8.75/7.00/7.25/3.00 | 101.95/5.25/9.75/4.50/0.25 | 34.30/8.75/7.75/5.25/2.25 |
| Matched defects | 101.95/5.75/5.50/8.75/2.25 | 17.90/6.75/5.50/9.00/4.50 | 101.96/5.75/7.75/5.25/1.25 | 17.90/7.00/8.75/4.25/2.00 | 101.95/5.75/6.75/7.50/1.75 | 15.90/7.00/8.25/5.25/2.50 | 101.95/5.75/8.75/4.25/0.75 | 17.90/6.75/10.25/2.00/0.50 |
| Both matched | 101.95/5.75/5.50/8.75/2.25 | 24.07/6.00/5.25/7.75/2.75 | 101.96/5.75/7.75/5.25/1.25 | 26.68/6.00/7.25/4.75/1.25 | 101.95/5.75/6.75/7.50/1.75 | 26.07/6.00/8.25/5.50/2.25 | 101.95/5.75/8.75/4.25/0.75 | 28.00/6.00/8.50/3.50/1.00 |

Matched nominal claims averaged 15.50–16.00 per cell when enabled;
matched initial defect assessments averaged 12.75–15.50 when enabled.
All review-demand censored-seat totals reconciled. The repair-introduction
rate was unavailable in 1, 1, 3 and 7 cells respectively, including
cases with no eligible denominator or incomplete attribution; missing
rates are not zero. The controls change opportunity and downstream
trajectories as well as initial draws. They neither isolate a real-world
effect nor resolve D1 or D2.

Local run IDs: `run-20261231235820-agent-adoption-verificat-63df89f7`,
`run-20261231235912-agent-adoption-verificat-859b6fe2`,
`run-20261231235959-agent-adoption-verificat-6383b60a`, and
`run-20270101000027-agent-adoption-verificat-cc4054db`.

### Exploratory horizon contract v1

The default remains protocol 1's four calendar days, with exactly the same
receipts. `horizon=seven-day-exploratory` opts the matched panel into a
separate `agent-adoption-verification/horizon-exploratory-v1` contract.
It preserves the original issue keys, skills, policies and random addresses;
the first four days are a common prefix, not independent observations. It
adds Friday's four keyed issues. Saturday and Sunday admit no issues and
have no default staffed hours. The endpoint is Monday at 09:00, without
draining work. The native merge history retains only a week, so this bounded
window must not be extended without preserving earlier merge receipts.
All eight arms must have the same
full input tape within each seed; endogenous and review-ready panels cannot
use this horizon. Keyed draws for identities created after dispatch can still
diverge, so equal seeds do not make all subsequent events identical.

Before execution, reserve synthetic seeds 920001 and 920002 for both horizons,
all eight arms, default guarded policy, native implementation and defects,
remote movement, review-only staffing, traditional CI and 15-minute perceived
cost. Do not select arms or seeds based on results. Compare B−A and F−E
clean merges and unfinished demand by seed and horizon; report arrivals,
scheduled hours, pending verifications and censored defects as denominators
and cutoff context. Each seed is one block: neither its eight cells nor
the two common-prefix horizons are independent replicates. The two-seed
panel is descriptive only, with no meaningful inference or stationarity
claim. Cumulative counts have different exposure and are not rates; even
per-hour rates and through-cutoff escape fractions have different cohort
ages and right censoring. Neither horizon determines eventual outcomes or
validates the model against empirical data.

```
./repotown studies run agent-adoption-verification --seeds 920001,920002 --jobs 2
./repotown studies run agent-adoption-verification --seeds 920001,920002 --param horizon=seven-day-exploratory --jobs 2
```

The fixed panel completed on both seeds and all cells. Each cell below is
`clean merges / unfinished demand / pending verifications / censored defects`.
All cells use the defaults above: masks A–H are 0–7 respectively, with
access on B/D/F/H, fixed 15-minute review on C/D/G/H, and four rather than
two reviewers on E/F/G/H. Matched populations and exact common-prefix
inputs were checked across all 16 seed/arm pairs. Four-day intake was 16
issues and seven-day intake 20. Scheduled hours were 192 versus 240 for
A–D and 256 versus 320 for E–H.

| Days | Seed | A | B | C | D | E | F | G | H |
|---|---:|---|---|---|---|---|---|---|---|
| 4 | 920001 | 3/12/0/4 | 5/9/0/9 | 4/11/0/4 | 8/4/0/5 | 3/12/0/4 | 9/5/1/6 | 6/8/0/2 | 11/0/3/0 |
| 4 | 920002 | 5/10/2/7 | 5/8/1/11 | 9/5/0/1 | 5/6/1/9 | 8/6/2/5 | 7/4/5/3 | 6/7/1/4 | 6/4/2/6 |
| 7 | 920001 | 6/13/0/4 | 6/12/1/10 | 8/10/0/2 | 10/5/0/5 | 8/11/1/3 | 10/5/2/0 | 11/6/1/0 | 11/3/3/0 |
| 7 | 920002 | 6/12/1/7 | 6/10/1/16 | 11/5/0/1 | 7/6/1/6 | 10/7/1/7 | 8/6/6/3 | 11/5/2/4 | 8/4/3/5 |

For seeds 920001 and 920002 respectively, B−A clean merges were (+2, 0)
at four days and (0, 0) at seven; F−E were (+6, −1) and (+2, −2).
B−A unfinished demand was (−3, −2) and (−1, −2); F−E was (−7, −2)
and (−6, −1). These are two repeated synthetic seed blocks, not four
independent replications. Open work and defects remain censored, and the
longer window includes an additional workday and weekend rather than a
stationary extension. These results do not validate real-world effects.

Local run IDs: `run-20261231232827-agent-adoption-verificat-309fea94`
and `run-20261231232954-agent-adoption-verificat-fecabe93`.

### Fixed 16-seed horizon follow-up: preregistration

Before either horizon is executed, reserve the previously unused synthetic
seeds 940001–940016 inclusive for exactly 16 complete A–H blocks at each
horizon, using the same default configurations and cutoff definitions as
the two-seed panel above. The horizons share seed, arm and the exact first
four days of inputs; compare full populations and common-prefix inputs for
every seed/arm pair and audit all within-horizon inputs and complete blocks.
No seed, cell, arm, outcome or horizon is selected or discarded after
inspection. Resume a budget-interrupted run without changing its target.
Report failure or incompleteness instead of silently substituting data.

Summarize B−A and F−E for clean merges and unfinished demand by horizon,
including the mean of each seed's seven-day minus four-day contrast.
Report arrivals, scheduled hours, pending verifications and censored defects
by arm and horizon, plus elapsed computational time, workers and reproducible
run identifiers. These are exploratory synthetic observations, not a
confirmatory or empirical validation. The 16 seeds are independent simulation
blocks; the two horizon branches within each block share a prefix and must not
be counted as independent replications. Different exposure and right
censoring prevent interpreting cumulative outcomes as stationary rates or
eventual effects. Preserve the two-seed findings separately.

```sh
./repotown studies run agent-adoption-verification --seeds 940001,940002,940003,940004,940005,940006,940007,940008,940009,940010,940011,940012,940013,940014,940015,940016 --jobs 2 --budget-seconds 1800
./repotown studies run agent-adoption-verification --seeds 940001,940002,940003,940004,940005,940006,940007,940008,940009,940010,940011,940012,940013,940014,940015,940016 --param horizon=seven-day-exploratory --jobs 2 --budget-seconds 1800
```

Both runs completed all 128 cells with no failed or inactive cells. The
native adoption reducer audited each complete block; all 128 cross-horizon
seed/arm pairs also matched exactly on configuration apart from the horizon,
population, non-demand inputs and the first four days' demand. Each
seven-day tape added Friday's four issues and no weekend issues.

The following are means of the 16 within-seed contrasts; the last column
first subtracts the four-day contrast from the seven-day contrast within
each seed, then averages those 16 differences. No confidence interval or
confirmatory decision is claimed.

| Outcome | Contrast | Four days | Seven days | Paired horizon difference |
|---|---|---:|---:|---:|
| Clean merges | B−A | 0.1250 | 0.0000 | −0.1250 |
| Clean merges | F−E | 1.4375 | 2.3750 | 0.9375 |
| Unfinished demand | B−A | −1.0000 | −1.1250 | −0.1250 |
| Unfinished demand | F−E | −2.4375 | −3.0000 | −0.5625 |

For cutoff context, each cell below is the per-seed mean of
`clean merges / unfinished issues / pending verifications / censored defects`.
All cells had 16 arrivals at four days and 20 at seven days. Scheduled
person-hours were 192 and 240 for A–D, and 256 and 320 for E–H.

| Arm | Four days | Seven days |
|---|---|---|
| A | 4.8750/10.6250/0.5000/3.1875 | 6.5000/12.7500/0.4375/3.6250 |
| B | 5.0000/9.6250/0.6875/6.1875 | 6.5000/11.6250/0.9375/7.5000 |
| C | 7.6250/6.9375/0.5625/1.8125 | 9.5000/8.2500/0.6875/1.6875 |
| D | 8.1250/4.5625/0.5000/2.6875 | 10.5000/5.5625/0.8750/3.4375 |
| E | 7.1875/7.5625/0.5000/2.0000 | 9.5625/8.5000/1.0625/1.7500 |
| F | 8.6250/5.1250/1.4375/2.7500 | 11.9375/5.5000/2.0625/4.0625 |
| G | 8.5000/5.6875/1.0000/1.0000 | 11.2500/6.3125/1.4375/1.0625 |
| H | 9.9375/2.1875/1.1250/0.9375 | 12.5625/2.3125/1.5000/1.1250 |

The runs used Node 26.15.1 at execution revision
`3e93e51bacb9e5567ce5e1b97df39130e43624a6` and two worker threads;
four-day execution took 71.451 seconds and seven-day execution 84.848 seconds
of elapsed host time, excluding replay and analysis. There were no external
inference calls. The shared implementation digest was
`a1f7925656d2429ad9fec93f6d6d0667e89f599bf0f4d6f815d8e32d40ef9936`;
the preregistered ODD digest was
`7f0a01fff392e67c1ffae73b0229a5cc97eddc9dd46a7d1f38a645071302eaec`.
Run IDs are `run-20270101005935-agent-adoption-verificat-7850cb48` and
`run-20270101010052-agent-adoption-verificat-f6f3d649`. Use
`./repotown studies verify RUN_ID --json` with those retained runs at the
execution revision for deterministic replay. Both runs passed fingerprint,
checkpoint, log, reduction and deterministic replay checks with zero
mismatches across all 256 cells; replay time was not measured. The seeds are distinct
synthetic blocks, not workplace data; repeated horizon prefixes are not
additional replications. Different cohort ages, unfinished work and
right-censored defects limit the comparisons and do not establish
stationarity, eventual safety or empirical validity.

* Intake matches assigned author, domain, maintenance priority, unique region
  and day. Tasks have no dependencies or extra size variation at release.
  The same seeded skills, initial quality model, repository and CI apply.
  Matching risk inputs is not fixing outcomes. `implementation=matched`
  substitutes the code rule's nominal work and delay on both paths, **not**
  human attention, learning, steering, retries or elapsed completion.
  `defects=matched` uses the issue key and initial assignee capability for
  first-production defects and common testing traits, suppressing agent-only
  shared-assumption faults there. Repairs, detection and later regressions
  remain endogenous. Compare only common tasks for these draw checks.
* `movement=remote` uses no decorative geography; `legacy` is a sensitivity.
  `strategy=ai-generated` replaces traditional CI as the testing strategy;
  count generated candidates, not just configuration. Neither strategy
  removes the two workflow runner slots. Use [quotation policy](../review-effort-characterization.md)
  `matched` or `risk-based` on both origins of one price level in a variant;
  identical price policies cannot form a factorial contrast.
* `staffing=review-only` keeps extra peers out of testing sessions, test
  decisions and repair; ordinary validation overhead remains. `existing`
  restores testing, `shared` also enables repair. `reallocation` transfers
  four hours per author per day (09:00–13:00 author shifts) to review-only
  peers: 192 total scheduled hours rather than 256 with purchases.
  `cross-trained` assigns authors to review on the existing staffing model.
  Author, sponsor and current fixer exclusions still apply. Inspect team,
  domain, expertise, contributor exclusion time and actual inspection.
  Scheduled qualification does not imply availability or specialization.

## Measurement and interpretation

Compare nominal demand per claim and occupied implementation separately.
More ready seats, longer request waiting, less inspection per ready seat,
less inspection per completed size, higher escape fraction and fewer clean
merges are separate hypotheses. `adoption.patterns` reports their directions
without requiring a joint outcome. A change in coverage does not establish
reduced scrutiny on comparable work. Only assigned attempts have a sampled
quotation. Inspect `attempts` for base, override, size, architecture, service,
effective effort, findings, confirmation and verdict. Agent verification is
not independent approval. Comprehension is a subset of supervision; unattended
session time and queue residence are not occupied person-hours. Spare author
hours are not transferred to reviewers by default.

The catalog declares metric dependencies only where the reducer directly uses
another catalog metric: `escapeProbability` divides `escapedDefects` by
`introducedDefects`, and `costPerCleanMergeUsd` divides modeled cost by
`cleanMerges`. A zero denominator is unavailable. The modeled-cost numerator
is not itself a catalog metric. `cleanMerges` subtracts defective merges from
managed merges; neither operand is a catalog metric. Assigned quotations,
inspection time, waiting and verdicts are separately reduced from review
records, not computed from one another. Shared events do not establish another
metric dependency. This is not a claim that unlisted dependencies or empirical
limitations are absent, and it does not change retained run metadata.

`quality` separates first discoveries per active hour (including partial
hours) from escaped defects per accepted change, per delivered issue and
per introduction. The first two denominators can coincide. Interpret the
last as a through-cutoff fraction, not eventual escape probability. Compare
severity counts, outstanding latent defects, defect-hours at risk, unfinished
demand and the optimistic clean count if every unfinished issue delivered
cleanly. Censoring prevents a directional safety claim. Latent truth, hidden
liabilities and all clean-dependent measures are evaluator-only.
For diagnostic trials, set `defectLineage=true` to retain the versioned
task and repair lineage, and `verificationDemand=true` to retain assigned
attempt quotations, service and censored seats. These are opt-in receipts,
not new draws or new outcomes. Unassigned effort and abandonment remain
unknown. Set `laborAccounting=true` for a versioned native labor diagnostic.
Its occupied-human activity buckets reconcile with scheduled capacity and
include nonproductive occupation; specification includes commit/push,
implementation is a catch-all, and inspection can include security review.
Output comprehension is a subset of supervision, not additional labor.
Repair is not equivalent to all rework or incident remediation. The diagnostic
reports task understanding, integration, total rework and incident remediation
labor as unobserved, not zero. The author agent counter sums selected active
jobs in coding phases, excluding CI and unattended sessions. It can include
travel, coordination or cognitive delay and is not productive agent time.
Review waiting is request-hours; neither counter is human labor. Partial histories
cover only their recorded window. These receipts do not attribute each bucket
to individual tasks. Defect lineage and labor accounting are unavailable on
the review-ready panel.

`economics` reconciles playbook, Actions and testing transactions at one
cutoff. Keep paid/reserved coins separate from USD. Price scheduled labor at
the native $120/hour, all consumed runner service at $0.016/minute, normalized
agent tokens at $10/million plus inference charges, and add realized incident
costs and expected escape liability (hidden share included once). Review,
repair and occupied labor are payroll subsets; testing labor, overlapping
runner estimates and opportunity value are not additional bills. Never credit
idle time as cash savings. Illustrative net value uses $2,400 per clean merge,
not observed revenue. Compare costs, throughput per scheduled and occupied hour,
and net value separately. Divide F−B or E−A by two for the average incremental
value per purchased reviewer, not a prediction for a third peer alone.

## Reproduction

```
./repotown studies describe agent-adoption-verification
./repotown studies run agent-adoption-verification --jobs 2
./repotown studies run agent-adoption-verification --seeds 3701,3702,3703,3704,3705,3706,3707,3708,3709,3710,3711,3712,3713,3714,3715,3716 --jobs 2 --budget-seconds 300
./repotown studies run agent-adoption-verification --param panel=endogenous --jobs 2
./repotown studies run agent-adoption-verification --param panel=review-ready --arms A,C,E,G --jobs 2
./repotown studies run agent-adoption-verification --param implementation=matched --param defects=matched --jobs 2
./repotown studies results RUN_ID --fields adoption --json
./repotown studies compare RUN_ID
./repotown studies explain RUN_ID
./repotown studies verify RUN_ID
```

The guarded pilot's largest paired variance was 10.25 (F−B), requiring
80 seeds before the cap. The 16 independent synthetic seeds are exploratory.
With sampled effort, B−A was −0.81 clean merges (95% interval −1.81 to
+0.13); F−E was +0.94 (−0.25 to +2.19). Short quotations changed the
two-peer point estimate to +0.88 (−0.56 to +2.25). These intervals do not
establish a general adoption benefit. Do not pool pilot, replication and
other panels. MCP `study_results` and `study_compare` compact large reports;
select `metric` or `metrics` for specific endpoints. For receipts, request
`includeTrials` with `fields: ["trials", "trialsPagination"]` and advance
`offset` by the returned count. Use CLI `results --fields adoption --json`
for the full report or Clover `/studies explain RUN_ID` for interpretation.
