# Structural audit: defect exposure

[`exposures(grid, pressure)`](../../src/studies/structural-hazards.mjs)
reduces both complete decoded native grids: A–H, 15 and 30 minutes, seven
hazard ratios and seeds 830101–830104. These four **spent** towns are the
pairing units, not the 896 cells. Compressed intake moves Wednesday's work
to Tuesday without changing the tasks or population. Treatment, realized
review mode, workload and common repair settings must match the design.
No trial, parameter, holdout or decision threshold changes.

`grid` (regular) and `compressed` retain the town observations. B−A and
F−E sample review effort with two and four reviewers respectively; D−C
and H−G use fixed minutes per size unit. A changed quote does not force
sampled service to take that long. Contrasts are means of supported
within-seed differences with their pair counts, not ratios pooled across
towns. Zero opportunity means a null rate.

Follow [production accounting](adoption-production.md) from assigned work
through starts, repeat claims, cancellations, unfinished work, assessed
tasks and zero- or multi-fault submissions. Per-arrival counts are policy
yields **through cutoff**, not imputations of quality for unsubmitted
work. Agent and human initial exposures are separated by the sponsored
hazard receipt, cross-checked against authors where available. An agent's
`humanIntensity` is the sponsor reference on that particular pull, not
the observed manual control. Human counts use the native four-day,
zero-burst formula. See the [generation model](adoption-defect-evidence.md).

## Read a decision reversal

`surfaces` contains one row per intake, quote and contrast (16 rows).
Each array in `delta` and `agent` aligns with `hazardGrid`. `reversals`
uses the [native clean-delivery analysis](adoption-structural.md#clean-delivery-decision-reversals):
opposite nonzero signs bracket a crossing, including across intervening
ties. Keep all brackets, zeroes and empty lists. For example, the compressed
15-minute B−A bracket spans 1.5× to 2.5× **including** a tie at 2×.
Read the following series at all three settings, not only at parity:

* `delta.cleanMerges` = `delta.submissions` − `delta.unmerged` −
  `delta.defectiveMerges`. Unmerged means all submissions without a merge
  by cutoff, not just those still open. This distinguishes less delivery
  from a different mix of clean and defective merges.
* `delta.initialDefects` separates into `initialVolumeComponent` and
  `initialRateComponent`. Within each pair, write `N` for assessments
  (one per submission) and `r` for initial defects per assessment. The
  terms are `ΔN × midpoint(r)` and `midpoint(N) × Δr`. Add `repairDefects`
  to initial defects for all introductions. This accounting is descriptive:
  changes in which tasks reach assessment can change **both** terms.
* `delta` also shows lines, inferred retries, CI retries, repair activity
  and rates. `agent` gives **levels** on assisted pulls only, including
  actual exposure and the fixed-opportunity controls below. Same-domain
  joint risks are averaged within town first. Neither synthetic incidence
  nor a count of introductions substitutes for a clean merge.

Each point uses `towns` seeds unless `partialPairs` (for `delta`) or
`partialTowns` (for `agent`) gives the metric's supported counts instead.
No support yields null. The volume/rate split requires assessments in both
arms; do not sum terms with different support. Missing repair or retry
attribution never removes a town from observed delivery.

At the regular sampled 15-minute reversals, both adjacent hazard points
have a mean submission gain of 4.25. With two reviewers, moving from
1.25× to 1.5× increases the unmerged difference from 1.50 to 3.75 and
the defective-merge difference from 0.50 to 0.75. Clean gain changes
from +2.25 to −0.25. With four, moving from 2× to 2.5× raises the
unmerged difference from −0.50 to 3.00 **despite** defective-merge
differences falling from 3.25 to 2.75. Clean gain falls from +1.50 to
−1.50. Unmerged work is not necessarily defective.

## Fixed-opportunity sensitivity controls

These are synthetic stresses on initial incidence, **not** new simulation
runs, fitted parameters or changes in clean delivery. Hold the actual
assessed agent pulls fixed. With dispersion zero the probability of at
least one initial finding is `1 − exp(−λ)` even with the native count cap.
Sum those probabilities for expected affected pulls; intensity totals are
pre-cap. Do not count the author-assumption label as another introduction.

* **Heterogeneity:** tabulate domain and intake assignee's domain skill
  separately. Tilt intensities 1.5× for skill 70–82 and 0.5× for 83–95
  (halves of the input range), renormalizing to the original total within
  each cell. This tests concentration at constant exposure. It is not a
  difficulty estimate; these are one-region tasks.
* **Correlated errors:** compare the mean probability that both members
  of a same-domain pair have findings under independence and under a
  shared Poisson process on half of each intensity, independent on the
  remainder. The shared count has mean `min(λi, λj)/2`; both marginals
  stay fixed. This is not a model of correlated detection or a claim
  that the native producer actually shares errors.
* **Retries and repairs:** remove only the inferred zero/one local retry
  line via `(nominal / initial)^sizeExponent` on agent initial intensity.
  Withhold this control if the edit receipt is ambiguous. CI retries are
  separate. Compare initial-only and all-introduction contrasts: the
  difference is observed repair regressions, **not** a no-repair policy
  effect. Show repair revisions, repeat revisions, repair churn, inherited
  targets and repeated observations separately. Attempt rates require
  complete linked repair evidence. No initial multiplier is reapplied to
  fixes or carried findings.

Review pressure, feedback and work remaining at cutoff can change who is
assessed. A change in sensitivity across a delivery bracket is not an
estimate of how that control would move the bracket.

As a historical cross-check, at parity and 15 minutes the four regular
A towns produced 21 initial defects on 44 assessed tasks (1,762 lines);
B produced 30 on 61 (2,443 lines). The totals alone obscure similar
per-assessment rates. Across the 224 regular sampled-review cells
there were 674 repair revisions, **zero** repair
introductions and zero CI retries. The other three 224-cell blocks recorded
**five** repair introductions in 698 regular fixed-review revisions,
**20** in 785 compressed sampled revisions and **19** in 705 compressed
fixed revisions. None recorded a CI retry. Reused towns and repeated manual
controls are not independent draws. This does not establish safe repairs.
`repairControls` uses the native intensity and count sampler with the
configured agent repair quality, no history burst and spare defect slots.
Compare zero, one and 40 changed code lines with the same 256 random
addresses. These are incidence controls, not an inferred distribution of
repair size or ability. The repair-push fixture in the testing quality
suite separately checks the native regression lineage and verification.
