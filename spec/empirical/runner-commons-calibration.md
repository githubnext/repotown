# Runner Commons: offline job-attempt calibration

Use `node scripts/empirical/runner-commons.mjs panel.json` or import
`calibrateRunnerCommons(panel)` from the [adapter](../../scripts/empirical/runner-commons.mjs).
It reads local JSON only, does not query GitHub and does not install a fit.
The original `observe` run summaries and `RepoTown.calibrateActions(rows)`
remain available. Run `node --test test/empirical-runner-commons.test.mjs`
for synthetic examples, not empirical results about GitHub.

## Input contract

Prepare a de-identified export with a fixed follow-up horizon. Use one
record per **workflow run attempt**, not just the latest run. Join the
[jobs for that attempt](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt)
across pages, preserving `total_count`. Use UTC timestamps ending in `Z`.
For example, this complete synthetic panel can be passed directly to the API:

```js
import { calibrateRunnerCommons } from "./scripts/empirical/runner-commons.mjs";

function attempt(id, repo, pool, day) {
  const at = s => new Date(Date.UTC(2026, 0, day, 0, 0, s)).toISOString();
  return {
    workflowClass: "ci", changedFiles: 4,
    run: { repository: { full_name: repo }, id, run_attempt: 1, created_at: at(0),
      run_started_at: at(1), updated_at: at(55), status: "completed", conclusion: "success" },
    total_count: 1,
    jobs: [{ id: 100 + id, run_id: id, run_attempt: 1, runner_pool: pool,
      created_at: at(2), started_at: at(12), completed_at: at(52),
      status: "completed", conclusion: "success" }]
  };
}
const report = calibrateRunnerCommons({
  design: { provenance: "synthetic-v1", repositories: ["org/b"], pools: ["beta"],
    cutoff: "2026-01-15T00:00:00Z" },
  attempts: [attempt(1, "org/a", "alpha", 1), attempt(2, "org/a", "beta", 2),
    attempt(3, "org/b", "alpha", 3), attempt(4, "org/a", "alpha", 15)]
});
console.log(report.fit.ci);
```

- Choose public-safe `provenance` and `workflowClass` labels before fitting.
  The class is a study stratum, not a workflow title. `changedFiles` is
  optional, measured at submission. Use stable, globally scoped `runner_pool`
  keys from the operator's inventory, including known targets of jobs cancelled
  before start. **Not a REST field:** never guess the pool from runner names,
  labels or groups. Unknown pools exclude the chain rather than risk leakage.
- Supply optional `uas` (one UAS event array) and/or `cao` (one CAO record)
  on the attempt **only for authorized exports**, with
  `design.authorizedLineage: true`. This attests to authorization; it does
  not grant access. Follow the [recovery export conventions](recovery-policy.md).
  The readers validate repository, run ID and attempt number against Actions.
  Both sources together count as one linked attempt. Explicit `superseded`
  flags are counted separately; session boundaries and tool results never
  supply job timing or conclusions. Optional UAS `workflow.info.data.rootObjective`
  and CAO `root-objective` link related runs within a repository. Omit logs,
  prompts, actor names and secrets. Keep reports local: even without IDs,
  rare class labels and sample values may identify a workload.

## Optional offline evidence

Add any of these arrays beside `attempts`. `design.sources` can specify a
public-safe export/version label per array or lineage stream (`attempts`,
`uas`, `cao`, `arcMetrics`, `runnerEvents`, `schedules`, `durations`).
Otherwise the panel provenance applies. `sources` reports input record
counts before exclusions (`null` for an absent optional array, zero for an
empty export; lineage counts attempts carrying that stream). Keep a separate
manifest for collection windows, clock resolution, scrape gaps, retention,
selection rules and permission scope. Never include raw logs or secrets.

- `arcMetrics`: normalize Actions Runner Controller scrapes to one snapshot
  per `runner_pool` and UTC `timestamp`, for example
  `{runner_pool:"alpha", timestamp:"2026-01-02T10:00:00Z", gha_busy_runners:0}`.
  Also accepts `gha_desired_runners`, `gha_registered_runners`,
  `gha_min_runners`, `gha_max_runners`, `gha_assigned_jobs` and
  `gha_running_jobs`. Use nonnegative integer gauges, not cumulative counters.
  Aggregate replicas and map scale sets to inventory **before** export.
  Supply a null gauge for a known missed scrape; absent and null fields
  are missing, never zero. These are snapshot-weighted samples, not
  time-weighted utilization or proof that a job was eligible.
- `runnerEvents`: one `{runner_pool, lifecycle_id, timestamp, event}` per
  observed transition. Supply a globally unique ID per runner incarnation.
  Events may arrive out of order. `requested` → `ready` measures provisioning,
  `termination_requested` → `terminated` measures shutdown and `requested`
  → `terminated` measures lifetime. Missing endpoints do not imply zero
  latency or continued service. Duplicate phases, pool changes and reversed
  clocks fail validation.
- `schedules` and `durations`: each row needs a unique `id` within repository
  and source, `repository`, `runner_pool` and `workflowClass`. Supply one
  `scheduled_at` per known expected firing, with `created_at` only when
  dispatch was observed. `utcSecondOfWeek` starts Sunday at midnight;
  distances are linear across that fixed week, not circular. Dispatch delay
  is not queue time. A missing dispatch alone cannot establish a dropped run.
  For a historical service record provide `started_at`, `duration_seconds`
  and `conclusion`. Use start-to-end elapsed seconds, including any observed
  partial time for censored jobs. Only positive completed success, failure
  or neutral samples enter the service distribution; `censored` is an
  indicator whose mean is the censored fraction. Missing duration samples
  include censored records.

`evidence[source]` reports independent fits and validation by workflow class
or `fleet` for ARC and lifecycle data. These samples are **not appended**
to Actions attempts or joined by timestamp. Do not treat overlapping exports
as independent replications. Use the same pool inventory and cutoff across
exports. Whole lifecycles and historical intervals spanning the cutoff are
excluded, as are records without known pools. Supply only information known
at each observation boundary: freeze partial histories as of the cutoff,
not retroactively after observing outcomes. Repository holdouts apply to
repository-tagged history, not fleet-wide telemetry. Empty optional cohorts
remain empty; no comparison is supported without observations on both sides.

## Uncertainty

`fit[class].uncertainty` and the corresponding validation summaries give
observed counts, missing counts, means and deterministic percentile 95%
bootstrap intervals for duration, observed queue, eligibility wait (seconds)
and cancellation (binary). Missing means unavailable for that statistic,
including censoring for service. Resample whole run chains or authorized
linked objectives, retaining job weights. Optional evidence uses the same
summary with whole pools as blocks and retains training samples. Each
interval uses 1,000 draws, seed `runner-commons`; fewer than two contributing
blocks gives `null`. These describe sampling variation conditional on the
observed blocks, not missing-data bias, measurement error, identification
of policy effects or statistical independence of pools sharing infrastructure.

## Estimands and validation

`fit[class].durationSeconds.samples` contains positive job start-to-completion
times. To replay a nonempty fit for a **single-step** synthetic job use
`{ samples: report.fit.ci.durationSeconds.samples }` as its service distribution,
not once per real step. Elapsed job times may include setup; do not double
charge it. Cancelled, timed-out and undecided jobs count as `censored`;
other unavailable or nonpositive durations count as `missing`. This fit
conditions on observed completions and is not survival analysis.

`observedQueueSeconds` is job creation to start (10 seconds above), including
possible dependency, concurrency, approval and provisioning delays.
`eligibleWaitSeconds` is **empty** above. Only supply `runner_eligible_at`
from explicit instrumentation of continuous runner eligibility through start.
For example, `at(9)` would give 3 seconds, not 10. Leave it absent for REST
alone or interrupted eligibility. Both samples require an observed start.
Neither identifies queue order, fleet capacity, scheduler policy or why a
runner was unavailable.

`fanOut` counts materialized non-skipped jobs per attempt, not simultaneous
execution. Job cancellation rate uses decided non-skipped jobs (success,
failure, neutral, cancellation or timeout). `retries` counts observed workflow
reruns per complete run, not per-job retries inferred from similar names.
`retryRate` is the fraction rerun. Pearson correlations use complete pairs
from one first attempt per run: fan-out versus mean sampled job duration or
reruns, and changed files versus fan-out or mean duration. Missing support
or zero variance gives `null`. Neither associations nor rates are causal.

Freeze `design` before examining outcomes. Split whole run chains and linked
objectives **before** fitting. Any held pool in any attempt holds the block;
repository matching ignores case. Later blocks begin at or after `cutoff`.
`excluded` counts runs in blocks with incomplete chains, truncated job pages,
unknown pools or observations straddling the cutoff (including a finish
exactly at cutoff). Contradictory identities or clocks fail validation.
Training and all three holdouts must be populated. Validation cohorts can
overlap each other, never training; do not add their counts. `validation`
reports within-class Wasserstein-1 distances in original units and absolute
rate and correlation errors. Unseen classes abstain; empty comparisons stay
`null`. Gaps after the last observed attempt are unknowable. Report retention,
pool mapping coverage, exclusions and follow-up alongside any real fit.
