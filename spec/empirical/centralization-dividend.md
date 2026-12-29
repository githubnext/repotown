# The Centralization Dividend: ODD + D

[Studies](https://githubnext.github.io/repotown/studies.html#centralization-dividend) ·
[Slide](https://githubnext.github.io/repotown/cracktro/#com-centralization-dividend) ·
[Recipe](../../public/cracktro/studies/centralization-dividend.json) ·
[Worker](../../public/cracktro/studies/centralization-dividend.js) ·
[Model](../../src/engine/centralization.js) · [Analysis](../../scripts/centralization.mjs)

**Result in this synthetic population:** a new platform and a migration
are different investments. At 100 repositories the first-year greenfield
CAO advantage reversed by year three. At 1,000 and 10,000 it persisted
on average. At the same staffing ratio **none** of the four alternatives
beat continuing Local on average in the default migration grid. Frequent
upgrades or costly implementations can justify sharing code without
centralizing execution. See [findings](#findings) before applying a threshold.

## Purpose and patterns

Compare the discounted value of changing ownership with continuing Local,
**not** with doing nothing. A platform can lose despite fewer repairs: it
reserves staff, coordinates exceptions and concentrates operational risk.
Look for a negative contrast, a reversal after payback, or no crossing in
the observed range. This is an illustrative enterprise, not a fitted
forecast, a GitHub price sheet or evidence of a real company's return.

## Entities, state and scales

One replication is an entire enterprise, not a repository. Two-person
teams serve up to five repositories each. The platform draws staff from
the same workforce. A workflow installation links a repository, owner,
configuration, execution site, permission boundary and version to a
definition and its dependencies. Shared definitions have reverse consumer
edges; versions advance only after work. A legacy installation stays on
call until its replacement is validated and it is retired. One fiscal
year is 52 weeks (4, 4, 5 repeated), elapsed hours include weekends.

## Processes and scheduling

At Monday boundaries release due events, portfolio changes and common
dependency notices. Once a month, before the first shift, settle a wave
of campaign jobs. Then spend calendar hours on incidents, review,
maintenance, investment and product work. Changes completed in a shift
are visible at the next weekly boundary. Never borrow hours from the
next week. Observe after the month's final service, including incomplete
work; don't drain queues. Outages are interval exposures, not sums of
overlapping workflow durations. Unrecovered cases are censored.

## Decisions and emergence

Local maintains independent definitions. Templates copy upstream changes,
Reusable has local callers, CAO runs shared campaigns, Hybrid adds local
extensions. Configuration, authority, execution, implementation and owner
can be varied separately. Policies see current inventory, published
versions, past use and reported issues, not future tickets. The same work
can produce one shared repair and many validation jobs, or many repairs.
Scale economies and congestion emerge from these jobs and queues. The
maintainer playbook can delegate or retire; neither is a free repair.

## Initialization

Greenfield starts empty. Migration starts with version-one local workflows;
their original implementation is sunk for **every** arm. Do not charge
Local for reinstalling them. No warm-up or discard. Use the same keyed
population, demand and event streams in every arm, independent of how
many jobs actually run. The slide uses seed 7, months 1–12, Local and CAO;
the town is a separate illustration. Predict which spends fewer hours
and which costs less before revealing both numbers.

## Inputs and comparison plan

All rates, staffing, complexity and values are synthetic unless explicitly
supplied from offline observations. Keep the original [campaign](cost-of-automation.md),
[lifecycle](automation-economics.md), [enterprise AW](enterprise-aw.md)
and [runner capacity](enterprise-capacity.md) designs and archives separate.
Use a fixed one-year eight-seed catalog screen, then matched 10, 100,
1,000 and 10,000 repository panels observed at 12, 24 and 36 months.
Cross greenfield/migration with equivalent/native; don't pool estimands.
Screen uncertain inputs separately from enterprise draws and hold out new
populations and adverse scenarios for a frozen policy. No optional stopping.
Resample whole paired enterprise differences (1,000 percentile bootstrap
draws, seed 921). Retain every grid crossing, including reversals, and
report missing crossings as unobserved rather than extrapolating.

Use seeds 601–606 with one platform seat per 100 repositories (minimum
one) in the size panel. Screen one axis at a time with seeds 701–708 in
100-repo migrations through month 24. Also cross staff (1/2/4) with size
(50/100/200/400), native greenfield through month 12. Call a staffing
cell sustainable here only if mean utilization is at most 90%, mean
uninstalled plus unsupported at most 5% of intended installations and
mean outstanding work below one platform week per engineer. Use new seeds
801–824 for four predefined native migrations: small/quiet, high upkeep
with zero versus $2 exposure price, and high diversity/drift. Include
frequent-only and standard-only policies. Compare means, not selected
seed winners. Report positive paired benefit and completed rollovers for
migration recovery; measure payback from the original decision, including
rollout. Report a 90% loss tail; with six or eight draws this is only the
worst observed replication, not an estimate of rare disaster frequency.

**Follow-up, specified after screening.** Hybrid had the largest point
estimate at frequency 24 and complexity 5, but neither interval excluded
zero. Freeze those two one-factor settings separately, cross each with
0/8/30/60/100% shared release regression risk, and test on new seeds
901–932. Keep the primary contrast against Local; also report paired
Hybrid minus Reusable and CAO. Do not select a new finalist on these data.

## Submodels and limits

The ownership estimand fixes execution demand, selection, capability and
potential outputs. Charge a replacement service for missing capability;
never credit an unavailable workflow with doing the work. Native routing
instead uses live eligibility and pays for orchestration. Do not interpret
this contrast as targeting alone. A monthly wave is not a continuous
simulation of human GitHub activity. Validate acceleration against the
same workload through detailed CAO and Actions, not against observed
production performance. Report tail loss, open work and team dispersion
alongside means. Exclude product opportunity value from the ownership bill.

### Mechanisms and synthetic assumptions

| Input | Default and interpretation |
| --- | --- |
| Intake | 100 repositories, two workflows each. Workflow number `j` gets a request each month with probability `80% / j`. Complexity 2 of 5; Repo Assist capability 85. |
| Change | `frequency` is a **weekly percentage**, not releases/year. At 6%, expect 3.12 common notices/year. The lifecycle calendar chooses an Action, runtime, tool, API, model, prompt or service. Action, runtime, API and model deprecations interrupt installed versions. |
| Local variation | Each week a 1% chance per repository of permissions, restructuring, configuration, policy, integration, instruction, convention or handoff work. An independent fault has a 1% chance per installation-month. `shock` adds a common runtime deprecation in a named month. |
| Population | Heterogeneity 40 means a separate 20% chance per attribute of a nonbaseline stack, maturity, convention, regulation, autonomy, test, criticality or expertise draw. It is not the fraction of nonstandard repositories. Local context begins at the integer part of expertise (70) divided by 25, plus the expertise draw. Handoff resets context; completed local fixes rebuild it. |
| Adoption | 20% pin shared releases; template copies always require local adoption. One additional week of latency for pins/copies, plus one for autonomous teams. Support current and previous versions. A lagging or drifting workflow can silently fail even before losing support. |
| Release risk | Both local and shared implementations draw an 8% regression risk per release. One draw per definition, **not** per consumer. Try the first 10% of eligible consumers (rounded up, inventory order); a bad release harms already-installed pilot consumers, then needs detection, rollback and repair before retry. No costless failover. |
| People | Two 40-hour people per group of up to five repositories; one reserved platform seat when needed. New groups add people; departures do not automatically remove staff. Growth adds a percentage of initial size per month after initialization; churn removes a percentage of live repositories. Both default to zero. |
| Costs | $60/engineering hour, $2/runner hour, $1/100 AI Credits; $1 per affected repository-hour, tripled for critical repositories. Discount monthly flows at 5% effective annual rate. No assumed future resale value. |

The [campaign adapter](../../src/engine/ownership-campaign.js) reserves
one lane per admitted job, rounded up to 70% of demand per workflow.
One issue-fix proposal per target, no retries or cooldown. A ranked wave
spends 15 runner minutes and one credit before dispatch. Each proposal
uses 60 minutes and ten credits. The detailed path advances Actions and
CAO through the quarter-hour boundaries; the fast path specializes their
selection and uses the same Repo Assist outcome function. Both settle
before human work. There is no claim about general runner contention,
actual patch correctness or the timing of a real review.

**Equivalent** uses the same local registration order, worker start,
potential outcomes and review requirements in every arm. A missing,
broken or stale installation still pays for the benchmark attempt. A
potential success it cannot supply requires manual replacement, not an
automation success. The replacement earns the duty's hours only when
served and costs those same hours. **Native** admits ready installations;
platform execution ranks by avoided manual hours while local execution
uses registration order. Mixed execution divides the same admission
limit between groups. Unselected and unsuccessful duties use local
capacity. Completed service, review timing and uncovered demand can differ.

One definition costs `4 + 6 × complexity` hours to build and `complexity`
to test. Every new consumer needs enrollment, configuration, authorization
and validation as applicable. A migration keeps the old installation
until validation, pays for a duplicate run and queues retirement.
`portfolio` rules match a one-based repository and/or workflow; last
match wins. A rule can override `owner`, `implementation`, `configuration`,
`execution` and `authorization` independently of the strategy defaults.
For example, use `start: "migration"` with a Local default and
`portfolio: [{ workflow: 1, strategy: "CAO", authorization: "local" },
{ repository: 3, workflow: 1, strategy: "Hybrid" }]` to migrate one
workflow, retain local permission checks and specialize one consumer.

Owners learn by repair type. Shared repairs pay compatibility work per
variant plus a logarithmic consumer term; the platform also queues
inventory, operations, pairwise staff coordination, policy, evidence and
quarterly optimization. Hybrid variants use local extensions. Unfunded
variants cannot displace the predecessor. Deferred repairs age in queues;
abandonment can strand work indefinitely. Work is rounded up to quarter
hours. Incidents and rollbacks precede review/support, then upkeep, then
investment. Service is FIFO within a class. The platform takes hours from
local teams on a rotating basis; unused reserved time is paid, not lent
back. The engine accepts a portfolio work `calendar` for the platform.
These effort functions are assumptions, not estimated productivity ratios.

### Ledger and observation

- Pass a receipt callback as the third argument to `centralization(seed,
  settings, receipt)` to stream hours, minutes, credits and dollars by
  team, repository, workflow, definition, version, strategy and activity.
  A shared job has one receipt stream, not one copy per beneficiary.
  Enterprise overhead and overlapping exposure are not arbitrarily
  assigned to one workflow. The team display allocates platform spending
  equally and shows **undiscounted** differences.
- Total ownership cost is local ownership hours plus **reserved** platform
  hours at the wage, plus runs and credits. Platform work is inside the
  reservation. Failed, duplicate, review, support, incident and retirement
  work are components, not surcharges. Outstanding queued and deferred
  hours valued at the wage are a separate liability, not yet payroll.
  `costPerRepo` uses live repositories, `perOutcome` useful completions,
  `perInstall` cumulative installation attempts. `onboarding` is hours
  per started enrollment; `marginal` instead reruns 100 versus 101
  repositories, including congestion and a newly formed team.
- Available hours reconcile to platform reservations, local ownership,
  ordinary manual duties and product work. Recovered capacity is gross
  duty hours less local ownership and platform reservations. A completed
  eight-hour product change includes one review hour. `clean` subtracts
  installation incidents from completed product changes; it is a proxy,
  not observed defect-free merges. Do not monetize it again.
- Discount each month's change in gross hours valued at the wage minus
  cost and criticality-weighted loss. `benefit` is that cumulative net;
  the **dividend** is its paired difference from Local. Terminal worker
  `first` and `sustained` refer to own nonnegative net with useful work.
  The lab and panels instead use the first **strictly positive difference**
  and the start of the last uninterrupted positive run through the horizon.
  A crossing is not proof of completed enrollment. `recoveryProbability`
  additionally requires all planned migrations to have finished by the
  endpoint. Missing crossings are null; undefined worker ratios/times
  use −1 and become null in the archive.
- `blast` counts peak distinct repositories down, `faultBlast` the worst
  one-release pilot and `recoveryPeak` repositories restored together.
  `repoHours` counts at most 168 hours per repository-week. Detection
  and recovery are conditional means in elapsed hours over observed
  events, not imputed times for open incidents. The 90% CVaR is the
  mean of the worst 10% of paired **losses**, using fractional mass at the
  boundary. It can be negative if even the tail gains.

## Findings

All dollar contrasts below are **alternative minus Local discounted
benefit** unless labeled otherwise. Positive favors the alternative.
Intervals describe sampling across synthetic enterprises, not uncertainty
about the model. Screening intervals are marginal, not multiplicity-adjusted.

### The registered year

[Eight matched greenfield enterprises](../experiments/2026-12-29-centralization-dividend.json),
100 repositories, equivalent execution. Columns are means per enterprise.

| Strategy | Ownership cost | Upkeep hours | Useful outcomes | Dividend [paired 95% interval] |
| --- | ---: | ---: | ---: | ---: |
| Local | $632,815 | 3,820 | 652 | reference |
| Templates | $474,437 | 1,821 | 472 | $13,985 [−66,209, 106,645] |
| Reusable | $399,265 | 742 | 502 | $122,032 [69,480, 186,702] |
| CAO | $405,880 | 648 | 309 | $117,919 [43,281, 195,499] |
| Hybrid | $409,851 | 926 | 560 | $103,430 [55,709, 162,083] |

All five mean **absolute** nets were negative. CAO saved $226,935 in
ownership cost but added 78,897 affected repository-hours. Its 586
manual replacements versus Local's 244 explain how matched potential
output can coexist with 343 fewer useful outcomes. A service-level
constraint can reject an otherwise positive dividend. In the slide
(seed 7), CAO spent $438,090.60 versus $711,210.60, yet cost $2,306
versus $1,143 per useful outcome. Five of 20 teams lost under equal
platform cost sharing despite a positive enterprise dividend.

### Size, horizon and staffing

[Scale and sensitivity archive](../../public/cracktro/studies/ownership-surface.json).
CAO contrasts in **$ thousands**; 12/24/36 are months on the same paths.

| Repositories | Equivalent greenfield, 12 / 24 / 36 | 36-month interval | Native greenfield, 36 | Equivalent migration, 36 |
| ---: | ---: | ---: | ---: | ---: |
| 10 | −79 / −190 / −298 | [−312, −283] | −292 | −327 |
| 100 | +175 / +23 / −143 | [−226, −51] | −78 | −518 |
| 1,000 | +2,761 / +2,248 / +1,611 | [23, 3,674] | +2,169 | −2,042 |
| 10,000 | +27,743 / +22,909 / +16,756 | [338, 37,493] | +22,335 | −21,717 |

The first positive tested size moved from 100 to 1,000. The grid
brackets a change, not an exact cutoff, and staff also scale with size.
At 1,000 the worst of six three-year greenfield draws still lost $1.05M.
At 100 only one of six remained positive at month 36. No default
migration mean crossed zero at any tested size/horizon in either estimand.
At 100→101 repositories, one-year incremental ownership cost averaged
$6,614 [5,671, 7,498] Local and $404 [−5,756, 4,033] CAO. A reservation
can absorb another consumer; a negative observation is not a rebate.

In the native staffing screen the largest passing loads were **100
repositories per CAO engineer** and 400 for Templates, Reusable and
Hybrid (the upper grid edge, not a capacity guarantee). One CAO seat at
100 used 79% of capacity; at 200 it used 99%, with 121 hours queued
and 60 uncovered installations. Two seats at 200 reduced these to
69%, three hours and zero. One at 400 left all 800 installations
uncovered despite a positive relative net: **do not select on cost alone**.

### Maintenance, diversity and concentrated risk

At 100 repositories and 24 months no tested utilization (0–100%) made
default migration pay. More use also increases replacement work while
waiting. Hybrid overtook CAO in point estimates between heterogeneity
25 and 50, but at 50 the paired difference was +$46k [−75k, 177k];
both lost to Local. Increasing weekly local divergence from 0 to 6%
moved CAO from −$247k to −$675k. Higher local expertise, adoption delay
and more reserved seats also hurt the CAO contrast at these settings.
At five workflows Hybrid approached parity (−$5k); at 5% monthly growth
Reusable approached it (−$33k). Neither establishes a positive threshold.

The screen first favored Hybrid and Reusable at 24% weekly change
(between 12 and 24) or complexity 5 (between 3 and 5). On the
[32 fresh enterprises](centralization-confirmation.json), separately
varying release risk at high upkeep gave the following **$ thousands**:

| Shared regression risk | Reusable | CAO | Hybrid [95% interval] | Hybrid 90% CVaR loss |
| ---: | ---: | ---: | ---: | ---: |
| 0% | +117 | −450 | +119 [63, 176] | 135 |
| 8% | +81 | −454 | +72 [10, 133] | 228 |
| 30% | −31 | −464 | −43 [−119, 29] | 447 |
| 60% | −137 | −475 | −171 [−248, −91] | 536 |
| 100% | −231 | −481 | −273 [−342, −204] | 620 |

At 8%, Hybrid beat CAO by $526k [444k, 606k], **not clearly Reusable**
(−$9k [−30k, 10k]). It crossed once or more in 29/32 enterprises,
recovered in 21/32, with a median sustained month of 8 among those
21. Even then, 31 of 200 installations on average were uncovered at
the cutoff. At complexity 5 with ordinary upkeep and 8% risk, Hybrid
gained $170k [75k, 271k], Reusable $198k [110k, 294k]. Increasing shared
risk changes both frequency and concentration relative to independent
local releases; it does not identify a pure correlation coefficient.

The separate native validation panel found no winner over Local in
the ten-repository quiet case or the 200-repository high-divergence
case. At 100 repositories and 12% weekly change, with **zero** exposure
price, CAO gained $194k [129k, 267k], recovering in 22/24 enterprises
(median sustained month 13 conditional on recovery). Reusable gained
$327k and Hybrid $288k. At **$2**, CAO lost $872k [−1,082k, −667k]
and recovered in 2/24. Because the price does not change behavior,
linear interpolation between these same paths gives mean indifference
near $0.36 per weighted repository-hour for CAO and $0.81 for Reusable.
These are model prices, not estimates of actual outage damage.

### Nested forecast and frozen policy

The [forecast](forecast/v1/centralization.json) varies weekly change
and heterogeneity in eight independent parameter blocks with three
enterprise draws each. At month 12 the equivalent migration CAO gap
was −$169k [−224k, −124k] resampling **blocks**. Within-block simulation
SD was $85k; parameter SD was $61k (variance of block means less within
variance divided by three). Both are noisy. The paired extra-seat
contrast was −$40k [−96k, 16k] and switching to Hybrid −$30k
[−73k, 13k] using the forecast's block-normal intervals.

The [search](optimization/v1/centralization.json) evaluated 24 random
policies plus the CAO default on four native migration draws. It maximized
benefit less outstanding liability with guardrails on clean delivery,
uninstalled and unsupported assets. Choices include workflow frequency
and repository standardization, mixed ownership, staffing, exceptions,
rollout waves, upgrade cadence, canaries, versions, customization and
retirement. It froze **Local, eight-week nonurgent cadence, four supported
versions and retirement enabled**. The version limit matters little for
immediate local adoption. Score advantage over CAO was $212k in development,
$173k on six fresh upgrade cases and $244k [162k, 349k] on eight unseen
enterprises with a month-five shock, high diversity, drift and 35% shared
release risk.

The post-selection audit on those same eight held-out enterprises gives
**benefit** gaps of +$231k [156k, 331k] versus all-CAO, +$383k
[259k, 521k] versus frequent-only CAO, +$200k [159k, 248k] versus
standard-only CAO and +$84k [38k, 138k] versus unchanged Local. This
is not an independent second validation or an exhaustive optimum. The
finalist's own held-out mean benefit was −$377k. Do not deploy it from
this result or interpret relative savings as a case for automating.

## Calibration, validation and replay

No production observations were used. For offline profiles, run
`node scripts/empirical/ownership.mjs profile.json`. Supply `settings`,
`months`, distinct `seeds`, integer parameter `bounds`, `trials` and
`observations` for the same enterprise window. The [adapter](../../scripts/empirical/ownership.mjs)
accepts [repository exports](automation-economics.md#offline-calibration)
for modification counts and concluded-run failure rates, `versions`
as `{current, latest}` pairs for lag ≥1 and ≥2, `upgradeLatency` in
elapsed hours, `repairHours` per completed job and a `support` request
count. Omit unavailable series; empty commit history is an observed zero.
Scale counts to the same observation window and inventory before fitting.
The bounded calibration search returns losses, near-optimal ranges and
a candidate `profile`, not an identified causal model. Supply that
profile as engine settings and validate against withheld windows before
changing assumptions. Commit no raw exports.

The [controls](../../test/centralization.test.mjs) include identical
repositories, zero maintenance, independent failures, zero staffing,
deferred work, migration, boundary overrides, overlap and double-entry
checks. With one simple workflow and no activity, Local costs 20 hours
per repository. CAO builds and tests once (18 hours), needs two hours
per installation and still reserves 1,040 hours over 26 weeks. One
deprecation produced ten Local repairs versus one shared repair and ten
adoptions. At 10% versus 100% canary, the bad-release blast was one
versus ten. Overlapping outages were charged once.

On Node 26.15.1, seed 7, all five native migrations over 36 months with
a month-five shock, fast versus detailed wall times were 22/53 ms at
10 repositories and 84/253 ms at 100. Maximum absolute discrepancy
across **all monthly numeric outputs was zero** at both sizes. Fast only:
701 ms at 1,000 and 9.30 s at 10,000. Single-run timings are indicative,
not portable. No detailed validation above 100 or independent validation
of weekly labor aggregation against continuous NPCs. The simulation
keeps sparse consumer sets, due-week callbacks and priority queues; it
still visits repositories weekly. Only explicit tracing expands the graph
for display. Enterprise-scale panels run in Node, not in the browser UI.

Use Node 26.15.1+ and the source revision in the experiment. From the
repository root:

```sh
npm run build
node scripts/study.mjs run centralization-dividend --jobs 2
node scripts/experiments.mjs show 2026-12-29-centralization-dividend
node scripts/experiments.mjs replay 2026-12-29-centralization-dividend
node scripts/centralization.mjs verify
node scripts/centralization.mjs confirm | cmp - spec/empirical/centralization-confirmation.json
node scripts/centralization.mjs benchmark
node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/centralization.json --jobs 2
node scripts/study.mjs optimize --replay spec/empirical/optimization/v1/centralization.json --jobs 2
node scripts/centralization.mjs audit
```

`surfaces` regenerates the four-decimal JSON used by the lab; `verify`
compares without writing. `record` is write-once and requires committed
source. In Studies, use **Explore** on a trial, change enrollment, staff,
execution, migration or runtime shock, then **Compare with Local**. The
interactive counterfactual does not change the archived surfaces.
