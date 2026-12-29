# The Monoculture — registered synthetic study (ODD+D)

## Overview

**Purpose and patterns.** Do fewer contracts and more reuse buy cheaper changes
at the cost of simultaneous losses? Primary contrast: Independent minus Shared
evidence in worst weekly loss, holding the four stacks and error thresholds
fixed. A non-negative contrast counts against separation; delivery, credits,
open work and effective checks are guardrails. Secondary: compare Standard,
look for a shared dependency moving between layers, and test whether observable
overlap predicts future co-failure better than counting model names.

**Entities, state and scale.** Two synthetic years, eight repositories in
several organizations, one offered change per repository per week. Every
fourth repository is critical. Business value, effort hours, credits and
repository-weeks are distinct units. A change has a stable ID and value.
Five roles (developer, reviewer, test, security and recovery) have versioned
bills of materials. Repository leads, a central governor, lesson maintainers
and a finite response team act within one enterprise. No actual providers,
commercial rates, exploits or production telemetry.

**Schedule.** Start at week zero, established stacks but no work, incidents or
new lessons. No burn-in. Each week apply due orders, propose changes from
prior receipts, pay contracts, maintain controls, attempt recovery of prior
incidents, admit FIFO work and open incidents. Charge each open change its
business value once per week including onset; one concurrent recovery attempt
per slot. Observe after charging. No drain, replacement, deletion or
rescheduling of past work at migration; report both queues at cutoff.

## Design concepts and decisions

Leadership can mandate, cap exposure or stage a transition; repository
leads prefer familiar, discounted, apparently reliable tools or experiment.
They see installed portfolios and past reports, not generator draws or
counterfactuals. Contracts, duplicated upkeep, onboarding, interface repairs,
review disputes and reserved capacity consume credits. Recovery and lesson
work compete with new work. Endogenous concentration and delayed switches
are outcomes, not an assigned risk score. In the player replay, first
inspect ownership and model families, then trace evidence before committing
a hypothesis. Try handing allocation to the Governor on the same workload.
Shared ancestry is observable; agreement is not evidence of correctness.

## Details and stopping rule

The [recipe](../../public/cracktro/studies/monoculture.json) fixes seeds,
arms, calibration, design and stopping budgets. The [worker](../../public/cracktro/studies/monoculture.js)
and [offline analysis](../../scripts/monoculture.mjs) use the same weekly engine.
All numerical inputs are assumptions. Separate streams address demand by
arrival, individual noise by execution and common factors by resource and
epoch. A normalized Gaussian threshold model preserves the marginal error
law for fixed assignments. A development mistake escapes if all three checks
miss. An intercepted change incurs rework; a failed recovery stays open.
Report conditional rates on the same denominator, not just aggregate votes.
For example: a miss caught by tests incurs rework and no incident; a miss
accepted three times queues a repair and can still be open at week 104.

* Run all 128 arm-seed pairs once. Reject missing, duplicate or unmatched
  rows. Percentile 95% intervals resample whole paired enterprise seeds
  (2,000 draws, seed 8031), not weeks or repositories. No early stopping.
  Only the primary contrast is confirmatory. No correction for exploratory
  contrasts; eight enterprises cannot establish rare-event frequencies.
* Cross all 16 binary layer settings and separately cross Standard vs
  Independent with all 16 environments on the four cross seeds. Use the
  same marginal threshold even at zero common variance. Repeat the breadth
  ladder (one to four) at a common generous budget, require identical
  throughput, and call the first breadth with the entire paired interval
  for the change in weekly 95% expected shortfall below zero vs one useful.
  Report incremental credits too. A null result is allowed.
* Recover dependence from sampled, independently graded synthetic challenge
  pairs, not from the topology or hidden factors. Fit history matching and
  ABC-SMC to joint misses for identical stacks and for distinct stacks sharing
  only evidence. Check weak and strong dependence separately. Forecast with
  the weighted population, compare 24 matched draws per candidate, minimize
  mean weekly expected shortfall subject to delivery, concentration and
  coverage constraints; break ties by cost. Freeze before 24 new draws on
  unfamiliar families with changed shared dependencies and stronger shocks.
  Report infeasibility, not a relaxed constraint. Estimate insurance by
  comparing Reserve and Rebuild including unused capacity.

## Reproduce

```sh
npm run build
node scripts/study.mjs run monoculture --jobs 2
node scripts/monoculture.mjs
```

[Interactive narrative](https://githubnext.github.io/repotown/cracktro/#com-monoculture)
and [enterprise replay](https://githubnext.github.io/repotown/monoculture.html?seed=7).
The demonstration uses seed 7; it is not the panel estimate.

## Submodels and observables

The [engine](../../src/engine/ecosystem/monoculture.js) is a weekly enterprise
abstraction, not two years of individual Actions jobs. It uses the enterprise
roster, the Security Governor's delayed authority ledger and the Digital
Immune System's scheduled board, not three independent simulations whose
totals are added together.

* **Ancestry.** [Technology history](../../src/engine/technology.js) uses the
  Shared Build convention of `consumed` resources and `materials`. Each
  assignment references its prior assignment via `parents` but not via
  `materials`. Trace the latter to avoid blaming a retired build image.
  An execution points to its own assignment; a delivery cites its executions.
  A model name is a logical choice, family and engine indicate implementation,
  pools and stores indicate operations, and datasets, rubrics, templates,
  policy, workflows, skills, MCP services and retained lessons capture reuse.
  Siblings share a family but not model names. A different deployment is
  not a new root. Use `monoculture(seed, config, true)`, `advance()` and
  `portfolioAt(model.report().events, week)` for an as-of assignment view.
  The replay's installed checks differ from execution-weighted concentrations.
* **Dependence.** Individual variance is one minus intensity. The common
  share (default 75%) splits 40% equally between dataset and rubric and
  60% equally across family, version, engine, instructions, automation
  library, pool, store, knowledge and organization. The last group includes
  a simultaneous update factor of weight four on changed assignments,
  renormalizing nine units to thirteen. Family and instruction draws last
  four weeks, version eight, inherited knowledge thirteen, others one.
  Factors use independent addressed Box–Muller draws. Threshold at the
  twentieth percentile for all roles, including human work with independent
  errors. The 20% is a deliberately high challenge rate, **not** an empirical
  failure estimate. These are synthetic signals, not downtime measurements.
  The common unit-variance argument holds ex ante on fixed assignments;
  selection on past alerts and persistent factors can change realized rates.
  No draw or causal label enters the desk, receipts, administrator or slide.
* **Checks.** Each role judges the same change against a synthetic reference.
  False objections on sound work and false acceptance on bad work can both
  create disagreement. The fifth role is a paired recovery *probe* for the
  independence analysis; only actual attempts consume capacity and close
  incidents. `pairs` covers all changes, `conditional` conditions on a
  development error. Each includes agreement, disagreement, joint miss,
  second miss given first, binary correlation and the fraction rescued by
  adding the second check to the first. Constant outcomes give undefined
  correlations, not zero. The coverage proxy divides squared check count
  by count plus twice the sum of pairwise overlaps across ten ancestry
  domains. Three copies give one, three disjoint bills give three. This
  equal-weight proxy is not fitted dependence. A copied answer can fool
  several reviewers without a causal link between their votes.
* **Work and costs.** Value is one to three, multiplied by five for critical
  work. The common weekly allowance is 16 credits per site, no carryover.
  A contract costs two, a source one, automation one per owner and reserve
  two per week. Automated work starts at six; add one each for no volume
  discount, onboarding, cross-stack integration, changeover and local
  configuration. A majority supplier earns the discount at half the sites;
  four peers or two prior uses avoid onboarding. Manual work costs thirteen.
  Reserve four extra credits at admission; charge one for disagreement, one
  for correction, two for interface failure (6%, 22% during changeover).
  Hours include two extra for disagreement and four for failed integration;
  these within-week delays are not separate queue ticks. Efficiency is
  changes per 100 operating credits, excluding recovery, migration orders
  and board work, which are included in total spend.
* **Adoption.** The [Governor](../../src/engine/ecosystem/security-governor.js)
  acts weekly, before four-week local bids. Local scores combine half a
  point per peer, up to four past uses, two for familiarity, a twelve-point
  penalty times the observed return rate and a skewed experimentation draw.
  Changes take three weeks and six credits, or one week and two credits with
  a reserve. Commitment lasts four weeks. Default pace is two new switches
  per week. Guarded targets 40% supplier HHI and 50% individual exposure;
  a critical change waits for two effective checks and a reviewer on a
  different family, dataset and pool. Report delays and infeasible targets
  rather than presume instant compliance. After 52 weeks of consolidation,
  rebuild time ends at development supplier HHI at most 0.5. Default releases
  every thirteen weeks move together, in four cohorts, or via one canary
  followed two weeks later unless an incident triggers rollback. Pinning
  disables updates. No canary rollback occurred in the eight default runs;
  seed 2 with one stack exercises this branch.
* **Learning and repair.** Observed incidents can trigger an investigation,
  lesson, transfer, control, migration and maintenance. Local, copied and
  shared controls retain their board dependencies. An adopted lesson changes
  the knowledge root; an incorrect shared lesson can therefore persist.
  Its adoption is not credited as a prevented incident. Each week the board
  can fund six due tasks. One response slot per five sites (round up), plus
  an optional alternative, retries open work for three credits per attempt.
  Peak recovery demand counts the queue before service; `concurrent` is the
  maximum funded attempts in one week. Saturation counts weeks above
  available slots. `held` counts deferred change-weeks, not unique changes.
  Simultaneous incidence counts unique sites
  with new failures. Worst weekly loss includes unresolved work, not just
  new arrivals. Temporal coincidence alone cannot identify a common cause.
* **Measurement.** HHI sums squared shares. Entropy sums negative share
  times natural log share; exponentiating gives effective diversity.
  `exposureLedger` separates role executions by layer, value and critical
  versus ordinary work. Loss HHI uses cumulative loss by site. The empirical
  worst 5% includes fractional mass at the cutoff; marginal resilience
  divides paired shortfall reduction by positive incremental credits only.
  Null denotes unavailable offline, −1 in numeric worker fields. Quarterly
  rows are cumulative deliveries, spend, loss and current open incidents.
  For prediction, fit separate least-squares lines on first-year indicators
  for the four cross seeds; score the fraction of second-year weeks with
  multiple new affected sites on the other four. This tests new seeds, not
  new policies. The [archive](monoculture-results.json) retains every
  registered terminal observation, quarters, detailed seed 7 breakdowns,
  paired intervals, factor effects, calibration mixtures and forecast inputs.
* **Supplemental offline attribution (exploratory).** After completing each
  registered run, reconstruct the four decisions on each escaped automated
  change. Set one common draw to its mean, holding all other contributions
  fixed without renormalizing. If any miss flips, that input was pivotal.
  `largestCorrelated` is the largest sum of new business value in a week
  across at least two repositories with the same pivotal input (zero if
  none). Count a change once per input, not once per role. Clusters can
  overlap; do not add them. This local counterfactual excludes downstream
  queue effects and cannot detect causes that require joint removal.
  Neither the player nor the Governor observes this diagnostic.

## Findings · synthetic observations, 2026-12-29

**Change the evidence, not the labels.** Both primary arms delivered all
832 changes. Both had model-family HHI 0.25. Moving from one answer source
to separate sources raised effective coverage from 1.67 to 2.14 out of
three. Mean worst weekly loss fell from 22 to 8.5 value units, a paired
reduction of **13.5 (95% interval 7.38–19.63)** at **174.13 additional
credits** (126.87–238.75). Seed 7 alone went from 35 to 15. The mean
largest simultaneous onset fell from 4.25 to 1.38 repositories. The primary
test is about total weekly loss, not attributing every burst to one cause.
In the supplemental attribution, the largest same-input incident averaged
18 units with shared evidence versus 2.25 with separate sources; five of
eight separate-source enterprises had no qualifying cluster.

| Portfolio | Changes / 100 operating credits | Mean weekly tail loss | Total credits |
| --- | ---: | ---: | ---: |
| Standard | 11.35 | 44.52 | 7,969 |
| Different families, shared tooling | 8.48 | 27.63 | 10,298 |
| Four stacks, shared evidence | 8.41 | 16.03 | 10,203 |
| Four stacks, separate evidence | 8.09 | 4.22 | 10,377 |
| Central automation, separate evidence | 9.53 | 3.18 | 8,795 |

**Minimum useful breadth: two stacks in this ladder.** Holding throughput
fixed, the second reduced tail loss by 29.72 (14.67–50.98) at 1,055.38
extra credits, or 0.028 units per additional credit. Four reduced it by
40.31 at 2,408.38 extra credits. This is not a minimum vendor count.
The factorial's largest average shortfall reduction came from separating
evidence (15.68), versus 7.96 for models, 5.14 for infrastructure and
4.28 for harnesses. The interactions are not additive. With no common
variance and full automation, diversification saved no tail loss. At 90%
common variance and full automation, savings ranged from 32.43 to 101.36
across turnover and scale. Local automation was not uniformly preferable;
even shared memory sometimes had lower loss. These small exploratory
samples cannot distinguish every ordering from chance.

**Prediction and insurance.** Second-year co-failure rate prediction error
(root mean squared) was 0.047 for an intercept, 0.043 for family HHI,
0.039 for dataset HHI and 0.038 for development/check overlap. The reserve
package shortened diversity restoration from seven to three weeks and cut
direct migration charges from 36 to 12. Including premiums and all work,
it cost 251.63 more credits and avoided 169.75 cumulative loss units
(88.37–250.25). Break-even is about 1.48 credits per lost unit avoided;
this bundles faster switching with a spare response slot, not a pure
estimate of the slot's value.

**Calibration and transfer.** Sample 95% of 768 independent paired probes
per window in four windows, passing only marked joint outcomes through
enterprise telemetry. The two fitted intensity means were 16.55 and 77.51
for truths 15 and 75. Both central 95% intervals covered truth, but the
evidence share interval spanned the entire 10–70 grid in both fits. Two
recoveries are not a coverage guarantee. Use the stronger fit's weighted
particles for the Monte Carlo comparison, sampling scale, adoption and
turnover. Eligible mean delivery is at least 90%, family HHI at most 0.65
and effective checks at least 1.4. The frontier retains nondominated
efficiency, spend and tail loss. Selection is finite search, not a global
optimum. Freeze the selected policy before switching families, folding
datasets and stores onto two roots and raising common variance by twenty
points (capped at 100%). The held-out panel tests this bundle, not the
contribution of any single change. No policy is installed automatically.

The nondominated training set contained Independent, Canary, Guarded,
Dual and Triple. Canary had the lowest eligible estimated shortfall (5.16)
and delivered 96.9% of offered work on average. In the unseen panel its
mean shortfall rose to **10.55** (empirical 5th–95th percentiles 0.64–24.46),
versus 10.62 for Independent, 20.58 with shared evidence and 78.33 for
Standard. The two leading estimates are too close to claim a canary
advantage. The robust distinction in this simulation is whether checks
share failure sources, not how many separate names appear on the invoice.

## Research foundations and limits

Knight & Leveson's [N-version experiment](https://doi.org/10.1109/TSE.1986.6312924)
motivates testing independence rather than inferring it from different
implementations. [Eckhardt & Lee](https://doi.org/10.1109/TSE.1985.231926)
motivate shared difficulty, [Kuncheva & Whitaker](https://doi.org/10.1023/A:1022859003006)
the distinction between classifier agreement and correctness. The latent
copula is a common-cause sensitivity model, not a fitted contagion network.
[Interdependent networks](https://doi.org/10.1038/nature08932) motivate
tracing hidden common roots; here propagation stops at the shared inputs
and response queue. [Portfolio selection](https://doi.org/10.1111/j.1540-6261.1952.tb01525.x)
motivates the constrained frontier, [Hill diversity](https://doi.org/10.2307/1934352)
the effective counts. [Organizational isomorphism](https://doi.org/10.2307/2095101)
and [increasing returns](https://doi.org/10.2307/2234208) motivate mandates,
peer adoption and lock-in. These sources motivate mechanisms, not numerical
priors. No real incident rate, provider ranking or purchasing recommendation
follows from the simulation.
