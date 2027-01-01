# When does an AI testing policy actually generate tests?

## Historical evidence, not a reconstruction

The [frozen design](fixtures/agent-adoption-morris-screen-v1.json) assigns
`ai-generated` to points 4–11 and 20–27. Across eight masks and four seeds
per point, the [publication](fixtures/agent-adoption-qualification-v1.json)
lists `morris.points[].noGeneratedCandidate` counts
`26,27,27,27,30,31,29,31` and `31,31,31,31,27,28,31,31` respectively.
That is **469/512** cells without a candidate; 43 generated at least one.
Eighteen of the 469 also appear in `inactive`. These are overlapping
exclusions, not 469 independent seeds or evidence of ineffective tests.
No AI point supplied a complete block for the [original strategy
contrast](adoption-qualification.md). The original run store is unavailable;
the retained cell labels do not include the organizational decision traces.

Code inspection narrows the explanation:

* The adoption scenario replaces the primary strategy, retaining human
  `exploratory` as secondary. There is no repository or stage override.
  `stepTestingOrganization` resolves the organizational policy with no
  team/component and uses the **first non-human** strategy. Thus an earlier
  automated strategy could suppress an AI secondary elsewhere, but not in
  these AI cells. Seeded suites can run without generating any candidates.
* At each new day, each participating resident chooses an action. Only
  `invest-in-automation` and `add-regression-protection` invoke investment.
  With a failure among the last five checks, `chooseTestingAction` offers
  neither. Without a failure they can still lose: for fresh beliefs after
  rest, no backlog or unguarded fix, pressure .35 and requirements quality
  .72, accepting release risk scores .4776 against .453 for automation.
  These are illustrative model scores, not recovered actor observations.
* Each such AI investment generates one candidate **before** rejection.
  Neither build/review failures nor a lack of subsequent checks explains
  zero generation. With the published configuration and this code path,
  zero implies no participating actor chose to invest. Allocation between
  failure exposure, competing actions and participation requires a new run.
  Compare new zero-cell keys by point, arm and seed, not just aggregate
  counts. Even identical labels do not recover historical decisions.

## Opt-in native Studies diagnostic

Use `agent-adoption-verification` with matched intake. Omitting `testingMode`
keeps the previous protocol and outputs. The [panel definitions](../../src/studies/adoption-panels.mjs)
pair masks and seeds; retain zero-attempt cells for organizational comparisons.

| Mode | Intervention | Interpretation |
| --- | --- | --- |
| `natural` | Observe only, including traditional CI controls. | Assignment and endogenous investment. |
| `scheduled` | Add one generation request per organizational day after native decisions. | Schedule versus natural, including subsequent feedback. |
| `failure` | Add one request at the next daily decision if any PR check failed since the previous decision. | Failure policy versus natural. Batch multiple failures; a stale rolling signal cannot retrigger. Includes flaky and infrastructure failures. |
| `matched` | Replace native investment requests, retaining their decision counts, with one keyed request each day. | Compare independent specifications off/on at common generation attempts, **not** a natural adoption effect. |
| `matched-regions` | Same requests, but cover all regions on the prespecified intake tape. | [Post hoc component-overlap control](adoption-mechanisms.md#supplemental-targeting-ablation-post-hoc), not natural targeting. |

The added requests use the first participating resident, the ordinary
strategy selector, agent pipeline, charges, compaction and CI execution.
No new actor is hired and no successful build, acceptance or detection is
guaranteed. Modeled inspection charges do not reserve additional human
calendar slots. In the matched contrast require identical ordered
`opportunities` (JSON tuples of seed, actor, candidate ID and simulation
tick), one per day. Matched IDs depend on day and actor rather than the
endogenous suite sequence. The seed and address fix the pipeline's random
stream, not the coverage entering each attempt, downstream tests, or
realized defects. Specification independence can also affect detection;
this does not isolate a per-accepted-asset effect.

## Reading `testingFunnel`

* `actorDays = excludedParticipation + decisions`. Decisions partition into
  `recentFailureDecisions`, `otherDecisions` (all competing choices without
  a recent failure) and `investments = automation + regression`.
* `requests = investments − replaced + triggers − noParticipant`.
  `resolved` and `firstAutomated` describe the organizational selector, not
  PR-specific execution. `requests = unavailable + eligible` where eligible
  requires a resolved agentic strategy name. `eligible = suppressed +
  selected`; selection requires the first non-human strategy to be agentic.
  `strategyEligible` and `strategySelected` describe these rules even when
  no one invests.
* `selected = generated = naturalAttempts + policyAttempts`. Each candidate
  ends in exactly one of `rejectedBuild`, `rejectedReliability`,
  `rejectedProtection`, `rejectedReview` or `accepted`. Shared-assumption
  errors can overlap rejections. Reject truncated or inconsistent ledgers.
* `accepted = unexecuted + executed`, distinct generated asset IDs through
  cutoff. `executed = detecting + withoutDetection`. `executions` counts all
  actual generated asset runs; `blockedExecutions` counts selected runs
  interrupted before testing. `observations` and `detections` count observed
  and positive evidence events, **not** unique defects or prevented escapes.
  Repeated findings count again. `seededExecutions` and `seededDetections`
  are separate. Never credit a compacted cohort to individual candidates;
  a missing individual execution by cutoff is not proof of rejection.
