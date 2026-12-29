# Continuous Agentic Security Campaigns · ODD+D

[Worker](../../public/cracktro/studies/security-campaigns.js) ·
[Registered design](../../public/cracktro/studies/security-campaigns.json) ·
[Play](https://githubnext.github.io/repotown/studies.html#security-campaigns) ·
[Story](../../public/cracktro/deck/com-security-campaigns.js) · [CAO mapping](security-campaigns-cao.md)

## Purpose and patterns

Under an equal weekly AI Credit ceiling, does continuous rather than annual
authorized assessment reduce **customer-weeks exposed**? More findings with
flat or worse exposure would count against the hypothesis. Do not optimize
for reports. This is a synthetic economics experiment, not a procedure for
testing software. ARTEX motivates only the possibility of persistent, low-cost
automation. No targets, vulnerability details, requests or offensive actions
are inputs or outputs.

## Entities, state and scales

One enterprise per seed. Ten repositories, three assurance domains per
repository, six campaigns plus manual maintenance, shared teams, platform
and runners. One step is a fiscal month (4/4/5 weeks per quarter). A condition
is a latent obligation; findings are private, possibly duplicated or incorrect.
Damage is a flow. Exposure sums affected customer counts per open condition
per week, not unique customers. Stocks at cutoff include unfinished work.

## Processes and scheduling

Apply callbacks before intake. Generate conditions and incidents before
dispatch, then run [the portfolio](campaign-portfolio.md) and serve its
human queues. Authorization consumes team time. A completed assessment
samples all three domains. Consolidate delivered observations after at
least one week. A separate validator dismisses or discloses privately.
Coordination requests engineering, review and deployment in order. A
successful deployment ends physical exposure; only an independent retest
closes the obligation. A failed retest returns to coordination. No drain.
Stopping admissions does not cancel existing human work.

## Design concepts and decisions

The operator delegates cadence, provider, ownership and allocation, not
judgment about the result. CAO sees delivered task age and authorization,
not truth, future incidents or repair success. Review mode emits evidence
without applying the worker effect. The assessment panel shares one billed
workflow; repeated sources share random draws, evidence and blind spots.
Distinct sources can still share infrastructure. Fresh coverage counts
repository-domain cells observed within six weeks; independent coverage
requires two distinct source families, not proof of statistical independence.
False assurance counts delivered negative observations of actual conditions
at sampling. Undiscovered means no consolidated finding; unverified means
physically fixed but not yet independently closed. Report missing evidence
separately. Bounds are sensitivity envelopes, not confidence intervals.

## Initialization and matched comparisons

Installed assets, empty security queues, no warm-up. The six fixed recipe
seeds are the paired units. Stop after 12 months, including annual work
first eligible after authorization. Match Continuous with The Annual Pen
Test and Benign with Benign annual; benign removes external pressure, not
ordinary debt. Match The Findings Avalanche with Repair capacity; The
Campaign Collision with Reserved (joint policy and reservation); The False
Assurance with Independent sources; The Always-On Enterprise with Full
shifts. Compare The Security Dividend and Hybrid with Continuous (CAO);
The Invisible Campaign jointly changes scope, delivery and lag. Human,
Supervised and No engagement are secondary contrasts. Compare product hours,
maintenance backlog, cost, damage and open obligations alongside exposure.
Use paired enterprise differences with the portfolio bootstrap, not runs
or individual findings as independent replicates.

The Ten Thousand Repositories is a separate one-month matched scale block,
seed 313, full 10,000-repository inventory with fixed service limits,
not a rescaled small-town year. Use disjoint seeds 809, 811, 821 for
systemic stress, not for policy selection. Evaluate capacity changes on
identical workloads. A candidate operating envelope requires no second-half
growth in both findings awaiting validation and repairs, no greater exposure
and no more than 10% displaced product relative to Continuous. An empty
envelope is a result. No optional stopping or confirmatory claim.

## Inputs and submodels

All rates and prices are assumptions. See [campaign operations](../../src/engine/security-campaigns.js)
and [host](../../src/engine/campaign-portfolio.js). External hours, concurrency
and cost vary weekly; systemic shocks share a regional draw. Ordinary arrivals
use a 60% initial probability then 3.5% weekly plus pressure. [Research
market](../../src/engine/ecosystem/research-market.js) shifts supply expertise,
attendance, reporting and fee proxies. Agent lineages change quarterly.
Validation and verification are distinct, ideal adjudicators limited by
weekly slots and shared specialists; the reduced calendar closes starts
every fourth week. The base ownership calendar still serves queued work.
Inference and runner cost cover the whole portfolio, as do upkeep, migration,
oversight and recovered cases per thousand spent. Credit ceilings do not
equalize realized spend. [Security accounting](../../src/engine/security-contracts.js)
posts gross damage and immediate settlement separately (30 deductible,
3,000 annual limit; no pricing or solvency model). A transfer never reduces
damage, exposure or social cost. No inference about real providers.

## Reproduction and validation

```sh
npm run build
node scripts/study.mjs run security-campaigns --jobs 3
node scripts/security-campaigns.mjs
node scripts/study.mjs forecast security-campaigns --jobs 3
node --test test/security-campaigns.test.mjs
```

Illustration: seed 7, Continuous versus annual, month 12. Forecasts are
exploratory synthetic projections. Apply [prospective readiness](prospective-interventions.md)
to the exact horizon, outcomes and populations. Neither fitting synthetic
observations nor winning the challenge supplies empirical calibration or
independent intervention evidence. Abstain without both.

## TRACE · exploratory observations

The [archive](../experiments/2026-12-29-security-campaigns.json) retains the
ordered terminal measurements, design and supplementary panels. Reproduce
with `node scripts/experiments.mjs replay 2026-12-29-security-campaigns`.
Compare the [forecast](forecast/v1/security-campaigns.json) with
`node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/security-campaigns.json --jobs 3`.
The additional exploratory saturation screen uses seeds 617, 619 and 631,
varying one capacity at a time through 1, 3, 6 and 10 units. Other inputs,
including three source families, stay fixed. Adjacent changes are paired
totals, not per-unit gradients. They do not enter the operating-envelope
selection or the stress population.

| Matched change | Mean change in customer-weeks | Paired bootstrap 95% interval |
| --- | ---: | ---: |
| Continuous instead of annual | −28,485 | −34,124 to −23,924 |
| Benign twin, continuous instead of annual | −13,836 | −16,635 to −11,007 |
| Three repair starts instead of one under accelerating pressure | −6,246 | −11,998 to −2,365 |
| Equal shares with assurance reservation instead of independent dispatch | −36,190 | −45,247 to −28,756 |
| Ten families instead of ten copies of one | −21,711 | −25,855 to −16,808 |
| Full shifts instead of intermittent staffing | −6,015 | −8,699 to −3,414 |
| Local instead of CAO | +923 | −2,147 to +3,653 |
| Hybrid instead of CAO | −570 | −1,350 to +327 |
| Incomplete scope and telemetry instead of normal collection | +39,234 | +30,669 to +46,746 |

One thousand resamples of whole seed differences, key
`campaign-portfolio/enterprise`. Six enterprises give coarse intervals,
not external uncertainty. Annual to continuous delivered 24.5 additional
verified repairs but displaced 197 product hours and left 4.5 more maintenance
items. Gross damage fell 2,879 while expenditure rose 12,178; 586 less
was transferred, **not** another saving. No candidate met the joint
operating envelope: every candidate's mean repair queue grew after month six.
In one of three larger systemic histories, continuous increased exposure.
At 10,000 repositories, all were authorized but only four assessments
completed under equal shares and eight under demand in month one. Fresh
coverage was 0.04% and 0.08%; neither had reduced exposure yet.

The six-block forecast's central differences suggest 2,573 fewer customer-weeks
per additional repair start and 1.5 more verified recoveries per retest slot.
The intervals for agents, validators and hosted runners include zero.
In the separate three-seed capacity screen, raising validation or repair
starts from six to ten left mean exposure unchanged. Verification plateaued
at 31 recoveries from three slots onward. With only three source families,
moving from three to ten agents increased mean exposure from 49,975 to
61,425 customer-weeks: the larger panel consumed credits without adding
new evidence sources. These are local plateaus, not universal thresholds.
Synthetic calibration on seed 607 could not distinguish telemetry 73–77%
from three months of assessments and findings, even though the selected
fit matched seed 613. All six prospective primary/safety cells are unsupported.
**Abstain** from intervention advice.

## Host contract

`securityTrial(seed, controls)` selects the six campaigns. For explicit
scope, review-only operation, worker ceilings, rollouts, reservations and
pauses use `campaignPortfolio(seed, {version: 1, campaigns, security})`.
The synthetic adapters are `assessment` (`assess`), `assurance` (`validate`,
`retest`) and `remediation` (`coordinate`). They share authorized repository
state; without an upstream finding or downstream capacity the obligation
remains open. Security settings never grant real permissions. Use
`security.authorization: 0` for the denied counterfactual, `trace: 1` at
portfolio level for `inspect().security.events`, and `policy.mode: "review"`
on an instance for proposals only. Existing manual work, campaign worker
limits and operating costs remain active.
