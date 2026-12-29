# The Agent Arms Race

**Can independently verified repairs keep pace with automated delivery?**
In this synthetic enterprise, coding automation alone more than doubled delivery
but left six times as many open conditions. Automating both sides cut that stock
relative to coding automation alone, partly by slowing delivery. A smaller
security queue was not necessarily safer.

[Control room](https://githubnext.github.io/repotown/agent-arms-race.html) ·
[Registered study](https://githubnext.github.io/repotown/studies.html#agent-arms-race) ·
[Play the prediction](https://githubnext.github.io/repotown/cracktro/#com-agent-arms-race) ·
[Observations, forecast and search](agent-arms-race-results.json)

## Capacity refresh · 2026-12-28

The [96-trial rerun](defensive-policy/agent-arms-race.json) reproduced
27.25 open conditions under Independent versus 28.875 under Shared.
Starting from Independent, a second investigator left mean stock unchanged
(paired change 0, 95% interval −0.625 to 0.5) despite raising verified
recoveries from 16.375 to 16.625. A fourth reviewer raised deliveries from
176 to 186.875, but stock changed by +1 (−1.375 to 3.125). Neither extra
post clearly reduced stock. Total modeled spend rose from 2,947 to 3,032
and 3,068 respectively; these are staffing additions, not equal-cost swaps.

After `npm run build` ([paired methods](defensive-policy/README.md)):

```sh
node scripts/study.mjs run agent-arms-race --jobs 1 | node scripts/defensive-policy.mjs agent-arms-race
```

## Registration and reproduction

This is a registered RepoTown recipe, **not** a prospective empirical
preregistration. All rates, capacities, costs and behavioral responses below
are exploratory assumptions. Results are observations of code, not estimates
of enterprise incidence, agent performance or attacker effectiveness.
Nothing inspects software, invokes a model, executes a workflow or addresses
a real target. The runner operates on synthetic durations only.

```sh
npm ci
npm run build
node scripts/study.mjs run agent-arms-race --jobs 4
node scripts/agent-arms-race.mjs
node --test test/agent-arms-race.test.mjs
npm run serve
```

The [recipe](../../public/cracktro/studies/agent-arms-race.json) names 12 policies,
eight paired seeds and 84 daily observations per path. The CLI emits 96 terminal
records. The [analysis](../../scripts/agent-arms-race.mjs) regenerates the adjacent JSON
from the [same model](../../src/engine/ecosystem/agent-arms-race.js), rounded to five
decimals. `panel.*.rows` follows `seeds` order. No burn-in, deletion of unfinished
work, post-hoc seed replacement or extrapolation beyond week 12. Primary
comparisons are exposure, open stock, independently verified recoveries and
delivery; compare days 1–14 and 71–84, and changes from 56 to 84. Intervals are
paired mean differences ±1.96 standard errors across enterprises, descriptive
and unadjusted for multiplicity. With eight pairs they are especially uncertain.

In **Attempts → Explore**, move the day slider, inspect a verify session and
expand its bill of materials. Choose **Independent** and replay. Orange marks
retain the prior trajectory, not another random enterprise. The default control
room starts with Symmetric against Human, seed 7. The slide asks whether its
47 versus 20 early deliveries predict the last fortnight (16 versus 20).
The playable town on the slide illustrates a separate review, not model data.

## ODD+D: overview

**Purpose and entities.** One enterprise has a development intake, a
defensive desk, a release operator, a cost center and shared general and
accelerated runners. Population effort is represented by shifts and sessions,
not individual psychology. The external population is only a stochastic intensity.
Each delivered change can carry one latent condition. A change, report,
investigation, repair attempt, check, deployment and recovery are distinct.
No organization can read the private condition map to choose its work.

**State and scale.** The clock starts at the [Friday Release](friday-release.md)
Friday 16:00 UTC. The extended experiment's calendar, authorization, capacity
and overload mechanisms are reduced to one daily release opportunity on a
staffed weekday, six releases at most. Queues persist over weekends. This is
not a replay of its hourly portfolio. One time step also contains 900 synthetic
runner seconds and 12 or 24 quarter-hours of desk service. Provenance `at` is
the service-minute clock, `day` the enterprise clock. No implicit conversion
to wall time or currency.

**Daily order.** Renew the credit ceiling, apply due decisions, determine
calendar and pressure, offer work, service earlier reports, authorize retries
and new interventions, allocate assessment and review, dispatch and advance
runners, process results, deploy, then score surviving exposure. Downstream
jobs created by a completion wait for the next dispatch. Unfinished jobs,
cases, releases and undetected conditions stay open. All queues start empty.
Random draws are keyed by seed, day, slot, subject or attempt and mechanism;
they do not consume a common policy-dependent stream. Match exogenous
opportunities, not realized deliveries or discoveries.

## Design concepts and decisions

**Independent controls.** Development and defense adoption, external adoption,
hours, concurrency, unit cost, capability, reliability and autonomy are separate
inputs. Development and external autonomy scale effort; defense uses the six
permission levels below. Defaults per population are 24 hours, three concurrent
lanes, capability and reliability 85/100, cost one. Each staffed day offers two
human changes per size unit. Automated shifts scale with hours, concurrency,
capability and the square root of inverse inference price, then adoption.
Intake fan-out is bounded. Human assessment takes up to two inventory slots
per staffed day. Automated monitoring adds pressure-sensitive slots limited
by its allocation. Only the delayed arm starts defense after day 28.

**Aggregate pressure.** Daily uniform intensity is scaled by external effort,
capability, reliability and cost. Multipliers are 1, day/35, 3 on days 22–56
and 0.3 otherwise, or a shared weekly draw of 3 versus 0.5. Pressure changes
severity-weighted exposure and visibility and induces monitoring demand.
It cannot introduce a software condition. The benign twin suppresses all
conditions while preserving the same offers and sensor noise; later decisions
can diverge.

**Production and common cause.** Complexity is one to three value units.
Introduction probability starts at 0.05 per complexity unit plus review load
times 0.08 and a dependency-growth proxy (cumulative deliveries / 2500,
capped at 0.12, halved in distributed firms). Automated quality reduces that
component by half the capability fraction. An additional reliability failure
can affect the whole automated batch in a hub, versus separate draws in a
distributed organization. Size changes intake, not staffing. This is a
stylized dependency proxy, not a measured package graph.

The [Security Marketplace](security-marketplace.md) supplies the latent topic,
severity, visibility, persistence and effort sampler, enterprise charging and
response desk. This study changes the source of arrivals rather than replaying
its bounty market. The [Blind Investigator](blind-investigator.md) evidence
rule replaces repeated signals from one origin rather than multiplying them.
Only synthetic sensors and the evaluator consult latent state. The desk sees
noisy reports and a second inspection; confirmed cases can be false positives.
Confirmed versus rejected reports update bounded reputation. A correlated
blind spot can persist across repeated visits. Review and adaptation use
observable results, never true exposure, hidden stock or actual repair success.

**Authority and action.** Level 0 reports; 1 adds investigation capacity
and recommendations with human authorization; 2 permits a subject-scoped
hold; 3 delegates a proposal but retains full review; 4 reduces supervision
to one unit; 5 waives that unit only with a valid delegation, diversified
verification and trust at least 0.5. Otherwise it falls back to supervision.
Shared and Symmetric therefore coincide here. Human-origin cases still require
human work. Containment is authorized through the response desk and reduces
exposure to 20% only after service. It is not a repair. A retry needs renewed
review unless autonomous. Failed checks return work to the queue.

Each approved proposal creates development, CI, verification and deployment
work. Repair quality falls with effort. A shared verifier reuses the repair
draw, so some mistakes pass twice. Diversification changes model, instructions,
harness, tools, workflow and logical tenant together, including tenant outage
draws; it does **not** imply physically separate hardware. Report same-pool
checks separately. A passed incomplete repair closes the perceived case but
leaves the condition discoverable. Only a successful deployed repair removes
it, and only a distinct verification path earns independent recovery credit.
The provenance DAG links grants, human approvals, sensor receipts, parent
sessions, artifacts, versions, runner pool, compute and downstream decisions.

**Resource competition and adaptation.** The [Runner Commons](actions.md)
runtime schedules two repositories with fair service by default, FIFO or
priority as alternatives. One general and two accelerated slots serve changes
and repairs; scans and checks require accelerators. Reservations protect
specialized jobs from flexible jobs, not specifically repairs. Jobs require
240 seconds, or 360 for repair. Admission limits are 24 outstanding runs
and 16 waiting changes before further review. Each of three reviewers has
three attention units per staffed day. Automation has 24 daily credits shared
across work, at two per inference unit. Equal ceilings are not equal spending.
`spent` includes inference, switching, compute (240 seconds/unit), attention
and provisioned staff and runners. `securitySpend` attributes direct defensive
inference, completed compute, manual scans, intervention work and switching;
it excludes shared fixed overhead and unfinished compute.

Every 14 days Adaptive considers confirmed cases, desk backlog, recent
rejections and outstanding runs, in that order of priority as implemented in
`investment`. Seven days later it may spend four credits to add a reviewer
or runner, tighten oversight or raise monitoring adoption and allocation.
Small bounded increments represent inertia. Unfunded changes do not execute.
This is one rule, not an optimal controller.

## Workload balance and observations

For a window, divide introductions and independently verified recoveries by
its days. Their difference is the **assurance gap** (`balance`), not actual
stock growth. Realized throughput (`capacity`) is a lower bound on possible
service in a lightly loaded system. Actual stock changes by introductions less
all successful deployments, including shared checks. Continued growth with
an expanding queue indicates overload; growth with a short queue can instead
indicate poor discovery. Near-zero drift over four weeks is not proof of a
stationary distribution.

`unseen` excludes confirmed subjects; its age bins are under 7, 7–27 and
28+ days. Exposure sums severity times (1 + pressure / persistence) over open
days, discounted for holds. `repairWait` counts cumulative days from queued
repair to completion or cutoff, including service. `precision` is correct
automated interventions / automated interventions; `recall` is distinct true
subjects receiving one / introductions. Undefined ratios use −1. Value counts
delivered complexity, not repair jobs. Runner utilization is aggregate service
over provisioned seconds; specialized queues can grow below 100%.

| Mean over eight matched enterprises | Delivered | Stock | Exposure | Verified | Defense queue |
|---|---:|---:|---:|---:|---:|
| Human | 120.0 | 12.8 | 1,981 | 5.0 | 1.1 |
| Development | 331.6 | 78.5 | 11,942 | 11.5 | 1.3 |
| Defense | 112.0 | 9.1 | 1,222 | 2.8 | 55.4 |
| Symmetric | 177.0 | 28.9 | 4,555 | 4.8 | 101.1 |
| Delayed | 263.6 | 53.9 | 9,174 | 6.9 | 76.9 |
| Independent | 176.0 | 27.3 | 4,298 | 16.4 | 104.6 |
| Reserved | 203.8 | 33.0 | 5,265 | 18.6 | 87.1 |
| Adaptive | 338.9 | 73.9 | 10,272 | 17.1 | 14.1 |

Symmetric shipped 50.6 changes in the first fortnight but 16.5 in the last,
versus 20 in both for Human. Relative to Development it added 164.6 aggregate
repair wait-days (paired interval 145.5–183.8); this includes differences in
case volume. Of 179 Shared checks, 126 reused assumptions and 19 missed an
incomplete repair through common error. Independent added 11.6 verified
recoveries (8.1–15.2), but its exposure difference of −256 (−522 to +10)
was unresolved. The benign twin recorded 37 unnecessary interventions across
eight runs. These counts can be reconstructed by summing CLI `state` fields.

## Forecast, sensitivity and optimization

The forecast sampler generates independent seeds for a balanced 32-cell
development panel: four pressures × two sizes × two topologies × 80% or
95% reliability. These are scenario weights, not prevalence estimates.
The forecast sensitivity engine contrasts one change per matched enterprise
around 50% adoption on each side, level 4, shared verification, no reservation.
Autonomy 5 contrasts against 4 **with both diversified**. Reliability raises
both internal populations to 99%. Mean exposure differences, rounded:

| Change | Difference | Approximate 95% interval |
|---|---:|---:|
| Full development adoption | +1 | −407 to +410 |
| Full defensive adoption | −3,894 | −4,327 to −3,460 |
| Higher reliability | −2,535 | −3,215 to −1,854 |
| Diversified verification | +5 | −213 to +223 |
| One more reviewer | +619 | +327 to +912 |
| One reserved accelerator | −93 | −374 to +187 |
| Higher autonomy | +328 | +66 to +590 |
| Halve inference price | −1,448 | −1,797 to −1,099 |

Cheaper inference induced 61.2 more inference units but **reduced** direct
security spending by 155.3 credits (133.5–177.0). No spending rebound here.
Additional review can admit more risky changes. These are finite policy
contrasts, not derivatives or independent causal estimates for real firms.

In the burst sweep, after pressure subsided, the defense queue shrank by
18.2 items on average at 75% defense adoption but grew by 21.9 at 100%.
All 32 full-adoption queues grew despite mean utilization of 80%. This
brackets a saturation region between the two tested points, not a universal
threshold. At 50% adoption every queue stopped growing, yet all 32 stocks
grew. At 100% stock still grew in 24. For a stricter recovery test, require
the queue to exceed day 21 on every day of the burst's last week, then
return to or below day 21 **throughout** the final week. At 50%, 75% and
100% adoption all 32 enterprises met the overload criterion; respectively
one, zero and zero recovered. A falling queue is not a cleared queue.

The existing grid search crosses 50/100% development and defense, shared or
diversified checks and zero/one reservation at level 5. Maximize delivered
value less exposure/20, spending/20, human work/5 and three times residual
stock. These arbitrary weights make tradeoffs explicit. All 16 candidates
were nondominated on the five dimensions. Freeze candidate 6 (50/100,
diversified, no reservation) **before** scoring against Independent on 32 new
matched enterprises and 16 larger, 65%-reliable firms under bursty or correlated
pressure. Exposure differences were −319 (−683 to +45) and +179 (−626 to
+984), respectively. Neither supports a claim of robust superiority.

**Conclusion.** More automation helped when it improved quality or verified
repairs faster than incoming demand grew. It transferred bottlenecks when
monitoring filled specialized runners or reviewers released more work than
defense could absorb. Coding automation without matching discovery and
repair capacity accelerated debt even when almost nothing appeared queued.
Track stock, exposure, verified flow and delivered value together.

## Research foundations and limits

Microsoft Threat Intelligence's [October](https://www.microsoft.com/en-us/security/blog/2026/10/21/storm-0940-uses-artex-agentic-ai-connectwise-supply-chain-compromise/)
and [November](https://www.microsoft.com/en-us/security/blog/2026/11/06/artex-abuse-expands-as-cybercriminals-target-financial-sector/)
2026 reporting motivates varying aggregate pressure only. It provides no
calibration for these rates or mechanisms. The following are conceptual
precedents, not validation data:

- Anderson, *Why Information Security Is Hard* (2001), and Jensen & Meckling,
  *Theory of the Firm* (1976): incentives, agency and delegated authority.
- Kingman, *The Single Server Queue in Heavy Traffic* (1961), and Sterman,
  *Business Dynamics* (2000): contention, delays and feedback.
- Parasuraman & Riley, *Humans and Automation* (1997), and Littlewood &
  Miller, *Conceptual Modeling of Coincident Failures in Multiversion
  Software* (1989): supervisory control and common failure.
- Jevons, *The Coal Question* (1865), and Goel & Okumoto, *Time-Dependent
  Error-Detection Rate Model for Software Reliability* (1979): induced
  demand and changing latent stocks. Neither the elasticity nor the discovery
  curve is fitted. No long-run equilibrium or real-world purchasing advice
  follows from this finite synthetic panel.
