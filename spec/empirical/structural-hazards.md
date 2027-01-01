# Structural audit: defect exposure

[`exposures`](../../src/studies/structural-hazards.mjs) reduces the decoded
native grid for A/B/E/F, both minute settings, all seven ratios and
830101–830104. These four **spent** seeds are the pairing units. The 224
cells are not independent replications. The B−A and F−E contrasts give
means of supported within-seed differences with their pair counts, not
ratios pooled across towns. Zero opportunity means a null rate.

Follow [production accounting](adoption-production.md) from assigned work
through starts, repeat claims, cancellations, unfinished work, assessed
tasks and zero- or multi-fault submissions. Per-arrival counts are policy
yields **through cutoff**, not imputations of quality for unsubmitted
work. Agent and human initial exposures are separated by the sponsored
hazard receipt, cross-checked against authors where available. An agent's
`humanIntensity` is the sponsor reference on that particular pull, not
the observed manual control. Human counts use the native four-day,
zero-burst formula. See the [generation model](adoption-defect-evidence.md).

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
assessed. These sensitivities cannot locate delivery reversals on their
own; read the native pressure surfaces separately.

At parity and 15 minutes the four A towns produced 21 initial defects
on 44 assessed tasks (1,762 lines); B produced 30 on 61 (2,443 lines).
The totals alone obscure similar per-assessment rates. Across the 224
sampled-review cells there were 674 repair revisions, **zero** repair
introductions and zero CI retries. Reused towns and repeated manual
controls are not independent draws. This does not establish safe repairs.
`repairControls` uses the native intensity and count sampler with the
configured agent repair quality, no history burst and spare defect slots.
Compare zero, one and 40 changed code lines with the same 256 random
addresses. These are incidence controls, not an inferred distribution of
repair size or ability. The repair-push fixture in the testing quality
suite separately checks the native regression lineage and verification.
