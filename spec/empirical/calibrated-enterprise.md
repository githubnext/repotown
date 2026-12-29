# The Calibrated Enterprise · ODD and TRACE v1

[Research specification](enterprise-calibration.md) · [Recipe](../../public/cracktro/studies/calibrated-enterprise.json) ·
[Worker](../../public/cracktro/studies/calibrated-enterprise.js) ·
[Replay](https://githubnext.github.io/repotown/cracktro/#com-calibrated-enterprise) ·
[Dashboard](https://githubnext.github.io/repotown/studies.html#calibration)

## Overview

**Purpose and patterns.** Does matching throughput, queue wait and completed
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
There is no drain. At hour 24 change owned capacity to five, retaining
borrowed capacity, or leave the pool untouched. The interactive illustration
compares three example configurations on the same demand (seed 7, hour 48);
it is not a posterior sample.

## Design concepts

**Decisions and emergence.** [Coordination Tax](coordination-tax.md) draws
work independently of service decisions. Local reviewers and authors choose
eligible work by priority; queueing and completion are outcomes. The
synthetic data generator schedules two extra maintenance tasks consuming
real effort. The fitted family omits this mechanism. Detection uses the
observable work category, never hidden task state. Determine whether changing
a resource is justified across alternative configurations, not just the
best fit. No policy is automatically installed.

## Details

**Initialization.** Start empty at hour zero. Use only hours [0,24) outside
mobile for fitting and screening. Protect that team's outcomes, the next
24 hours and independent intervention replicates. Shared capacity means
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
The committed [example](../../public/calibration-example.json) is produced
by the aggregate command above with that output path. Never replace it
with local data. Use `--grower` for the narrower development inventory.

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
screening and inference with randomized tie ranks. Report failed trials
alongside ranks; a few runs do not establish uniform ranks or calibration.

## Local study contract v1

Replace `calibrated-enterprise` with a local JSON file. For a complete
input example, including independent block IDs and the rollout, use
`reference()` from `scripts/empirical/enterprise.mjs`. This shorter example
fits only job service times from an aggregate observation:

```json
{
  "version": 1,
  "design": {
    "version": 1, "odd": "calibrated-enterprise/1", "seed": 1729,
    "boundary": {"mode":"generative","exogenous":["arrive"],"endogenous":["work","ci","approve","complete"]},
    "lens": {"resolution":1,"sample":1,"identity":1},
    "parameters": {"service":{"scope":"repository","distribution":"choice","values":[1,2,3,4],"initial":1}},
    "fixed": {"base":2,"borrowed":1},
    "observables": {"execution":{"scale":0.25,"observation":0.01,"structural":0.01}},
    "cutoff":3,"waves":[24,16],"trajectories":4,"replicates":2,
    "particles":12,"generations":2,"budget":150,"tolerance":2
  },
  "calibration": [{
    "version":1,"source":"aggregate","start":0,"end":24,"coverage":["finish"],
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

The portfolio adapter fits [0,24). `historical` reconstructs last observed
states without fitting. `conditional` takes one event stream and an integer
`boundary.origin` aligned to the lens. Carry open issue IDs forward once,
then admit only observed arrivals; never fit arrival counts. Map `repo` to
`platform`, `api`, `web` or `mobile`. Remaining effort and assignments are
not observed: restart carried tasks at the origin with assumed two-hour
effort, round-robin authors and no inferred dependency graph. This is not
an exact restoration of partly executed work. `generative` draws demand
and schedules actions internally; only this mode exports forecasts.

The generic prior registry accepts `uniform`, `logUniform` and weighted
`choice`, optimizer constraints, and conditional choice weights keyed by
an earlier `parent`. Scope is enterprise, organization, team or repository.
The portfolio uses discrete choices for owned and borrowed slots, service
hours, `shift`, `approvals`, `automate`, `staff` and NPC `strategy`.
Override a specific team or repository with e.g. `shiftWeb`, `serviceApi`
or `approvalsPlatform`; a child prior can depend on the pooled value.
Use `fixed` for known inputs. Intervention settings are never fitted.

Optional `holdouts` entries contain `role`, `log`, and `groupId` for the
shared independent block. `future` starts at or after 24; `team` and
`repository` use `population` matching the one-to-one portfolio mapping
and a predeclared `design.excludeTeam`, e.g. `team-mobile`. For `enterprise`
and `regime`, supply disjoint labels on every row and map the workload
to the same simulated portfolio scale. Use `--used previous-fit.json` to
reject exact reuse of prior confirmation data, even in another row order.
This cannot detect a relabeled, partially copied or externally normalized
dataset. Freeze those choices and log independent access before fitting.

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
and four held-team days across four blocks. Only the expanding-window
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
The built-in simulator predicts two-day delivery contrasts at hour 24 for
`runners` (`increaseTo`) or `review`/`merge` (`requireReviews`, organization
minimum). Other horizons, dependency maintenance, agent adoption and
centralization require separate matched forecast adapters; use
`compareEffects` with independent paired predictions, not a proxy toggle.

### Reference findings and limits

On seed 1729, 10/48 and 23/32 proposals survived screening. The last
24 particles put all sampled service-time mass at two hours but retain
nine configurations. Five ownership pairs match the first day across
100 exploratory paired workloads. Only two workloads distinguish deliveries
for a pair; available capacity can differ by 48 runner hours. These are
counterexamples to unique identification, not a frequency estimate.

Adding the omitted upkeep tasks on 12 fresh paired workloads reduces
absolute upkeep error by 3.08 hours after a 0.5-hour complexity penalty.
The change in absolute delivery error spans zero (95% interval −1 to 0.5).
The policy search uses separate common scenarios and charges half a
delivery per provisioned slot. It is an illustrative utility, not a
recommendation. The uncertainty panel separates parameter draws, demand,
measurement and interaction. The scheduler is deterministic conditional on
the draw; this study does not identify separate intrinsic decision noise.

**Predictive superiority was not demonstrated.** Posterior CRPS was 0.804
versus 0.762 by default (default minus posterior 95% block interval
−0.088 to 0.008). Brier scores were 0.192 versus 0.155. The predicted runner
effect was +0.313 deliveries (95% predictive range 0 to 3); eight independent
synthetic rollout pairs gave +0.25 (95% block interval −0.125 to 0.625).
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
