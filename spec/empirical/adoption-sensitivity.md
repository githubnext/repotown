# Adoption: paired sensitivity and resampling precision

This is a synthetic diagnostic of the [registered adoption Study](agent-adoption-verification.md).
It does not calibrate a mechanism or validate an intervention. The
[execution amendment](fixtures/agent-adoption-morris-amendment-v2.json)
does not change the [frozen design](fixtures/agent-adoption-morris-screen-v1.json).
Do not combine the interrupted historical attempt, timing pilots, replays
or repeated executions with the amended sample.

[Phase 2G.2](adoption-mechanisms.md) separately reports assignment including
non-use, controlled opportunities and organizational sensitivity. It does
not replace this historical exposure gate or change this screen's ranks.

## Morris reduction

```sh
./repotown studies adoption-morris --json
./repotown studies adoption-morris --analysis --json
```

Both commands are read-only. The first reports execution coverage and
remaining cells. The second returns **no ranks** before all 32 runs are
complete. It uses the verified Studies records, not a table of precomputed
arm means. It replays `screen` in design order, checking each point and
stream seed. The optional `pairedReplicates` mode adds transition diagnostics;
it does not change the generator, signed step or legacy screen results.

For each point the existing receipt audit checks matched inputs and
realized review, delegation and staffing exposure. A missing or duplicate
planned cell, inconsistent receipt or incompatible run is an error. An
inactive cell, no implementation claim or first-production assessment,
or no candidate generation in an AI-generated cell makes that **point**
unsupported. Configuration alone is not evidence that the mechanism ran.

The staffing factor compares **policy assignments**, not the effect of
performing an extra repair or inspection. `staffingService` separately
reports author inspection in cross-trained cells and additional-peer
repair in four-reviewer shared cells, by seed and arm. A zero is inactive
service, not evidence of a successful repair or a structural zero effect.
These post-assignment events do not select observations into the policy
comparison. Missing hours cannot establish service exposure.
The output records the cells responsible, missing outcomes and the count
of defects still censored at cutoff. It does not treat censored work as
eventual success or infer eventual escapes.

For each of the 13 registered outcomes, `balanced` first averages the
eight A–H measurements **within** each seed 950101–950104. This includes
averaging the observed arm ratios, not dividing pooled totals. Zero
introduced defects or zero clean merges make the corresponding escape
probability or cost per clean merge unavailable; the receipt's `null`
is not a zero or the transport sentinel. Only when both endpoints have
all four seed responses does the step contribute:

```
effect = (mean(after responses) − mean(before responses)) / signed quantile step
muStar = mean(abs(effect)) over valid trajectories
```

`supplemental` instead constructs B−A, F−E, (F−E)−(B−A) (reviewer
capacity × adoption), and (D−C)−(B−A) (quotation × adoption) **within
seed** before applying the same screen. It covers the defect, review
load/service, delivery, backlog and unit-cost responses. Missing data in
an arm outside that contrast do not erase the contrast. These exploratory
screens can reveal differences concealed by the balanced mean; they are
not part of the Phase 2G interval family.

`statistics` reports each factor's signed elementary effects by trajectory,
valid indices, missing and unsupported transitions, `n`, complete seed
pairs (`4n`), `muStar` and sample standard deviation (`sd`, unavailable
for fewer than two effects). The four common seeds recur throughout the
design. The pairs are coverage counts, **not** independent replications
across points. `signedMean` follows increasing prior quantile for minutes
and the declared first-to-second category for binary choices. It is
withheld for the nominal, multi-level staffing and delegation policies.
The step is ±0.5 in prior quantiles, not one physical minute or one
reviewer; rounding occurs at configuration. Category ordering determines
which transitions are sampled. Reviewer count stays in the masks and
is not the staffing factor. Runner capacity, detection and supervision
intensity are not independently varied.

Ranks compare `muStar` **within** an outcome and response only. Ties have
the same rank, zero is a valid estimate, and no support means no rank.
`leaveOneOutRanks` omits each trajectory in turn for every factor and
reranks the supported estimates; it is withheld for fewer than two valid
effects. Compare support alongside ranks: even an unchanged rank with
four trajectories is not evidence of stable or causal importance.

## Phase 2G audit and supplemental precision check

Use the fixed-cohort audit first. It requires compatible completed
checkpoints, the specified treatments and inputs, active exposures and
exactly one A–H block for each seed 810001–810080. The independent
resampling unit **assumed** by the bootstrap is one complete matched
synthetic seed, not a cell, a run shard, a resumed prefix, a branch or a
second execution of the same seeds. Matching is not a test of independence.
These are separate four-day trials, not continuation children; do not
append seven-day outcomes sharing the first four days. Missing clean
merges invalidate the complete family. Unfinished demand and open defects
remain right-censored; clean merges measure delivery through cutoff only.

For persisted runs in the current Studies workspace, substitute the
verified run IDs as separate arguments. This JavaScript reads existing
results through the Studies service and dispatches no simulations:

```sh
node --input-type=module - RUN_ID_1 RUN_ID_2 <<'JS'
import { createStudiesService } from "./src/studies/api.mjs";
import { phase2gTailStability } from "./src/engine/adoption-factorial.js";
import assert from "node:assert/strict";
const service = createStudiesService();
const audit = await service.adoptionCohort(process.argv.slice(2));
const rows = [];
for (const id of audit.runIds) {
  for (let offset = 0; ; offset += 200) {
    const result = await service.results(id, { includeTrials: true, limit: 200, offset });
    for (const { arm, seed, state } of result.trials)
      rows.push({ arm, seed, values: { cleanMerges: state.cleanMerges } });
    if (!result.trialsPagination.hasMore) break;
  }
}
const start = performance.now();
const check = phase2gTailStability(rows, audit.seeds);
const elapsedMs = performance.now() - start;
for (const [name, { primary, delta }] of Object.entries(check.family)) {
  const recorded = audit.phase2g.family[name];
  assert.deepEqual(primary.simultaneousCi, recorded.simultaneousCi);
  assert.equal(primary.decision, recorded.decision);
  assert.equal(delta, recorded.delta);
}
console.log(JSON.stringify({ runIds: audit.runIds, qualification: audit.phase2g.qualification,
  elapsedMs, ...check }, null, 2));
JS
```

The six primary comparisons and three interactions use the original
paired percentile bootstrap, Bonferroni α = 0.05/9 and a margin of one
clean merge. Equivalence requires both endpoints strictly inside (−1, 1);
an increase requires the lower endpoint above +1, a decrease the upper
below −1. Touching a boundary is inconclusive. The original 1,000 draws
give only **2.78 expected draws per tail**. Each of ten supplemental keys
`posthoc-phase2g-tail-stability:<contrast>:0` through `:9` uses 20,000
draws (55.56 expected per tail). These keys are repeated numerical checks
on the same 80 seeds, not new data. `lowerRange` and `upperRange` span
the ten endpoints separately; `agreements` counts decisions matching the
primary. Individual keys, endpoints and decisions are retained.

At most 1.8 million supplemental means require 144 million sampled seed
differences. Constant series bypass resampling; `supplementalCost` reports
the actual counts excluding recomputation of the primary intervals.
Elapsed time above includes that recomputation but not loading or auditing
the cohort. This measures Monte Carlo precision, **not** simultaneous
coverage, model uncertainty, external validity or qualification. Preserve
the primary results and their dependency-graph caveat regardless of
agreement. No extra simulator trials or external inference are required.
