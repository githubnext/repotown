# The Research Laboratory · Phase 6

[Play](https://githubnext.github.io/repotown/studies.html#research-laboratory) ·
[Enterprise worker](enterprise-capacity.md) · [Development evidence](../../public/research/evidence.json) ·
[Benchmark](research-benchmark.json) · [Intervention gates](prospective-interventions.md)

**Question.** Should four organizations expand automation from 25% to 80%
at 60 offers per hour? High adoption may coincide with high delivery on
quiet shifts. At higher demand the same policy may move the bottleneck
from runners to human review. Buy an experiment that could change your
answer, not just one that narrows an interval.

This is a **RepoTown-specific scientific extension**, not a component of
standard ODD. Its first domain is the synthetic Enterprise Commons. Results
describe plausible simulator configurations, not an empirical posterior
about GitHub. No training, game decision, receipt or confirmation deploys
anything. In particular Phase 4 still has **zero supported cells**.

## Run and replay

Use Node 26.15.1 and `npm run build`. Use new output names and a private
directory. `--out` is exclusive; otherwise output is JSON on stdout.

```sh
mkdir -m 700 private
node scripts/study.mjs research example --out private/design.json
node scripts/study.mjs research run private/design.json --checkpoint private/check.json --out private/run.json
node scripts/study.mjs research replay private/run.json --out private/replay.json
cmp private/run.json private/replay.json
node scripts/study.mjs research benchmark --out private/benchmark.json
node scripts/study.mjs research prepare --jobs 2 --out private/development.json
cmp public/research/evidence.json private/development.json
node --test test/empirical-research.test.mjs
```

After SIGINT, repeat `run` or `prepare` with the same checkpoint and
`--resume`. An interrupted pair is not evidence. The cache holds ordered
worker observations, not an editable posterior. On resume the optimizer
reconstructs the frozen selections; changed evidence, implementation,
protocol, pending choices or checkpoint digest fail closed. `replay` runs
discovery again without the cache. Retain the original checkout and Node
version. Digests establish identity, not authenticity or time of registration.

Choose `priority` (`prediction`, `causal`, `policy`, `falsification`),
`strategy` (below), a subset of `questions`, a `seed`, a `batch` of one
or two, `maxLooks` per design and budgets **before** observing outcomes.
The browser offers a separate teaching run with 96 compute units and six
screening credits. Choose the experiments yourself, delegate one batch or
delegate the rest. Commit a policy and cite evidence. The score is 70
times one minus posterior expected loss relative to the current best
decision, plus 30 for citing a reproducible full-scale pair. It is not a
count of trials, a truth score or a secure blind test. Inspect CLI reports
locally; imports never feed the browser's acquisition function.

## ODD · entities, evidence and observations

The [campaign adapter](../../public/research/campaign.js) uses the optimizer's
ordered measurement cache and the forecast study evaluator. No clock, worker
pool, workflow or scheduler is added. `prepare` uses the existing adequacy
observables for a separate half-hour synthetic training prefix, eight
history-matching proposals and two ABC-SMC generations of 12 particles
with two replicates. Aggregate duplicate **joint** coordinates, not
independent marginal draws. Worlds cross synchronized versus staggered
sweeps with review effort multipliers 1 and 1.6. The training example uses
a synchronized slow-review prefix. A new synthetic laboratory draws one
unknown world from the resulting mixture, not necessarily the generating
prefix world. Only the grader knows this draw. This is a simulation recovery
exercise, not evidence that running a model identifies real parameters.

The [registered designs](../../public/research/enterprise.js) map each
unresolved question to feasible worker configurations. Each fresh pair
shares an offer stream, policies, horizon and environment except for
adoption. A win means **strictly** positive change in delivered value
minus six points per additional critical miss. Ties favor current practice.
These are illustrative engineering preferences, not dollars. The binary
observation for each question is declared before any run:

| Question | Design | Positive observation |
|---|---|---|
| identify | review: 52 offers/h, one hour | expanded review queue at least 6 |
| discriminate | burst: 30/h, one hour, shared fleet | expanded p95 at least 150 s |
| calibrate | load, rush: 72/h, two or one hours | expanded review queue at least 12 |
| transfer | small, mini: 52 or 60/h, two organizations | expanded review queue at least 12 |
| effect | isolate: 52/h, dedicated fleets | win |
| rank | target, early: 60/h, two or one hours | win |
| rare | quiet, brief: 30/h, two or one hours | at least three expanded critical misses |
| transition | capacity: 72/h, 12 runners | queue increase greater than 8 |

Other cells use four organizations, two hours and shared runners. Missing
or nonfinite measurements are errors, not zeroes. Full-scale, short and
reduced responses each have their **own** six matched development seeds
(shared across configurations for contrasts). We use the Jeffreys-smoothed
frequency `(successes + 0.5)/(n + 1)` per world, not the frequency pooled
across worlds. This plug-in likelihood is uncertain and may be wrong.
Reweight the joint particles by the likelihood of each observed signal.
Raw diagnostics, other endpoints and pilot outcomes cannot update them.
Each v1 state is a projection of the evidence fingerprint, protocol,
frozen manifests and paired observations. Retain the path, including
failed hypotheses, adverse and null effects, rejected alternatives,
number of looks and the remaining budgets. Review SD measures practical
resolution within this finite grid, not global structural identifiability.

## ODD+D · who selects, why, and when to stop

The player or a research agent may propose a registered question; only
the analysis can supply observations. A frozen batch records its reasons,
alternatives, configurations, likelihoods, policies, cost and seeds before
launch. A different proposal requires a new protocol. The planner sees
only development results. At each look it recomputes forecast residuals,
central 80% binary-set coverage, family disagreement, one-step parameter
sensitivity, ranking reversals, instability of paired effects, rare-event
uncertainty, exposure and competitive cost/information intervals. A mean
signed miss over 0.25 in absolute value or undercoverage after at least
two observations is a discrepancy **flag**, not a significance test.

For each possible signal, normalize its likelihood times the current
weights. Information gain is prior entropy minus expected conditional
entropy (bits); grouping by family gives model discrimination. The same
calculation on variance measures resolution of review effort and the
target win probability. For an action, average its utility over the joint
particles. Current practice has constant utility `threshold` (default
0.70), expansion has the full target's win probability. EVPI averages
the best action in each world minus the best prior action. EVPPI allows
one choice per known family or effort group. EVSI instead allows one
choice per signal. It is the expected reduction in regret. Net benefit
subtracts `utilityCost` (default 0.0001 utility units per compute unit)
times marginal cost. Never add financial value. A decision campaign can
stop before using its budget, including when no possible signal changes
the choice.

Delete each common development seed across worlds to estimate jackknife
SEs of gain and EVSI conditional on the target utility table. These are
ranking diagnostics, not inferential bounds. `refinements` optionally
buys additional matched response blocks across **all** worlds for noisy
scores (SE at least half the gain) or uncertain frontier membership.
Charge these as acquisition, not observed outcomes. Use them only for
future likelihoods; never refit an earlier observation or the target
decision payoff from them.

The dashboard reports nondominated feasible singletons and pairs. Chain
conditional gains and EVSI rather than adding overlapping marginal values.
Axes are bits, EVSI, compute, empirical cost, novelty, independent validation
reservation, operational risk and simulated hours. Empirical cost is zero
and independence reservation constant within this synthetic protocol.
Risk is the largest predicted multiple-miss frequency. Diversity averages
distance in load, fidelity, question and topology. Priorities are explicit
heuristics, not a learned reward:

* `random` uses seeded priorities; `lhs` projects Latin hypercube points
  onto available load and horizon cells; `factorial` crosses 30/72 offers
  with one/two hours. `uncertainty` uses predictive Bernoulli variance.
* `information` ranks bits divided by one plus their SE. `decision`
  ranks similarly adjusted EVSI less sampling cost and requires positive
  net benefit. `multifidelity` discounts adjusted bits by one plus
  absolute paired bias plus its SE and divides by cost.
* `hybrid` uses adjusted EVSI for policy, target variance reduction for
  prediction, family bits for falsification, and effect/ranking information
  or review variance reduction for causal exploration. A 0.05 weight on
  adjusted bits keeps a discovery channel open. Divide by cost, discount
  for bias and increase priority for novel cells and validated surrogate
  spread. Uncertainty and hybrid sampling increase with measured residuals,
  reversals, unstable effects and unresolved rare failures, and decay
  with the square root of one plus visits. Overlapping frontier estimates
  earn up to 25% more exploration weight. Prefer a diverse second member.
  Rankings guide discovery only; inspect the individual axes.

One compute unit buys a paired organization half-hour. A full comparison
costs 16, short or reduced 8. Charge one planning unit per executed batch
for simple designs, three for informed selection or four for hybrid.
These are **declared planning allowances**, not measured CPU times.
The common archived preparation cost was 3,264 paired units and 75
single half-hour calibration runs. It is sunk for all strategies. The
short and reduced win-rate biases against matched full targets were
−0.094 (SE 0.189) and −0.333 (0.170). Do not extrapolate those discounts
as a universal correction. Bayesian linear regression uses a unit normal
prior and observation variance 0.08 on configuration win fractions.
Withhold the entire target configuration: RMSE 0.173 across four worlds,
bias −0.165. This is a small configuration check, not independent
confirmation. Beyond training coordinate ranges, flag extrapolation and
disable the screen bonus. A linear score need not be a probability.
The queue screen pools the arrival rate and divides it equally among
four M/M/1 reviewers. Each offer contributes 79.5 expected review seconds
plus 74.5 times the adoption fraction, scaled by the world's review
factor. Sum `utilization / (1 − utilization)` across reviewers, including
work in service. This steady-state screen ignores failed checks, bursts,
heterogeneous adoption and short shifts. Against the expanded target it
**overestimates** the terminal queue by 18.89 changes (SE 3.18 across
six matched seeds, averaging worlds with the development weights).
Independent Phase 5
queue fixtures illustrate benefit, confounding and a bottleneck reversal;
their estimand is different. No transport bias is estimable for those,
retrospective data or prospective pilots. Neither screens nor external
studies are eligible to supply autonomous evidence.

## TRACE · error control, independence and replay

For each bounded signal, win and rare indicator, use two-sided Hoeffding
radii `sqrt(log(2 × tests / 0.05)/(2n))`, clipped to probability support,
with `tests = 3 × designs × maxLooks`. The union bound covers all registered
looks and endpoints under independent paired blocks within a cell. It
does not require independence between endpoints. Stop a cell when the
radius meets `precision` or its cap is reached. Optionally `stopOnDecision`
uses **only direct target observations** when their simultaneous interval
excludes the threshold. Do not report a fixed-sample interval after adaptive
selection. Posterior concentration is not a frequentist stopping guarantee.
Reject off-scope, exhausted, underfunded and negligible-gain designs;
rare cells can still estimate an unresolved probability. State explicitly
when no remaining experiment resolves the question.

To register two independent fixed-endpoint synthetic checks, set
`confirmation` to the number of pairs **per panel** before discovery.
For example `compute: 1152, confirmation: 32` reserves 1,024 units.
Then run `node scripts/study.mjs research confirm private/run.json`.
Replay the complete discovery archive first. Reserve both cohorts
exclusively in `.repotown/research/` before reading either. A failure,
interruption or inconclusive result consumes that reservation. Report
two simultaneous intervals; both must support the frozen decision.
No selection code receives either result. Local exclusivity is not a
global custodian: protect that directory and pre-register the seed and
all planned comparisons externally. A different checkout, deletion or
new seed cannot establish independent human review. Never retry until
success. Keep `--registry FILE` for the Phase 5 pilot chain; only its
lineage and reservation count are exported, never its outcomes. Real
pilots require explicit external authorization and Phase 5 review.
There is no live execution path and no empirical budget is spent.

## TRACE · comparative experiment

The [frozen run](research-benchmark.json) uses four known worlds crossed
with three streams, **64 units per strategy per case**, including selection.
All eight choose one pair at a time. Random, Latin hypercube and factorial
controls disable the information floor so that adaptive observations
cannot change their allocation. Identical worker calls can be reused
but are always charged. Stop rather than buy a fractional experiment.
Only after all policies for a world freeze, evaluate against six new
full target pairs. These are small independent simulation cohorts, not
new organizations or real-world policy truth. The three streams share
that world's endpoint; do not count 12 independent transfer tests.

| Strategy | Spent | Realized bits/sim-hour | Review MAE | Transfer Brier | Regret reduction |
|---|---:|---:|---:|---:|---:|
| Random | 62.0 | 0.041 | 0.109 | 0.164 | 0.072 |
| Latin hypercube | 62.3 | 0.019 | 0.160 | 0.169 | 0.072 |
| Factorial | 61.0 | 0.065 | 0.044 | 0.159 | 0.108 |
| Uncertainty | 56.3 | −0.043 | 0.263 | 0.174 | 0.047 |
| Information | 57.0 | 0.078 | 0.020 | 0.159 | 0.108 |
| Decision | 34.8 | 0.154 | 0.045 | 0.160 | 0.108 |
| Multi-fidelity | 57.0 | 0.078 | 0.020 | 0.159 | 0.108 |
| Hybrid | 62.0 | 0.055 | 0.025 | 0.159 | 0.108 |

Realized bits are the log base two change in mass on the true world,
not entropy decrease. Hours include both arms. The artifact also records
gain per allocated budget, predictive improvement per spent unit, true
family mass, discrepancy flags, first sustained correct selection and
censored failures. Decision sampling stopped early and led per hour;
factorial beat hybrid on that measure. Uncertainty sampling lost truth
mass. **No strategy discovered the quiet-shift rare failure** in this
panel. There is no demonstrated rare-event advantage, external calibration
or general superiority. For default seed 614, nine pairs used 104 units
plus 20 acquisition units, leaving four. Entropy fell from 1.727 to 0.710
bits but increased at one look. A discrepancy remained at high demand.

## Scientific references

[Lindley (1956)](https://doi.org/10.1214/aoms/1177728069) and
[Chaloner & Verdinelli (1995)](https://doi.org/10.1214/ss/1177009939)
motivate expected information and decision utility.
[Settles (2009)](https://minds.wisconsin.edu/handle/1793/60660) and
[Frazier (2018)](https://arxiv.org/abs/1807.02811) discuss acquisition.
[Kennedy & O’Hagan (2000)](https://doi.org/10.1093/biomet/87.1.1) and
[Peherstorfer et al. (2018)](https://doi.org/10.1137/16M1082469)
motivate explicit fidelity discrepancies. For time-uniform inference see
[Howard et al. (2021)](https://doi.org/10.1214/20-AOS1991); this bounded
design uses the simpler finite-look union bound, not a fitted confidence sequence.
