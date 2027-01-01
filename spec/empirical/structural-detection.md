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

**First losses.** Of 195 targeted executions, 118 had no live defect
to exercise. The remaining 77 encountered 120 matching asset–fault
pairs: 76 never triggered, 35 triggered without observation, two reached
the oracle without recognition and seven were recognized. Among the
165 useful executions alone there were 114 matching pairs, 43 triggers,
nine observations and the same seven recognitions. These are simulated
trigger events, not recovered input strings. No observed pair proved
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
3. **Unique findings.** Deduplicate qualified identities inside each town
   and mask. Exclusive first discoveries also exclude same-check positives
   from other suites. Classify each distinct detector–defect confirmation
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
The clean check has no fault. Off-target and zero-coverage controls test
reach; low observability tests the observation stage (which has a floor);
zero oracle tests recognition. Shared sources and the independent-spec
switch retain identical recorded sources. Changing only the recorded
specification, model family/version or assertion rubric leaves other
shared sources intact. The execution-only probe holds code coverage at
one but sets behavioral coverage to zero: the existing trigger model
still credits code coverage, so this is **not** an unreachable control.
`separateSources` instead
supplies fully distinct synthetic provenance, including organization,
actor, model, context, toolchain, specification and oracle. A successful
positive control establishes reachability of the classifier, **not**
that native tests have such evidence or that generated tests are effective
in workplaces. No detection coefficients or provenance rules are fitted.
