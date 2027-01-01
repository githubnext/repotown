# Phase 2G.1: adoption qualification and sensitivity recovery

**Scope:** synthetic, four-day native adoption, measurement v1. The
[publication receipt](fixtures/agent-adoption-qualification-v1.json) records
the five matched batches, nine primary intervals, 90 supplemental intervals,
graph fingerprint, reason codes, point manifests and screening estimates.
It is a projection, not a checkpoint. The [historical protocol and
results](agent-adoption-verification.md#phase-2g-fixed-cohort-scorecard),
failed run and v2 interpretation are unchanged.

## Qualification

| Measurement | Merged #634 | Phase 2G.1 |
| --- | --- | --- |
| Adoption graph | v2 incomplete | v3 semantically audited, not empirically validated |
| Explicit catalog dependencies | 3/13; 10 undeclared | 13/13 audited, 11 leaves, 3 catalog edges, 272 typed references |
| Invalid references | No equivalent typed audit | 0 in the registered graph |
| Family contrasts withheld for missing graph coverage | 9/9 | 0/9 in the new receipt; still 9/9 historically |
| Incorrect suppression | Not counted | 0 in scoped negative controls; not a catalog-wide estimate |
| Interface disagreements | No shared receipt | 0 on the same persisted point across CLI, MCP, Clover and Chrome |
| Missing limitation propagation | Unknown through undeclared edges | 0 in the current adoption audit; removal detected in mutation tests |
| Unsupported empirical conclusions | None claimed | None claimed |

See the [reducer audit](../modeling-inventory.md) for the typed inputs.
Coverage elsewhere is not inferred: the other 92 templates remain unknown.
The graph fingerprint identifies the recorded graph, not a signed attestation.
A measurement edge does not imply an identified causal effect. A limitation
on assigned quotes does not affect inspection seconds or completed verdicts.
The cutoff quality caveat reaches escape probability through both counts,
and modeled cost per clean merge through clean merges. The price assumption
applies only to cost. The workplace validation gap applies to every claim.

### Matched cohort

Neither published run store was available here. The earlier worker and ODD
digests differ from #634, so the published table is a comparison target,
not trial evidence for a new claim. We reran A–H for seeds 810001–810080
on #634, then verified all 640 cells against the current implementation
(zero mismatches). The #634 graph stays `not-qualified`. Two v2 source
labels referred to the review ledger rather than its final reduction.
Only for that exact revision the receipt acknowledges those labels:
`reviewExposure` sums inspection seconds including partial work and counts
non-null `verdictAt` values. The reducer, units, cutoff, requested and
resolved treatments, arm inputs and measurements have not changed.

Execution, replay, accounting, exposure and dependency coverage are
supported. Internal validity is conditional on the synthetic protocol.
Six contrasts are conditionally supported and three are inconclusive;
there is no overall winner.
Empirical and intervention validity remain unqualified. Outstanding
issues and censored defects preclude eventual safety or sustainability
claims. Observational follow-up and independent intervention tests would
be needed even if simulation uncertainty went to zero.

All 27 primary numbers match the published table to its precision.
Each seed contributes **one** contrast, including for interactions.
The primary percentile bootstrap uses 1,000 draws and Bonferroni
alpha 0.05/9; the prespecified practical margin is one clean merge.
The last columns show ranges of endpoints across ten independently keyed
20,000-draw repetitions, not new confidence intervals.

| Contrast | Difference | Primary interval | Decision | Lower range | Upper range |
| --- | ---: | --- | --- | --- | --- |
| B−A | 0.088 | [−0.752, 0.903] | Equivalent | −0.713…−0.688 | 0.875…0.925 |
| D−C | 1.338 | [0.397, 2.254] | Inconclusive | 0.363…0.425 | 2.263…2.288 |
| C−A | 1.950 | [1.382, 2.581] | Increase | 1.375…1.413 | 2.518…2.563 |
| D−B | 3.200 | [2.460, 3.890] | Increase | 2.500…2.538 | 3.850…3.888 |
| F−B | 3.488 | [2.883, 4.065] | Increase | 2.825…2.863 | 4.113…4.138 |
| E−A | 1.450 | [1.047, 1.875] | Increase | 1.013…1.038 | 1.888…1.913 |
| (D−C)−(B−A) | 1.250 | [0.414, 2.156] | Inconclusive | 0.325…0.375 | 2.125…2.168 |
| (F−E)−(B−A) | 2.038 | [1.438, 2.725] | Increase | 1.375…1.388 | 2.700…2.725 |
| Three-way | −1.463 | [−2.464, −0.476] | Inconclusive | −2.463…−2.418 | −0.525…−0.463 |

All 90 decisions agreed, including E−A whose minimum lower endpoint was
only 1.0125. Each adjusted tail has **2.78 vs 55.56 expected draws**,
not that many independent observations. The additional 1.8 million
bootstrap means (144 million seed differences) plus primary recalculation
took 2.624 s wall / 1.062 s CPU. This measures Monte Carlo variability,
not model error, coverage, sampling independence or external validity.

## Morris: execution is not exposure

The historical 20 unsupported-runtime trials remain excluded. All four
trajectories, 32 points and 1,024 cells ran under the [execution
amendment](fixtures/agent-adoption-morris-amendment-v2.json). Each point
remains a separate Studies run. Reopening point 31 returned byte-identical
progress without executing another cell.

| Evidence | Historical attempt | Recovery |
| --- | ---: | ---: |
| Execution-complete trajectories / points | 0/4; 0/32 | 4/4; 32/32 |
| Completed cells in complete points | 0 | 1,024 |
| Independently replayed cells / mismatches | 0 / not measured | 1,024 / 0 |
| Cells passing individual exposure and all-outcome availability gates | 0 reusable | 554 |
| Fully eligible balanced points / trajectories | 0; 0 | 15/32; 0/4 |
| Cells entering complete balanced points | 0 | 480 |
| Supported steps per outcome | 0 | 11/28; 17 unsupported |
| Outcomes with some estimate / all seven factors supported | 0/13; 0/13 | 13/13; 0/13 |

In a separate store we terminated point 0 at six completed checkpoints
with SIGTERM and repeated the same command at `a7547f5`. Run
`run-20270101090649-adoption-morris-v2-00-2bc76442` retained those six
files byte-for-byte. All 32 trial bodies and hashes, ordered checkpoint
digest and full results (including graph, exposure and qualification)
matched the uninterrupted point. This control adds no observations.

Nineteen cells failed the native activity audit. Of the AI-generated
cells, 469 had no generated candidates. These exclusions overlap; six
escape probabilities were also missing in already excluded points
8–10. We neither imputed zeros nor selected a subset of arms.
The supported points are 0–3, 12–18 and 28–31. There were 1,950 censored
defect observations across cells, not distinct workplace defects.
Cross-trained authors inspected in 236/256 assigned cells; extra shared
peers repaired in 27/80 applicable cells. Assignment is not use.

Balanced clean-merge effects per unit of **prior quantile**:

| Factor | Valid trajectories (zero-based) | Seed pairs | muStar | Signed mean | SD | Leave-one-out ranks |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Initial defects | 0, 2 | 8 | 1.000 | −1.000 | 0.884 | 1, 2, 4, 1 |
| Implementation | 0, 2 | 8 | 0.875 | −0.875 | 1.237 | 4, 3, 1, 2 |
| Verification minutes | 1, 3 | 8 | 0.719 | −0.344 | 1.016 | 2, 1, 2, 3 |
| Review policy pair | 1, 3 | 8 | 0.500 | −0.500 | 0.177 | 3, 4, 3, 3 |
| Staffing | 0 | 4 | 0.188 | nominal | — | — |
| Delegation | 1, 3 | 8 | 0.000 | nominal | 0.000 | 4, 6, 6, 6 |
| Testing strategy | none | 0 | — | — | — | unranked |

No complete testing-strategy transition survives. The other estimates
use just one or two steps on differing backgrounds and reused seeds.
Ordering nominal categories changes the sampled transitions. The observed
zero for delegation is not a general null result. In the separately
exploratory clean-merge screen, the initial-defect mode had muStar 5.25
for B−A versus 0.75 for F−E and 5.50 for the staffing interaction;
implementation mode had 1.50 for the adoption × quotation interaction.
The [full reduction](adoption-sensitivity.md) includes demand, defects,
congestion and unit cost separately. No contrast identifies a causal
coefficient.

All [15 records](../agent-adoption-mechanisms.json) have documented
origins (nine hypothetical, six convenience). Eight cite contextual
sources. Verification minutes is the sole directly varied numeric input;
its two supported steps gave the largest balanced implementation-hours
effect (29.793 hours per quantile unit), not 29.793 hours per minute.
The other 14 lack individual estimates. No empirical priors or independent
validations are established. The [research matrix](enterprise-calibration.md#native-adoption-research-priorities)
prioritizes measuring demand, first-production quality and verification
separately; recover testing exposure before comparing it. No robust
importance threshold is established. D1–D5 remain open.

## Performance and implementation boundaries

Node v26.15.1, Linux x64, two available AMD EPYC 9V74 CPUs, 7.5 GiB,
no swap. For the paired probe use the [pilot procedure](adoption-recovery.md)
with ID `paired-pilot`, only seed 950101, all eight point-zero arms,
`--jobs 1 --budget-seconds 900`, then `studies verify` with one worker.
Use separate local ext4 stores, the same Node compile cache and alternate
baseline then candidate serially. Discard one warm-up pair, then take
medians of three pairs. All paired trial digests agreed. Start load
8.76–9.81; other work ran on this shared host. Raw times and artifact
bytes are in `resources` in the receipt.

| Median | #634 `1943b19` | Candidate `9bb14d7` |
| --- | ---: | ---: |
| CLI startup to first trial | 1.303 s | 1.451 s |
| Median trial | 2.431 s | 2.490 s |
| Median checkpoint to completed event | 1 ms | 1 ms |
| Eight-cell run (range) | 22.452 s (20.552–23.285) | 21.686 s (19.126–23.328) |
| Verification (range) | 20.187 s (17.018–20.583) | 9.385 s (9.287–12.424) |
| Run / replay peak RSS | 249,028 / 225,808 KiB | 255,228 / 300,516 KiB |
| Run store, logical bytes | 2,095,911 | 2,128,428 |

Use `process.resourceUsage()` at CLI exit, `performance.now()` for
elapsed time, `os.loadavg()[0]` at start and checkpoint `durationMs`.
Approximate persistence as `trial.completed.timestamp − completedAt`;
this includes state updates, not a filesystem-only benchmark. The full
five-batch rerun took 1,166.348 s with two workers; serial requalification
took 253.218 s, peak 523,380 KiB. The 32 serial Morris commands took
878.520 s combined, median 28.548 s (12.148–48.915), peak 397,956 KiB,
start loads 4.60–10.18. Serial replay took 333.016 s, peak 437,160 KiB,
start loads 2.39–4.73. The screen store occupied 131,588,902 logical bytes.
These are separate workloads, not a paired speedup.

For graph probes resolve the registered entry once per revision and time
200 calls per operation in one warm-up and three measured batches. Median
wall ms per operation, #634 → `9bb14d7`: `metricDependencyGraphStatus`
0.0004 → 0.2213 (v2 only checked presence), `metricLimitations` over all
13 names 0.0143 → 0.1234, `buildMetricsMetadata` 0.3641 → 1.5809,
`studyQualification` absent → 0.4418. Removing duplicate validation,
definition resolution and deep clones yielded a separate final metadata
probe of 0.2911 ms under lighter load (4.76). Changes in load, call order
and the small sample preclude a general performance claim.

The existing worker resets for at most 32 adoption trials, waits for
step zero and discards failed workers. A point invocation hashes its
runtime once, checks each saved panel and refreshes only the dispatched
panel. Checkpoint validation shares a manifest digest. No persistent
cache bypasses reading the actual implementation or validating mutable
files. The factorial series, paired bootstrap, `screen`, provenance and
limitation validators are shared; no parallel research engine was added.
[Continuation tests](deterministic-continuation.md#additional-live-state-verification)
cover live work, queues, payroll, findings, interruptions and branch
lineage. Initial blocked briefings, arbitrary in-frame restoration,
external collectors and cross-host equivalence of additional cuts remain
open. Study-level recovery is at trial boundaries only.

## Reproduction

Build each checkout with `npm ci && npm run --silent build` under Node
v26.15.1. Set `REPOTOWN_STUDIES_DIR` to an absolute persistent directory;
use a different one for the screen. Keep the same directory through each
workload's verification. No historical work or warm-up is imported.

1. At `1943b193d922b0a2c7ed0e9691a5e8844f78fa96`, reproduce the fixed blocks:

   ```sh
   for first in 810001 810017 810033 810049 810065; do
     ./repotown studies run agent-adoption-verification \
       --seeds "$(seq -s, "$first" "$((first+15))")" --jobs 2 --budget-seconds 900 \
       --idempotency-key "phase2g1-cohort-$first" --json || break
   done
   ```

2. At `a7547f5f1f001fbc936c50bcc34ca291033dfc5f`, use the five comma-separated
   IDs in `./repotown studies adoption-cohort "$IDS" --requalify --jobs 1 --json`.
   Compare `phase2g` separately from `requalification`; do not upgrade v2.
3. At `d004e470943ea4cd38530e1267cbd7ec3312e21e`, follow the [pilot,
   amendment and recovery contract](adoption-recovery.md). For indices 0–31
   in order, run `./repotown studies adoption-morris --point INDEX --json`.
   Check `nextPoint` after each attempt; repeat an interrupted index, never
   skip it. The same compatible publication build can resume these records.
4. At `a7547f5`, run `./repotown studies adoption-morris --json`, then
   `./repotown studies verify RUN_ID --jobs 1 --json` serially on each
   point, `./repotown studies adoption-morris --analysis --json` and
   `./repotown studies diagnose RUN_ID --json`. Compare checkpoint digests
   and the balanced and supplemental statistics, not timestamps or IDs.
   `analysisSha256` hashes the full publication analysis including run IDs
   with Studies `sha256Hex`; it is specific to the retained executions.
