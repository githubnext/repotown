# Rollout policy: ODD+D and paired protocol

## Overview

**Purpose and patterns.** Compare time, delivered value, failed requests and
operator load, not just deployment success. This is a synthetic sensitivity
experiment, not a forecast. [Manifest](rollout-policy.json) ·
[driver](../../scripts/rollout-policy.mjs) · [airport](../../src/engine/production.js).

**Entities and scale.** One airport per service, one incumbent, one candidate,
one rollback slot, one coalescing queue and the existing responder rotation.
One build represents one applied objective and incorporates earlier changes.
The experiment starts after merge, not at proposal. One interval is 15 min;
the 192-interval horizon starts Monday 09:00 without warm-up or draining.

**Scheduling.** Before each boundary enqueue due builds. Use the
[production order](../production-model.md): rotate, admit a job or change one
stage under the previous freeze, sample the runtime, route traffic, deliver
one lagged observation, page/freeze, allocate staff, review, respond.
A decision cannot change its own sample. The initial rollout stage is not
an activation: neither history success nor `production:shipped` credit
occurs until full routing. A queued newer build cannot displace a running
stage. An abort removes only the candidate. A rollback reserves the previous
slot for `rollbackSteps` intervals, still serving the current release. A
committed reversal completes even if the alert subsequently clears.

## Design concepts and decisions

**Knowledge and authority.** [Gate logic](../../src/engine/playbooks/rollout.js)
gets delivered counters, policy, stage and immutable job identity only. The
adaptive rule reads proposed diff size, never the fault ticket. The existing
on-call playbook gets symptoms, age, weather and remedy eligibility. It cannot
roll back the incumbent for a partial version's incident. A human gate assigns
review to the current eligible on-call developer; `manual` additionally
requires their explicit stage-specific authorization. Adaptive skipping
cannot be combined with mandatory approval. Handoff invalidates a
pending manual vote. Each approval tick displaces feature time; response,
sleep, fatigue and resumption take precedence. This models a single authorized
environment reviewer, **not** a new PR vote. Upstream PR checks, review and
merge rules are unchanged. No external ordinary request can claim emergency
authority. Automatic reversal requires an enabled compatible slot, current
full-version evidence and a configured limit; manual reversal also needs an
active matching page. Critical/budget and player freezes block exposure
increases, not abort or emergency response. `decisions` records reasons,
actors, sample sizes and excess errors; bounded histories are not estimators.

**Uncertainty.** `fixed` checks absolute errors once at the end of a window.
`evidence`, `human` and `manual` compare errors on equally sized candidate
and control prefixes **within each cohort**. Require `window` delivered
batches and `minRequests` relevant requests (matched pairs for comparative
gates); insufficient traffic holds until the minimum, not until a favorable
outcome. No requests are not evidence of safety. These limits are heuristics,
not confidence bounds. `manual` can restart a window or abort. The independent
post-activation `rollbackRate` is an operational threshold, not a test.

`sequential` instead bets once per delivered interval on the sign of the
sum of within-cohort matched error-count differences. Start E=1 per stage;
multiply by 1.8 for positive, 0.2 for negative, 1 for ties. Under the null
that conditional on all prior information the next matched sign is no more
likely positive than negative, E is a nonnegative supermartingale. Ville's
inequality bounds the probability of **ever** reaching `stages.length/alpha`
by `alpha/stages.length`; union bound across stages gives per-release alpha,
not familywise control across all releases. `min(1, stages.length / max E)`
is a corresponding anytime adjusted p bound. The time horizon is a futility
stop: no alarm is not proof of equivalence. Correlated requests, persistent
common shocks and arbitrary stopping are allowed under conditional sign
symmetry. Differential missingness, persistent asymmetric routing, a
version-specific cluster spanning intervals or interference can violate it.
Neither generic incident pages nor the absolute rollback alarm have this
guarantee. See [Howard et al. (2020)](https://doi.org/10.1214/18-PS321)
and [SRE Workbook: Canarying Releases](https://sre.google/workbook/canarying-releases/).

## Details

**Initialization and inputs.** Everything in the manifest is assumed or
pedagogical. No parameters are fitted. Each service/seed fixes arrivals,
artifact IDs, size, value, remediation minutes, staffing, traffic mix, latent
regression tickets and shared incident blocks **before** policy. Differences
in exposure, coalescing, observed incidents and labor are endogenous. The
ordinary runtime hazard is set to zero for this panel to avoid a second
version-dependent source of failures; incident handling remains active.
Baseline deployments without `rollout` retain the original traffic kernel.

**Traffic submodel.** [Telemetry](../../src/engine/telemetry.js) uses keyed
draws for cohort size, routing, fault, dependency, observation loss and noise.
Stochastic rounding assigns the batch share, then the stage fraction within
each eligible cohort; the exact remainder goes to stable. Normal and batch
successes cost 100 and 250 ms respectively; errors time out at 3000 ms.
An existing runtime failure or a block shock affects both arms, using the
larger error probability. Artifact faults persist even after promotion and
affect only the selected workload. Count marginal regression failures only
where a common cause did not already fail the request. `loss` drops a whole
batch; `noise` flips observed error labels and the corresponding reported
durations. Actual counters, spans, logs and flight remain distinct from the
delayed observation. The study reads truth only after cutoff. Save/restart
replays external commands and elapsed boundaries, reconstructing held
approvals, private draws and queues. Space grows with commands; replay time
grows with elapsed steps.

**Endpoints.** `objectiveHours` includes time waiting for a subsequent
cumulative build. `firstHours` and `activationHours` are from that build's
arrival, conditional on a request or activation respectively. `objectives`
and `value` credit each cumulative objective once at first full delivery,
never again on restore. `backlog` counts not-yet-delivered objectives;
`queueHours` integrates running and pending work. `debtMinutes` is live
artifact debt on the engine's capped 600-minute scale. Rework counts aborts,
fixes and reversals, not measured coding effort. Cost is operational hours,
failed requests and rework times declared unit prices. Frequency is ordinary
activations/day. Severity is peak per incident; resolution and replacement
durations exclude censored cases, reported separately. Failed deployment
recovery is time to replacing a regressed full build, not guaranteed
restoration of the SLO. Detection is the first observed page with reported
errors for the version or a safety decision (abort or rollback) after first
exposure. This is an alarm, not causal attribution; `intercepted` requires
pre-activation abort. False alarms, non-approval holds, aborts and
completed rollbacks use healthy artifact tickets, even during real shared
failures. On-call entries are context switches; approval hours are included
in operational hours. Metrics are proxies inspired by
[DORA](https://dora.dev/guides/dora-metrics/), not DORA certification.

**Design and stopping.** Freeze 32 independent seed names per service,
11 arms, five services. Stop every trial at 48 h. Compare each arm to
immediate **within service**, paired on whole seeds. `show` reports mean
differences, complete-pair counts and 95% percentile bootstrap intervals
(1,000 draws); no imputation or multiplicity adjustment. Pareto membership
means no other arm in the same service improves at least one of delivered
value, queue time, failed requests and operational hours without worsening
another. `fixed` in the report repeats the comparisons against the 10%
short canary. Inspect activation time and censoring alongside it. Predeclared
directions: fixed reduces affected requests but delays activation; short
windows miss more on quiet traffic; standard-only misses batch faults;
common shocks induce false reversals; staging under rush increases queues;
adaptive improves speed without losing fixed's reliability across services.
Opposite signs or trade-offs count against those hypotheses. Service
profiles reuse seed streams across services; the quiet profile changes only
volume, but joint stressors do not isolate individual causal effects.

```sh
node --test test/rollout-policy.test.mjs test/production.test.mjs
node scripts/experiments.mjs record spec/empirical/rollout-policy.json  # fresh ID only
node scripts/experiments.mjs show 2026-12-26-rollout-policy
node scripts/experiments.mjs replay 2026-12-26-rollout-policy
```

## Calibration contract (no empirical data supplied)

Retain source URI, extraction time, original timestamps, schema version,
sampling/coverage, transformation version and immutable source IDs. Join
only on explicit repository, run/attempt, environment, artifact digest,
service and region keys; never on a nearby timestamp alone.

| Record | Mapping and boundary |
| --- | --- |
| GH-AW UAS `workflow.info`, session, tool result; CAO `runtime-repository`, `run`, `run-attempt`, `conclusion` | Preserve proposed safe output ID, session, attempt and disposition. A proposal, job success or session end is **not** an applied change. Require an applied operation receipt and merged SHA or resulting build digest. See [existing export conventions](recovery-policy.md). |
| [GitHub deployments and statuses](https://docs.github.com/rest/deployments) | Deployment ID, SHA, environment, `created_at`, state and status timestamps identify attempt and completion, not traffic. Deduplicate deliveries by event ID. Keep rejected and superseded attempts. |
| [Environment reviews](https://docs.github.com/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run) | Run, environment ID, reviewer, decision and audit timestamp identify authorization. Do not infer labor from queue delay or use a PR review as environment approval. |
| [OpenTelemetry HTTP metrics](https://opentelemetry.io/docs/specs/semconv/http/http-metrics/) | Bucket duration counts, status/error dimensions, service name/version and cohort. Join routing changes to first positive count and all-traffic allocation, preserving event and collector receipt times. Missing stable samples alone cannot prove full activation. Use incident review labels and attributable excess over control for affected counts; never infer ground truth from the gate being scored. |

`releaseEvidence` joins these local projections using the existing UAS and
CAO readers. Supply one uniquely scoped artifact/version per environment,
deduplicated and restricted to its routing window. Missing receipts, reviews
and exposure stay null. For linked release rows, freeze training to
pre-cutoff non-held-out services.
Estimate mix, delay/loss and conditional errors there only; retain uncertainty
and record fitted values separately from defaults. `validateRollouts` takes
`{service,release,time,measured,predicted}` pairs (UTC epoch time) and reports
MAE, complete and missing counts for detection hours, binary false alarm,
activation hours and affected requests on **entire held-out services** and
**later releases of other services** separately. Do not select thresholds
on either. Without linked telemetry, coverage and independent labels, abstain.
Synthetic replay and a held-out gameplay case do not establish predictive or
educational validity. Structure follows [ODD](https://doi.org/10.18564/jasss.4259)
and [ODD+D](https://doi.org/10.1016/j.envsoft.2013.06.003).
