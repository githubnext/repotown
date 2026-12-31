# Developer flow: evidence and simulation design

**Flow is a gameplay gate, not a biological requirement.** Real people can
write and review code without experiencing flow. RepoTown uses a task-bound
readiness variable to make acquisition, interruption and coordination
observable. It does not measure a person's mental state, creativity or worth.

## What informed the model

| Evidence | Implication and boundary |
| --- | --- |
| [Altmann & Trafton, Memory for Goals (2002)](https://doi.org/10.1016/S0364-0213%2801%2900058-1) model encoding, interference and cue-driven retrieval and compare predictions with puzzle performance. | Keep a separate trace for each suspended goal. A scalar exponential is a simplification, not their activation model fitted to programmers. |
| [Parnin & Rugaber, Resumption Strategies (2011)](https://www.chrisparnin.me/pdf/parnin-sqj11.pdf) describe navigation and reconstruction of programming context before editing resumes. | Resumption takes work even after switching back. An edit boundary is not a direct observation of thought; do not impose a universal timeout. |
| [Meyer et al., Perceptions of Productivity (2014)](https://www.microsoft.com/en-us/research/publication/software-developers-perceptions-of-productivity/) surveyed 379 developers and observed 11. People valued uninterrupted completion but also felt productive on days with substantial switching. | Changing tools or moving from editing to testing need not abandon the goal. Perception and measured output differ. |
| [Work Fragmentation in Developer Interaction Data (2017)](https://doi.org/10.1002/smr.1839) finds lower observed productivity around fragmentation and in fragmented sessions, with variation by activity and switch length. | Measure intervals and switch duration. IDE trace correlations cannot distinguish cause from difficult work causing more switches. |
| [Züger et al., FlowLight (2017)](https://hasel.dev/new-paper-flowlight-reduces-interruptions-at-work-chi17/) report about 46% fewer interruptions in a field study involving 449 participants. | Make availability visible and actionable. That is not a 46% productivity gain or a coefficient for the simulation. |
| [Abad et al., Task Interruption (2018)](https://arxiv.org/abs/1805.05508) examined 4,910 tasks from 17 developers and surveyed 132. Context mattered; retrospective self-interruptions were more disruptive, contrary to common perceptions. | Track voluntary switches separately. Do not assume they are benign or impose the observed ordering on all populations. |
| [Leroy & Glomb, Tasks Interrupted (2018)](https://doi.org/10.1287/orsc.2017.1184) find that making a ready-to-resume plan can mitigate attention residue under anticipated time pressure. | A checkpoint protects context. This is a proxy, not evidence for a particular decay constant or an explicit model of residue on the next task. |
| [Meyer et al., Today Was a Good Day (2019)](https://www.microsoft.com/en-us/research/publication/today-was-a-good-day-the-daily-life-of-software-developers/) analyze 5,971 responses at Microsoft. Meetings can disrupt development but support planning, specification and release. | Preserve the existing information-sharing benefits of meetings alongside the interruption cost. This is self-report in one organization. |
| [Ritonummi et al., Flow Experience (2023)](https://doi.org/10.1145/3611643.3616263) identify appropriate challenge, motivation, positive developer experience and freedom from distraction as facilitators. | Use existing skill, affinity and task breadth. These are imperfect proxies; challenge is not necessarily monotonically harmful in reality. |
| [Ma et al., Breaking the Flow (2024)](https://doi.org/10.1145/3597503.3639079) find different responses to interruption combinations during comprehension, writing and review in a small controlled study. | Separate review and implementation thresholds. Neither their ordering nor a hard threshold follows from the experiment. |
| [Ritonummi et al., Different Types of Flow (2024)](https://aisel.aisnet.org/icis2024/isdesign/isdesign/2/) distinguish collaborative and individual flow in 25 interviews; interruptions sometimes advance work. | Related assistance can preserve focus. There is no shared team mind or inferred collaborative bonus. |
| [Ritonummi et al., Temporality in Flow (2025)](https://aisel.aisnet.org/icis2025/isdesign/isdesign/1/) use 25 interviews to distinguish temporal alignment and friction, deep and iterative flow. | Compare batching and waiting together. The qualitative orientations are not duration distributions or additional simulated states. |

## Engine contract and uncalibrated choices

The board still arbitrates offers, reserves pay, moves residents and validates
the live revision before settlement. A mind is orthogonal to the physical
route and the existing DeveloperTask, DeveloperCoding and AgentSession
machines. Identity includes repository, target, opening episode, head and
action. Local thinking, edits, documentation/assistance on the same target,
test writing, checks and debugging share context. A new PR revision or a
review of another developer's work cannot borrow it. A PR review decision
still comes from the existing checks, findings and contributor rules.

### Human accounting boundary

The attention scheduler projects each selected interval's human jobs and
organization-project participants before updating their existing counters.
Agent execution and CI are not human occupancy. Travel occupies a resident
but is excluded from the historical supervision `humanSeconds`; project
time is included in actor seconds and invested time, not `humanSeconds`.
Flow acquisition and recovery are included in human job time, while flow
counters describe cognitive state, not extra time to add to that work.
Supervision load and unattended time count session demand and may exceed
one person's elapsed time. Steering includes reconstruction; neither is
an additional charge to human job time.

An organization project reserves both participants against human jobs even
while an interruption prevents the project from advancing. Once both are
available, project time advances once and charges each participant once;
the reserved job keeps its remaining work and resumes after the project.
The end-to-end scheduler regression compares this with an otherwise identical
unreserved job and checks interruption and mid-project save/restore. This
characterizes existing behavior without changing the model or random streams.

#### Fractional production capacity is not a shared human clock

The production host publishes the latest engineer `efficiency` as a
dimensionless capacity. The world runs playbooks before advancing production;
production samples at 15-minute intervals, so capacity is the latest published
sample, not a simultaneous per-second reservation. Under ordinary monitoring,
efficiency is `(1 - monitoring) * (1 - 0.6 * fatigue)`; it is not always
the complement of operational time. Production `operationalHours` is an
independently accumulated model quantity in hours: for example monitoring
adds `monitoring / 4` per production step, with separate response, observability
and rollout charges. Production `featureHours` is another production-model
quantity, not the playbook's completed work.

For an eligible human job, positive capacity admits the full scheduler interval.
The actor's daily-reset `seconds` and supervision `humanSeconds` (excluding
travel) count elapsed seconds, as do the applicable flow, productive, review,
steering and repair clocks. Cognitive exposure instead uses capacity rounded
to hundredths with a minimum of one; productive work units use
`max(1, round(speed * capacity))` per second for unassisted jobs. Assisted
execution has its own rate and is not human occupancy. An organization project
similarly tests positive capacity for each employed participant, then reduces
its integer `left` by full elapsed seconds and increments `invested` and each
participant's actor seconds by full elapsed seconds. A project reserves both
participants against human jobs, so project and job charges for the same
participant do not overlap in that scheduler, although independent agents can
continue.

The seeded native-world regression `fractional-human-clock` characterizes
the remaining cross-model overlap: with no fatigue, monitoring `.5`, a
900-second interval of in-flow coding consumes 45,000 work units at speed
100, records 900 productive, actor and human-engineering seconds, and adds
0.125 operational hours (450 seconds). During a subsequent 900-second
mentoring interval, the project advances 900 seconds, charges each of two
participants 900 actor seconds and increments invested by 1,800 person-seconds;
the owner's job and human-engineering clock do not advance, while production
again adds 450 operational seconds. Thus the separately recorded 900 + 450
exceeds 900 elapsed seconds for the owner. This is a comparison of overlapping
model counters, not proof that either is a disjoint human-occupancy measure.
The board-only test restores project and actor clocks, not production.
Use the [host checkpoint](modeling-inventory.md#phase-2f-continuation-contract)
to preserve production time and fractional credit too. Neither establishes
identical cross-model replay.

No automatic correction is justified by these counters alone: treating
efficiency as time allocation rather than effectiveness would change existing
work, project, fatigue and study semantics, and neither the historical overlap
nor the intended split is recorded. Project `left`, `invested` and actor
seconds are validated as safe integers, so multiplying them by arbitrary
capacity is not a safe accounting-only change. A future **versioned model and
save migration** must explicitly choose the meaning and priority of production
and project/job claims, multi-person project progress, time resolution and
rounding or fractional representation, and worker synchronization and durable
state. It must preserve or label old cumulative measures and define a
cutover without inventing their missing overlap, then validate conservation
and matched-study effects from that cutover. Until then no shared human-clock
conservation invariant is claimed.

#### Integration contract for a future shared clock

This is a proposed integration contract, **not an implemented policy or a
new ledger**. The requested conservation requirement does not specify how
to trade a page, monitoring, a meeting, a project and a job against one
another, nor how fatigue affects time versus output. Selecting a versioned
allocation policy now would invent those assumptions. In particular, do
not use `1 - efficiency` as operational occupancy: fatigue lowers
efficiency without adding operational hours. The `fatigue reduces effective
capacity` regression demonstrates this even for a non-owner.

The inputs must distinguish an interval's operational *claim* from
effectiveness and from cumulative `operationalHours`. `staff` charges
monitoring, response and recovery differently; observability maintenance
and investigation and human rollout approval subsequently alter the same
engineer. For example, approval currently charges `dt * (1 - monitoring)`
rather than the remaining effective hours. These existing quantities are
model outputs, not a proven disjoint partition. Passive observability
suppresses incident response and investigation but still calls `staff`,
including monitoring. The production feedback workload independently spends
`featureHours`; it is not the native playbook scheduler. A native-world
policy must not silently change this standalone workload or claim it has
been reconciled.

A candidate policy needs, at minimum:

1. A versioned, explicit interpretation and priority for monitoring,
   incident response, maintenance, investigation, rollout approval,
   meetings, travel, project participation and jobs, including off-duty
   pages, recovery, fatigue, waiting and independent agents. Specify what
   happens to each deferred action and whether monitoring is continuous,
   interruptible or discretely scheduled. Separate elapsed occupancy from
   work effectiveness; do not apply fatigue or monitoring twice.
2. One time coordinate and boundary rule. Production advances in 0.25-hour
   steps; the playbook scheduler uses integer simulated seconds and may
   split at deadlines. The world runs playbooks first and applies the latest
   published production sample, initially efficiency 1, then advances
   production. The initial-efficiency regression characterizes the first
   900-second sample boundary; it does not assert an allocated reservation.
   A tick may cross multiple production
   boundaries; sampling only the final value cannot recover their claims.
   Define exactly when commands and claims take effect and synchronize the
   worker before either side commits overlapping work. A delayed worker
   result cannot be retroactively treated as a reservation.
3. Atomic allocation for every employed participant in a project. A
   two-person project advances only by the common granted time, charges each
   participant once, and retains its reservation and remaining work when
   either cannot participate. Define the existing behavior for an unemployed
   participant explicitly rather than implicitly charging them. Preserve
   independent agents and CI. Choose a deterministic resolution and rounding
   rule that handles arbitrary configured monitoring and different step
   sizes; persisted project `left`, `invested` and actor seconds currently
   require safe integers. Do not round each participant independently into
   inconsistent project progress.
4. For each person and half-open interval, a disjoint allocation whose
   nonnegative occupied durations total at most the elapsed duration.
   Unallocated time is not automatically productive work. Existing actor,
   supervision and production counters are projections with different
   scopes, not operands in this invariant; project invested time is
   person-time. Reuse the scheduler's selected work and production's
   authoritative state, with no second cumulative charging ledger.

The following sequence is independently reviewable but is **not** a claim
that any step already implements conservation:

1. `src/engine/playbooks/on-call.js`, `src/engine/production.js`: specify
   and expose the selected policy's per-interval claims at the point where
   staff, approval and observability decisions are actually made, including
   exact ordering and capacity units. Retain the old production model for
   historical/standalone workloads unless a version explicitly changes it.
   Public snapshots or differences of cumulative counters are insufficient.
2. `src/engine/production-host.js`, `src/engine/production-worker.js`,
   `src/engine/world.js`: integrate the same boundaries and allocation
   decisions for local and worker execution. Include pending commands,
   interval remainders, initial sample and multi-step ticks; neither advance
   playbooks on stale claims nor execute worker side effects twice.
   Script credit and portal eligibility also use capacity and need an
   explicit policy, rather than accidentally inheriting a new meaning.
3. `src/engine/playbooks/attention.js`, `simulation.js`, `organization.js`:
   apply granted intervals to selected jobs, meetings and jointly scheduled
   projects, including focus, travel, steering, interruptions and completion
   deadlines. Update existing counters only when their documented activity
   actually occurs. Audit integer validation and overflow before changing
   the resolution. Preserve portfolio leases and calendar boundaries.
4. `src/engine/production.js`, `production-host.js`, `picker.js`,
   `mount.js`, `world.js` and any other native-world save consumers: persist
   and restore the policy version, authoritative production state, pending
   host/worker work and boundary remainder atomically with the playbook
   checkpoint. Ensure autosave notices production-only changes. Current
   native worlds explicitly disable the standalone production command
   journal; even standalone `save()` requires rollout or observability.
   Its replay also reconstructs RNGs and the observation queue, so saving
   the public snapshot alone is not equivalent. Either extend that journal
   with bounded replay and a consistent worker checkpoint, or design a
   validated full private snapshot; compare size, replay cost and correctness
   before choosing. Structural limits alone are insufficient: a prototype
   round-tripped negative engineer `operationalHours`. Require resource and
   reference validation before accepting private continuation state.
   Script coroutine/random-state replay is a separate
   existing limitation and must not be presented as solved by production
   persistence.
5. `test/production*.test.mjs`, `test/attention-accounting.test.mjs` and
   relevant save/worker tests: compare local and browser-worker outcomes
   with delayed replies; test zero, full and fractional monitoring, fatigue
   without monitoring, response, observability and approval, passive mode,
   calendar and rotation edges, initial and multi-boundary ticks, and
   arbitrary step sizes. Test simultaneous projects with unequal participant
   availability, interruption, cancellation and completion. Assert the
   interval invariant and unchanged agent/CI independence, then save at and
   between boundaries with queued commands and compare uninterrupted and
   restored trajectories. Test malformed versions, remainders and
   checkpoints, and verify standalone workload behavior under its version.
   Compare matched native workloads and disclose changes in throughput,
   operational work, project time and fatigue rather than interpreting
   conserved time as an empirical productivity gain.

For older city saves, either continue the legacy policy and label its
overlapping counters, or require an explicit forward-only cutover after
production persistence is available. The latter must record the boundary,
preserve old totals as legacy observations and apply the new invariant only
after it. If production state is absent, restoring a new production instance
is a discontinuity, not a reconstruction; require an explicit restart or
reject exact-continuation requests. Never subtract historical counters to
invent the missing allocation. Existing saved Study results similarly retain
their original semantics.

Project participation currently increments actor seconds without updating the
actor's last-active timestamp; ordinary jobs update both. Lifecycle dormancy
can therefore treat sustained project work as inactive. Changing that behavior
would alter lifecycle outcomes and requires a separately characterized model
revision rather than an accounting-only refactor.

These observations cannot reconstruct a complete historical human-time
partition. In particular, completion-time developer activity observations
may apportion effort across activities, while retained history is bounded;
the cumulative activity totals do not retain their overlap with scheduled
travel, focus, meetings, projects or interruption intervals. Duty and
blocked counters also have different eligibility and overlap rules. Without
per-interval provenance, subtracting or summing these measures would invent
quantities. The scheduler projection is ephemeral; it neither backfills
history nor introduces another charging ledger.

1. **Available** has no cognitive task. Setup and travel alone do not earn
   flow. A cognitive phase starts **concentrating**, or **recovering** from a
   matching trace. Recovery progress is the fraction of the gap from the
   resumed level to the threshold closed so far.
2. With effective seconds `s`, `F = 1 - (1 - initial) * exp(-rate * s)`.
   `rate = (0.6 + skill/200 + affinity/500) / (60 * focusMinutes * sqrt(regions))`.
   On-call capacity incorporates monitoring, rest and fatigue. Affinity
   approximates interest; no independent energy or motivation meter is added.
   `expm1` evaluates the level from the fixed origin. The scheduler uses
   `log1p` and integer capacity-hundredths to stop at the first eligible
   simulated second, not charge the whole frame as productive. A retained
   level already above threshold takes one simulation second to reactivate.
3. **In flow** admits productive work only on that exact task. Maintenance
   uses the same curve, with no multiplier or expenditure of flow. Developer
   review validation, repair and local coding phases are gated even when a
   custom rule contains no focus decisions. Agent execution, navigation,
   creating an empty draft, routine messages, assignment, marking ready and
   merging do not inherit that requirement. Scripted developer and reviewer
   coroutines use the same rate and threshold before edits and verdicts;
   the queue, checkpoint policies and time accounting belong to the board.
4. **Interrupted** retains `F * (1 - severity)` once. Base demand is 0.65
   for review and 0.4 otherwise, plus up to 0.2 for the first expected hour;
   emergency demand is 0.9, shift end zero. Multiply by 0.8 outside flow,
   0.75 for a planned checkpoint and 0.2 for a forced related switch;
   clamp to [0,1]. Ordinary related help consumes the requested time but
   does not suspend. Emergency response skips checkpointing. Severity
   represents immediate distraction, not the subsequent time away.
5. A suspended trace at age `t` seconds retains
   `C = postImpact * exp(-ln(2) * t * factor / (60 * contextHalfLife))`;
   factor is 1 or `1 - checkpointPercent/100` when checkpointed. Retrieval
   is lazy. Interrupted implementations keep their work and payroll
   reservation; return travel does not count as recovery. Completion or
   cancellation releases that task, not another parked claim.

The finite memory budget is two traces (implementation and review), 16
history rows, 16 timed requests and the oldest 16 deferred review offers per
resident. Timed overflow drops a routine request first, protects emergencies
and records drops. The board, not this sample, owns the complete PR backlog.
Deferrals count transitions for each recipient, not unique PRs. Waiting age
uses the head opening for offers and arrival time for messages. Issue lead
time starts at board observation, not the historical GitHub creation date.

## Verification boundary

[CityFlow](CityFlow.tla) abstracts a single developer, a finite implementation,
one review with at most one cancellation and replacement, and a routine bot
notice that may defer or interrupt once. `Eligible` distinguishes the review
heads. `Bounds` and `ActionSafety` check state and step invariants,
including protection override, preservation on related interactions, and
exclusive task-specific commits. Invalid proposals must leave work and
context unchanged. Every nonterminal state enables a scheduling action.
`Progress` assumes weak fairness of the work scheduler and finite demand.
Cancellation releases only the old head's obligation. A stale verdict
cannot spend replacement flow; resuming implementation restores only
its own remaining checkpoint.
Terminal states explicitly stutter.
TLC 1.8.0 checked 788 distinct states (4,554 generated) and all seven temporal
branches with deadlock checking enabled. Run from `spec`:

```sh
java -cp /path/to/tla2tools.jar tlc2.TLC -workers 1 -cleanup CityFlow
```

For shortest witnesses, check the negation of each predicate as a
temporary invariant. `Eligible(Review(2)) /\ event = "stale"` reaches
a blocked old-head verdict with the replacement still in flow.
`head = 2 /\ Review(2) \in done /\ event = "resume" /\ level > 0`
reaches implementation recovery with a nonempty checkpoint.

This is not a refinement proof of floating-point JavaScript. Engine tests
exercise actual remaining units, protected requests, replacement heads,
return travel, saved claims and migration. No eventual-service guarantee
applies to a perpetually closed gate, sustained overload, absent skills,
exhausted payroll, permanent red CI or an unfair custom policy.

## Current-engine replay and Clover claims (2026-12-28)

The [new record](experiments/2026-12-28-flow-claims.json) repeats all 23
original arms on the same 16 seeds at `110a3194` (Node 26.15.1). Five
additional arms enable `clover: true` for protected, immediate, batched,
WIP 1 and frequent requests. Nearby developers can hear a claim and
temporarily avoid its target. This is a feature toggle, not an estimate
of the effect of hearing any particular message.

| Five-day comparison | Mean paired merges [95% bootstrap interval] | Capped wait change (hours) |
| --- | ---: | ---: |
| Immediate vs batched | +3.94 [2.63, 5.25] | −4.59 |
| Immediate vs batched, Clover on | +4.00 [2.69, 5.31] | −4.63 |
| WIP 1 vs 9 | −4.06 [−5.38, −2.81] | +11.26 |
| WIP 1 vs 9, Clover on | −4.06 [−5.25, −2.88] | +11.13 |
| Clover on vs off, protected | 0.00 [−0.19, 0.19] | +0.13 |

The protected reference fell from 18.75 to 11.06 merges even with Clover
off. Immediate review still drained more backlog than batching, but the
human submission difference narrowed from −2.50 to −0.25. Turning Clover
on changed at least one recorded outcome in 12 of 16 protected towns
without changing mean merges. Do not attribute cross-version drift to
Clover or count reused seeds as independent validation.

```sh
npm run build
node scripts/experiments.mjs show 2026-12-28-flow-claims
node scripts/experiments.mjs replay 2026-12-28-flow-claims
```

## Historical paired experiment

The [record](experiments/2026-12-16-flow-policies.json) contains every
setting override, ordered seed, measurement, source commit and Node version.
From the checkout root on Node 26.15.1+:

```sh
node scripts/experiments.mjs show 2026-12-16-flow-policies
# Replay only at the source revision recorded in that archive.
node scripts/experiments.mjs replay 2026-12-16-flow-policies
```

`show` compares each arm to `protected`. For another pair use
`contrast(unpack(record)[control], unpack(record)[treatment])` from
`scripts/playbook-study.mjs` and `scripts/experiments.mjs` respectively.
`replay` checks the actual observations, not rounded summaries. See the
[authoring guide](../skills/repotown/references/playbooks.md#protect-developer-flow)
for the policy grammar and configuration bounds.

**Design.** 16 distinct synthetic seeds, 23 arms, 368 runs. The reference
starts Monday at 09:00 with 20 green PRs and 24 issues, ten developers,
one PM, 400 weekly coins, distributed review, delegation, checkpointing,
availability-aware assignment and a WIP cap of nine. It uses the standard
four-minute base CI duration plus overhead. The common workload retains
steering proficiency but uses generated domain skills rather than a fixed
specialist roster. The study disables Clover claim broadcasts to reproduce
the original workload, which predates them. Each run lasts five simulated days except the two
incident arms (12 days to cross a rotation). Compare only like horizons.

Within each seed an independent arrival stream offers urgent five-minute
requests to uniformly sampled developers, on average four per workday
**team-wide**. Quiet removes only these injections, not scheduled meetings,
CI, reviews, incidents or agent steering. The high-volume arm averages 24.
Related help targets the current task if any. Source alone confers no
benefit: the same urgent question and agent notification streams have
identical results. Disabling delegation also changes the work mix.

**Effects.** Mean paired differences (first minus second). Brackets are
95% percentile intervals from 1,000 deterministic resamples of intact
seed pairs, not independent PRs. Wait is time to first completed review
across the starting PRs, charging the horizon for every unreviewed PR.
Recovery is summed across developers. Positive wait or recovery means
more delay. These exploratory intervals do not adjust for multiple tests.

| Contrast | Merges [95% interval] | Capped wait (hours) | Recovery (hours) |
| --- | ---: | ---: | ---: |
| Frequent vs quiet | +0.25 [-1.13, 1.56] | -3.00 | +1.97 |
| Immediate vs 13:00–14:30 batch | +1.25 [0.63, 1.88] | -6.33 | -4.34 |
| Two dedicated reviewers vs distributed | -11.69 [-12.81, -10.38] | +27.51 | +0.24 |
| Checkpoint vs no checkpoint | +0.19 [-0.19, 0.56] | -0.43 | -1.74 |
| WIP 1 vs 9 | -12.06 [-14.06, -10.31] | +33.37 | +0.67 |
| CI 20 vs 4 base minutes | +0.56 [-0.50, 1.56] | -0.67 | +0.31 |
| Related vs unrelated, frequent | -0.75 [-1.75, 0.25] | +3.49 | -2.03 |
| Random incident owner vs weekly rotation | -0.13 [-1.00, 0.75] | -1.62 | +0.18 |
| Availability vs load-only assignment | +0.19 [-0.13, 0.50] | +0.24 | -0.15 |
| 24 vs 4 agent notices | 0.00 [-1.44, 1.50] | -2.93 | +1.45 |
| Delegation vs none, quiet | +1.44 [0.56, 2.31] | +8.15 | -1.18 |
| Ten vs six developers | +7.31 [5.81, 8.75] | -17.26 | +3.53 |
| Four vs one region | -14.50 [-15.69, -13.44] | +34.22 | +6.10 |
| Focus time scale 24 vs 6 minutes | -1.31 [-2.00, -0.56] | +3.17 | +17.40 |
| Context half-life 30 vs 90 minutes | -0.13 [-0.38, 0.13] | +0.28 | +0.92 |
| Thresholds 50/35 vs 70/55 percent | +0.44 [0.06, 0.81] | -2.19 | -5.09 |

**What the means hide.** The reference averaged 18.75 merges (median
19, range 14–24), 17.88 clean merges and 52.64% of developer duty time in
productive flow. Immediate review beat batching on merges in 11 seeds,
tied in four and lost in one (paired range -1 to +4). It cut capped waits
by 6.33 hours [3.72, 9.01 fewer] but produced 2.50 fewer human submissions
[1.69, 3.38 fewer]. Its advantage includes draining a pre-existing backlog.
Two reviewers left 15.81 of 20 starting PRs unreviewed on average. WIP 1
left 16 unreviewed while **raising** time in flow by 4.43 percentage
points. The cap also limits review admission, not just new implementations.
These are signs of queue pressure, not proof of indefinite starvation.

High interruption volume increased recovery by 1.97 hours [1.62, 2.36]
and reduced human coding completions by 3.00 [2.50, 3.56 fewer], consistent
with reconstruction and fragmentation costs. Yet clean merges did not
change on average. Total merge differences spanned -5 to +5. Checkpoints
saved 1.74 recovery hours [1.46, 2.02] without a clear merge gain; related
help saved recovery but increased review waits. These directions partly
follow from the assumed mechanics, not independent empirical validation.

The busiest developer's mean interruption count rose from 5.63 to 16.88
between quiet and frequent. Repeated positive losses within an hour for
the same developer rose from 0.38 to 19.50 per team. This measures clustering,
not whether one interruption caused another. The two experienced agent
operators received about 21–23% of interruptions; proficiency is not job
seniority. There was little exposure to incidents (about 1.5 disruptive
pages per team in 12 days). Neither slower CI nor changing incident
staffing showed a clear merge effect. Six and ten developers delivered
about 1.91 and 1.88 merges per person respectively, not a collapse in
team throughput. Mean merges at 0, 4 and 24 injected requests were 18.50,
18.75 and 18.75: no compelling nonlinear benefit from reducing notices.
Changing team size changes recipients, and changing breadth also changes
PR size and overlap. These comparisons are workload-specific, not
calibrated population estimates or recommended settings.

## Simulation cost

On the same macOS host with Node v26.15.0, build each revision once with
`node scripts/build.mjs`, then alternate baseline (`75c50cd`) and flow
(`45c427c`) three times, one process at a time:

```sh
/usr/bin/time -p node test/random-town.bench.mjs --repos 100 --playbooks mixed --seed 42
```

The benchmark runs 30 simulated days, 100 servers, 600 NPCs reported by
the towns and one client. Each round covers a day across **all** towns.
Values are medians of three runs with the full run-level range in brackets.
CPU is process user plus system time; RSS is the whole process high-water
mark, not retained heap per resident.

| Probe | Baseline | Flow |
| --- | ---: | ---: |
| CPU seconds | 71.64 [67.38, 73.40] | 82.66 [76.73, 109.18] |
| Measured wall seconds | 64.82 [61.03, 69.31] | 79.02 [68.35, 110.36] |
| Peak RSS (MiB) | 506.7 [502.6, 514.3] | 508.7 [502.5, 517.6] |
| Daily round p50 (ms) | 2,072 [1,681, 2,192] | 2,508 [2,230, 4,111] |
| Daily round p95 (ms) | 5,002 [3,220, 6,523] | 6,699 [3,760, 7,040] |
| Server step p50 (ms) | 2,066 [1,678, 2,189] | 2,504 [2,227, 4,104] |
| Server step p95 (ms) | 4,992 [3,214, 6,515] | 6,689 [3,754, 7,030] |

The flow runs consumed more CPU in every pair (about 15% higher median)
and used about 2 MiB more median peak RSS. Server work dominated round
time. Even the slowest flow run advanced 600 game seconds in 110.36 wall
seconds. That is aggregate headless capacity, **not** a frame-rate guarantee.
These are end-to-end costs: the policy change also changed the work done
(2,934 versus 2,997 merges, stable within each revision). An earlier
non-alternating pass against `09be4ad` varied from 41.5 to 119.1 wall
seconds with flow versus 38.4 to 41.6 without. Host load and the small
sample preclude a precise overhead estimate. Neither run measures WebGL,
network latency or the later scripted-draft reservation fix.
