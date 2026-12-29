# The Monoculture · ODD+D and analysis registration

**Purpose and patterns.** Do ten automated reviewers provide ten independent
opinions? Expect positive within-error dependence, fewer effective opinions
and larger aggregate losses under common ancestry. Against: unchanged
co-miss and loss distributions under a matched change of ancestry. A model
label is observable; the mapping from shared ancestry to risk is assumed.
This is a synthetic mechanism experiment, not a vendor benchmark.

**Entities, state and scales.** Twelve repositories across two organizations,
one scheduled change each per month for 24 months. Producers, review panels,
tests, security and recovery checks use installed stacks. Track assignments,
versions, expertise, paid migrations, lessons, delivery and outstanding incidents.
One in four repositories has triple business weight. Currency is illustrative.

**Processes and scheduling.** Start each month with last month's visible
reports; choose stacks and roll out releases; pay upkeep; admit work subject
to budget. Run blinded challenges separately from production. Queue escaped
errors, charge for unresolved exposure, then verify recoveries in FIFO order
up to capacity. No free drain at the cutoff. Record cumulative end-of-month
states, not independent monthly samples.

**Design concepts and decisions.** Local owners compare perceived reliability,
compatibility, switching cost and the benefits of shared maintenance, hiring,
expertise and purchasing. Central assignment overrides local choice; preferred
options bias it. The governor uses installed ancestry, criticality and past
signals, never future failures, hidden causes or probe labels. Learning can
transfer across repositories through shared memory. Selection feeds back
through use and forgetting. Compare costs including alternatives and reserve.

**Initialization.** No backlog, no warm-up; standard stack or seeded local
incumbents. Same seed, calendar, intake and execution addresses across arms.
No commercial provider names or empirical reliability claims.

**Inputs.** [Frozen recipe](../../public/cracktro/studies/monoculture.json),
[worker](../../public/cracktro/studies/monoculture.js),
[investigation](https://githubnext.github.io/repotown/cracktro/#com-monoculture).
Run `npm run build`, `node scripts/study.mjs run monoculture --jobs 2`,
`node scripts/monoculture.mjs` and `node scripts/study.mjs forecast monoculture`.

**Submodels and estimands (registered before simulation).** Primary contrast:
Copies vs Independent stacks on blinded known-error probes at fixed individual
miss probability 0.25. Estimate effective count by equating the variance of
the panel mean to that of independent Bernoulli votes with pooled marginal
probability. Also measure all-miss, pair and triple miss, agreement, detection
by prefix and production escapes. Reject marginal or pair/joint calibration
errors above 0.01 absolute or correlation errors above 0.03 in 100,000 trials.
Compare Gaussian factors, independent executions and common shocks.

* Use the eight registered seeds as paired enterprise blocks. Run the full
  32 cells (split bits 1 model, 2 harness, 4 evidence, 8 infrastructure,
  16 memory), common intake and equal execution counts. Report average
  split-minus-shared effects. Repeat selected policies crossing two levels
  each of size, turnover, adoption, novelty and dependence. Also compare
  equal operating envelopes, counting displaced work.
* Compare the five unchanged Centralization Dividend annual baselines with
  incremental verified-delivery losses at varying common shock strength.
  Report the loss price that exhausts the ownership gain, not a universal
  break-even point. Screen widths 1, 2, 3, 5 and 10 for cost, delivery and
  loss; prefer the cheapest within 10% of minimum mean loss retaining 95%
  of reference delivery. Test the frozen choice and governor separately.
* Independently stress 512 enterprises (seeds 10000–10511), report worst
  5% expected shortfall with enterprise bootstrap intervals and paired
  mean differences. No extrapolation to more extreme quantiles. Material
  delivery harm means a decline above 5%. Exploratory: compare predictive
  association of layer concentration with loss, assess parameter recovery
  from incomplete probes vs paired observations and propagate weights.
  Intervals quantify simulation variation, not structural uncertainty.

## Reproduction and observation boundary

The [observations](monoculture-results.json) contain the registration ID,
ordered seed and column vectors, per-enterprise outcomes, prefix benefits,
layer profiles, sensitivity cells, calibration and stress summaries.
Regenerate with `node scripts/monoculture.mjs --write`. The worker and analysis
use [one engine](../../src/engine/monoculture.js). The [forecast archive](forecast/v1/monoculture.json)
uses the standard [forecast contract](forecast/README.md); regenerate with
`node scripts/study.mjs forecast monoculture --optimize --jobs 3` and redirect
stdout to a new file. Recheck a scenario with `node scripts/study.mjs forecast
--replay spec/empirical/forecast/v1/monoculture.json --case 0`. The first
run used Node 26.13.1 on the development checkout based on `1f96b16`;
use the repository's supported Node version for new runs.

In [the atlas](https://githubnext.github.io/repotown/studies.html?cityTime&arm=Shared%20evidence&seed=7#monoculture)
choose a layer, technology and month. The material DAG records replacements
rather than overwriting deployments. Each material is identified by its name
**and** inputs. Follow version → family → provider → inference, workflow →
implementation → harness/skills, evidence → connector → MCP, knowledge →
rubric → grader, or infrastructure → pool/environment/store. Each footprint
counts distinct repositories once for business weight and each affected
deployment for replacement cost. These are installed dependencies, not
proof of failures. Verification and co-miss panels summarize probes in the
currently affected repositories through that month, not attribution to the
selected component. Download the timeline to inspect the underlying events.
The control room also measures actual simulated session bills at its own
cutoff; the Episodes overlay is explicitly a separate synthetic scenario.

### Dependence contract

`dependence(seed, model)(execution, shares)` in
[dependence.js](../../src/engine/dependence.js) returns a uniform variate.
Use a stable unique execution address and nonnegative shares summing to at
most one. Reuse a **factor address**, not an execution ID, for a common cause.
A version key persists until replacement; a pool key may expire every hour.
Sampling order and cache eviction do not change results. Compare the result
with a failure probability. Operational code receives receipts and decisions,
never draws, factor realizations or counterfactuals.

* Independent ignores shared factors. Gaussian uses independent normals,
  weights equal to square roots of variance shares, an idiosyncratic residual
  and a normal CDF. Latent correlation is the dot product of loadings, **not**
  the correlation of the thresholded failures. At half probability the joint
  target is `1/4 + asin(rho)/(2*pi)`.
* Shock uses a Marshall–Olkin common shock copula: take the first exponential
  clock, rates equal to shares with the remainder private. Total rate is
  one. Its exponential CDF is uniform. For equal marginal `p` and shared rate
  `s`, joint failure is `2p - 1 + (1-p)^(2-s)`. Unlike the Gaussian case,
  conditional failure approaches `s` as `p` approaches zero. Use only when
  a common event can simultaneously invalidate independent executions.
* Validation uses three executions, one common root (0.2), a branch shared by
  the first two (0.4), and a separate branch for the third. The diagonal
  checks marginals; every pair has a joint target and Bernoulli correlation
  target. See `validation` and `test/monoculture.test.mjs`. Tail and independent
  validations use 0.25; Gaussian uses 0.5 for an analytic reference. This
  tests the sampler, not the realism of assigned shares.

The study uses shock shares of 3% enterprise-month, 8% provider-month,
12% family-cue, 12% version, 3% repository-month, 12% workflow-month,
10% memory-cue, 25% evidence-month and 15% pool-month, all multiplied by
`strength/100` (default 0.8). Producer, review, test, security and recovery
use the same keys for shared materials. "Independent stacks" still shares
calendar and repository factors. `commonShare` (0–100) opts ownership
campaigns into shared failure tickets and the Arms Race / Security Governor
into shared batch blind spots. Production accepts an optional
`dependenceProfile: {seed, model, pool, share}` (fraction) at construction
and journals it. Without these options historical random streams are unchanged.

### Decisions, learning and costs

Every month a repository receives one offer. Adoption and novelty are
exogenous (100% and 25% by default). A familiar cue repeats from eight
categories; novel cues are unique. An automated producer errs with probability
0.20 or 0.32 on novel work. Reviewers reuse the same addressed opportunity
for a blinded known-error probe and for the actual decision if an error
exists. A detected error creates a six-month lesson for each participating
memory, reducing the threshold on a repeat to 0.16. Unlike the full Digital
Immune System this abstracts away discussion, dispute and publication delays.
Blinded probes always use 0.25, **not** the conditional miss probability after
selecting only actual producer errors. No probe enters the learning policy.

Any detection blocks an error by default. Majority requires a strict
majority of misses to pass; specialists route by cue; escalation buys a
human check on novel or critical passes (0.12 miss). Remaining errors need
test and security misses (0.70 and 0.75) to escape. Humans alone have 0.15
error and 0.20 miss. No false positives or repair lead time for caught
errors. Clean or corrected changes count as productive delivery. Every escape
is reported by the next decision. Loss is unresolved business weight summed
over months, including the opening month. The largest simultaneous new
loss is a coincidence measure, not proof of a single cause. Two recovery
slots retry failures (0.25 miss) at the back of the queue. A paid reserve
uses a different stack only for overflow. Saturation is the fraction of
months exceeding staffed capacity.

Local owners start with one of four incumbents. Score = volume discount
`4v/N` + hiring `log(1+v)` − shared maintenance `3/(1+v)` + 12 times
smoothed clean rate `(uses-failures+3)/(uses+4)` + seeded fit [0,12) +
expertise − switching cost (8) + preferred bonus (6 for two options).
Expertise grows by 0.4 to six while used and decays 25% per idle month.
Central assignment fixes the base instead. Releases arrive every four
months, rolled out immediately or by repository cohort. Versions keeps
up to three generations. The governor limits identical model/evidence/pool
seats to 50%, separates critical or recently affected panels from production,
splits their harness and memory as well, and staggers upgrades over at least
three cohorts. These are installation limits, not statistical guarantees.

Monthly costs: 0.4 upkeep and 0.2 validation per distinct family, implementation,
pool, memory and evidence source, plus 0.15 integration and 0.1 retention
per additional resource beyond five. Reserve costs four per slot. Upgrades
cost one quarter of switching; changing base or rebalancing width costs a
full switch. Automated work costs `4 + reviewers - v/N`, plus four for
escalation coverage; manual work costs 20. Book fixed costs first, then
admit in stable order until funds run out. Deferred offers are counted,
not silently retried. The editor fixes 320 credits/month; `limited` uses
235. `sameSpend` holds both actual cost and processing throughput fixed
for Shared evidence vs Shared instructions. Successful delivery is an
outcome, not a matching variable.

### Measurement and uncertainty

`miss` pools individual probe votes, `pair` and `triple` sample distinct
seats without replacement within a probe, `conditional` divides pair by
miss, and `joint` counts incorrect unanimous panels. `actualMiss` conditions
on a producer error. Effective count is `p(1-p)/Var(fraction missing)`;
it is not a guarantee of detecting at least one bug. Estimate within each
enterprise, then average; no clipping. Undefined denominators use −1 in
numeric worker state and are excluded in summaries. Prefix benefits count
first detections. For each layer, HHI sums squared seat shares, entropy
uses natural logs, effective diversity exponentiates entropy, exposure is
the largest share, overlap excludes self-pairs, and critical HHI weights
seats by business impact. The profile describes the cutoff installation.
`associations` are descriptive Pearson correlations across factorial cells
and seeds. For a separate exploratory prediction check, freeze mean largest
simultaneous new loss at each of the two observed HHI levels per layer.
Score each single-layer predictor against the unconditional training mean
on all 32 portfolios for each of 16 new seeds (20000–20015). Pair mean
squared errors within seed. This tests new enterprises, not new HHI levels.

Within each of eight seeds contrast the 16 paired settings of the other
four dimensions. For the environment cross, compare Governor to Copies
at 6/24 repositories, 2/6 months per release, 50/100% adoption, 10/60%
novelty and 40/95% strength. Resample enterprises (1,000 paired bootstrap
draws); the independent stress population uses 95% strength, 60% novelty
and 500 draws for the worst 5% mean, integrating a fractional boundary.
Do not interpret 25.6 tail-equivalent observations as catastrophic-risk
precision. No multiplicity correction; secondary screens are exploratory.

For identifiability, generate 500 independent paired challenges at each of
four shared rates. Under random deletion of one vote per pair every rate
has identical marginal likelihood. With both votes, fit the exact three-cell
likelihood (zero, one or two misses) on the same uniform grid. Use enterprise
calibration's `posterior` mixture for an independent weighted loss forecast.
This recovers **total** sharing under the assumed shock family, not which
layer caused it. No telemetry from actual companies was used.

## Findings · 2026-12-29

These are conditional results, not estimated industry parameters. Each
row averages eight enterprises, **not** 2,304 independent challenges.

| Portfolio | Effective opinions | All miss a probe | Miss given production error | Loss | Clean deliveries | Credits |
|---|---:|---:|---:|---:|---:|---:|
| One reviewer | 1.00 | 28.52% | 76.62% | 903.8 | 228.5 | 1,344 |
| Ten copies | 1.26 | 24.35% | 77.19% | 900.4 | 229.0 | 3,936 |
| Version skew | 1.37 | 21.53% | 73.34% | 853.5 | 235.3 | 3,936 |
| Models only | 1.78 | 17.23% | 61.38% | 461.9 | 247.6 | 4,120 |
| Shared evidence | 4.31 | 7.34% | 44.60% | 174.8 | 269.8 | 6,935 |
| Shared instructions | 5.04 | 4.77% | 36.27% | 62.6 | 276.1 | 6,935 |
| Independent stacks | 8.20 | 1.17% | 30.18% | 17.8 | 284.8 | 7,118 |
| Governor | 2.34 | 7.07% | 46.24% | 77.9 | 272.9 | 4,699 |

1. **How many opinions?** Ten copies gave 1.26 variance-equivalent
   opinions. The first three seats added 71.48, 3.99 and 0.17 percentage
   points of detection; the remaining seven added none in these seeds.
   Copies agreed unanimously on 67.27% of probes, including 24.35% wrong.
   Under a naive independence calculation the assumed 25% marginal would
   imply fewer than one all-miss per million. The realized marginal was
   28.51% for Copies and 24.43% for Independent stacks: persistence makes
   this small panel noisy. The latter gained 6.94 opinions (paired 95%
   interval 5.41–8.37) and reduced all-miss by 23.18 points (16.10–31.08).
2. **Which layer?** Separating the model bundle (provider, family and
   version together) had the largest factorial mean loss reduction:
   455 weight-months (147–830), followed by evidence, 176 (77–272).
   For predicting the largest simultaneous new loss, evidence HHI had
   the highest observed correlation (0.34 vs model 0.25). Model and
   provider HHI are indistinguishable in this design. Held-out prediction
   error fell from 35.49 to 31.81 for evidence (difference −3.68, interval
   −8.24 to +0.14) and 31.93 for infrastructure (−3.56, −6.05 to −0.97).
   Knowledge alone did not improve prediction. A split can leave
   concentration at another layer; no universal ranking follows.
3. **When is centralization unfavorable?** Keep the [original five
   ledgers](../experiments/2026-12-29-centralization-dividend.json)
   and subtract an additional price per unresolved verification
   weight-month. Pair 100 repositories, 17 slots and 12 months with
   Local→local choice, Templates→models only, Reusable→shared instructions,
   CAO→copies, Hybrid→governor. These mappings are scenarios, not properties
   forced by ownership. The CAO dividend is $117,919 before this surcharge.
   With 80% sharing its extra exposure averaged 365.75; above about **$322**
   per unit the mean advantage reverses. The exposure interval (−217 to
   980) crosses zero, so the threshold is **not** identified precisely.
   At 0% there was no differential loss; at 40% and 95% the illustrative
   prices were $249 and $335. Do not infer a monotone frontier. This is
   a sensitivity overlay, not a second charge for existing downtime or a
   conversion of simulation credits to dollars.
4. **How much is enough?** Five stacks met the screen (5,486 credits;
   284.75 deliveries); ten cost 1,632 more for the same mean delivery.
   Five had mean loss 28.38 on independent stress seeds, worst-5% mean
   207.25 (166–262). That tail accounted for 36.5% of loss. We did not
   reselect the width on those seeds. The separate local forecast optimizer
   also nominated five but **did not validate** the proposal. This is a
   screen, not a deployment recommendation.
5. **Can models compensate for shared information?** Only partly. With
   identical model HHI (0.10), sharing evidence raised joint misses from
   1.17% to 7.34%. On slide seed 7 at month 24 those rates were 0.7% vs
   8.7% and effective counts 9.40 vs 2.84. Separating memory alone left
   22.74% joint misses. The economic benefit of separate verification
   depends on whether avoided losses justify integration and upkeep.
6. **What do alternatives cost?** On 512 independent stress enterprises
   the reserve cost 96 credits in two years, served 9 overflow attempts
   on average, and avoided 43.10 weight-months (39.36–47.28) versus the
   same policy without reserve. It pays on mean exposure above 2.23 credits
   per unit, excluding other benefits. Separating all ten stacks cost
   3,182 more than copies on the main panel.
7. **Does governance preserve delivery?** Under stress the governor
   delivered 267.85 vs 223.02 for copies (difference +44.83, 42.98–46.88)
   at 852 more credits. Worst-5% mean loss fell from 2,136 (1,978–2,299)
   to 289 (255–335). Mean loss was lower in all 32 crossed contexts.
   With a 235-credit monthly ceiling, governed delivery was 271 vs 229
   for copies but only 156.5 for full diversification. A low loss from
   processing fewer changes is not a resilience gain.

### Projection, validation and limits

The archived 288-run forecast has 16 outer blocks and two inner draws,
75:25 scenario weights for two vs one recovery slots, uniform novelty
10–50% and assumed sharing 60–80%. At width three, mean 24-month loss
was 25.41 (9.33–41.49). Reusing evidence added 132.13 and pooling all
providers added 38.13. The centered ±10-point sensitivity was +0.66 loss
per sharing point. Twice as frequent releases added 7.84 (−6.67 to 22.36);
doubling switching cost added 120 credits. The width-five contrast was
−4.47 (−14.58 to 5.64). These are matched perturbations, not causal
estimates from production.

All three 100,000-case matrix checks met tolerance. For the 60% shared
pair, observed vs target joint were 0.0634 vs 0.0625 (independent), 0.3530
vs 0.3524 (Gaussian) and 0.1693 vs 0.1685 (shock). With both votes retained,
all four discrete synthetic truths were posterior modes. With one removed,
the mean stayed 50% for every truth. That is a demonstration of missing
information under a correctly specified likelihood, not general recovery
of arbitrary dependence graphs. Latent severity, false positives, realistic
release calendars, long repair delays and endogenous demand could all change
the rankings. Do not optimize or mandate a real portfolio from these runs.

### Research foundations

* Knight & Leveson (1986), *An Experimental Evaluation of the Assumption of
  Independence in Multiversion Programming*: assign the same cases to every
  implementation and measure coincidence rather than multiplying marginals.
  Eckhardt & Lee (1985), *A Theoretical Basis for the Analysis of Multiversion
  Software Subject to Coincident Errors*, and Littlewood & Miller (1989),
  *Conceptual Modeling of Coincident Failures in Multiversion Software*:
  condition on case difficulty and distinguish population from individual
  failure. Kuncheva & Whitaker (2003), *Measures of Diversity in Classifier
  Ensembles and Their Relationship with the Ensemble Accuracy*, motivates
  comparing diversity, double faults and decision rules separately.
* Marshall & Olkin (1967), *A Multivariate Exponential Distribution*, and
  Nelsen (2006), *An Introduction to Copulas*: contrast competing common
  shocks with a Gaussian factor copula at equal marginal reliability.
  Buldyrev et al. (2010), *Catastrophic Cascade of Failures in Interdependent
  Networks*, motivates tracing shared resources across nominal boundaries;
  this model does not simulate network percolation.
* Markowitz (1952), *Portfolio Selection*: evaluate joint downside and
  efficiency rather than counting names. Arthur (1989), *Competing
  Technologies, Increasing Returns, and Lock-In by Historical Events*:
  feedback from installed volume, learning and switching frictions can make
  yesterday's choice persist. None of these sources supplies the numerical
  assumptions above.
