# Simulating GitHub work: four extensions

**Proposal against `21e1356`, not implemented or calibrated.** Where did a
change wait: for a person, a runner, the changes ahead of it, or rollout?
Follow one head through those decisions. Count unfinished work at the same
deadline as deliveries. A green build, an approval, a merge and an activation
are four different observations.

| Extension | Decision to test |
| --- | --- |
| [Integration](#integration) | Add reviewers, runners or speculative builds? |
| [Conflicts and review](#conflicts-and-review) | Coordinate scope earlier, change the review path or distribute reviews differently? |
| [Recipes](#recipes) | Which features of a dated workload survive synthesis? |
| [Explanation](#explanation) | Can a player identify the binding constraint before changing policy? |

The *Simulating GitHub Work* survey (14 December 2026) motivates the
contrasts below. For example, [two required reviews](experiments/README.md#delegation-results)
left many more submissions than additional merges under delegation. That
does not identify a CI bottleneck. Compare interventions on the same inputs
before attributing one. [Verification](#verification) precedes the
[paired studies](#paired-studies); [delivery order](#delivery-order) lists
independent changes.

## Shared contract

Names in **Today** and linked source references describe the checkout.
New fields, events, enum values, models and studies below are proposals.
All numerical choices except documented platform limits, existing mechanics
and measured observations are gameplay hypotheses. Keep the current path
when each extension is absent. No recipe, renderer or observer grants
permission to act.

**Authority.** [defineGame and createWorld](../src/engine/world.js) own
configuration and mode. Extend [settings and workOf](../src/engine/playbooks/settings.js)
using `fields`, `whole`, enum checks and deep freeze. Reject unknown keys,
unsafe integers, invalid combinations and non-finite numbers before starting.
Use the authoritative synthetic board only. Keep the lazy start on the
first assignment in [createPlaybooks](../src/engine/playbooks/simulation.js);
designing an unassigned tile is not starting a town. Reject enabling a
required queue without a board; before activation report "Waiting for
playbook assignment", never allow direct merge instead.

`options.live` and `options.replay` have no simulated board. Also gate on
`!options.history`: historical rehearsal can have a board, but recorded
changes win. None of these modes creates new work, timers, votes, estimates
or decisions from these extensions. Show only available observations.
`options.replicated` requires explicit `playbooks: true` on the server;
clients never schedule. A locked NPC editor does not disable assigned rules.

**Identity and time.** In `simulation.js`, `item` takes an opening episode
from `opening` and constructs `p.key = JSON.stringify([repo,id,episode,head])`
with `repo = e.repo || ctx.model.name`. Use `H = [p.key,p.head]` throughout;
the second component is the **current** head. Compare tuples componentwise
with numeric order or [compare](../src/engine/playbooks/manifest.js), never
by locale or object insertion. Use that module's `draw(n,...key)` (integer
in `[0,n)`) and `sample`; arrays in keys are single JSON arguments. No
shared random stream, wall clock, render frames or observer-dependent draws.

Use integer `ctx.now` seconds from Monday 00:00. Frame zero is Monday
09:00; a late assignment inherits elapsed world time. `DAY` here is 86400;
keep `fraction` and the existing fixed-step conversion in `tick`. A deadline
is processed at the first `stepBoard` boundary at that second, before
advancing beyond it. Include new deadlines in `clockWake` and
[interval](../src/engine/playbooks/attention.js), including idle fast-forward.
Invalidate the cached wake on external mutation. No polling on frame count.

**Replacement.** `observe` runs at mutation boundaries. A submitted repair
uses [revise](../src/engine/playbooks/quality.js): same key and burst
history, new head and `opened`, new contributor exclusions, cleared reviewers
and votes. A close, delete, reopen, external replacement (including changed
scope, author, sponsor or write set), or repository switch cannot inherit
old work. Retire once, cancel claims through `release`, revoke old timers,
routes, requests and results, invalidate dependent groups. Reopen or replace
via `item`, even if the branch string repeats. Include changed base and
source revision in replacement detection. Re-evaluate protection edits
without manufacturing an edit or a new defect. An alert episode is not a
head; an inherited alert never authorizes retry of another head.

**Save.** Extend `fresh`, `save`, `restore` and the isolated `project` /
`projectChecks` preview together. Use active board version 6 (today 5),
not the unassigned declarations format. Retain existing clocks, maps as
entry arrays, actors, work serial/adoptions, jobs, reports, minds, main,
touches, payroll, ledger and statistics. Add the durable fields specified
below. Reject duplicate keys, orphan references, stale heads, inconsistent
clocks or totals and impossible phase combinations before resuming actors.
Rebuild indexes, candidate sets, scores, capacities, next wake and projections;
never replay a merge, reprice a job or resample on load. Preview copies all
mutable additions, emits nothing and reserves nothing. Check
[saveOf and autosave](../src/engine/picker.js) on board-only changes.
As in the [production decision](production-decision.md), replay coupled
production from initial input and ordered commands: the board save does
not checkpoint the airport worker.

## Integration

**Today.** `finish` after review and `reconcile` call `host.merge` when
`approved`. `ctx.jobs` contains resident commitments, not an integration
queue. `p.ci`, `job.ci` and `ctx.mainCI` have independent deadlines.
[workflowCI](../src/engine/actions.js) unions configured steps per trigger.
`defineActions` and `toYaml` already know `merge_group`; the default
workflow does **not** subscribe. Neither the agent factory work crates in
[createQueueTable](../src/engine/queue-table.js) nor manual `createActions`
runs are this queue.

[GitHub Merge Queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
validates successive prefixes against the base. Build concurrency limits
dispatched groups. **Merge limits batch landings, not builds.** Model FIFO,
only non-failing entries, one default branch per town and one synthetic
required check suite. Do not model GitHub's optional failing-intermediate
mode, branch patterns, merge methods or third-party check providers.
[Prioritization](https://arxiv.org/abs/2508.08342) and
[predictive batching](https://conf.researchr.org/details/icst-2026/icst-2026-industry/8/Predictive-Pull-Request-Batching-to-Accelerate-Merge-Pipelines-in-Continuous-Integrat)
motivate an experimental admission policy, not a GitHub setting or a
promised speedup.

### Controls and ownership

Add to `game.simulation`:

| Field | Absent / enabled default | Valid values |
| --- | --- | --- |
| `runnerSlots` | absent: unbounded; 4 with queue | 1..100 per board |
| `mergeQueue` | absent: direct; object: required | closed object below |
| `mergeQueue.buildConcurrency` | 2 | 1..100 |
| `mergeQueue.minMerge`, `maxMerge` | 1, 1 | 1..100 each, min <= max |
| `mergeQueue.fillMinutes`, `timeoutMinutes` | 0, 60 | 0..1440, 1..1440 respectively |
| `mergeQueue.order`, `agingMinutes` | `fifo`, 120 | `fifo` or `risk`; 1..1440 |
| `mergeQueue.autoEnter` | false | boolean; explicit scenario automation for managed heads |

Protect local pulls with empty base or base equal to `model.branch.label`;
do not combine repositories or bases. Use the existing single-tree model
only for the home repository. Reject mixed-repository or non-default-base
write sets in queue scenarios rather than overlaying them on `ctx.main`.
Keep separate towns for separate pools. A missing workflow is a visible
configuration failure, not permission to invent checks.

1. Split **request** from **commit** in [createRunner](../src/engine/workflow.js)
   and its `world.js` adapters. Provide local **Add to merge queue** and
   **Remove from queue** commands pinned to H, distinct from the boolean
   `merge` API. Update [pullReview](../src/engine/ui/dialog.js) and
   [view](../src/engine/view.js); never report "merged" for admission.
   `finish` and `reconcile` may request only with `autoEnter` and a managed
   ready head. A person can request any ready pull; unmanaged pulls use
   their ordinary repository gates. Require a current explicit request after
   removal or failure; latch the reason on H so repeated reconciliation
   cannot requeue it. Duplicate requests are idempotent.
2. At request, dispatch and landing check identity, open (not draft),
   [pullStatus](../src/engine/model.js), stack/source blockers,
   [checksAllowMerge](../src/engine/actions.js), the managed `approved`
   predicate (including review route, no rework or repair), and adoption.
   A supplied approval is not managed votes. A required PR check needs
   `success`; advisory PR checks do not waive the required group suite.
   Recheck pinned `sourceMerge` refs with [sameRefs](../src/engine/townbyte/history.js);
   serialize source-bearing pulls as singleton barriers, never speculate
   across one. A changed ref needs fresh validation.
3. Guard `permits`, `merge` and `mergePull`, not just the button. Split
   readiness from permission to commit: no path testing readiness may
   require prior admission. Only the internal validated batch can commit
   protected heads. `adopt` / `settle` is another merge path: a due
   positive decision authorizes a request,
   not a merge. Return `pending` to [due](../src/engine/economy.js)
   until the merged row is observed; save the authorized H, do not wait
   again on `awaitsAdoption` for that H. On replacement revoke authority
   and require a fresh due evaluation; keep rejection/closure accounting.
   Collect authorizations during `due`, apply and request after iteration
   (including for unmanaged factory pulls); a latched removal still wins.
   Persist the pin with the pending record in `saveAdoptions` /
   `restoreAdoptions`, through `saveWork` / `resumeWork`. Credit once, never
   on enqueue. In [transact](../src/engine/net/server.js) before `world.update`,
   reject client transitions into protected `merged` and edits to policy
   inputs (quorum, route, response plan, CI requirement, protected base).
   A client `emit` is not a command. Trusted host
   replacements remain observations, not successful queue decisions.

### Runner pool

Use one slot per **timed automatic suite**, not per YAML step. Include PR,
delegated pre-submission CI, latest push and group, across one board.
Exclude local coding checks, elapsed imported results, manual dispatch,
Pages jobs and production. [withPullCI](../src/engine/model.js) can infer
instant results for imported `work.files`; in pool mode skip inference at
both world creation and update. Time missing PR checks on enrollment with
`checkBatch`, not on unmanaged imports. Never convert external pending to
success. Supplied greens still pass through `checkBatch` once on enrollment.

Extend the existing run records in place; no second mutable copy:

```text
run = {serial,kind,ref,queuedAt,start?,due?,owner,attempt,seconds,
       build,test,flakePercent}
kind/ref = pr/H | agent/job.key | push/[target,mergeCount] | group/groupId
queued: no start or due; running: queuedAt <= start, due = start + seconds
```

Persist increasing `nextRun`, records at their owners and counters by kind.
Keep `target` for push. `p.agentCI` and `p.failedRun` are completed evidence,
not runnable. Reconstruct waiting order by `(queuedAt,serial)` and occupied
slots from live starts. `startBuild` freezes `ciSeconds`, capabilities and
`testFlakePercent` at request per [CityCoding](CityCoding.md):
`seconds = 60*buildMinutes + (build+test)*(main.size + ceil(principal/3))`
(booleans as 0/1, absent debt zero), test flake threshold
`min(99,flakePercent + min(40,floor(principal/15)))` or zero without
tests. Group overhead uses main at dispatch, not candidate breadth. Grant the
oldest request a free slot without preemption. Never compare an absent
deadline numerically. `awaitingCI` includes queued owner runs; waiting
delegates remain suspended in `ci`, retain session slots and do not send
`done` to [AgentSession](../src/engine/playbooks/agent-session.sb.json).
In `transition` and `interval` only running jobs have a due time. In
`agentPhase` start the cache elapsed clock at **request**, not slot grant.

At completion call `finishAttempt` once. Keep deterministic file failure
before flakes, and `draw(100,ctx.seed,key,"flake",attempt)` with key H,
`job.key`, `["push",target,mergeCount]` or `["merge_group",groupId]`.
Keep PR behavioral detection in `checkBatch`; groups check the composite
file flags only, never `findDefects` again. Split group tests, breaks and
flakes from `prTests` and `mainTests` (today `finishAttempt` tests for
`target`). Charge `ciDebtSeconds` only on completed attempts: first
`max(0,seconds-240)`, retry `seconds`. Track runner
seconds including partial work separately. Cancel superseded pushes, replaced
heads and invalidated jobs immediately; free exactly one occupied slot,
discard late completions by serial. Never undo costs already incurred.

Only `finish` of an `investigate` job with `rerun` can request attempt 1
of an eligible first PR flake on an unchanged head with tests still enabled.
Reuse its quote, new serial and queue time; no second retry, no implicit
rerun of a break, imported red or timed-out group. A rebuild on different
ancestry is a new group, not a PR retry. An evicted head remains open.

### Prefixes and landing

Persist `baseVersion` (initially 0), `nextEntry`, ordered requests and
ordered queue, `nextGroup`, groups, `fill` and removal latches:

```text
entry = {seq,H,requestedAt,by,risk,admittedAt?,sourceRefs?}
group = {id,tailSeq,baseVersion,prefix:[H,...],sentAt,expires,
         phase:missing|queued|running|green,run?,passedAt?}
fill  = null | {firstSeq,since}
latch = {H,reason,by,at}
id    = [repo,baseBranch,nextGroup++]   expires = sentAt + 60*timeoutMinutes
```

The prefix denotes the **remaining** ordered entries through the tail.
The candidate is a copy of main with each write set applied in order by
[mergeFiles](../src/engine/playbooks/coding.js). Derive it from pinned
inputs; never write main for a preview, dispatch or result. Preserve group
identity on exact prefix promotion only. `sourceRefs` pins main, base and
head when present. `missing` has no run. `green` retains the completed
run and `passedAt = run.due`, not a slot. Reject restore if a tail occurs twice,
prefix or base mismatches, a run is multiply owned, limits are exceeded or
the fill head is stale.

1. Assign increasing request sequence in input order (sort simultaneous
   automatic requests by H). On free build credit, dispatch an unbuilt
   admitted entry first, in order; otherwise admit one waiting request
   and dispatch it. Repeat until out of credit or candidates. Admit at
   most 100 at a time (bound on retained prefixes, not a GitHub queue
   limit). Stop before a source barrier until the preceding prefix lands;
   admit nothing behind it until it leaves. FIFO uses sequence. In `risk`, freeze
   `risk = 2*(sizeOf(e)-1) + min(4,p.conflicts) + min(4,p.revision)`
   at request. Lowest score first, then sequence. Requests waiting at
   least `60*agingMinutes` precede **all** unaged ones in FIFO order.
   Never reorder the dispatched prefix. This bounds overtaking given
   continuing admission opportunities, finite predecessors and stable
   eligibility, not time to merge. No latent quality, defects or future CI.
2. Dispatch `merge_group:checks_requested` for **each** prefix. Occupy
   one build credit until success, cancellation, failure or timeout,
   including runner wait. Resolve `workflowCI(model,"merge_group")`;
   require a group suite with at least one modeled build or test. If any
   member has `requireCI !== false`, also require coverage of every
   enabled PR build/test capability. A checkout-only workflow cannot pass.
   Missing coverage waits until timeout without occupying a runner.
   On workflow edits invalidate affected prefixes and rebuild with fresh
   quotes. No fake `pull_request`, `push`, factory run or change to
   individual PR checks.
3. On a failing or expired group remove **its tail**, not every member.
   On loss of eligibility or manual removal drop that entry. Record reason,
   actor, time and H. Invalidate every dependent suffix result, even green;
   cancel its runs, retain survivors' relative order and request times,
   then rebuild against the new prefix. An unrelated base write advances
   `baseVersion` and invalidates all groups. No automatic resurrection.
4. Let `k` be the longest contiguous green prefix capped at `maxMerge`.
   If zero, clear `fill`. Otherwise start it on the first green front;
   retain `since` while that front remains green and unchanged. Commit
   when `k >= minMerge` or `now >= since + 60*fillMinutes`. A zero wait
   permits an immediate smaller landing. No timeout on a green result.
   A source barrier forces a separate landing, still subject to fill wait.
5. Stage the first k in queue order. Stop **before** a member that would
   acquire conflict work from an earlier member at this instant (use the
   same pure collision test as below). Commit the safe prefix even below
   minimum in this case. Recheck all gates before mutating; if stale,
   discard staging and invalidate from the first mismatch. Apply one
   `edit` for the batch, calling `mergePull` per member; pass ordered IDs to
   `observe` rather than iterating document order. Close linked issues,
   retire, update burst history, apply collisions and emit `pull:merged`
   once per member. For each landing evaluate collisions against the
   pre-edit open set minus earlier members, not the final merged rows.
   Suppress duplicate per-row push triggers in
   `entity:changed`; fire one push on the final tree, using the last ID
   and final merge count. [productionHost's sync](../src/engine/production-host.js)
   sees one change set; preserve the Pages versus direct submission path.
6. Advance base once per landing. Strip exactly the landed prefix from
   surviving groups and re-anchor them without another build **only** if
   the tested composition is unchanged and all gates still hold. Clear
   fill. If another green front remains, start its new wait now. Schedule
   another ready landing at `now+1`, not recursively.

**Tie order in pool mode.** Apply already received mutations first. Settle
due attempts (including agent transitions and batched PR results) before
expiry at equal time. For simultaneous group results charge completed runs
first, then consume results/timeouts in queue order, ignoring invalidated
suffix evidence. Finish other due jobs in existing owner/seat order;
defer their merge requests until reconciliation. Process due bot comments,
reconcile, land, dispatch and fill runners before
the calendar/claim round. Queue new work from that round for the next
positive step if needed. For routing alone process due bot comments before
`reconcile` and defer any zero-goal direct merge until that pass; do not
skip the bot leg via `finish`. Preserve one enrollment snapshot and the existing
`pendingChecks` barrier. A fresh submission or threshold match awaiting
enrollment cannot pass `permits` or merge; wake at `now+1` for that batch.
Disabled extensions must not reorder the control.

**Witness.** With two credits, one runner and A, B admitted, A runs and
A+B waits. A fails: A exits, A+B is cancelled, B alone can start that
second. With two runners A+B could already be green; that result is equally
invalid. With two greens, minimum three and ten-minute wait, both land
together ten minutes after the front turned green unless eligibility changes.

## Conflicts and review

### Co-active revisions

**Today.** `collide` already tests overlapping same-domain revisions at
merge, not a scalar WIP penalty. It sorts the two serialized H values and
tries `conflictPercent` (default 30) independently per shared region until
one hits. It does not explicitly compare repositories. Preserve this exact
control as `game.simulation.conflictModel = "region"`; add `"pair"`.
Never interpret `stack.conflict`, TownByte text conflicts or
[burst defect introduction](change-risk.md) as sampled rework.

[Ghiotto et al.](https://doi.org/10.1109/TSE.2018.2871083) studied conflicting
chunks in failed Java merges. [Xu et al.](https://arxiv.org/abs/2607.04697)
report 41.7% versus 19.8% textual conflicts in cross- versus same-agent
co-active pairs; cross-agent observations were rare. Neither those
conditional rates nor [AgenticFlict](https://arxiv.org/abs/2604.03551)
estimate the probability of RepoTown effort. Test the interaction, not
an identity penalty.

At a real merge of P at t, compare once with each still-open policy-covered
Q present immediately before it, in H order. Include ordered same-second
openings already observed; exclude drafts, earlier closures and unpublished
jobs. In pair mode use distinct `(repo,domain,region)` tuples; with zero
intersection return zero without drawing. Use `p.opened` as observed branch
age origin, **not** fork time or historical GitHub age. Revisions restart it.

```text
pair = sort([JSON.stringify(Hp), JSON.stringify(Hq)])
m    = size(intersection)
a    = min(1, (t - min(P.opened,Q.opened)) / (48*3600))
b    = conflictPercent / 100
oddsMultiplier = m * 2^(ageStrength*a + pairStrength*kind)
p    = b*oddsMultiplier / (1-b + b*oddsMultiplier)
hit  = draw(10000,ctx.seed,pair,"overlap-v1") < round(10000*p)
```

`ageStrength` and `pairStrength` are `game.simulation` integer percentages
`ageStrengthPercent` and `pairStrengthPercent` divided by 100 (0..100,
enabled defaults 50 and 0). `kind` is 1 for different engine IDs, -1 for
the same engine, 0.5 for human/engine, -0.5 for the same known human and
0 for distinct humans or unknown. Classify engine first by `e.author` in
[ENGINES](../src/engine/catalog.js); otherwise use explicit `work.authorId`
or an unambiguous person match, never a shared avatar or sponsor as agent
identity. With two common paths, b=.30 and strengths zero, pair risk is
46.15% after rounding versus 51% in the control. Zero and 100% stay exact.

One hit adds `3600 * sample([[4,50],[8,35],[16,15]],ctx.seed,pair,"rework")`
seconds to Q's `extra`, increments `conflicts` and `stats.collisions` once
and calls `rework` once on any occupied shared review/repair seat. Keep
`needsRepair`: a review can absorb the work before quorum; at quorum a
repair is needed. Invalidate Q in the merge queue immediately. Never mint
a vote, reset a coding retry, mutate files or create a defect on collision.
Count exposed pairs, hits and seconds by pairing and overlap. Persist totals
and existing item/job work only; no all-pairs cache. Dry-run staging has no
effects and uses the same key/time. No draw on ticks, CI retry or rebuild.

Compare isolated plans to early coordination using existing `footprint`,
`work.alternatives`, meetings, `sharingPercent` and `briefPercent`.
Only delivered, unexpired reports inform planning. The
[CAID](https://arxiv.org/abs/2603.21489) versus
[STORM](https://arxiv.org/abs/2605.20563) analogy does not grant sight
of unpublished branches or implement shared editing.

### Route is not quorum

[Duma et al.](https://arxiv.org/abs/2605.02273) distinguish human and
automated responses. [Peralta et al.](https://arxiv.org/abs/2605.22534)
distinguish rejection from implementation failure. Record observed outcomes
`changes`, `closed`, `replaced`, `merged` separately; optional explicit
close reason `scope|process|defect|unknown` defaults to unknown. Never
infer a defect from silence, a bot comment, timeout or unmerged disposition.

**Today.** `requiredReviewers` is 1..64 in both `settings` and `workOf`.
`checkBatch` enrolls pulls selected by `policy` (already managed or
matching enabled review/repair rules whose thresholds pass).
`eligible` excludes contributors, prior reviewers, missing skills, missing
briefings and failing gates. `p.reviewers` is not the requested avatars in
`e.reviewers`. Agent verification submits, never approves.

* Permit explicit zero in the two quorum validators. Keep default 1 and
  `N = work.requiredReviewers ?? config.requiredReviewers`; only scenario
  policy can set N. Add optional `reviewRoute` to `work` on pulls and
  to `simulation.rules` **code/delegate** actions. Copy winning action
  value to the job at `assignment`, then submitted `work` in `finish`.
  Precedence: pull `work.reviewRoute`, then an initial recipe offer plan
  if present, then `game.simulation.agentReviewRoute` for engines (default
  `human`), otherwise `human`. The route fields accept exactly the four
  routes below. Freeze at enrollment; preserve explicit policy
  across internal repair, reset per-head progress. Treat a route edit as
  replacement. Neither manifest nor recipe can lower N.
* Extend `graph`, `materialize` and `definePlaybook` in
  [manifest.js](../src/engine/playbooks/manifest.js). Allow an optional
  `authorKind: human|agent|unknown` filter on pull `simulation.queries`
  (including `from`); reuse `simulation.metrics` with `metric.ratioOfCounts` and
  `threshold` (strictly above, empty denominator blocks). No new HUD rule
  namespace. Reflect in [language](../src/engine/playbooks/language.js),
  [authorTiles and replaceOffer](../src/engine/playbooks/author.js) and
  [table previews](../src/engine/playbooks/table.js); strip incompatible
  fields on action change. A query alone never enrolls or merges a pull.
* On managed heads define `humanGoal = max(N, humanRequested ? 1 : 0)`.
  Use it in `eligible`, `needsRepair`, `approved`, `waiting`, `inspect`,
  restore and [checkApprovals](../scripts/check-approvals.mjs). Recompute
  on quorum edit; keep valid votes, revoke readiness and queue position
  if insufficient. Count distinct eligible approvals on H, not submissions.
  Replace the study checker's global quorum and ID-only vote map with
  event-time H and goal on verdict and merge; a zero goal needs no vote
  record. Never infer the old head by looking up a later world row.

| Requested | Human requested | Bot comment requested | N=0 | N=2 |
| --- | --- | --- | --- | --- |
| `human` | yes | no | 1 vote | 2 votes |
| `bot` | no | yes | comment | comment + 2 votes |
| `mixed` | yes | yes | comment + 1 vote | comment + 2 votes |
| `none` | no | no | no review | 2 votes |

Show protection-added demand. Human and bot paths run concurrently.
Separate human approval from merge readiness in `finish` and `reconcile`:
publish a positive quorum when satisfied even if a bot is pending. A bot
post cannot change a human verdict. Require enrollment, both requested
legs complete, and all existing gates before the managed merge policy
may act. Neither bypasses checks, repair, adoption, stack or queue.
Zero goal means **not required**, never `review:"approved"`. Keep the
repository review enum unchanged. Factor the approval clause of `pullStatus`
to accept a board-derived exemption only for a current managed zero-goal
head with no requested changes. Use the same derived gate for synthetic
stack display, `permits` and merge validation; recompute on board change,
not from user-supplied row flags. Do not emit a review event or trigger
`pull_request_review` for exemption. Non-managed pulls keep today's gate.

Initialize `{H,route,botDue,botState,firstHumanAt,firstBotAt}` once per
head in `checkBatch`, before any CI early return. Persist it on the item
(`null` times if absent; `botState = off|pending|posted`). An explicit
bot leg schedules one advisory comment at enrollment plus
`60*botDelayMinutes` (1..1440, default 2). Extend `workflow.js` comment
publication with a fixed bot label and `agent` marker; emit `comment:added`
once, not an approval, test or hidden-defect finding. Preserve configured
comment triggers. World events dispatch next step, possibly after merge.
At post time invoke the board's `comment` recipient logic synchronously,
pinning H; skip repeat delivery in its event listener for these posts.
Use [notify](../src/engine/playbooks/flow.js) once, prefer the sponsor
over an engine avatar, and never interrupt a replacement author. Both bot
knobs live in `game.simulation`; `botReadSeconds` is 0..3600 (default 60;
zero skips notification). Count posts, undeliverable, dropped, deferred,
accepted and accepted seconds separately. No human seat, vote, review pay
or agent verification. First human time is the first completed verdict
including changes; reruns neither
repost nor clear it. Discard stale pending posts. A delivered interruption
is not retroactively refunded.

### Reviewer assignment

[SofiaWL](https://arxiv.org/abs/2312.17236) motivates measuring expertise,
overload and concentration together. RepoTown paths approximate knowledge;
neither familiarity nor a completed review proves independent ownership.

**Today.** [decide](../src/engine/playbooks/board.js) walks residents,
reserving seats and payroll in a local copy. `price` includes priority,
preference, affinity, relationship, urgency, risk, requested reviewer and
reward rate. Adding a score to one person's offers cannot choose between
people. [assigneeFor](../src/engine/playbooks/planning.js) and
`action.assignment` on `assign` concern **issues**, not PR review.

Add `game.simulation.reviewerPolicy = board|expert|load|balanced`
(default `board`, unchanged). Other modes arbitrate **competing first
choices** in `decide`, before reservations:

1. Build each resident's ordered actionable list on one snapshot. Keep
   `overflow`, `eligible`, availability, broadcasts, focus deferral,
   willingness, WIP, cooldown, budget, per-seat deduplication and
   [compareUtility](../src/engine/playbooks/decision.js). Do not mix a
   forced study intervention with a non-board policy; reject that run.
2. Each free person proposes their highest remaining offer. Group by
   seat. For a contested review seat rank descending by the score below,
   then original utility, ascending owner ID, rule ID. Other seats retain
   ascending owner order. Process winners by owner ID, recheck budget,
   heard claims and seat against the tentative reservations; keep accepted
   broadcasts and pay in that copy. Remove occupied or rejected offers,
   let losers propose again until none remain. One pick per person per
   decision, at most the initial number of offers processed as winners or
   discarded. No pay, cooldown, travel or interruption for a losing bid.
3. For candidate d and target paths S, use completed **valid** human
   verdicts in `[now-7*DAY,now)` across the board. Count both verdict
   types, not cancellations or bot comments. Let `n` be d's count, `j`
   their current jobs including parked work and delegate sessions, `f`
   the fraction of S they reviewed in this window. A path includes repo.
   Count distinct paths, not reviews, in both coverage fractions. Use
   the same people, jobs and history snapshot for every round.

   ```text
   E = round((competency(d,domain) + 100*f)/2)
   L = min(100, 10*n + 20*j)
   B = round(100 * count(paths in S reviewed by exactly one
                         current resident other than d and not by d) / |S|)
   expert = E       load = -L       balanced = 2*E - 2*L + B
   ```

   Save ordered `{at,owner,H,paths}` receipts, prune strictly older
   records. Ignore departed residents for coverage, not historical labor.
   Rebuild indexes on load. Report score parts and the runner-up. No
   bonus to detection probability. Hold priority and pay fixed when
   comparing assignment; separately vary those levers.

**Flow is still mandatory.** Follow [developer flow](developer-flow.md)
and [CityFlow](CityFlow.tla). A deferred offer in `reviewQueue` is a
bounded per-recipient sample (16), not demand. `requestFor` / `response`
decide interruption; only accepted review parks the personal job. Use
`taskKey(p,"review")`, `prepare`, `focusDeadline`, `accumulate` and
`sufficient` for `working` **and** `validating`, including rework. No
credit from coding flow, travel, bot messages or a previous head. Preserve
`releaseFocus`, `restoreTask`, `restoreFlow`, emergency precedence,
checkpoint decay, return travel and reserved pay. Personal work pauses
off duty, in meetings or at zero on-call capacity; reduced capacity
slows it. CI, queued landings and bot posting need no human shift.
Notify through `service`, not a new seat. Preserve the
[DeveloperTask](../src/engine/playbooks/developer-task.sb.json) validation
and cancellation paths.

## Recipes

**Today.** [scan](../scripts/scan-town.mjs) already excludes Bot and
Copilot authors from `people`, **not** from all open counts or submissions.
Its five newest-first issues pages measure recent openings still open,
not standing backlog or an arrival process. [readRecipe and recipe](../src/engine/random-recipe.js)
validate `{world}`; [randomWorld](../public/random-world.js) creates
synthetic repositories and `enableStarters` assigns the first
`profile.reviewers` developers to review. No continuous PR source exists.

[BIMAN](https://doi.org/10.1145/3379597.3387478) illustrates imperfect bot
detection. [Hasan et al.](https://arxiv.org/abs/2304.08426) distinguish bot
and human first responses; [Zhang et al.](https://doi.org/10.1007/s10664-022-10143-4)
relate early response to total latency. The survey's
[practitioner sample](https://pyor.review/blog/pull-request-review-statistics-2026)
reports 8.5/63/303 hours to first review among reviewed PRs. These are
not quantiles of active reviewer effort, universal priors or a fitted
tail law. Label the window, definitions and missing exposure.

### Observation

Keep `npm run scan`, `--days` 1..30, uint32 `--seed`, `--output`,
injected `now` and `run`, and [ghRunner](../src/server/real.mjs).
Freeze one UTC `asOf` before requests. Deduplicate lower-case repository
names, sort, filter `created_at` to `[asOf-days*86400000,asOf]` in ms
(`since` filters **updates**), deduplicate `(repo,number)`. Keep state at
read as a snapshot; never imply an atomic historical checkout. Filter
subsequent events after `asOf`.

1. Project only necessary fields with `--jq`. Classify authors and responders
   identically, in order: existing case-insensitive Copilot login test
   (`copilot` bucket); `type=Bot` or case-insensitive `[bot]` suffix
   (`bot`); `type=User` with stable numeric ID (`human`); else `unknown`.
   Copilot is automation even if typed User. Exclude unknowns and automation
   **before** counting human arrivals, open stock, unique people, PR authors,
   regulars or sample strata. Keep separate activity counts. Never guess
   assisted humans from prose, timing or display names.
2. Count all human issue and PR creations, including since-closed work,
   separately. Sum distinct people **within each repo** (person-repo
   exposures), PR authors and those with at least two PRs. Denominator
   for each arrival rate is `repos*days` calendar repository-days including
   empty repos. At the 500-item cap with possible newer-window omissions,
   flag the repo truncated, warn and return null for both pooled rates;
   retain labeled sample counts. Never extrapolate five pages to a week.
3. For up to 20 human PRs per repo sorted by
   `(draw(2**32,seed,"scan-v2",repo,number),number)` take the lowest
   ranks. Fetch REST pull details (`additions`, `deletions`, `merged_at`,
   `closed_at`), issue comments, pull review comments and submitted reviews
   for each number. Paginate each list at 100, at most five pages. Check
   remaining core quota with `gh api rate_limit` before the first core
   request. Before **every** core call require >50 remaining; refresh
   from each response header. Abort without writing on missing quota,
   malformed data, API or permission error. On a capped response list mark that PR
   incomplete and omit **all** its response observations, not its size or
   merge. Do not replace it with a faster PR.
4. Changed lines = additions + deletions at read, not necessarily opening
   size. Use [sizeOf](../src/engine/playbooks/settings.js) bands `small`
   0..99, `medium` 100..499, `large` >=500. Missing size enters `all`
   only. Observe events from creation through the earliest of merge,
   terminal close or cutoff. A merge or close after cutoff leaves the
   sampled PR open at cutoff; do not backdate the listing's state at read.
   Ignore pending reviews, self-responses by ID,
   unidentified responders and duplicate `(source,eventId)`. Order ties
   by `(timestamp,source,eventId)` using `issueComment`, `review`,
   `reviewComment` in that order. Timestamp is `submitted_at` for reviews,
   `created_at` otherwise. Include submitted comments and verdicts, not
   reactions or check runs. Pool Copilot with bots for response timing.
5. Record elapsed whole seconds (floor after subtraction). `botFirst`
   and `humanFirst` partition **first identifiable non-author response**.
   Also record first human response even after a bot, first human submitted
   review and open-to-merge, once each per PR. No event by cutoff is not
   zero. Separate open right-censoring, closed/merged without response,
   unmerged closures, incomplete histories and observed events. These
   are conditional empirical quantiles, not survival estimates. Short
   windows, reopened work, off-platform reviews, truncation and selection
   of active repos limit comparison across dates.

### Versioned format

Keep the top-level `{world}` envelope used by [play.js](../public/play.js)
and the [preset build](../scripts/build.mjs). Require `world.scan` on
scanner output only. Existing hand-authored `workload` or `profile` towns
remain valid; `scan` requires `profile` and excludes `workload`. These
are closed records; all counts and seconds are nonnegative safe integers.

```text
world = {seed,repos,size,affinity,experience,profile:{issues,pulls,reviewers},scan}
scan  = {version:2,asOf,days,observed,gameplay}
observed = {truncatedRepos,activity:{human,bot,copilot,unknown},
            people,coders,regulars,issueRate,pullRate,sampled,unknownSize,
            bands:{small,medium,large,all}}
activity[class] = {issues,pulls,openIssues,openPulls}
band  = {n,incomplete,noResponseOpen,noResponseEnded,open,closedUnmerged,
         lines,botFirst,humanFirst,firstHuman,firstReview,merge}
series = {n,p50,p75,p90}
gameplay = {mapping:"profile-v2",timing:"reference"|"offers",tailCap:1|2|4}
```

Scanner defaults: `mapping:"profile-v2"`, `timing:"reference"`, `tailCap:2`.
`asOf` is canonical UTC ISO with milliseconds. `truncatedRepos` is a
count. `people`, `coders`, `regulars` count human person-repo exposures
with any creation, at least one PR, at least two PRs respectively.
Cap `sampled` at `2**32` so every draw fits `ticket`. Rates are the exact JS
quotients above or null. Each band field from `lines` onward is a series;
`lines` uses counts, the rest seconds. For sorted x, `pq=x[ceil(q*n/100)-1]`;
all three null iff n=0. Keep small cells with n visible. Check ordered
quantiles, elapsed <= window, staff and open subsets, `sampled <= 20*repos`,
`all.n=sampled=sum(size-band n)+unknownSize`, `lines.n` equals known sizes,
and line quantiles lie in band. Require per band:

```text
n = open + closedUnmerged + merge.n
n = incomplete + noResponseOpen + noResponseEnded + botFirst.n + humanFirst.n
humanFirst.n <= firstHuman.n <= botFirst.n + humanFirst.n
firstReview.n <= firstHuman.n
```

Reject inconsistent input rather than sorting bad quantiles. Emit no
repository names, logins, IDs, text, URLs, raw events or timestamps other
than `asOf`. Report only aggregate diagnostics. Aggregation is not an
anonymity guarantee. Enforce the `worldDialog` 32 KiB UTF-8 file bound at
generation and import. Round-trip through `recipe`, URL, `randomWorld`,
`openWorld` storage key and preset loading; preserve normalized field order.
Never rescan when loading. No recipe data on Watch.

### Synthesis

Only the mapping is illustrative. With `avg(x,l,h)=clamp(round(x/repos),l,h)`
and `share(a,b)=b ? 5*round(20*a/b) : 0`:

```text
residents = avg(people,2,16)                size = repos*residents
reviewers = avg(coders,2,residents)         experience = share(regulars,coders)
issues = avg(human.openIssues,0,32)         pulls = avg(human.openPulls,0,16)
affinity = share(copilot.pulls, human.pulls + copilot.pulls)
```

The two-person floor is playability, not measured staffing. Other bots
never raise delegation. Flag empty, truncated and clamped samples. Keep
arrivals as targets for comparing realized openings per day, **not** an
extra stream on top of issue implementation. Do not infer a Poisson law.

In `repository` key independent tickets by
`K=[seed,"recipe-v2",repoNumber,pullId]` using the world seed and stable
1-based repository number. Choose a band by integer counts of known sizes
(`draw(total,...K,"band")` over cumulative small, medium, large); if none,
keep today's unspecified size and mark missing. For each timing series
use its band if n>=10, else `all` if n>=10, else unavailable. For lines
use the chosen band's actual series even if sparse. Display fallback and n.

Use `u=draw(10000,...K,field)/10000`. Linearly interpolate between
`(0,lo),(.50,p50),(.75,p75),(.90,p90),(1,min(hi,tailCap*p90))`;
round to nearest integer. For lines use band lower/upper limits (large
upper bound `Number.MAX_SAFE_INTEGER`); for time use 0 and `days*86400`.
Default `tailCap=2`; the upper decile **is synthetic**, not an observed
maximum. Set generated `size` from lines; never draw a merge outcome.

Choose a first-responder component by `draw(b+h,...K,"first") < b`,
where b,h are `botFirst.n,humanFirst.n` in the chosen band, falling back
as a pair to `all` when b+h<10 or size is unknown. If still sparse return
unavailable; never call `draw(0,...)`. Sample the selected timing series
by name, applying the n>=10 series rule independently. Default
`reference` shows the sampled response time and component as a comparison
only. Censoring is displayed separately; a missing observation is not a
no-review policy. Do not use merge or review latency as task duration.

Optional `offers` applies to starting synthetic pulls only. Use mixed
route for a bot-first draw, human otherwise, preserving protection. Gate
first human offer at opening plus sampled `humanFirst` for human-first;
for bot-first post at opening plus sampled `botFirst` and gate human
offers until that post. Zero delay means the first eligible boundary.
On unavailable sample keep standard human policy, label why. Do not
also add the fixed bot delay. Store selected component and nonnegative
delay in proposed pull `work.responsePlan = {first:"human"|"bot",seconds}`
via `workOf` (integer 0..2592000, incompatible with explicit `reviewRoute`).
Map to `human` or `mixed` before the engine fallback; consume once
on initial enrollment, persist absolute deadlines and consumed state on
the board. Exclude from repair and replacement (bind to original H;
never reuse copied metadata). Add deadlines to wake, not productive
work. Actual response may be later or never. No synthesized human reply,
approval or elapsed check. Compare realized versus reference waits to
detect double counting scheduler delay.

## Explanation

[SimSE](https://doi.org/10.1109/CSEET.2007.14) motivates a debrief;
[CodeCity](https://doi.org/10.1145/1985793.1985868) and
[BabiaXR](https://doi.org/10.1007/s10664-026-10836-0) motivate comparing
locality with exact lookup. [Sterman](https://doi.org/10.1287/mnsc.35.3.321)
studied underweighting in-flight stock, not GitHub users. Following
[Goodhart failure modes](https://arxiv.org/abs/1803.04585) and
[NPC tuning](npc-tuning.md), pair every apparent gain with neglected work
and cost. No new composite score or optimization reward.

### One observation per transition

**Today.** `record` retains 100 board events, `stepBoard` includes up to
three alternatives and three rejections on `claimed`; `flow.js` has
separate histories. [createTrace](../src/engine/trace.js) samples local
world frames. None is a complete decision log. Add `game.simulation.explain`
(boolean, default false). With it on, capture at the mutation, not in
`status`, `inspect`, `snapshot`, preview, renderer or Watch.

```text
row = {seq,at,kind,cause?,actor?,rule?,target?,episode?,head?,ref?,
       gate?,parts?,alternatives?,rejected?,omitted?,outcome,before,delta,
       children?,reset?,productionAt?}
gate = {metric?,numerator?,denominator?,abovePercent?,reason}
stock = {open,agentDrafts,agentUnreviewed,humanSeats,humanClaims,
         ciQueued,ciRunning,requests,entries,building,green,batches,
         deployBatches,deployRequests,emergency,available,reserved,paid,expired}
```

`seq` starts at 1 and increments by one per row, `at` is board seconds.
`kind` names the producer (`rule`, `focus`, `review`, `ci`, `queue`,
`production`, `world`); `outcome` names the transition. `cause` is an
earlier seq only for an observed handoff (claim to release, dispatch to
result, failure to invalidation); `ref` is a run serial, group ID or
entry sequence with its kind. Distinguish `blocked`, `deferred`, `claimed`,
`completed`, `cancelled`, `posted`, `queued`, `started`, `checked`,
`evicted`, `invalidated`, `landed`, `productionSample` and `external`.
For decisions log qualified rule ID, actual threshold counts, first failing
gate or winning `describe` parts, assignment components and top three
alternatives/rejections in decision order. Count omissions before sample
caps. Emit one no-pick row per actor when the blocker or gate counts change,
not per poll. Record focus decisions including emergency override and
recovery from actual `accept`, `service` and `accumulate` transitions.
Matched, proposed, claimed and settled are different; only a committed
rule action counts as fired. Never infer cause from proximity.

`before` is the stock immediately before mutation, `delta` the sparse
signed difference; omitted numeric changes are zero. Group nested
`publish` / `observe` changes into one outer transition with ordered
child reasons, never add the same movement twice. Split unrelated external
changes into their own transitions. On availability changes record full
new stock in `reset` with empty `delta` rather than subtracting null.
For example:

```text
09:04:00 checked A failure     ciRunning -1, building -1, entries -1
09:04:00 invalidated A+B       ciQueued -1, building -1   cause: A failed
09:04:00 queued B              ciQueued +1, building +1   cause: A+B invalidated
09:04:00 started B             ciQueued -1, ciRunning +1
```

Persist `nextSeq`, last blocker signatures, causal references on live
objects, cumulative counters, last 256 rows and evicted count. Trim oldest
first. A missing parent is "earlier than retained history", not a root.
Keep exact running totals outside this ring. Recompute current stock on
restore, validate sequences and reconstruct retained deltas. Never expose
latent Q, bugs, file tickets, future outcomes, prompts, private production
truth, raw messages or arbitrary event details. Render identifiers as text.

### Stock and counter-metrics

Use a single reducer for UI, trace and study. Stocks are simultaneous
gauges, not disjoint buckets. Null = unavailable, zero = observed empty.

| Stock at the cut | Exact meaning | Show alongside |
| --- | --- | --- |
| `open`, `agentDrafts`, `agentUnreviewed` | Open PR rows; separately engine-authored draft rows (not `ctx.items`); managed open engine heads with no completed human verdict, split by route. Unsubmitted sessions are separate. | Arrivals, submissions, merged, closed unmerged, oldest open age and unsubmitted issues |
| `humanSeats`, `humanClaims` | Sum `max(0,humanGoal-votes.length)` over managed open heads, including blocked and claimed; occupied review jobs only. A PR has at most one concurrent review/repair seat. | Eligible versus blocked heads, capped first verdict wait, bot posts/read seconds, reviewer concentration, recovery and payroll |
| `ciQueued`, `ciRunning` | Live run counts by kind before/after grant; missing workflow is neither. | Slot limit, oldest wait, completed, failed, cancelled, wasted runner seconds, debt and retries |
| `requests`, `entries`, `building`, `green`, `batches` | Not yet admitted; admitted PRs; outstanding build credits including missing; valid passed prefixes; one pending landing iff `fill` exists. Also show k, remaining fill time and missing count. | Evictions by reason, rebuilds, p90 by risk band, oldest waiting request and landed PRs per push |
| `deployBatches`, `deployRequests`, `emergency` | From [production.snapshot](../src/engine/production.js) `pending`: `Number(ordinary>0)`, `ordinary`, `emergency` respectively. | `size`, `age` in hours, `latest`, freeze, activation lead, failed requests and incident duty |
| `available`, `reserved`, `paid`, `expired` | `ctx.payroll`, not AI Credits. | First exhaustion, budget refusals, clean managed merges and pending work |

Use [production-model](production-model.md) time: sample at
`production-host.js` `receive`, label with airport `at` in hours, keep
the last acknowledged sample until the next reply. `production:changed`
alone misses pending-only changes. Never count a pending Pages job as a
deployment or three coalesced requests as three batches. Do not infer
intra-interval operations from snapshot differences. On airport restart
mark a discontinuity. Show observed production failures separately from
study-only escaped defects.

### Watch and the precision table

Add **proposed** `google.protobuf.Value pipeline = 21;` to `Delta` in
[city.proto](city.proto) after `replay = 20`. No RPC, row, `Npc`, ack,
`episodes` or `TownByte.Watch` change. Define one deeply frozen public
sample `world.pipeline` / `client.pipeline`:

```text
{version:1,serial,at,productionAt,stock,limits,totals,items,runs,groups,
 firstSeq,lastSeq,evicted,rows,limited,omitted}
items[]  = {repo,id,episode,head,opened,route,humanGoal,votes,checks,
            stage,waits,reason,owner,position}
runs[]   = {serial,kind,target,queuedAt,start,due}
groups[] = {id,tail,position,phase,sentAt,expires}
```

`votes` is a count; display public IDs only. `position` is one-based
within the admitted queue. Use null for absent values. `firstSeq` and
`lastSeq` bound the transmitted rows, both null when empty. `evicted`
counts rows lost to ring rotation, not public sample trimming.
`limits` carries slots, build concurrency, merge limits, k and fill deadline.
`totals` contains the public cumulative flows above, never the defect
ledger. `items` covers open/draft pulls in ID order, runs in scheduling
order and groups in queue order. Show the primary stage in order draft,
repair, required PR CI, outstanding route, blocked stack/adoption,
integration, ready; show concurrent waits separately. Without `explain`
or an active synthetic board send null (recorded replay excepted).
Preserve exact stock; bound public detail to 128 items, 128 runs,
100 groups and newest 32 rows. Trim oldest trace rows then list tails
in order runs, groups, items to 128 KiB UTF-8 JSON. Set `omitted` to
counts cut from each list, `limited` true iff any were cut. Never
present partial lists as full totals. No private save in a replica.

* [Server snapshot and delta](../src/engine/net/server.js): replace on
  public content change (excluding `serial` and `at`), not every render.
  Increment sample serial on change; timestamp the cut, not a heartbeat.
  Send whole on full or changed
  relative to that watcher's **sent** cursor, even at identical document
  revision. Respect four credits and coalesce to latest. Reconnect with a
  full replacement. [Client onDelta](../src/engine/net/client.js) retains
  absent partial fields, clears explicit null, resets on full, validates
  bounds and freezes before notifying proposed `pipeline:changed`. No
  prediction from pending ops. Detect row sequence gaps separately from
  the 256-event ring's `dropped`. Update the [server profile](../skills/repotown/references/city-server-spec.md#5-watch-and-flow-control)
  with schema and tests in the same change.
* [capture and createTraceReplay](../src/engine/trace.js) store the public
  sample at each recorded cut and expose it on seek. Label town totals
  versus filtered targets; never join a historical frame to current
  stock. [replayTrace](../src/engine/trace-view.js) scrubs recorded frames,
  not the running world. Preserve recording bounds, mark gaps. No synthetic
  explanation for an imported GitHub event.
* Extend `TABLES` / [createCityDatabase](../src/engine/minimap.js) and
  [feedAnalytics and cityData](../src/engine/view.js) with proposed
  `pipeline` (one row anchored to `HALL`, flattened stock and limits),
  `pipelineItems` (target rows) and `decisions` (seq, target, actor,
  gate reason, outcome and numeric deltas). Pass the same sanitized rows
  through `worldState` in [analytics.js](../src/engine/ui/analytics.js);
  refresh on sample replacement even without a world revision. Empty
  tables on null. Do not overwrite existing `queues` or `production`.
* Use existing [contribution points](../skills/repotown/references/contributes.md#choose-a-point):
  `dashboards` table panels and `metrics` for trends, `city.bars` for
  runner pressure at Town Hall and unresolved review demand on pulls,
  `minimap.layers` for locating blocked targets. Pair counts with units
  and text, not color alone. Add a read-only **Delivery** panel beside
  WebGL via [dashboardOverlay](../src/engine/ui/dashboard-overlay.js)
  for sortable item/run/group detail and rule timeline, not a second
  simulator. Show time, repository, PR/head, route, actor/rule, reason,
  queue position, age, checks, votes/goal and before/change/after.
  Default oldest first, ID then seq ties; filter by stage, actor or PR.
  Selection focuses the existing building and vice versa; missing targets
  remain historical text. Keyboard rows, labeled sort order, focus return,
  narrow layout, localized labels, [semantic tones](../skills/repotown/references/branding.md).
  Opening hint: "Pick a waiting PR; follow its last decision." At episode
  end compare opening/final stock, longest waits and counter-metrics;
  let the player inspect the blocking rule without replaying commands.

## Verification

These are obligations for the implementing changes, not completed checks.
Use [StateByte for local transitions, TLC for interleavings](../CONTRIBUTING.md#small-behavior-specs).
New machine names below denote **future** files, not links to existing
artifacts. Put TLA+ modules and matching `.cfg` files under `spec/`.
For the proposed StateByte machines use `merge-group.sb.json` beside
`agent-session.sb.json` and `RecipeSample.sb.json` beside `ReviewGate.sb.json`.

| Machine and finite configuration | Transitions and checks to require |
| --- | --- |
| New `MergeGroup` StateByte JSON in `src/engine/playbooks/`, runtime adapter like [coding.js](../src/engine/playbooks/coding.js) | Start `requested`. `missing` to waiting for timeout; `queue` to queued, `grant` to running, `pass` to green, `commit` to landed. `fail` only from running; `timeout` from missing, queued or running to evicted; `invalidate` from every nonterminal state including green to cancelled. Terminal landed, evicted, cancelled. Set `started` on grant, `passed` on pass. Forbid green without started and landed without passed. Reach missing timeout, cancelled green, failure and landing. Rebuild creates a new machine. |
| New `CityIntegration`, `SPECIFICATION Spec`, three entries, heads 1..2, two build credits, slots 1 then 2, min/max 2, fill 1 tick, timeout 2, one replacement and one external base write | Variables: waiting sequence, queue, prefix generations, slots, clock capped at 6, base, evidence, landed, charged. Interleave request, dispatch, grant, pass/fail, timeout, remove, replace, invalidate, promote, land and stale result. `INVARIANTS Capacity UniquePrefix CurrentEvidence Once` (bounds, unique H, exact base and ordered predecessors, no duplicate landing/charge); `PROPERTIES PrefixOnly NoStaleCommit` (each landing removes only a valid green front, invalidated results cannot write). Include another kind of runner work. Check a separate closed two-entry, all-pass, sufficient-timeout configuration with weak fairness of grant, finish, clock and commit for `Drains`; no general eventual-merge claim. |
| [CityCheckTime](CityCheckTime.tla) / [config](CityCheckTime.cfg), [CityAdoption](CityAdoption.tla) / [config](CityAdoption.cfg) | Insert `queued` with bounded wait 0..2 before each timed CI attempt, shift service origin on grant. Preserve `Frozen`, `Accounting`, `RetryPolicy`, `Requote`, `NoFeedback`, `OnlyByRequest`, `Done` under fair grant. Split adoption authorization from landing; `Ledger`, `Evidence`, `MergeGate` plus `NoEarlyCredit` through `Resume`, rejection and eviction. |
| New `CityOverlap`, `SPECIFICATION Spec`, two pulls, two paths, two repositories, heads 1..2, boolean hit, one retry | Open, stage, invalidate, retry, revise, replace, merge, close. Track exposed and charged H pairs and outstanding work. `INVARIANTS SamePath AtMostOnce` (charged subset of co-active same-repo overlaps; charges equal unique hits); `PROPERTIES MergeOnly RetryStable` (only real merge adds work, unchanged pair retains ticket). Explore both merge orders and disjoint scope. |
| [CityReview](CityReview.tla) / [config](CityReview.cfg), [CityFlow](CityFlow.tla) / [config](CityFlow.cfg) | Keep two humans, two slots, budget 3; sweep quorum 0, 1, 2 and four routes. Add propose, arbitrate, bot post, notification, head replacement and merge. Check `Ledger`, `Policy` against human goal, `OffDuty`, `Payment`, new `BotCannotVote`, `LosingBidFree`, `ProtectedMerge`. In CityFlow let a routine bot notice defer or interrupt once, allow one cancelled review and replacement; index `Eligible` by head. Preserve `Bounds` and `ActionSafety`; restate `Progress` for non-cancelled requests only under finite demand and fair scheduling. Test resumed implementation and blocked stale verdict. |
| New `RecipeSample` StateByte JSON in `spec/` | Start collecting; classify one human/automation/unknown row, optionally truncate, finish or abort on quota/error, emit only from validated complete or flagged-truncated sample. Boolean `human`, `counted`, `truncated`, `rate`, `aborted`; forbid counted without human, rate with truncation, output after abort. Reach bot-only, empty, truncated and emitted human examples. Check numeric estimators in Node, not StateByte. |
| [CityWatch](CityWatch.tla) / [config](CityWatch.cfg) | Retain two clients, two keys, window 2, three changes. Extend sample with independent pipeline serial 1..3, payload null or two stock values, suffix length 2. Interleave replacement without row change, trim, disable, disconnect and reconnect. Preserve `StreamSafety`, `DeletionSafety`, `Convergence`; add `SampleCut` (one sent cut, missing retains, null clears), `GapVisible` (no contiguous claim over a missing seq). |

Keep [CityCoding](CityCoding.tla) for isolated checkout semantics; do
not weaken its required-CI invariant or reinterpret the example
[ReviewGate](ReviewGate.sb.json) as the scheduler. Run `npm run statebyte`
and TLC per [CityCoding reproduction](CityCoding.md#evidence-and-limits).
Require reachable witnesses for each failure and recovery path, terminal
stutter, no unexplained deadlocks or invariant violations. Preserve shortest
counterexamples as engine fixtures. No finite proof of stochastic calibration,
worker ordering or player comprehension.

### Implementation tests

Build first (`npm run build`), then `node --test` with affected files.
Use synthetic fixtures, manual time and injected responses, never live
writes. Browser skips are not evidence of passing browser scenarios.

| Existing test targets | Required regressions |
| --- | --- |
| [Playbooks](../test/playbooks.test.mjs), [engine](../test/engine.test.mjs), [StateByte](../test/statebyte.test.mjs) | A/B witness with one and two slots; C invalidated after B removal; out-of-order green, exact deadline tie, missing trigger, one PR rerun, superseded push, cancellation during queue wait and service. Min greater than credits, fill timeout, aged risky request under continuous cheap arrivals. Test adoption, source pins, no duplicate linked closure/push or manual bypass. Compare traces after save at every phase and reject corrupted owner, time, prefix or reservation. |
| [Playbooks](../test/playbooks.test.mjs), [playbook UI](../test/playbooks.browser.test.mjs) | Same region across repos/domains, duplicate exposures, zero/full tickets, replacement with identical branch, pair symmetry and same-batch rework. Test all route/quorum cells, only contributor available, bot during emergency, expired briefing, focus deferral, parked claim through shift and reload, simultaneous bids with one affordable seat, receipt expiry and tie. Check preview purity, locked editor, real rule labels and actual merge button state. |
| [Scanner](../test/scan-town.test.mjs), [play page](../test/play.browser.test.mjs) | Mock every endpoint and pagination header. Bot-only and all-unknown inputs, Copilot typed User, self-comments, equal times, bot then human, reopened/closed without response, null size, cutoff boundaries, duplicate pages, truncation and reserve mid-detail. For 1..10 seconds expect 5/8/9. Check tied quantiles, missing strata, byte cap, no identifiers, deterministic URL/import/save round trip, malformed version and nonmonotone series rejection. |
| [Production](../test/production.test.mjs), [network](../test/net.test.mjs), [room](../test/room.test.mjs), [history](../test/history.test.mjs) | Three ordinary requests give one batch; emergency independent; worker lag, freeze, failure and reset. Check field 21 and same-revision delta, no-credit coalescing, null, reconnect, gaps, immutable replacement, untrusted transaction rejection, replay/history and private-field absence. |
| [Trace](../test/trace.test.mjs), [analytics](../test/analytics.test.mjs), [trace UI](../test/trace.browser.test.mjs), [city UI](../test/city.browser.test.mjs) | Reconstruct stocks across nested transitions, trace wrap and dropped events. Check seek, slice, local/replica SQL and visible counts at the same cut, partial-list labels, linked keyboard navigation, narrow/high-contrast layout, stable sorting and no mutation. Toggle recording, table and camera independently: same decisions, draws and final state excluding observation fields. |

## Paired studies

For a single objective with dependent child work, see the implemented
[`decomposition` ODD+D](empirical/decomposition.md). It uses these same
claim, overlap, review and integration systems; the parent is the unit
of replication and value.

Follow [experiment memory](experiments/README.md#format-v1). Extend
[run and contrast](../scripts/playbook-study.mjs) and `simulate` in
[experiments.mjs](../scripts/experiments.mjs) before recording; the current
driver rejects new experiment selectors. Use proposed `experiment` values
`integration`, `overlap`, `routing`, `assignment`, `recipe`, `explanation`.
Keep [runFlow](../scripts/flow-study.mjs) and existing records unchanged.
Add [study tests](../test/playbook-study.test.mjs) for `pack`, `unpack`,
`show` and exact `replay`. Never commit fabricated results, individual
player records or mined events. For the new selectors update `ratesFor`
to use `managedMerges` as the escape denominator and relax `simulate`'s
all-managed assertion to `0 <= managedMerges <= merges`. Keep the old
denominator and assertion for existing records.

For each selector use 32 fixed exploratory seed strings
`extensions-v1-<selector>-0` through `-31` in numeric order. Pin revision,
Node version, all overrides, external input order and horizon. Unless
specified, use `studyWorkload(false,24)` (ten developers, twenty starting
PRs), Monday 09:00 through Saturday 09:00, step 0.25, 400 weekly coins,
review priority 12, one coin, one required approval, assigned review,
repair, code and delegation. Use the same IDs and inputs within a pair.
For timed CI omit supplied greens and configure build/test on
`pull_request`, `merge_group`, `push` in **all** integration arms. Keep
triage off except the named rerun contrast. Do not compare unlike horizons.
For recipes map each seed string to `draw(2**32,seed,"world")`. Use the
same generated IDs and size-band tickets across timing arms. Compute the
pooled first-response median and holdout p90s directly from the synthetic
fixture events, not by averaging component quantiles. Require at least ten
observations per component per band in both fixtures for the primary
comparison; test sparse fallback separately. For turnover choose the most
completed human verdicts in the first 48 hours of the board control,
tie by ascending ID. Stop new bids only, never void earlier votes.

Use one new dated JSON record per question under `spec/experiments/`;
store raw aligned numeric columns, `merges`, `managedMerges`, `escaped`,
missing = null. Keep censored counts. Run `record`, `show`, `replay` via
`node scripts/experiments.mjs` from a committed implementation. Require
exact control replay with features absent and save/reload equivalence for
board-only scenarios. Abort on world errors, nonfinite output, payroll
imbalance, double settlement or broken [quality ledgers](change-risk.md).
At each cut per kind:

```text
requested runs = queued + running + completed + cancelled
runner seconds = completed service + cancelled service + current elapsed service
accepted queue requests = waiting + admitted + removed + landed PRs
issued = available + reserved + paid + expired
```

Use treatment minus reference, with `contrast`'s 1,000 deterministic
whole-seed resamples and 95% percentile intervals. Recompute pooled ratios
inside each block; report contributing pairs, raw denominators and missing
intervals. For a fixed cohort charge the horizon minus origin for each
unserved item (including abandoned); show served-only p50/p90 and still
waiting ages separately. Count escapes per 100 **managed** merges and
affected merges separately. No rate for zero exposure.

| Question and matched arms | Primary comparison | Counter-metrics and falsifier |
| --- | --- | --- |
| Integration: direct unbounded, direct 2 slots, FIFO 2 slots with `autoEnter`, concurrency 1 vs 4; then 1/4/8 slots, min/max 2/4 with wait 10, risk vs FIFO, aging 30/120, triage on/off separately | Does 4 vs 1 credit at two slots reduce mean capped opening-to-merge seconds for the starting 20? Also isolate runner wait with fixed simultaneous requests. | Runner utilization = busy seconds / (slots * horizon), rebuild waste, timeout count, p90 for risk >=4, oldest request, push count, clean delivery. Reject a speed claim if delay moves to the unserved tail or only rises under contention. |
| Overlap: region vs pair, both strengths 0, then age 50/100 and pairing 0/50/100 separately. Replay a fixed sequence of 20 co-active heads with equal breadth, disjoint vs shared paths, then live `sharingPercent` and `briefPercent` both 0 vs both 100 with identical alternatives. | Does coordination reduce collision seconds per starting head under pair age 50, pairing 0? | Exposures by age/author, reroutes, meetings, revisions, merges, burst and escapes. Zero disjoint hits required. If overlap falls only because work stops, reject coordination benefit. |
| Routing: vary engine route human/bot/mixed/none at N=0, then N=1 and 2, `botReadSeconds` 0/60/300. Hold human-authored route fixed. | Does bot vs human reduce completed human review seconds per starting agent PR at N=0? | Actual votes, agent drafts, eligible-but-unserved heads, comment seconds, interruptions, recovery, escapes and closures by reason. Any protected merge short of N rejects the implementation, not just the hypothesis. |
| Assignment: board, expert, load, balanced at fixed pay/priority; repeat at priority 5 then pay 5 separately. Remove the busiest control reviewer from future offers on day three in matched turnover arms. | Does balanced vs expert reduce `sum((reviews_d/totalReviews)^2)`? | Mean E at claim, share of starting paths with fewer than two distinct remaining reviewers, capped first verdict, cancellations, coins, clean merges. Reject diversification if concentration falls by leaving paths unreviewed. |
| Recipe: fixed synthetic dated fixture, current pooled mapping vs human-only mapping, pooled median vs stratified quantiles, bot mixture vs human-only, cap 1/2/4; compare `reference` and `offers` separately. Generate 16 initial pulls per seed. | Does stratification plus mixture reduce mean absolute p90 error in seconds for first-response reference samples against a frozen later synthetic fixture, equally weighted over supported bands? | p50/p75 errors, sample sizes, bot share, fallback and censor fractions, realized verdict waits, backlog. Require exact fixture counts and null handling. No predictive claim if errors persist on holdout or apparent fit depends on dropping sparse bands. |
| Explanation: same input log with capture off, on, and on with slow Watch. Repeat a scripted burst of 20 requests followed by one upstream failure and a deployment freeze. | Zero differences in ordered authoritative actions and final counters. | Missing or misattributed stock changes, gap flags, bytes per sample, peak retained rows and CPU per simulated day. Any decision drift, leaked truth or unmarked loss fails. |

For delivery policy benefits require the full paired interval on the favorable side
of zero, no lower mean starting-cohort completions, no higher capped p90
and no higher pooled escape rate. Otherwise report trade-off, inconclusive
or opposite effect; missing exposure cannot pass. These are exploratory
screening rules, not evidence of equivalence. Freeze candidates and use
fresh seeds with a separately powered plan before changing defaults.

**Player check, not a seed test.** Counterbalance city only, city + table,
and city + table + explanation on matched unseen backlogs. Ask for exact
queued jobs, bottleneck location, the rule behind one eviction and the
next stock change after adding a runner. Record correct answers before
help, time, unnecessary interventions and successful redirections. Compare
within-player accuracy and time separately. Reject the teaching claim if
rule attribution does not improve or precision costs locality. Simulation
replay cannot establish comprehension.

## Delivery order

| PR | Independently releasable scope | Requires |
| --- | --- | --- |
| A | Versioned scan, estimators, size sampling and reference-only comparison, CLI/import documentation | None |
| B | Timed runner pool, accounting, clock and save checks | None |
| C | Pair exposure and coordination controls, same-time staging predicate | None |
| D | Route, quorum, comment and focus integration; optional recipe offer timing | Route independent; offer timing needs A |
| E | Reviewer arbitration, receipts and turnover study | Existing human path; apply D's goal when present |
| F | Required queue, atomic landing, adoption and failure witnesses; then risk admission behind its own option | B and C; use current managed gate, including D when present |
| G | Trace reducer, public Watch sample, protocol model, table and debrief | Baseline board first; add each producer's fields with its PR, null until available |

Each runtime PR owns its formal checks, tests, help, study adapter and
counter-metrics. Coordinate the active save version once across the series.
No migration project, real GitHub operations, workflow installation,
source-text conflict predictor, learned policy, staffing recommendation
or production-worker checkpoint in this proposal.

**Open after the first studies.** Is aggregate suite capacity sufficient
or do parallel job graphs change the bottleneck? Does earlier coordination
transfer beyond shared-path fixtures? Is there enough independent evidence
to model bot findings rather than comments? Would longer follow-up justify
censor-adjusted recipe estimates? Do players need more retained decisions
than the bounded public suffix? Keep the simpler controls until measured.
