# Adoption decisions under parameter uncertainty

These are **exploratory synthetic policy comparisons**, conditional on a
supplied finite population, the native simulator and the four-day cutoff.
They are not posterior probabilities of workplace benefit. The
[reducer](../../src/studies/adoption-decisions.mjs) neither fits parameters
nor uses the decision outcomes to select them.

## Replay contract

Freeze the accepted population before disclosing [held-out outcomes](adoption-falsification.md).
Call `adoptionDecisions(rows, population, transferTrials, capacityRows)` on
verified Studies records from the [calibration panels](../../src/studies/adoption-calibration.mjs):

* `rows`: decoded native observations for **only** seeds 830101–830104, all
  A–H arms at each of seven agent initial-defect hazard ratios crossed with
  15 and 30 minutes. Keep assignments with zero use. Never pool development
  or quarantined staffing outcomes into this replay.
* `population`: `{agentHazard, minutes, weight}` records from the frozen
  fit. Sum repeated point weights, then normalize nonnegative mass. A
  missing positive-weight point, a missing arm or an unmatched seed is an
  error, not permission to renormalize over successful trials. With no
  accepted mass, abstain; do not substitute a uniform prior.
* `transferTrials`: optional **trial records**, not decoded adoption rows,
  from `cross-model-convergence` A–D on the same seeds. Without these,
  `uncertainty.structural.commonScope` is null.
* `capacityRows`: optional decoded B observations with `extraSession: true`
  over the same grid and seeds. Omitting them leaves the capacity comparison
  unsupported. A partial supplied panel is an error.

The caller audits run/checkpoint provenance and native receipts. The reducer
checks treatment resolution, matched scenario inputs except for the explicit
minutes setting, session limits, denominators and complete paired cells.
The [factorial protocol](agent-adoption-verification.md) defines the base arms.
The hazard ratio here replaces the agent's initial count intensity relative
to the sponsor-based reference. Ratio one is not the historical agent blend.
Minutes can affect delegation even outside fixed quotation.

## Reading the result

`fitted.effects` uses **clean merges**, not submissions, cumulative verdicts
or modeled dollars. Compute each contrast within seed, then average over
seeds at each parameter point. Flag the sign **after** averaging. The three
policy questions are:

| Key | Contrast | Interpretation |
| --- | --- | --- |
| `adoption` | Equal mean of B−A, D−C, F−E, H−G | Enable access and delegation, not forced uptake |
| `reviewers` | Equal mean of E−A, F−B, G−C, H−D | Add two review-only peers, not a second required approval |
| `verificationVsAgentCapacity` | F minus B+session | With access and baseline review pricing, add two review-only peers instead of raising each author's session limit from one to two |

Inspect each simple contrast separately for heterogeneous responses.
`verificationVsAgentCapacity` compares **availability**, not equal-cost
investments, more testing, or the effect of actually using a second agent.
Read `noSecondSession` and `noExtraInspection` over `pairs` (unweighted
accepted point × seed counts). Inspect `uncertainty.parameter.accepted`
for each seed's peak concurrent delegated implementations per owner in
B+session and extra-peer inspection hours in F. Concurrent manual work is
not second-session use. If the extra slot is never occupied, the policy
comparison still exists but supplies no evidence on scaling realized
parallelism. Do not condition on occupancy or inspection.

`probabilityImproves`, `probabilityWorsens` and `probabilityTied` partition
normalized parameter mass by positive, negative and zero point means.
`probabilityAboveMargin` requires **more than one** additional clean merge.
`delta` averages point means with those same weights. `reversalFrequency` is
the chance of strictly opposite preferences in two independent parameter
draws: twice the product of positive and negative mass. Ties contribute no
reversal and stay in the denominator. This is neither a seed win rate nor
an interval-supported cross-model reversal.

`fitted.levels` gives the weighted mean for each policy. For each fixed
policy, `expectedRegret` averages the within-point shortfall from the best
**seed-mean** policy among A–H and, when supplied, B+session. Tied leaders
incur zero regret. Units are clean merges per four-day window. This
benchmark grants knowledge of parameters, not future seed outcomes. It
does not charge for staffing or install a winner. Inspect unfinished demand
by point and policy; there is no end-of-window drain.

## Uncertainty is not one error bar

* **Simulation:** `uncertainty.simulation.ci95` recomputes the headline
  contrasts, sign probabilities, reversals and policy regrets on 1,000
  whole-seed bootstrap draws, using the same indices across all arms and
  points. The deterministic stream is `adoption-decisions:paired-seeds:v1`.
  Interpolated 2.5% and 97.5% percentiles are pointwise descriptive ranges,
  conditional on fixed weights. Fewer than four seeds suppress intervals.
  Four seeds remain sparse: a constant or discrete interval is not proof of
  precision. Maximizing noisy seed means can inflate apparent regret.
* **Parameters:** `uncertainty.parameter.accepted` retains normalized weights,
  point effects and levels. `priorSensitivity` repeats the decision under
  equal mass per distinct accepted point and under four separate tilts:
  multiply weights by the hazard ratio, its reciprocal, minutes or their
  reciprocal, then renormalize. These stress weakly supported assumptions
  on the existing joint support, not a refit, new evidence, or a range
  covering unmodeled priors.
* **Measurement:** `uncertainty.measurement.allMerges` substitutes total
  merges for latent clean merges, treating even defective merges as clean.
  This is a proxy stress test, not a calibrated observation model, a
  bound on the contrast, or a correction for censoring.
* **Structure:** `uncertainty.structural.commonScope` reuses the
  [transfer reducer](adoption-transfer.md) without parameter weighting.
  Inspect `admissions` and `size` → `endpoints` → metric → `transfer` →
  `twin` or `portfolio` → `errors` for paired aggregate-minus-native level
  and contrast errors, including absolute errors. Portfolio waiting has no
  comparable clock. These are fixed review-ready opportunities; neither
  shared seed IDs nor matching arm letters establish common upstream work,
  adoption, quality or clean delivery. Clean-delivery approximation error
  remains **unsupported**, not zero.
