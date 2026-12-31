# One workforce, many towns

Open `/portfolio.html` after `npm run build` and `npm start`. This is a local
synthetic game, not a connection to an actual organization. The player owns
staffing, escalation, rules and capacity. **Step** twice, then once more: Sam
leaves the platform contract to reconstruct infrastructure context. Follow
the incident through **Activity**, then inspect **Runners & credits**.
Select an island or use Q/E and G. Use **Assign**, a developer portal or
**Staffing** for manual work selection. **Restart** resets all interventions.

## Reproduce or change a run

For the opt-in [enterprise extension](empirical/enterprise.md), start
with `RepoTown.enterprisePortfolio(42, true)` or open **Explore enterprise**.
The `enterprise` object adds management policies, houses, cost centers and
contracts to this same coordinator. `actors[].profile` and `work[].activity`
describe hybrid work; no additional island clock or GitHub grant is implied.

The input to `RepoTown.createPortfolio` is plain JSON. `game.portfolio`
accepts the same object on an authoritative `createWorld` or `createServer`;
it is independent of `game.simulation.organization`. One portfolio slot
elapses every `framesPerSlot` host steps (default 75). The host publishes
aggregate observations to watching clients; clients do not allocate time.
Do not run a second copy on each island. The organization page instead
advances a single headless coordinator explicitly, projecting its state into
the existing island viewers. Their ambient movement, camera, selected
repository and rendering budget are not inputs to the scheduler.

`transactions()` projects the scheduler journal at one cutoff. A CI slot is
one runner-hour; native Actions converts elapsed seconds instead. Optional
runner pricing values service in the Workshop. Fiscal portfolios pay by cost
center and period: hourly allocations are labor value, not a second payroll.
The restored center retains unpaid commitments and contract revenue. Compare
successive cutoff totals by difference, never by summing the snapshots.

`run(slots)` skips idle operational intervals up to intake, a possible
return to duty or the requested cutoff. It advances runner capacity and
waiting counters without dispatching empty hours. Active CI, eligible
merges, emergency service, recovery obligations, native towns and enterprise
management retain hourly stepping. This is not a shortcut through background
processes in the enterprise weekend demo.

An authenticated transport can grant a named action to one endpoint:
`server.serve(port, {clientId: "manager", portfolioActions: {expedite:
{by:"devon", org:"harbor", kind:"work", id:"cache", patch:{priority:9}}}})`.
After `client.ready`, `await client.portfolioAction("expedite")` requests
that exact command. The server checks the observed event count and current
owner authority; clients cannot supply patches or impersonate an owner.
Wait for the next Watch update before issuing another action.

```json
{
  "seed": 7,
  "organizations": [{"id":"studio","members":["lee","kim"],"owners":["lee"],"runners":1,"credits":15}],
  "actors": [{"id":"lee"},{"id":"kim","strategy":"deadline"}],
  "teams": [{"id":"core","org":"studio","members":["kim"],"grants":{"lib":"write","app":"write"}}],
  "repositories": [{"id":"lib","org":"studio"},{"id":"app","org":"studio","approvals":1}],
  "work": [
    {"id":"api","repo":"lib","actor":"kim","effort":2,"ci":1},
    {"id":"client","repo":"app","actor":"kim","effort":1,"ci":2,"reviewers":["lee"],"needs":["api"],"deploy":1}
  ],
  "objectives": [{"id":"launch","needs":["client"],"value":10}]
}
```

Use unique string IDs across all collections. Repositories without `org`
own their resource pool. Use direct grants for outside collaborators;
membership is not a proxy for permission or knowledge. See the
[governance contract](portfolio-governance.md), [generator and import
format](portfolio-generator.md) and [research review](empirical/portfolio-literature.md).

```js
import town from "./src/engine/index.js";
const sim = town.createPortfolio(town.migrationPortfolio());
sim.run(3);
sim.command({ by: "devon", org: "harbor", kind: "work", id: "cache", patch: { priority: 9 } });
const checkpoint = JSON.parse(JSON.stringify(sim.snapshot()));
const resumed = town.restorePortfolio(checkpoint);
const independent = town.replayPortfolio(checkpoint);
resumed.run(30);
independent.run(30);
console.log(town.portfolioMetrics(resumed.snapshot()));
```

Checkpoints are trusted local state, not authenticated saves. Store the
complete JSON, including pending arrival buckets, revision counters, active
order, clock, commands, event log and `actions` runtime. `restorePortfolio` resumes the stored
state; `replayPortfolio` reconstructs it from initial conditions and ordered
interventions. Checkpoints predating `actions` use command replay on
restore, so old outcomes can change under the new scheduling rules.
`run(n, signal)` checks cancellation between slots and accepts
0–100,000 slots per call. Use small batches in workers to yield to messages.

## Friday to Monday

Open `/portfolio.html?weekend` and choose **Run to Monday**. This executes
all 65 hourly slots without rendering intermediate frames. Inspect reviews,
runners, customer requests and recovery owed, then choose a different
automation policy and **Restart with schedule**. Headless equivalent:

```js
import town from "./src/engine/index.js";
const sim = town.createPortfolio(town.weekendPortfolio(42));
sim.run(65);
console.log(sim.report(), sim.snapshot().work);
```

Pass `{mode: "window"}`, `{mode: "outside"}` or `{mode: "review-capacity"}`
as the second argument to `weekendPortfolio` for the same intake and CI
inputs. The synthetic enterprise starts Friday at 16:00 UTC. Three apps
share a runner and request reviews from Sam and Bea. Every eight hours
each app receives one task; the seeded file fixtures have a 15% chance
of failing tests. Customer discovery requests arrive two hours after each
batch. An operational incident arrives Sunday at 23:00 UTC. Sam is primary
and Bea is backup. Each off-shift response hour earns one hour of rest.
These are illustrative inputs, not estimates. The scenario uses portfolio
work items and an incident ticket, not native Git merge groups, production
telemetry or a calibrated multi-week experiment.

## Mechanisms and units

- **Scheduling.** Admit `at` arrivals, offer dependency-ready work, allocate
  one service slot per available identity in ID order, serve queued CI,
  finish eligible merges/deployments, then expose completion to successors
  next slot. Stable ties use priority and work ID. Array order breaks ties
  at intake and deployment. Incidents outrank protected `focus` periods.
  `calendar` repeats booleans; omitted means available every slot. `day`
  is a reporting/rotation interval, not extra capacity. `effort`, `ci`,
  `deploy`, `switchCost` and `handoffCost` are integer slots. Define a
  `transferFrom` task for knowledge work: it requires prior practice and
  read access there, plus time and write access at the destination.
- **Shared work calendars.** Set an actor's `workCalendar` to a
  [resident calendar](../skills/repotown/references/playbooks.md), and
  optionally set a portfolio `startSecond` or UTC `startDate`. These
  activate calendar-aware hourly slots across native and non-native work.
  A routine slot requires the entire hour to be available; shorter shift
  fragments cannot supply an operational slot. The actor-level calendar
  replaces native town calendars for that actor, while the existing boolean
  `calendar` is an additional constraint. Configured incident `onCall`
  rotations may serve their selected responder outside routine hours, but
  still honor the boolean `calendar` and explicit absences. If the primary
  is unavailable or lacks write access, `secondaryOnCall` can name a backup
  team using the same rotation interval. Without coverage the work waits.
  Each off-shift service slot earns the responding actor `compensatoryHours`
  (default zero) of future rest, taken only during otherwise available full
  working slots. A new emergency can interrupt rest without consuming it.
  `portfolioMetrics().workforce` reports `afterHours`, `compensatoryDue`
  and `compensatoryTaken` for responders who worked outside their shifts.
  Agents and apps cannot use a human `workCalendar`.
- **Staffing calendar.** In the weekend scenario or a Monday study replay,
  select this layer and optionally a team. `RepoTown.portfolioStaffing(snapshot, members)`
  counts each employed human once. The next 168 hourly slots start now;
  columns split at UTC midnight and each row shows the resident's local
  weekday and time. Coverage requires a complete rostered, non-absent
  hour after known disruptions and outstanding recovery. It does not
  forecast new incidents, onboarding, permissions, meetings or assignments.
  **Run to coverage** advances the whole portfolio to the next projected
  staffed slot, so new demands can change actual staffing. Historical
  `scheduled` and `available` hours integrate the resident calendar since
  scenario start, before and after absences respectively, including partial
  hours and without deducting competing work, roster gates or recovery.
- **Release windows.** Set a repository's `releaseCalendar` to a recurring
  calendar with `shifts` for release trains and `absences` or `holidays`
  for freezes. Each `deploy` slot requires a full open hour. Closed slots
  increment `releaseWait` without consuming deployment capacity, discarding
  partial progress or repeating approvals. This does not gate intake, CI,
  reviews or work with no deployment. Like automation, this calendar is
  independent of workforce closures. Set `emergencyRelease: true` on the
  repository to exempt work marked `incident` from this release window.
  This bypasses only the window: work, approvals, permissions and deployment
  capacity still apply. Alternatively set `releaseRiskThreshold` from 0 to 1:
  items with an explicitly declared `releaseRisk` at or below the threshold
  bypass the window. An unclassified item remains restricted; these inputs
  are scenario decisions, not a measured or inferred risk. Both exemptions
  are off by default. A deployment outside the window records which exemption
  applied. Research replay
  records closed deployment slots as causal `release-wait` intervals in
  portfolio hours; unfinished waits are included through the snapshot cutoff.
  For a shared research trace, `portfolioObserver` accepts a provenance log,
  an integer time `scale` and `offset`, and a `causes(work, event)` callback
  for explicitly observed intake causes. The host must interleave its other
  events in timestamp order and use the same units; the observer does not
  infer cross-system causation.
- **Production operators.** A repository may explicitly set
  `deploymentOperators` to an ordered, nonempty list of human actor IDs.
  Each deployment hour then requires a currently authorized, available
  operator as well as an open release window and a runner. Operators share
  their normal calendars, recovery, allocations, payroll and competing work;
  switching repositories can require a reconstruction hour. An operator's
  attempted deployment consumes an hour even if no runner is granted.
  Emergency exemptions do not bypass the operator. Research replay records
  operator waits as `missing-authority`, `unstaffed`, `contention` or
  `handoff`; an absent setting preserves unattended deployment.
  `portfolio.activeWork()` returns detached `id`, `repo`, `phase` and
  remaining `deploy` fields for active, non-failed items without copying
  the full event journal. `portfolio.humanLabor()` returns detached aggregate
  human effort, after-hours work, interruptions, recovery, lost time and
  fatigue counters without copying the journal or counting apps and agents.
  For incident work the observer also aggregates `dispatch-wait` intervals
  for ready writers and required reviewers. The stage distinguishes work
  from review. No eligible writer or reviewer is `missing-authority`;
  a closed roster or compensatory rest is `unstaffed`; not obtaining service
  while eligible and staffed is `contention`. These are observer records,
  not scheduling commands or extra simulated work.
- **Automation windows.** Apps and agents run continuously by default.
  `automationSchedule: {mode: "window"}` limits service to complete hours
  inside the default Monday–Friday 09:00–17:00 UTC calendar. `"outside"`
  requires zero overlap instead. Supply `calendar` inside either policy for
  local offsets, absences or custom maintenance windows, for example
  `{mode: "window", calendar: {shifts: [{day: 5, start: 0, end: 1440},
  {day: 6, start: 0, end: 1440}]}}` for weekends. `"review-capacity"`
  instead requires at least one requested human reviewer with approval
  access and a full available hour, excluding enterprise onboarding and
  management reservations at dispatch. This is a staffing signal, not
  a reservation, an approval or a prediction of the reviewer's choice.
  An automation schedule activates the shared hourly clock. It gates
  portfolio service and native agent leases, not intake, CI or deployment.
  Existing boolean calendars, permissions, credits and concurrency still apply.
- If a native town configures a calendar or clock, the shared calendar
  policy also applies to the portfolio. Unconfigured human actors use the
  default workweek. Native towns must share the same starting instant;
  conflicting effective calendars for the same resident are rejected unless
  an actor-level `workCalendar` resolves them. Absent portfolio start
  settings, the first explicit native start is used, or Monday 09:00 if none
  is configured. This does not yet synchronize meetings or native context
  across repositories.
- **Staffing.** `actor` and `candidates` are eligible writers, `reviewers`
  are explicit requests. Strategies: `priority`, `deadline`, `expertise`,
  `demand`, `round-robin`, `rotation`, `fixed`, `dedicated`. The last two
  require positive `allocation` weights except during emergencies; fixed
  favors the highest weight per next slot, not an inflexible quota.
  Rotation uses allocation key order. A contributor's local practice
  affects reconstruction through the flow model. `fatigue` records
  consecutive busy slots, not a calibrated productivity multiplier.
  `team` replaces the writer list with live nested membership. `reviewTeam`
  augments reviewers. On incidents, `onCall` rotates one team member per
  day in ID order. All offers still need repository access. An actor's
  optional TownByte `playbook` can decline or rank offers. `reputation`
  ranks work by local delivery evidence; it never grants permissions.
- **Communication.** Set `community` to the town organization settings
  (or `{}` for defaults). A `channels` entry names `id`, `org`,
  `repositories`, human `members` or `teams` and explicitly allowed
  `agents`. Successful work with `publish:"contracts"` records a document.
  On productive work or review, `read:{channel:"contracts",repo:"platform"}`
  retrieves matching domain and component evidence only with current
  channel and repository access at both ends. Retrieval uses decaying
  playbook memory, not raw prompts. `mentoring:true` marks a review as
  mentoring in the relationship model. Each participant spends real work
  or review time. Motivation responds to delay and outcomes but does not
  automatically change a contributor's calendar.
- **Pools.** The Actions runtime owns job dependencies, execution and
  runner grants. `runners` plus `burst` limit service; per-repo `reserved`
  and pool `emergency` slots are isolated. Running jobs precede new ones,
  then incidents, priority, eligibility time, rotation away from the last
  served repo and stable submission order. These are portfolio policy choices,
  not GitHub ordering guarantees. `quota` caps lifetime runner-slots, `agents` and
  `deployments` limit concurrent service. Human `wage` consumes `payroll`
  per slot, including recovery. AI credits are separate and billed once
  on first productive service. Quota exhaustion leaves work pending.
- **Runner-backed work.** Installed `work.workflow` service, enterprise
  delegated agent work and post-approval `deploy` service compete with CI
  for the same runners. The staffing and release policies admit one hour
  at a time. A queued hour keeps its place while the same actor or release
  is eligible; withdrawal cancels the request, not earlier progress.
  Waiting for a runner does not spend a new credit or deploy the change.
  Direct app staffing without a workflow, reviewer time, context switches
  and enterprise planning or verification are not Actions jobs.
- **Policies and rollout.** An owner issues `command({by,org,kind,id,patch})`
  for `organization`, `team`, `repository`, `actor`, `work`, `channel` or `workflow`.
  A new ID creates a team, repository, hire, intake item, channel or workflow.
  An optional `transition` on team or actor commands blocks service for
  that many elapsed slots for affected staff (old and new team roster).
  Overlapping transitions extend the existing disruption.
  Change team grants, `archived`, `employed`, staffing or future work at
  a slot boundary. Archiving cancels active operational checks; an owner
  must explicitly retry after unarchiving. A `work.workflow` references `{id,org,actor,at,effort,
  repositories,suspended}` in `workflows`. The cohort defaults to the org.
  Widen it progressively or suspend at intake. The installed actor still
  needs write permission. Existing AW run sampling uses seed, task and
  retry revision. `failure:true` models a faulty shared template. Red work
  stays red. `kind:"retry"` or `"rollback"` with no patch explicitly
  resubmits failed or completed work and invalidates descendants, including
  delivered objectives. Already consumed resources are never refunded.
- **Repository-local assets.** An opt-in `workflow.asset` declares a human
  `owner`, `kind` (`actions`, `action`, `script`, `bot`, `tool`, `agentic` or
  `shared`), optional `actions` and an `aw` for agentic work. Scope it to
  one repository and an app or agent actor. Registration alone does not
  enable service. Submit work with `workflowChange: {id, operation: "publish"}`,
  `path: ".github/workflows/<id>.yml"`, the default branch, CI and reviewers.
  The branch's rules and code owners still apply. `workflow-push` records
  the resulting head, path, operation and reviewers. `remove` can name a
  `destination` for a two-file consolidation. The checkpoint retains
  `workflowFiles` and per-day inference usage. Unmanaged workflows keep the
  original rollout convention. See [The Automation Tax](empirical/automation-economics.md).
- **Decisions.** Call `await town.portfolioManager({by,org}).decide(sim)`
  between batches to opt into escalation. Retain the manager for the run.
  It can request another eligible reviewer or raise a waiting priority.
  An ordered `responses` list adds one-shot owner choices before escalation.
  For example, `{repo:"platform",phase:"queued",minimum:3,change:{kind:
  "repository",id:"platform",patch:{reserved:1}}}` proposes reserving one
  runner after three arrived platform requests queue. Only an accepted
  command consumes the response. Manager state is external to the clock.
  An optional `upstream` limits a response to arrived tasks with an
  observed dependency on that repository in the same organization. Use
  it to change a roster in response to a new technical dependency.
  A host-supplied `provider` with `input`, `output`, `pricing` and async
  `choose({evidence,choices})` can return `{index,usage}` under the existing
  cognition `limits`. Only the owner-scoped arrived work is shown. Replay
  uses accepted commands, not fresh inference. No provider runs by default.
- **Coordination.** `needs` expresses contracts, parent capabilities,
  integration tests or a release train. `speculative` allows early work
  but cannot bypass activation dependencies. Use a final consumer item,
  not just an upstream PR, as the objective gate. Independent completions
  are never one distributed merge. Model maintenance and incidents as
  actual work, not an exogenous adjustment to delivery scores.

## Native detailed towns

Use `town` on a detailed repository to run a persistent, headless RepoTown
world instead of counting down an effort estimate. This example runs an
author and reviewer through the native coding, repair and review playbooks.

```json
{
  "seed": 42,
  "organizations": [{"id":"studio","members":["ada","bob"],"owners":["ada"],"baseRole":"write","runners":1}],
  "actors": [{"id":"ada"},{"id":"bob"}],
  "repositories": [
    {"id":"lib","org":"studio","fidelity":"detailed","reserved":1,"approvals":1,
     "town":{"residents":["ada","bob"],"simulation":{"mergeQueue":{"autoEnter":true},"flakePercent":0,"conflictPercent":0,"meetings":[]}}},
    {"id":"app","org":"studio"}
  ],
  "work": [
    {"id":"interface","repo":"lib","actor":"ada","reviewers":["bob"],"effort":1},
    {"id":"consumer","repo":"app","actor":"bob","needs":["interface"],"effort":2}
  ],
  "objectives": [{"id":"release","needs":["consumer"],"value":10}]
}
```

Each non-archived board advances one calendar hour per slot (25 frames).
Use `day:24` for calendar-day reporting. The native workweek and the
actor's repeating availability must both permit work. Only a resident
who wins the global slot can work on that board. Native `effort` is an
offer estimate, not an automatic completion timer. A board admits one
ready issue at a time, with a fixed sponsor and explicit human reviewers.
In enterprise mode the sponsor can either author the change or delegate
it to Copilot. The latter needs a separate global agent lease; neither
the agent nor its sponsor can supply an independent review. Use the other
fidelity modes for candidate pools or delegated workflows.
The native board runs its own build/test workflow and optionally the
merge queue. Both require current portfolio permission at landing. Missing
checks, a failed build without repair or insufficient approvals can stall
delivery. The operational consumer waits for the actual upstream merge.
With the example above the interface finishes at slot 75 and the consumer
at 79. Set `flakePercent:25` to observe a failed merge group on this seed.
After eviction an owner can explicitly try the current head again with
`sim.command({by:"ada",org:"studio",kind:"enqueue",id:"interface"})`.
No failure is cleared by the coordinator.

One reserved organization runner belongs to each native board. It cannot
also serve other towns. The board runs the Actions kernel on its own
seconds clock, outside the coordinator's shared lanes. A slot with any
native runner service counts once in the pool; the `ci` event records
`kind:"native"`, the reservation and native `seconds`. The board's own
runtime under `snapshot().towns[].playbooks.work.actions` uses seconds,
not additional pool slots. A portfolio deployment after a native merge
requires capacity outside the board's reserved slot.
Pools with lifetime compute quotas cannot host these boards. Native
checkpoints include the repository data, lot positions, playbook jobs,
blocked residents and Git history. The portfolio does not start a separate
production traffic process in each board.

## Changing component placement

An optional top-level `architecture` is a version-1 [software graph](../skills/repotown/references/architecture-view.md)
for operational, aggregate or non-native detailed work. Set `repo` on
every component; `unit` is the deployment boundary, not its repository.
Use `work[].operations`, a matching `architecture.changes[].target` or
`component` for an implementation edit. On the first service slot the
writer quotes the change against the current graph, memory and channels.
The quote includes the original effort; round the combined minutes up to
hour slots **once**. A detailed `repositories[].town` instead owns
`town.simulation.architecture` and uses native playbooks, CI and Git.
Never declare its components in both graphs.

The scheduler rechecks write access and placement at settlement. A
cross-repository consumer needs its own authorized work item, e.g.
`operations:[{type:"adapt",component:"web",other:"identity"}]`, dependent
on the provider task. A failed required rule or missing named check leaves
the task failed. With detailed Actions jobs, the named job must itself
run a test step; the aggregate `ci` check accepts a test in any job.
For an existing logical component the placement command
below adds a `relocate` operation: access at **both** ends is required;
its identity and old location persist until the paid change lands. Revoking
access before settlement prevents the move. Retrying unlanded work keeps
the move charge. `snapshot().architecture` includes the graph; `report()`
and `portfolioMetrics` expose counters without starting another simulation.

An unstarted component can move once between declared repositories in
one organization. Set `component`, `placements` (candidate repository IDs)
and a positive `moveCost` on a work item. `command({by,org,kind:"place",
id,repo})` retains its dependencies, identity and waiting time and charges
the extra work at the destination. The author must have write permission
there. Native boards, workflow-bound items and channel-bound work cannot
move. This changes where a new capability is implemented, not history
already merged in another repository.

The manager's default `placement:"fixed"` leaves placement alone. `"team"`
prefers a repository whose `primaryTeam` includes the assigned developer.
`"dependencies"` prefers more already visible upstream work in the same
repository. Ties keep the current location. Neither policy sees future
arrivals or optimizes the eventual value score.

## Observations and limits

`report()` is the compact multiplayer summary. `portfolioMetrics(snapshot)`
returns the seed, event cutoff, unique workforce, overlapping team cohorts,
resource pools, repositories and deduplicated realized value. Lead time
includes unfinished items capped at observation. Review waiting counts
item-slots. Runner waiting counts eligible job-slots; an unresolved `needs`
dependency does not consume a runner or accrue capacity wait. Fairness is Jain's index over repository
completion fractions. Congruence is the fraction of directed technical
edges with a shared productive contributor, reviewer or explicit transfer;
it is a proxy, not evidence of effective communication. Concentration is
the largest practice share, not a measured bus factor. Missing denominators
give `null`. Keep human slots, credits and runner usage separate.

In the deterministic migration, prioritizing the application cache at 9
instead of 1 from intake moves it from slot 19 to 12, but moves consumer
activation from 33 to 36. Reassigning the outage to Bea instead raises
schema CI wait from 5 to 7. These are counterfactuals of this intake and
policy, not calibrated estimates. See [The Coordination Tax](empirical/coordination-tax.md).

Without a native `town`, `detailed` uses `work.actions` pull-request
triggers and build/test file evidence. Each eligible job occupies one
runner across its steps. Independent jobs can run concurrently; a failed
step skips ordinary dependents, not siblings. A green suite supplies check
names only from successful jobs. `operational` submits one estimated `ci`
job. `aggregate` substitutes repository `meanEffort` and `meanCI` for
positive durations while retaining individual identities, queues and lineage.

Detailed product work can set `mainTest` to the modeled result of a
one-slot `push` check after merge and before deployment. A failure stops
other product work in that repository, not already submitted CI or the
running service. A retry cannot clear it. Submit a new PR with `repairsMain`
set to the failed work ID. A repair declared in the initial workload waits
for that specific failure; it cannot start from a predicted result. Only
a successful integration check lifts the hold and permits deployment.
See [Going Viral](empirical/going-viral.md#what-testing-and-delivery-mean).

For these three modes, one runtime time unit represents one portfolio
slot, not a literal second. Detailed steps each cost one slot, with no
setup delay, even when a standalone simulation specifies other timings.
The shared lanes accept all labels; they do not model a hardware catalog
or provision new machines on demand. `snapshot().actions` stores the
coordinator's runtime checkpoint. Look up `work[].ciRun` in
`new Map(snapshot.actions.runs)` for job outcomes. Each `ci` event for
non-native work identifies the run, job attempt, step, runner and lane;
`kind` distinguishes `pr`, `push`, `agent` and `deploy`. `pools[].runs.counts`
projects these attempts, while the top-level pool service also includes
occupied native reservations. The map projects work, not editable live GitHub rows.
The social and staffing parameters are hypotheses, not fitted estimates.
Restructuring follows explicit choices or configured demand responses;
the simulator does not infer a reporting structure from source code.

Run `node test/portfolio.bench.mjs` for a cold 16-slot enterprise sweep
(seed 42, Node 26.13.1, Linux, separate processes; time includes coordinator
construction, excludes generation and reporting; peak RSS includes generation).
Pairs are operational / aggregate (`meanEffort:2`, `meanCI:3`); absolute
error is in objective value units. One run, not an equivalence test.

| Repos / people | ms | Peak KiB | Events/s | Absolute error |
|---|---:|---:|---:|---:|
| 5 / 10 | 15 / 11 | 56000 / 55968 | 3413 / 3927 | 0 |
| 50 / 100 | 15 / 14 | 58776 / 58856 | 35663 / 32732 | 10 |
| 500 / 1000 | 115 / 106 | 83440 / 85864 | 43884 / 41226 | 140 |
| 5000 / 5000 | 1058 / 736 | 193256 / 190784 | 46989 / 62891 | 110 |
| 50000 / 10000 | 10030 / 6655 | 575608 / 562660 | 44341 / 60465 | 9190 |
