# Testing investment on actual changes

The [calibration panels](adoption-calibration.md) compare four **AI testing
policies**, not four estimates of test efficacy. Use `./repotown studies
adoption-panels --calibration --json` and the `testing-natural`,
`testing-scheduled`, `testing-failure` and `testing-change-targeted` variants
of `agent-adoption-verification`. Each has four development seeds, eight
adoption masks and four simulated days. These are four paired replications,
not 128 independent trials. No change to the [historical control](adoption-testing.md):
omitting `testingMode` installs no tracing or extra requests. Do not substitute
the broad, prespecified `matched-regions` ablation for a live change.

## Opportunity and targeting

All four policies retain daily NPC choices. The first participating resident
handles additional requests through the same selector, pipeline gates,
charges, suite compaction and CI checks as native investment.

| Mode | Additional request | Candidate components |
| --- | --- | --- |
| `natural` | None | Native `core-1` |
| `scheduled` | One per organizational day | `core-1` |
| `failure` | One at the next daily decision after one or more new failed checks, including flakes | `core-1` |
| `change-targeted` | One before suite selection on the first real check of a PR revision with regions | That revision's `regions` |

The change key includes repository, PR, episode and revision. A repair
revision can trigger again; previews, duplicate receipts and reruns cannot.
No generation from future intake, latent defects or the check result.
Generation can still incur charges when the workflow fails before the suite
runs. Native requests keep their original target even in the new policy.
The contrast changes timing and frequency **as well as** targeting; it does
not isolate the causal effect of overlap.

Inspect `testingFunnel.investment.targets` alongside ordered `opportunities`,
including rejected attempts. `checkedChanges` counts first checks with regions,
not all submissions or all CI executions. Compare triggers per organizational
day, participation, native decisions by action, investments per decision and
investments per decision without a recent failure. The last five checks
govern the NPC failure signal, which removes investment from the choice set;
this is different from the new failures that trigger the `failure` policy.
Zero generation is an outcome, not a reason to exclude a cell.

## Reading the comparison

After verifying the Studies runs, pass the flat array of full parsed
`adoptionObservation` receipts to [adoptionInvestment](../../src/studies/adoption-investment.mjs).
It requires a rectangular seed × arm × policy block with matched intake,
population and controls. `modes` reports totals, decisions, funnel exits and
ratios of totals; a zero denominator gives `null`. `contrasts` averages masks
within each seed and then compares each policy minus natural. The pointwise
paired bootstrap intervals require at least four seeds. Treat these as pilot
diagnostics, not independent confirmation or evidence about workplaces.

* `executions` counts individual generated asset runs, including reruns.
  `overlapExecutions` requires an exact component match with the checked PR.
  `usefulExecutions` additionally requires the pipeline's useful-oracle
  classification at acceptance. It measures a chance to provide protection,
  not a detection. The selector can run `core-1` everywhere even where the
  detection model has zero component overlap. Seeded suites, compacted cohorts
  and blocked runs do not receive generated execution credit.
* `detections` counts positive events; `distinctDetections` counts unique
  defect identities. `exclusiveFirstDetections` excludes prior discoveries
  and same-check positives from any non-generated detector. Separately,
  `independentDetections`, `correlatedDetections` and `unknownDetections`
  classify distinct generated detector–defect pairs via the
  [engine's provenance rules](../../src/engine/testing-provenance.js).
  Compare against implementation and earlier detectors, not just asset IDs.
  Missing sources cannot establish independence. A sole finding need not be
  independent; a structurally independent detector need not be first.
  `independentConfirmations` includes all sources.
* Report suite-wide maintenance hours, maintenance valuation including
  opportunity cost, and outstanding non-retired asset debt at cutoff
  separately. Candidate inspection hours and inference charges include
  rejections. Inspection charges do not reserve additional calendar time.
  Do not add these views back to the [adoption ledger](../../public/cracktro/studies/adoption-economics.js):
  payroll already covers scheduled labor and agent cost includes inference.
* Economic return is the paired change in synthetic clean delivery value
  less the change in modeled cost, `contrasts[mode].netValueUsd.delta`.
  `returns[mode].netPerAdditionalDollar` divides this by the mean incremental
  modeled cost only when positive. Read it with clean merges, unfinished
  demand, escapes and censored defects. It is neither a cash saving nor an
  estimate of incidents prevented by individual tests.
