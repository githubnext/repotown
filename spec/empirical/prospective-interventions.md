# The Policy Laboratory · Phase 5

[Play](https://githubnext.github.io/repotown/studies.html#policy-laboratory) ·
[Phase 4](predictive-calibration.md) · [Decision rules](intervention-protocol.json) ·
[Example](pilot-example.json) · [Synthetic evidence](../../public/policy-laboratory.json)
· [Phase 6: sequential experimental design](sequential-research.md)

**Decision: abstain.** Can an engineering group predict the difference a
policy makes, before anyone adopts it? Reproducing a forecast, recovering
a known effect and predicting a real effect are three different tests.
No intervention here has passed the last one.

## TRACE · readiness and confirmation

The audit reads the published Phase 4 assessments, not the best-looking
score. The confirmation fingerprint is `cfe6838cef85bb1b2b14ccbd40b100618d83ff0d836d348efe9cad16be3d2f9f`.
There are **zero supported cells**. Each row below includes product,
upkeep arrivals, effort, resolutions and both outstanding stocks, at
24, 168, 672 and 2,016 hours under both conditional and generated intake.
All are multi-repository enterprises with complete synthetic histories.

| Workload | Enterprises | Cells | Decision |
| --- | ---: | ---: | --- |
| Pooled | 7 | 48 | Abstain |
| Batched | 6 | 48 | Abstain |
| Outside the demand envelope | 1 | 48 | Out of distribution |

There is no empirical transfer cohort. Other archetypes, partial histories,
other metrics and untested horizons are unsupported. Never borrow a pooled
assessment, an oracle demand result or another metric's gate. A prospective
study needs exact generated-demand support in **each** population for the
primary and safety outcomes, adequate power and no declared identification
failure. `confirmatory: true` fails closed. Exploratory runs do not authorize
action. Earlier recipes, generators, forecasts, gates and estimators are unchanged.

The [rules](intervention-protocol.json), SHA-256
`aaa43c4800c298238a0dc5ba8c742539cb3b83d2d3a69c08d1f9c0e19999377c`,
fix the error tolerance, bootstrap count, directional, coverage, rank,
downside and replication requirements. They are a local declaration, not
a third-party timestamp. Seal the protocol and forecast with an independent
custodian **before** deployment. A file digest proves identity, not chronology,
consent, independence, or a valid causal model. Require external review of
at least two independent prospective replications; the tool never certifies
these or issues a deployment recommendation.

## Replay without a deployment

Use Node 26.15.1 for the published seal. From the checkout, after
`npm run build`, use a new private directory. Outputs are exclusive,
owner-only JSON. Do not commit real histories, reports, unit keys or seals.

```sh
mkdir -m 700 private
node scripts/study.mjs pilot audit --out private/audit.json
node scripts/study.mjs pilot catalog --out private/controls.json
node scripts/study.mjs pilot validate --out private/truth.json
node scripts/study.mjs pilot example cluster --out private/spec.json
node scripts/study.mjs pilot plan private/spec.json --out private/review.json
node scripts/study.mjs pilot freeze private/spec.json --out private/frozen.json
./repotown studies pilot evidence private/frozen.json --out private/forecast-evidence.json
node scripts/study.mjs pilot replay private/frozen.json --out private/replay.json
node scripts/study.mjs pilot simulate private/frozen.json maintenance --out private/outcomes.json
node scripts/study.mjs pilot monitor private/frozen.json private/outcomes.json --out private/safety.json
node scripts/study.mjs pilot reveal private/frozen.json private/outcomes.json --out private/report.json
node scripts/study.mjs pilot record private/frozen.json private/outcomes.json --out private/registry.json
node scripts/study.mjs pilot lab private/frozen.json --out private/laboratory.json
node --test test/empirical-pilot.test.mjs
```

The optional `pilot evidence` view reads the sealed registration without
changing it or rerunning the forecast. Each outcome retains its exact
per-stratum Phase 4 forecast assessments and the source's general limitations;
the latter are provenance, not inferred metric-specific causal dependencies.
Missing assessments, an unavailable matching calibration, native scenarios,
and disagreements cannot become supported. Even matching supported forecast
cells are only conditionally supported here: they do not validate an
intervention. Secondary outcomes without sealed assessments remain
inconclusive; `rankingInputs` identifies the primary and safety outcomes
without changing the original ranking. The view reports synthetic scope only
for simulated pilots and makes no stronger scope claim for other pilots.
It does not replace the original sealed forecast or its decision gates.

Open **Studies → The Policy Laboratory** or import `report.json` into the
calibration dashboard. Diagnose the constraint, choose routing and a forecast,
then design a comparison. The exercise records a player commitment, not a
secure blind trial. Reveal the same registered alternatives; reject, revise
the design or retain a hypothesis for another test. The cases are alternative
synthetic worlds for **one** registration, not independent replications.

## ODD · entities, time, observation and exposure

`example DESIGN` expands a v2 policy manifest into units, baseline series and
matched blocks. `origin` is the intervention hour, `period` whole days in
hours, `baseline` and `post` counts of periods. UTC intervals are half open.
`unit` describes the assignment unit. Each `units[]` row has a stable opaque
`id`, predeclared `stratum`, `block`, four lists of opaque exposure keys
(`reviewers`, `runners`, `dependencies`, `communication`), and `before` arrays
keyed by outcome. Select eligible units before randomization; do not select
on future completion, compliance, review, survival or outcomes. Group
repositories sharing a constrained resource or information channel. `plan`
returns connected `isolationGroups`; combine their receipts upstream, rematch
and rerun **before** enrollment. Cross-unit links invalidate identification
even within a block. The portfolio still simulates shared queues within units.
The graph is an exposure model, not an estimated individual spillover effect.

The seeded manifest assigns integer arm indices (0 control) per unit-period.
Keep equal numbers of independent blocks per forecast stratum. Compare
exposed unit-periods within a block, then weight blocks equally. The
primary estimand is the mean change **per period**, not total pilot volume.
`adoption` is anticipated uptake; `adoptionStress` is a fixed sensitivity grid.
`minimumEffect` is in primary natural units, oriented by `direction`.
`power.blockSD` is a pre-pilot SD of an independent block contrast, **not**
individual ticket noise. The two-sided 5% normal approximation gives MDE
`(1.96 + z_power) SD / sqrt(blocks)` for 80% or 90% target power. Account
for clustering, serial correlation, noncompliance and multiple comparisons
when supplying SD or doing separate design-specific planning. The approximation
is not a guarantee for a small wedge. Freeze one primary hypothesis;
other arms, strata and secondary metrics are diagnostics, not multiplicity-
adjusted discoveries. Only safety looks precede the fixed endpoint.

| Design | Comparison and information boundary |
| --- | --- |
| `cluster` | Random permuted complete blocks with concurrent control and one or more policies. |
| `pairs` | Two matched repositories or isolated groups per block, one randomly assigned. Match on baseline information only. |
| `staggered` | Random onset waves plus never-treated control. |
| `wedge` | Random order, all eventually cross; omit fully exposed periods with no controls. |
| `switchback` | Balanced randomized AB/BA sequences. Exclude `washout` periods at each segment start. Reject `carryover > washout` and reported residual exposure. |
| `did` | Observational `start` is a zero-based post-period or `null`. Cohort-time changes from last untreated period versus not-yet or never exposed. No already treated controls or constant-effect regression. |
| `synthetic` | `start: null` donors carry frozen nonnegative `weight` summing to one per block. Compare levels, not a post-selected fit. |

Staggered and wedge estimates also difference from the last untreated
period. Require stable composition, no anticipation and parallel untreated
trends for DiD; require unaffected donors and a stable untreated relationship
for synthetic controls. In either observational design, actual uptake must
be zero before onset and in never-treated donors, and positive throughout
each treated period. Withhold the ATT on mismatch; never drop a crossover
or refit the donor pool. A lead RMS or donor pre-fit RMS above `preFitLimit`
withholds estimates. Passing does not establish identification. Treat
observational ATT as conditional. Declare unresolved threats in `risks`;
do not assume software can infer hidden confounding. Randomized ITT retains
non-adopters. Only binary sustained uptake in parallel randomized groups,
explicit `exclusion: true`, `monotonicity: true` and a strong bootstrap
first stage permit the separate Wald complier contrast. Never regress
directly on realized adoption to claim causality.

## ODD+D · authority and mechanisms

The manifest is not GH-AW YAML. Use `catalog` for accepted fields. All
arms include `id`, `mechanism` and `policy`; all share the same model.
These are proposed changes, not permissions. `constraints.allowedPolicies`,
`minimumApprovals`, `maxConcurrency` and `authority` are declarations for
review. A workflow author needs `workflow-write`; rule changes also need
`rules-admin`. The owner must verify inherited organization and enterprise
restrictions, target installation, model availability, budgets, safe outputs
and approval protections. No manifest bypasses GitHub checks or provisions
runners. CAO concurrency is a campaign limit, not an enterprise reservation.

* `portfolio`: `routing` is a fraction of future arrivals eligible for
  installed automation. `approvals` is a human gate. `current`, `local`
  (adopt), `shared`, `delegate`, `capacity`, `consolidate` and `retire`
  use existing weekly automation decisions, maintenance backlog, review,
  runner and publication paths. Installation is not instantaneous success.
  Shared policies need `organization-install`; increasing upkeep capacity
  needs `staff-allocation`. Only binary routing and approval rules can change
  mid-run; do not switch lifecycle policies with persistent obligations.
* `cao`: `human`, `local`, `random`, `round-robin`, `evidence`, `capacity`
  select the existing Repo Assist campaign. Specify `every` (hours),
  `dispatches`, `concurrency`, `outstanding` and `reviewers`. Require
  `organization-install` and `staff-allocation` for changes to reviewer count.
  Example measures: `value`, `merges`, `accepted`, `cappedHours`, `reviewHours`,
  `credits`, `runnerHours`, `reviewQueue`, `principal`, `interruptions`,
  `fatigueHours`, `incidents`, `changesRequested`.
* `decomposition`: compare e.g. `deadline-module` to `deadline-routed`
  (`approved-model`), `deadline-finisher` or `deadline-expertise` at 72 hours,
  or compute-budget arms at 120 hours. Use native `value`, `cappedLead`,
  `rework`, `tokenCost`, `reviewSeconds`, `interruptions`. `recovery-policy`:
  compare e.g. `normal-4-fail-fast` to `normal-4-backoff` or `normal-4-adaptive`
  at 120 hours; inspect `clean`, `retries`, `unresolved` and `execution`.
  Keep workload and pool fixed. Both are single-period experiments.

CAO and extension models are **parallel exploratory scenario benchmarks**.
Their workload is not an ABC-calibrated enterprise replay. A private history
can document applicability but cannot turn native task draws into transported
causal evidence. Use model-specific measurements, not interchangeable units.

For the portfolio, two prefix reconstructions, two stratified ABC-SMC
parameter draws, lifecycle and hazard structures, two resampled external
intakes, two execution streams and usual/high maintenance pressure are
crossed within each population. Execution seeds, intake and calendars are
paired across policies. Simulate exposure schedules, not realized post-pilot
behavior. Compare the same eligible unit-periods and donor weights as in
the analysis. A switchback control retains its own pre-crossover queue;
any simulated post-washout difference from never-treated service is a
forecast warning, not evidence of observed contamination. A policy's
expected ITT mixes full adoption and control under
independent all-or-none uptake. This is a sensitivity assumption, not
partial interference modeling. Preserve the full-adoption levels too.
Report central 90% intervals at planned uptake and usual burden. Stress
rankings weight grid draws equally; assess expected regret against the
best arm per draw, worst conditional mean, bottom-decile mean, regression
and safety risk. Pareto objectives are expected gain, lower-tail gain,
violation probability and regret. A tie counts toward each best share.
No policy is installed. Finite draws and prior sensitivity limit precision.

## Authorized prospective collection

1. Start with a private specification, `authorized: true`, `evidence:
   "prospective"` (or `"retrospective"` for observational studies). Replace
   all illustrative declarations. Use the same private `REPOTOWN_STUDY_KEY`
   for all exports. Obtain external human authorization first.
2. Run `pilot baseline spec.json baseline-rows.json --out prepared.json`,
   then `pilot plan prepared.json --out review.json` (prefix commands with
   `node scripts/study.mjs`). Supply an array of `{unit, authorized: true,
   measured: true, classified: true, batches, measuredValues}`. `unit` is
   the identity and exposure metadata above; baseline outcomes are derived.
   Use the [receipt contract](reconstructed-enterprise.md) for GitHub issues,
   Actions jobs/runs, authorized UAS recordings, CAO attempts and dated
   enterprise events. Require complete spans per repository for arrivals,
   completions, abandonment, work, approval, reopening, automation, finish
   and changes. Include recovery coverage for portfolio product and
   obligation flows. Resolve conflicts and audit missingness first.
3. Use `pilot freeze prepared.json --history histories.json --out frozen.json`.
   Supply Phase 4 `cohorts`, one representative per stratum with `stratum`,
   `authorized`, `classified` and `measured`, `end` and sole origin at the
   intervention, at least four weeks of history, no later events, revisions
   or coverage. Older receipts can initialize state but do not contribute
   to daily means before the history start. Include no treatment-dependent future intake. The freeze
   retains state, fits, assumptions, assignments, comparisons and applicability.
   Verify `pilot replay frozen.json --history histories.json --out replay.json`
   on the same source and Node. Externally register its fingerprint before
   assignment takes effect. Only the authorized human may enroll or deploy.
4. Provide `{fingerprint, registration: {fingerprint, at, receipt}, flags,
   links, rows}` for monitoring and reveal. `receipt` identifies the independent
   registration; `at` is its UTC hour. `flags` records threats discovered
   during follow-up, including concurrent changes; `links` records newly
   observed `{from,to,channel}` across frozen unit IDs. A row uses the same
   fields as baseline but replaces `unit` with `id`, `known` (exclusive
   observation cutoff) and `adoption` (observed per-period fractions of
   assigned policy use, including control crossover). Audit against eligible
   work and dispatch logs; an attempt is not proof of compliance.
   Use complete equal-length prefixes for `monitor` and every period for
   `reveal`. Stop for review and human rollback at any absolute safety maximum
   breach. Never impute missing outcomes after a stop.
5. For `portfolio`, `product` counts completed product items, `effort` maintenance work slots,
   `security` resolved security obligations, `failed` failed/timed-out jobs,
   `reviews` approvals, `workload` human work slots and `automated` automation
   events. `arrivals`, `resolved`, `throughput`, `rework` follow Phase 4.
   Project stock continuously through period cuts, counting a terminal
   first transition against work already open at the boundary. Unknown
   labor classifications, job conclusions and security categories cannot
   establish a zero for the affected measures. Other portfolio outcomes and
   **all native outcomes** require finite period arrays in `measuredValues` with
   matching definitions (e.g. finished runner hours, scenario value, debt
   minutes, directly measured review time and interruptions). Decomposition
   `rework` is repair seconds, not reopenings; CAO `failed` counts campaign
   failures, not Actions jobs. Never turn
   missing costs into zero, session length into labor, or synthetic ten-unit
   product value into money. Measures absent from an adapter are not forecast.
6. Record a new registry file. Pass `--registry previous.json` to all later
   freezes, replays and records. The chain links specification, forecast,
   model, calibration, design, outcome digest, estimates, discrepancies,
   scope and replication candidates. Reveal and record both check the original
   empirical exports against the frozen repositories and observation clocks.
   The registry hashes the submitted evidence, not a replacement table of
   derived counts. Keep the actual sealed files with
   the registry. Reused units or repositories fail in the supplied chain.
   Use stable opaque IDs and a consistent key; the offline tool cannot detect
   omitted studies or renamed identities. Use completed discrepancies only
   for later development, rerun the gate and reserve fresh confirmation groups.

## TRACE · what failed

Node 26.15.1 replayed the synthetic registration
`79bd146d78aace5fd7a26b728abfbe40f3158e4cf771ccac642774d6f3a7841f`.
Two independent-of-runtime reference processes use additive effects or
capacity-limited service with persistent shocks. They cover only the manual
control and fully routed `current` policy with one or two required approvals.
The two-approval fixture uses a quarter dose for queue service and a fixed
one-unit additive benefit, regardless of arm order. Of 160 design/scenario
checks, 108 recovered the known effect within 0.5 (largest absolute miss
0.228, rounded up). The other 52 withheld estimation for interference,
reported concurrent changes, selection, carryover, bad pre-fit or mismatched
observational exposure. Several failures require audited disclosures; these are not tests
for arbitrary unobserved bias. This is a small implementation challenge,
not a Monte Carlo coverage study.

For **Route** versus manual, the simulator forecast **+0.219** daily
deliveries (90% interval −0.429 to +1.10). The independent queue challenge
estimated −1.772 under maintenance reversal, −3.058 under review contention,
−0.058 under heterogeneity and +3.942 under benefit. The runner spillover
case was unidentified. Stratified resampling of whole blocks preserves
cross-policy covariance. Report a 95% empirical interval, signed point bias,
bootstrap-averaged absolute error, probability of the forecast sign and
mass inside the frozen interval, and rank agreement and regret versus
retaining control or extrapolating pre-period trend differences. These
probabilities are diagnostics, not frequentist coverage across future trials.
The maintenance case missed even the zero-effect baseline (1.99 vs 1.77
absolute error). No robust winner. **Do not use this result for staffing,
workflow, reliability or security decisions.**

### Scientific basis

[Rubin (1974)](https://doi.org/10.1037/h0037350) on potential outcomes;
[Hudgens & Halloran (2008)](https://doi.org/10.1198/016214508000000292)
on interference; [Callaway & Sant'Anna (2021)](https://doi.org/10.1016/j.jeconom.2020.12.001)
on group-time effects; [Abadie (2021)](https://doi.org/10.1257/jel.20191450)
on donor feasibility; [Athey & Imbens (2016)](https://doi.org/10.1073/pnas.1510489113)
on honest heterogeneity (here strata are predeclared, not learned trees);
[Hemming et al. (2015)](https://doi.org/10.1136/bmj.h391) on stepped wedges.
