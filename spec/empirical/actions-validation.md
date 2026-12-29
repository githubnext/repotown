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

## Refresh: fixed versus burst capacity

On engine `84e69f2`, Node 26.15.1, the serial catalog run reproduced the
three backlog pairs below. The queue controls, mixed-town trajectories and
scale matrix p95s also reproduced at published precision. Wall timings,
forecast, optimization and Commons results below remain historical.

After `node scripts/build.mjs`, run `node scripts/automation-sensitivity.mjs actions-capacity`.
This **new** panel changes only the Linux burst allowance from zero to two
(60 s provisioning, 90 s cooldown). Each output line contains both configs,
seed-ordered pairs and means in `[reference, changed]` order. Means over
41–43, two hours per trial:

| Base + burst | Successful runs | Unfinished runs | Started p95 s | Starts waiting >300 s | Cost |
|---|---:|---:|---:|---:|---:|
| 2 + 0 | 145.0 | 115.3 | 2676 | 178.7 | 53.33 |
| 2 + 2 | 224.7 | 31.3 | 593 | 201.0 | 92.01 |
| 4 + 0 | 225.7 | 30.3 | 587 | 195.3 | 92.31 |
| 4 + 2 | 247.3 | 7.7 | 117 | 0 | 103.12 |

Two fixed plus two burst nearly matched four fixed in both cost and backlog.
More late starts can coexist with shorter waits: jobs still queued at cutoff
have not contributed to the started-job count. This is not a miss rate.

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

## The Runner Commons

```sh
node scripts/actions-capacity.mjs --commons > panel.json
node scripts/study.mjs forecast spec/empirical/runner-commons-forecast.json --jobs 3 > forecast.json
node scripts/study.mjs forecast --replay forecast.json --jobs 2 > replay.json
cmp forecast.json replay.json
```

The [capacity worker](../../public/cracktro/studies/actions-capacity.js)
ran **600 synthetic trials**: ten policies × ten scenarios × six paired
seeds (41–46), two hours each. `panels[name].byArm[arm]` follows seed
order and includes pool, repository and class allocations, worst identities,
wait phases and latency percentiles. `means` gives terminal means;
`hypotheses` gives within-seed differences with descriptive block-normal
intervals. Seeds, not attempts, are the independent units. Six seeds are
not enough for population inference. See the [ODD+D](actions.md) for the
synthetic downstream queues, service distributions and measurement units.

The shared case has six repositories and six child sessions per automation.
Against it, `uniform` equalizes service means and removes dispersion; `tail`
uses 12 repositories and lognormal sigma 1.4; `dedicated` disables GPU sharing
with two GPU slots; `elastic` combines a Linux outage and three burst slots;
`burst` combines eight scheduled rows, five test shards and two concurrent
sessions per matrix; `entitlement` gives the agent repository four shares;
`churn` increases withdrawals, failures and retries. These are stress
combinations, not isolated effects. `limited` changes only child count to
one and `expanded` changes only Linux capacity from two to five.

| Shared case | Jain (time) | Utilization | Merges/h | Value | CI cost | Agent cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| FIFO | .224 | 96.36% | 20.7 | 204.3 | 119.54 | 164 |
| Grant fair | .314 | 96.37% | 31.6 | 320.2 | 119.56 | 134 |
| Service | .324 | 96.37% | 32.2 | 326.3 | 119.56 | 132 |
| Dominant | .323 | 96.37% | 32.1 | 324.8 | 119.56 | 131.5 |
| Protected GPU (FIFO) | .269 | 76.76% | 19.2 | 196.8 | 77.18 | 117 |
| Protected + bounded loans | .290 | 82.90% | 31.1 | 313.0 | 90.46 | 129 |

Each scenario's `pareto` compares unrounded means: maximize normalized
time fairness, utilization and delivered value; minimize CI and agent cost
separately. Ties remain. All ten arms survive in the shared case; only
service, weighted service, dominant and aged survive in `dedicated`.
Small differences need not be meaningful. No frontier is an automatic choice.

| Hypothesis | Paired observation at cutoff |
| --- | --- |
| Equal grants need not mean equal time | In the exercise each repository got three grants but occupied 30, 330 and 120 seconds. In the panel the grant-fair arm averaged .879 grant Jain versus .314 time Jain. |
| Service time helps short jobs | Compared with grant fairness, maintenance cumulative eligible wait fell by 1,265 job-seconds. GPU starvation **rose** from .17 to 2 attempts on average. |
| Reservations protect specialists | Versus FIFO, protected GPU slots reduced attempts waiting at least 900 s for GPU from 11.83 to zero, costing 19.60 utilization points. |
| Fan-out spills over | Six versus one session under FIFO added 218,821 cumulative eligible job-seconds outside the agent repository and 97.5 inference units. |
| Capacity moves congestion | Five versus two Linux runners under FIFO left 10.67 more changes in review and 4.67 more in integration, while adding 9.67 merges/h. |
| Fairness can trade off against throughput | Grant fairness raised the minimum normalized occupancy by 134 s versus FIFO. The proposed throughput loss was **not** observed: +10.92 merges/h. |
| Bounded backfill recovers capacity | Compared with strict protection, 65 s loans recovered 6.15 utilization points. No seed added a GPU starvation event, and total starvation fell by 75.17 attempts on average. Not a general starvation bound. |

The [separate Monte Carlo sensitivity](runner-commons-forecast.json) varies
arrival intensity and tail spread with an outage, using 12 blocks and 72
distinct trials. Service versus grants reduced short-job wait by 807 s
(block-normal 95% interval −1,275 to −340), but the Jain contrast
(+.0054, −.0026 to +.0135) was unresolved. Local effects near two runners
and six sessions under grant fairness were +2.42 review items per runner
and +447 neighbor wait seconds per session (interval −302 to +1,195).
This last slope is not the six-versus-one FIFO contrast. Replay with a
different worker count was byte-identical.

`test/action-runtime.test.mjs` checks access, eligibility gates, grant
reassignment, quota, aging, nonpreemption, loan limits, consumption and
JSON replay. `test/study.test.mjs` pairs offers, latent service, failures,
retries and outages and checks both unseen gates. The [integration model](../CityIntegration.tla)
checks grant and slot conservation, not an unbounded fairness theorem.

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
