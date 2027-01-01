# Recovering the Phase 2G Morris screen

The [historical design](fixtures/agent-adoption-morris-screen-v1.json) and
[original manifest](fixtures/agent-adoption-morris-screen-run-manifest.json)
are inputs, not responses. Point 0 paused at 20/32 trials: the 180 s
wall-clock limit triggered at 180.391 s; elapsed time was 184.074 s after
shutdown. There were no failed cells and peak concurrency was one. The host
memory observation does not establish a cause. Node v26.13.1 was unsupported,
even though a separate doctor invocation passed. **None of those cells is
eligible for reuse.** The corrected matched/matched point 0 is reproduced
from the generator, not inferred from conflicting historical prose.

## Pilot and completion budget (before dispatch)

On Linux x64 (two available CPUs, AMD EPYC 9V74, 7.5 GiB, no swap),
Node v26.15.1, #634 `1943b193d922b0a2c7ed0e9691a5e8844f78fa96`,
`run-20270101083820-adoption-pilot-46991d02` ran the exact registered
point-zero configurations and seeds with one worker. From the design JSON
use `{id:"adoption-pilot", template:study, seeds:replication.seeds,
arms:point0Comparison.intendedArmConfigurations}` as `pilot.json`, then
`./repotown studies run pilot.json --jobs 1 --max-workers 1 --max-trials 32
--max-iterations 32 --max-inference-calls 0 --budget-seconds 900 --json`
and `./repotown studies verify RUN_ID --jobs 1 --json`.

* CLI elapsed 55.622 s including startup (2.069 s from process start to
  first `trial.started`), 32/32 completed. Trial duration median 1.276 s,
  nearest-rank p95 2.673 s, max 6.538 s. Worker occupied 51.350 s (92.3%
  of elapsed); process CPU 33.369 s. From checkpoint `completedAt` to
  `trial.completed` (hash, atomic write and state update), median 3 ms,
  108 ms total at millisecond resolution. Store size 4,476,544 bytes.
* Full verification took 181.840 s, 0 mismatches. Peak RSS was 263,508
  KiB executing and 307,408 KiB verifying (`process.resourceUsage`).
  One-minute load 5.13 → 4.64 → 12.73: substantial shared-host contention.
* Provision **3 hours** for 32 serial points plus replay (linear projection
  29.7 + 97.0 minutes before contingency), 1 GiB process allowance and
  512 MiB disk. This is a planning estimate, not a claim of speedup or
  reservation. No concurrent point dispatch. Stop at a trial boundary if
  resources run out. The amended execution uses the simulator's Reset with
  full configuration and seed for up to 32 trials per worker, waiting for
  the new run's step-zero snapshot before advancing. Discard the worker
  after an error. The reset pilot replayed all 32 fresh-worker observations
  exactly (29.458 s, 351,792 KiB peak, load 6.78 → 6.83); different loads
  preclude attributing the wall-time difference to reset alone.

The [execution amendment](fixtures/agent-adoption-morris-amendment-v2.json)
keeps the same 32 points × A–H × seeds 950101–950104. The opt-in paired
diagnostics change `inference.mjs`'s source hash; every invocation verifies
the amended hash, other frozen dependencies and the equality of **all**
regenerated points and stream seeds. Only verification minutes are rounded.
The prior-quantile stream seeds are not simulation seeds.

## Operator procedure

Use a built checkout and one supported Node executable (≥26.15.1) on `PATH`
for **every** invocation. Use the same Studies directory throughout; the
default is `.repotown/runs`. First time the separate one-worker pilot and
replay, and publish the measured resource forecast as required by the
amendment. Do not use that pilot as a screen run.

```sh
node --version
./repotown doctor
./repotown studies adoption-morris --json
./repotown studies adoption-morris --point 0 --json
```

The first Studies command inspects progress only. The second runs at most one
logical point, synchronously, with one worker and zero external inference.
Repeat it with the **same index** after cancellation, a failed trial, process
death or a budget pause. A completed index is a no-op. Advance manually to
`nextPoint` only after completion. An exclusive Studies file lock prevents
concurrent dispatch. Do not change seeds, override budgets, use `--background`
or use generic `resume`/`retry` for these runs. To watch or stop an attempt,
use its returned `runId` from another terminal:

```sh
./repotown studies status RUN_ID --json
./repotown studies events RUN_ID --jsonl
./repotown studies cancel RUN_ID
./repotown studies adoption-morris --json
```

Each attempt has 900 s of host time, not a longer simulation horizon.
Studies stores cumulative limits, so the next wall-clock ceiling adds 900 s
to persisted elapsed time and trial accounting allows for prior unsuccessful
attempts. The planned matrix never grows. An interrupted trial restarts from
its original inputs; completed trials are not rerun. Studies checkpoints
are the only trial store. No in-flight world or partial response is merged.

## Integrity and interpretation

Progress reports the number of verified cells, remaining cells, ordered
unresolved trial IDs for started points, and per-point digests in plan order.
Timing and run IDs are operational metadata. The digest covers the ordered
trial IDs and result hashes, with null slots for pending cells. Recovery
re-resolves the registered Study, checks the exact Node version, built
simulation and worker files, recipe, ODD, graph, measurement definitions,
arm configs and ordered plan. Git revision is recorded; documentation-only
commits outside the pinned inputs do not change the simulator. Duplicate
runs, misplaced or duplicate checkpoints, mismatched cells and missing
previously completed records stop recovery. Restore the matching build and
intact original run directory; never edit, relabel or splice records.

```sh
./repotown studies adoption-morris --analysis --json
```

This reads verified trials in design order, not cached summaries. Incomplete
coverage yields missing point indices, **not** provisional rankings. See
[sensitivity analysis](adoption-sensitivity.md) for estimands and exclusions.

On a server-backed adoption run, `./repotown studies diagnose RUN_ID --json`,
MCP `study_diagnose`, Clover `/studies diagnose RUN_ID` and **Inspect
evidence** share a read-only receipt. `morris.incompletePoints` and
`morris.operation` distinguish a live point (inspect status) from an
interrupted one (resume the same index). The remaining-time estimate
uses completed points in this store only and excludes replay. An empty
store has no measured rate. Once all points are present, `morris.sensitivity`
lists supported balanced effects with trajectory counts and rank diagnostics;
the full analysis command retains unsupported transitions and exploratory
contrasts. Neither operation automatically verifies replay. Browser-local
snapshots cannot read a server's run store and are not authenticated.
