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
| `repair` | PR, shared with `review` | Hand off the revised files. |
| `review` | PR, shared with `repair` | Approve the current head or request changes. Contributors cannot vote. |
| `investigate` | Failure episode on a PR | Record one outcome without changing the checks. |

A developer has at most one personal task and one foreground action at a
time. Autonomous sessions and CI can progress independently. Briefing,
redirecting or verifying an agent takes foreground attention away from
personal work. Meetings, off-duty time and on-call unavailability also
pause personal progress. Resume the same job, not a new claim.

## Local developer state machine

All six developer actions run in the simulated local checkout. Submission
ends this state machine. The [playbook board](../src/engine/playbooks/simulation.js)
simulates remote CI separately in `checkBatch`. CI, review and merge do not
advance the local task or have to finish for it to end.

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

Delegated agents run this loop autonomously with `test` as their fixed
preference and one additional minute of `writeTests` between each edit
and build. They never enter `use`. The formal models below cover the
developer loop; engine tests cover this agent variant.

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
Each timed PR attempt draws a seeded integer from 0 through 99. A draw
below the threshold costs a retry, not a new revision or a new coverage
sample. A non-flaky attempt must still pass the actual configured checks.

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
| [CityCoding.lean](CityCoding.lean) | `testRequiresBuild` and `manualAfterBuild` check local ordering. `untouched`, `lastWriter` and `disjoint` prove file lookup laws, not display order. `fileGrowth`, `repayment` and `retryCost` prove the exact cost of new paths, that repayment cannot increase duration, and that each retry adds a full attempt. |
| [CityCheckTime](CityCheckTime.tla) and [configuration](CityCheckTime.cfg) | One local build, test and CI run with zero or one retry. Concurrent changes may grow main, borrow or repay. `Frozen` and `Requote` check current and future deadlines. `Accounting` and `NoFeedback` check lost time and principal isolation. `Done` assumes fair progress, not a wall-clock bound. The model jumps between phase boundaries; scheduler pauses and reloads are engine concerns. |
| [CityCoding.tla](CityCoding.tla) and [configuration](CityCoding.cfg) | Two developers each have one job writing one of two files. Each edit chooses the first failing check or success. `Ordered` checks prerequisites and the retry bound. `Done` requires both jobs to reach submission under fair coding steps, even if neither PR ever merges. `Isolation` checks that only a matching external merge changes main. That event never changes a developer's state. |
| [CityPlaybooks](CityPlaybooks.tla) and [CityReview](CityReview.tla) | Separate bounded models cover claim ownership, failure episodes, review, payment and supervision. |
| [Engine tests](../test/playbooks.test.mjs) | Exercise the [coding transitions](../src/engine/playbooks/coding.js) on the [simulation clock](../src/engine/playbooks/attention.js), including multiple failures, skipped checks, replay during debug, repair isolation and overlapping merges. |

The formal models do not execute JavaScript or prove the sampling weights.
To reproduce from the checkout root with Lean 4, Node.js 24+ and the
[verified TLC jar](../CONTRIBUTING.md):

```sh
lean spec/CityCoding.lean
(cd spec && for model in CityCoding CityCheckTime; do
  java -Xmx512m -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model" || exit 1
done)
npm run build && node --test test/playbooks.test.mjs
```
