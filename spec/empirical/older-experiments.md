# Earlier experiments in the study catalog

**Run a design** to see what the current engine does. **Show a record**
to read the historical evidence. The catalog never updates a record, runs
a search or installs the selected policy.

```sh
npm run build
node scripts/study.mjs show waypoint-placement
node scripts/study.mjs run waypoint-placement --jobs 2
node scripts/experiments.mjs show 2026-12-14-waypoint-placement
```

Or open [Waypoint placement](https://githubnext.github.io/repotown/studies.html#waypoint-placement)
and choose **Run study**. **Explore** reruns one worker and shows its terminal
dashboard, not a saved world or a frame-by-frame replay. For exact historical
checks use `node scripts/experiments.mjs replay ID` at the recorded revision
with the recorded Node version. A current-engine run can differ: in the
migration check the preplaced arm on `review-0` merged 14 changes, versus 26
in the December 14 record.

## Design and interpretation

1. **Purpose.** Revisit earlier synthetic policy comparisons, not calibrate
   real teams or reproduce old estimates with a different engine.
2. **Entities and scale.** The catalog runs the original trial functions.
   A replicate is a town, service or enterprise, not a PR or individual.
   The [playbook workload](../../src/engine/studies/playbook-study.js)
   starts with ten developers, twenty PRs and normally 24 issues.
3. **Schedule.** One worker step completes a trial. Playbook weeks normally
   run Monday 09:00 to Saturday 09:00 with no post-cutoff work counted.
   Bursts add a warm-up week. Use each source's horizon for other workloads.
4. **Decisions.** Existing playbooks, checks and policies govern actions.
   Compare arms within a workload and its reference only. A common numeric
   index in different records need not mean the same random stream.
5. **Initialization.** Most defaults use indices 0 and 1, not the complete
   archive. For example `developer-flow` index 0 means `flow-panel-01`.
   Out-of-panel indices use `PANEL:additional:INDEX` for new observations.
   Repair uses `repair-development-INDEX`; production uses `production-INDEX`.
   `phishing-overload` takes literal numeric seeds. Downloaded rows include
   the actual `state.townSeed`. Never call a viewed panel fresh validation.
6. **Inputs.** Each [recipe](../../public/cracktro/studies/) selects a
   panel and named policy. The [build](../../scripts/build.mjs) projects
   only the required seed lists and policy overrides into the runtime;
   repair and production use their shared scenario tables. No historical
   measurements enter the [worker](../../public/cracktro/studies/experiment.js).
7. **Observations.** Dashboard bars are terminal means. Two seeds are a
   smoke test, not evidence of an effect. Check exposure, open work and
   censoring alongside delivery; use the original reports for pooled rates,
   planned contrasts, interactions, uncertainty and selection procedures.

Use a [portable selection](studies.md#register-run-and-share) to run more
seeds within the catalog limits (64 seeds, 128 trials). For example:

```json
{"id":"focus-pair","template":"developer-flow","arms":["protected","immediate"],"seeds":[0,1,2,3]}
```

## Coverage

The migration adds 26 selections. Of the 60 dated records at refresh,
39 provide inputs, 18 belong to existing catalog families or their earlier
versions, and three remain archive-only. A family link is not a claim that
its interactive recipe contains every arm in a research panel.

| Catalog ID | Source and comparison |
| --- | --- |
| `playbook-policies` | [Paired](../experiments/2026-12-14-paired.json), excluding the retired `noFlowBonus` arm. |
| `playbook-settings` | December 14 aging, briefing, conflicts, flakes, meetings, priority, retention, setup and sharing. Each has its own reference and seeds. |
| `playbook-search`, `playbook-holdout` | [Training candidates](../npc-tuning.md) and four separate holdouts. Compare finalists within each workload, not training against holdout. |
| `playbook-followup` | Three `followup-*` records: standard, delayed/slow and burst. |
| `agent-delegation`, `review-bonus` | [Ten delegation records and one bonus interaction](../experiments/README.md#delegation-results). Compare developers vs mixed within each workload. |
| `waypoint-placement` | [Preplaced vs backlog](../experiments/2026-12-14-waypoint-placement.json). |
| `change-bursts`, `quality-path` | [Scheduled and live bursts](../change-risk.md) and the [quality path](../experiments/README.md#quality-debt-and-test-failures). |
| `developer-flow` | [23 policies plus five Clover variants](../developer-flow.md); rotation and random responder run 12 days. Compare Clover pairs on the shared 16 seeds only. |
| `recovery-policy`, `decomposition`, `rollout-policy` | [Recovery](recovery-policy.md) within runner/profile, [splitting](decomposition.md) within deadline or compute, [rollout](rollout-policy.md) within service. |
| `repair` | [42 current arms](../repair-study.md), matching the task-flow panel. Use its planned contrasts, not five-day vs 19-day totals. The older `noRecovery` arm and validation panel are not substituted. |
| `production`, `production-feedback` | [34 one-week scenarios and eight longer arms](../production-study.md). Compare repayment within team size over eight weeks. |
| `review-integration`, `review-overlap`, `review-routing`, `review-assignment`, `review-recipe`, `review-explanation`, `review-capacity` | Selected [extension contrasts](../../scripts/extension-design.mjs), not the full factorial grids. Capacity fixes baseline demand and two runners. Explanation reports observations, not host CPU timings. |
| `silent-dependency` | [Five-arm standalone fixture](silent-dependency.json). There is no matching dated record in this checkout. |
| `phishing-overload` | [Corrected four-arm capacity panel](../experiments/2026-12-28-phishing-overload-corrected.json), distinct from the general reporting study. |

**Already represented:** `ai-trust`, `endless-pull-request` (including
governance), `fragile-ecosystem` (three vintages), `monday-morning`,
`npc-cognition`, `blind-investigator`, `cost-of-automation`, `shared-build`,
`trusted-maintainer` and `phishing-epidemic`. The original overload record
is superseded by the corrected one. See the [archive notes](../experiments/README.md)
for revision-specific differences.

**Archive-only:** `2026-12-14-flow` varied the old random `flowPercent`
bonus, which [settings](../../src/engine/playbooks/settings.js) accepts
but no longer applies. It is not the later developer-flow study.
`2026-12-23-enterprise-aw` verifies frozen ranking and input hashes on
500 matched groups; it is not `cost-of-automation`. Use the
[enterprise runner](enterprise-aw.md) for that protocol. The
[NPC skills transfer study](npc-skills.md) builds and checks a trained
skill library, a different protocol from `npc-cognition`.
