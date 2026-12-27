# The cost of change: analysis protocol

This is a design, not a results report. The [analysis script](../../scripts/cost-of-change.mjs)
expands the [catalog example](../../public/cracktro/studies/cost-of-change.json)
into a larger experiment using the same [worker](../../public/cracktro/studies/cost-of-change.js)
and [Node runner](studies.md). The example is not additional evidence.
See the [ODD+D](cost-of-change.md) for the model and
[architecture evidence review](architecture-literature.md) for the hypotheses.

## Matched comparisons

**Primary question.** Does tight coupling increase cumulative `cost` by
month 24 under the same external requests? Estimate coupled minus modular.
A negative difference contradicts that prediction; an interval spanning
zero leaves the sign unresolved. Always inspect `delivered` and `open`:
doing less work is not an efficiency gain. Other endpoints, contrasts,
workload differences and policy choices are exploratory.

Use fresh synthetic towns, no warm-up, 24 steps of 30 days and no extra
time for unfinished work. Cross each seed with `feature`, `churn`,
`shocks` and `repair` (different mixes of feature additions, interface
changes, architectural shocks and defect repairs). The scenario supplies
equivalent initial capabilities, headcount, budgets and the external
request stream; the analysis does not align decisions, edits or outcomes.
Require identical demand count and `tape` within seed × regime × cutoff,
including across architectures. Reject duplicate, missing, unexpected,
misconfigured, short or nonfinite observations, not low-performing trials.

All effects are **right minus left**, in native units. The 16 cells of
topology × repository layout × deployment × organizational alignment
are a full factorial. For each structural effect, pair within the other
three factors' eight combinations. Do not equate a monorepo with a
monolith or infer the organization from the code graph.

| Factor | Left | Right | Context |
| --- | --- | --- | --- |
| `topology` | modular | coupled | factorial |
| `layout` | mono | multi | factorial |
| `deployment` | monolith | distributed | factorial |
| `alignment` | aligned | misaligned | factorial |
| `boundary` | stable | leaky | anchor |
| `refactor` | frequent | deferred | anchor |
| `repayment` | planned | opportunistic | anchor |
| `reuse` | shared | duplicate | anchor |
| `governance` | strong | weak | anchor |
| `expertise` | expert | generalist | anchor |
| `author` | human | agent | anchor |
| `ai` | generation | verification | agent |
| `review` | architectural | unrestricted | agent, generation |
| `migration` | incremental | rewrite | anchor |
| `analysis` | automated | manual | anchor |
| `growth` | simplify | expand | anchor |

The anchor uses direct changes, coupled code, one repo, monolithic
deployment, aligned generalists, leaky boundaries, duplicated implementations,
weak governance, deferred refactoring, opportunistic repayment, human
authorship, generation with unrestricted review if delegated, incremental
migration, manual analysis and expansion. Change only the named factor in
each pair; the last twelve effects are conditional, not a 16-factor model.
For sensitivity repeat the impact-analysis pair with `awareness` fixed
to 0.2 and 0.8 in both arms. Report each regime as well as the equal-weight
average; a policy can be inactive when its triggering event never occurs.

## Selection and confirmation

Use the existing [grid search and Pareto filter](../../public/optimization-search.js)
on the development towns only. Cross direct, adapter and encapsulation
approaches with opportunistic and planned debt repayment. Use agent
authorship at the anchor, on both modular and coupled graphs. Replay the
same worker, seed and config to the first quarter of the horizon (floor,
minimum one month) for `earlyDelivered`; do not extrapolate from the
terminal delivery rate. A one-month check reuses the terminal result.

| Dimension | Direction | Weight per endpoint |
| --- | --- | ---: |
| Delivery | maximize `earlyDelivered`, `delivered` | 1 |
| Quality | minimize `escaped` | 2 |
| Reliability | minimize `failed` | 2 |
| Maintainability | minimize `maintenance`, `principal` | 1 |
| Resources | minimize `cost`, `tokenCost` | 1 |

Score each endpoint as its signed gain over the direct/opportunistic
development mean divided by the larger of one or that mean. Sum using
the weights above; freeze these scales for confirmation. These are
illustrative preferences, not exchange rates or an accounting identity.
Report nondominated development policies on **all eight raw means**
pooled and by regime: no worse on every endpoint and strictly better on
at least one defines dominance. This is a finite grid, not a global optimum.

Freeze the highest-scoring **non-reference** policy (first grid tie),
even if it lost. Only then compare it to the reference on unseen `core`
and `plugin` graphs and disjoint seeds. Report both architectures, each
workload and the pooled contrast. A nonpositive held-out gain, uncertain
sign or degradation of an individual objective argues against adoption.
No policy is installed. Do not retune on inspected confirmation data.

## Precision and limits

Use eight Monte Carlo blocks per split: seeds 21001–21008 for development
and 81001–81008 for confirmation. Fix the count before running; no
outcome-dependent stopping. Average matched cells within each seed,
then take the mean paired difference. Report marginal percentile 95%
confidence intervals from [2,000 bootstrap draws](../../src/engine/experiment-statistics.js)
of whole seeds, using `cost-of-change-v1:development` and
`cost-of-change-v1:heldOut` independently of model seeds. Never treat
PRs, months or workload cells as independent trials. One seed gives a
null interval. Small panels can give degenerate intervals; these are not
simultaneous or selection-adjusted bounds.

`maintenance` is incurred work; outstanding `principal` is not another
realized charge. Two years is a finite lifetime proxy, not a forecast
of later costs. Compare escape and failure counts alongside delivery
and `requests`, not as exposure-adjusted rates. Structural propagation
cost is not observed effort. The holdout changes graphs and seeds, not
the model's assumptions. Simulation uncertainty does not cover real
repositories, behavioral calibration or generalization beyond this grid.

## Reproduce

From a built checkout (Node.js 26.15.1+):

```sh
npm run build
node --test test/cost-analysis.test.mjs
node scripts/cost-of-change.mjs --quick --jobs 1 > cost-smoke.json
node scripts/cost-of-change.mjs --quick --jobs 4 > cost-parallel.json
cmp cost-smoke.json cost-parallel.json
node scripts/cost-of-change.mjs --months 24 --seeds 8 --jobs 4 > cost-run.json
```

The [fixture tests](../../test/cost-analysis.test.mjs) use mock outcomes.
`--quick` uses only churn, three months and one seed per split (11001,
71001), 63 worker trials, for integration only. `--months` (1–24) and
`--seeds` (1–64, **count per split**) override either design. `--jobs`
(1–64) limits parallel workers. The full default is 2,016 trials after
sharing identical controls, **not** 2,016 independent replications.

Keep the JSON, exact checkout and local changes together. `source` records
the build commit and Node version, not uncommitted edits. Inspect
`contrasts.topology.effects.cost`, `sensitivity`, `optimization.history`,
`optimization.frontier`, `optimization.frozen` and
`optimization.heldOut.effects`. `trials` stores each split's `end` and
distinct `early` cutoff: arm configs, demand tapes and observations by
arm in declared seed order. `pairs` refers to development `end` arm IDs.
