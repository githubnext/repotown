# One workforce, many towns

Open `/portfolio.html` after `npm run build` and `npm start`. This is a local
synthetic game, not a connection to an actual organization. The player owns
staffing, escalation, rules and capacity. **Step** twice, then once more: Sam
leaves the platform contract to reconstruct infrastructure context. Follow
the incident through **Activity**, then inspect **Runners & credits**.
Select an island or use Q/E and G. Use **Assign**, a developer portal or
**Staffing** for manual work selection. **Restart** resets all interventions.

## Reproduce or change a run

The input to `RepoTown.createPortfolio` is plain JSON. `game.portfolio`
accepts the same object on an authoritative `createWorld` or `createServer`;
it is independent of `game.simulation.organization`. One portfolio slot
elapses every `framesPerSlot` host steps (default 75). The host publishes
aggregate observations to watching clients; clients do not allocate time.
Do not run a second copy on each island. The organization page instead
advances a single headless coordinator explicitly, projecting its state into
the existing island viewers. Their ambient movement, camera, selected
repository and rendering budget are not inputs to the scheduler.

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
order, clock, commands and event log. `restorePortfolio` resumes the stored
state; `replayPortfolio` reconstructs it from initial conditions and ordered
interventions. `run(n, signal)` checks cancellation between slots and accepts
0–100,000 slots per call. Use small batches in workers to yield to messages.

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
- **Pools.** `runners` plus `burst` limit service; per-repo `reserved`
  and pool `emergency` slots are isolated. Running jobs precede new ones,
  then incidents, priority, queue age, rotation away from the last served
  repo and ID. `quota` caps lifetime runner-slots, `agents` and
  `deployments` limit concurrent service. Human `wage` consumes `payroll`
  per slot, including recovery. AI credits are separate and billed once
  on first productive service. Quota exhaustion leaves work pending.
- **Policies and rollout.** An owner issues `command({by,org,kind,id,patch})`
  for `organization`, `team`, `repository`, `actor`, `work`, `channel` or `workflow`.
  A new ID creates a team, repository, hire, intake item, channel or workflow.
  An optional `transition` on team or actor commands blocks service for
  that many elapsed slots for affected staff (old and new team roster).
  Overlapping transitions extend the existing disruption.
  Change team grants, `archived`, `employed`, staffing or future work at
  a slot boundary. A `work.workflow` references `{id,org,actor,at,effort,
  repositories,suspended}` in `workflows`. The cohort defaults to the org.
  Widen it progressively or suspend at intake. The installed actor still
  needs write permission. Existing AW run sampling uses seed, task and
  retry revision. `failure:true` models a faulty shared template. Red work
  stays red. `kind:"retry"` or `"rollback"` with no patch explicitly
  resubmits failed or completed work and invalidates descendants, including
  delivered objectives. Already consumed resources are never refunded.
- **Decisions.** Call `await town.portfolioManager({by,org}).decide(sim)`
  between batches to opt into escalation. Retain the manager for the run.
  It can request another eligible reviewer or raise a waiting priority.
  An ordered `responses` list adds one-shot owner choices before escalation.
  For example, `{repo:"platform",phase:"queued",minimum:3,change:{kind:
  "repository",id:"platform",patch:{reserved:1}}}` proposes reserving one
  runner after three arrived platform requests queue. Only an accepted
  command consumes the response. Manager state is external to the clock.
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

## Observations and limits

`report()` is the compact multiplayer summary. `portfolioMetrics(snapshot)`
returns the seed, event cutoff, unique workforce, overlapping team cohorts,
resource pools, repositories and deduplicated realized value. Lead time
includes unfinished items capped at observation. Queue and review waiting
are item-slots, not effort. Fairness is Jain's index over repository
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

The coordinator models operational work rather than running every local
playbook, production and adoption system in lockstep. `detailed` uses
`work.actions` pull-request triggers and build/test file evidence. Each
eligible job competes for one runner per step. Independent jobs can run
concurrently; a failed step skips downstream jobs, not siblings. A green
suite supplies check names from the jobs that ran. `operational` uses supplied
estimates. `aggregate` substitutes repository `meanEffort` and `meanCI`
for positive service durations while retaining individual identities,
queues and lineage. The map projects work, not editable live GitHub rows.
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
