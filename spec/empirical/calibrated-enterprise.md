# The Calibrated Enterprise · ODD and TRACE v2

[Research specification](enterprise-calibration.md) · [Recipe](../../public/cracktro/studies/calibrated-enterprise.json) ·
[Worker](../../public/cracktro/studies/calibrated-enterprise.js) ·
[Replay](https://githubnext.github.io/repotown/cracktro/#com-calibrated-enterprise) ·
[Dashboard](https://githubnext.github.io/repotown/studies.html#calibration) ·
[Required PR approvals](#required-pr-approvals--review-gates-v1-protocol)

## Overview

For dated object revisions, as-of snapshots and continuation rather than
an empty portfolio, see [Phase 2: The Reconstructed Enterprise](reconstructed-enterprise.md).
Its local receipt store is not a v1 aggregate or a substitute for this study's holdouts.
The [Phase 3 protocol](reconstructed-enterprise.md#phase-3--prospective-protocol-before-reveal)
uses a separate objective vocabulary for continuation training. It leaves
these validation-only patterns, benchmark and posterior unchanged.

**Purpose and patterns.** Does matching daily throughput, queue wait and completed
job duration identify the response to a change in **owned** runner capacity?
An observationally equivalent pair with different effects refutes unique
identification. An empty screen is evidence against this design, not proof
of simulator impossibility. No real enterprise outcomes are assumed.

**Entities, state and scales.** Four repository teams (platform, API, web,
mobile), twelve people, a routine workflow, migration dependencies and an
incident share one organization's Actions pool. One portfolio slot is one
hour. People work staggered eight-of-twelve-hour shifts. Owned and borrowed
slots are interchangeable before the intervention. All rates and budgets
are pedagogical, not GitHub defaults.

**Processes and scheduling.** The [existing coordinator](../../src/engine/portfolio.js)
admits demand, schedules work and runner leases, collects non-author
approvals and commits deliveries. A successful change can still wait for
review. An unmet dependency or failed workflow can leave work unfinished.
Routine tasks arrive every day. The initial migration and incident are
not repeated. Open tasks, dependencies, credits, calendars and queues carry
across midnight. There is no drain. At hour 168 change owned capacity to five, retaining
borrowed capacity, or leave the pool untouched. The interactive illustration
compares three example configurations on the same demand (seed 7, hour 192);
it is not a posterior sample.

## Design concepts

**Decisions and emergence.** [Coordination Tax](coordination-tax.md) draws
work independently of service decisions. Local reviewers and authors choose
eligible work by priority; queueing and completion are outcomes. The
synthetic data generator schedules two extra maintenance tasks per day consuming
real effort. The fitted family omits this mechanism. Detection uses the
observable work category, never hidden task state. Determine whether changing
a resource is justified across alternative configurations, not just the
best fit. No policy is automatically installed.

## Details

**Initialization.** Start empty at hour zero. Use four independently seeded
weeks, each [0,168), outside mobile for fitting and screening. Protect that
team's outcomes, the next 24 hours and independent intervention replicates.
The seven days in a week are **not** seven independent simulations. Shared capacity means
team transfer is not independent enterprise replication. Pair policies
within enterprise seed. Missing event and actor identities are sampled
separately and timestamps binned equally in both streams.

**Inputs.** The recipe freezes uniform discrete priors for service duration
(1–4 hours), owned (1–4) and borrowed (0–2) slots, observation and
structural variances, and ABC scales. Calibration and all simulations use
seed-addressed streams. A historical log contains observations, not a
configuration or a replayable simulator checkpoint.

**Submodels.** [Portfolio adapter](../../public/cracktro/studies/calibrated-enterprise-model.js),
[observation and process registry](../../scripts/empirical/telemetry.mjs),
[inference](../../scripts/empirical/inference.mjs). Use two replicated
simulations per proposal, six Morris trajectories, two randomized Latin
hypercube waves (48, 32), then up to 600 ABC proposals across three
populations of 24. Reject missing support. Match absolute mean differences
against the square root of the sum of declared variances and between-run
sample variance, cutoff three. Use the maximum of per-pattern scaled
Wasserstein distances for ABC; retain the component evidence. No emulator
is required. Do not widen thresholds after seeing the results.

## Reproduce offline

Use Node 26.15.1 or later. From a source checkout, run `npm ci` and
`npm run build` first. No enterprise credentials or network access are
needed by the study. Keep private inputs, artifacts and checkpoints outside
the repository and outside any served directory.

```sh
out=$(mktemp -d)
node scripts/study.mjs run calibrated-enterprise
node scripts/study.mjs calibrate calibrated-enterprise --out "$out/fit.json" --checkpoint "$out/abc.json"
node scripts/study.mjs calibrate calibrated-enterprise --aggregate --out "$out/report.json"
node scripts/study.mjs calibrate calibrated-enterprise --sbc 200 --jobs 8 --aggregate --out "$out/recovery.json"
./repotown studies calibrate calibrated-enterprise --sbc 200 --misspecified --jobs 8 --aggregate --out "$out/misspecified.json"
node scripts/study.mjs calibrate weekly-rollout --out "$out/frozen.json"
node scripts/study.mjs calibrate weekly-rollout --score "$out/frozen.json" --aggregate --out "$out/rollout.json"
node scripts/study.mjs calibrate calibrated-enterprise --forecast --out "$out/forecast.json"
node scripts/study.mjs forecast "$out/forecast.json" --jobs 2
node scripts/study.mjs calibrate calibrated-enterprise --grower
node scripts/study.mjs calibrate benchmark
```

`run` replays the three illustrative arms, not the inference. `calibrate`
writes JSON to stdout unless given `--out`. Load only the `--aggregate`
report in **Studies → Inspect enterprise calibration**. This projection
omits actor, object, cluster and file names, raw events, seeds and particles.
It is not a formal privacy guarantee: review small cells before sharing.
The committed [weekly example](../../public/calibration-example.json),
[recovery study](../../public/calibration-recovery.json) and
[weekly rollout](../../public/calibration-rollout.json) are the outputs of
the three aggregate commands above. **Show recovery study** switches to the
known-truth experiment. **Show weekly rollout** compares two fitting windows
on new interventions. **Show PR reviews** (or `studies.html#calibration-reviews`)
compares [one, two and three required approvals](../../public/calibration-reviews.json)
on local and shared rosters. **Restore example** returns to the separate fit
with omitted upkeep. Never replace these files with local data. Use
`--grower` for the narrower development inventory.

`weekly-rollout` is a two-stage, synthetic-only study. Run the first command
without `--score` and record the resulting `fingerprint` independently
before running the second. The file contains the fits and matched forecasts,
not the rollout outcomes. Scoring checks the digest, source revision, Node
version and workload addresses before generating the independent pairs.
This detects accidental changes, not deliberate refitting and recomputation
of the digest. Omit `--aggregate` when scoring to retain the observed weekly
series for each arm and block. Keep the forecast file alongside the results.

The full report includes the input digest, observation provenance, ODD and
design, code digest, training and confirmation fingerprints, per-wave draws
and exclusions, ABC populations and seeds, predictive samples, scorecards
and limitations. Keep the original inputs to reproduce it. `--resume` with
the same `--checkpoint` verifies the checkpoint digest, design, simulator
revision, training data and target. Checkpoints are written at completed
populations and every 32 proposals within a population. Interrupting the
process can lose work since the last write, not change the seed stream.
The library also accepts an `AbortSignal`.

To distribute the next ABC batch, run `--shard 0/2 --out "$out/a.json"`
and `--shard 1/2 --out "$out/b.json"` on the same inputs and starting
checkpoint (or neither). Pass `--reuse "$out/b.json" --reuse "$out/a.json"`
to the coordinator. Only proposals guaranteed to be consumed before the
next acceptance barrier are distributed. Each worker repeats screening;
the coordinator recomputes proposal densities and scores, fills missing
indices locally and continues in serial order. Shards are private, trusted
simulation outputs. `--sbc N` instead repeats prior draws, simulation,
screening and inference with randomized tie ranks. This synthetic-only
command never constructs the reference holdouts. It accepts 1–1,000 trials
and 1–32 `--jobs` (default one). Trial indices, not worker count, determine
seeds and reduction order. Omit `--aggregate` to retain trial-level truths,
seeds, attempts, scores and ranks. The default v1 output shape and work are
unchanged. Add `--misspecified` to run a second paired panel at the same prior
truths and seeds, generating daily upkeep tasks while fitting the original
model without upkeep. This opt-in report also marks a same-total
owned/borrowed split unsupported when paired pre-intervention simulations
produce identical calibration observables. The control tests whether
calibration reports changed recovery under a known omitted mechanism; it
does not validate external behavior. Report failed trials alongside ranks;
a few runs do not establish uniform ranks or calibration.

## Local study contract v1

Replace `calibrated-enterprise` with a local JSON file. For a complete
input example, including independent block IDs and the rollout, use
`reference()` from `scripts/empirical/enterprise.mjs`. This shorter example
fits only job service times from an aggregate observation:

```json
{
  "version": 1,
  "design": {
    "version": 1, "odd": "calibrated-enterprise/2", "seed": 1729,
    "boundary": {"mode":"generative","exogenous":["arrive"],"endogenous":["work","ci","approve","complete"]},
    "lens": {"resolution":1,"sample":1,"identity":1},
    "parameters": {"service":{"scope":"repository","distribution":"choice","values":[1,2,3,4],"initial":1}},
    "fixed": {"base":2,"borrowed":1},
    "observables": {"execution":{"scale":0.25,"observation":0.01,"structural":0.01}},
    "cutoff":3,"waves":[24,16],"trajectories":4,"replicates":2,
    "particles":12,"generations":2,"budget":150,"tolerance":2
  },
  "calibration": [{
    "version":1,"source":"aggregate","start":0,"end":168,"coverage":["finish"],
    "lens":{"resolution":1,"sample":1,"identity":1},
    "fingerprint":{"execution":[2,2,2,2]}
  }]
}
```

For raw logs, replace `lens` and `fingerprint` **on each log** with
`events` and optional `availability` rows (`resource`, `from`, `to`,
`capacity`). Keep the design lens. An example event:

```json
{"id":"e7","at":7,"type":"finish","enterprise":"e","organization":"studio",
 "team":"team-api","repo":"api","actor":"p1","duration":2,
 "objects":[{"kind":"issue","id":"i1"},{"kind":"pull","id":"p3"},
            {"kind":"job","id":"j4"},{"kind":"actor","id":"p1"}]}
```

**Failure controls.** In the aggregate example, all fitted particles have
two-hour service. Replacing `execution` with `[]` gives `unsupported`:
there is nothing to estimate. Replacing it with `[42]` gives `empty`:
all 24 first-wave draws are excluded on execution, with no posterior.
Inspect `failure`, `history.waves[].results[].evidence` and `inventory`
in the full artifact. Check units, censoring and population mapping before
proposing a missing mechanism. A `budget exhausted` run is different
again: it lacks a complete final population, not evidence that the
plausible region is empty.

Use unique, opaque event IDs and stable object IDs within each window.
Ties preserve input order. Time is in hours, windows half open. `coverage`
lists recorded types, not just types that happened. `sample` and `identity`
are retention probabilities; `omit` removes channels. The same lens applies
once to each stream. Aggregates require the matching lens, numeric arrays
and support for their declared patterns. Missing support is not a zero.
See the [registry](../../scripts/empirical/telemetry.mjs) for object kinds,
accepted fields, roles and estimators. For example, `start.queue` is wait
time, `finish.duration` is elapsed service and `complete` counts a delivery.
Conditional curves use observed fields only: absent decision records do
not imply a zero automation acceptance rate. Simultaneous CI activity is
a load proxy, not a direct measurement of unmet demand.

The portfolio adapter requires **at least 168 consecutive hours per fit
window** from hour zero, or after the initialization prefix for `conditional`.
Multiple shorter windows cannot be pooled to reach the minimum. Use a
longer `end` for longer series. `dailyThroughput` counts deliveries in each
complete 24-hour bin anchored at the fit origin, including zeros. Omit a
partial final day from this pattern only. The lens resolution must divide
24; aggregate counts must be nonnegative integers, one per complete day.
`throughput` remains the total over the whole window. `historical`
reconstructs last observed states without fitting or a duration minimum.
`conditional` takes one event stream and an integer `boundary.origin`
aligned to the lens. Carry open issue IDs forward once,
then admit only observed arrivals; never fit arrival counts. Map `repo` to
`platform`, `api`, `web` or `mobile`. Remaining effort and assignments are
not observed: restart carried tasks at the origin with assumed two-hour
effort, round-robin authors and no inferred dependency graph. This is not
an exact restoration of partly executed work. `generative` draws demand
and schedules actions internally; only this mode exports forecasts. The
export is a new run from empty at fixed horizons 168 and 192, not a
continuation of the observed queue.

The generic prior registry accepts `uniform`, `logUniform` and weighted
`choice`, optimizer constraints, and conditional choice weights keyed by
an earlier `parent`. Scope is enterprise, organization, team or repository.
The portfolio uses discrete choices for owned and borrowed slots, service
hours, `shift`, `approvals`, `automate`, `staff` and NPC `strategy`.
Override a specific team or repository with e.g. `shiftWeb`, `serviceApi`
or `approvalsPlatform`; a child prior can depend on the pooled value.
Use `fixed` for known inputs. Intervention settings are never fitted.

Optional `holdouts` entries contain `role`, `log`, and `groupId` for the
shared independent block. `future` starts at or after the training cutoff;
the built-in validation panel supports up to four days beyond it. `team` and
`repository` use `population` matching the one-to-one portfolio mapping
and a predeclared `design.excludeTeam`, e.g. `team-mobile`. For `enterprise`
and `regime`, supply disjoint labels on every row and map the workload
to the same simulated portfolio scale. Use `--used previous-fit.json` to
protect exact calibration and confirmation fingerprints across fits. Reused
or duplicate holdout fingerprints are recorded in the partition plan; all
collided holdout copies are excluded from scoring. Colliding intervention
evidence is also invalidated. Reusing previously used data as calibration
still aborts.

For an explicit partial-overlap check, set
`design.eventIdentity` to `"source-event-id-v1"` and provide a nonempty
`provenanceNamespace` on every raw calibration/holdout log and the
intervention object. Each event `id` and intervention-unit `id` must be
stable and unique within that namespace. Preserve the namespace when the
same source is split or represented in another partition; give independent
seeded scenarios distinct namespaces even when their generated rows repeat.
The partition plan and full fit artifact retain only hashes of
`provenanceNamespace` plus record ID and whole event sets, not raw namespaces
or event rows. Opted-in `--used` runs require a prior artifact with the same
identity contract and stored provenance hashes; default exact-set matching
also remains available when a later fit omits the opt-in.

Opted-in plans also store `lineageIntegrity` (version 1), recording list
counts and a checksum over both fingerprint lists and the identity contract.
Reading an opted-in `--used` artifact rejects missing, empty, malformed or
duplicate fingerprint lists, missing integrity metadata and partial list
truncation inconsistent with that metadata, even when the next fit uses
default exact-set matching. Older opted-in artifacts without this metadata
must be regenerated from their original inputs; do not repair them by
guessing missing history. Default non-opted-in artifacts and outputs are
unchanged.

This is a declared lineage contract, not independently verified provenance
or access control. The checksum detects inconsistent artifacts, but is not
a signature: a caller can rewrite both lists and their checksum, or omit
history before creating an artifact. Such consistent truncation/forgery
cannot be detected or authenticated by this path. Preserve full artifacts
and establish their trusted origin outside the calibration tool; this guard
is not tamper-proof holdout protection.
The existing `source` label is not a unique identity.
Without opt-in IDs/namespaces, only exact whole-partition matching is
available; do not claim independent evidence from that check. Changed or
misassigned IDs/namespaces and exploratory scenario access outside this
calibration path remain undetected. Freeze those choices and log independent
access before fitting.

## TRACE: estimation and interpretation

The wave designs mix a full-prior draw (25%) with local perturbation around
a weighted survivor (75%). Work in latent prior quantiles with clipped
continuous boxes; for categorical axes, independently refresh from the prior
with probability 25% or redraw inside the parent's category interval.
Weight by reciprocal proposal density; the prior is uniform in these
coordinates subject to declared constraints. Neither history matching nor
the previous ABC tolerance truncates the next target. Weighted prior-volume
estimates are noisy, not nested confidence bounds. Optional library
surrogates need a separate accuracy panel and a predeclared RMSE limit;
they only reweight proposal centers. All exclusions use the actual simulator.

The first ABC population uses the declared tolerance. Later tolerances use
the weighted median discrepancy capped at 95% of the previous tolerance;
stop at zero. Inspect per-pattern errors, marginal changes, effective size
and number of distinct configurations. Completion is **not** convergence.
No posterior is promoted after an empty wave or exhausted budget. A missing
path means finite support; only an event outside the declared simulator
alphabet establishes structural incompatibility here. Noise floors compare
pairs of empirical windows, not independently resampled events.

Predictive checks compare the initial design against fresh simulations of
the weighted mixture. The reference scores sixteen six-hour future windows
and 28 held-team days across four blocks. Interpret the two roles separately:
they count deliveries over different durations. Only the expanding-window
baselines consume previously completed holdout periods; the simulator is
frozen. Compare against default scheduling, persistence, matched time-of-day
bootstrap, a constant mean and a backlog-plus-intake estimate capped by
empirical throughput. Scale three-team training totals to the target team
count. Brier scores concern at least three deliveries; coverage and width
use central 90% intervals. Bootstrap paired CRPS differences by block.

The optional `intervention` uses equally spaced unit series, `origin`,
`period`, `kind`, `outcome`, `design`, explicit `risks` and `units`. Each
unit declares `id`, `block`, zero-based first treated period `exposure`
(null for controls), `adoption`, `values` and optional `stratum`. For
`synthetic` controls, freeze donor `weight`s before treatment. The
[estimators](../../scripts/empirical/interventions.mjs) document assumptions
and limitations for randomized, staggered, event-time, interrupted-trend
and synthetic-control contrasts. Nonempty risk lists or a single block
make conclusions inconclusive. Missing comparison support is unsupported.
The inline `calibrate` comparison predicts deliveries over the **first day
following the fit** for
`runners` (`increaseTo`) or `review`/`merge` (`requireReviews`, organization
minimum). Use `origin: 0`, `period: 24` and one value for each pre-treatment
day plus one post-treatment day. Exposure is at the training cutoff, which
must be a whole number of days. The reference changes capacity at hour 168
and scores [168,192).

### Freeze a local policy forecast before disclosing outcomes

Use `intervene` for an independent comparison. Prespecify the study,
unit mapping, estimand, risks and cutoff **before** fitting. Use the
training-only aggregate example above as `training.json`, or substitute
your own generative study with no `holdouts` or `intervention`. Do not use
the reference `fit.json`: it already includes protected outcomes. The two
commands below write new private files and never overwrite an existing one.

```sh
node scripts/study.mjs calibrate training.json --out "$out/training-fit.json"
node scripts/study.mjs intervene "$out/training-fit.json" plan.json --out "$out/policy.json"
```

Example `plan.json` (illustrative counts, not enterprise evidence):

```json
{
  "version":1, "kind":"runners", "increaseTo":5, "design":"randomized",
  "outcome":"deliveries", "origin":0, "period":24, "postDays":2,
  "risks":{"sharedInfrastructure":[],"spillovers":[],"anticipation":[],"concurrentChanges":[],"confounders":[]},
  "units":[
    {"id":"a","block":1,"exposure":7,"adoption":1,"values":[3,4,2,3,0,2,5]},
    {"id":"b","block":1,"exposure":null,"adoption":0,"values":[2,4,4,5,0,1,4]},
    {"id":"c","block":2,"exposure":7,"adoption":1,"values":[5,2,5,2,1,0,3]},
    {"id":"d","block":2,"exposure":null,"adoption":0,"values":[4,2,6,1,3,0,2]}
  ]
}
```

Use opaque unit IDs, one block ID type and **only** pre-period counts,
one per complete day from hour zero. Each unit must represent a comparable
portfolio, not a team sharing a queue with another arm. Model simultaneous
full adoption at the cutoff, with 1–28 prespecified post days. The boundary
is generated routine intake and endogenous scheduling in both arms, plus
the same planned dependency intake in both arms for `dependencies`.

| `kind` | Contrast applied at the cutoff |
| --- | --- |
| `runners` | Set owned slots to `increaseTo`; keep borrowed slots. |
| `review` or `merge` | Set the organization approval minimum to `requireReviews`. This is a merge gate, not a merge queue model. |
| `agents` | Start a shared Copilot workflow for new routine tasks. Set `design.fixed.automate` to `false` in the training input. |
| `centralization` | Replace shared routing of new routine tasks with one workflow and one write-scoped app per repository. Start with `automate: true`. |
| `dependencies` | Add `updates`, e.g. `[{"repo":"api","hour":4,"effort":2}]`. Both arms receive these tasks at hours relative to rollout; only treatment routes them to the update workflow. |

The automation contrasts use the portfolio's app slots, sampled run costs,
failure model, shared credit budget and ordinary approval/CI rules. They
model routing, not code quality, package discovery or human acceptance.
There is no reset at rollout. Each of 32 weighted, stratified draws must
match on the pre-period trace and future arrivals **before** sampling.
The primary outcome is one of `deliveries` (`complete`), `runnerHours`
(`ci`), `failures` (`failed`) or `automated` (`automate`, routed rather
than completed). Supply counts under the same lens as the simulated events.
An omitted channel cannot be the endpoint.

Record `policy.json`'s `fingerprint` independently before opening the
post-period data. Only then create `outcomes.json`, replacing the placeholder:

```json
{"version":1,"fingerprint":"COPY_FROZEN_FINGERPRINT","rows":[
  {"id":"a","values":[6,7]},{"id":"b","values":[4,5]},
  {"id":"c","values":[5,9]},{"id":"d","values":[5,5]}
]}
```

```sh
node scripts/study.mjs intervene --score "$out/policy.json" outcomes.json --out "$out/score.json"
```

Scoring checks the plan, Node and adapter fingerprints, matches every
unit exactly once, and never reruns the simulator or refits a model.
Compare the mean **daily** effect, its sign and both arm levels (randomized
designs). Top-level `dynamics` weights exposed blocks equally and resamples
whole blocks; `observed.dynamics` describes the empirical unit-level
contrasts. Daily intervals are pointwise, not simultaneous. Secondary
predicted changes and empirical subgroup summaries are not independently
validated effects. For staggered dates or partial uptake, use the general
`estimate`/`compareEffects` functions with an independently matched forecast
instead of treating this simultaneous scenario as the rollout. Keep both
files local: they contain study metadata or unit-level diagnostics. Digests
detect changes, not prior access to outcomes or deliberate re-registration.

### Reference findings and limits

The [one-day v1 example](https://github.com/githubnext/repotown/blob/7cdd20c8803aa8e8ea2f80b1f459eef4379bf4ed/public/calibration-example.json)
is superseded, not pooled with these weekly results. On seed 1729, 12/48
and 23/32 proposals survived screening. The last 24 particles put all
sampled service-time mass at two hours but retain eight configurations
(effective size 13.24). Only 14.8% of the weight is on the true owned
count and 12.1% on the true borrowed count. Five ownership pairs match
the entire pre-intervention event stream on 100 exploratory paired workloads.
Available capacity differs by up to 48 runner hours on day eight, but **no
pair differed in deliveries** on this panel. Ownership is not identified;
an effect on delivery from changing the split was not demonstrated.

Adding the omitted upkeep tasks on 12 fresh paired weeks reduces
absolute upkeep error by 26.42 hours after a 0.5-hour complexity penalty.
The change in absolute weekly delivery error is negative (95% interval −9 to −2).
The policy search uses separate common scenarios and charges half a
delivery per provisioned slot. On the same 12 posterior workloads,
setting owned capacity to two, three or four scored 7, 6.5 or 6 on
average. Every paired difference was exactly the price difference:
the preference came from the assumed cost, not better delivery.
It is an illustrative utility, not a recommendation.
The uncertainty panel separates parameter draws, demand,
measurement and interaction. The scheduler is deterministic conditional on
the draw; this study does not identify separate intrinsic decision noise.

**Predictive superiority was not demonstrated.** On the held-out team,
posterior CRPS was 0.658 versus 0.670 for the default town (default minus
posterior 95% block interval −0.036 to 0.060). On future windows the
posterior was worse: 0.891 versus 0.857 (−0.060 to −0.003). The combined
scores were 0.743 versus 0.738 (−0.041 to 0.031), with Brier scores of
0.261 versus 0.245. All 32 posterior contrasts predicted zero additional
deliveries on day eight. Eight independent synthetic rollout pairs gave
+0.25 (95% block interval 0 to 0.5). The model missed nonzero responses.
An interval for the mean and a predictive range for individual contrasts
answer different questions. Small panels and shared infrastructure limit
generalization. Neither this synthetic recovery nor the unchanged historical
public benchmark validates causal effects in a real enterprise.

### Independent recovery protocol · weekly panel 1

The one-day proposal is superseded **before running the panel** by a
minimum of seven consecutive days per training window. Use 200 prior draws from
the reference recipe, addressed by `seedFor(1729, "sbc-panel-v1", i)` for
`i` from 0 through 199. Each draw generates four independent 168-hour
workloads, excluding mobile through the same observation lens as the fit.
Generate daily routine tasks independently but never restart the scheduler
or clear the backlog at midnight. Fit the distribution of daily deliveries
in each week, retaining the original daily scale and variance settings.
Pool job durations and queue waits over the entire week.
Use the fitted family on **both** sides (no omitted upkeep), the original
two simulator replicates per proposal, waves, tolerances, 24 particles and
600-proposal budget. Never read the original team's outcomes, future
windows or rollout. Do not replace failed trials or tune on this panel.

Evaluate service hours, owned runners, borrowed runners and their **total**.
Compare the weighted ABC distribution against the exact 48-point prior.
Also evaluate one prespecified variance reduction for the two ownership
marginals: keep each fitted mass on (total, service) but distribute it over
the feasible splits in proportion to their prior probabilities. This is
justified only because the pre-change scheduler sees the sum, never its
decomposition. It must preserve the distribution of total and service,
not assume that ownership is known. Do not apply it to protected forecasts.

Report the mass on the truth, inclusive central 90% interval coverage
and width, and CRPS in native units. Report paired mean CRPS reductions
with descriptive 95% percentile bootstrap intervals over whole completed
trials (1,000 draws); positive favors the fitted or split-averaged method.
Report failures by reason and true capacity. All metrics on successful
fits are conditional on completion, not a correction for selective failure.

For a rank diagnostic, independently resample 24 times with replacement
from each weighted population and break ties uniformly, including the
truth. Compare the empirical CDF on ranks 0–24 to the discrete uniform
CDF. Use a simultaneous 95% Dvoretzky–Kiefer–Wolfowitz band with Bonferroni
correction for six marginal comparisons (four raw, two split-averaged).
A deviation can reflect ABC tolerance, finite particles or the simulator
replication design. No detected deviation does not establish calibration;
any incomplete fits preclude an unconditional conclusion. This checks
inference under a known model, not external or causal validity.

For the separate misspecification study, seed fresh training and team/future
blocks with `seedFor(1729, "week", i)` for `i` from 0 through 3. Use eight
new independent rollout pairs (`"week-rollout"`, indices 1–8). Start the
capacity change at hour 168 and score deliveries in the following 24 hours.
The two upkeep tasks recur daily only in the synthetic data generator and
the explicit ablation. Do not reuse the earlier day-long study as validation.

### Weekly panel 1 results

[All 200 fits](../../public/calibration-recovery.json) completed on 800
synthetic weeks, with 45,702 ABC proposals (144–461 per fit). There were
no replacement trials. The data-generating family directly sets the recorded
job duration, so service is an easy positive control, not a test of the
harder ownership question. All 200 fits put all sampled mass on its true value.

| Parameter | Prior CRPS | ABC CRPS | Prior minus ABC (paired 95%) | Mean mass on truth | 90% coverage | Mean width |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Service hours | 0.648 | 0 | 0.648 (0.610 to 0.680) | 1.000 | 100% | 0 |
| Total runners | 0.710 | 0.501 | 0.209 (0.158 to 0.263) | 0.328 | 98% | 2.980 |
| Owned runners | 0.598 | 0.514 | 0.084 (0.044 to 0.126) | 0.306 | 97.5% | 2.655 |
| Borrowed runners | 0.452 | 0.414 | 0.038 (0.008 to 0.067) | 0.382 | 99.5% | 1.940 |

The split average improved owned-runner CRPS by 0.023 (0.007 to 0.040).
For borrowed runners the improvement was inconclusive: 0.006 (−0.012 to
0.024). Neither split is separately observed. Learning the total can
constrain either marginal through the finite prior without identifying
ownership. The broad inclusive intervals also reflect the discrete support.
The largest rank CDF deviation was 0.095, inside the simultaneous 0.117
band. This does not establish uniformity or rescue the missed day-eight
responses in the separate misspecification study.

### Prospective comparison · week-three-v1

**Question.** Does extending a continuous fit from seven to fourteen days
improve forecasts of a full subsequent week under a new runner policy?
This is a follow-up motivated by the missed day-eight responses. It uses
no panel-1 observations, posteriors, or rollout blocks. It cannot make
the original comparison confirmatory after the fact.

**Frozen before simulation.** Cross two true portfolios (one owned runner,
none borrowed, four-hour service; two owned plus one borrowed, two-hour
service) with routine automation off and on. Keep the coordinator's 500
credits for the whole run, including the intervention. Do not replenish
credits, restart calendars or remove stalled weeks. Hold automation fixed
at its observed setting. Generate two upkeep tasks per day in all four
cases, omitted from the fitted family. Fit outside mobile using the same
priors, scales, lens, history matching and ABC budget as panel 1. For each
case use four independent continuous workloads. Pair the [0,168) and
[0,336) training prefixes on each workload and use the same simulation
seed for both fits. No fit may see later events or the rollout.

Use `seedFor(1729, "week-three-v1", case, stream, index)` with cases
`slow-manual`, `slow-auto`, `mixed-manual`, `mixed-auto`. Streams:
`training` indices 0–3, `fit` and `prediction` index 0, and `rollout`
indices 0–63. Use the existing stratified mixture sampler for 64 matched
prediction draws per case. For each draw start empty, run to hour 504,
and compare leaving capacity alone with setting **owned** slots to five
at hour 336. Count observed deliveries during [336,504). Preserve both
weeks of pre-treatment demand and verify matching pre-treatment records
within each pair. Use the same prediction workloads for all methods,
independent of the 64 new rollout workloads per case.

Freeze and fingerprint both weeks' weighted fits and all forecasts
**before** generating rollout outcomes. Keep empty or exhausted fits and
mark unavailable contrasts unsupported. Compare the two unmodified fits,
the default town with the same automation setting, and a point forecast
of zero effect. As a separate mechanism check, enable upkeep on each
frozen posterior draw without refitting. Do not select a winner on these
cases or feed them to Feature Grower.

**Primary endpoint:** within each case, mean paired reduction in effect
CRPS (seven-day minus fourteen-day fit). Positive favors more history.
Use 1,000 percentile bootstrap resamples of whole rollout pairs. Report
95% intervals as descriptive, conditional on the fitted populations and
prediction samples; no pooled or multiple-testing claim. Also report
the observed and predicted effect, central 90% predictive coverage and
width, Brier score for at least one extra delivery, and paired CRPS
changes against the baselines and upkeep variants. Preserve arm totals:
correctly forecasting no effect when both arms have stalled does not
demonstrate accurate levels. This is a synthetic stress test, not a
causal claim about a real organization.

### Week-three results

**More history did not improve the intervention forecasts.** The
[protocol](https://github.com/githubnext/repotown/commit/7c52bf72477029a874878e9a300f60d18a1114f2)
preceded simulation. The [frozen plan digest](https://github.com/githubnext/repotown/commit/847c05eb32ea25bf2a46eeac90ee2dec1c1a4a45)
preceded scoring and matches `fingerprint` in the
[aggregate](../../public/calibration-rollout.json). No thresholds, cases
or workloads were changed after scoring. All 256 synthetic pairs matched
through hour 335. The effects below are additional observed deliveries
in week three, not changes in runner utilization. Positive CRPS gain
would favor the longer fit.

| Case | Observed effect (95% block interval) | 7-day prediction | 14-day prediction | CRPS gain (95% paired interval) |
| --- | ---: | ---: | ---: | ---: |
| Slow, manual | 154.641 (153.844 to 155.344) | Budget exhausted | Empty region | Unsupported |
| Slow, automated | 32.281 (30.984 to 33.625) | 2.797 | 0.359 | −3.912 (−3.912 to −3.912) |
| Mixed, manual | 2.688 (1.875 to 3.360) | 1.938 | 1.266 | −0.229 (−0.331 to −0.100) |
| Mixed, automated | 0 (0 to 0) | 0 | 0 | 0 (0 to 0) |

The **largest effect had no fitted prediction**. For slow manual work,
the seven-day fit used all 600 proposals without completing ABC. With
fourteen days, all 48 first-wave draws were rejected. Queue wait ruled
out 47, daily deliveries 44 and service duration 36; reasons overlap.
Neither the default town nor zero change is a substitute posterior.

For slow automated work every observed gain (21–42) exceeded every
prediction from either unmodified fit (at most 14). The paired CRPS
difference is therefore constant across observations: its zero-width
bootstrap interval does **not** mean the fitted population is known
precisely. Enabling upkeep without refitting reduced the seven-day fit's
CRPS from 27.065 to 3.090 here, but increased it from 1.682 to 1.745
for mixed manual work. This is not a general endorsement of the change.

Both unmodified fits predicted the correct zero effect for mixed automated
work while predicting **zero deliveries in both arms on all 64 draws**.
The observed arms each averaged 13.422 deliveries, and none of the pairs
had two zero counts. Scoring effects alone would have hidden this failure.

### Ownership counterexample · diagnostic, not a fitted forecast

Can indistinguishable ownership splits imply *different deliveries*, not
just different available capacity? Test a separate runner-limited case:
manual routine work, four-hour jobs, two owned slots versus one owned
and one borrowed. No upkeep or observation loss. Both arms start empty.
At hour 168 set owned capacity to five or leave it alone. Compare day-eight
delivery gains on 64 fresh matched workloads. Reject the comparison if
any pre-period trace, future intake or unchanged outcome differs between
splits. Expect the borrowed split to gain more; report ties and reversals
as well as the paired mean and 95% workload bootstrap interval. One nonzero
difference suffices for a counterexample. Do not select a posterior or
revise the reference study from these results.

```sh
node --input-type=module <<'NODE'
import assert from "node:assert/strict";
import { seedFor } from "./public/forecast/sampling.js";
import { policyPair } from "./scripts/empirical/policy-rollout.mjs";
import { bootstrap, mean } from "./scripts/policy/statistics.mjs";
const lens = { sample: 1, identity: 1, resolution: 1 };
const policy = { kind: "runners", increaseTo: 5, postDays: 1 };
const differences = Array.from({ length: 64 }, (_, i) => {
  const seed = seedFor(1729, "ownership-witness-v1", i);
  const [a, b] = [0, 1].map(borrowed => policyPair(
    { base: 2 - borrowed, borrowed, service: 4, automate: false }, seed, lens, 168, policy));
  assert.equal(a.prefix, b.prefix);
  assert.equal(a.demand, b.demand);
  assert.deepEqual(a.without, b.without);
  return b.with.deliveries[0] - a.with.deliveries[0];
});
console.log({ mean: mean(differences), interval: bootstrap(differences, 1729),
  ties: differences.filter(d => d === 0).length, reversals: differences.filter(d => d < 0).length });
NODE
```

All 64 [matched comparisons](https://github.com/githubnext/repotown/commit/6d793520912d7810798c35c5ba30a43d80ff9be3)
had identical histories, demand and unchanged outcomes. Day-eight deliveries
averaged 12.125 without a change, 26.016 after the change for two owned slots
and 30.406 for one owned plus one borrowed. The difference in gains averaged
4.391 deliveries (4.125 to 4.625), range 2–7, no ties or reversals. The
borrowed slot survives the change. This counterexample does not contradict
the null delivery difference in the automated reference panel.

### Required PR approvals · review-gates-v1 protocol

**Question.** If a PR needs two distinct approving reviewers instead of
one, how many fewer PRs merge over the following week? As a separate
feasibility check, require three. Predict fewer merges with two, and no
merges with three when the author has just two eligible peers. A merge
under that last condition would refute the proposed mechanism. Do not
infer a quality or safety benefit from a larger review count.

**Design fixed before fitting.** In each of two staffing regimes, train on
four independent, continuous 168-hour histories with one required approval.
One regime uses the three local team members; the other shares authors
and reviewers between two three-person teams. These are separate contexts,
not an isolated intervention on reviewer eligibility. Keep six runners,
no borrowed capacity, manual routine work, no upkeep, the priority scheduler
and existing repository owner requirements. Complete event capture lets us
audit distinct reviewers. Infer CI service hours (uniform 1, 2, 3, 4) and
on-duty hours per 12 (uniform 4, 6, 8, 10), not the policy. Hidden values
are two and six. Use the reference daily throughput, execution and queue
objectives, screening waves, two replicates, 24 particles, tolerances and
600-proposal cap. Do not fit approval counts or review delays.

Use `seedFor(1729, "review-gates-v1", stream, index)` with `training` 0–3,
`fit` 0, `prediction` 0 (32 stratified draws), and `rollout` 0–63. Match
workloads across regimes, posterior draws, and a default of one-hour CI
and eight hours on duty, keeping known inputs fixed. Freeze predictions
and record their fingerprint before generating the 64 new workloads. Retain
failed fits without replacement. Each workload runs three times from empty,
with the same history and intake. At hour 168 leave one approval in place
or set an organization minimum of two or three, including on open PRs.
Keep existing votes, backlog and calendars. Stop at hour 336 without
draining. Check each completed PR against recorded votes and author, not
the simulator's internal approval state.

**Primary outcome:** paired change from one to two in week-two merges,
separately by regime. Count `complete` after CI as the portfolio merge
proxy. Report the mean and 95% percentile bootstrap interval across whole
workloads, plus the frozen predictive mean and central 90% range. Compare
effect CRPS against the default and zero change. Also report three versus
one, daily merge trajectories, approval actions and the number of PRs
with observed CI completion but insufficient votes at cutoff, including
carryover. Never compute queue size from completed PRs alone. Results are
synthetic, conditional on this model and staffing, not enterprise advice.

From the checkout, use a fresh private output directory. The first command
fits both populations and writes only predictions and training evidence.
Record the digest before running the second. Omit `--aggregate` on the
second command to retain each matched workload for inspection.

```sh
out=$(mktemp -d)
node scripts/study.mjs intervene reviews --out "$out/reviews-frozen.json"
node scripts/study.mjs intervene reviews --score "$out/reviews-frozen.json" --aggregate --out "$out/reviews.json"
```

The [protocol](https://github.com/githubnext/repotown/commit/f852dafbfc97fff24bf4a3d457edbece05dfe20e)
preceded fitting. The frozen plan on Node 26.15.1 has fingerprint
`2bd8d2ba8f13e4b021875fb5170751c5058386602eae493d24ebbd065733ebac`.
Both populations completed (230 local and 222 paired-roster proposals).
The local fit retained two possible shift lengths; the shared fit retained
only six hours on duty. Neither fit used post-change observations.

### Required PR approvals · week-two results

**A second required approval reduced weekly merges on all 64 matched
workloads in each roster.** Local teams merged 177.22 PRs per week under
one approval and 153.22 under two (−13.5%). With shared staffing the
corresponding means were 150.69 and 115.22 (−23.5%). These are within-roster
comparisons. Sharing changes who authors work as well as who reviews it.

The [forecast commitment](https://github.com/githubnext/repotown/commit/2f41b856f20ef0ad58e9dc0e208df3ab0b2af088)
preceded generation of the [held-out outcomes](../../public/calibration-reviews.json).
Each forecast range describes individual changes across 32 draws. Each
observed interval describes the mean change over 64 new workloads,
resampling whole matched triples, not refitting the model. Effect CRPS
is in merges; lower is better.

| Roster | Approvals | Forecast change (90% range) | Observed change (95% interval) | CRPS: fitted / default / no change |
| --- | --- | ---: | ---: | ---: |
| Local | 1 → 2 | −21.84 (−27.45 to −4) | −24.00 (−24.86 to −23.13) | 2.09 / 11.99 / 24.00 |
| Local | 1 → 3 | −178.69 (−186.45 to −167.10) | −177.22 (−178.75 to −175.72) | 3.64 / 4.79 / 177.22 |
| Shared | 1 → 2 | −38.75 (−45.45 to −31.55) | −35.47 (−36.94 to −34.00) | 4.04 / 5.58 / 35.47 |
| Shared | 1 → 3 | −60.94 (−68.45 to −51.55) | −60.48 (−62.17 to −58.95) | 3.77 / 4.90 / 60.48 |

**Three approvals were impossible locally, not just slow.** Each author
had two eligible peers. The team still recorded 320.64 approval actions
per week on average, the same as under two approvals, but merged nothing
in any workload. The mean number of PRs past CI and short of approvals
at the end of the week rose from 3.16 to 13.41 to 170.30 as the rule
tightened. With five eligible peers, the three-approval rule still allowed
82–99 merges per week (mean 90.20), with 25.67 PRs awaiting approval.

The local block follows from the roster and the rule, not a learned
preference. The model and synthetic generator share that rule. This
experiment measures delivery and pending reviews, not defects prevented,
review quality or the optimal approval count for a real repository.
