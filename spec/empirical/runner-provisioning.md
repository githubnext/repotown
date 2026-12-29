# ODD: Predictive runner provisioning

**Purpose.** When is a shorter Actions queue worth paying for capacity
before jobs become eligible? This extends the [Actions kernel](actions.md)
and Runner Commons, not a second queueing simulator. All results below are
synthetic. Neither the controller nor the prices describe GitHub internals.

## Entities, time and initialization

One `createActionRuntime` owns jobs, admission, clocks, runners and money.
Keep `policy` for assignment; set `provisioning.policy` for supply. Omit
`provisioning` for unchanged legacy behavior, including legacy burst pools.
For example, in simulation seconds and arbitrary credits:

```js
{
  policy: "fair",
  provisioning: {
    policy: "hybrid", interval: 30, up: 1, down: 2, budget: 24,
    quotas: { studio: 8 }, week: [0.2, 1.3, 1, 1, 1, 0.8, 0.2],
    calendars: { studio: { "2026-12-25": 0.1 } }
  },
  pools: [{
    id: "linux", organization: "studio", labels: ["ubuntu-latest"],
    capacity: 2, min: 0, max: 10, warm: 1, pendingLimit: 4,
    startup: { samples: [90, 150] }, startupFailure: 0.02,
    idleExpiry: 90, cooldown: 120, startupCost: 0.12,
    quantum: 30, idlePrice: 0.001, price: 0.003
  }]
}
```

`capacity` is ready inventory at entry, not a free replacement stream.
`min` defaults to that size. `max` includes outstanding requests. An accepted
request charges startup once and enters provisioning in the same event.
Startup uses the existing fixed, empirical, lognormal or exponential
service sampler (otherwise `provision`) plus preparation. Pool-local request
ordinal and seed identify independent startup and Bernoulli failure draws.
Failure retires the identity and backs off new requests. A ready runner may
be assigned, acknowledged, busy, then ready again; an explicit reduction
drains active grants through release. Ephemeral runners terminate on release.
Outages retain the kernel's loss semantics. Failures and terminations stay
in the bounded event trace, not in live capacity. Snapshot the runtime,
including its controller windows, leases, next wake and request counters.

**Economics.** Initial inventory has sunk startup cost. A ready idle runner
prepays `quantum` seconds on first idle observation and on renewal. Unused
lease time is not refunded. Execution uses the separate existing service
meter and inference is reported separately. The hard infrastructure ceiling
covers starts and idle leases, not execution. A runner unable to renew is
retired, not interrupted mid-job. Budgets and organization-owned pool
quotas can override warm/minimum targets. Shared enterprise pools are not
attributed to a tenant without an explicit owner. Existing hosted and
organization service limits still apply at assignment.

## ODD+D: decision and observation boundary

After due triggers, availability, progress and scheduling settle, reconcile
on kernel events and timer wakes, not render frames. Each unserved eligible
job contributes pressure to one matching pool with room, respecting hosted
limits. Count pending inventory before ordering replacements. `up` and
`down` are minimum absolute changes, with exceptions for minimum and warm
capacity and starting an empty pool under pressure. Downscaling waits for
cooldown and idle age; it never preempts. Inspect `fleet decision` events
for pressure, busy/pending counts, forecast paths, desired and applied
changes, quota, spending and limiting reason.

* `static` targets initial inventory; `reactive` targets busy plus eligible
  pressure. `target-utilization` changes capacity outside `low`–`high`
  (default 45–80%).
* `scheduled` adds expected cron work to reactive demand. `predictive`
  rounds up anticipated active work plus the upper forecast divided by
  the horizon. `hybrid` takes the larger of this and reactive demand.
* `budget-constrained` uses hybrid demand, prioritizes pressure per start
  plus first lease cost and paces starts with 20% initial credit plus a
  linear allowance through `budgetHorizon` (default one hour), looking
  ahead one startup horizon. This is a greedy heuristic, not an optimum.

Forecasts use **runner-seconds per compatible pool**. The horizon rounds
mean startup plus one control interval up to whole intervals. Estimate
remaining service from declared step means, setup, acknowledgement,
hardware speed, observed usage and a first-order cancellation/retry
adjustment. Count expanded DAG rows including blocked successors as
anticipated work, not eligible pressure. This approximates parallelism:
it does not solve the critical path or predict conditional skips. Flexible
work is attributed to the first compatible pool until assigned. Cron
projections expand registered definitions, not future event payloads.
No sampled due time, quoted duration, future incident, hidden arrival
stream or future outcome enters decisions.

Each of the last 64 complete non-overlapping windows supplies one path
of unscheduled offered work, retaining co-arrivals and matrix correlations
within a pool. A cold start uses zero history. Scale by `bias` and the UTC
weekday factor (Sunday first), overridden by a known organization date.
Apply `spread` around the median, floor at zero, and add known scheduled
work. Record p10/p50/p90. Score frozen forecasts on completed windows
against **offered expected work**, not successful executions or uncensored
latent times. Coverage is the inclusive central 80% interval hit rate;
error is median absolute prediction error averaged across pool-windows.
These are not calibrated probabilities for an individual job. No
cross-pool covariance or learned seasonal model is assumed.

## Refresh: a warm reserve during the shift

Engine `84e69f2`, Node 26.15.1, one worker:

```sh
node scripts/build.mjs
node scripts/study.mjs run runner-provisioning --jobs 1
node scripts/automation-sensitivity.mjs runner-provisioning
```

On the seven-arm Monday recipe (41–43), mean started-job p95 was 918 s
static, 239 reactive, 231 target-utilization, 152 scheduled, 133 predictive
and 118 for both hybrid and budget-constrained. These are **not** the
evaluation seeds in the original search below.

The new comparison reuses the one-hour shift and seeds 151–156, changing
only the Linux warm target from zero to one spare. Each cell is a pair of
means (default → warm); JSON also gives each seed pair.

| Policy | Eligible wait (job-s) | Misses | Delivered value | Cost |
|---|---:|---:|---:|---:|
| Reactive | 25,937 → 25,622 | 38.7 → 39.7 | 54.2 → 57.5 | 59.26 → 61.00 |
| Predictive | 26,012 → 25,743 | 39.0 → 39.5 | 54.7 → 57.7 | 61.80 → 63.79 |
| Hybrid | 25,793 → 25,417 | 40.0 → 39.5 | 56.3 → 59.2 | 63.40 → 64.37 |

All six arms averaged 2.5 unfinished runs. Lower cumulative wait did not
consistently reduce deadline misses. The reserve is a scaling target, not
a guaranteed available runner. These reused seeds are exploratory, not a
new holdout or a rerun of policy selection.

## Experiment and reproducible exploratory results

```sh
npm ci
npm run build
node scripts/study.mjs run runner-provisioning --jobs 4
node scripts/runner-provisioning.mjs > runner-results.json
```

The [recipe](../../public/cracktro/studies/runner-provisioning.json)
compares seven policies on Monday. The [panel](../../scripts/runner-provisioning.mjs)
adds a one-warm reactive arm and frozen hybrid. Each one-hour arm shares
four repositories, the fair scheduler and keyed offers, incident clocks,
cancellations, change quality and latent service by attempt. Retry counts
and actual consumption may differ. The [regimes](../../public/cracktro/studies/provisioning-workload.js)
vary cron concentration, surprise batch timing, agent limits, matrices,
service spread, failure, hardware, review/integration speed, prices,
forecast bias/spread and constraints. The batch is disclosed only at arrival.

The existing hill search uses six sensitivity probes, then local moves,
on Monday and burst seeds 41–43. Score = delivered value minus total CI
cost, one point per 300 eligible wait seconds and one per deadline miss.
The selected hybrid used warm 0, up 3, down 1 and spread 0.5. Freeze before
evaluating seeds 151–156 across five regimes (270 trials); the last three
regimes are also unseen. No winner is installed. JSON includes search
history, per-seed metrics, paired differences with normal-approximation
95% intervals, means and Pareto sets minimizing cost and total eligible
wait while maximizing delivered value and Jain occupied-time fairness.

Mean within-trial p95 eligibility-to-start seconds (started attempts only):

| Regime | Static | Reactive | Scheduled | Predictive | Hybrid | Tuned |
|---|---:|---:|---:|---:|---:|---:|
| Monday | 1087 | 251 | 160 | 137 | 132 | 178 |
| Burst | 1464 | 293 | 292 | 265 | 259 | 362 |
| Scarce | 759 | 416 | 522 | 527 | 518 | 398 |
| Shift | 1192 | 575 | 575 | 573 | 525 | 707 |
| Expensive | 836 | 98 | 85 | 178 | 77 | 91 |

* With 180-second mean startup and a known Monday sweep, predictive cut
  p95 by 114 seconds versus reactive (paired interval 83–145), but cost
  63.09 vs 48.56. Scheduled alone cost 48.75.
* Under the unseen shift hybrid beat predictive by 47 seconds on average,
  but the difference interval spans −132 to +37 seconds. Hybrid missed
  40 deadlines vs 39; robustness is not established.
* High idle prices and biased forecasts coincided with predictive cost
  103.42 vs 78.63 static. Hybrid's low p95 there hides 11.7 unfinished
  runs vs 1.0 reactive. These bundled regimes do not isolate bias causally.
* Warming one reactive runner on Monday saved 1,166 eligible wait seconds
  for 1.51 extra credits. Under scarcity it increased wait by 274 seconds.
* In burst, hybrid reduced eligible wait from 57,215 to 7,938 seconds vs
  static, but review queue grew from 10 to 15.3. In shift, integration
  queue grew from 8.7 to 9.7. Review and integration are the Commons
  serial observation model, not automatic town merges.
* Budget pacing vs hybrid increased GPU wait by 880 seconds in expensive
  but decreased it by 372 in scarce; both intervals include zero. No
  consistent disproportionate GPU penalty was demonstrated.

Read `violations` (300 seconds, including censored waits), `backlog` and
`eligibleWait` alongside p95. `shortfall` integrates unserved compatible
job-seconds. `startup` averages successful starts; `unused` counts retired
requests never started on, `reversals` counts direction changes. `lead`
is mean offer-to-integration time for delivered changes. Empty averages
are zero in the worker, not evidence of success. Six pairs are exploratory;
frontiers can contain ties and tiny differences. For example shift retains
static, reactive, target-utilization, scheduled, warm and tuned.

## Verification, evidence and gameplay

`node --test test/action-provisioning.test.mjs` checks replay, no future
information, known uniform coverage, static equivalence and the variable
capacity counterpart of `CityIntegration.Capacity`: integrated supply
equals online plus offline runner-seconds; grants cannot exceed online
supply. Explore all four-step prefixes of submit, cancel, outage and tick
against the actual kernel, not a second implementation. This is bounded
verification, not a general liveness proof.

Use [offline calibration](runner-commons-calibration.md) for source
provenance, missingness, authorized lineage, uncertainty and complete
pool/future holdouts. No production observations were used here.

Open [The Monday Morning Surge](https://githubnext.github.io/repotown/studies.html#runner-provisioning)
from the Runner Commons. Choose warm capacity, policy and thresholds
within 24 infrastructure credits, diagnose five observable warning signals
after the surprise, then repeat on a new seed with faster starts and triple
idle prices. The thresholds are training signals, not causal diagnoses.

Design references: [HPA](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/),
[ARC](https://docs.github.com/en/actions/concepts/runners/actions-runner-controller),
[Lorido-Botran et al.](https://doi.org/10.1007/s10723-014-9314-7)
and [Forecasting: Principles and Practice](https://otexts.com/fpp3/).
