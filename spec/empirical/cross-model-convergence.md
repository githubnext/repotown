# Cross-model review convergence: ODD and TRACE

## ODD

**Purpose and patterns.**

Does the effect of more admissions or qualified reviewers survive a change
in simulation resolution? Compare **review service**, not organizational
productivity, in a fixed synthetic replay. Separately test the
[verification paradox](verification-paradox.md) where adoption can alter
production and feedback. Agreement checks internal consistency, not
empirical validity. No production data, imported enterprise observations or
calibrated forecasts. See the [matrix](../modeling-convergence.json).

**Entities, state and scales.**

One worker trial is one seed and one arm. Neither arm order nor worker count
is a random input. Browser and host variants must preserve each registered
arm's name and mask. The fixed cohort has one organization, team and repository,
one excluded contributor and two competing campaign labels. Each revision
has a qualified tuple (organization, repository, pull, head), cause, domain,
category, arrival, eligibility and complexity. The task has no dependencies
or shared failures. Implementation, runner and automation demand, agent
involvement, quality and risk upstream of entry are **unknown**, not zero.

| Arm | Fixed requests | Independent reviewers | Separate native access / strategy | Native reviewers |
| --- | ---: | ---: | --- | ---: |
| A | 4 | 1 | none / manual | 2 |
| B | 8 | 1 | four / delegator | 2 |
| C | 4 | 2 | none / manual | 4 |
| D | 8 | 2 | four / delegator | 4 |

**Initialization.** Fresh state for each model and each intervention; no
worker shares mutable queues, budgets or observations.

**Inputs.** The ordered recipe seeds are the replication units. Each
complete four-arm block has one shared cohort and a separate issue tape.

**Processes and scheduling.**

One Study step closes both windows. Fixed intake is a batch at Monday
09:00 UTC with immediate eligibility. The first four of eight are the low
admission treatment. `draw(2, seed, cause, "complexity") + 1` gives a
one- or two-hour quote, not an assessment of code quality. The same frozen
objects feed all three adapters. Input fingerprints are for display; exact
canonical comparison, qualified receipts and the 64-row bound are decisive.
Reject mismatches, duplicates and overflow. Other stochastic behavior
(e.g. NPC preferences) is model-specific, not shared just because seeds match.

The half-open fixed horizon is Monday 00:00 to next Monday 00:00 (168 h).
Native starts at the first arrival, with an empty queue before then.
`simulationStep(.25) / TICKS_PER_SECOND` is 1,080 simulated seconds;
530 ticks reach the cutoff. One **review** day is the sole 09:00–15:00
shift this week, not a claim that a normal working day is six hours.
Integrate each independent peer's clipped calendar (`availableSeconds`
difference / 3,600), never elapsed backlog age. No holidays, meetings,
absences or other assigned work. The author can seek reviews but is
excluded from reviewing these heads. No conversion of blocked or idle time.

**Submodels.** Replay production service mechanisms at their own resolution.

1. **Native:** enable `town.review` on green, size 1 or 100 pulls; a point
   mass of one work hour times `sizeOf` gives the quote. Zero start delay
   does not eliminate setup, travel, willingness, dispatch or contention.
   Measure first assignment, inspection seconds and first verdict from the
   revision ledger, occupied time from human accounting. No merge is implied.
2. **Twin:** use the ordinary daily service loop with the six-hour window
   translated to 09:00–15:00. A pool of R reviewers can complete h hours in
   h/R wall hours. No per-person exclusion or overhead after boundary
   qualification. Only shift-opening work is supported: the historical daily
   budget can over-credit late arrivals. Do not infer intra-day eligibility.
3. **Portfolio:** inject review-ready work via the campaign review pool on
   `centralization`, not an upstream CAO offer. Team allocation is 6R hours
   once, not once per repository. Two ordinary team seats have ample weekly
   time. The ownership queue rounds each job up to 0.25 h, charges FIFO,
   and carries residual work. A month step closes four weeks; give no further
   intake or review allocation after week one. Use only week-zero charges,
   not delayed callbacks, deployments, product review or the portfolio's
   pre-CI pending counter. No invented sub-week service times.

**Decisions and emergence.**

The **endogenous** panel starts a fresh Study H town. Four authors, sixteen
keyed issues over four days, identical starting skills for shared actors,
two baseline reviewers who also repair, and two additional reviewers in
C/D. All residents can make organizational testing decisions. The staffing
effect thus includes automation investment; report total automation hours
and added peers' automation decisions (null at the 128-entry log bound).
Verify the intake tape and common settings across arms, not
the realized PR stream. Access **and** interaction strategy change together.
Track assigned and active adopters, not just requested access. Agent
verification has a 15-minute base quote; manual service is sampled. No total
ex ante quote for unassigned endogenous work is observed. A revision may
need multiple obligations. Only the native model has this feedback loop.
Check author and delegate identities against issue assignees, reviewer
identities against the intended playbook roster and repairers against the
two baseline peers. For each arm and probe, reconcile enrollment, readiness
and terminal seat counts from repository-qualified revision receipts. Reject
archived evidence, duplicate revisions or seats, and more than 64 revisions
per run or 64 obligations per revision.

Test whether implementation hours per submission fall, production and
obligation arrivals rise, idle author time coexists with competing-assignment
waiting, and the clean-merge response changes with staffing. Compare B with:
authors also assigned to independent review; Eli qualified only for API
(also affects repairs); baseline review effort; one runner instead of two;
and AI-generated instead of traditional CI. Compare an independent-specification
setting against **the same AI-generated policy**. Record generation, repair,
verification, CI residence and service, inspection, discoveries and escapes.
Different specification settings do not prove independent failures; inactive
generation cannot support a generator claim. Effort can change routing as well
as depth. These are total policy responses, not a pure detector sensitivity,
an isolated approval-speed effect or evidence of a bottleneck moving by fiat.

## Observation and outcomes

Proposed = candidate presented for admission; admitted = selected into the
queue; implemented = submitted revision. Endogenous `reviewRequests` and
`obligationArrived` count enrollment, **before** readiness. Count first
`revisionReadyAt` and associated seats separately (`readyRevisions`,
`readyObligations`); distinguish supersession, withdrawal and right-censoring
before readiness. Fixed requests are ready on entry. Started = assigned or charged; completed =
first verdict or fully serviced aggregate quote, **including rejection**.
In fixed replay only the admitted review-ready prefix is observed; no
upstream proposal or implementation throughput estimate. Accepted = merged
in native; clean = managed merges minus defective merges at cutoff; rework =
repair hours, not waiting; escapes = latent escaped defects, not failed
checks. No common aggregate acceptance, quality or abandonment observation.
Abandoned means an explicit withdrawal for abandonment, never a cutoff.

Outstanding = requests minus completions (fixed, no withdrawals);
unfinished hours = quote minus delivered service, including partial items.
Integrate queue entry to first assignment or cutoff via
`reconstructItemLifecycles`; unstarted work is right-censored, active work
remains WIP. Divide request-hours by 168 for mean queue. The portfolio has
counts and charges only; time metrics are null. Its and the twin's service
hours proxy inspection, **not** achieved scrutiny. Endogenous inspection,
service occupation, on-shift blocker request-hours and human occupation
are different, non-additive clocks. Discoveries and independent confirmations
are evidence, not proof of correctness. Divide clean merges by scheduled and
occupied human hours separately. Visible testing expenditure per clean merge
is not payroll or total cost; absent or zero denominators give null.

## Alignment and inference

0. Preserve unmatched controls (new seed panel with ordinary town timing,
   twin initial unit backlog and generated portfolio); no difference score.
1. Align the batch, initially counting the author in aggregate headcount.
   Town uses ordinary sampled work/delay; twin initial one-hour and
   portfolio unregulated validation-one two-hour quotes. Eight hours in
   town and per aggregate portfolio seat; twin six.
2. Clip all calendars to six hours.
3. Exclude the contributor from aggregate seats.
4. Align quotes and remove native start delay. This is the primary panel.
5. Conditionally replay aggregates in realized native assignment order
   (stable unstarted tail); not an exogenous order intervention.
6. Admission is fixed by design. At two seats partition one per campaign
   vs shared in aggregates; no native campaign allocator equivalence.
7. Quality and rework: native diagnostics only.
8. Behavioral feedback: separate native factorial only.

The neutral primary endpoint `completionSpread` describes max minus min
completed per matched block. Equivalence is evaluated on the underlying
pairwise completion differences and factorial contrasts, not on an arm's
change in spread or native throughput alone. Cross the calendar and
service-law bundles under qualified staffing, reporting both − calendar −
demand + neither for spread. Sequential changes alone do not identify causes.
Reconstruct each spread from the three completion counts. A missing count,
factorial cell or campaign partition makes its contrast unsupported across
the block; never impute zero or omit the affected seed from the mean.

Bootstrap whole seed differences (1,000 deterministic percentile draws,
95%, minimum four complete seeds). Share resampling keys across resolutions
for the same mode, endpoint and contrast. Report B−A, C−A, D−C, D−B, B−C, D−A
and (D−C)−(B−A), and differences of those effects. Relative difference
uses the absolute reference per pair, undefined at zero. Include median and
p95 shifts and empirical Wasserstein-1 distance. Rankings use mean ties;
reversal requires opposing preferences beyond the declared margin with
interval support. Exact = identical observed pairs, not a population claim.
Practical equivalence requires **both** signed and absolute-difference
intervals inside the margins across levels and contrasts. Never infer
equivalence from a nonsignificant test. Missing pairs preclude it.

Margins in `convergence-report.mjs`: exact inputs/supply, 0.25 mean reviews
or service hours (one quarter-hour service quantum), 0.1 mean queued pulls,
one cumulative request-hour. These synthetic screening thresholds are not
calibrated costs. A prespecified timing approximation can differ materially
in levels but preserve contrast directions; flag it separately. Other
supported differences outside margins are material. Uncertain intervals
are inconclusive, unavailable endpoints unsupported. Native-only contrasts
use zero as directional reference. Intervals are exploratory and pointwise;
do not promote a winner based on many comparisons.

`completionComparability` separates three questions for this fixed replay.
The semantic status is `conditional-proxy`: a native first verdict, including
rejection, and a fully serviced aggregate quote share a review-ready
completion boundary but do not measure the same scrutiny or acceptance.
The numerical status examines **all** A–D levels and factorial effects in
`fixed.metrics.completed.comparisons` using the existing margin and paired
intervals. `observed-exact` describes only the sampled pairs; `within-margin`
and `outside-margin` are conditional screening results, while missing or
insufficient evidence remains `unsupported` or `inconclusive`. For each
non-interaction policy contrast, `agreement` or `reversal` requires a
resolved preference in both models; otherwise the result is unsupported or
inconclusive. A reversal remains visible even if another contrast is missing.
The interaction remains available as a numerical effect, not a policy choice.
These dimensions neither establish general model equivalence nor infer it
from matching seeds, similar averages, correlation, shared ancestry or
statistically insignificant differences. Existing classifications and
measurement versions are unchanged; historical v1 evidence is interpreted
only within its original protocol.

## Reproduction

```sh
./repotown studies describe cross-model-convergence
./repotown studies plan cross-model-convergence
./repotown studies run cross-model-convergence --jobs 2 --budget-seconds 300
./repotown studies results RUN_ID --fields convergence --json
./repotown studies results RUN_ID --include-trials --limit 1 --fields trials --json
./repotown studies compare RUN_ID --arm-a A --arm-b C
./repotown studies verify RUN_ID
```

Use `/studies run cross-model-convergence` in Clover or `study_run` and
`study_results` via `./repotown mcp`. Large MCP reports, including foreground
`study_run` results, expose a compact classification summary and truncation
hint. Inspect the trial `evidence`
JSON string for exact inputs, effective settings, individual receipts and
probes. `fixed`, `verification` and `probes` are separate estimands.

## Phase 2E: conditional economic service replay

The registered measurement v2 worker runs a separate `economics` schema 1
panel on A alongside the spatial controls. The archived v1 worker emits
neither economic nor spatial extensions. A historical run without this
panel is not evidence of zero divergence.
The reducer checks seed, treatment, job identities, input digest and complete
controls before comparing *raw* observations. It requires three distinct
settled CI runs and links production confirmation to the next repair
revision of the same change. The worker does not choose classifications.
This is not a randomized estimate
of workflow effectiveness.

`convergence-economics.js` fixes three weeks of synthetic demand, four
developers, assistance, an agentic duty and two shared installations. Zero
opening funds and sales price exercise negative cash. Forced defects and
outages with no pre-deployment detection are **panel inputs**, not game
defaults. The centralization queue serves those measured jobs on two
repositories at $60/hour and $2/runner-hour with 100 credits per dollar.
Native Actions runs success, failure and successful recovery in sequence.
The twin admits a supplied service sample; a separate fiscal portfolio
round-trips a JSON checkpoint at six slots.

| Scenario | Matched quantity and boundary |
| --- | --- |
| Recurring human work | Paid slots and payroll vs campaign service. Independently reconcile native reviewer occupation against intervals. No coin/USD conversion; $90/hour is an alternate policy. |
| Assisted work | Separate human service, supervision and inference. The sampled twin has no directly comparable supervision interval. |
| CI | One runner-hour; compare the native tariff numerically only at the imposed rate. |
| Maintenance | Compare paid upkeep to hours served, not the open debt balance. |
| Failed workflow | Charge both the failed execution and retry, not only accepted output. |
| Production escape | Join first confirmation, incident and repair; exclude manual tests from author repair effort. Twin maintenance demand is not completed remediation. |
| Shared automation | Allocate template and two callers once. Net labor value conditions on supplied gross hours; the campaign does not independently estimate that counterfactual. |
| Insolvency | Compare negative cash and zero Workshop commitments with their postings. Separately check fiscal expenditure and unpaid investment, not equivalent financing policies. |

The eight registered seeds yielded 176 comparisons: 144 exact equivalences
(absolute tolerance `1e-8`, raw residual retained), 16 measurement
incompatibilities, eight configuration differences and eight intentional
fidelity differences. The largest absolute cash residual was below `4e-12`.
A failed internal journal identity is an implementation defect; an otherwise
unexplained cross-model mismatch is unexplained divergence. Neither occurred.
Agreement is conditional on the matched inputs, **not** on seed equality,
policy-generated workload, causal transfer or predictive validity.

## Phase 2D.1: reviewer service protocol

**Historical control.** Before changing the instrumentation, replay and
verification at #620's merge `496ea52fd989b9a73644c3b11bdc85c6944e86f4`
(`run-20261231114040-cross-model-convergence-f6f13121`, Node 26.15.1,
two workers, 27.920 s) gave 32/32 trials. Mean occupied minus inspection
hours were A 3.075833, B 3.086667, C 4.115556, D 6.108333. In D, 12
scheduled and occupied hours yielded 5.891667 inspection hours and 4
verdicts. Each pool charged 11.750 hours and completed 7.375 quotes.
Mean matched spread 1.84375; no supported reversals. Pre-instrumentation
interval disagreement and missing attributions were **not observed**,
not zero. Freeze this control, the adoption bundle and all existing margins.

**Evidence and hypotheses.** These studies motivate measurements, not
numerical priors for RepoTown:

| Published evidence | Hypothesis to probe here; observable |
| --- | --- |
| Bacchelli & Bird, [Expectations, Outcomes, and Challenges of Modern Code Review](https://doi.org/10.1109/ICSE.2013.6606617) (2013): understanding and knowledge transfer matter | Preparation may consume service time; measure setup separately from active inspection by change size. A walk is not evidence of comprehension. |
| Sadowski et al., [Modern Code Review: A Case Study at Google](https://doi.org/10.1145/3183519.3183525) (2018): selection and practices vary | Compare qualified pools, dispatch, assignment order and unfinished demand, not headcount alone. |
| McIntosh et al., [The Impact of Code Review Coverage and Code Review Participation on Software Quality](https://doi.org/10.1145/2597073.2597076) (2014): coverage and participation associate with quality | Observe who inspected which revision and separate evidence from verdicts. Time does not measure the fraction of code understood. |
| Parnin & Rugaber, [Resumption Strategies for Interrupted Programming Tasks](https://doi.org/10.1007/s11219-010-9104-9) (2011): developers reconstruct context | Count contiguous inspection bouts and recovery on resumed reviews, not every tick as a resumption. |
| Mark, Gudith & Klocke, [The Cost of Interrupted Work](https://doi.org/10.1145/1357054.1357072) (2008): speed and stress can move independently | Cross interruptions with availability; no inference of stress or cognitive quality from elapsed time. |
| Parasuraman & Riley, [Humans and Automation: Use, Misuse, Disuse, Abuse](https://doi.org/10.1518/001872097778543886) (1997): reliance varies | Compare verification effort, evidence, discoveries and latent escapes; access is not reliance. |
| Little, [A Proof for the Queuing Formula L = λW](https://doi.org/10.1287/opre.9.3.383) (1961) | Check finite-window waiting stock against summed clipped residence, including the unstarted tail. A one-batch, draining queue is not a stationary throughput estimate. |

**Design assumptions.** Use the published seeds only for regression and
description. Before inspecting diagnostic results we drew eight independent
integers with Node `crypto.randomInt(1000, 1000000)`:
`60872,620041,834744,540750,226142,432128,695929,478487`.
Run the same Study with `--seeds` set to that list; keep panels separate.
Use seed as the sampling unit, not reviewers, requests, intervals or arms.
No search over seeds, no fitting to the target gap. Assess approximations
by paired absolute completion error against the synthetic town and by
execution cost, not by reduced spread alone. Clock measurements belong to
run metadata, never deterministic trial state. Do not transfer a matched
proxy to real organizations or promote it into production.

### Measurement contract

`convergence.reviewerService` is diagnostic. In `arms.A` through `arms.D`,
read `fixed.time`, `adoption.time`, `byReviewer` within each panel,
`byComplexity`, `byRepository`, `pools`, `mechanisms`, `interactions` and
`approximation`. The compact `diagnostics.reviewerService` survives MCP
truncation and server-backed Clover `study_results`. For the underlying
receipts use `--include-trials --limit 1 --offset N --fields trials --json`,
parse `state.evidence`, then inspect `fixed.models.native.service` or
`endogenous.service`. Join `intervals` to `attempts` on repository, request
key (pull, revision, head, episode), reviewer and assignment window. Times
are simulation seconds, not render frames. Unassigned work has no fabricated
reviewer. First verdict need not satisfy all independent approval seats.

`attention.interval` calls both existing ledgers on the **same** active
set and half-open window before work advances; the idle path uses an empty
set. Availability, attention, meeting, investment, shift and positive
capacity gate entry. The human clock uses calendar overlap times the
allocation; production can own the rest. A portfolio lease is outside
local supply. The review clock requires an open current request and active,
nonparked job with matching head, and charges **wall seconds**. A fractional
rate slows progress in scheduler units; neither charged seconds nor
estimated work are necessarily delivered units. Report off-shift wall time,
the remaining allocation gap and sum of absolute inspection differences;
never prorate verdicts or reassign unmatched intervals. The fixed workload
has unit rate, so quote minus delivered inspection measures remaining demand.
Study H has no complete offered-demand denominator.

At each reviewer, team and organization (one team per fixed town; North
and South in Study H, counting only the designated reviewers),
check scheduled = occupied + blocked + idle, occupied = review + other,
review = inspection + preparation + recovery + transitions + other review
overhead. Independently compare service and inspection to revision totals,
and human hours to actor snapshots. Unmatched evidence contributes to
`residualHours`, not an adjustment to any phase. Security inspection is
other work. Pre-departure `left` is sampled delay plus setup; in transit it
is travel, as is `returning`; after productive work it can be manual
validation (testing, here review overhead). Initial concentration is
preparation, recovery is context. `cognitiveHours` overlaps these categories.
Inspection requires no travel, no `left` and sufficient focus if cognitive.
Legacy `stats.reviewSeconds` can include validation. The queue snapshot's
active cognitive jobs are a stock, not elapsed service. A parked, preempted,
off-shift or as-yet unassigned request can accrue `waitingSeconds` instead;
`obligationWaitingSeconds` weights by outstanding seats. Neither counts
idle reviewer capacity. A new head cannot inherit the old inspection.

Utilization = occupied/scheduled; inspection fraction = inspection/occupied;
review overhead fraction = (review − inspection)/review. Supply, verdict
throughput and verification throughput divide inspection hours, completed
reviews and uncensored repair verifications (passed **or** failed)
respectively by scheduled reviewer-hours. This last measure is a system
outcome per reviewer budget, not the reviewer's individual output. Saturation
uses offered quote hours/eligible scheduled hours, not observed utilization.
Undefined ratios are null. Aggregate throughput counts settled quotes;
pool occupation and inspection are unknown even though the historical
`occupiedHours` and `deliveredHours` proxies both contain charged service.

Fragmentation counts contiguous inspection runs per inspected
reviewer-revision. Resumption hours divide recovery by distinct
reviewer-revisions with recovery or an explicit parked-job resume. Not
every break is a parked assignment. `readyRevisionCoverage` counts ready
revisions with any inspection, **not** inspected lines or scrutiny. For each
attempt retain size, domain fit, familiarity, checks, approval requirement,
quote, verdict, detector input and revision discoveries/confirmations.
`undetectedAtVerdict` is latent unresolved, not-yet-found defects after that
pass; the same defect may recur. It is not a distinct escape count.
Attribution to review of false findings, verification confidence and
within-change coverage is unsupported. Do not treat changes requested as
repair completed, or simultaneous detector evidence as independent.
Report actual repair hours, automated evidence, independent confirmations,
pending verification and latent escapes separately through Phase 2C.

### Counterfactuals and limits

All clocks are read before/after fresh runs, not by subtracting hypothetical
minutes from a finished trace. Hold the keyed issue tape or fixed causes
constant. A reordering can change which actor sees a draw. Report paired
total responses and four-cell differences of differences, not sequential
shares. Each conditional summary samples one value per seed; missing
denominators are counted, descriptive quantiles use observed values, and
intervals require four complete seeds. Exposure counts indicate switches
actually invoked, not the number of unique interruptions averted.

* Retain dispatch estimates (including travel) and validity checks. Depart
  after setup, move to the pull, focus, work and validate. In the native
  host a real route takes one scheduled hour, arrival in place zero,
  failure cancels. `move` uses remaining path length / remaining service,
  not the NPC animation speed. Meetings absorb their own walks; an
  interrupted trip resumes, and a displaced reviewer can incur a return.
  Rendering is absent from the Study. Layout can still change whether a
  route exists, is degenerate or starts at the destination. Do not change
  the logical map or simulation step as a visual treatment.
* `noTransit` completes actual routes immediately; `remote` does not
  relocate; `coordination` adds 900 seconds before remote review as a
  sensitivity assumption. None grants automatic approval. Cross no transit
  with 09–12 plus 13–16 instead of 09–15, and zero delay/setup with all
  small versus all large requests. These alternate quotes retain the same
  identities. No preparation does not remove cognitive acquisition.
* In B's adoption town cross bypassing focus with protecting an active
  review against competing work (not emergencies, meetings or shifts).
  Separately bypass retained-task recovery only. An unexposed policy arm
  estimates assignment to policy, not its efficacy when triggered.
* Fluid service is reasonable for interchangeable effort in a deep pool,
  not elapsed time to inspect a single indivisible item. Compare FIFO
  one-seat lanes under both staffing levels. Translate the six-hour window
  to noon, extend to eight hours, and independently compare a noon batch
  given the full daily budget versus only three remaining hours. No
  late-arrival fix in production. Compare continuous vs quarter-hour
  charges on `complexity × {0.25, 1} + 0.125` hours. Measure excess quotes
  separately from absolute deviations of FIFO charges from budget-clipped
  prefixes. Each team has one weekly allowance across repositories;
  competing campaign jobs draw from that limit and the host's remaining
  hours. An allowance is not a durable reservation. Carry residual jobs,
  not unused allowance; do not re-round at a week boundary.
* Frozen comparisons after attribution: (i) fluid FIFO, (ii) indivisible
  FIFO, (iii) indivisible FIFO adding the host's one-hour transit and
  configured one-minute setup per job. No fitted factor or use of realized
  order. Report candidate minus native and absolute error. Alongside the
  shared six-hour panel, alternate causes across disjoint five-hour
  specialist towns, one seat per repository (local actor IDs), and sum
  completions **before** taking absolute differences. This varies calendar
  and ownership together, not a pure specialization effect. The additional
  lane search costs `requests × (seats − 1)` comparisons (eight in D,
  none for dedicated single-seat towns) and O(seats) queue headers.
  Whole-run wall times also include evidence collection, native reruns,
  validation and bootstrap, not just candidate service.

See the [inventory](../modeling-inventory.md#phase-2d1-what-a-reviewer-hour-measures)
for the measured decomposition. The independent panel yielded D 5.859
inspection hours; removing transit changed completions by +2.625 [2.125,
3.125]. Mean absolute error across the four equally weighted arms was
1.9375 for both fluid and indivisible, 0.40625 for the on-site candidate;
on disjoint five-hour towns 1.78125, 1.78125 and 0.375 respectively.
Better agreement with a game mechanic is not evidence that a workplace
incurs a one-hour delay or that the enterprise models should adopt it.

## Phase 2D.1b: spatial sensitivity

**Protocol.** The registered recipe now pins measurement v2 and transition
schema 1. Use the reproduction commands above; the expanded receipts are
under `convergence.spatial` (MCP compact diagnostic: `diagnostics.spatial`).
For the original worker pass a Study JSON file containing
`{"id":"convergence-historical","template":"cross-model-convergence","measurementVersion":1}`.
Unversioned worker inputs and persisted observations are v1, not an instruction
to upgrade. Do not relabel a v1 archive as v2. Source changes can invalidate
the original implementation fingerprint even when trial observations match.
Compare like protocols only. Both versions explicitly create local synthetic
worlds in scientific mode; neither changes gameplay or enables Study controls
through game JSON. New digital-work studies should declare remote
or explicit coordination, not inherit a town's movement assumption.

**Design.** These are exploratory structural sensitivities on the eight
published seeds, not the independent panel above. Use the existing whole-seed
paired bootstrap and tolerance rules. Each arm-seed contains the historical
controls and fresh nested worlds, not independent replicates. Work identity
and the existing calendar/assignment scheduler govern transitions; see the
[audit and cost owners](spatial-coupling.md#after-transition-schema-1).
No added transition draws, empirical calibration, new scheduler, changes to
verification effort or policy optimization. Geography is not a proxy for
team structure. Interactions are differences of paired differences, not
differences of confidence limits. Many endpoints and few seeds: intervals
are exploratory, not simultaneous; the scientific decision remains abstain.

### A. Historical reproduction

All 32 v1 trial records matched the pre-change run including both evidence
trees. Arm D: legacy 4.000, zero 6.375, reviewer-only remote 6.375,
15-minute coordination 6.000, twin and portfolio each 7.375 first verdicts.
Of 12 occupied hours, 5.892 were inspection, 5.944 travel, 0.100 setup and
0.064 acquiring focus. These execution-only controls retain the original
selection quotes. Do **not** substitute the general-policy estimate below.

### B. Activity and timing

Study H measures implementation, delegation, supervision, review, repair,
testing and organization-wide occupation. An auxiliary arm A cohort per seed
isolates timed response: one author and issue, equal chances of 0/1 minute
start delay and 120/121 minutes of coding, local tests, one ten-minute
emergency at 09:30 and a 10:45–11:00 meeting. One-minute ticks from 09:00
to 17:00. This is a nearly deterministic timing fixture: report means, not
confidence intervals for eight near-copies of the same work. Every cell
submitted; the emergency interrupted one legacy trip.
Mean submission lead was 3.520 h legacy, 2.537 instant/remote,
2.870 with 15-minute handoff and five-minute escalation, and 2.753 with
physical travel at 120 s/tile. Mean occupied seconds were 12670.5, 9131.5,
10331.5 and 9911.5 respectively at 7815 productive
seconds, including 600 response seconds. Meeting time was 900 seconds,
local test exposure 67.5. This is a board interruption, not a change to
production incident generation. No quality inference from a single task.
See `activity`, `adoption.modes.*.activities` and `arms` for exposure,
including actions with no separate transition. Missing denominators are
not zero. Lead time conditional on delivery excludes unfinished demand.

### C. Geography

In D use `idle` residents controlled by the board, not independent scripted
reviewers or developers whose own gameplay jobs must finish before handoff.
Compare end-of-shift board saves, RNG, observation and entities exactly,
excluding actor pose/path and presentation duration. Compact vs dispersed
(sum of road lengths from Hall 50 vs 251), reversed lot assignment, and a
separate pair relocating the occupied briefing room gave **0/24** remote
differences. A shared two-repository board served both and averaged 2.75
switches. The browser test separately compares actual WebGL and headless
execution with camera changes and both motion preferences. Unavailable
destinations, interrupted clocks and cancellation are differential fixtures,
not added seed replications.

With **120 simulated seconds per tile** (exploratory, not a default),
dispersion raised transit from 1.138 to 6.321 h, cut inspection from
10.473 to 5.513 h and reduced completions 6.375 → 4.125 (paired difference
−2.250, 95% interval [−2.750, −1.750]). This physical control prices
the route, not the renderer's interpolation speed.

### D. Coordination

General handoffs of 0/5/15/30/60 minutes produced 6.250/6.250/6.000/5.375/4.000
D verdicts. Compare dose minus zero within each seed, then difference those
responses across staffing, specialization, repository count, dedicated vs
shared teams, split calendar and fragmentation (`coordination.interactions`).
At 60 minutes the second reviewer changed the dose response by +0.875
[0.500, 1.250] verdicts at low intake, zero at high intake. Two repositories
vs one changed it by zero; specialization and dedicated teams each by
−0.250 [−0.625, 0]. Unit fragments preserve demand, not item count:
compare delivered hours (+0.036), not verdicts. Dedicated boards have
disjoint capacity. None of these contrasts identifies a real handoff cost.

### E. Remaining cross-model differences

The full remote policy also changes offer estimates and communication;
the shift-close service comparison is **not** the archived execution-only
override. D completed 6.250 (+2.250 [2.000, 2.625] vs historical), with
11.548 h delivered, 11.779 occupied, no scientific transit and 7.685 h of
board presentation. Mean completion spread across A–D changed from 1.844
to 0.563. For D, replaying remote dispatch order retained the 1.125 gap;
fluid and indivisible FIFO both delivered 7.375. Whole-hour matched quotes
added no rounding; the large fractional stress lost 0.750 verdicts. Including
the ineligible author in aggregate capacity raised the gap to 1.750. An
eight-hour shift closed it. Remote native left 1.750 partial jobs vs 0.250
in each pool. These counterfactuals overlap: do not sum them, assign the
residual to one mechanism, or impute review quality, individual paths,
eligibility or within-week portfolio waiting to aggregate models.

### Verification paradox: unchanged bundled adoption

Fresh Study H worlds use the same keyed intake, four authors, four days,
two reviewers (B−A) or four (D−C). Adoption changes access **and** strategy.
Added peers can also participate in automation. Preserve the original
agent verification policy (15 minutes per unit); do not infer an independent
review-effort effect. Physical here uses the same 120 seconds per tile
as the distance experiment; legacy retains one hour per nonempty trip.
Below are **assisted minus manual** paired
means; hours unless counts. Productive implementation excludes transit;
review waiting is summed request time, not occupied capacity.

| B−A | Legacy | Remote | 15 min | Physical |
|---|---:|---:|---:|---:|
| Productive implementation | −68.190 | −71.922 | −71.477 | −71.860 |
| Supervision | 2.583 | 2.546 | 2.550 | 2.563 |
| Ready obligations | 19.625 | 20.125 | 21.000 | 20.375 |
| Author idle | 102.669 | 99.612 | 93.207 | 100.711 |
| Review preparation | 14.817 | 17.119 | 17.630 | 15.113 |
| Inspection | −15.297 | −17.747 | −16.089 | −17.281 |
| Reviewer transit | 7.308 | 0 | 0 | 1.449 |
| Review waiting | 304.542 | 222.068 | 271.423 | 253.411 |
| Testing | 1.756 | 2.729 | 2.501 | 2.386 |
| Introduced defects | 7.750 | 7.500 | 5.750 | 7.500 |
| First discoveries | 1.750 | 3.000 | 2.625 | 2.875 |
| Latent escapes | 1.875 | 2.250 | 1.625 | 2.625 |
| Transitions | 31.000 | 33.750 | 33.500 | 32.625 |
| Submissions | 5.625 | 4.875 | 5.375 | 5.375 |
| Clean merges | −0.875 | 0 | 0.125 | −0.625 |

With two reviewers, mean clean merges (manual → assisted) were 4.375 →
3.500, 4.875 → 4.875, 4.625 → 4.750 and 4.750 → 4.125. The apparent
sign change is **inconclusive**. Relative to legacy the interaction is
+0.875 [−0.250, 1.753] remote, +1.000 [0, 2.250] coordination and
+0.250 [−1.250, 1.375] physical. Across
the five doses the clean-merge effects are 0/0/+0.125/0/−1.625, all
inconclusive. With four reviewers the advantage persists (+2.125, +1.875,
+2.125, +2.000); remote interaction −0.250 [−1.125, 0.625]. No supported
direction reversal. Assisted work consistently generates more review demand,
discoveries and escapes despite less active inspection. Extra waiting is
supported with two reviewers but inconclusive with four. Transit removal
reduces the two-reviewer waiting contrast by 82.474 request-hours, while
the submission advantage shrinks by 0.750. More transitions do not imply
more transit: total legacy travel fell 20.089 → 18.481 h even as reviewer
travel rose. These data show sensitivity of resource use and throughput,
not that transition count mediates clean delivery or that automation
independently improves detection. No inference about real productivity.

Of the 13 requested endpoints (exclude the two supplemental counts for
transitions and submissions), seven changed magnitude in at least one
policy vs legacy at each staffing level. The common five were productive
implementation, author idle, inspection, reviewer transit and testing.
With two reviewers add waiting and first discoveries; with four add ready
obligations and preparation. `changed-magnitude` requires a resolved paired
interaction and resolved component effects at zero tolerance, not a
predefined practical minimum. This does not establish materiality in a
workplace.
