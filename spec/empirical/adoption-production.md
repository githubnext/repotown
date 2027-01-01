# Adoption production accounting (D1 and D2)

Use the [native Study](agent-adoption-verification.md) with `laborAccounting`,
`defectLineage` and `verificationDemand` all true and `testingMode=natural`.
Opting into a testing mode with lineage also retains `quality.production`: a cutoff receipt of
initial review requests and all assessed pulls, including clean, abandoned
and unassigned ones. These read-only observations do not change dispatch
or random draws. [productionMetrics](../../src/studies/adoption-production.mjs)
reduces one audited `state.evidence` object to numbers or `null`. It does
not run the model. The review-ready replay has no upstream production.

## D1 — where did the human hours go?

* `scheduledHours = occupiedHours + blockedHours + idleHours`.
  `occupiedHours` counts all scheduled human occupation, not just productive
  work, across authors **and** peers. `nonImplementationHours` is the
  remainder after subtracting the implementation activity. Changes in
  implementation alone are not changes in total human effort. Contrast
  `occupiedHoursPerArrival` at fixed intake and `occupiedHoursPerCleanMerge`
  alongside clean merges and unfinished work, not as interchangeable rates.
* Delegation, supervision, specification, implementation, testing, review
  occupation (preparation plus inspection) and repair are separate activity
  buckets. Other occupation includes context recovery, travel and meetings.
  Implementation is a catch-all; specification can include commit/push.
  Output comprehension is **inside** supervision. Reinspection measures
  active inspection on later revisions, not extra hours to add to review.
  Testing ledger hours can overlap these occupations. Neither integration
  nor all rework is separately timed: `integrationHours` and `reworkHours`
  are unknown, not zero. Repair and reinspection describe observed parts
  of the correction process, not a complete substitute for those measures.
* `implementationDemandPerClaim` and `delegatedDemandPerClaim` are mean
  nominal quotes, not attended work. `claimToRequestHours` is wall time
  from claim to first review request, only on tasks with one claim and
  one assessed pull with a request (`timedSubmissions`). It includes delays
  and off-shift time; it excludes unfinished and ambiguous claims. This is
  not a matched-task completion-time effect. `issueLeadHours` covers delivered
  issues only. `agentHours` is selected coding-phase agent session time;
  `reviewWaitingHours` is request residence. Neither is additive human labor.
* `reusableAuthorHours` excludes idle time with active sessions. It does
  not imply a transfer to review or a payroll saving. Distinguish unstarted
  tasks, implementations in progress, open pulls, outstanding approval seats,
  pending repair verifications, unfinished issues and censored defects.
  These sets overlap. `remainingKnownRepairDemandHours` sums the native
  remaining minutes of known findings on open pulls, **not** all future
  repair labor. Unassigned review work has no sampled quote.

## D2 — what generated the introductions?

Reconcile claims to submissions, cancellations and in-progress implementations.
`repeatClaims` counts starts beyond the first per task; it does not identify
the attempt responsible for a defect. Every assessed submission, including
zero-defect pulls, is an initial generation opportunity. Count initial
defects from assessments and regressions from the native per-pull repair
ledger, requiring their sum to equal distinct testing introductions.
`repairDefects` is that regression count, **not** rediscoveries or inherited
targets. `linkedRepairDefects` requires a matching attempt. Withhold
`repairDefectsPerAttempt` on missing, capped or inconsistent attempt receipts,
even when the total regression count is known.

`productionRevisions` counts initial submissions plus submitted repair
revisions. `repeatRepairRevisions` counts repairs after the first per pull;
they need not address the same defect. `reviewRevisions` counts review
requests, not attempts, verdicts or defect-bearing revision numbers.
`changedLines` sums the latest cumulative pull sizes once per pull; subtract
initial lines for repair churn. These are synthetic edit counts, not unique
source lines. In this coding model one local retry adds one line over
`linesForRegions`; `inferredInitialRetries` uses that rule **only** for
submitted first versions and is missing if any difference is not zero or
one. `ciRetries` is the separate native PR check retry counter.

Compare initial defects per assessment, repair introductions per attempt
and total introductions per submission, assessed task, production revision
and 100 changed lines. `initialGenerationLines` is the surface actually
used for first-generation risk: initial edited lines under native defects,
nominal region lines under matched defects. `initialAssumptionFaults` flags
a subset of initial defects, not additional defects. Distinct introductions
and clean delivery depend on evaluator-only truth; escape and open-defect
outcomes are censored. Zero denominators give `null`. Report supported
pair counts; never silently substitute zero or pool exposures across arms.

## Which assumptions are controlled?

Within each seed retain A–H at native settings, matched implementation
only, matched defects only and both matched. Compare common task keys for
quote and first-draw checks. Within each setting compare access with manual
at the same review policy and capacity; compare those contrasts across
settings within seed. The four settings are not independent replications.

`implementation=matched` substitutes the code rule's base work and delay.
It does **not** match manual productivity adjustments, delegated edit speed,
attention, supervision capacity, session concurrency, retries or time to
completion. `defects=matched` jointly changes the initial draw key, quality
inputs (assignee competency rather than the native skill/agent mix), size
input and agent-only shared-assumption faults. Repair generation, discovery,
later task mix and elapsed exposure remain endogenous. Thus neither control
isolates a single coefficient; their contrasts need not add. Distinguish
an opportunity-volume change from a change in defects per opportunity.
Task-level human time, independent calibration and eventual outcomes are
not recovered by these synthetic controls. D1 and D2 remain unresolved.
