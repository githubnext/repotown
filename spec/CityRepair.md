# PR repair: bounded contract

[CityRepair.tla](CityRepair.tla) checks one managed PR, not a particular
playbook's success rate. Two fixers (built-in and custom rules) and an
independent reviewer compete for its seat. A completed edit is **an attempt**:
verification permits submission, not automatic resolution or approval.

## What TLC explores

The [configuration](CityRepair.cfg) allows two repair rounds, two arrivals
of competing work and up to two work units per finding.

1. `Produce` samples a subset of initial IDs 1 and 2 exactly once, even if
   empty. `Check` can detect any subset of newly introduced defects.
   Unchanged IDs retain their test outcomes. `Review` can discover any still
   hidden defect. Only detected, unresolved IDs inform task selection.
2. A rule can take one blocking finding, or batch all known findings at a
   task boundary. ID 2 is nonblocking, so leaving it for later need not delay
   review. The other IDs are blocking when detected. The model assumes a
   required check, not advisory CI.
3. A developer can finish another coding or review task first, or park that
   task to take a blocker. Its kind and remaining work survive the interruption.
   A meeting can pause an assigned job. There is no nested parking.
   `Concentrate` acquires coding or review focus for the one worker and
   head holding the seat. Meetings clear it; resumption before another
   productive step requires reacquisition, not a fresh allocation.
4. Both fixers must prepare, edit and verify. ID 2 costs one unit, others
   cost two. Each edit consumes at most the current finding's remaining units
   at capacity one or two. Preparation and verification cost one step each.
   No rule supplies a shortcut duration. The local coding loop is abstracted
   here; [CityCoding](CityCoding.md) covers build, debug and retry ordering.
5. `Revise` can resolve **any subset** of the completed targets, including
   none. Failures retain their IDs and detection status and cost full work
   on the next attempt. A fresh regression can appear as ID `2 + head`.
   Publication clears approval and returns to checks. A clear head needs a
   new review; another optional batch can supersede it before that review.
6. Merge charges the original work of surviving maintainability defects
   (IDs 2 and 3) once, even if hidden. Functional escapes are not principal.
   Abandonment discards the job, releases parked work and charges nothing.
   `Score` uses equal harm weights, integer rounding and a low starting
   quality of 6 so two surviving regressions exercise the zero floor.

The corresponding engine boundaries are [quality and revision](../src/engine/playbooks/quality.js),
[selection](../src/engine/playbooks/board.js), [attention](../src/engine/playbooks/attention.js),
[task-specific flow](../src/engine/playbooks/flow.js) (abstracted separately in [CityFlow](CityFlow.tla)),
[finding work and consequences](../src/engine/playbooks/repairs.js) and
[settlement](../src/engine/playbooks/simulation.js).

## Obligations and assumptions

| Checks | Obligation |
| --- | --- |
| `Ledger`, `Revision` | Count initial generation and removals independently of live IDs. No double resolution, lost unresolved finding, hidden fix, recycled ID or duplicate charge. Quality stays in 0–100. |
| `Ownership`, `NoBypass` | At most one current-head job, including while paused. Edits and reviews require matching focus in the **pre-state**. Per-ID work stays within its original allocation. Preparation, spent work, verification and settlement agree for both rules. |
| `Continuity` | Preserve interrupted work, require completed review for approval, exclude known blockers at merge and freeze closed PRs. |
| `Deferred`, `Progress`, `Released`, `Resumed` | Waiting behind other work leads to assignment or withdrawal. Assigned jobs finish work or are withdrawn, then release their seat. Parked work eventually drains. |
| `ReReview`, `Terminal` | A revised, unblocked head reaches completed review unless superseded or withdrawn. The PR eventually stays merged or abandoned. |

Safety does not need fairness. Progress assumes weak fairness of `OtherWork`
and `Service`: continuously enabled competing work and PR service eventually
run. Arrivals are finite, eligible workers and checks are available, and the
environment will withdraw a still-blocked PR at the round limit. Earlier
withdrawal is optional, never required for an otherwise serviceable PR.
The limit is an **admission assumption**, not an automatic engine policy.
Without workers, with perpetual interruptions, or with repeated failures and
no decision to stop, termination is not promised. There is no guarantee of
merge, successful repair, or removal of optional findings.

## Reproduce

Use Java 17+ and the [CI-verified TLC jar](../CONTRIBUTING.md) at an absolute
path `TLA_JAR`:

```sh
(cd spec && java -Xmx512m -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup CityRepair)
```

TLC 1.8.0 (revision `7c00e6c`) explored **44,579 generated states, 15,453
distinct states, depth 29** with no violation or deadlock. As a negative
control, removing the matching-focus guard from `Advance` violated
`NoBypass` at depth 5.

This independent model does not execute JavaScript or prove equivalence.
It does not check probability distributions, exact clocks, payroll, saved
state, cross-PR arbitration, agent capacity or the full GitHub merge policy.
