# Phase 2G.2 — Mechanism validation

Exploratory synthetic diagnostics, not a replacement for the
[qualified fixed cohort](adoption-qualification.md). No refitting, retuning,
automatic remediation or changes to the historical exposure gates.

## Design fixed before execution

Use the same four development seeds 950101–950104 and complete A–H blocks
for the three sensitivity panels. No seed replacement, favorable stopping, or filling in missing
ratios. One worker per invocation, 32 trials and 32 iterations per point,
zero external calls. Use the existing Studies store and resume interrupted
points by run ID. Each point is a normal `agent-adoption-verification` variant.
The separate downstream transfer benchmark uses 16 `cross-model-convergence`
v1 observations. After seeing the native pilot diverge from the published
percentages, add a descriptive anchor before interpreting them: reobserve
all 80 historical seeds 810001–810080 for A and B, in two batches of 40
per arm. This is neither another sensitivity sample nor requalification.

* **adoption-policy-availability/v1**: repeat the 32 frozen Morris inputs
  with passive testing diagnostics. Count no uptake as an observed policy
  outcome, not an exclusion. Compare point/arm/seed non-generation against
  the original receipt. Analyze all 13 responses separately using the same
  prior-quantile steps, trajectories and leave-one-trajectory-out ranks.
  Summarize realized exposure descriptively only: selection and downstream
  opportunities are post-treatment variables.
* **adoption-controlled-mechanisms/v1**: cross initial defect matching
  and implementation demand matching on identical offered tasks. Contrast
  each switch at both settings of the other. Matching draws on common tasks
  does not equate completed work, repairs, or reviews. Separately examine
  shared vs independent specifications under matched generation opportunities,
  not by restricting the natural sample to adopters. Switch off preparation
  and interruption penalties one at a time on the native background.
* **adoption-organization/v1**: change natural testing availability,
  scheduling or failure triggers; compare 15 vs 30 minutes, incremental
  vs reallocated reviewers, sustained intake to day seven and stopping
  intake after day four at the same seven-day cutoff. Friday adds one
  workday; Saturday and Sunday are not two more reviewer shifts. Drain
  is a window, not a guarantee of completion.

For the latter two panels compare discrete switches in their stated units
on balanced means, B−A, F−E, (F−E)−(B−A), C−A, D−B and (D−C)−(B−A).
Rank mean absolute paired changes across declared backgrounds by outcome,
preserving ties; omit one seed at a time. Withhold an edge with any missing
required pair. Ranks across differently sized switches are design dependent.
Treat four seeds as a pilot, not independent confirmation of #642.

### Supplemental targeting ablation (post hoc)

After observing zero generated-asset evidence despite execution on both
matched specification policies, inspect component overlap. The organizational
generator targets `core-1`. The check selector admits `core*` assets broadly,
but conditional detection requires exact component overlap. The intake uses
`dayN-M` regions. This mismatch can prevent detection even if generation,
acceptance and execution succeed. It cannot explain **non-generation**.

Before dispatching the follow-up, hold all matched addresses and the two
specification policies fixed; replace only the generated asset's component
list with all regions of the declared input tape. This is an intentionally
broad synthetic opportunity control, with advance knowledge of scheduled
regions but no use of defect truth. It changes selection into checks too;
it is not a feasible targeting forecast. Keep the three additional edges
separate from the originally declared rankings. Compare shared and independent
specifications under broad targeting and each against its `core-1` control.

## Reproduction

Use a fresh Studies store, Node 26.15.1 and the checked-out source build.
The [machine-readable publication](fixtures/agent-adoption-mechanisms-v1.json)
contains observations reduced from runs, **not** editable checkpoints.
These are normal Studies commands, not another execution service.

```sh
npm ci
npm run build
./repotown doctor
./repotown studies list
./repotown studies describe agent-adoption-verification --json
./repotown studies schema agent-adoption-verification --json
mkdir -p .repotown/reproduction
./repotown studies adoption-panels --json --out .repotown/reproduction/design.json
node -e 'for (const [name, spec] of Object.entries(require("./.repotown/reproduction/design.json").specs)) require("node:fs").writeFileSync(`.repotown/reproduction/${name}.study.json`, JSON.stringify(spec))'
for spec in .repotown/reproduction/*.study.json; do
  ./repotown studies estimate "$spec" &&
  ./repotown studies run "$spec" --jobs 1 --budget-seconds 900 --max-inference-calls 0 \
    --idempotency-key "$(basename "$spec" .study.json)" || break
done
./repotown studies runs
```

Use `./repotown studies status ID`, `./repotown studies resume ID --jobs 1`
and `./repotown studies verify ID --jobs 1` per point. Resume from the
existing checkpoints, increasing the cumulative time budget if necessary.
Use all 54 **distinct completed run IDs** in a comma-separated `IDS`:

```sh
./repotown studies adoption-panels --runs "$IDS" --json --out .repotown/reproduction/report.json
```

Compare `runs[point].trialDigest` (SHA-256 of ordered trial digests), not
timestamps, revision labels or run IDs. The worker digest alone does not
identify imported modules. Use the recorded source revisions and compare
trial content; qualification is not a signature. `levels` are complete-seed
means, including mean within-seed ratios; `observed` counts non-null seeds
when a mean is withheld. `anchor` and `intervals` use deterministic
1,000-draw paired pointwise intervals, not simultaneous or model-error
intervals. `commonTasks` matches only unique targets present in both arms
of each switch and is descriptive because starting or finishing is selected.
`sensitivity` reports the absolute value of each within-seed mean contrast
change averaged over supported edges. A zero is ranked; a missing factor
has no rank. `availability` separately retains the Morris step units.

Use `./repotown studies diagnose ID --json`, MCP `study_diagnose` with
`runId`, or server-backed Clover `/studies diagnose ID`. The per-run
`interventionExposure` counts **cells** with positive, zero or unknown
stage measurements; not every stage has the same unit or denominator.
Assignment is the requested intervention, availability the resolved access,
eligibility a qualifying opportunity, selection an actor or policy decision,
execution actual service and delivered effect an observed proximal output,
not a causal effect. In the AI funnel the generation mechanism executes at
candidate creation; downstream **test asset execution** is a separate stage.
`parameterLiterature` is contextual; the 15 `parameterEvidenceGaps` remain.
Read [primary evidence and identification limits](adoption-literature.md#coding-agent-adoption)
before interpreting a numeric switch. Fitting is deferred to Phase 2G.3.
