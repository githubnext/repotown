# Developer task model

A **task** is a commitment to a target, not a single coding action. An
accepted task keeps its owner, target, rule, price and target head while
the developer moves between actions. Two developers can work on different
issues that touch the same file. Neither sees the other's unpublished edits.

## Assignment and attention (scheduler context)

[The board](../src/engine/playbooks/board.js) selects eligible work from
enabled rules and reserves one seat and its payment at acceptance.

| Task | Exclusive seat | Result |
| --- | --- | --- |
| `code` | Issue, shared with `delegate` | Hand off the issue branch's files. |
| `delegate` | Issue, plus a supervisor session slot | An agent edits autonomously; human verification submits, not approves. |
| `ready` | Draft PR, shared with `review` and `repair` | Mark the same head ready for review without approving it. |
| `repair` | PR, shared with `review`; a session slot too if assisted | Hand off the revised files and settle only the attempted findings. |
| `review` | PR, shared with `repair` | Approve the current head or request changes. Contributors cannot vote. |
| `investigate` | Failure episode on a PR | Record one outcome. Only an explicit `rerun` outcome can request another attempt on the same head. |

A developer has at most one active personal task and one foreground action
at a time. An interrupting repair can park one coding or review claim
without releasing its seat or advancing its work. Autonomous sessions and CI
can progress independently. Briefing,
answering or verifying an agent takes foreground attention away from
personal work. Meetings, off-duty time and on-call unavailability also
pause personal progress. Resume the same job, not a new claim.

## Optional draft handoff

`code` and `delegate` freeze the rule's `draft` Boolean at acceptance.
The default and `false` submit an open PR. `true` submits a draft, ending
the task without releasing the issue for another implementation. The
`town.codeDraft` and `town.delegateDraft` starters opt in independently of
the direct `town.code` and `town.delegate` starters.

The [review gate](ReviewGate.sb.json) permits checks on either path. A
draft waits indefinitely unless someone marks it ready. `town.ready` offers
that action separately, rechecking the target and head at settlement.
`ReadyForReview` in [CityReview](CityReview.tla) changes only draft status:
it supplies no vote, payment, revision or successful check. A draft cannot
have a review claim or votes. No fairness condition requires readiness.

Creation and `ready_for_review` are separate workflow events. Only a
draft-to-open transition emits the latter, once per transition. When both
checks apply to a managed head, a pending opening check finishes first.
An additional ready check runs after success, with its own timing and
flake ticket. A failed check is not a request for another attempt.

## Executable task machines

These [JSON machines](../skills/repotown/references/statebyte.md) are the transition
tables used by the playbook engine, not a second description of its code.

| Task | Outer machine | Local `coding` action |
| --- | --- | --- |
| `code`, personal `repair` | [DeveloperTask](../src/engine/playbooks/developer-task.sb.json) handles preparation, travel and rework. Other personal tasks take its `work` path through validation instead. | [DeveloperCoding](../src/engine/playbooks/developer-coding.sb.json) selects the developer's checks, edits and checks the branch. |
| `delegate`, assisted `repair` | [AgentSession](../src/engine/playbooks/agent-session.sb.json) handles briefing, an optional question for delegated issues, configured CI and human verification. | [AgentCoding](../src/engine/playbooks/agent-coding.sb.json) writes and runs automated tests regardless of the supervisor's preferences. |

For [managed PR repair](CityRepair.md), a finding supplies the edit work
instead of the rule's sampled duration. A batch shares one coding loop.
Human edits and review passes need focus on the assigned task. Agent work
consumes the same allocation at the configured autonomous rate; supervision
uses human attention. Neither path can grant its own approval.

The [scheduler](../src/engine/playbooks/attention.js) connects the two
machines. Entering `coding` starts the local loop. An interactive session
can enter `ask` before its first edit takes effect. The session retains its
seat while its supervisor runs a `DeveloperTask` to travel to the issue and
answer. Only completion of `answering` sends `answered` and restarts `think`.
Agentic workflows use the autonomous coding loop without this handoff.
A conflicting merge can also restart a personal repair without
renewing its retry budget. Local `complete` returns to the outer machine at
the same simulated instant. Only outer `complete` requests settlement.
The job exposes and saves the current concrete phase, never the `coding`
placeholder, `select` input or `complete` result.

## Local developer state machine

All six developer actions run in the simulated local checkout. Remote CI,
review and merge do not advance the local task or have to finish for it to end.

After preparation and travel, `code` and `repair` enter `think`. Each
developer has a stable `localChecks` preference: `use` (manual only),
`test` (automated only) or `both` (automated, then manual). Skipping a
check neither inspects nor fixes its flag. A job
stores its ordered files, one phase, remaining work or time, a retry bit
(initially false) and, after a failure, the file index and failed check.
Each row describes what happens **when the action finishes**.

| Action | Cost | Transition |
| --- | --- | --- |
| `think` | One minute | Enter `edit`. |
| `edit` | Planned effort initially; one minute after debug | Apply the edit, then `build`. |
| `build` | One minute plus [check overhead](../skills/repotown/references/playbooks.md#slow-ci) | If every file builds, enter `use` for manual-only developers or `test` for everyone else; otherwise fail. |
| `test` | One minute plus check overhead | If all automated tests pass, enter `use` for `both` or submit for `test`; otherwise fail. |
| `use` | `manualMinutes` | If manual testing passes on every file, submit; otherwise fail. |
| `debug` | One minute | Set the retry bit and return to `think`. |

Delegated agents add one minute of `writeTests` between **each** edit and
build. They never enter `use`. The [coding adapter](../src/engine/playbooks/coding.js)
supplies `pass` or `fail` from the branch files. The checker instead tries
both events and all three personal check profiles. It can observe `written`,
`built`, `tested` and `used` without adding those fields to saves.

Run `npm run statebyte` for the shortest examples or
`npm run --silent statebyte -- --mermaid src/engine/playbooks/agent-coding.sb.json`
for a diagram. The second agent goal asks for a path where even the retry
fails to build. The [engine comparison](../test/statebyte.test.mjs) exercises
that path with two broken files. The goal does not require every run to fail
or every agent to finish.

**Fail:** choose the first file in branch order whose flag for the current
check is false. On the first failure enter `debug`. The retry edit sets only
that flag to true and starts a fresh build. On another failure submit the
remaining state without running later checks. A build failure never leads
directly to tests. The retry budget is per task, not per file or check.

**Submit:** revalidate the claim, publish once and settle once. A replaced
target or cancelled claim discards unpublished work without payment.
Disabling a rule stops future claims, not a commitment already accepted.

## Outside the local task

The output is an ordered write set, not a PR decision. The
[repository workflow](../skills/repotown/references/playbooks.md#repository-checks-and-merge-rules)
owns PR creation, checks, review and merge. None is a local transition.
The scheduler can reserve the coding slot during remote checks without
keeping the local task alive. A repair is a new task, not a retry of submission.

## Build and test time

At the start of each automated phase, count distinct `domain:region` paths
on main, not PRs or changed lines. Imported merged PRs without file records
contribute their regions without overwriting existing failures. Principal
is the town's outstanding remediation minutes, zero with debt disabled.

| Quantity | Simulated seconds |
| --- | --- |
| Overhead | `files + ceil(principal / 3)` |
| Local build or automated test | `60 + overhead` per phase, including a rebuild |
| One CI attempt | `60 * buildMinutes + phases * overhead` |
| CI debt after a completed run | `max(0, attemptSeconds - 240) + retries * attemptSeconds` |

`phases` counts build and automated test capabilities across PR workflows
once each (0-2). Lint alone incurs only the base duration. Without a PR
workflow there is no run or charge. The next local phase takes a new
quote. CI retries reuse the original quote even across merges and reloads.
Only completed attempts add to `stats.ciDebtSeconds`; this counter never
increases principal. For example, three files and 90 minutes owed add 33
seconds per phase. A four-minute build-and-test run takes 306 seconds;
one retry brings the total to 612 seconds and the CI debt to 372 seconds.

## Stochastic test outcomes

When automated tests run, freeze the per-attempt failure percentage at
`min(99, flakePercent + min(40, floor(principal / 15)))`. Otherwise it
is zero. This is a simulation assumption, not an empirical estimate.
At the deadline charge the attempt once. For a timed PR, agent or push,
apply the following **first matching** rule to its configured file checks.
The run keeps its capabilities, duration and flake threshold across retries.

| Guard | Test exposure | Outcome |
| --- | --- | --- |
| Configured build fails | None | Build failure |
| No test step | None | File checks pass |
| Test flag false | One break | Test failure |
| Seeded ticket in 0..99 below threshold | One flake | Fail the check |
| Otherwise | One clean attempt | File checks pass |

Only the last two rows are eligible for randomness. A red PR stays red.
For an unexplained timed test failure on an unchanged head, a developer
with an assigned `investigate` rule can request one rerun. The workflow
must still have a PR test step. The new deadline starts at the request,
not at the first failure. No second claim during this failure episode.
An imported red status supplies no simulated attempt to rerun.

For a clean file suite at frozen probability `p`, let `r` be the conditional
probability of a completed rerun given a first flake. With independent
attempt tickets, expected attempts are `1 + p*r` and the probability of a
remaining flaky red is `p*(1-r) + p*r*p`. This excludes cancellations,
coverage findings and superseded heads. `r` emerges from rule assignments,
their outcomes and available attention; it is not a simulation parameter.
A broken suite takes one attempt even at 99%.
For example, a manual-only repair can submit a still-broken automated
test. Retrying it as a flake would charge time without a chance of passing.
A completed attempt counts even if a later retry is cancelled. A superseded
push which never finishes contributes no observation.

For a test-capable push let `b` be the fraction of completed test runs
with a broken test file. The red test fraction is `b + (1-b) * f`, where
`f` is observed flakes per nonbroken run, not the configured baseline.
If all runs break, the red fraction is one and `f` is unobserved. Build
failures are not test runs. Pool counts, not percentages, across seeds.

Behavioral detection is a separate, once-per-head observation after
file checks, including already elapsed supplied checks. A suite may find
multiple defects. A blocking review finding prevents approval but does not
fail a test. A blocking test finding fails the check, which gates merge
only when required. The [quality model](../skills/repotown/references/playbooks.md#follow-quality-through-a-revision)
samples defects once per contribution, not once per region or test run.
See [change risk](change-risk.md) for the probability of a defective
initial head and [CityRepair](CityRepair.md) for revision and repair rules.
Count surviving defects and affected merges separately. These are flows
into main, not a stock of currently live bugs or production outages.
Debt affects execution time, repair complexity and flake probability, not
the initial defect count at fixed size, quality and history.

On an active board a merge with a `push` workflow starts a new timed run
against the complete merged tree, superseding any previous push. Its
draw uses a separate key (push, PR ID, merge count) and the post-merge
rate. A deterministic failure takes precedence. Otherwise a flake reports
a failed test without mutating files, debt or approval. Town Hall shows
this first result until another run; the PR remains merged. For example,
with a 15% baseline and 90 minutes owed, a PR ticket of 50 passes but
a push ticket of 18 fails. At zero debt both tickets pass.

## Branch and merge semantics

`main` denotes the town's default branch. It is an ordered sequence keyed
by unique `domain:region` paths. Each file has independent Boolean `build`,
`test` and `use` flags. A missing path starts with all three true. There is
no source text, history traversal or branch stacking.

1. **Fork.** At planning time copy only the chosen issue regions from main,
   in plan order. A repair copies the published PR files instead. A PR can
   supply `work.files` in `work.regions` order. No read of a later main
   revision changes an existing working copy.
2. **Edit.** For each initial edit, a deterministic ticket keyed by the job
   and path sets one flag false (5% each) or leaves the file unchanged
   (85%). The retry does not draw new tickets. Submission carries the
   complete write set to the PR, without updating main.
3. **CI gate.** When `branch.requireCI` or its `work.requireCI` override
   requires passing checks, only `success` permits a merge. An advisory
   rule permits a merge even when checks fail. Approval and conflicts
   remain independent gates.
4. **External input.** Only a merge notification writes files into current main.
   Replace the entire record at an existing path, retaining its position.
   Append new paths in branch order. Overlaps use the last merged record;
   disjoint changes preserve one another. Simulated conflict effort affects
   scheduling, not file reconciliation.

For example, A and B fork while `form` and `menu` are healthy. A submits
`form` with `build: false` and `menu` with `test: false`. B submits only a
healthy `form`. With advisory CI, if A merges first, both failures reach main.
A conflict can hold B open without changing main. Merging B next
restores `form` but leaves `menu` failing. Reversing the order leaves both
failures. A subsequent issue touching `menu` inherits its failing test.

## Evidence and limits

`CityCoding.tla` explores every combination of required and advisory PRs.
`PassCI` models a build-and-test workflow, not manual use. Missing, pending
and failed checks all lack a pass. `RequiredCI` checks that every merged
required PR passed. `FinishPush` explores both possible outcomes on clean
files, not their probabilities. `PushResult` excludes false greens on
broken trees; `PushSettles` assumes fair completion. Lean's `flakeRisk`
proves the rate is nondecreasing and below 100%. The seeded engine tests
cover replay and changing debt. Review and conflicts remain outside TLC's
coding model.

| Check | Scope |
| --- | --- |
| [StateByte checker](../skills/repotown/scripts/statebyte.mjs) | Checks each table separately for ambiguous events, deadlocks, unused transitions, forbidden states and example paths. It does not check the scheduler's choice of events or the composition of the tables. |
| [CityCoding.lean](CityCoding.lean) | `testRequiresBuild` and `manualAfterBuild` check local ordering. `untouched`, `lastWriter` and `disjoint` prove file lookup laws, not display order. `fileGrowth`, `repayment` and `retryCost` prove the exact cost of new paths, that repayment cannot increase duration, and that each retry adds a full attempt. |
| [CityCheckTime](CityCheckTime.tla) and [configuration](CityCheckTime.cfg) | One local build, test and CI run with zero or one retry. Each timed CI attempt queues for 0–2 time units before grant; only service counts toward debt. `RetryPolicy` excludes retries on build or test breaks and suites without tests. `OnlyByRequest` requires a separate NPC request to reopen a settled run. Concurrent changes may grow main, borrow or repay. `Frozen` and `Requote` check that grant and retry preserve the quote while new phases use current inputs. `Accounting` and `NoFeedback` check lost time and principal isolation. `Done` assumes fair grant and service, not eventual recovery. |
| [CityCoding.tla](CityCoding.tla) and [configuration](CityCoding.cfg) | Two developers each have one job writing one of two files. Each edit chooses the first failing check or success. `Ordered` checks prerequisites and the retry bound. `Done` requires both jobs to reach submission under fair coding steps, even if neither PR ever merges. `Isolation` checks that only a matching external merge changes main. That event never changes a developer's state. |
| [CityPlaybooks](CityPlaybooks.tla) and [CityReview](CityReview.tla) | Separate bounded models cover claim ownership, failure episodes, review, payment and supervision. Review explores all twelve route/quorum combinations and either winner of a contested seat, not the scoring formula. |
| [CityAdoption](CityAdoption.tla) | A positive decision pins one head, not a credit. Eviction needs another explicit request; replacement revokes the pin. `Resume` preserves the pending decision in a fresh ledger. Only an observed landing can earn PR adoption credit. |
| [CityOverlap](CityOverlap.tla) | Two pulls in either merge order, two repositories and two paths. A boolean ticket abstracts sampling. Staging, invalidation and retry cannot charge work; only a real overlapping merge can. A new episode may reuse a branch. |
| [CityIntegration](CityIntegration.tla) | FIFO input, one competing PR run, three entries, up to one replacement and one external base change. Test [one](CityIntegration.cfg) and [two](CityIntegrationTwoSlots.cfg) slots. `Capacity` conserves occupied plus idle slot-ticks and partitions all grants into live, revoked and completed. Each tick settles simultaneous completions before expiry; the first failure or timeout removes its tail and invalidates dependent evidence. Only the [closed two-entry case](CityIntegrationDrains.cfg) checks drainage, under weak fairness with passing builds and a timeout beyond the horizon. |
| [Engine tests](../test/playbooks.test.mjs) | Exercise the [coding transitions](../src/engine/playbooks/coding.js) on the [simulation clock](../src/engine/playbooks/attention.js), including multiple failures, skipped checks, replay during debug, repair isolation and overlapping merges. |

The formal models do not execute JavaScript or prove the sampling weights.
To reproduce from the checkout root with Lean 4, Node.js 26.15.1+ and the
[verified TLC jar](../CONTRIBUTING.md):

```sh
npm run statebyte
lean spec/CityCoding.lean
(cd spec && for model in CityCoding CityCheckTime CityAdoption CityReview CityOverlap CityIntegration; do
  java -Xmx512m -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model" || exit 1
done
for cfg in CityIntegrationTwoSlots CityIntegrationDrains; do
  java -Xmx512m -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup -config "$cfg.cfg" CityIntegration || exit 1
done)
npm run build && node --test test/statebyte.test.mjs test/playbooks.test.mjs
```
