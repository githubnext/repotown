# Actions capacity: validation and performance

These are synthetic observations under the [Actions ODD](actions.md), not
measurements of GitHub or a recommendation to purchase runners. Run from
the source checkout with the engine built. Record the revision and Node
version alongside the outputs. The wall-clock measurements below use Node
26.13.1 on Linux; timings are never inputs to scheduling.

```sh
node scripts/build.mjs
node scripts/actions-capacity.mjs
node scripts/study.mjs run actions-capacity --jobs 1 > serial.jsonl
node scripts/study.mjs run actions-capacity --jobs 2 > parallel.jsonl
cmp serial.jsonl parallel.jsonl
node scripts/study.mjs forecast spec/empirical/actions-forecast.json --optimize > forecast.json
node scripts/study.mjs forecast --replay forecast.json > replay.json
cmp forecast.json replay.json
```

## Queueing controls

The [benchmark](../../scripts/actions-capacity.mjs) submits one job per
arrival to identical servers with independent exponential interarrival
and service draws (seeds 173 and 174). No failures, setup, concurrency
limits beyond the servers, or effective timeouts. Mean service is 1 s;
arrival rate is `lambda = c * load`. For 20,000 arrivals discard the
first 10%. Measure elapsed time W on the post-warmup cohort completed by
the final arrival. Integrate population L between event deadlines, including
unfinished work. The finite-window boundaries can leave small differences
between L and completed throughput times W.

| Queue at load 0.65 | Expected W (s) | Observed W (s) | Error | L | Completed/s | Little's law discrepancy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| M/M/1 | 2.8571 | 3.0423 | 6.48% | 1.9991 | 0.6571 | <0.001% |
| M/M/3 | 1.4012 | 1.4539 | 3.76% | 2.8661 | 1.9713 | 0.0015% |

The reference is `1 + ErlangC(c, lambda)/(c - lambda)`, reducing to
`1/(1 - lambda)` for one server. The numerical checks require less than
10% relative error and less than 2.5% discrepancy for Little's law.
Under overload (one server, load 1.25, 1,500 arrivals), unfinished work
grew from 149 at midpoint to 312 at cutoff; throughput was 0.934/s.
Require growth and terminal backlog above 5% of arrivals, not a steady
state estimate. A single fixed stream is a regression control, not a
confidence interval or a validation of arbitrary service laws.

## Mixed town: six hours, seed 41

`mixedTown` uses a live headless town, three approved heads entering the
merge queue, one issue, an assigned coding NPC, a runner-backed factory,
hourly cron with Linux and GPU jobs, and two competing release dispatches.
One persistent GPU runner is fixed. Linux costs 0.002 per service second
plus 0.0005 per provisioned second, GPU 0.01 per service second. The two
arms use the same 900-second step quote, GPU speed 2 and 30-second cleanup.

| Linux | Cumulative merges by hour | Job attempts | Cancelled runs | Wasted s | Started-job p95 wait s | Runner + infrastructure | Inference |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0, 0, 1, 1, 1, 1 | 29 | 3 | 390 | 10,647 | 81.00 | 13.78 |
| 4 | 2, 3, 3, 3, 3, 3 | 31 | 3 | 1,140 | 16.5 | 125.76 | 13.78 |

The faster arm merged two additional PRs but used more resources, including
service on cancelled jobs. This is a mechanism demonstration, not an
effect estimate. Work is endogenous: a merge itself creates a push.
Started-only wait percentiles exclude work still waiting at cutoff.

## Matched workers, sensitivity and optimization

The catalog comparison runs four 30-minute windows on seeds 41, 42, 43.
Serial and two-worker output matched byte for byte. Terminal unfinished
**runs** were 127, 150, 69 with two Linux runners versus 35, 55, 1 with
four. The paired differences were -92, -95, -68 (mean -85). For the
displayed seed 41, successful runs increased from 145 to 235 and modeled
cost from 53.94 to 95.75. Three paired seeds describe variation, not a
population interval.

The separate [forecast recipe](actions-forecast.json) varies mean demand
around 31 arrivals per window. Six randomized blocks (seed 2718, 24
trials) gave a mean terminal backlog of 58.5 and local sensitivity of
-31.92 unfinished runs per additional runner around capacity four
(block-normal 95% interval -44.93 to -18.90). The optimizer used 21
additional simulations; its selected proposal survived the independent
comparison. Replay reproduced the report byte for byte. The interval
reflects the chosen model and uncertainty design, not uncertainty in
GitHub behavior. Do not interpret this local slope as the paired contrast.

## Scale and fidelity

The same worker workload with one extra inference run per third event
uses four windows and the same three seeds. Each row includes one GPU
lane in addition to the listed Linux lanes. Jobs use a lognormal step
mean of 35 s, log spread 0.5, failure probability 0.01 and two test shards.
Measure each mode's mean of seed-level p95 waits, subtracting the job
reference in seconds. Timings include planning, four inspection snapshots
and invariant checks. They describe these workloads, not a speedup over a
previous revision.

| Repos / Linux / arrivals per window | Job p95 s | Aggregate delta s | Detailed delta s | Job unfinished runs | Median wall ms (job / aggregate / detailed) |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 / 1 / 7 | 973.36 | -45.92 | -308.36 | 7.67 | 31.93 / 26.28 / 20.25 |
| 10 / 4 / 35 | 670.89 | +26.57 | -313.57 | 38.00 | 115.49 / 96.59 / 82.35 |
| 100 / 16 / 150 | 1,167.28 | -34.24 | -428.73 | 232.33 | 1,180.92 / 784.54 / 986.67 |

Aggregate removes service variability but retains DAG and queue identity.
Detailed cache reuse changes actual demand, so its difference is not just
numerical error. The enterprise case measures a shared enterprise lane and
100 repositories in one organization, not a distributed GitHub fleet.
Inspection and checkpoints include retained history; avoid requesting
them at every simulation tick.
