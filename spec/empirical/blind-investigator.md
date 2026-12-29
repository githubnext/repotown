# The Blind Investigator · ODD+D and registration

**Purpose and patterns.** Can a team name the right release or communication,
follow it to consumers and intervene in time? Predict higher causal recall
with complete instrumentation than audit alone. A nonpositive paired
difference counts against this. Separately ask whether the additional
evidence reduces downstream customer-minutes relative to audit alone. A
better graph without less exposure is **not** a security improvement.

**Entities, state and scales.** One synthetic enterprise per seed, time
in minutes. The [recipe](../../public/cracktro/studies/blind-investigator.json)
fixes seeds 6–17, all ten policies and fourteen observation rounds. Seed
modulo three selects The Silent Dependency (0), The Trusted Maintainer (1)
or the first day of The Phishing Epidemic (2); four independent histories
per stratum, not forty independent incidents. Benign releases and interactions
compete for attention. No production data, live identity or network access.

**Processes and scheduling.** Generate the entire existing scenario once,
freeze the tape, then play only the available prefix. Each round closes at
floor(round × horizon / 14), with horizons 2,880, 20,160 and 1,440 minutes
respectively. Ingest, check authority and expiry, collect, revise, choose,
then grade. The analyst starts at the first round, with no prior evidence.
In parallel, a new downstream subscriber follows each deployment or accepted
communication. Compare a read-only analyst with one who can stop this
subscriber and order a repair. Neither rewrites the upstream history.
No drain, no replacing failed trials. Unobserved times are censored (-1
on the wire, null in the archive); report completion alongside conditional times.

**Design concepts and decisions.** The investigator sees only queried
receipts, costs of those queries, outstanding hypotheses, a clock and a
budget. Incident labels, original names, source sequence numbers, parent
lists, material edges and even restricted ingestion totals are withheld.
The investigator may abstain. Missing data are not negative findings.
The player owns attribution and scope; compare manual decisions to a
bounded heuristic on the same tape, never automatically submit a player claim.

**Initialization and inputs.** All prices, error probabilities, subscriber
timings and likelihood ratios are illustrative assumptions. See the
[study adapter](../../src/engine/ecosystem/blind-investigator.js) and
[investigator](../../src/engine/investigation.js). Freeze the full panel
before measuring. Compare terminal means and differences within seed;
use percentile 95% intervals from 1,000 whole-seed bootstrap draws (analysis
seed `review-bootstrap`, shared archive nearest-rank estimator), descriptive only. Guardrails: false attribution, unnecessary
holds, expenditure and uncertainty. Report all arms, not just the winner.

**Submodels and evaluation.** Score the typed entity *instances* reached
from the nominated item separately from directed arcs between them, against
material propagation or interaction → encounter → acceptance. A maintainer
challenge also counts its messages, even when the release never ships. Use set
precision and recall (empty estimates score zero), absolute count error,
top-item attribution and mean squared probability error over proposed
items. Unknown hypotheses are not scored as negatives. First correct
hypothesis and first correctly scoped hold use decision time, not event
time. Include unsupported and missing edges at reveal. The study is about
identifiability under a synthetic measurement model, not empirical risk.

**Replay.** `npm run build`, then `node scripts/study.mjs run blind-investigator --jobs 2`.
The [worker](../../public/cracktro/studies/blind-investigator.js),
[slide](https://githubnext.github.io/repotown/cracktro/#com-blind-investigator)
and [catalog](https://githubnext.github.io/repotown/studies.html#blind-investigator)
share the recipe. Predict which evidence survives before stepping seed 6.

## Decision model and evidence boundary

One round allows four decisions, including the initial query. The two desks
start with the same 360 labor minutes, 480 receipt slots, 16 queries and
two approvals. The adaptive desk has $24 of query/inspection budget rather
than $48. Minutes are an effort budget, not wall time added to a round.
Queries cost 10 minutes and $1 plus $0.01 per copy. Access costs 15 minutes
and lasts six hours for one source; asking another team costs 20 minutes
and $2 for at most six records. Both spend an approval. They can open
approval-required records but not denied ones. An ordinary page holds 48
records. Retained copies cost $0.02 to ingest and $0.003 a day to store
until expiry or cutoff. Charge duplicates to attention and cost, not belief.
Labor costs $60 per used hour. The notebook shows only charges on collected
evidence; the grader bills all ingested copies, including restricted data.

The trusted host owns the frozen tape, collector, lab, subscriber and scorer.
Pass only `desk.view()` to a player, or use `desk.decide(state => action)`
for a deterministic heuristic or NPC. `desk.consult(async (state, signal)
=> action, timeoutMs)` gives a host-supplied, cancellation-aware model the
same interface. No model or network service is enabled here. A stale,
late or invalid decision cannot spend a second action. The timeout limits
acceptance, not execution of arbitrary JavaScript: isolate untrusted compute
in a separate worker. Client-side blinding is an information boundary for
policies and normal gameplay, not protection against inspecting local code.
For an outage or agent accountability study replace `receipt`, `inspect`,
`respond`, `onAdvance` and `grade`; do not give callbacks that choose actions
the host's `evaluate`, `billing`, private maps, input seed or other twin.

1. **Sense.** [Collector](../../src/engine/provenance.js) rules override
   defaults in order. Match any conjunction of source, org, entityType,
   type, sensitivity and tier. Key loss and sampling by record; key
   regional failures jointly by group and time bucket. Retention is
   `[event, event + retention)`; clock skew changes reported time only.
   Observation precedes ingestion, which must precede or equal discovery.
   Out-of-order arrivals may close a gap on a subsequent query. Archived
   notebook evidence persists after collector expiry. A fresh historical
   query never inherits later discoveries. The original provenance viewer
   remains a privileged replay tool; never use its raw IDs as policy input.
2. **Interpret.** Only configured sensors emit typed receipts. Discovery
   assigns local names with no gaps for censored records. Exact joins use
   manifest versions, release names, service build stamps, message channels
   and observed identities, not truth edges. One match is an observed join,
   multiple matches are disputed. Even an observed join may be wrong.
   `candidate` describes a class of events (every source, interaction or
   message), never whether an individual event is faulty. Reachability starts
   at these instances for the nominated item, following observed and inferred
   arcs. A manual unsupported link remains marked even when guessed correctly.
   The [telemetry adapter](../../src/engine/investigation-telemetry.js)
   emits local OTLP JSON logs, asynchronous span links and receipt-count
   gauges, not fabricated HTTP service traffic. Simulation minute zero maps
   to the OTLP epoch; negative skew is retained as a signed attribute.
3. **Decide.** Prior odds 1:4 per item, likelihood ratios 20 for disclosure,
   4 for concern and 0.2 for clearance. The last observation per origin
   replaces earlier ones. Unresolved lab findings add no likelihood.
   Reports without independent witnesses share an origin within an item.
   Nominate the leading item at 0.5, escalate, hold and request repair at
   0.8 in the intervention twin. Automatic collection queries once a round;
   only the player seeks temporary access or team review. Adaptive collection
   samples 35% of detail and all alerts. On a lead it spends $3 to raise
   future sampling in that team and $5 per additional lab inspection.
   A repeatable lab draw is inconclusive 10% of the time and concerning
   80% of the time on a true item versus 5% otherwise. It is a measurement,
   not access to labels. No query can restore a missing sensor. Report Brier
   score conditional on proposed items; it measures probability error, not
   just calibration. Closure uncertainty is one minus nominated confidence
   discounted by the fraction of disputed, unresolved and unmatched references.
4. **Act.** The subscriber creates a cohort 60 minutes after each service
   deployment or accepted epidemic interaction. Each cohort serves its
   recorded user count, or 100 for an interaction. A scoped hold stops
   matching active traffic and blocks future matching cohorts, even benign
   ones. Replacement removes quarantined cohorts on the first staffed
   15-minute check under the Friday Release UTC workweek. Count affected
   cohort-minutes weighted by users; these are not distinct people or the
   upstream studies' own exposure totals. A hold can stop exposure without
   completing a repair. No intervention changes historical collection.

Blind spots include the uninstrumented delta organization, partial
correlation and clock skew in Partial enterprise, three-hour expiry, 8–20
hour ingestion lag, shared 12-hour outage windows and approval outside
port in Restricted organizations. All ten policy definitions are executable
in the adapter. Loss independent of the event is an MCAR illustration;
selection on recorded source or organization models MAR given those fields.
If suppressed sensitivity or an unrecorded alert drives collection, the
analyst can face MNAR. No missingness mechanism is identified from the
observed data alone. There is no imputation or inference of safety from silence.

## Forecast protocol

`node scripts/study.mjs forecast blind --jobs 4` evaluates 26 portfolios
on eight fresh forecast blocks (seed 517). Refit from the [archived
paths](forecast/v1/blind.json) with
`node scripts/blind-investigator.mjs spec/empirical/forecast/v1/blind.json 0.4 0.6`.
The objectives are mean causal recall ≥0.4 and fraction with correctly
scoped hold ≥0.6. Minimize mean total spend over tested portfolios; no
feasible candidate gives null. The base uses 80% uniform coverage, two
retained days, two collector services (audit, then application, then
infrastructure), 120 minutes of lag, two analyst hours and ten queries.
Central finite differences use ±20 coverage points, ±1 day, ±1 service,
±120 minutes, ±1 hour and ±4 queries. Divide the recall slope by the
telemetry spend slope along coverage only, not by total portfolio cost.
Mixed differences use one native unit on each axis. These are local
sensitivities of a discrete model, not continuous returns or a global optimum.
Selection and evaluation use the same eight blocks; not a deployment recommendation.

## Recorded results

The [120 trials](../experiments/2026-12-28-blind-investigator.json)
replayed exactly with one and three worker jobs. Reproduce with
`node scripts/experiments.mjs replay 2026-12-28-blind-investigator`;
replace `replay` with `show` for paired differences from Audit only.
Passive exposure was identical within each seed (mean 3,701,164
customer-minutes). Passive recall and intervention outcomes below are
means over the same twelve histories. Dollars include analyst time.

| Instrumentation | Entity recall | Edge recall | Correct hold | Intervention customer-minutes | Unnecessary holds | Dollars |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Complete | .820 | .649 | 10/12 | 1,639,381 | 0 | 192.69 |
| Audit only | .034 | .000 | 10/12 | 1,646,539 | 0 | 186.85 |
| Application only | .113 | .048 | 0/12 | 3,701,164 | 0 | 157.90 |
| Infrastructure only | .000 | .000 | 0/12 | 3,701,164 | 0 | 156.77 |
| Partial enterprise | .104 | .022 | 5/12 | 2,539,136 | .167 | 179.98 |
| Short retention | .153 | .065 | 8/12 | 2,906,613 | 0 | 182.46 |
| Delayed ingestion | .694 | .564 | 8/12 | 2,829,166 | .083 | 188.95 |
| Correlated outages | .112 | .057 | 7/12 | 2,343,724 | 0 | 179.05 |
| Restricted organizations | .304 | .175 | 10/12 | 1,649,939 | 0 | 191.21 |
| Adaptive | .145 | .046 | 11/12 | 1,910,630 | 0 | 242.34 |

Complete minus audit gained **64.85 percentage points** of causal recall
(paired 95% interval +43.05 to +86.72), but the customer-minute difference
was **−7,158** (−15,392 to 0). On seed 6, both desks held the same release
at minute 1,234, leaving 98,064 customer-minutes. Audit lacked the build
records to explain the route. Infrastructure saw builds but not the alert;
it abstained and exposure reached 453,600. Adaptive spent less on collection
than uniform complete ($2.49 vs $5.84) but more on investigation (3.62 vs
2.85 hours). More eventual holds did not guarantee earlier holds. These
are bundled policies, not an equal-cost estimate of sampling alone.

In the 208-path forecast, estimated local recall gains in percentage
points were **1.99 per telemetry dollar**, 0 per retained day, 2.65 per
additional instrumented service and 1.52 per budgeted analyst hour.
All three mixed differences were zero within these particular finite
steps; this does not demonstrate independence. Only the full reference
met both objectives: three services, 100% coverage, 14 days, no delay,
six hours and 16 queries. It averaged $192.33, .670 causal recall and
6/8 correct holds. A small local search cannot rule out cheaper portfolios
elsewhere. Instrumentation completeness refers to the sensor vocabulary,
not observability of every event or proof of causation.

## Current-engine replay and exploratory analyst constraint

```sh
npm run build
node scripts/study.mjs run blind-investigator --jobs 1 > blind-replay.jsonl
node scripts/incident-sensitivity.mjs blind-investigator blind-replay.jsonl
```

All 120 terminal observations at `84e69f2c` (Node 26.15.1) matched the
archive after converting missing worker scores (`-1`) to archive `null`.
Complete and Audit only each contained 10/12 cases. Complete gained 64.85
percentage points of edge recall but saved only 7,158 customer-minutes
on average. These are the original twelve histories, not new validation
blocks or a rerun of the forecast.

**Exploratory, 24 additional trials.** Cut each desk's six-hour allowance
to two hours, which also cuts attention from 480 to 160 units. Keep the
16-query limit and all fourteen rounds. Complete still reconstructed
39.0% of edges versus zero for Audit only, but both contained only 6/12
cases. Mean customer-minutes rose to 3,411,742 and 3,417,442 respectively;
four histories worsened per arm and eight tied their six-hour counterpart.
Neither arm made an unnecessary hold. The result concerns a joint time
and attention constraint, not a change in collection quality.

## Research foundations

- [W3C PROV-DM](https://www.w3.org/TR/prov-dm/) distinguishes agents,
  activities and entities. Material derivation is narrower than influence.
  [CASE/UCO](https://caseontology.org/) motivates preserving observation
  source, custody and investigator assertions separately. This is not a
  forensic evidence system or a PROV serialization.
- [OpenTelemetry logs](https://opentelemetry.io/docs/specs/otel/logs/data-model/),
  [links](https://opentelemetry.io/docs/specs/otel/trace/api/#link) and
  [semantic conventions](https://opentelemetry.io/docs/specs/semconv/)
  inform the projection. [Dapper](https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/)
  and [Lamport](https://doi.org/10.1145/359545.359563) motivate sampling
  and separating causal order from clock order.
- [Process mining](https://doi.org/10.1007/978-3-662-49851-4) motivates
  comparing reconstructed paths with recorded behavior, not counting events
  alone. [Rubin](https://doi.org/10.1093/biomet/63.3.581) motivates the
  missingness distinctions. [Howard](https://doi.org/10.1109/TSSC.1966.300074)
  motivates charging for additional information before acting. Likelihood
  ratios and the adaptive rule are pedagogical, not fitted or Bayes-optimal.
