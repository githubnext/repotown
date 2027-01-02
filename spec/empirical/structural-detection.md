# Structural audit: generated-test detection

The [structural panels](adoption-structural.md) replay the #644
[change-targeted policy](adoption-investment.md) on 830001–830004, A–H.
`structuralDetection` records privileged evaluations, including failures
to trigger. It adds no draws, generation requests, evidence or charges.
The second panel also sets `independentSpecifications`. That switch
reduces modeled assumption coupling in **both** generation and recognition.
It does not supply a new recorded specification, actor or oracle, and
cannot establish independent provenance. The paired comparison is a
policy contrast, not a fixed-suite experiment. `contrast` subtracts
targeted from independent, averaging masks within each seed before
bootstrapping the four town differences. These are development diagnostics.

**First losses by defect.** Of 205 introduced defects in each policy,
131 targeted and 122 with the specification switch had **no generated
evaluation**. The remaining 74 and 83 encountered a matching component.
Thus the largest loss precedes the trigger draw. Even perfect triggering,
observation and recognition on the recorded opportunities could not
reach the other defects. This is a fixed-trace bound, not a policy
counterfactual: changing detection could also change later work.

**Losses by execution.** Of 195 targeted executions, 118 had no live defect
to exercise. The remaining 77 encountered 120 matching asset–fault
pairs: 76 never triggered, 35 triggered without observation, two reached
the oracle without recognition and seven were recognized. Among the
165 useful executions alone there were 114 matching pairs, 43 triggers,
nine observations and the same seven recognitions. These are simulated
trigger events, not recovered input strings. No recognized pair proved
independent: three shared sources and four lacked decisive provenance.
With the specification switch, 129 matching pairs still produced only
44 triggers, nine observations and seven recognitions. Separating a
single recorded dimension (model, specification or oracle) in the
controlled probes never made the remaining shared dimensions independent.

Read [`detection`](../../src/studies/structural-detection.mjs) in three units:

1. **Generated assets and executions.** Exclude seeded suites and cohorts
   from generated credit. `executed` counts distinct accepted assets;
   `executions` includes reruns, not blocked selections. PR overlap and
   pipeline usefulness do not imply a live, component-matching defect.
   Partition executions into no live defect, live but no affected component,
   and at least one affected defect. A single run can face multiple faults.
2. **Asset execution × live defect.** For exact component matches, partition
   evaluations into missed trigger, missed observation, missed recognition,
   and recognition. Rates condition on the preceding stage, with `null` at
   zero support. Expected counts sum native marginal model probabilities;
   draws can be shared across reruns. Do not treat pairs as independent.
   `previouslyUnknown` excludes prior discoveries, not same-check ties.
3. **Unique defects.** `firstLoss` partitions introductions inside each town
   and mask, crediting the furthest stage reached by **any** generated asset
   across revisions and reruns. No evaluation by cutoff does not identify
   why a defect was never exercised. For evaluated defects, check for an
   affected component, trigger, observation, recognition, then independent
   confirmation. Count an independent confirmation as success; otherwise
   report correlated, unknown or both (`mixedProvenance`) among the
   confirmations. The counts sum to `totals.introducedDefects`. This is
   not an order-of-discovery test. Exclusive first discoveries also exclude
   same-check positives from other suites. Classify each detector–defect pair
   against implementation and earlier sources using native provenance.
   Shared and missing dimensions can each have multiple entries per pair.
   Unknown is not independent. No independent confirmations does not mean
   no defects or no generated findings.

## Controlled fault probes

These isolated checks are **not** extra town observations. For each of the
ten native categories and seeds 1–32, submit a synthetic AI-generated
asset and one fixed-address fault to `evaluateCheckExecution`, then pass
evidence through `recordTestingEvidence` and `detectorAssessments`. Hold
component, high coverage, low complexity, strong oracle, reproducibility,
environment and requirements favorable except for the named change.
The v2 panel traces snapshot each selected asset's test revision, modeled
code and behavioral coverage, oracle quality and `encodesIncorrectBehavior`
flag at the check, not at the end of the run after possible maintenance.
`coverage` averages the three modeled signals over **executions** (including
reruns, excluding blocked selections). It also partitions affected pairs
by the incorrect-behavior flag. An unflagged oracle is not a verified one;
neither signal measures the fraction of actual program paths executed.
A useful execution is not evidence of a correct assertion.

On the targeted panel, 195 executions averaged 0.827 code coverage,
0.634 behavioral coverage and 0.682 oracle quality. Of those, 26 carried
the incorrect-behavior flag. They encountered six affected pairs and
recognized none. The specification switch left mean code coverage at
0.827, raised behavioral coverage to 0.650 and oracle quality to 0.718,
and left 11 of 200 executions flagged. The one affected pair in that
subset was not recognized. All seven recognitions in each panel came
from unflagged assets. These are execution-weighted signals, not estimates
of the effect of repairing one oracle.

The following are measured controls, **320 checks per row**, not inferred
properties of the town assets.

| Probe | Code / behavioral coverage | Triggered | Observed | Recognized | Independent |
|---|---|---:|---:|---:|---:|
| Shared sources | 1 / 1 | 196 | 193 | 64 | 0 |
| Execution only | 1 / 0 | 118 | 116 | 50 | 0 |
| Behavioral only | 0 / 1 | 150 | 148 | 55 | 0 |
| Neither | 0 / 0 | 0 | 0 | 0 | 0 |
| Separate sources | 1 / 1 | 196 | 193 | 172 | 172 |
| Separate, execution only | 1 / 0 | 118 | 116 | 110 | 110 |
| Separate except shared oracle | 1 / 1 | 196 | 193 | 165 | 0 |
| Separate except missing oracle ID | 1 / 1 | 196 | 193 | 172 | 0 |
| Separate, encodes incorrect behavior | 1 / 1 | 196 | 193 | 7 | 7 |

**Coverage is a signal, not a gate.** Either coverage input alone can
trigger a fault. With both zero or the wrong component there are no
triggers. Lowering observability to zero still leaves 59 observations
because the model has a floor. Setting oracle quality to zero instead
preserves all 193 observations but eliminates recognition.

**Provenance does not certify correctness.** `separateSources` supplies
distinct synthetic organization, actor, model, context, toolchain,
specification and oracle. Sharing just the assertion rubric makes all
165 confirmations correlated; omitting its ID makes all 172 unknown.
Conversely, `encodesIncorrectBehavior` penalizes recognition without
prohibiting it. The seven surviving confirmations are still classified
independent. Neither those seven nor the 110 with no behavioral coverage
establish a correct assertion. The independent-spec switch retains the
original shared sources; changing just one shared dimension also leaves
other shared sources intact.

**Red checks are not discoveries.** With no fault, the clean suite has
zero failures. An always-broken assertion on that same clean suite
produces 320 `failedChecks`, all `nonDefectFailures`, and zero findings.
These controls test model behavior, not workplace effectiveness. No
detection coefficients or provenance rules are fitted.
