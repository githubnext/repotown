# Validate a neural decision policy

Use a **source checkout**, Node.js 24+ and synthetic playbook towns. The
experiment runner uses native JavaScript, typed arrays, Node built-ins and
the existing engine. It does not train in the viewer or connect to GitHub.
The numerical gate needs a working WebGPU adapter, either native or in
Chrome/Chromium (`CHROME_PATH`). A missing adapter is not a pass.

Keep four claims separate: **fit** means the optimizer produced weights;
**prediction** means a frozen policy generalized to unseen decisions;
**behavior** requires an improvement in paired towns; **qualification**
requires all registered gates. Lower loss, agreement with a log, more merges
or a promising shadow observation cannot substitute for any later gate.

## Register before collecting

First check `node scripts/experiments.mjs list` for prior [paired studies](playbooks.md#read-a-paired-study).
For a local pilot, run these commands from the checkout root:

```sh
node scripts/policy.mjs experiment template review-pilot > /tmp/review-pilot.json
# Inspect and edit the design now, not after looking at scores.
node scripts/policy.mjs experiment create /tmp/review-pilot.json
```

Copy the returned `experiment` hash into `ID`. `npm run --silent policy --`
is equivalent to `node scripts/policy.mjs`. Output is JSON by default
(`--json` is accepted). `--full` returns the report rather than its reference;
`--human` prints a card as Markdown. An invalid or explicitly failed result
exits nonzero. Read its JSON before deciding what to do next.

```sh
node scripts/policy.mjs dataset validate "$ID" --full
node scripts/policy.mjs dataset coverage "$ID" --full
node scripts/policy.mjs tune "$ID"
node scripts/policy.mjs cross-validate "$ID" --nested
node scripts/policy.mjs learning-curve "$ID"
node scripts/policy.mjs ablate "$ID"
node scripts/policy.mjs evaluate "$ID" --full
node scripts/policy.mjs qualify "$ID" --full
node scripts/policy.mjs model-card "$ID" --human
```

The template is **exploratory**. Expect qualification to fail even if the
scores look good. For confirmation generate a new template with a fresh seed
prefix, set `kind` to `confirmatory` and `prior` to the exploratory experiment
ID in the same registry. Keep its exact `hypothesis`. Specify the intended
`behavior`, `roles` and `cohort`; primary, secondary and guardrail measures;
comparisons, expected paired standard deviations, minimum improvements,
allowed regressions, architecture grid, budgets, workloads, populations,
horizons in hours, independent seed lists, invariants and thresholds.

`samplePlan` estimates the fixed number of **independent simulation seeds**
from the effect, expected variation, power and family-wise error budget. It
also checks the resolution of the paired test. The template's three seeds
are a pilot, not adequate confirmation. Increase `seeds.simulation` and
`simulation.budget` **before** registration. The budget includes all paired
arms and authority levels, candidate replay, independent stresses, shadow,
monitoring, mining and forks. Do not add seeds until a comparison passes.

## Evidence and commands

Supply the experiment ID after each command. Research commands run missing
prerequisites and reuse sealed results. A failed study may still produce
diagnostics; later successes cannot undo a mandatory failure.

| Phase | Command | Versioned evidence |
|---|---|---|
| V0 | `experiment create FILE` | Registered design, engine and sample plan |
| V1 | `dataset acquire` | Raw, grouped decision cuts and later settlements |
| V2 | `dataset validate` | Errors, unusual conditions and missingness |
| V3 | `dataset analyze` | Training distributions, conditional summaries, Pearson and rank correlations |
| V4 | `dataset split`, `dataset coverage` | Frozen membership, training marginals and joint gaps |
| V5 | `baselines` | Utility, random, contextual, linear, tiny and optional production scorecards |
| V6 | `train` | First valid checkpoint, failed attempts and epoch history |
| V7 | `tune` | All trials, costs, initialization variability and frozen winner |
| V8 | `evaluate` | Independent score, baselines and identity generalization |
| V9 | `simulate`, `counterfactual` | Paired trajectories, trade-offs and one-decision fork |
| V10 | `stress-test` | Independent stress cases, recovery, worst values and sensitivity |
| V11 | `benchmark`, `qualify` | CPU/WebGPU comparison, recorded arbitration replay and gate decision |
| V12 | `shadow` | Incumbent-only decisions, hypothetical rankings and overhead |
| V13 | `activate ID --authority 0.1` | Paired evidence for the next registered level only |
| V14 | `deploy`, `drift` | Next synthetic deployment window or remaining monitoring scorecard |
| V15 | `mine`, `retrain` | Matched mining comparison and a separate candidate experiment |

### Traces and partitions

The board applies role, skills, open claims, willingness, attention, CI,
session limits and available payroll first. A decision groups every eligible
alternative, including competing uses of one seat. The neural model can
only add a bounded, quantized preference (1/1024 point ticks, at most eight
points) before exact utility ordering and the original tie-breakers. Only a
random logging arm or a counterfactual intervention can force an eligible index.
The study hook is unavailable in JSON, previews, live games and replicas.

The feature schema fixes column order, ranges, groups and nullable fields.
Only `null` represents a missing value. Names, repository and scenario IDs,
timestamps of later events, private defects and eventual outcomes are not
inputs. The observation hash precedes selection and settlement. `selected`
indexes `offers`; `reference` is logging utility, **not** the unobserved
reward of a rejected offer. Only an executed claim can have an outcome.
`null` means unresolved. Deterministic logs do not provide exploration support
for inverse-propensity estimates. `logging: "random"` records actual choice
probabilities; `loggedValue` also requires complete settlements.

The validator reconciles decision and settlement counts against the engine's
claim, completion and cancellation events for every run. Feature warnings,
exploratory analysis and coverage use the preregistered training groups. Rare roles, constant
features, outliers, correlated observations and unfinished work are reported,
not silently deleted. Changing an observation, attribution, schema, seed or
partition is different: invalid data cannot pass. Compare a prior dataset
with `validateDataset(data, manifest, reference)` to flag distribution changes.

Default split: 60/20/20 by groups, not offers. Shared seed, declared group,
ancestry or initial state joins trajectories transitively. Targeted or
reweighted groups stay in training. Ordinary development runs never include
the stress suite. Training alone determines imputations, centers and scales.
`dataset acquire ID --full` exports only training runs until explicit
`retire`. Never inspect sealed raw objects to tune a model. If test results
influence development, retire the study and use fresh independent data and
scenarios. A new revision cannot reuse the old qualification.

`dataset validate|analyze|coverage|split --file DATA.json` inspects an
external dataset without registering it as evidence. Pass `--options FILE`
to `split` with `method`, `seed`, `fractions` and, as applicable, `folds` or
`holdout`. Methods are `random`, `chronological`, `kfold`, `forward`,
`family`, `personality` and `population` (inclusive `[min,max]`). Family
holdouts name a workload or personality. A holdout that leaves no eligible
groups fails. The experiment's primary split is random or chronological;
`cross-validate [--nested]` uses only the development groups. Nested refitting
freezes the training duration before scoring an outer fold.

### Fit and interpretation

Set `architectures` to hidden-width arrays. `training.base` and
`training.grid` accept `learningRate`, `batchSize`, `decay`, `clip`,
`normalization` (`standard`, `robust`, `none`), `loss`, `authority`,
`maximum`, `epochs`, `patience`, `personality` and `omit` (feature groups).
Choose `grid`, seeded `random` or successive `halving` search. Training
restores the lowest validation-loss checkpoint. Selection uses validation
scores across seeds, not the last epoch or the independent test.

`choice` learns a recorded selection, `pairwise` compares the selected offer
to others, `mse` fits known reference utilities and `outcome` fits negative
log-duration on completed selected claims only. Select by `agreement`
(top-1 with alternatives), `ndcg` (needs reference utilities) or `mae`
(negative hours, so larger is better; set nonpositive score thresholds).
Reports also separate action classification, exact decision agreement,
ranking quality and errors by available follow-up horizon. Use `calibration`
only for explicitly labeled binary probabilities, never raw residuals.

`learning-curve` samples increasing prefixes of shuffled **whole runs** for
each training seed and compares linear, tiny and declared capacities. Repeated
fractions can map to the same number of runs; a marginal gain then has no
denominator. Inspect diagnostics as hypotheses, not automatic schema changes.
`ablate` refits without each feature group and reports permutation importance,
local sensitivity and partial dependence. Correlated inputs can substitute
for each other. Importance is predictive, not causal.

### Compare towns, not individual decisions

The paired study runs the same schedules, populations, eligibility rules and
ordered seeds in all arms. `production` may reference a previously qualified
experiment; include `"production"` in both `baselines` and `comparisons`.
The default primary measure, `cappedHours`, counts unreviewed initial pulls
at the horizon. `reviewHours` excludes them. Check `unreviewed`, `outstanding`,
`unresolved`, `ciUnresolved`, pending defects and exposure alongside rates.
Zero exposure is not a zero escape rate. Inspect both cumulative `scores` and
nonoverlapping `interval` results after `warmup`; later observations do not
by themselves prove steady state.

Each paired comparison collapses repeated workload/population cells into
one difference per seed. Results include means, medians, absolute and
relative changes, variance, standardized effect when defined, a seeded
1,000-resample block bootstrap interval and a paired sign-flip test (exact
through 16 seeds, otherwise 4,096 seeded draws). Differences are candidate
minus comparator. The direction-adjusted confidence bound must meet each
primary `minimum` and the Holm-adjusted primary tests must pass. At least
one objective must be about more than output volume. Guardrails must be
non-inferior within declared `margin`s; equivalence requires both bounds.
Missing paired observations, insufficient blocks and invariant violations
fail the gate. The Pareto frontier describes trade-offs, not authority.

`counterfactual` reconstructs a decision from a separate seed and its exact
observation/adjustment prefix, then changes one eligible choice. It prefers
a model disagreement and labels a forced alternative when the model agrees.
The shared external schedule and event-keyed draws leave later claims and
resource contention free to diverge. Immediate settlements and later town
differences describe **simulator** effects, not effects in real organizations.

The stress suite covers empty, solo and large towns, outages, bursts,
turnover, exhausted funds, severe debt, limited reviewers, saturated agents,
unusual skills, playbooks, interventions, repositories, long runs and combined
stress. Each case reports actual cohort exposure. Empty towns have none;
a suite with no exposed decisions cannot pass. Include applicable stress
families in an explicit `cohort.towns` allowlist.

Numerical checks compare float64 CPU to WebGPU float32 (and float16
when supported), using mined, randomized, extreme, missing, tied and boundary
inputs at batches 1, 16 and 128. A float32 output within the declared
`absoluteError` of a rounding boundary is recomputed in float64. Only the GPU
value decides this, so if every error stays within that bound, the applied
ticks, rankings and arbitration match the CPU exactly. `raw` reports
disagreement before fallback. The gates apply after it: **zero final
arbitration disagreements**, at most `fallbackRate` fallbacks on mined inputs,
and `absoluteError` below half a quantum. `bySource` distinguishes changes on
mined decisions from constructed numerical probes. Check `softwareAdapter`
before generalizing results to hardware. Replay consumes recorded adjustments
rather than performing floating-point inference again.

## Control deployment

Only a confirmatory revision that passed every mandatory gate can become
`Qualified`. `shadow` is an explicit next step: the incumbent alone chooses,
and town state and outcomes must match without extra simulation randomness.
Timings, process memory samples and estimated serialized working bytes
measure overhead, not benefit. Process memory includes the town and runner;
it is not an allocation count for just the network.
`activate` must explicitly request the next level in `authority` (default
0, .1, .25, .5, 1); each nonzero level must meet the declared town criteria.
One means the full **bounded residual**, not control over eligibility.
Restrict `cohort` by `roles`, `personalities`, `owners` (or `slot-0`, etc.),
`repositories` (`home`, `neighbor-1`, etc.) and `towns` (town name or family).
This runner activates only on the registered synthetic towns.

`deploy` consumes one monitoring seed. `drift` completes the remaining fixed
windows at this authority. Compare features, adjustments, actions, rankings,
personality/action patterns and actual settlements against the candidate's
paired town runs at the **same cohort and authority**. Predictions over
historical logs and shadow rankings never supply outcome references.
Numeric bins use right-closed reference deciles, open tails and
a separate missing bin. Defaults: 0.5 pseudo-count per bin, 20 observations,
Jensen-Shannon divergence above .1 bits, PSI above .25 or KS above .2 for two
successive windows. Reports also include Wasserstein distance, mean, quantile
and frequency shifts. Intervention-associated preference shifts are labeled
separately. Drift prompts investigation; it is not evidence of harm.

Hard runtime failures stop authority and quarantine the revision. Operators
can explicitly `quarantine`, `deprecate` or `retire` an experiment. `mine`
uses training gaps, disagreements and high-value decisions for matched
targeted/uniform simulations and a selective fork. Sampling weights are
training weights, not propensities. `retrain` links a new child to that
evidence, generates fresh seeds and stops after selection. It neither changes
the incumbent's status nor inherits test evidence, qualification or deployment.

## Inspect a study

Use one trusted, local `--registry DIR` (default `.policy/`, ignored by Git).
Its `objects/<sha256>.json` files hold immutable data, reports, cards and
timings. `experiments/<id>/` contains an append-only hash-linked history;
the ID hashes the design and the engine/source, Git and Node revision.
Publication never replaces a differing record. This is an integrity check,
not access control against a user who can rewrite the entire directory.

Use `experiment list`, `diagnostics ID`, `dataset-card ID`, `model-card ID`
and `compare ID OTHER_ID`. `compare` is descriptive, not a new paired test.
`experiment reproduce ID` checks source and Node identity and reruns the
scientific operations against artifact hashes without rewriting the study.
`diagnostics ID --full` includes the separate `timing` objects for inference
latency, process memory and per-epoch throughput. These measurements are not
expected to be bit-reproducible. Keep failed studies too.

`dashboard ID` exports a bounded JSON snapshot, not model weights or raw
traces. Supply that object as `report` to an existing viewer:

```js
await viewer.ui.loadPolicyReport(report);
const read = query => RepoTown.query(viewer.debugId, query);
await read({ what: "policyReport" });
await read({ what: "policyReport", ref: "model" });
await read({ what: "dashboardSnapshot", ref: "policy.lab:learning" });
```

Open **Dashboards** and choose **Policy qualification**, **Policy data** or
**Policy learning** (`policy.lab:evidence`, `policy.lab:dataset`,
`policy.lab:learning`). In **Policy data**, enter a feature such as `ageHours`.
The [worker](contributes.md#dashboards-and-metrics) supplies numerical rows
and chart coordinates. Clover can inspect these snapshots and the available
`dataset`, `model`, `qualification` and `history` references. They are
read-only: importing a report cannot train or activate anything.
