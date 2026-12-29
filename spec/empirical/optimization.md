# Searching for gameplay policies (ODD)

For weighted scenario distributions, repeated blocked evaluation,
conditional policies and simultaneous racing bounds, see the
[Phase 7 extension](robust-optimization.md).

## Overview

**Purpose and patterns.** Can tuning a director or a rollout improve a
predeclared trade-off on unseen synthetic players, builds and environments?
A declining validation or held-out score, uncertain sign, or a reversal in
any cohort counts against generalization. A proposal is for review only.
These are simulated skill and engagement proxies, **not human enjoyment**.

**Entities, state and scales.** One candidate is a parameter vector. The
[director design](../../public/cracktro/studies/optimize-director.json)
runs [learning players](adaptive-players.md) in The Growing Organization
for 14 days. The [release design](../../public/cracktro/studies/optimize-rollout.json)
runs the [production experiment](rollout-policy.md) for 192 quarter hours.
One Monte Carlo block crosses all the panel's population and scenario strata
on a fresh pair of seeds. Player traits or build sizes/values vary separately
from environment randomness. A cohort is a population/scenario pair.

**Scheduling.** Generate the panel before fitting. Replay default parameters,
then search only development cells. Reuse identical seeds and exogenous
arrivals within each cell, not identical decisions. Freeze the highest weighted
development gain among non-defaults (earliest tie), even if it lost. Compare
only that challenger to defaults on validation, then held-out. Neither panel
can change the selection. Stop on the declared evaluation, patience, target
or feasibility limit, never in response to a test observation.

## Design concepts

**Decisions and emergence.** The director sees public observations; the player
still decides whether to accept. The approval gate sees delayed telemetry,
not latent release quality. Policy actions change the simulated future.
The [search](../../public/optimization-search.js) sees only terminal grades.
Pareto search alternates exploration with mutations of nondominated vectors;
the displayed set uses all objectives, not just weighted utility. This is a
sampled frontier, not proof of global optimality.

## Details

**Initialization.** Fresh isolated [CracktroSim workers](studies.md), no warm-up
or saved progress. Director baseline is adaptive with the game's default
coefficients, not the fixed policy. Rollout baseline is immediate activation
with the original service inputs. The held-out director faces a late surge
with a Manager; large releases face Rush and Archive. Do not retune on these
examples and call them independent again; reserve new panels for a new study.

**Inputs.** These are pedagogical assumptions, not fitted player data.
Preserve the [profile model](../../public/cracktro/studies/player-profiles.json),
[release evidence and service/time holdouts](../../scripts/rollout-policy.mjs)
and measured workload inputs outside the search. Rollout populations vary
the maximum diff size, not the latent fault probability. See the two recipes
for exact weights per native unit, budgets, cutoffs, seed roots and ranges.

**Submodels.** [Graders](../../public/optimization-benchmarks.js) reuse
`gradePopulation` and `runRollout`. Sum the suitability of offers (zero total
with no opportunities, not a zero conditional mean). Learning is simulated
latent skill gain; progression and autonomy count verified and hands-off
deliveries. Sustainability requires wallet, throughput and recovery. Count
unfinished work. Release latency averages hours to first full delivery over
all arrivals, censoring undelivered work at the cutoff. Also report backlog,
failed requests, delivered value and labor, request and repair cost.

[Analysis](../../public/optimization.js) uses candidate minus default in
native units; score negates minimized metrics and applies the stated weights.
Equal-weight strata within each replicate, then percentile bootstrap of whole
paired blocks (2,000 draws, separate analysis stream, marginal 95% intervals).
Flag negative directional cohort differences, score intervals touching zero
or positive gains with losing replicates, and apparent development gains that
disappear or exceed the next panel's upper bound. These are descriptive
screens, not tests adjusted for selection or multiplicity. Few replications
can give degenerate intervals. The split changes both population and demand;
it cannot identify which caused a reversal.

## Reproduce

```sh
npm run build
node scripts/study.mjs optimize director --jobs 2 > director.json
node scripts/study.mjs optimize deliberation --jobs 2 > deliberation.json
node scripts/study.mjs optimize observability --jobs 2 > observability.json
node scripts/study.mjs optimize centralization --jobs 2 > centralization.json
node scripts/study.mjs optimize rollout --jobs 2 > rollout.json
node scripts/study.mjs optimize --replay rollout.json --jobs 1 > replay.json
```

Open [Studies](https://githubnext.github.io/repotown/studies.html#optimize)
or **Optimization dashboard** on the [adaptive players slide](../../public/cracktro/deck/com-adaptive-players.js).
The browser runs the same [player](../../public/cracktro/studies/adaptive-players.js)
and [production](../../public/cracktro/studies/rollout.js) workers as Node.
Import a downloaded proposal for review without rerunning or installing it.

[The Centralization Dividend](centralization-dividend.md#nested-forecast-and-frozen-policy)
includes a [frozen ownership search](optimization/v1/centralization.json).
`node scripts/centralization.mjs audit` compares it with the all, frequent,
standardized and Local controls on the adverse held-out panel.

### Exploratory demonstration

The shipped designs ran 80 director and 252 deployment trials including
defaults. Entries are paired score differences [95% interval]. Units differ
between designs. These small panels show why to withhold a proposal.

| Frozen development choice | Development | Validation | Held out |
| --- | --- | --- | --- |
| Director 3: `rate` 0.12 → 0.04 | +0.0045 [−0.0030, +0.0165] | 0 [0, 0] | 0 [0, 0] |
| Deployment 2: `rollbackRate` null → 0.05 | +0.813 [+0.360, +1.446] | −0.192 [−0.325, −0.075] | −1.097 [−1.304, −0.904] |

The director's only development difference was +0.045 total suitability;
learning did not improve. Explorer/frontloaded seeds 4109103666 (population)
and 2749373849 (environment) even lost suitability. Automatic rollback
avoided 544 failures on average in development but added 510 on held-out
services, 0.098 hours of latency and 232 cost units while losing 0.375 value.
Inspect large/rush seeds 3191299304 and 1632746807 in that order. Candidate
10 reduced failures further in development but took over 12 hours per
objective versus 0.25 for immediate. Neither finalist warrants adoption.

## Optimization API

`node scripts/study.mjs optimize path.json` consumes a version 1 design
like the linked examples. A specification is data, never a worker URL.

- `grader` selects a trusted [adapter](../../public/optimization-benchmarks.js).
  `inputs` carries fixed scenario and population settings. The director uses
  existing player profile names, optional `arrivals` and `replyDay`, and
  dotted weight names. Deployments merge base, service and build overrides.
- `parameters` maps keys to `initial` and a `distribution`: `choice`
  (`values`, optional positive sampling `weights`, in neighbor order),
  `uniform` or `logUniform` (`min`, `max`, optional grid `levels`, default
  three inclusive points). Log samples use 12 significant digits for replay.
  `constraints` are conjunctive `{left, op, right}` rules. Use `<`, `<=`,
  `=` or `!=` against a literal or `{"parameter":"high"}`. Optional
  `when: {name, value}` limits the rule to a specific choice.
- `objectives` list distinct finite graded `metric` names, `direction`
  (`min` or `max`) and nonnegative `weight`. Zero weight still participates
  in dominance and regression reporting. A weight is per unit, not a rank.
  For a fixed-panel search, optional `maxRegression` gives an adverse change
  limit in that metric's own units. With limits, require the entire paired
  interval in every validation and held-out cohort to satisfy each bound and
  both aggregate lower score bounds to exceed zero, or mark the frozen
  proposal `rejected`. See [The Cost of Automation](cost-of-automation.md).
- `panels` specifies disjoint `populations` and `scenarios` and at least two
  `replications` per split. `seeds` supplies uint32 `population`, `environment`,
  `search` and `analysis` roots. `draws` controls bootstrap precision.
- `search.algorithm`: `grid` enumerates the Cartesian product in declaration
  order; `sensitivity` changes one axis at a time; `random` samples the
  distributions; `coordinate` sweeps both directions until no improvement;
  `hill` samples signed moves, grows a successful step by 1.5 up to half a
  range, halves after two misses per dimension and stops at 0.001;
  `pareto` mutates frontier members or samples anew with equal probability.
  `step` is a fraction of range (default 0.25); choices move one neighbor.
  `probes` can reserve initial one-factor observations for stochastic searches.
- `evaluations` limits non-default development candidates, divided between
  `restarts` (one for enumeration). Fresh random starts use independent
  keyed search streams but the same measurement panel. Optional `patience`
  limits consecutive non-improvements and `target` stops at a score gain.
  Each restart tries at most 100 times its allocation plus 100 proposals.
  `maxTrials` must cover the worst case including both confirmation pairs.

```js
import { optimize } from "./public/optimization.js";
import { benchmarkGrader, benchmarks } from "./public/optimization-benchmarks.js";
import { run } from "./scripts/study.mjs";

const proposal = await optimize(benchmarks.get("director"), benchmarkGrader(run),
  { source: "my-pinned-engine-and-grader-revision", jobs: 2 });
console.log(proposal.proposal.comparisons.heldOut);
```

For another domain supply `async grade(parameters, cell, spec)` returning a
record of numeric metrics. `cell` identifies split, population, scenario,
replicate and both seeds. Keep exogenous draws keyed independently of policy.
Never send panel identity, latent labels or the full spec to decision logic.
`design(spec)` validates and returns the space, ordered cells and trial bound.
Use `signal`, `progress({split,id,completed})`, `checkpoint(state)` and
`resume: state` to stop after a worker batch and recover. The CLI uses
`--checkpoint FILE` and `--resume` on the same build. The cache keys the
full design, source, split, vector and cell index. Use trusted checkpoints
only. Search state is reconstructed deterministically from the cached grades.

The JSON contains `source` (build, runtime and CLI content digest), `spec`,
unique candidates in `history`, restart `paths`, `stops`, ordered `trials`,
one-at-a-time `sensitivity`, `pareto` IDs and the review-only `proposal`.
Use `--replay FILE` to re-execute without cache and compare all but host
provenance. To reproduce an individual failure, pass its cell, the candidate's
`history[id].parameters` and the archived `spec` to the grader, then repeat
with `history[0]`. No setter, merge or promotion operation is exposed.

## References

- Grimm et al. (2020), [The ODD protocol for describing agent-based and other simulation models](https://doi.org/10.18564/jasss.4259).
- Glasserman & Yao (1992), [Some guidelines and guarantees for common random numbers](https://doi.org/10.1287/mnsc.38.6.884).
- Efron & Tibshirani (1993), [An Introduction to the Bootstrap](https://doi.org/10.1201/9780429246593).
- Bergstra & Bengio (2012), [Random search for hyper-parameter optimization](https://jmlr.org/papers/v13/bergstra12a.html).
- Deb et al. (2002), [A fast and elitist multiobjective genetic algorithm](https://doi.org/10.1109/4235.996017) (dominance, not an implementation of NSGA-II).
