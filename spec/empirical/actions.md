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
For **The Runner Commons**, open the same study's exercise or expand **Paired
policy experiment**. The [matched panel and results](actions-validation.md#the-runner-commons)
extend this worker without changing its default two-versus-four control.
For opt-in elastic pools, see [runner provisioning and The Monday Morning
Surge](runner-provisioning.md). Fleet decisions change physical supply;
the existing job scheduler still decides every grant.
For enterprise runner groups, budgets, chargeback and the three control
planes, see [enterprise capacity and The Enterprise
Commons](enterprise-capacity.md).

### Opt-in offline gh-cao workloads

`./repotown studies import-workload` converts offline JSONL into an ordinary
`actions-capacity` Study variant. It does not change the default workload,
NPC choices, player decisions or repository outcomes, port probability
models, or start a Go service. The CLI and MCP share the same importer.
Only `gh-cao-offline-workload` schema **1** and
`github-history-simulator` generator **"2"** are supported; they are checked
independently. The enterprise WASM demo is not this workload source.

Generate the export offline using gh-cao revision
`4a2f286e8fe306aa959054086a99cd3d52702c9a` and its
[pinned contract](https://github.com/githubnext/gh-cao/blob/4a2f286e8fe306aa959054086a99cd3d52702c9a/specs/simulator-workload-export.md).
In that checkout's `server` directory, use:

```json
{
  "name": "repotown-runner-preview",
  "repositories": 6,
  "seed": 42,
  "history": {"days": 1, "runs_per_day": 120, "as_of": "2026-12-29T20:00:00Z"}
}
```

```sh
go run ./cmd/cao-dashboard simulate-workload --scenario scenario.json --output workload.jsonl
```

The expected SHA-256 is
`d0dc79f4aab396f360d801358e1bce21745e0ca12c9e1a4929a4a521081c754b`.
In RepoTown, import the last 20 arrival waves, then plan and run:

```sh
./repotown studies import-workload /tmp/workload.jsonl \
  --id cao-preview \
  --source-revision 4a2f286e8fe306aa959054086a99cd3d52702c9a \
  --scenario /tmp/scenario.json \
  --from-time 2026-12-29T15:32:00Z --until-time 2026-12-29T19:32:00Z \
  --horizon-seconds 14400 --capacities 1,2,3,4,6,8 \
  --out /tmp/cao-preview.json
./repotown studies validate /tmp/cao-preview.json
./repotown studies plan /tmp/cao-preview.json
./repotown studies run /tmp/cao-preview.json --jobs 2
./repotown studies results RUN_ID
./repotown studies verify RUN_ID
```

MCP's `study_import_workload` accepts
`{id, sources: [{jsonl, sourceRevision, scenario?}], filters: {from?, until?, multiJobOnly?}, capacities?, horizonSeconds?, includeBaseline?}`.
It registers the variant locally and returns a compact study identifier for
`study_plan`, `study_run`, `study_results` and `study_compare`. It never reads
agent-supplied filesystem paths or resolves custom workers. The API's
`service.importWorkload(input)` instead returns `{spec}` without writing it.
The CLI can read multiple local JSONL files, one independently exported
scenario per seed. `--scenario` supplies the full scenario for a single
source; without it provenance explicitly records only the exported scenario
name, seed and as-of instant, not an invented scenario configuration.
Imports are bounded to 32 MiB of JSONL, 20,000 attempts, 100,000 jobs and
128 MiB of planned replay payloads across trials. Use a narrower arrival
window or fewer capacities for large paired-seed panels. Revision and full
scenario metadata are caller-supplied claims, not authenticated exporter
attestations; the digest identifies the exact input bytes.

**Selection and provenance.** The default selection is completed successes
with multiple jobs and a started agent. `from` is inclusive, `until` exclusive.
Each result's `replay` JSON includes the exact input-byte digest, source
revision, separate schema/generator versions, scenario, paired seed,
filters and every excluded attempt's identity, reason, status and usage.
The same payload is pinned in the run manifest's arm/trial configuration.
Setup failures, agent failures, cancelled-before-agent retries, skipped or
unfinished records, missing agent jobs and unsupported zero-service jobs
are explicitly excluded, never converted into successes. Cancelled retries
keep missing usage and zero costs; nullable usage on other records stays
distinct from zero. Source unknown fields are ignored.

**Scheduling and measurement.** One shared, initially empty runner pool uses
the selected capacity and `github` (oldest workflow) or `fifo` (oldest ready
job) policy, with a seven-day queue timeout. Sort arrivals by creation time,
then run ID; offer every tie before advancing the scheduler again. Preserve
`(repository, run_id, attempt)` and all dependency edges. In particular,
`conclusion` waits for both `safe_outputs` and `push_evals_state` when present.
Runner service is **only** `duration_ms / 1000`: never add source queue,
pickup or embedded inference time. The replay checks dependency order,
successful completion and service conservation, then counts exported AI
credits **once per attempt**, outside the runtime's per-job inference charge.
`knownCredits` and `missingCreditAttempts` identify incomplete cost totals;
`inference` is absent, not zero, when any credit value is unknown.

The catalog dashboard shows unavailable measurements as not observed. Synthetic
trials do not report replay timing, runner service or credit coverage; offline
trials do not report synthetic cancellations, wasted time, cost, utilization
or violations. When offline credits are incomplete, only the total `inference`
observation is unavailable; the known subtotal and missing attempt count remain.

`backlog` counts both running and queued workflows at `horizonSeconds`, not
future arrivals. Then drain all selected arrivals. Report **both** `p95`
(job `startedAt - eligibleAt`, seconds) and `workflowElapsed`
(workflow `endedAt - createdAt`, seconds). Both use nearest rank over their
full selected populations, including zero waits and completions after the
cutoff. `agentStartDelay` is the P95 of agent start minus workflow creation;
the per-attempt ledger keeps workflow start and agent start separate.
`runnerSeconds` is conserved physical service; `inference` is AI credits,
not requests. No simulated credit causes an external inference call.
An imported trial uses one worker step to replay the whole workload;
the template's fixed-step `dt` is not its observation cutoff. Use the
pinned `horizonSeconds` in the workload and replay ledger for that cutoff.

**Compatibility check, not an accuracy claim.** The independently generated
pinned export is not bundled. To check the issue's 58-workflow/419-job,
12-configuration comparison, including the published rounded P95s, 10.68
runner-hours and 208.36 credits, supply it explicitly:

```sh
REPOTOWN_CAO_WORKLOAD=/tmp/workload.jsonl node --test test/offline-workload.test.mjs
```

Without that file, the pinned-export test is reported as skipped; synthetic
contract, scheduler, service, credit and paired-seed tests still run.

For convergence, independently export several scenarios with distinct seeds,
hold every other scenario parameter fixed, import them together, and inspect
paired policy-difference bootstrap intervals using
`./repotown studies compare RUN_ID --arm-a "Chains / github / 2" --arm-b "Chains / fifo / 2"`.
Inspect both latency metrics and cutoff backlog; do not treat shorter job
waits as proof of shorter workflows. Predeclare sample sizes and a meaningful
interval-width target, inspect nested seed panels, and reserve independent
seeds for confirmation rather than stopping at the first favorable interval.

`--include-baseline` adds explicitly labeled agent-job-only arms with the
same arrivals and attempt costs, but only the exported agent service and no
setup, evaluation or safe-output jobs. Their service is deliberately not the
chain's total service. This is a comparator, not a reconstruction of current
gameplay. No held-out real Actions data is supplied here. Before claiming
better accuracy, freeze both models and compare them separately on held-out
real waits, workflow elapsed time, agent starts and costs, documenting missing
or censored observations and uncertainty. This importer does not establish
real-world accuracy, faster statistical convergence or a recommended fleet.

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

`runnerSlots` and Actions pool capacity are distinct controls. `runnerSlots`
selects/configures the board's pooled model and remains 4 by default when
Actions is configured; Actions owns physical runner allocation. The board
submits its checks to that Actions runtime, so a pool with capacity 0 leaves
jobs waiting for physical capacity rather than granting them from the board's
`runnerSlots`. This is not a second physical pool. Automatically synchronizing
the values is unsafe: zero is valid for Actions but invalid for `runnerSlots`,
and suppressing the board's pooled mode would bypass its normal Actions-backed
check path. The board-side slot value can also inform policy heuristics, so a
future attempt to align those estimates with a zero-sized fleet needs an
explicitly defined policy rather than changing the physical-capacity owner.

`test/actions-host-differential.test.mjs` compares the direct Actions Capacity
workload with its Node Studies worker at four matching half-hour cutoffs, two
seeds and two capacities. It compares public workload states and the final
clock, not private scheduler events or browser execution.

## Design concepts

An automation sees only its trigger, inputs, dependencies and resources.
The scheduler can see eligible attempts, pool state, accumulated grants and
configured access. It does not know future arrivals or test results. A shorter
queue can increase wasted service by starting work that will be superseded.
Higher throughput can create additional push and downstream builds. A flat
or increasing backlog with extra Linux capacity counts against the hypothesis
that this is the binding constraint; inspect GPU waits and admission first.

### ODD+D: who gets the next runner?

The decision maker is the existing dispatch loop, not a second scheduler.
It orders waiting attempts, then scans for an idle compatible runner. A
blocked job does not block unrelated labels. [GitHub's self-hosted runner
rules](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)
motivate online matching, assignment expiry and requeue. **None of the
ranking, reservation or borrowing rules below describes a GitHub guarantee.**
The default remains `github`, with no aging, loans or protected slots.
Changing priority never preempts a grant. Existing explicit cancellation,
timeouts, outages and organization service budgets still apply.

The dispatcher sees past and current occupancy (including acknowledgement
and cleanup), not sampled durations, future failures, incidents, arrivals
or downstream value. It recomputes order at dispatch; simultaneous grants
break equal resource shares by cumulative grants then eligibility time.
History starts empty and does not decay. There is no learned forecast.

| Experimental control | Decision and rationale |
| --- | --- |
| `fair`, `weighted` | Equalize grant counts, optionally divided by positive `weights[repository]` (default 1). A long session counts the same as a lint run. |
| `service`, `weighted-service` | Rank least cumulative occupied seconds first, raw or divided by entitlement. A cancelled job does not refund runner time. |
| `dominant` | Rank the smallest maximum of cumulative CPU-, memory- and GPU-seconds divided by corresponding online supply-seconds, then divided by entitlement. Omit dimensions without supply; fall back to normalized occupancy if none are declared. Whole-runner, historical analogue of [Ghodsi et al.](https://www.usenix.org/conference/nsdi11/dominant-resource-fairness-fair-allocation-multiple-resource-types), not a divisible-resource DRF guarantee. |
| `pools[].reserve` | Prefer ordinary pools. Leave this many idle slots for jobs without a compatible non-reservation pool of positive maximum size, even when ordinary runners are busy or down. This is not the `reserved` repository ACL. |
| `backfillSeconds` | Borrow a protected idle slot only without a waiting specialist and if acknowledgement + enforced job timeout + cleanup fits the bound. No prediction or eviction. This trades delay against idle capacity in the spirit of [delay scheduling](https://doi.org/10.1145/1755913.1755940), not a reproduction of that algorithm. |
| `ageSeconds` | At the threshold, oldest eligible first outranks fresh priority and service claims. With one continuously available compatible slot, no admission barriers, finite service bounded by B including cleanup, and n older or tied jobs ahead, start within (n + 1) B after promotion, provided the queue deadline permits. No unconditional bound during outages, repeated failed acknowledgements, quotas, reservations or absent matching capacity. |

All policies retain label, group, hardware, enterprise, organization,
repository, emergency, hosted-limit and quota checks. Weights change
ordering, not access. Reservations and aging compose with the chosen rank.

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
Provisioning estimates and execution resolve this precedence through the same
operation; estimates use means while execution follows its selected fidelity.
Supply positive constants, `{samples:[...]}`, exponential or lognormal
means. Demand coefficients multiply `event.demand` size, complexity,
dependencies and tests plus changed-file count. Runner `speed`, `health`,
`coldStart` and `bandwidth` adjust service. `models[step]` can declare
permission, failure rate and outputs. `RepoTown.calibrateActions(rows)`
returns completed positive service samples, observed queue times and
separate censored/missing counts from REST-style timestamps. Stratify
histories before fitting. Completed-only samples can be selection biased;
this is not survival analysis or an estimate of GitHub's prices.
For job-attempt exports and authorized UAS/CAO records, follow the
[offline adapter and blocked validation protocol](runner-commons-calibration.md).
REST creation-to-start is **observed queue time**, not proof of when a job
became eligible. The experiments below use no organization data.

### Runner Commons: offered work and delivery

Set `commons: true` on the [capacity worker](../../public/cracktro/studies/actions-capacity.js).
The [panel](../../scripts/actions-capacity.mjs) starts with six repositories,
two four-CPU Linux runners and one eight-CPU GPU runner also accepting Linux
jobs. `shared: false` removes that overlap. `gpu`, `capacity`, `burst`,
`reserve` and optional `outages` vary supply; the incident disables Linux
for 480 s at a seeded time between minutes 20 and 50. Elastic runners take
60 s to provision and cool down after 90 s. The original two-hour cutoff
and half-hour observations apply; no arm drains its backlog.

Exponential arrivals average 36 per half hour. Each chooses a repository
uniformly. Every fifth arrival is a human dispatch superseding the same
repository's previous preview. Other arrivals are independent PRs: the
repository index cycles through CPU build plus `parallel` test shards,
maintenance, GPU verification and maintenance. At `studio/r0` an additional
issue event links an agent run to the triggering CI run. Its `amplification`
matrix rows are child sessions with per-run `agentLimit` parallelism and
independent retry histories. They consume capacity and three inference units
per start, not additional deliveries. At minute 15 every hour each repository
fires `scheduled` simultaneous sweep rows. This is a synthetic workload,
not execution of user code or a claim that GitHub creates those children.

At `mix: 1` mean service multipliers are .25 (maintenance), .5 (interactive),
2 (CPU build), 1 (shard), 4 (GPU), 9 (session) and .4 (sweep). `mix: 0`
equalizes means. Lognormal steps use `service` (35 s) and `sigma` (.7).
Short jobs have a one-minute timeout. Default failure probability is .06;
one configured retry follows after 15 s. `cancelRate` (.08) schedules a
withdrawal 10–129 s after the offer. Supersession and cleanup (5 s) are
separate. Retries happen only on failure under the configured policy.

Arrival, offer and outage streams are independent of dispatch. Each offer
fixes quality, value and withdrawal before observing success. `sampleKey`
uses repository, workflow and offered SHA or cron time; step draws also
include run attempt, job ID, matrix, job attempt and step. Thus an extra
retry cannot renumber another job's latent demand or failure. Realized
retries, cancellations and failures due to outages can legitimately differ.

**Downstream decisions.** In the reduced study only, one reviewer takes
green PRs in finish order (45–119 s). Findings (15%) count as open rework,
not automatic repairs. Accepted heads enter one serial integration lane
(60–149 s). Only completed integrations earn one merge and 1–9 value units.
Each carries 30 minutes of debt with probability .25 and an incident with
probability .06. These independent offer-level marks are not a production
model. Review load counts consumed seconds; queue counts include in-service
items. Throughput is merges per simulated hour. The observer never writes
to a town, and neither lane feeds back into CI. Use `mixedTown` for a live
playbook and merge-queue check instead.

## Revision checks and mixed providers

A check is evidence about a revision, not a write to the PR's merge
verdict. The [observation store](../../src/engine/checks.js) partitions
receipts by repository, subject (`commit`, `pull_request`, `merge_group`)
and target ID. Matching also requires the exact head and optional tested
`mergeSha`. Supply a new `work.head` on each push and a new `mergeSha`
when the speculative tree changes. Without a Git identity, a standalone
pull uses its branch, base, size, health and modeled files as a synthetic
revision. Each speculative queue group has its own serial and checks;
rebuilding a prefix cannot reuse the previous group's passes.

The logical key is provider, publishing `app`, context, workflow or
pipeline, job, matrix leg (including reusable caller) and trigger.
An observation ID additionally pins the target revision, execution,
run attempt and job attempt. Publish complete snapshots: `queued`,
`in_progress`, then `completed`, with simulation seconds `requestedAt`,
`startedAt` and `completedAt` as applicable. A terminal snapshot can
arrive first. Duplicates and regressions are ignored; contradictory
updates at the same stage are errors. Request time, provider sequence,
attempts and stable identifiers break ties, never arrival order. An old
head's late success is historical even if it finished last.

Repository `requiredChecks` and default `branch.requiredChecks` are
additive. For example:

```js
const policy = {
  requiredChecks: [
    { context: "build", provider: "github-actions" },
    { context: "unit", provider: "github-actions" },
  ],
  branch: { requiredChecks: [{ context: "integration-tests", provider: "azure-pipelines" }] },
};
```

Every matching current leg must pass. Omit `provider` or `app` to accept
all matching publishers on that dimension. A missing or filtered check
blocks, as does pending work. `success`, `neutral`, `skipped` and a
tolerated failure pass ordinary policy. Other failures, `cancelled`,
`timed_out`, `action_required` and `stale` block a required context.
Manual dispatch does not supply automatic evidence. An explicit empty
list imposes no requirements. Without explicit rules, `requireCI` still
governs the aggregate, including imported towns. `pull.checks` reports
health, not permission: an optional failure can coexist with an approved,
mergeable PR. `checksAllowMerge` evaluates CI; review, conflicts and queue
membership remain separate. Strict evaluation requires actual execution
and success. SOC2 named job evidence uses only known Actions jobs for the
merged head, not a green aggregate or another publisher's namesake.

On a synthetic world, register providers **before** the triggering edit.
Registration does not replay old events or backfill imported PRs.

```js
import { azurePipelines } from "../../src/engine/check-providers.js";

world.checks.register({ ...azurePipelines, triggers: ["pull_request", "merge_group"],
  queue: 120, duration: 60, delay: 10, reliability: .95, loss: .01,
  cancelSuperseded: true, capacity: "hosted", cost: 2 });
world.checks.register({ provider: "external", context: "quality", paths: ["src/**"] });
```

The [scheduler](../../src/engine/check-providers.js) accepts subject or
activity triggers (`ready_for_review` needs explicit opt-in), path globs,
fixed queue, execution and reporting delays in seconds, and seeded success
and terminal-message loss probabilities. A lost report remains pending.
`cancel(execution)` acts only before execution ends. Capacity is a reference,
not a second runner pool. The Azure fixture does not interpret pipelines.
Independent producers can instead `publish` a snapshot, spreading
`world.checks.target(id)` captured **at request time**, adding `provider`,
`context`, `execution`, status, timestamps, conclusion and optional `cause`
and `evidence`. The Actions publisher is reserved. Neither registration
nor reporting spends Actions capacity or AI credits.

`world.checks.observations(idOrTarget)` includes history. `decision(id,
{ strict: true })` selects strict evidence; omit the options for the merge
decision. `metrics(id)` reports current-revision queue and execution
seconds by provider, missing and stale counts, optional and blocking
failures, retained attempts per live leg, and cost per validated revision.
Costs sum observed job charges and external quotes, not another debit.
The critical provider is the missing provider or the last required report.
Waiting time includes unmet explicit requirements; blocked time counts only
open, otherwise ready pulls. `provenance(id)` links the revision, executions,
checks, decision and eventual merge, including group checks at promotion.
`investigate(id, policy)` exposes the investigation desk and its telemetry
export. The host emits `check:observed` and `check:decision`; replicas get
current receipts on pull rows rather than every transition in the event ring.

Checkpoints include outstanding deliveries, wait clocks, promotion evidence
and observations. The store retains current legs and up to 64 superseded
attempts per subject, with a shared window of 32 retired groups and commits.
Excessive fan-out is rejected rather than silently evicting active checks.
These limits do not truncate the kernel's own execution journal.

Run `npm run study -- spec/empirical/heterogeneous-ci.json --jobs 1`.
Seed 2 runs eight one-minute steps. Actions passes while Azure queues,
quality fails, then Azure fails. After a push, a delayed successful rerun
of the old revision cannot unblock the new one. Both required providers
then pass on `next`: `health` is `failure` but `mergeable` is `true`.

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

`inspect().resources` is the attempt ledger. `repositories`, `workflows`
(workflow IDs across repositories), `actors` and `classes` (event
`workflowClass`, default workflow ID) are alternative groupings, not
additive. Every grant retains a pool slice, including an expired assignment
before a requeue. `pools` reports grants, online seconds, occupied seconds,
utilization and full hardware-unit seconds, not measured instruction use.
Occupied = assigned + execution + cleanup. Online excludes provisioning
and outages. The original top-level utilization and cost price **service**
only; the Commons reports occupied / online. `resources.wasted` is the
union of cancelled/cleaning occupancy and lost acknowledgements.
`cancelledExecution` excludes cleanup; `failedOccupied` and `retryOccupied`
are separate, potentially overlapping diagnostics, not extra charges.

Each interval records exactly one non-executing phase per unfinished job:
run approval, concurrency or deferred delivery first; otherwise dependencies,
environment approval, job concurrency, parallelism, reusable call, retry,
quota, capacity, provisioning or assigned. A gate covering a matrix accrues
one job-second per row per second. `waiting` sums those phases through the
cutoff. `eligibleWait` measures eligibility to first start, withdrawal,
expiry or cutoff. It includes provisioning and acknowledgement but never
pre-eligibility gates. `latency` percentiles include starters only. Commons
`violations` counts delays over 300 s; `starvation` counts delays of at
least 900 s, including unfinished attempts. These are service targets, not
proofs of permanent starvation.

[Jain's index](https://arxiv.org/abs/cs/9809099) is the square of the sum
of occupied seconds per entitlement divided by the number of submitting
repositories times the sum of squared normalized values. Include zero-service
submitters. The runtime returns null without positive service. Compare the
analogous `grantJain` in the study. `worstRepository` minimizes normalized
seconds; `worstClass` minimizes the fraction of eligible attempts started,
excluding classes with no eligible attempt. Neither statistic adjusts for
offered demand. Inspect the per-trial `allocation` before inferring exclusion.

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
