# Can the team see the incident? · Observability ODD

Run the [study](https://githubnext.github.io/repotown/studies.html#observability)
or [step through one seed](https://githubnext.github.io/repotown/cracktro/#com-observability).
The [worker](../../public/cracktro/studies/observability.js) and
[recipe](../../public/cracktro/studies/observability.json) are shared by the
slide, browser and CLI. From a built checkout, on Node 26.15.1+:

```sh
node scripts/study.mjs show observability
node scripts/study.mjs run observability --jobs 2
node scripts/study.mjs forecast observability --jobs 2 --optimize
node scripts/study.mjs optimize observability --jobs 2
```

## Overview

**Purpose and patterns.** Does targeted collection reduce failed requests
relative to minimal collection when the team can act? Look for counterexamples:
more pages without earlier detection, an incorrect response, higher costs,
or no reduction in failures. In passive runs *instrumentation alone* should
not change underlying failures. The paired comparison is an experiment inside
a synthetic model, not evidence for a vendor or a repository.

**Entities, state and scales.** A synthetic production service handles
requests. Its telemetry pipeline samples, transports and retains evidence
for the team. A request can fail without being visible. Separate service
truth from the record the team can query, alerts it receives, its decisions
and their consequences. One observation step is 15 minutes. One independent
unit is the whole seeded incident, not a request, span, page or dashboard.

**Processes and scheduling.** Run the production scenario, observe its
telemetry and allow the configured response policy to act only in the
closed loop. Observe after each requested cutoff. Stop after 32 steps
(eight hours), without draining outstanding work or inventing a response.
The worker advances the same trial used by the evaluator one quarter-hour
at a time. The slide's separate live town
illustrates the instrumentation on its own clock, not a synchronized trial.

## Design concepts

**Decisions and emergence.** Compare minimal, comprehensive and targeted
collection in passive and closed-loop mode. Keep the scenario and exogenous
randomness matched across these six arms. Only the evaluator can use actual
errors to assess observed errors. Compare coverage, freshness, completeness,
rare-event capture, precision and recall with paging load and diagnosis;
compare recovery and request failures with spend, engineering time, cost
of wrong decisions and value. Faster conditional recovery alone is not a
win when fewer incidents are recovered.

## Details

**Initialization.** Start a fresh reduced trial for each arm and each of
seeds 101–108 on scenario 0. Include four pre-release ticks in the outcome;
never share learned state across trials. Stop at exactly 48 rows, in recipe order. Seed 101 illustrates the
mechanism, not an additional replicate.

**Inputs.** All workloads, prices and policy choices are pedagogical.
The [forecast](../../public/forecast/examples.json) samples a separate
mixture of incident scenarios in matched Monte Carlo blocks; its prediction
bands describe simulated paths, not uncertainty about real deployments.
The [policy search](../../public/cracktro/studies/optimize-observability.json)
uses separate development, validation and held-out scenario sets. Selection
must never use the latter two or change a running town.

* **Forecast.** Draw uniformly from scenarios 0–6 in eight independent
  blocks (seed 1705). Start with targeted closed-loop collection, head 0.1,
  tail 4. Compare tail 0 and perturb head by 0.05 or tail by 2, one at a
  time. Watch failures, detection, recovery, pages, total spend and labor
  through hours 1–4. Report after four and eight blocks, never stop early.
  `--optimize` screens two local proposals against the baseline on fresh
  four-replicate panels, penalizing downside by 0.25. Neither the probability
  of exceeding $100 nor that of exceeding two engineering hours should
  exceed 25%. Check `safe` and `survives`; even the best proposal may fail.
  Budget: 48 paths plus 28 for proposal testing.
* **Search.** Start from explicit targeted defaults. Search eight alternatives
  over sampling, retention in steps, capacity, replication and cardinality;
  at two replicas cap capacity at 64 per collector. Minimize spend (already
  includes labor), incorrect remediation and $1 per failed request. Audit
  labor, pages and recovery separately. Development uses scenarios 0–2,
  validation 3–4, held-out 5–6 (three, four and five replicates respectively).
  Population names identify splits only; each replicate shares one workload
  seed across its scenarios. Evaluate at most 117 cells. Resample whole
  replicates, not scenarios, for uncertainty. Check per-scenario regressions
  and the size of any improvement before considering adoption.

The [archived forecast](forecast/v1/observability.json) did **not** clear
the spending and labor limits. On held-out trials both violation rates
were 50%, and the 95% utility interval included zero. The independent
[eight-hour search](optimization/v1/observability.json) selected zero tail
samples instead of two. It changed no mean held-out failures and saved
less than one cent on average. These short synthetic panels do not
establish a policy recommendation.

**Submodels.** [Observation trial](../../src/engine/observability-trial.js)
defines service, collection and response. Worker time-to-event fields
use −1 for right-censoring; likewise −1 for undefined ratios. Report
observed-only means with detection, diagnosis and recovery proportions
over **all** runs. In particular, no recovery by cutoff is not zero hours.
Use [paired bootstrap](../../src/engine/experiment-statistics.js) over
whole seeds for the primary contrast, targeted minus minimal closed-loop
failed requests: mean and percentile 95% interval, seed 1706, 2,000
resamples. Eight synthetic incidents cannot characterize rare tails.

### Acceptance experiment

Each quarter-hour, draw 800–1,000 requests from the same workload stream.
After four ticks, ship v2. The batch cohort has 4% expected traffic and
an 80% regression hazard; other traffic is unaffected. Ambient service
hazard is disabled for this comparison. Demand and faults do not draw
from the collector stream. In passive mode all three policies served
28,844 requests and failed 815 on seed 101. At cutoff minimal retained
6 metric points and no spans or logs; comprehensive retained 62 points,
89 spans and 62 logs; targeted retained 62 points, 18 spans and 11 logs.
These are representative records, not population counts.

| Closed loop, seed 101 | Page | First diagnosis | Recovery | Failed requests | Spend (simulated USD) |
|---|---:|---:|---:|---:|---:|
| Minimal | None | None | Not recovered | 815 | $3.78 |
| Comprehensive | 15 min | 15 min | 45 min | 90 | $174.26 |
| Targeted | 15 min | 30 min | 60 min | 114 | $81.68 |

Minimal collects hourly metrics alone (capacity 8). Comprehensive uses
three replicas of capacity 5,000, all head samples, all log levels and
30-day TTLs. Targeted uses capacity 128, 1% head plus two tail slots,
error logs, and 8/2/3 hours of metric/trace/log retention. Aggregate
errors stay below 5% in the minimal arm. Both other teams see a cohort
breach and cite evidence before rollback and verification. Comprehensive
pays for agent assistance and skips the initial inspection; targeted
spends $92.58 less but loses 24 more requests. These are **bundled**
policies; the comparison does not identify the causal effect of head rate
alone. Across all eight pairs, targeted minus minimal averaged **−693.5
failures** (paired bootstrap 95% interval −703.75 to −683.12). The CLI
emitted 48 byte-identical rows with one and two workers.

Times start at first actual failure. Detection requires a page whose
evaluation window contains a failure. Precision counts such pages among
pages; recall is a hit indicator per affected trial, not per request.
Impact includes the detection tick. Diagnosis time is the first attempt;
accuracy grades the latest hypothesis against the cause and a cited
erroneous signal from the implicated version or dependency. Recovery is
the first failure-free tick after rollback or abort, or two consecutive
clean ticks for intermittent shared faults. It is distinct from a claim
of recovery and need not be permanent. Coverage counts delivered ingress
ticks; freshness is mean age in hours at delivery. Trace completeness is
a propagation proxy (root representatives without a broken context in
their interval), not proof every service was instrumented. Rare capture
means at least one error span from a failing tick. `value` is negative
spend minus $1 per failed request and $15 per wrong intervention or false
closure. Difference it between paired arms for marginal value. These
prices and thresholds are uncalibrated; vary the [collection factors and
cost assumptions](../production-model.md#observability-center) before
generalizing. The forecast challenger failed both budget constraints;
the search saved only $0.003414 on average on held-out trials.

### Current-engine replay and exploratory dependency fault

```sh
npm run build
node scripts/study.mjs run observability --jobs 1 > observation-replay.jsonl
node scripts/incident-sensitivity.mjs observability observation-replay.jsonl
```

At `84e69f2c` (Node 26.15.1), all 48 trials ran through tick 32. Within
each seed, demand matched across all arms and passive failures matched
across collectors (mean 809.5). Closed-loop minimal, targeted and
comprehensive averaged 809.5, 116 and 88.5 failures respectively. Targeted
prevented 664–720 failures relative to minimal in the eight pairs, again
averaging 693.5. This reruns the acceptance panel, not the forecast or search.

**Exploratory, 24 additional trials.** Replay the three closed-loop arms
on the same seeds with scenario 2: a gateway calls a faulty index service
(8% fault probability), with broken trace propagation, no release
regression and higher collector capacity and queue floors. Every trial
paged and reached the recovery criterion. Minimal never correctly
identified the cause; targeted and comprehensive each did so 8/8 times.
Mean failures were 1,624.38, 362.25 and 283.63 respectively. Recovery
does not prove correct diagnosis. Compare policies **within** this fault;
the shift from scenario 0 changes more than propagation.

### Capacity probes

Single-machine checks on the working tree based on `6ffd1e9`, Node
26.15.1. These are not before/after timings or performance thresholds.

```sh
npm run --silent perf
node test/random-town.bench.mjs --days 1 --repos 50 --seed 42 --ci --playbooks mixed --game '{"production":{"observability":{"reduced":true}}}'
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { startObservation } from "./src/engine/observability-trial.js";
const grades = [true, false].map(reduced => {
  const t = startObservation({ seed: 101, policy: "comprehensive", mode: "passive", reduced });
  let state;
  for (let i = 0; i < 2880; i++) state = t.step();
  console.log(reduced, Buffer.byteLength(JSON.stringify(state.otel)));
  return t.grade();
});
assert.deepEqual(...grades);
JS
```

The standard replication control (10 repositories, 20 replicas, 2,000
transactions) took 1,068 ms. The reduced instrumented town (50 repositories,
350 NPCs, 1,019 entities) took 8,066 ms for one day, with no stalls or engine
errors. After 30 days the full and reduced collector projections occupied
735,560 and 535,565 serialized bytes, respectively. Both held 512 metric
records, 512 spans, 256 logs and 256 exemplars and gave identical grades:
2,590,205 requests, 82,754 failures and $9,537.59 spent. This measures
retained evidence, not total process memory or transport costs.

## TRACE and reproducibility

Check a detected and an unresolved case; require matched passive traffic
and failures, finite observations, unique complete cells and equality of
ordered observations with `--jobs 1` and `--jobs 2`. Verify the slide's
displayed failures against the matching CLI rows. Retain the recipe, source
revision and JSON outputs. Re-run a saved forecast or proposal with
`node scripts/study.mjs forecast --replay forecast.json` or
`node scripts/study.mjs optimize --replay proposal.json`; add `--case N`
to inspect one forecast case or a non-default proposal trial.
