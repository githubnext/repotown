# Production: paired simulation study

These are measurements of RepoTown rules on fictional traffic, **not**
estimates of real incident rates, productivity or staffing requirements.

```sh
node --test test/production-study.test.mjs
node scripts/production-study.mjs > production-runs.json
```

The second command runs `src/engine/production.js` directly. The JSON contains
scenario overrides, per-seed metrics, comparisons (`treatment-reference`) and
the debt × weather interaction. No browser, wall clock, network or worker timing
enters the experiment.

## Design

Each of 34 one-week conditions and eight longer conditions uses seeds
`production-0` through `production-127`.
Weather, transition and sampling streams are keyed separately by the engine.
Each run starts healthy on Monday at 09:00 and lasts 672 quarter-hours, with
four engineers, one weekly owner, 900 requests per tick, no warm-up and no
draining after the cutoff. Baseline debt is 0.4 and quality 0.8 on the initial
and all ordinary artifacts. Request a successful 120-line deployment every
six hours starting at time zero. Use the engine defaults unless noted.
The release schedule is exogenous; feature hours measure available capacity,
not completed work. Interventions, freezes and coalescing can change what
actually reaches production.

Bracketed entries show **mean within-seed differences [approximate 95%
confidence intervals]**, rounded after calculation. Compute the sample standard
deviation of paired differences and use ±1.96 SD/√n. The intervals describe
Monte Carlo variation, not uncertainty in assumptions. These are exploratory
contrasts without multiple-testing correction. JSON also reports nearest-rank
medians and p95s, sample SDs and contributing sample sizes. Runs without an
applicable event have missing durations, not zeros; conditional contrasts use
only complete pairs. Report unresolved incidents and elapsed incident hours
through the cutoff separately to expose right censoring.

`restoreHours` uses the first fault sample through the first healthy sample,
not incident resolution. The reference mean among 125 runs with completed
episodes was 2.02 h [1.91, 2.14], median 1.94 h and p95 3.17 h.

## Current-engine replay (2026-12-28)

The full run at `84e69f2c` (Node 26.15.1) reproduced all six pooled
severity and deployment rows below. The 128 reference weeks recorded
1,865,880 failed requests and 567 incidents. Daily batching still added
2,692 failed requests per week relative to two-hour releases (paired 95%
interval 822 to 4,563). No weekly arm triggered the invalid-accounting
check. This is the original release model, not a new sample or a test of
the [observability policies](empirical/observability.md).

## Reference week

Across 128 runs, mean availability was 97.59% (14,577 failed of 604,800
requests), throughput 0.976 successful requests/s and end-of-week observed
budget consumption 2.41 times the allowance. The median run's request p95
was 800 ms, including timeouts. Median/p95 weekly failures were 13,230/30,960.
Mean degraded and unavailable time were 6.77 and 2.02 hours respectively.

There were 4.44 faults, 4.43 detected incidents and 0.10 unresolved incidents
per week. For 125 weeks with qualifying events, the mean delay from fault
onset to a new incident on its first observed sample was 0.25 h; detection to
acknowledgement, mitigation and resolution averaged 0.25, 0.75 and 2.05 h.
These are means of within-week means. The hidden journal is read only after
the run; a further fault covered by an existing incident need not page again.

Weekly means: 27.99 ordinary deployments, 3.41 rollbacks, 0.75 fixes, 1.17
freezes occupying 2.93 h, 1.60 night pages and sleep interruptions, 4.50
context switches, 13.56 operational hours (9.95 incident hours of labor),
9.67 recovery hours and 151.86 effective feature hours across the team.

### Severity and change failure rate

Count each incident once at its highest observed severity. A successful
ordinary deployment is affected if its distinct version incurred at least
one engine-labelled regression. The engine uses a six-hour attribution
window; this is not proof of causation. Exclude fixes, rollbacks and failed
attempts from both numerator and denominator. JSON reports each week's
rate; these tables pool counts across weeks, weighting by exposure.

| Condition | Minor / major / critical incidents | Affected / ordinary deployments | Pooled rate |
|---|---:|---:|---:|
| Baseline | 0 / 416 / 151 | 542 / 3583 | 15.13% |
| High debt | 0 / 678 / 320 | 900 / 3582 | 25.13% |
| High debt in storms | 0 / 1392 / 1144 | 2041 / 3544 | 57.59% |
| Frequent changes | 0 / 344 / 126 | 470 / 10678 | 4.40% |
| Daily batches | 0 / 492 / 208 | 272 / 896 | 30.36% |
| Budget freeze | 0 / 336 / 114 | 202 / 1316 | 15.35% |

Default degraded traffic already exceeds the major threshold. Minor budget
notices are not incidents. A higher per-change rate can accompany fewer
affected deployments; compare failed requests and delivery volume as well.

## Exposure and interaction

| Change | Failed requests | Detected incidents | Effective feature h |
|---|---:|---:|---:|
| Debt 0.1 → 0.8 | 18369 [16452, 20286] | 5.0 [4.6, 5.4] | −3.9 [−4.3, −3.5] |
| Quality 0.4 → 0.95 | −15814 [−17538, −14090] | −4.3 [−4.7, −4.0] | 3.2 [2.8, 3.6] |
| Clear → storm all week | 39259 [35527, 42991] | 7.9 [7.4, 8.3] | −7.5 [−8.2, −6.9] |
| Higher debt in clear weather | 9080 [7941, 10219] | 3.0 [2.7, 3.3] | −2.4 [−2.7, −2.0] |
| Higher debt in storms | 78100 [73422, 82779] | 13.5 [13.0, 14.0] | −11.5 [−12.2, −10.7] |
| Storm debt effect minus clear debt effect | 69020 [64307, 73734] | 10.5 [9.9, 11.1] | −9.1 [−10.1, −8.2] |
| 40 lines every 2 h → 480 daily | 2692 [822, 4563] | 1.8 [1.6, 2.0] | −1.8 [−2.3, −1.3] |

The interaction uses all four cells within each seed, not a comparison of
overlapping intervals. It reflects both the hazard function and recovery
dynamics. Both batching schedules offer 3,360 lines; the contrast jointly
changes size and cadence. Debt and missing quality have equal default
coefficients: high debt and low quality here give identical mean failures,
not independent evidence of two different mechanisms.

## Operational trade-offs

| Change from baseline | Failed requests | Unavailable h | Effective feature h |
|---|---:|---:|---:|
| Disable intervention | 77219 [66620, 87818] | 16.3 [13.5, 19.2] | 4.1 [3.6, 4.6] |
| Disable critical freeze | 1346 [−224, 2917] | 0.4 [−0.1, 0.8] | −0.1 [−0.3, 0.0] |
| Also freeze on budget exhaustion | −3793 [−4755, −2831] | −0.6 [−0.8, −0.3] | 0.6 [0.4, 0.8] |
| Observe after 2 h instead of 15 min | 13718 [11224, 16212] | 2.3 [1.6, 2.9] | −1.5 [−2.0, −1.1] |
| Disable night paging | 10131 [8013, 12248] | 1.6 [1.0, 2.2] | −0.2 [−0.4, 0.0] |
| Double hourly fatigue cost | 160 [−31, 352] | 0.0 [0.0, 0.1] | −0.4 [−0.4, −0.3] |
| Halve hourly recovery rate | 0 [0, 0] | 0 [0, 0] | −0.2 [−0.2, −0.2] |

Without intervention, mean incident count **fell** to 0.98 because an
unresolved incident absorbs subsequent symptoms. Fewer pages are not proof
of better service. Budget gating cut failures but froze delivery for 112.04 h
on average, leaving 14.13 requests pending and only 10.28 ordinary deployments.
Disabling night paging eliminated night pages, but mean detection-to-resolution
rose to 3.84 h. Slower recovery increased recovery hours to 17.90.

Disabling rollback in favor of fixes changed failures by −123 [−215, −31].
Do not generalize this result: fixes can improve quality, and the workload
never injects a failed deployment. FIFO outside freezes produced no difference
in failures; emergency work already waited only one tick. This schedule
does not demonstrate that priority is unnecessary under contention.

## One-at-a-time sensitivity

Changes in mean failed requests versus baseline when scaling one parameter
and holding all others fixed:

| Parameter (default) | ×0.5 | ×1.5 |
|---|---:|---:|
| Baseline hazard (0.006/h) | −7014 [−8105, −5923] | 6685 [5588, 7782] |
| Debt (1.4) | −3438 [−4093, −2784] | 4455 [3471, 5439] |
| Quality deficit (1.4) | −1828 [−2286, −1371] | 1868 [1245, 2490] |
| Stress (1) | −2336 [−2919, −1752] | 3376 [2450, 4302] |
| Interaction (1.5) | −1056 [−1450, −663] | 1236 [708, 1764] |
| Recent change (1.5) | −1847 [−2312, −1382] | 1955 [1336, 2574] |

The baseline hazard is particularly influential in this range. Constant
traffic excludes load spikes. Treat these as model checks, not calibration.

## Pathology checks

`checks` counts **weeks out of 128**, not individual events. Downtime and
freeze thresholds are cumulative; a pending request or unresolved incident
at cutoff does not alone prove starvation. These are diagnostic thresholds,
not failure conditions for the experiment.

| Condition | No faults | ≥24 h unavailable | ≥84 h frozen | Ordinary requests held at cutoff | Any fatigue ≥0.7 | Incident open at cutoff |
|---|---:|---:|---:|---:|---:|---:|
| Baseline | 3 | 0 | 0 | 0 | 1 | 13 |
| High debt | 0 | 0 | 0 | 0 | 3 | 17 |
| High debt in storms | 0 | 31 | 0 | 0 | 72 | 37 |
| Budget freeze | 3 | 0 | 92 | 105 | 0 | 11 |
| No intervention | 3 | 44 | 1 | 4 | 0 | 125 |
| Double fatigue cost | 3 | 0 | 0 | 0 | 9 | 13 |

No invalid severity totals, failed-request counts, affected-version counts,
fatigue ceilings or time bounds appeared in 4,352 one-week runs. The
baseline was neither fault-free nor permanently down. Stress exposed a
fatigue problem, and budget gating often blocked delivery for most of the
week. Every condition above still had at least one ordinary deployment per
run, unsurprising because the first submission precedes any observation.

In high-debt storms, 122/128 weeks consumed over 40 incident labor hours;
9/128 spent at least a day with duty-owner fatigue ≥.7. Under the budget
gate, 119/128 had a pending batch age of at least 24 h. None of those two
arms or the baseline showed ≥84 health transitions, a tired team with no
recorded recovery time, or <10% of nominal team feature capacity. These
flags detect extreme behavior, not unbounded growth: a finite study cannot
rule out indefinite freezes under persistent stress. Coalescing bounds the
number of stored candidates but not the count of requests they represent.

## Eight-week feedback experiment

`longitudinal` keeps one simulation per seed and arm running for 5,376
ticks without resetting fatigue, queues, deployed artifacts or incident
state. The workload below is a **synthetic policy in the harness**, not
another runtime rule. Start at debt 0.4. Each effective hour spent on
features adds 0.001 debt; each maintenance hour removes 0.01. Either
accumulate debt without maintenance, or divert up to 20% of each tick's
capacity to outstanding debt before feature work. Clamp debt to [0,1].
Every 20 effective feature hours request a 120-line artifact at quality 0.8
with current debt. Only actual deployments alter production exposure.
Thus incidents reduce available hours, changing both maintenance and the
timing and debt of future releases. The harness checks that completed
work plus unfinished hours and maintenance equal available capacity.

Entries with a slash are **accumulate / repay** means. Failures, maintenance
and ordinary deployments are eight-week totals. The failure difference is
repay minus accumulate, paired within each team size (128 seeds per arm).

| Team | Final deployed debt | Maintenance h | Deployments | Failed requests | Failure difference [95% CI] |
|---:|---:|---:|---:|---:|---:|
| 1 | .647 / .098 | 0 / 53.8 | 12.61 / 10.11 | 89350 / 57183 | −32167 [−34424, −29909] |
| 2 | .954 / <.001 | 0 / 90.0 | 28.02 / 24.50 | 128924 / 51470 | −77454 [−81108, −73800] |
| 4 | 1 / .001 | 0 / 148.2 | 59.30 / 53.67 | 187647 / 49896 | −137751 [−142282, −133221] |
| 8 | 1 / .002 | 0 / 264.4 | 122.44 / 111.72 | 227403 / 51124 | −176278 [−181829, −170728] |

On-call capacity is the starting owner's effective hours during their week;
post-call capacity tracks that **same person** in the following week
(seven observed follow-ups per seed). For a solo engineer the next week is
also on call. Capacity is before maintenance allocation. Night pages are
team totals over eight weeks.

| Team | Night pages | On-call h/week | Following week h/week | Team feature h after maintenance |
|---:|---:|---:|---:|---:|
| 1 | 10.83 / 7.02 | 32.61 / 33.65 | 32.56 / 33.73 | 261 / 215 |
| 2 | 15.02 / 6.21 | 31.69 / 33.97 | 39.66 / 39.79 | 571 / 500 |
| 4 | 20.38 / 6.04 | 30.06 / 34.01 | 39.65 / 39.83 | 1198 / 1082 |
| 8 | 23.10 / 5.89 | 28.89 / 33.92 | 39.63 / 39.83 | 2468 / 2246 |

For four engineers, accumulating debt raised failures from 12,956 in week
one to 29,566 in week eight, while repayment moved from 8,918 to 6,602.
Repayment recovered 3.95 [3.78, 4.11] on-call hours/week but just 0.18
[0.16, 0.20] hours the following week. Across the team, 32.97 [31.66,
34.28] recovered hours did not offset 148.17 hours spent on maintenance.
This is not a staffing recommendation: larger teams also generate more
changes against one shared debt ceiling. Repayment changes release cadence
as well as debt; the fixed-cadence contrasts above isolate debt more closely.
