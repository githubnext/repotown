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

All five actions run in the developer's simulated local checkout. Submission
ends this state machine. The [playbook board](../src/engine/playbooks/simulation.js)
simulates remote CI separately in `checkBatch`. CI, review and merge do not
advance the local task or have to finish for it to end.

After preparation and travel, `code` and `repair` enter `edit`. Each
developer has a stable `localChecks` preference: `use` (manual only),
`test` (automated only) or `both` (automated, then manual). Skipping a
check neither inspects nor fixes its flag. A job
stores its ordered files, one phase, remaining work or time, a retry bit
(initially false) and, after a failure, the file index and failed check.
Each row describes what happens **when the action finishes**.

| Action | Cost | Transition |
| --- | --- | --- |
| `edit` | Planned effort initially; one minute after debug | Apply the edit, then `build`. |
| `build` | One minute plus [check overhead](../skills/repotown/references/playbooks.md#slow-ci) | If every file builds, enter `use` for manual-only developers or `test` for everyone else; otherwise fail. |
| `test` | One minute plus check overhead | If all automated tests pass, enter `use` for `both` or submit for `test`; otherwise fail. |
| `use` | `manualMinutes` | If manual testing passes on every file, submit; otherwise fail. |
| `debug` | One minute | Set the retry bit and return to `edit`. |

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
required PR passed. Review and conflict handling remain outside this model.

| Check | Scope |
| --- | --- |
| [CityCoding.lean](CityCoding.lean) | `testRequiresBuild` checks the incoming transition to `test`. `manualAfterBuild` proves that manual-only developers skip automated tests, including on retry. `untouched`, `lastWriter` and `disjoint` prove file lookup laws for arbitrary indexes. Disjoint writes commute **by path**, not necessarily in the display order of newly appended paths. |
| [CityCoding.tla](CityCoding.tla) and [configuration](CityCoding.cfg) | Two developers each have one job writing one of two files. Each edit chooses the first failing check or success. `Ordered` checks prerequisites and the retry bound. `Done` requires both jobs to reach submission under fair coding steps, even if neither PR ever merges. `Isolation` checks that only a matching external merge changes main. That event never changes a developer's state. |
| [CityPlaybooks](CityPlaybooks.tla) and [CityReview](CityReview.tla) | Separate bounded models cover claim ownership, failure episodes, review, payment and supervision. |
| [Engine tests](../test/playbooks.test.mjs) | Exercise the [coding transitions](../src/engine/playbooks/coding.js) on the [simulation clock](../src/engine/playbooks/attention.js), including multiple failures, skipped checks, replay during debug, repair isolation and overlapping merges. |

The formal models do not execute JavaScript or prove the sampling weights.
To reproduce from the checkout root with Lean 4, Node.js 24+ and the
[verified TLC jar](../CONTRIBUTING.md):

```sh
lean spec/CityCoding.lean
(cd spec && java -Xmx512m -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup CityCoding)
npm run build && node --test test/playbooks.test.mjs
```
