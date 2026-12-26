# Will a policy travel? Phase 7 (ODD)

## Overview

**Purpose and patterns.** Does optimizing downside as well as mean paired
gain prevent the [Phase 6](optimization.md) rollback reversal? Compare the
published challenger, a mean-only pilot winner and three risk-aware searches
against the same defaults. A negative held-out mean contradicts prevention
on that sample; inspect losses even with a positive mean. No candidate is
installed. These are synthetic outcomes, not evidence of human enjoyment.

**Entities, state and scales.** Use the existing [adaptive players](adaptive-players.md)
(14 days of learning in The Growing Organization) and [production](rollout-policy.md)
(192 quarter hours). One block is an independent pair of player/build and
environment draws, shared across all scenarios, strata and arms. A stratum
is a player profile or build population crossed with a scenario. A routing
cohort is instead a public capacity band, transferable to unseen strata.

**Processes and scheduling.** Before observing anything, expand the
[recipes](../../public/cracktro/studies/robust.json) against Phase 6 inputs,
objectives and defaults, enumerate the feasible grid and all decision stumps,
and allocate seeds. The first look is a fixed pilot for sensitivity, mean-only
selection and cross-validation. Race on growing development prefixes; fit a
winner in each family, breaking ties by enumeration order. Freeze all five
comparators **before** running validation, then held-out. Evaluate only the
union of routed actions and default per cell, once each. No feedback loop
from either confirmation panel, even on resume. Once inspected, panels are
permanently retired for fitting; reruns are regression checks, not new evidence.

## Design concepts

**Decisions and emergence.** Select a feasible parameter vector once, at
intake. Global uses one non-default vector, cohort two different vectors
split at the specified capacity, conditional searches several thresholds
and both leaves. A leaf can retain defaults. A rule compares one published
number with a threshold (strictly below versus at least). No profile, seed,
split, future arrival, fault, latent skill or terminal grade enters routing.
The underlying director, player and release gate still act on their own
observations. No routing credit is inferred from future traffic or success.

## Details

**Initialization.** No warm-up. Initial policy is adaptive pacing or immediate
deployment. Cross rate 0.12/0.04 with budget 4/2 and a 10% first stage
off/on with rollback disabled/5%. Vector 1 is the original Phase 6 challenger.
Use fresh keyed seeds throughout, including confirmation. Keep grading,
profile calibration, production fault and cost models unchanged.

**Inputs.** The synthetic intake form is part of scenario design, not a
measurement inferred by the optimizer. Capacity is runner slots or on-call
roster size. Workload is planned day-two intake or scheduled builds over
48 hours. Evidence is nominal requests per telemetry batch, not observed
failures. Pressure and prior demonstrated mastery are illustrative posted
ratings in [0,1], not simulated latent traits. Authors must supply only
pre-decision information. Validate on Specialist/early replies and mixed
builds/dependency, then confirm on Manager/late surge and large builds in
Rush and Archive. No player or service ID crosses splits.

**Submodels.** [Runner](../../public/optimization-robust.js) and
[graders](../../public/optimization-benchmarks.js). Each replicate includes
one draw per stratum. `mass` lists positive target weights in population-major,
scenario-minor order. Normalize within the sample. `shifts` reweights the
same development draws, not the simulator. Compare vector interactions
as joint gain minus the two single gains, individual objective winners,
and the empirical mean versus lower-tail frontier. These are pilot diagnostics.

Use the [existing score](optimization.md) minus the matched default. Report
raw gains. For selection only, clip each gain to ±`clip` (B), then add weighted
expected gain, minimum stratum mean and lower-tail CVaR (mean of the lowest
`tail` probability mass including fractional ties). Subtract expected
positive shortfall below zero (regret), population variance, and probability
of falling strictly below minus `tolerance`. This worst-stratum term is the
minimum over arbitrary mixtures of the listed strata, **not** protection
against novel support. The pilot mean-only comparator uses unclipped gains.
Development comparisons use the common pilot, even if racing runs longer.

Shuffle whole pilot blocks using the analysis seed for each repetition.
Refit separately without each fold. For leave-one-cohort-out, also omit
all rows of one stratum from training and test only that stratum in the
held fold of the first partition. This excludes both that cohort and its
test seeds. Overlapping fits are not independent replications. Gaps are
training minus test gain. Confirmation intervals are marginal 95% paired
percentile bootstraps over whole blocks, not sequential bounds, familywise
claims or selection-adjusted development intervals.

### Sequential guarantee and limits

Assume independent identically distributed blocks within each stratum.
For each non-default primitive vector, stratum and declared look, apply
the two-sided Dvoretzky–Kiefer–Wolfowitz bound at `alpha / M` where M is
the product of those three counts. With probability at least `1-alpha`
all CDF errors are at most `e = sqrt(log(2 M / alpha) / (2 n))` simultaneously.
No independence across arms, strata or looks is required. Think of fixing
all potential draws before skipping eliminated arms. Each rule selects
one arm per stratum, so the same bound covers every rule and fixed mixture.

Integrate the CDF error over the bounded support: mean and minimum mean
errors are at most `2 B e`, CVaR `2 B e / tail` (integrated lower quantiles),
shortfall `B e`, event probability `e`. The second moment error is at most
`2 B² e` by total variation of the squared function; subtracting the squared
mean adds at most `4 B² e`. Sum weighted bounds. Eliminate only when the
upper utility bound is below the best lower bound **within family**. Stop
if all three separate, otherwise at the final budget. A budget winner has
no best-arm guarantee. Conservative bounds may save no work at small n.

## Benchmark archive v1

**No, the reversal persisted.** Replaying the frozen policies on the published
Phase 6 deployment panel reproduced **−1.097 [−1.304, −0.904]** for every
strategy. This retrospective check is not independent evidence. On fresh
seeds the same services again reversed the development gains. The release
policies all enabled 5% rollback on Rush (mean −1.430), where it hurt.
Archive was neutral even when the conditional rule kept immediate release.
The held-out director showed no gain. Keep both defaults.

Paired score changes versus defaults, marginal 95% block intervals. CV
and leave-one-out columns average test means over folds (equal weight per
omitted stratum in the latter). The reference and mean-only arms are fixed
comparators, not separately cross-fitted families.

| Benchmark · strategy | Pilot | Repeated CV | Leave one out | Validation | Held out [95%] |
|---|---:|---:|---:|---:|---:|
| Director · Phase 6 | +0.0752 | — | — | 0 | 0 [0, 0] |
| Director · mean only | +0.0790 | — | — | 0 | 0 [0, 0] |
| Director · global | +0.0790 | +0.0502 | +0.0934 | 0 | 0 [0, 0] |
| Director · capacity | +0.0792 | +0.0754 | +0.0004 | 0 | 0 [0, 0] |
| Director · conditional | +0.0792 | +0.0748 | +0.0932 | 0 | 0 [0, 0] |
| Deployment · Phase 6 | +0.780 | — | — | −0.106 | −0.715 [−0.848, −0.594] |
| Deployment · mean only | +0.780 | — | — | −0.106 | −0.715 [−0.848, −0.594] |
| Deployment · global | +0.780 | +0.780 | +0.795 | −0.106 | −0.715 [−0.848, −0.594] |
| Deployment · capacity | +0.712 | +0.712 | +0.711 | −0.106 | −0.715 [−0.848, −0.594] |
| Deployment · conditional | +0.736 | +0.736 | +0.704 | −0.106 | −0.715 [−0.848, −0.594] |

The global director selected budget 2 and rate 0.04; the other rules used
that vector below two runner slots or below pressure 0.8 respectively,
otherwise defaults. The capacity rollout kept defaults below two engineers;
conditional kept them below 100 nominal requests per batch. On confirmation
15/32 deployment pairs lost more than 0.5, bottom-quarter mean −1.824,
and mean additional failed requests were 254.53 [177.21, 335.49].
Development stage × rollback interaction was −0.714 score units. Neither
alternative mixture changed the pilot winners. Stability on these finite
mixtures and favorable cross-validation did **not** predict success off
support. Eight director and sixteen deployment confirmation blocks are
small; the director pilot includes only Explorer draws, not all archetypes.
Degenerate intervals reflect observed ties, not proof of equivalence.

The [director](optimization/v1/robust-director.json) used 132 worker trials
and [rollout](optimization/v1/robust-rollout.json) 464, including confirmation.
Both hit budget with all 51 policies still active. Savings versus the upper
bounds came from shared actions, not elimination. Both files contain the
expanded specification, source digest, individual observations, rule catalog,
folds, intervals, stopping trace and frozen decisions. The source identifies
the engine build plus a digest of the working sources, not just the base SHA.
Keep v1 immutable. Archive new protocols in a new directory with fresh
confirmation seeds and previously unexamined scenarios.

```sh
npm run build
node scripts/study.mjs optimize robust-director --jobs 2 > director.json
node scripts/study.mjs optimize robust-rollout --jobs 2 > rollout.json
node scripts/study.mjs optimize --replay spec/empirical/optimization/v1/robust-director.json --jobs 1
node scripts/study.mjs optimize --replay spec/empirical/optimization/v1/robust-rollout.json --case 432
node --test test/optimization*.test.mjs
```

Case 432 is large/Rush, population seed `1630523057` and environment seed
`4173860478`: 5,467 failed requests versus 5,016 under immediate deployment.
The [regression suite](../../test/optimization-archive.test.mjs) refits from
both sets of archived observations, replays matched workers and performs
the Phase 6 historical check. Full `--replay` re-executes all workers.
Import either file in [Studies](https://githubnext.github.io/repotown/studies.html#optimize)
or the [Cracktro demonstration](https://githubnext.github.io/repotown/cracktro/#com-adaptive-players)
via **Optimization dashboard → Search specification and local proposals**.

## Research and method choices

- Bertsimas, Brown & Caramanis (2011), [Theory and Applications of Robust Optimization](https://doi.org/10.1137/080734510).
  A worst case needs an explicit uncertainty set; here it is finite.
- Mohajerin Esfahani & Kuhn (2018), [Data-driven distributionally robust optimization using the Wasserstein metric](https://doi.org/10.1007/s10107-017-1172-1).
  We stress discrete mixtures, not a fitted Wasserstein ball or its coverage guarantees.
- Rockafellar & Uryasev (2002), [Conditional value-at-risk for general loss distributions](https://doi.org/10.1016/S0378-4266(02)00271-6).
  Reverse the sign for reward and split boundary atoms rather than including all ties.
- Amaran et al. (2016), [Simulation optimization: a review of algorithms and applications](https://doi.org/10.1007/s10479-015-2019-x).
  Allocate costly replicated simulations to a finite catalog; reuse common draws.
- Maron & Moore (1993), [Hoeffding Races](https://proceedings.neurips.cc/paper/1993/file/02a32ad2669e6fe298e607fe7cc0e1a0-Paper.pdf).
  Prune by separated bounds, not by rank alone.
- Massart (1990), [The Tight Constant in the Dvoretzky-Kiefer-Wolfowitz Inequality](https://doi.org/10.1214/aop/1176990746);
  Howard et al. (2021), [Time-uniform, nonparametric, nonasymptotic confidence sequences](https://doi.org/10.1214/20-AOS1991).
  Use finite-look simultaneous CDF bands rather than repeatedly inspecting fixed-time intervals.
- Cobbe et al. (2020), [Leveraging Procedural Generation to Benchmark Reinforcement Learning](https://proceedings.mlr.press/v119/cobbe20a.html);
  Roberts et al. (2017), [Cross-validation strategies for data with temporal, spatial, hierarchical, or phylogenetic structure](https://doi.org/10.1111/ecog.02881).
  Test unseen conditions and block shared randomness, not random individual rows.
