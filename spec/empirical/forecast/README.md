# Forecasts and local interventions · ODD and TRACE

**Question.** Given the inputs at an origin, what paths and adverse outcomes
are plausible? Will an intervention still help under new workloads? A
gain that disappears on held-out blocks, violates a constraint or depends
on perturbation size counts against the decision. No run installs a policy.

## Run and replay

Build with Node 26.15.1+ and `npm run build`. In the [study dashboard](https://githubnext.github.io/repotown/studies.html?cityTime#forecast)
choose a preset, then **Run forecast**. Under **Inspect paths** compare the
base with the reference or a perturbation before replaying it. Downloads
stay local. On the CLI:

```sh
node scripts/study.mjs forecast review --jobs 2 --optimize > review.json
./repotown studies forecast review --evidence > review-evidence.json
node scripts/study.mjs forecast --replay review.json --case 0
node scripts/study.mjs forecast --replay review.json --jobs 1 > replay.json
node scripts/study.mjs forecast ai --checkpoint ai-progress.json > ai.json
# If interrupted, repeat with --resume and the same checkpoint.
node scripts/study.mjs forecast production --shard 0/2 > even.json
node scripts/study.mjs forecast production --shard 1/2 > odd.json
node scripts/study.mjs forecast production --reuse even.json --reuse odd.json > production.json
node scripts/study.mjs forecast ecosystem > ecosystem.json
node scripts/study.mjs forecast maintainer > maintainer.json
node scripts/study.mjs forecast automation --jobs 2 > automation.json
node scripts/study.mjs forecast campaign-portfolio --jobs 2 > campaign-portfolio.json
node scripts/study.mjs forecast centralization --jobs 2 > centralization.json
node scripts/study.mjs forecast epidemic > epidemic.json
node scripts/study.mjs forecast friday --checkpoint friday-progress.json > friday.json
node scripts/study.mjs forecast blind --jobs 2 > blind.json
node scripts/study.mjs forecast governor --jobs 2 > governor.json
node scripts/blind-investigator.mjs blind.json 0.4 0.6
```

`--evidence` adds an opt-in view of the same forecast's prediction bands,
block-normal mean intervals, Monte Carlo standard errors, stopping history
and outcome-specific sensitivity diagnostics. It leaves the forecast,
optimization and historical archives unchanged; full replay reproduces the
view when present. Bands describe simulated paths conditional on the
declared inputs, not verified real-world coverage. With interim precision
monitoring, ordinary mean intervals are descriptive whether the run stops
early or reaches its budget; a final-only precision look does not stop
early. Only the separately reported precision-target `simultaneous95` is
stopping-adjusted. Replay updates the original evidence view's former generic
adaptive-stopping label to reflect what occurred. The view records the
declared source, origin, kind and calibration label, but does not authenticate
them: claim scope is unestablished and external validation is unknown. A label,
digest, or computed simulation result alone is not empirical or independent
intervention validation. Partial shards cannot produce this view.

The [centralization forecast](v1/centralization.json) nests three
enterprises within each of eight parameter draws. See the
[paired migration contrast and variance decomposition](../centralization-dividend.md#nested-forecast-and-frozen-policy).

**Promote an existing study.** Save this as `queue.json`, then run
`node scripts/study.mjs forecast queue.json`. No new simulator is needed.
The [built-in specifications](../../../public/forecast/examples.json)
use exactly this interface. A `study` can also be a portable catalog entry
such as `{"id":"short","template":"dummy","steps":6}`. Its selected arm
and step limit apply. Forecast sampling replaces the study's seed panel.

```json
{
  "version": 1, "study": "dummy", "arm": "Two reviews per day",
  "origin": "Monday before intake", "kind": "projection", "horizons": [1, 3, 6],
  "controls": {"capacity": {"value": 2, "integer": true, "min": 1, "max": 3, "cost": 1}},
  "reference": {"capacity": 1}, "factors": {},
  "outcomes": {
    "queue": {"metric": "waiting", "op": "terminal", "direction": "min", "unacceptable": 3},
    "firstPeak": {"metric": "waiting", "op": "time", "threshold": 4, "direction": "max"}
  },
  "sampling": {"method": "mc", "blocks": 32, "looks": [8, 16, 32], "seed": 61, "maxTrials": 128,
    "precision": {"outcome": "queue", "range": [0, 6], "halfWidth": 2}},
  "sensitivities": [{"kind": "delta", "x": "capacity", "steps": [1], "outcome": "queue"}],
  "risk": {"level": 0.9, "quantiles": [0.1, 0.5, 0.9]}
}
```

## Entities, initialization and scheduling

1. **Study** resolves a trusted, typed recipe and isolates each simulation in
   a [CracktroSim worker](../../../public/cracktro/studies/study.js). Origin
   describes the information cutoff; it does not change the model clock.
   `initial` supplies worker initialization fields, not arbitrary world saves.
   `fixed`, `controls` and `factors` are distinct flat overrides of arm
   config. A control has `value` and either bounds or categorical `values`.
   `reference` replaces controls only. Missing measurements, sentinel
   observations, invalid configs and version mismatches fail closed.
2. **Forecast** draws a block, then runs each matched config on identical
   streams. [The kernel](../../../public/forecast/engine.js) takes an evaluator
   returning one numeric state per step; [the adapter](../../../public/forecast/study.js)
   supplies the recipe, version checks and worker. Load CracktroSim's
   `sim.js` as a classic script in a browser or import it in Node for
   `statistics.normalQuantile`. The built-in scalar Monte Carlo service
   pairs scalar input slots; this design pairs whole worker paths instead.
   Observe every step after advancement, without draining unfinished work.
3. **Sensitivity** reuses those paths and the compiled perturbation stencils.
   Differences are matched within rows, then averaged within blocks. No
   observation is paired by completion order. Quantiles are not averaged
   across blocks.
4. **Optimization** uses a separate design and the existing optimizer's
   sensitivity search, archive and matched comparisons. See below.

`outcomes` bind a public numeric `metric` or a `weights` map of coefficients
for a linear combination of metrics. `op` is `terminal`, `sum` (step
observations, not an integral of increments), `min`, `max`, `crossing`
(ever at or above `threshold`), `duration` (count of such steps), `time`
(first such step, capped at horizon with `byDeadline` reported separately)
or `recovery` (steps from first breach until back below, censored at
cutoff; zero without breach). Use a companion crossing outcome for exposure.
Do not sum counters that are already cumulative unless that is the objective.

`direction` specifies which tail is adverse. `unacceptable` is a strict
upper limit for `min`, lower limit for `max`. `risk.level` sets the central
prediction band's coverage and adverse VaR confidence. Quantiles interpolate
order statistics; VaR inverts the empirical loss CDF, and expected shortfall
includes fractional boundary mass. Both are in outcome units. `delta` in
reference comparisons is signed benefit, with positive meaning better.
Downside is the mean positive part of reference minus policy benefit.
Prediction bands describe paths, not uncertainty in their mean. Outcome
variance is the pooled mean squared deviation plus the squared block SE
of the mean, not an independent-path correction on nested repeats.

## Inputs, decisions and uncertainty

Use `kind: "projection"` for assumptions, `"stress"` for exploratory
designs or `"calibrated"` with `calibration` naming the independent fit.
This label records provenance, not evidence of calibration. Each uncertain
field declares `uncertainty`: `structural` and `parameter` are drawn jointly
at the outer point, `aleatory` at each nested repeat. Optional `mixture`
rows `{id,weight,config}` select a structural scenario per outer point.
Use a separate binding for the model switch. Explicit `stress` cases
`{id,seed,config}` must set every factor and never enter probabilistic
averages. No scenario weights are inferred from observed outcomes.

* `normal` uses `mean,scale` (standard deviation); `uniform` uses `mean,scale`
  (half-width); `integer:true` rounds after transformation. `empirical`
  samples `values` with replacement using optional positive `weights`.
  Specify `correlation` in **factor declaration order**, on the latent
  Gaussian scale. Cross-level correlation is rejected. The archive reports
  realized Pearson correlations after transformation (null for categorical
  or constant variables). Associations with outcomes and paired benefits
  are screening statistics, not causal importance or Sobol indices.
* `sampling.blocks` independent randomizations each have `points` outer
  points and `inner` repeats (both default one). `mc` uses independent draws,
  `stratified` stratifies the first coordinate, `lhs` all coordinates, and
  `halton` uses independent random shifts of low-dimensional radical inverses
  (up to 16 dimensions). Use multiple points and smooth responses for QMC;
  discontinuous decisions can erase its advantage. The effective sample size
  `n` for inference is the number of independent blocks, **not** the number
  of paths, days, workers, strata or perturbations.
* Random addresses contain the root, block, point, repeat and stream name,
  never arm or worker. `exogenous` seeds the legacy study; `streamBindings`
  maps config keys to `population`, `workload`, `npc`, `incident`,
  `intervention` or `exogenous`. The AI study keys issue domains by day/item
  and skills by person/task with distinct seeds. `eventUniform` also accepts
  a stable event ID and subdraw. No sequential draw after a branch can change
  an addressed event. A common seed **alone** does not guarantee this for a
  worker that consumes a variable number of draws; audit new bindings.
* `maxTrials` caps the worst-case number of worker paths. Identical config
  arms within a row execute once. Shards use zero-based block index modulo
  shard count. Resume validates the exact source digest, recipe, spec,
  row inputs and path shape. Use trusted archives only. Signals cancel
  between trials; complete batches checkpoint atomically. Reuse rejects
  duplicate blocks and computes missing ones. Aggregation follows index
  order. All paths are retained, so memory and checkpoint size grow with
  observations, not just with the number of statistics.
* Predeclare increasing `looks` ending at `blocks`. For one bounded terminal
  mean, `precision` requires a justified range and absolute half-width.
  At each look take the tighter of Hoeffding and two-sided empirical
  Bernstein radii, dividing 5% across both methods and all looks. The
  running sample variance uses whole blocks. Only `simultaneous95` on this
  target is stopping-adjusted. Unbounded, tail and Greek inference uses a
  fixed budget; secondary intervals after adaptive stopping are descriptive.
  Adaptive mode cannot run as uncoordinated shards.

### Submodels: Greeks and dependence

`sensitivities` select an `outcome`, optional observation `horizon`, `kind`,
and positive `steps`. Use `x` for a control or factor location (`delta`,
`gamma`, `elasticity`), distribution scale (`vega`), or first factor of a
`correlation` pair with `y`. `crossGamma` bumps two numeric controls or factor locations at the four
corners of a square. `theta` reuses the same path at earlier/later
horizons. For `contrast` specify a control and `to`, not a step: the result
is the raw switch effect. Central differences divide by twice the step,
second differences by its square, and cross differences by four times its
square. Integer differences describe finite moves, not smooth derivatives.

`functional` defaults to `mean`. `probability` differences paired indicators
at or above `threshold`. `quantile` and adverse `shortfall` require `p` and
recompute each bumped functional in each paired whole-block resample;
`elasticity` likewise recomputes the derivative times input divided by
baseline response. Undefined ratios remain unresolved. Linear intervals
are nominal normal approximations using block SE; nonlinear ones are
percentile bootstrap intervals (`sampling.draws`, default 500). Small panels,
rare events and atoms especially need more independent blocks. Diagnostics
flag intervals spanning zero, disjoint step intervals, sparse jumps, steep
step dependence, domain boundaries and adverse curvature. These are local
warnings, not tests for global smoothness. Rank only comparable units.

**Attribution.** Vandendorpe (2026), [An efficient algorithm to compute
correlation Greeks](https://www.risk.net/journal-of-computational-finance/7963154/an-efficient-algorithm-to-compute-correlation-greeks),
Journal of Computational Finance 29(4), describes changing one Brownian
trajectory per pair. Only the public highlights and abstract were available.
That principle is implemented; the [dual-vector construction](../../../public/forecast/correlation.js),
feasibility check, temporal filter and application to a copula below are
independent derivations, not a transcription or verification of the paper's
equations. No adjoint differentiation or portfolio-specific speedup is claimed.

For a lower root `L`, let `u,v` be columns `i,j` of its inverse, computed by
cached triangular solves. Their inner products with the rows are unit
coordinate vectors. Changing row `i` to `L[i] + h*v + a*u` leaves every
other row untouched and changes only its covariance with `j` by `h`.
Choose the unit-length solution continuous at zero, retaining the sign
of the conditional Gaussian residual. With `c = 1/|u|`, `g = c dot(u,v)`,
the residual squared is `(c+h*(g+|v|))*(c+h*(g-|v|))`. Thus the open
interval for `h` is `(-c/(|v|+g), c/(|v|-g))`. The code rationalizes the
root difference and rejects singular or ill-conditioned inputs; it never
projects to a different matrix. An unchanged row reuses the exact same
latent sample. Applying the same stationary AR(1) filter to independent
innovation vectors preserves the other paths at all times. This helper
does not turn static worker config fields into dynamic controls.

Set `method:"full"` on a correlation request to refactor both matrices
on identical independent normals. For dimension `d`, each extra row stores
`d` doubles versus `d*d` for a refactor, excluding the common base and cached
dual columns. Reusing base draws saves stochastic input work, **not** an
agent simulation when its config actually changes.

### Intervention selection

`--optimize` freezes up to `optimization.proposals` one-control moves from
final-horizon mean Delta and contrasts ranked by predicted signed benefit
per unit cost. A categorical switch costs one unit even for numeric labels.
Each candidate and baseline gets full simulations on a fresh development
panel. Mixture strata are crossed on common blocks and weighted by mass.
The objective is mean matched benefit plus `downside` times the negative
part (signed) of lower-tail CVaR within each block. With one path per
block this penalizes individual losses. Each `constraints` row specifies
`outcome,maxProbability` for its adverse event, checked per stratum.
Only feasible challengers compete if any exist. A failed search retains a
reviewable loser, never a deployment. `survives` requires satisfied empirical
limits and positive lower paired score bounds in both validation and held-out
panels. This is not a confidence bound on the chance constraints. Calibration,
the pilot, search, validation and final evaluation must not share samples.

## Evidence and limits

The [archives](v1/) use the JSON shape returned by the CLI: `identity`,
`blocks[].rows[].arms[]` (base first), `stress`, `forecasts`, `greeks`,
`dependence`, `constraints`, `history` and optional `optimization`.
`examples` index flattened rows, and each Greek's `terms` index arms.
Retain the original code and Node version: the digest identifies the
implementation even for uncommitted sources. Full replay compares everything
except source labels. `--case` regenerates a row and verifies all matched
paths before returning worker states.

| Conditional pilot | Mechanism, units and result |
|---|---|
| [The Security Marketplace](v1/market.json) | [Shared funding](../security-marketplace.md), 30 synthetic days. Four marginal staffing choices at 30 credits each. An additional triage engineer avoided 9,967 customer-days on average in 12 held-out pairs. |
| [Observability](v1/observability.json) | [Incident observability](../observability.md), quarter-hours. Eight independent blocks: mean 81.125 failed requests at hour four, 90% band 8–303.7. The held-out head-sampling proposal violated both limits in half the trials, versus a 25% allowance. **Not safe.** |
| [Review](v1/review.json) | [Review gates](../review-gates.md), eight-hour steps. Random initial PR count, staffed review and repair. First-review latency is averaged over all PRs, capped at cutoff. Eight blocks: final mean backlog 4, 90% band 1–7. One-person Delta −1.25 PRs; throughput Gamma −0.25 and demand Vega −0.313 are unresolved. Five vs three staff: held-out benefit 2, bootstrap interval 0–4. **Not established.** |
| [AI](v1/ai.json) | [AI trust](../ai-trust-odd.md), days. Give more authors the delegate playbook, not compulsory adoption. Productivity scales elapsed agent edit time inversely, not checks; verification minutes and defect density vary. Day-four net cross-Gamma −1.49 (SE 3.65). In case 3, with 15 verification minutes, two reviewers and 124% speed, adding a second eligible author lost 46.27 net units. Case 1 gained 24.46; one case is not a regime rule. |
| [Production](v1/production.json) | [Price of Success](../price-of-success.md), daily cutoffs. Roadmap intake creates deployment pressure, not forced releases. Vary the failure hazard and night paging. Report cumulative incident hours through cutoff, unresolved incidents and whether sampled error-budget use reached one. Six LHS blocks: hazard/pressure correlation Greek −1.11 incidents per latent correlation unit (SE 0.41); realized correlation 0.323 vs latent 0.4. Intra-day crossings can be missed. |
| [Ecosystem](v1/ecosystem.json) | [Fragile ecosystem](../fragile-ecosystem.md), whole networks, days. Compare a hub with preferential attachment; correlate a bad release and upstream departure. Six blocks: disruption correlation Greek −10.42 (SE 10.42); downstream capacity Delta 0.8 migrations per minute/day. No claim about observed package networks. |
| [Maintainer](v1/maintainer.json) | [The Trusted Maintainer](../trusted-maintainer.md), days. Eight matched stress blocks vary burnout and growth. Independent review plus a 40% reserve reduced mean day-14 exposure by 2,588,231 customer-minutes versus neither intervention, with one more false suspicion per clean trial on average. No inference about incident prevalence. |

Run `node scripts/forecast-benchmark.mjs` and `node --test test/forecast.test.mjs`.
See the [archived benchmark](v1/benchmark.json) for the estimates and timings.
On Node 26.15.1, 8,192 common paths, 16 dimensions, correlation 0.4 and
step 0.01, the product plus linear exposures has exact derivative 1.
The row estimate was 0.9942 (SE 0.0176), full 1.0479 (0.0418).
Observed variance was 2.53 vs 14.35 (5.68 times smaller for this payoff,
not universal). Two signs of 120 pairs stored 30,720 vs 491,520 extra
root bytes. One local run took 1.9 vs 25.4 ms setup and 10.3 vs 71.4 ms
for the first pair's evaluation including the payoff; timings are host
dependent and exclude base draws and all town work. Across 256 independent
quadratic trials per size, nominal 95% coverage was 92.6%, 95.3%, 95.3%
at 32, 128 and 512 paths; mean SE fell from 0.353 to 0.088. Tests also
cover linear shifts, threshold probabilities, mixed derivatives, quantiles,
shortfall and a two-day exhaustive queue (mean backlog 1.375, 0.375, 0
at capacities 1, 2, 3).

`node scripts/empirical/forecast.mjs` fits the existing calibration only on
the [cohort](../cohort.json)'s earlier training repositories. The three
later validation repositories have only one week each. At each of 12
origins (Tuesday–Friday), bootstrap only prior observed days of that
repository; seasonality is the training weekday, not a fictitious prior
week of the same project. Compare one-day merge counts, 90% interval
coverage, empirical CRPS, Brier score for at least one merge, and absolute
error minus persistence. [Results](v1/backtest.json):

| Method | Coverage | CRPS | Brier | Paired absolute error |
|---|---:|---:|---:|---:|
| Historical bootstrap | 0.667 | 1.556 | 0.109 | −0.382 |
| Persistence | 0.333 | 1.917 | 0.083 | 0 |
| Training weekday | 0.250 | 1.833 | 0.458 | +0.333 |
| Existing calibration | 0.250 | 2.250 | 0.306 | +0.444 |

These dependent origins are a pipeline check, not independent evidence
of forecasting skill. Coverage falls short. No calibration transfers to
the four pilots. Method background: Glasserman (2004); Broadie & Glasserman
(1996) on simulation derivatives; McKay, Beckman & Conover (1979) on input
designs; Sobol (2001) and Saltelli et al. (2008) for the distinction from
global sensitivity; Gneiting & Raftery (2007) on proper scoring rules.
