# ODD: GitHub Actions capacity and congestion

## Overview

**Purpose.** Measure the effects of shared CI capacity, automation, and
speculative work on queueing, spending and delivery. The analytical controls
test the scheduler, not GitHub's fleet. All numbers in the
[validation report](actions-validation.md) are synthetic.

Run `node scripts/build.mjs` then `node scripts/study.mjs run actions-capacity --jobs 2`.
The [recipe](../../public/cracktro/studies/actions-capacity.json) feeds the
same [worker](../../public/cracktro/studies/actions-capacity.js) in the CLI,
[Studies](https://githubnext.github.io/repotown/studies.html#actions-capacity)
and [interactive comparison](https://githubnext.github.io/repotown/cracktro/#com-actions-capacity).
The slide's town illustrates contention; the worker measures the comparison.

For synthetic material integrity, pass `{ lineage: buildLineage(conditions) }`
as the runtime's third argument and supply `event.build` with `resources`,
`store`, `signer` and optional `dependencies`, `caches`, prior artifact
`inputs` and `verify` subject. Each condition names a `resource`, `origin`,
`start` and optional exclusive `end` in integer study seconds. This opt-in
[research observer](../../src/engine/build-lineage.js) follows physical starts
and outcomes, not assignment offers. It lives beside the scheduler, not in
its checkpoint. Replay the workload from the beginning to restore both.
See [The Shared Build](shared-build.md) for the production bridge and limits.

**Entities and scales.** One [kernel](../../src/engine/action-runtime.js)
is the authority for a clock domain. An event names an enterprise,
organization, repository, actor, ref and SHA. A subscription identifies a
workflow and revision. A run freezes a copy of its definition and event;
`lineage` joins run attempts, `previous` joins job attempts, `parent` links
causes. Run and event serials are local to a checkpoint lineage. A missing
SHA gets a synthetic identity, not a fabricated Git commit. Each matrix row
is a job with a step cursor. Groups admit work; pools own runners; an
assignment connects exactly one runner and one job attempt.

Time is simulation seconds. A town day is 20 game seconds or 86,400
calendar seconds. Board decisions occur at integer seconds; fractional
finishes are visible at the next board observation. Operational portfolios
use integer service slots instead, and lease one slot at a time for agent
and deployment work. Native towns use their own calendar and a runner
deducted from the parent pool, never a second grant for that same work.
Do not compare raw slot prices to per-second prices.

**Process order.** At an absolute deadline deliver due UTC schedules,
apply outages and provisioning changes, advance admitted work and
dependencies, then match eligible attempts to compatible capacity. Repeat
zero-time changes until stable. Charge the intervening interval once.
Execution scans active work, not the completed run journal. Inspection and
checkpointing intentionally read history; size experiments accordingly.
Factory input queues, protected merge requests, concurrency locks and
physical runner waits are separate. An application verdict can wait after
runner release. Board quality, specification and recovery rules decide
findings and authorized reruns. `rerun()` rejects board and factory runs:
their retries must go through the owner. A red check is not silently repaired.

External PRs enter the scheduler at the update boundary, before factories
react on the next tick. The campaign's runner-pressure signal counts PR
requests with a job that has waited a positive time for capacity or
provisioning (`runners.pr.capacityWait`). It excludes fresh arrivals,
dependencies, group admission, approvals and retry delays. The board
observes an immediate result submitted after its verdict pass on the next
simulation second. Physical failures and cancellations block the gate
without becoming synthetic flakes in other workflows. Skipped steps cannot
create test evidence or publish a Pages deployment.

## Design concepts

An automation sees only its trigger, inputs, dependencies and resources.
The scheduler can see eligible attempts, pool state, accumulated grants and
configured access. It does not know future arrivals or test results. A shorter
queue can increase wasted service by starting work that will be superseded.
Higher throughput can create additional push and downstream builds. A flat
or increasing backlog with extra Linux capacity counts against the hypothesis
that this is the binding constraint; inspect GPU waits and admission first.

## Details: initialization and experiments

The [workload](../../public/cracktro/studies/actions-workload.js) starts with
empty queues at midnight UTC, eight repositories and one enterprise GPU
runner. Compare two and four organization Linux runners on the same arrival
and repository stream. Observe at 30-minute boundaries through two hours;
do not drain. Include active and waiting runs in backlog. The workload cycles
through NPC PR synchronization, speculative merge and two developer pushes;
each third event also requests two inference jobs. Arrivals are exponential
with mean interval `1800 / demand` seconds, where `demand` is 31 per window.
Vary `parallel` test shards, `service` mean seconds per step, `failureRate`,
`burst`, `policy`, `fidelity`, `capacity`, `repos` and `amplification` through
worker config. Inputs are illustrative, not sampled from a GitHub organization.

```js
const profile = {
  version: 1, seed: 41, fidelity: "job", policy: "fifo",
  pricing: { version: "example-1", perSecond: 0.002, quantum: 60 },
  stepSeconds: { distribution: "lognormal", mean: 35, sigma: 0.5 },
  pools: [
    { id: "linux", organization: "studio", capacity: 2, labels: ["ubuntu-latest"] },
    { id: "scale", enterprise: "acme", kind: "ephemeral", min: 0, max: 4,
      provision: 45, prepare: 15, cooldown: 120, labels: ["linux", "gpu"], gpu: 1 }
  ]
};
const runtime = RepoTown.createActionRuntime(profile);
runtime.register("studio/app", "ci", RepoTown.defineActions({
  on: ["push"], concurrency: { group: "ci-${{ github.ref }}", queue: "max" },
  jobs: [{ id: "build", steps: ["build"] },
    { id: "test", needs: ["build"], strategy: { matrix: { shard: [1, 2] } },
      runsOn: ["self-hosted", "gpu"], steps: ["test"] }]
}));
runtime.publish({ type: "push", enterprise: "acme", organization: "studio",
  repository: "studio/app", ref: "refs/heads/main", sha: "h1", actor: "dev" });
runtime.advance(100);
const alternative = runtime.branch();
alternative.resize("linux", 3);
const resumed = RepoTown.createActionRuntime({}, JSON.parse(JSON.stringify(runtime.snapshot())));
resumed.advance(3600);
resumed.check();
console.log(resumed.inspect().queueLatency);
```

For a town, pass the profile as `game.simulation.actions` and use the
world clock rather than advancing its kernel separately. Without an
explicit profile, `runnerSlots` sets the town's general pool (otherwise
eight). Legacy board quotes split `buildMinutes` plus modeled overhead
among jobs by step count. Standalone dispatch retains the game's delivery,
setup and failure draws. Factory service uses its effort quote unless a
service profile is supplied. Its wallet remains independent of runner
cost. Legacy town automation uses a persistent pool so multi-tool games
can exceed six simulated hours; explicit profiles use the normal limits.

### Fidelity and approximations

| Area | Simulated GitHub semantics | Deliberate boundary or experiment |
| --- | --- | --- |
| [Events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) | Push branches/tags, PR and target, review and review comment, issues/comments, merge group, schedule, dispatches, workflow run/call, release, deployment/status and check run/suite. Activity, ordered inclusive/negative patterns, first 300 changed paths, default-branch checks and typed dispatch inputs. | Publish synthetic webhook fields explicitly where the game has no corresponding action. `defaultSha`, `onDefaultBranch`, changed paths and upstream provenance are supplied facts, not network lookups. `register(repo, id, spec, {revision})` retains named versions; if the selected revision is not registered the current definition is used. No Git checkout or reconstruction of historical YAML. |
| [Recursion](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) | `token: "GITHUB_TOKEN"` suppresses recursive events except dispatches and approval-gated PR open/synchronize/reopen. `fromActions` suppresses check loops. `workflow_run` chains stop after three levels. | No credential, fork security boundary or external app is executed. Factory output depth and input caps remain application policies. |
| [Syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) | Independent jobs, `needs`, matrix include/exclude, max-parallel, fail-fast, tolerated errors, status guards, job/step timeouts, outputs, local registered reusable calls and permission reduction. | `defineActions` imports objects; normalized JSON is lossless for simulation fields. YAML export targets GitHub fields, not simulation extensions (retry policy, hardware, sampled outcomes). The source editor preserves opaque sections; it is not a general YAML compiler. |
| [Expressions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions) | Literals, comparisons, boolean short-circuit, member/index selection, projections, status, string and JSON functions over GitHub, input, matrix, needs and step data. | Bounded parser (4,096 characters, 512 tokens), up to 256 matrix rows per job and 1,024 initial jobs per run. Registered steps simulate effects. No arbitrary shell, filesystem, secret or network access. |
| [Concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) | Case-insensitive repository groups shared by runs and jobs; single pending replacement or `queue: max` with 100 pending; cancel-in-progress and cleanup. | Cleanup is a modeled duration, not OS signaling. The editor disables repeated manual clicks; `publish` accepts overlapping requests. The board can supersede obsolete checks explicitly. |
| [Runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners) | Online label/group matching, access restrictions, assignment expiry (60 s), requeue, capacity expiry (24 h), hosted and self-hosted limits, ephemeral retirement. | `github` uses stable submission order among compatible jobs, **not** a GitHub guarantee. `fifo` uses eligibility time. `fair` and `weighted` rank cumulative grants, `priority` and `portfolio` favor incidents, `cost` ranks price/speed. `reserved`, `emergency` and `repositories` constrain pool access independent of policy. |
| Elasticity | Warm replicas, limits, image preparation, acknowledgement, drains, maintenance and correlated outages. | Reactive scale-out per uncovered compatible job, scale-down after idle cooldown. `setOnline` controls a runner or pool. `outages` are `[start,end)` intervals. No predictive cloud control plane. |
| Artifacts and cache | Detailed mode records upload completion, retention, downloads and repository/ref/key cache lookup including default-branch fallback. Successful jobs save caches. | Metadata only, TTL and entry-count eviction, bandwidth approximation, no object storage, compression or billing API. |
| Approval and quality | Named `protectedEnvironments` wait for `approve(runId, name, actor)`; `approve(runId)` releases a workflow gate. Status belongs to a head. | No identity verification or reviewer quorum. Board findings may be made after jobs finish; distinguish a successful physical job from a failed application verdict. Imported starting evidence is not a newly triggered execution. |

`aggregate` substitutes service means, fixes warm capacity and retains job
identities and DAGs. `job` is the reference: sample demand and schedule
individual jobs. `detailed` adds step traces, caches, artifacts and transfer.
All modes retain conditions, cancellation and capacity constraints. Draws
are keyed by seed, attempt and step; do not assume identical internal draws
after a policy changes the number of attempts. Match exogenous inputs.

Use `service.workflows[workflow][job]`, `service.jobs[job]`, `service.steps`
or `stepSeconds` in descending precedence after explicit step seconds.
Supply positive constants, `{samples:[...]}`, exponential or lognormal
means. Demand coefficients multiply `event.demand` size, complexity,
dependencies and tests plus changed-file count. Runner `speed`, `health`,
`coldStart` and `bandwidth` adjust service. `models[step]` can declare
permission, failure rate and outputs. `RepoTown.calibrateActions(rows)`
returns completed positive service samples, observed queue times and
separate censored/missing counts from REST-style timestamps. Stratify
histories before fitting. Completed-only samples can be selection biased;
this is not survival analysis or an estimate of GitHub's prices.

## Observation, replay and migration

Inspect `world.actions.inspect()` for the fidelity and pricing versions,
wait depth and age, started-job queue percentiles, completed service
percentiles, critical-path service, effective parallelism, allocation,
oldest wait, stranded capacity, cache efficiency and SLO misses. Utilization
is service / online runner-seconds; saturation is instantaneous occupancy.
`totals.cost` prices occupied seconds, `infrastructure` prices deployed
replica time, `billable` rounds consumption to the profile quantum and
`inference` is a separate quote. `wasted` measures cancelled job service,
not counterfactual lost productivity. Cost per success/merge divides total
runner and infrastructure spending by the respective observed count.

Follow `actions:lifecycle` (`phase`) or retained `events` (`type`) by
event, run and job key on the simulation host. Detailed lifecycle events
stay out of the bounded multiplayer event ring; players still receive
workflow notifications and the replicated repository state.
`world.workflowRuns` is a bounded completion journal for TownSignal and
OpenTelemetry; links identify upstream executions and retries. Application
episode and recovery ledgers retain their own identifiers. Do not count
board requests as additional runner jobs. `traceLimit` bounds lifecycle
history; checkpoint size still grows with retained attempts. Save snapshots
as trusted local JSON. Factory queues, budget, adoption deadlines and
random streams travel with the Actions state. This does not checkpoint
external services or rendered parcels in transit.

Existing definitions and `runnerSlots` need no conversion. A pre-kernel
board's occupied suite becomes one explicitly labeled `legacy:` remainder;
queued requests use the saved job projection. A portfolio without kernel
state replays its initial conditions and commands under the new rules, so
historic outcomes can change. Old standalone snapshots had no execution
clock; imported display states cannot recover missing elapsed work. Re-run
paired scenario arms rather than combining measurements across versions.
