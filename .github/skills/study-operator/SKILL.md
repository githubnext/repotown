---
name: study-operator
description: Discover, design, estimate, run, monitor, compare, and reproduce RepoTown simulation studies through the repotown CLI, MCP server, and Clover chat.
---

# Operate RepoTown Studies

Use RepoTown Studies as the single research workflow across `./repotown studies`,
`./repotown mcp`, Clover chat (`/studies`), and `studies.html`. Never invoke
retired standalone experiment scripts or fabricate unmeasured outcomes.

## 1. Discover and inspect before running

1. Check environment readiness and browse available studies:

   ```sh
   ./repotown doctor
   ./repotown studies list
   ./repotown studies search maintenance --json
   ./repotown studies describe campaign-portfolio
   ./repotown studies schema campaign-portfolio
   ./repotown studies capabilities --json
   ```

2. Inspect the study's research question, hypotheses, ODD protocol, arm
   definitions, reference arm, valid parameter ranges/units/defaults, and
   metric semantics (`unit`, `direction`, `aggregation`, `censoring`,
   `missingness`, `latent` vs `observed`) from `describe` and `schema`
   before proposing a variant.

For testing Studies A–G, use
`./repotown studies describe testing-agent-independence --fields treatmentAudit --json`
or project `treatmentAudit` from MCP `study_describe`. Check `factors`,
`workloadChanges`, `coupledBom` and `confounded` against the reference. Initial
candidate eligibility is not realized generation. Report bundled arms as
policy comparisons; use the [paired reassessment](../../../spec/empirical/testing-effectiveness.md#135-paired-reassessment-trace-v2)
for isolated synthetic effects, not evidence of real-world independence.

## 2. Author, validate, and estimate budgets

1. Create a bounded variant with explicit seeds, horizon, or parameter overrides:

   ```sh
   ./repotown studies create my-study --from campaign-portfolio --seeds 7,19,41,73
   ./repotown studies validate my-study.json
   ./repotown studies register my-study.json
   ./repotown studies plan my-study
   ./repotown studies estimate my-study --json
   ```

2. Check total trials, worker parallelism, simulation horizon, cached
   measurements, external inference requirements (`false` for ordinary
   statistical studies), and computational vs simulated enterprise budgets
   before launching large sweeps. Unknown estimates are reported explicitly.

## 3. Execute, monitor, and recover persisted runs

1. Run foreground or background studies with bounded resources:

   ```sh
   ./repotown studies run my-study --jobs 4 --budget-seconds 300 --background
   ./repotown studies runs
   ./repotown studies status RUN_ID
   ./repotown studies events RUN_ID --jsonl
   ```

2. Every run persists under `.repotown/runs/<RUN_ID>/` across CLI, MCP, and
   server-backed Clover sessions. If interrupted or cancelled:

   ```sh
   ./repotown studies cancel RUN_ID
   ./repotown studies resume RUN_ID
   ./repotown studies retry RUN_ID --failed-only
   ```

## 4. Analyze, verify, and interpret scientifically

1. Retrieve summaries, compare runs, and verify deterministic reproduction:

   ```sh
   ./repotown studies results RUN_ID
   ./repotown studies metrics RUN_ID --json
   ./repotown studies compare RUN_A RUN_B
   ./repotown studies explain RUN_ID
   ./repotown studies verify RUN_ID
   ./repotown studies export RUN_ID --sanitized --out bundle.json
   ```

2. Distinguish **execution status** (`completed`, `cancelled`, `failed`) from
   **scientific decision** (`supported`, `rejected`, `inconclusive`,
   `insufficient-evidence`, `abstain`). A completed 2-seed smoke test or
   overlapping confidence interval must be reported as `insufficient-evidence`
   or `inconclusive`, never as confirmed real-world guidance.
3. Keep imported enterprise evidence outside the repository checkout (`0600`
   permissions) and share only sanitized reproduction bundles.

## 5. Equivalent MCP and Clover workflows

For [native adoption calibration](../../../spec/empirical/adoption-calibration.md),
list the frozen points with `./repotown studies adoption-panels --calibration --json`,
MCP `study_adoption_calibration` or server-backed Clover `/studies calibration`.
Select one point at a time, then plan and run it as an ordinary Study.
Reduce all 41 completed IDs together. Keep the empirical abstention separate
from the synthetic population and its held-out decision replay.

For continuation, take `checkpoint` from a Workshop report. Pass the same
JSON object as `checkpoint` with an absolute `week` to `study_workshop`,
`/studies workshop JSON`, or `./repotown studies workshop input.json --json`.
Omit the starting configuration. For a counterfactual add
`"branch":{"task":"notes","action":"actions"}` if that choice is legal.
Reuse the parent for the baseline; compare within seed, not across policies
as if independent. `deterministic-continuation` exercises these branches
and exact JSON recovery. `studies resume RUN_ID` instead continues a run
from verified trial records. Never edit archived checkpoints.

- **Gameplay**: `./repotown studies workshop --json`, `study_workshop` and
  `/studies workshop notes actions` inspect an isolated Workshop attempt.
  Set `gameId` to `from-zero` or `automation-overload` for the other challenges.
  Start with `./repotown studies describe automation-break-even` or the
  [calibration protocol](../../../spec/empirical/automation-gameplay.md#reproduction-and-optimization-loop).
  Pair policies inside the same scenario. Review all gates, not just the
  primary metric. Freeze before holdout; do not retune or install proposals.
  Keep de-identified human evidence in local trace files, not chat or shared
  links. See the [playtest protocol](../../../spec/empirical/going-viral.md#participant-evidence).
- **MCP (`./repotown mcp`)**: Use `study_list`, `study_describe`, `study_schema`,
  `study_validate`, `study_plan`, `study_estimate`, `study_run`, `study_runs`,
  `study_status`, `study_events`, `study_cancel`, `study_resume`,
  `study_results`, `study_compare`, `study_diagnose`, `study_replay`,
  `study_verify`, and `study_artifacts` with bounded pagination and field
  projection.
- **Clover chat**: Use `/studies` commands (`/studies list`, `/studies search`,
  `/studies describe`, `/studies run`, `/studies compare`, `/studies explain`,
  `/studies dashboard`) or natural-language questions backed by registered
  study tools.
