# Airport reliability model (experimental)

This is a generative game model, not an estimator of real availability,
developer performance or staffing needs. The [finite specification](Production.md)
constrains what can happen. The distributions here choose among those
possibilities. See [paired results](production-study.md) and the
[architecture decision](production-decision.md).

## Time, state and inputs

Use hours since airport creation. The town starts Monday 09:00; a later
airport inherits that calendar offset for work and sleep. A world day is
20 world seconds. Accumulate `96 * game.step / 20` intervals per fixed
world step, retaining the fraction. One production interval Δ = 0.25 h.
Headless `step()` performs one such interval. Draw from the engine's
seeded generators keyed by `seed:production:` and `weather`, `failure`,
`recovery`, `traces`. No rendering, NPC or Actions draws advance them.

The state consists of a deployed artifact and one rollback slot, a pending
ordinary batch and one incident-authorized recovery request, service health,
a latent fault episode, weather, delayed observations, two rolling windows,
alerts, an optional incident, freeze and clean streak, a rotation and a
personal workload ledger. Start healthy, with no fault or pending work.
At each boundary, in order:

1. Transfer ownership if due. Admit at most one operation using the **prior**
   freeze. A failure consumes the attempt, not the live artifact.
2. Update weather, sample at most one health transition and account for
   traffic against the now-active version.
3. Deliver delayed telemetry, update alerts and severity, and apply policy.
4. Charge the engineer's activity and take at most one response step.
   A recovery deployment therefore cannot be admitted in the tick that
   planned it. The resolving interval still costs labor.

Repository input is sampled at dispatch, or at merge when no Pages workflow
exists. `D = min(1, outstanding remediation minutes / 600)`. The
[deployment adapter](../src/engine/production-host.js) computes `Q` as the
mean of one score per merged PR divided by 100, skipping missing scores
(default 0.9 if none). Use [managed PR reliability](../src/engine/playbooks/repairs.js)
when recorded: `max(0, 100 - 8 * sum(escaped functional severities))`.
Otherwise use floor health. Maintainability escapes contribute to
[debt](../skills/repotown/references/playbooks.md#manage-technical-debt)
when enabled, not to this reliability penalty. Neither the actual nor the
observed PR quality score is an additional deployment penalty.

The initial artifact has no change exposure. Each successful ordinary
activation records immutable `(id, time, D, Q, L, R, previous id)` where
`L` is accumulated new lines, `R = min(1,L/500)`. Edits alone never change
these inputs. A request supplies **incremental** size but **absolute** D and Q.
Latest candidate wins, counts and incremental sizes sum, oldest enqueue
time survives. One queue record suffices even in a long freeze. A failed
attempt leaves the previous live artifact and rollback slot unchanged.
Rollback restores that exact slot (including age), consumes it and records
a new operation timestamp. It does not reverse requests or weather.

### Optional progressive delivery

With `production.rollout`, a successful job may become an independently
routed candidate. The [rollout ODD+D](empirical/rollout-policy.md) specifies
stage timing, paired traffic, delayed decisions, approvals, safety rollback
and measurement. An omitted rollout keeps this document's original kernel.

## Stochastic kernel

At the start of every `weatherSteps` block (24 by default = 6 h), a uniform
draw selects storm with probability .10, rain .25, otherwise clear. Repeats
are allowed; consecutive blocks in a state of mass p have geometric run
length with mean `1/(1-p)` blocks. Stress S is respectively 1, .4, 0.
An override masks, but does not stop, this process. Set weather to null
to reveal the current seeded block. This is an exogenous exposure, not a
health label. Equal seeds and weather parameters give equal storm schedules
even if staffing and policy differ.

For version age A in hours define

```text
X = R exp(-A / decayHours)
λ = baseline exp(βDebt D + βQuality (1-Q) + βStress S
                 + βInteraction S (D + 1-Q)/2 + βChange X)
E = 1 - 0.5 F during active mitigation, 0 otherwise
μ = (recovery + mitigation E + B) / (1 + S + 0.5 U)
```

λ and μ have units h⁻¹. B is 1 h⁻¹ of relief after a fix targeting the
fault's version or a rollback of that version's regression, zero otherwise;
U is one for a fault without relief. Both clear on recovery. Neither action
guarantees recovery. A new failure starts a single persistent episode;
escalation preserves it. Its diagnostic attribution, in precedence order,
is regression (nonzero exposure and age ≤6 h), external stress (storm),
fragility (D > .4 or Q < .6), otherwise unknown. This attribution heuristic
does not identify a real root cause. The responder cannot read it.

| Origin | Destination and competing intensities |
| --- | --- |
| Healthy | degraded .8λ, unavailable .2λ |
| Degraded | unavailable λ, healthy μ |
| Unavailable | healthy μ |

With total intensity T, sample a transition with probability
`-expm1(-T Δ)` and allocate it proportionally to the intensities with a
second uniform draw. For T = 0 stay put. Both draws are consumed even on
no change. This is the exact first-event law for constant rates, not the
full continuous-time transition matrix. Constant recovery alone gives a
geometric interval count with mean `1/(1-exp(-μ Δ))`. Changing stress,
fatigue and release age give a time-dependent hazard; survival is the
product of conditional no-event probabilities. The expanded state carries
clocks and queues; health alone is not memoryless.

Resolution matters. At T = .1/h the probability of two or more arrivals
in a constant-rate comparison Poisson process is `1-(1+TΔ)exp(-TΔ)`
≈ .00031; at 4/h it is .264. The grid suppresses rapid reversals and
rounds detection, rest and service times. Extreme coefficients saturate
transition probabilities. Changing world FPS does not change Δ. Changing
Δ would require rescaling all interval parameters and re-running both
studies. The fixed-seed unit test allows five binomial standard errors
around the theoretical one-step probability over 5,000 independent seeds.

## Virtual telemetry and observation

Each batch has N arrivals (default 900). Failures are 0, `ceil(.3 N)` or N
by health. Successful durations are 100 or 800 ms; failures time out at
3,000 ms. The discrete duration histogram counts each request once.
Successful throughput is successes / 900 seconds. Approximate concurrent
requests by ceiling total duration in ms / 900,000. Retry pressure is
`clamp(previous + failed - success/4, 0, 4N)`; it is not billed again as
new failures. Each batch advances the flight counter by throughput / 4,
capped at .45. The renderer interpolates the last measured increment over
the next batch interval. Ten counter units make one complete flight from
parking to takeoff, landing and parking again. Zero throughput or unavailable
service grounds the aircraft. Airports without simulated production use
ambient traffic. Deployment status never controls aircraft movement.

Without the Observability Center, one Bernoulli draw per nonempty batch selects a representative successful
request if present, otherwise a timeout. This is **not** an unbiased trace
sample for error estimation. Logs group actual failures. These local
records use [OpenTelemetry HTTP attributes](https://opentelemetry.io/docs/specs/semconv/http/http-spans/)
and `service.version`; no collector, network or OTLP wire format is implied.

After `delay` ticks, compute error fraction r over the latest `aggregate`
observed batches, with shorter windows during warm-up. A page lists all
matching symptoms: r = 1, r ≥ `errors`, any batch latency above `latency`,
or success fraction < `throughput`. Severity is critical at r ≥ `critical`,
major at r ≥ `major`, minor otherwise. Nonurgent notifications are
`r/(1-slo) ≥ burn` and exhausted budget. Budget spent is
`sum(failed)/((1-slo) sum(requests))` over `window` batches, not clipped
at one. Zero traffic yields null availability and budget, no page, and
cannot prove stability. Only observed batches, not latent faults or traces,
drive these rules. Sampling affects exemplars, not counters.

Deduplicate open alerts by symptom and maintain one incident with a severity
timeline and failed-request count since detection. Detection precedes
acknowledgement, investigation, mitigation and verified resolution.
An unattended incident remains open even if telemetry clears. The playbook
suspects a storm, a recent matching release with predecessor, latency-related
fragility, or unknown, in that order. If symptoms persist, prefer an enabled
recent rollback, otherwise an enabled ten-line hotfix (+.1 Q capped at 1,
unchanged D), otherwise manual mitigation. Verify without deploying if
symptoms already stopped. An ordinary caller cannot supply emergency
authority. A critical page or optional exhausted-budget gate freezes ordinary
admission. Any symptom, missing traffic or active gate resets the clean
counter. Lift after `stableSteps` consecutive clean observations. Under
`emergencyFirst:false`, older ordinary work may go first only outside
a freeze. Rollback, fix and freeze never directly set health.

### Observability Center

Set `game.production.observability` to `true` or a [collection policy](../src/engine/otel-policy.js),
or build the Center from the first deployment airport's inspector during play.
Its dish occupies a separate viewer lot, not a simulated service or a new
traffic source. The airport sends evidence like any other service. This is a
local model of the **simulated enterprise**, not RepoTown's operational
telemetry. It needs neither credentials nor an external collector.

**Truth, evidence and knowledge.** The kernel owns workload, route draws,
faults and the population histogram. Only the experiment evaluator or a
debugger should call `world.productionTruth()`, `architectureReport()` or
the standalone runtime's `truth()`. These are model boundaries, not access
control against someone running JavaScript in the same process. Actual
customer experience still drives adoption. `world.production` reports the
last delivered measurement on a measurement tick, or unknown health and
null readings. Its counters accumulate observed batches only. The Center's
`otel` contains retained signals, collector diagnostics and a separate
knowledge journal. An error span or log must arrive before a hidden
component fault can be attributed through instrumentation. The operator
sees release history and retained evidence, not the fault table. Missing
traffic, missing windows and telemetry outages cannot verify recovery.
Rollout noise can contradict logs, and a player may explicitly close an
incident without verification. That decision does not make service healthy.

**Virtual OTel.** Resource identity uses `service.name`, `service.version`
and `vcs.repository.name`. Instrumentation scopes separate production,
Actions, agents and collector health. Production hours start at zero;
durations are milliseconds. Hex trace/span IDs and W3C `traceparent` are
deterministic simulation identifiers, not secrets. Runtime roots follow
the deployed artifact's existing routes and behavioral edges (up to 32
routes and 32 edges, 16 services per stratum, first path at a join).
Synchronous work inherits context; an event consumer links to the producer
in a different trace. Failed propagation starts a disconnected trace.
Fan-out counts approximate route volumes, not independent calls per edge.
Workflow spans use actual runner queues, jobs, prerequisites, retries,
agent invocations and safe-output dispatch. A PR suite occupying one slot
is one attempt. Deployment links relate traffic to the job that shipped its
version; the release is not the parent of a later request. A link target
can be unsampled or expired. Waterfalls estimate the critical path by the
last finishing blocking child and prerequisite, not by summing siblings.

**Agent telemetry.** In the `repotown.agents` scope, `invoke_agent <workflow-id>`
and its completion log use [GenAI semantic attributes](https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/).
Each independently queued invocation is a root agent operation, even when a
workflow link records its trigger. The stable factory key supplies `gen_ai.agent.id`
and `gen_ai.agent.name`, not the display label. `gh-aw.engine` identifies the
harness; `gen_ai.provider.name` uses the simulated default for Copilot (`github`),
Claude (`anthropic`), Codex (`openai`), Antigravity (`gcp.gen_ai`) and DeepSeek
Harness (`deepseek`), and is absent for an unknown backend. `gen_ai.request.model`
is the selector at dispatch, including a router alias, or absent for the engine
default. Actual safe-output parcels carry `gen_ai.tool.name` on dispatch, not
an assertion of successful delivery. No prompts, tool contents, provider
responses or token counts are inferred from configuration or AI credits.

**Collection.** The [collector](../src/engine/otel-collector.js) uses
seeded draws keyed separately from demand, faults, recovery and workflow
execution. Service switches override signal defaults. Within each
version/cohort, stochastically round volume times head probability, then
the expected sampled error count. Keep bounded success, error and tail
representatives. The shared per-tick tail allowance favors timeouts and
failed runs in processing order. This is a biased approximation, not an
independent Bernoulli trial per request. Logs group outcomes. Modeled load
uses multiplicity, not the number of representative spans shown.

Sum delivered request and error deltas and merge exact millisecond
histograms **before** division and nearest-rank quantiles. Never use a
trace denominator. For cumulative input, difference successive series
points; flag implicit resets, overlaps and holes. Never prorate an interval
across a selection boundary. Throughput uses covered seconds. Utilization
compares mean occupied slots (total duration / interval) with a shared
service capacity proxy of one slot per 900 requests of tick capacity,
rounded up. Saturation is peak reported retry backlog. A missing series
can bias a slice; partial ingress batches do not establish a population rate.

Collection delay and all TTLs are in quarter-hour ticks. Metric resolution
and alert windows are 1–96 ticks. The alert window rounds up to whole
metric periods and needs contiguous retained evidence. In addition to
aggregate symptoms, fine-grained collection can page on a cohort breach
or a sampled timeout corroborating reported failures. Pages retain their
triggering interval and evidence IDs even after records expire. Backlog
delays responder work; maintenance competes with development. A responder
can ask for instrumentation, sample at 100% for an hour, revise a hypothesis,
escalate, mitigate, roll back an eligible release or abort a canary, then
check fresh evidence. Agent assistance can skip the initial inspection,
not bypass evidence or deployment eligibility. There is no reliability bonus.

**Sensitivity and limits.** Vary head rate, propagation and independent
replica failure probability over 0–1, tail slots over 0–16, replicas over
1–4 and per-replica capacity over 1–10,000 units/tick. A FIFO holds at most
64 batches and 1–50,000 weighted units. Excess arrivals drop; partial work
does not publish a batch. `offline` disables all replicas. Each metric
series consumes 1–10,000 synthetic dimensions against 1–256 admitted
series. Sweep each TTL over 1–2,880 ticks; hard caps can evict sooner:
512 metrics and spans each, 256 each of logs, links and exemplars, 128
resources and 128 entries per history. `reduced` omits heavy synthetic
request attributes and events, preserving sampled identities and charges.
The optional local [OTLP/HTTP JSON](https://opentelemetry.io/docs/specs/otlp/)
downloads use nanoseconds from the simulated epoch, integer strings, delta
sums, explicit histograms and gauges. `repotown.simulated=true` identifies
every resource. Downloads stay local. External transmission is disabled by
default; the [optional preview forwarder](../skills/repotown/references/runtime.md#forward-simulated-opentelemetry)
requires `--forward-otel` and an explicitly configured endpoint.

**Illustrative prices, not calibrated estimates.** A metric dimension,
sampled span or logged outcome costs one offered unit. Charge $0.0001 per
offered unit for ingestion and $0.00002 for runtime overhead, even on loss.
Processing costs $0.0002 per provisioned capacity unit per tick plus
$0.00004 per processed unit. Storage costs $0.00002 per retained metric
dimension, span or log per tick. Runtime overhead is monetized, not an
extra hazard. Labor costs $60/hour: live installation requests one hour,
policy edits 0.25 h, instrumentation 0.5 h, plus 0.001 h per replica,
enabled global signal and service override per development tick. Charge
actual diverted hours and on-call response time. New live replicas also
cost the town's build price in AIC; each assisted decision uses one AIC
and $0.01 of modeled inference. Keep wallet units separate from dollars.
Passive experiments report collection costs but suppress response, labor
diversion and release intervention. See the [matched study and ODD](empirical/observability.md).

## Work, sleep and feedback

One eligible owner per 672 intervals; rotate in declared order modulo team
size, carrying the open incident and preserving personal ledgers. With
intervention enabled, the owner responds at all hours, except that disabling
night paging defers new acknowledgements between 22:00 and 07:00. Already
acknowledged work continues. Entering response interrupts the previous
activity, incurs one context switch and, at night, one sleep interruption.
Response adds Δ to operational and incident hours, no feature credit.

```text
F' = min(1, F + fatigueCost Δ + wakeCost × nighttime entry)  during response
F' = max(0, F - restRate Δ)                                 during rest
effective hours = Δ (1 - monitoring × assigned) (1 - .6 F)   during development
```

Unlisted fatigue changes are zero. At F ≥ .7 during response owe at least
two hours of rest. Without demand, rest off shift or while tired or owing
rest; decrement rest owed concurrently. Then pay `switchHours` of resumption
on shift, rounded up to a tick. Only then credit development, weekdays
09:00–17:00 per the existing attention calendar. Monitoring counts only
its own fraction of that time. Available feature hours do not imply a task
was completed. Jobs keep reservations; autonomous CI can proceed. No
second interruption charge is added by the playbook for a page.

For scripted residents with partial efficiency, each eligible world tick
accumulates the latest production efficiency as fractional credit; a whole
credit permits one script tick. Looking up portal travelers does not spend
credit. Travel requires full production capacity, rather than a fractional
script slot, and is rechecked on teleport against the latest received
production state. A city
save does not persist the production simulation or script credit: restoring a
city starts those anew, not as an exact continuation. Browser worker results
may still be pending when availability is checked.

Debt → deployed fragility → incidents → operational work → lost sleep and
fatigue → reduced capacity → less time for maintenance → potentially more
debt. The arrow back to debt is **not** a transition on incident detection:
it requires new work and a release. The [eight-week workload](production-study.md#eight-week-feedback-experiment)
spends actual effective capacity on either features or remediation. Lower
capacity can also *reduce* new debt by delaying features.

## Parameter domain

`RepoTown.defineProduction()` returns the frozen defaults. Nonnegative
finite real values unless specified. `game.production:false` disables it.

| Keys | Defaults | Allowed |
| --- | --- | --- |
| baseline, recovery, mitigation | .006, .12, .65 per h | [0,1], [0,10], [0,10] |
| betaDebt, betaQuality, betaStress, betaInteraction, betaChange | 1.4, 1.4, 1, 1.5, 1.5 | [0,6] |
| decayHours, switchHours | 12, .5 | (0,168], [0,8] |
| weather, rainChance, stormChance | null, .25, .1 | null/clear/rain/storm; probabilities sum ≤1 |
| weatherSteps, window, aggregate, stableSteps, delay | 24, 672, 1, 4, 1 | integers 1–2880; delay also permits 0 |
| traffic, sample | 900, .1 | integer 0–1,000,000; [0,1] |
| slo, burn, latency, throughput | .99, 10, 500 ms, .8 | (0,1), [0,1000], [0,60000], [0,1] |
| errors, major, critical | .05, .25, .8 | nondecreasing in (0,1] |
| fatigueCost, wakeCost, restRate, monitoring | .04/h, .22, .08/h, .1 | [0,1] |
| intervention, criticalFreeze, emergencyFirst, nightPaging, rollback, allowFix | true | boolean |
| budgetFreeze, order | false, [] | boolean; unique eligible IDs, empty selects sorted roster |

## Evidence and rejected alternatives

* Goel–Okumoto (1979), *Time-dependent error-detection rate model*,
  `m(t)=a(1-exp(-bt))`, and Musa–Okumoto (1984), *A logarithmic Poisson
  execution time model*, `m(t)=log(1+λ₀θt)/θ`, model reliability growth
  during testing. [Comparative NHPP review](https://www.mdpi.com/2674-113X/2/1/1).
  Neither monotone discovery curve describes renewed faults after releases
  and repeating external shocks. Keep exponential decay for change exposure
  only, not an assumption that defects are permanently removed.
* [Cox (1972)](https://doi.org/10.1111/j.2517-6161.1972.tb00899.x)
  motivates multiplicative covariates, not these coefficients. A homogeneous
  three-state Markov chain would lose duration dependence. Use explicit
  residence clocks (semi-Markov weather blocks) and cause-specific hazards
  instead of fitting a sojourn-time distribution without observations.
* [Nagappan and Ball (2005)](https://www.microsoft.com/en-us/research/publication/use-of-relative-code-churn-measures-to-predict-system-defect-density/)
  found relative churn preferable to raw size in their case study. A
  500-line saturation scale is a game proxy, not a transferable predictor.
  [Technical debt and productivity replication](https://www.sciencedirect.com/science/article/pii/S0164121219301335)
  motivates opportunity cost, not a causal conversion from minutes to faults.
* Google SRE: [on-call](https://sre.google/sre-book/being-on-call/),
  [incidents](https://sre.google/sre-book/managing-incidents/),
  [toil](https://sre.google/sre-book/eliminating-toil/),
  [burn rates](https://sre.google/workbook/alerting-on-slos/) and
  [release policy](https://sre.google/workbook/error-budget-policy/).
  Adopt observable symptoms, acknowledgement and conditional release
  limits. Reject multi-role escalation and a universal budget gate for this
  experiment. One overloaded owner is a stress case, not recommended staffing.
* [Van Dongen et al. (2003)](https://pubmed.ncbi.nlm.nih.gov/12683469/)
  found cumulative performance deficits under sleep restriction.
  [Parnin and Rugaber (2011)](https://doi.org/10.1007/s11219-010-9104-9)
  describe programmer resumption strategies. Neither justifies an individual
  productivity score. Linear bounded fatigue and deterministic re-entry
  are deliberately falsifiable simplifications.
* [DORA delivery metrics](https://dora.dev/guides/dora-metrics/) motivate
  tracking frequency, lead time, failure and recovery together. `delivery`
  uses enqueue-to-activation and a new page on the current release within
  six hours as proxies; the offline study uses privileged regression labels
  and also reports all-cause restoration. Neither is an attribution study.
