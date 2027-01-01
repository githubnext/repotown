# Adoption review queues (D3 and D4)

[Queue metrics](../../src/studies/adoption-queues.mjs) reduce a native
[adoption trial](agent-adoption-verification.md), not a new simulator.
For the mechanism panels use `testingMode=natural`, `verificationDemand`,
`laborAccounting` and `defectLineage` enabled. The downstream review-ready
replay has different clocks and no production or drain. For example:

```sh
./repotown studies run agent-adoption-verification --param testingMode=natural --param verificationDemand=true --param laborAccounting=true --param defectLineage=true --param horizon=seven-day-drain --jobs 2
```

## D3 — why can waiting rise with similar assigned quotes?

* **Demand.** `offeredSeats` counts all approval obligations entering the
  [review ledger](../../src/engine/playbooks/review-ledger.js), including
  re-reviews. In these empty-start towns it equals completed + withdrawn +
  superseded + cutoff-censored seats. `readySeats` counts seats surviving to
  first readiness. `readySeatsPerReviewerHour` is an arrival intensity in
  seats per scheduled person-hour, **not** a fraction of service capacity.
* **Dispatch.** Count revisions reaching first readiness, a base-eligible
  candidate, a board offer and an assignment separately. `offeredRevisions`
  counts actual board offers reaching the payroll and willingness gates
  successfully, not potential demand or repeated bids. Eligibility does not
  imply availability or acceptance. One job runs per head; multiple reviewers
  can vote in sequence. A changes-requested verdict is not a satisfied seat.
* **Censoring.** At cutoff, open seats split into `assignedSeats` (active
  assignments, including those without inspection yet) and `unassignedSeats`.
  Split the latter by whether their revision was **ever** ready. A head
  awaiting repair after a verdict need not still be dispatchable. Open
  ready-ever heads with no assignment at all contribute their age since
  readiness to `unstartedReadyAgeHours`; do not treat this as an eventual
  wait. `meanFirstAssignmentWaitHours` is conditional on assignment and
  recorded readiness. Censored heads do not enter this mean.
* **Quotation.** The [offer](../../src/engine/playbooks/review-quotation.js)
  uses an expectation for ranking. `requestedInspectionHours` sums sampled
  assignment prices (policy, size and architecture); `assignedQuoteHours`
  uses initial scheduler work including conflicts. Both count attempts,
  including retries and unfinished attempts, not just current seats.
  If any scheduler quote is missing, only `knownAssignedQuoteHours` and
  `unknownAssignedQuotes` identify the observed part. There is no sampled
  unassigned effort, no identifiable full offered hours and no subtraction of
  inspection from quotes to manufacture remaining hours. `null` is unknown,
  not zero. Similar assigned prices can therefore conceal different intake,
  readiness, congestion and selection into assignment.
* **Timing.** `readyBurstiness` uses sorted first-ready revision interarrival
  gaps, including ties and overnight gaps: (sample SD − mean)/(sample SD +
  mean), missing with fewer than two gaps or zero denominator. This measures
  realized clustering under the calendar, not an arrival law. `reviewWaitingHours`
  sums request time outside active service, including prerequisites, off-shift
  time and interruptions, through cutoff. `reviewObligationWaitingHours`
  weights those intervals by open seats. `onShiftWaitHours` sums primary
  blocker time with at least one reviewer on shift; competing assignments,
  CI prerequisites and contributor exclusions are selected components,
  not exhaustive or independently causal. None of these are labor hours.
* **Service.** `reviewerSaturation` divides all occupied reviewer hours by
  scheduled reviewer hours; `reviewSaturation` uses only review occupation.
  Compare non-review work, blocked and idle hours. `preparationShare` divides
  human preparation by review occupation. Inspection is a subset of service
  wall time; allocated human inspection is measured separately.
  [Fragmentation](../../src/engine/playbooks/reviewer-occupation.js) is
  inspection runs per inspected reviewer/repository/revision, missing
  without inspection. Allocation or phase changes can split runs even without
  a recorded interruption. Neither fragmentation nor inspection proves
  independent verification, coverage or efficacy.

Use the [finite-batch controls](review-queue-benchmarks.md) to check
service and censoring under known demand. Their FIFO reference has no
setup, unlike native work. Do not extrapolate the stationary benchmark to
nonstationary endogenous arrivals or call near-full utilization instability.
Compare `noPreparation` (removes assigned review delay/setup) and
`noInterruption` (protects review from selected preemptions and routine
requests) separately against native. The [human activity
classifier](../../src/engine/playbooks/human-accounting.js) can still
charge cognitive warm-up to preparation. Neither probe freezes arrivals,
prices, routing or quality. Check preparation hours, interruptions,
assignment, waiting, service, clean merges and unfinished work. An unchanged
interruption count does not identify how often a guard intervened; a
dormant probe cannot establish that its mechanism is unimportant.

## D4 — capacity, horizon and drain

Pair within seed and intake. Compare B−A and F−E, then their difference
(F−E)−(B−A); repeat with D−C and H−G for fixed pricing. Report the interaction
for delivery and unfinished demand alongside queues, not as an isolated
per-reviewer productivity estimate. Adding two review-only peers buys labor;
reallocation takes four hours per scheduled weekday from each of four
authors. These are different policies. Shorter assigned quotes can change
both dispatch and detection.

The four-day run ends Friday 09:00. Both seven-day panels retain this exact
four-day intake (16 issues) and run to the following Monday 09:00. Sustained
intake adds four Friday issues; `seven-day-drain` admits no new issues on
days 5–7. The weekend adds **no scheduled shifts**: the extension provides
one working day, not three. Unfinished implementations and repairs can still
generate new review seats in either panel.

The observer records open seat identities at the four-day boundary **before**
the next dispatch. At seven days distinguish completed, removed (withdrawn
or superseded), and still-open original seats. `dayFourCompletionFraction`
uses only original completions and is missing for empty carry. `additionalSeats`
counts all later seat arrivals. `netSeatsCleared` is initial open stock minus
final open stock, potentially negative; it is neither approvals nor completions
of original work. `additionalWaitHours` includes weekend residence. Follow-up
metrics are missing on four-day runs. Compare stock, accrued wait and
right-censored quality at both boundaries. This bounded sensitivity is not
a steady-state drain, an independent population replication, an equivalence
test or workplace validation. D3 and D4 remain open.
