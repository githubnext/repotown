# The Security Marketplace — ODD+D

[Study](../../public/studies.json) · [Recipe](../../public/cracktro/studies/security-marketplace.json) ·
[Worker](../../public/cracktro/studies/security-marketplace.js) ·
[Playable narrative](../../public/cracktro/deck/com-security-marketplace.js) ·
[Enterprise desk](../../public/security-marketplace.html)

## Capacity refresh · 2026-12-28

The [120-trial rerun](defensive-policy/security-marketplace.json) reproduced
136,760 customer-days exposed for Shared versus 153,620 for Hybrid.
With the **same twelve Shared enterprises**, an extra 30-credit desk
engineer avoided 6,441 customer-days on average (95% interval 3,567–9,333),
but raised mean repair backlog from 2.08 to 2.92. A local repair agent
avoided 3,109 and cut backlog to 0.92; an upstream maintainer avoided
3,771 and left 1.83. The largest exposure reduction did not clear the most
work. These are separate additions at fixed intake, not a rerun of the
variable-demand forecast or a test of differences between posts.

After `npm run build` ([paired methods](defensive-policy/README.md)):

```sh
node scripts/study.mjs run security-marketplace --jobs 1 | node scripts/defensive-policy.mjs security-marketplace
```

## Overview

**Purpose and patterns.** Does pooling some of a hybrid program's appropriation
at a common supplier reduce customer-days at risk? Primary contrast: Shared
minus Hybrid at day 30. A positive difference contradicts that prediction.
Does paying more buy more *verified recoveries*, or just more reports? Compare
Fixed with Double and inspect outlays, pending desk work and repair queues.
Compare all portfolios with incidental reporting (None). These are simulated
policy effects, not estimates for a real organization.

**Entities, state and scales.** One synthetic enterprise panel per seed:
Harbor's application and platform and an independently maintained Anchor
dependency used by Harbor, Port and Market. Only Harbor and Port can sponsor;
Market never pays. One incumbent maintainer owns the common package. Subjects
are abstract labels, never files, targets, programs or exploits. A condition
has a project, category, cohort, severity, visibility, persistence, effort and
affected customer counts. A private report is a separate object. One step is
one day; one shift is an hour. Money is illustrative enterprise budget credits,
not AI inference credits or observed dollars.

**Scheduling.** Introduce exogenous work, settle due payments, offer shifts,
file privately, service the desk in 15-minute slots, prioritize and repair,
retest, promote, adopt and verify. Record daily exposure before that day's
interventions. Cut off without draining on day 30; unpaid commitments, active
conditions and backlogs remain. No warm-up or steady-state assumption.

## Design concepts and decisions

[Researchers](../../src/engine/ecosystem/research-market.js) rank eligible
offers by expected net utility per minute with RepoTown's NPC comparator.
They see scope, offered compensation, public topic, remaining funds,
competition, reputation and their own feedback, **not** stock or future draws.
They may decline. Availability, beliefs and exit vary by person. Reputation
updates use the existing asymmetric trust model. Accepted work reinforces
specialization; entrants replace vacant seats, not departing memories. The
principal pays for time or the first accepted result, not actual social
benefit. Competition, overlap, congestion and neglected projects can emerge.

The player owns procurement. Choose a portfolio, scope, reward and staffing,
then delegate daily assignments to these rules. Inspect the private queue,
trace a case and compare pooled versus local funding on the same seed before
revealing the evaluation. The experiment evaluator is privileged; NPCs and
the live desk receive projections, never the generator or hidden case log.

## Details

**Initialization and inputs.** Empty queues, 18 seats (three per profession),
no debt. All prices, rates, preferences and population sizes are pedagogical
assumptions. Seeded, named draws separate change arrivals and condition traits
from allocation, inspection, repair and turnover. Each arm receives the same
initial and incoming workload; regressions are endogenous and reported apart.
The default program ceiling is 120 credits, not a requirement to exhaust it.
Core response labor is accounted separately. A marginal post costs 30 credits
for the month. None buys no shifts; independent volunteers can still report.

**Submodels.** [Market and lifecycle](../../src/engine/ecosystem/security-marketplace.js).
Common project-day coverage and persistent case visibility couple observations;
one report maximum per shift, including noise. More than one observer can
report the same subject. Each consumes desk time, but there is one inspection
and at most one award per case. Lower quality evidence can be disputed.
Publication and the CVE clock are distinct from deployment. An independent
retest can return work to the queue. Production confirmation and downstream
package resolution are prerequisites for verified recovery. No real services,
real vulnerability search, adversary or damage model.

**Registration.** Eight primary arms plus double reward and single-sponsor
checks, twelve paired seeds, fixed horizon, no early stopping. Seed 7 is the
walkthrough, not a selection rule. Report whole-seed paired percentile
intervals (95%, 2,000 draws, seed 7129), no multiplicity-adjusted claims.
Retain unresolved time through cutoff; no completed-only duration averages.
In a separate forecast vary change intake, compare four equal-price additional
posts, freeze proposals before independent development, validation and
held-out panels. Minimize customer-days, retaining cost and unfinished work;
never automatically install a proposal.

## Reproduce and investigate

Use Node 26.15.1 or newer. The reference run used v26.15.1. All data
originate in local synthetic workers. No platform or repository access.

```sh
npm run build
node scripts/study.mjs run security-marketplace --jobs 4 > market.jsonl
node scripts/security-marketplace.mjs < market.jsonl | cmp - spec/empirical/market-observations.json
node scripts/study.mjs forecast market --jobs 4 --optimize > forecast.json
node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/market.json --jobs 2
node --test test/security-marketplace.test.mjs
```

The [reducer](../../scripts/security-marketplace.mjs) rejects missing,
duplicate, mismatched or short trials and restores recipe order. The
[observations](market-observations.json) retain per-seed columns and paired
effects. One and four workers produced identical ordered records. The
[forecast](forecast/v1/market.json) retains the worker source digest, sampled
inputs, paths, sensitivities and frozen proposal comparisons. Its samples
are separate from the study seeds.

In **Enterprise → Security marketplace** try Hybrid, then add **Harbor +
Port** and apply. Or select **Explore** on Shared, seed 7, in
[Studies](https://githubnext.github.io/repotown/studies.html#security-marketplace).
At day 30, case 6 has three reports, an inspection on day 7, a deployment on
day 9 and three adoptions by day 11. Case 24 needed two attempts and is
still awaiting adoption. **Reveal post-run evaluation** links conditions
back to their reports. Restart clears the answers. In the
[slide](https://githubnext.github.io/repotown/cracktro/#com-security-marketplace),
Hybrid filed 37 reports versus Shared's 32, yet verified 15 versus 17.
The separate playable town illustrates a handoff; the numbers come from
the same workers as the CLI.

### Decisions, information and limits

- Day one starts with ten conditions. Each subsequent day has two change
  slots by default, each occupied with probability .65. Each project is
  equally likely. Severity and persistence each range from 1 to 4, repair
  needs 1–5 hours, and an affected enterprise has 20–199 customers. Customer
  counts are per condition; simultaneous exposures can overlap. No inference
  about unique people or breach probabilities is warranted.
- [Research seats](../../src/engine/ecosystem/research-market.js) have fixed
  profession priors and individual deviations. Cash offers compete with
  reservation utility, personal trust and an uncertain outside option.
  Commissioned shifts cost 2 internal, 5 professional, 6 consultancy or 1
  automated credit. Periodic contracts open the first two days of each
  seven-day cycle. Continuous means daily opportunities, not guaranteed
  coverage. Hybrid combines internal, automation, periodic consultants and
  bounties. Independent volunteers may report at unfunded Anchor. The
  historical fraction accepted promptly and prior severity influence expected
  compensation; these are program-level beliefs, not knowledge of conditions.
  A specialist gets a matching advantage. A vacated seat has a .35 chance
  of replacement per day. Automated seats do not resign.
- Coverage counts distinct project/day/specialty cells. Overlap is additional
  shifts in those cells. A common visibility draw couples reports and
  different people can independently submit the same subject. The desk
  [reviews](../../src/engine/ecosystem/response.js) each report for 45
  minutes, inspects a subject once for 60, and has three hours per engineer
  per day. The inspection is an idealized adjudicator. Low quality increases
  noise and disputes. Only the first accepted eligible report can earn the
  flat amount or base times severity divided by 2.5, rounded up. Finance
  reserves funds at acceptance. Exhaustion causes an unfunded dispute;
  funded disputes add two days to the configured payment lag. This is a
  simplified settlement rule, not a model of legal arbitration.
- Prioritize by severity then acceptance time. Two local and one upstream
  repair hours per day are available initially. An agent adds two local hours,
  a maintainer two upstream hours, a researcher one retained seat, an
  engineer three desk hours. Sponsorship redirects 60 of 120 to the pool:
  30 buys one extra upstream repair hour per day, 30 buys shifts and awards.
  Sole and Shared vary who pays for identical services; they do not posit
  that co-funding creates new capacity for free. Harbor's and Port's
  [cost centers](../../src/engine/enterprise.js) include transfers once.
  Unused appropriations do not count as spent. Displacement is desk and
  repair hours that could otherwise deliver features. Economic cost values
  each at one credit plus actual outlays, not a measured payroll forecast.
- A separate QA actor rejects a repair with probability .07 times persistence;
  rework then costs persistence hours. A successful repair waits at least one
  day and for the project's [production](../../src/engine/production.js)
  slot. A deployment must actually reach the requested version. This is
  one promotion opportunity per project-day, not a continuous traffic model.
  [Advisory](../../src/engine/advisories.js) publication follows release
  unless private; severity 3–4 requests a synthetic CVE with three-day review.
  Anchor's clients independently wait 1–5 days for a compatible
  [resolution](../../src/engine/ecosystem/resolver.js). Each case represents
  an isolated version pair, not a full shared version history. Only after
  every adoption can QA verify recovery. Each original recovery can introduce
  one regression with probability .035 times persistence.
- The five clocks count open condition-days, not per-completion averages.
  Exposure weights each day by severity. Customer-days stop **per buyer**
  at adoption. Benefits are customer-days avoided versus *no repairs* on
  identical intake, net of regressions. This differs from the None arm,
  which retains incidental reports and repairs. Private return divides
  Harbor's benefit by its outlay; social return uses all buyers and total
  spend. Externality is Port plus Market benefit. Sponsor and non-sponsor
  columns cover only Anchor. The split is descriptive; sponsorship is
  assigned, not a strategic equilibrium.
- Discovery and recovery rates divide ever reported and independently
  verified conditions by all introductions, respectively. Invalid and
  duplicate rates use all filed reports; outstanding reports can still be
  rejected. Response rate is the fraction of accepted cases within commitment.
  Utilization measures busy over available staff hours. Retention counts
  ever-participating identities still on the roster; concentration is the
  sum of squared individual effort shares. A missing denominator is −1 and
  excluded from dashboard means. The two-list Chapman diagnostic compares
  validated subjects reported internally or automatically with those reported
  by others. No overlap is unavailable. Correlated visibility, changing stock,
  heterogeneity and censoring violate closed independent capture assumptions;
  do not treat it as an unbiased estimate or feed it back to participants.

## Observations, 2026-12-28

Means across 12 paired panels. Pending is unfinished desk jobs; backlog
is validated cases still awaiting repair. Rounding is for display only.

| Portfolio | Credits spent | Reports | Pending | Backlog | Verified | Customer-days exposed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| None | 0 | 21.3 | 0.6 | 5.3 | 11.8 | 154,850 |
| Internal | 120 | 42.3 | 0.3 | 11.4 | 19.3 | 142,028 |
| Periodic | 118.8 | 28.0 | 0.1 | 4.4 | 17.0 | 143,859 |
| Continuous | 90 | 58.9 | 7.9 | 11.0 | 18.3 | 142,452 |
| Fixed | 116 | 33.1 | 0.7 | 7.8 | 14.0 | 157,367 |
| Weighted | 113.5 | 33.9 | 0.8 | 7.6 | 14.7 | 156,956 |
| Hybrid | 120 | 46.1 | 0.3 | 6.6 | 15.9 | 153,620 |
| Shared | 120 | 40.2 | 0.3 | 2.1 | 18.5 | 136,760 |
| Double | 120 | 28.8 | 0.5 | 5.1 | 15.8 | 152,942 |
| Sole | 120 | 40.2 | 0.3 | 2.1 | 18.5 | 136,760 |

**Funding location mattered more than report count.** Relative to Hybrid,
Shared avoided 16,860 customer-days (paired interval 13,346–21,063) with
5.9 fewer reports and 2.6 more verifications. Total economic cost changed
by +0.4 credits (−5.6 to +6.9). Both spent 120; Shared shifted effort to
Anchor (33 versus 10 shifts), but actually left **more** unseen conditions
overall (27.8 versus 26.4). Its peak desk queue averaged 14 jobs despite
only 0.3 left at cutoff. This comparison bundles maintenance and program
access; it does not identify either mechanism in isolation.

**Benefits crossed boundaries.** Shared avoided 22,969 Harbor customer-days
and 16,844 elsewhere relative to no repairs. This is 255 private versus 332
ecosystem customer-days per credit. Market, which never paid, received 8,729
avoided customer-days. Sole changed Harbor's contribution, not the recoveries.
Fixed attracted almost no upstream effort (1.3 shifts versus 12.2 in None).
Its 2,518 additional customer-days versus None had an interval spanning zero
(−2,784 to +8,567). Doubling the base bounty under the cap yielded 1.75
extra recoveries (0.67–2.58), not twice the output; the pool can run out
sooner. This is not a price elasticity estimate.

### Where to spend the next 30 credits

The [forecast](https://githubnext.github.io/repotown/studies.html?preset=market#forecast)
starts from Shared. Sixteen independent Monte Carlo blocks (seed 8419)
vary daily change slots from one to three, rounding a continuous uniform.
Each runs the base and one additional post at a time. Expected reductions
in customer-days per post, with paired forecast intervals:

| Post | Avoided | 95% interval | Avoided per credit |
| --- | ---: | ---: | ---: |
| Security engineer (triage) | 8,265 | 4,993 to 11,537 | 276 |
| Local repair agent | 5,264 | 2,992 to 7,536 | 175 |
| Upstream maintainer | 3,575 | 2,619 to 4,530 | 119 |
| Researcher | −212 | −1,745 to 1,321 | −7 |

With this workload **triage** won. The optimizer selected one engineer;
12 held-out pairs avoided 9,967 customer-days on average (5,859–14,493).
Development and validation included reversals. In the seven two-slot pilot
blocks, local repair beat triage on average; in eight three-slot blocks,
triage led. These are exploratory subsets, not a validated switching rule.
Compare a researcher when available repair hours sit idle, an engineer when
the private desk backs up, a repair agent when accepted local work waits,
and a maintainer when many buyers await one upstream release. Rerun the
contrasts rather than assuming the winner transfers to a new enterprise.

## Research foundations and empirical bibliography

These sources motivate mechanisms, **not parameter fits**.

- Anderson and Moore (2006), [The Economics of Information Security](https://doi.org/10.1126/science.1130992):
  incentives and costs can fall on different parties. Olson (1965), *The
  Logic of Collective Action*, motivates distinguishing contributors from
  free riders. Holmström and Milgrom (1991), [Multitask Principal-Agent
  Analyses](https://doi.org/10.1093/jleo/7.special_issue.24), motivates
  contrasting measurable submissions with the less visible recovery goal.
- Maillart et al. (2017), [Given enough eyeballs, all bugs are shallow?](https://doi.org/10.1093/cybsec/tyx008),
  reports bounded contributions and switching in public bounty markets.
  [An Empirical Study of Bug Bounty Programs](https://ieeexplore.ieee.org/document/9034828)
  examines participant and organization costs across two platforms.
  Publicly visible submissions omit private and unrewarded effort.
- Householder et al. (2017), *The CERT Guide to Coordinated Vulnerability
  Disclosure*, CMU/SEI-2017-SR-022, distinguishes reporting, coordination
  and publication. [Lags in the release, adoption, and propagation of npm
  vulnerability fixes](https://doi.org/10.1007/s10664-021-09951-x) provides
  empirical reason to separate a released fix from customer adoption.
- Alhazmi and Malaiya (2005), *Quantitative Vulnerability Assessment of
  Systems Software*, motivates varying stock and visibility rather than
  treating report counts as stock. Ohba and Chou (1989), *Does imperfect
  debugging affect software reliability growth?*, ICSE, pp. 237–244,
  motivates failed retests and new work. Chapman (1951), *Some properties
  of the hypergeometric distribution with applications to zoological sample
  censuses*, motivates the overlap diagnostic, not a claim of independence.

For **The Agent Arms Race**, reuse `researchMarket` with a named draw
function, a specialty vocabulary, a turnover probability and optional retained
seats. Supply only public offers and a funding callback to `allocate`; return
outcomes via `feedback`. Keep condition generation, disclosure rules, fiscal
ledgers and the privileged grader outside the actor population.
